import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native'
import { AppState, BackHandler, KeyboardAvoidingView, SectionList, Text } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { keepNeighbourTransitions, type Show } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { tenSongs } from '../../../tests/support/ten-songs'
import { CollectionViewport, type HoldRow, RowPlace } from '../CollectionViewport'
import type { FeedbackOptions } from '../feedback'
import { haptics } from '../haptics'
import { BuilderScreen } from '../library-screens'
import { CollectionRow } from '../workflow-components'

type Screen = ReturnType<typeof render>
const mockLibrary = { reorderCues: jest.fn(), restoreRevision: jest.fn(), history: jest.fn().mockResolvedValue({ items: [] }), getSnapshot: jest.fn() }
const mockFeedback: (FeedbackOptions | undefined)[] = []
const mockApp = {
  show: tenSongs as Show, set: tenSongs.sets[0]!, library: mockLibrary, busy: false, liveSession: false, error: null, clearError: jest.fn(), retryLastTask: jest.fn(),
  libraryState: { status: 'ready', saving: false, shows: [tenSongs] as readonly Show[], selectedShowId: tenSongs.id, selectedSetId: 'set-ten', settings: { locale: 'en', theme: 'darkBlue' } },
  runTask: async (work: () => Promise<unknown>, options?: FeedbackOptions) => { try { await work(); mockFeedback.push(options); return true } catch { return false } },
}
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() }) }))
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('../song-editor', () => { const { Text: Label } = jest.requireActual('react-native'); return { SongEditor: () => <Label>Editor open</Label> } })

jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() })); jest.spyOn(BackHandler, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }))
const view = () => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><BuilderScreen /></I18nProvider></SafeAreaInsetsContext.Provider>
const use = (show: Show) => { mockApp.show = show; mockApp.set = show.sets[0]!; mockApp.libraryState = { ...mockApp.libraryState, shows: [show] } }
const ids = tenSongs.sets[0]!.cueOrder
const pitch = 104
const box = (y: number, height: number) => ({ nativeEvent: { layout: { x: 0, y, width: 372, height } } })

/** What the phone reports once the page is laid out: 72 dp rows with a 48 dp line that reaches 16 dp up into them. */
function layOut(screen: Screen, section = 'songs', order: readonly string[] = ids, top = 160) {
  fireEvent(screen.getByTestId('collection-viewport'), 'layout', box(0, 600))
  order.forEach((id, index) => {
    const row = screen.queryByTestId(`row-${section}:${id}`); if (!row) return
    fireEvent(row, 'layout', box(top + index * (section === 'songs' ? pitch : 72), section === 'songs' ? pitch : 72))
    fireEvent(within(row).getAllByRole('button')[0]!, 'layout', box(0, 72))
    const line = within(row).queryByTestId(`transition-${id}`); if (line) fireEvent(line, 'layout', box(56, 48))
  })
}
const handlers = (screen: Screen) => screen.UNSAFE_getAllByType(KeyboardAvoidingView).map((node) => node.props).find((props) => props.onTouchEnd)!
let clock = 0
const touch = (y: number, start: number, fingers = 1) => {
  clock += 16
  return { nativeEvent: { pageY: y, touches: Array.from({ length: fingers }, () => ({})) }, touchHistory: { numberActiveTouches: fingers, indexOfSingleActiveTouch: 0, mostRecentTimeStamp: clock, touchBank: [{ touchActive: true, startPageX: 0, startPageY: start, startTimeStamp: 0, currentPageX: 0, currentPageY: y, currentTimeStamp: clock, previousPageX: 0, previousPageY: start, previousTimeStamp: clock - 16 }] } }
}
const rowButton = (screen: Screen, section: string, id: string) => within(screen.getByTestId(`row-${section}:${id}`)).getAllByRole('button')[0]!
const hold = (screen: Screen, id: string, section = 'songs', y = 300) => act(() => { fireEvent(rowButton(screen, section, id), 'longPress', touch(y, y)) })
const carry = (screen: Screen, by: number, start = 300) => act(() => { handlers(screen).onResponderMove(touch(start + by, start)) })
const letGo = (screen: Screen) => act(async () => { handlers(screen).onTouchEnd(touch(0, 0, 0)); handlers(screen).onResponderRelease(touch(0, 0, 0)) })
const shown = (screen: Screen) => (screen.UNSAFE_getByType(SectionList).props.sections as { key: string; data: { id: string }[] }[]).find(({ key }) => key === 'songs')!.data.map(({ id }) => id)
const inAir = (screen: Screen) => screen.queryByTestId('carried-row', { includeHiddenElements: true })
const moved = (id: string, to: number, order: readonly string[] = ids) => { const next = order.filter((candidate) => candidate !== id); next.splice(to, 0, id); return next }

beforeEach(() => {
  jest.useFakeTimers(); jest.clearAllMocks(); mockFeedback.length = 0; use(tenSongs); mockApp.busy = false; mockApp.liveSession = false; AppState.currentState = 'active'
  mockLibrary.history.mockResolvedValue({ items: [] }); mockLibrary.restoreRevision.mockResolvedValue(undefined);
  mockLibrary.reorderCues.mockImplementation(async (_show: string, set: string, order: readonly string[], asHits: boolean) => {
    const before = mockApp.show; use({ ...keepNeighbourTransitions(before, { ...before, sets: before.sets.map((value) => value.id !== set ? value : asHits ? { ...value, hitCueIds: order } : { ...value, cueOrder: order }) }, set), revisionId: before.revisionId + '+' })
  })
})
afterEach(() => { jest.useRealTimers() })
async function open() { const screen = render(view()); await act(async () => undefined); await act(async () => layOut(screen)); return screen }

describe('holding a song and carrying it to its new place', () => {
  it('saves the whole move once, shows it before the save is done, and offers to undo it', async () => {
    const tick = jest.spyOn(haptics, 'selection').mockImplementation(() => undefined)
    let saved!: () => void; mockLibrary.reorderCues.mockImplementationOnce(() => new Promise<void>((resolve) => { saved = resolve }))
    const screen = await open(); hold(screen, 'song-2')
    expect(inAir(screen)).toBeTruthy(); expect(tick).toHaveBeenCalledTimes(1); expect(screen.UNSAFE_getByType(SectionList).props.scrollEnabled).toBe(false)
    carry(screen, 2 * pitch); expect(mockLibrary.reorderCues).not.toHaveBeenCalled()
    await letGo(screen)
    const order = moved('song-2', 3)
    expect(mockLibrary.reorderCues.mock.calls).toEqual([[tenSongs.id, 'set-ten', order, false]])
    expect(shown(screen)).toEqual(order); expect(inAir(screen)).toBeNull(); expect(screen.UNSAFE_getByType(SectionList).props.scrollEnabled).toBe(true)
    use({ ...tenSongs, revisionId: 'saved', sets: [{ ...tenSongs.sets[0]!, cueOrder: order }] }); await act(async () => saved()); screen.rerender(view())
    expect(shown(screen)).toEqual(order)
    expect(mockFeedback.at(-1)).toMatchObject({ message: 'playlist.moved' }); await mockFeedback.at(-1)!.undo!()
    expect(mockLibrary.restoreRevision).toHaveBeenCalledWith(tenSongs.id, tenSongs.revisionId)
    expect(screen.queryByText('Editor open')).toBeNull(); tick.mockRestore()
  })
  it('counts right while the song is in the air: it already carries its new number and the others step aside', async () => {
    const screen = await open(); hold(screen, 'song-2'); carry(screen, 2 * pitch)
    const number = (id: string) => within(screen.getByTestId(`row-songs:${id}`)).getAllByText(/^\d\d$/)[0]!.props.children
    expect(within(inAir(screen)!).getByText('04', { includeHiddenElements: true })).toBeTruthy()
    expect([number('song-1'), number('song-3'), number('song-4'), number('song-5')]).toEqual(['01', '02', '03', '05'])
    carry(screen, -pitch); expect(within(inAir(screen)!).getByText('01', { includeHiddenElements: true })).toBeTruthy(); expect(number('song-1')).toBe('02')
  })
  it('puts the song back when the save is refused', async () => {
    mockLibrary.reorderCues.mockRejectedValueOnce(new Error('disk full'))
    const screen = await open(); hold(screen, 'song-1'); carry(screen, pitch); await letGo(screen)
    await waitFor(() => expect(shown(screen)).toEqual(ids)); expect(mockFeedback).toEqual([]); expect(inAir(screen)).toBeNull()
  })
  it.each([['without moving', 0], ['back where it was', 40]])('saves nothing for a song that is let go %s', async (_name, by) => {
    const screen = await open(); hold(screen, 'song-3'); if (by) carry(screen, by); await letGo(screen)
    expect(mockLibrary.reorderCues).not.toHaveBeenCalled(); expect(shown(screen)).toEqual(ids); expect(inAir(screen)).toBeNull(); expect(screen.queryByText('Editor open')).toBeNull()
  })
  it.each<[string, (screen: Screen) => void]>([
    ['a second finger', (screen) => handlers(screen).onResponderMove(touch(600, 300, 2))],
    ['a second finger on the list', (screen) => handlers(screen).onTouchStart(touch(600, 300, 2))],
    ['a touch the phone takes away', (screen) => handlers(screen).onTouchCancel(touch(0, 0, 0))],
    ['an incoming call', () => (AppState.addEventListener as jest.Mock).mock.calls.filter(([name]) => name === 'change').forEach(([, listener]) => listener('inactive'))],
    ['the Back key', () => { expect((BackHandler.addEventListener as jest.Mock).mock.calls.at(-1)![1]()).toBe(true) }],
  ])('puts the song back after %s', async (_name, interrupt) => {
    const screen = await open(); hold(screen, 'song-2'); carry(screen, 2 * pitch)
    await act(async () => interrupt(screen)); expect(inAir(screen)).toBeNull()
    await letGo(screen); expect(mockLibrary.reorderCues).not.toHaveBeenCalled(); expect(shown(screen)).toEqual(ids)
  })
  it('drops nothing when the screen goes, the library gets busy or the list changes under the finger', async () => {
    const gone = await open(); hold(gone, 'song-2'); carry(gone, 2 * pitch); const release = handlers(gone); gone.unmount(); act(() => { release.onTouchEnd(touch(0, 0, 0)) })
    const busy = await open(); hold(busy, 'song-2'); carry(busy, 2 * pitch); mockApp.busy = true; await act(async () => busy.rerender(view())); expect(inAir(busy)).toBeNull(); await letGo(busy); mockApp.busy = false; busy.unmount()
    const grown = await open(); hold(grown, 'song-2'); carry(grown, 2 * pitch)
    // An import that finishes while a song is in the air.
    use({ ...tenSongs, revisionId: 'grown', cues: { ...tenSongs.cues, extra: { ...tenSongs.cues['song-1']!, id: 'extra' } }, sets: [{ ...tenSongs.sets[0]!, cueOrder: [...ids, 'extra'] }] })
    await act(async () => grown.rerender(view())); expect(inAir(grown)).toBeNull(); await letGo(grown); expect(shown(grown)).toEqual([...ids, 'extra'])
    expect(mockLibrary.reorderCues).not.toHaveBeenCalled()
  })
  it('stays put while searching, while busy and during a show, and a plain tap still opens the song', async () => {
    const held = (screen: Screen) => screen.UNSAFE_getAllByType(CollectionRow)[0]!.props.onHold
    const screen = await open(); expect(held(screen)).toBeTruthy()
    mockApp.liveSession = true; screen.rerender(view()); expect(held(screen)).toBeUndefined(); mockApp.liveSession = false; screen.rerender(view()); expect(held(screen)).toBeTruthy()
    fireEvent.press(screen.getByRole('button', { name: messages.en['use.library.findCue'] })); fireEvent.changeText(screen.getByLabelText(messages.en['use.library.findCue']), 'Song 1'); expect(held(screen)).toBeUndefined()
    fireEvent.press(screen.getByRole('button', { name: messages.en['use.library.clearSearch'] })); fireEvent.press(rowButton(screen, 'songs', 'song-1')); expect(screen.getByText('Editor open')).toBeTruthy()
  })
  it('keeps a Hit among the Hits', async () => {
    use({ ...tenSongs, sets: [{ ...tenSongs.sets[0]!, cueOrder: ids.slice(0, 2), hitCueIds: ids.slice(2, 5) }] })
    const screen = render(view()); await act(async () => undefined); layOut(screen, 'hits', ids.slice(2, 5), 160)
    expect(screen.getByRole('header', { name: messages.en['refine.songs'] })).toBeTruthy()
    hold(screen, 'song-3', 'hits'); carry(screen, 5000); await letGo(screen)
    expect(mockLibrary.reorderCues.mock.calls).toEqual([[tenSongs.id, 'set-ten', ['song-4', 'song-5', 'song-3'], true]]); expect(shown(screen)).toEqual(ids.slice(0, 2))
  })
  it('gives people who listen to the screen the same move, one place at a time', async () => {
    const screen = await open(); const actions = (id: string) => rowButton(screen, 'songs', id).props.accessibilityActions?.map(({ label }: { label: string }) => label)
    expect(actions('song-1')).toEqual([messages.en['common.moveDown']]); expect(actions('song-2')).toEqual([messages.en['common.moveUp'], messages.en['common.moveDown']])
    await act(async () => { fireEvent(rowButton(screen, 'songs', 'song-2'), 'accessibilityAction', { nativeEvent: { actionName: 'moveUp' } }) })
    expect(mockLibrary.reorderCues).toHaveBeenCalledWith(tenSongs.id, 'set-ten', moved('song-2', 0), false); expect(mockFeedback.at(-1)).toMatchObject({ message: 'playlist.moved' })
  })
})

describe('the list under a carried row', () => {
  const items = Array.from({ length: 150 }, (_, index) => ({ id: `item-${index}` }))
  const responder = { scrollTo: jest.fn() }
  let scroller: jest.SpyInstance; let frames: FrameRequestCallback[] = []; const original = global.requestAnimationFrame
  beforeEach(() => { frames = []; responder.scrollTo.mockReset(); global.requestAnimationFrame = (callback) => frames.push(callback); scroller = jest.spyOn(SectionList.prototype, 'getScrollResponder').mockReturnValue(responder as never) })
  afterEach(() => { global.requestAnimationFrame = original; scroller.mockRestore() })
  const run = (count: number, from = 0) => act(() => { for (let index = 0; index < count; index += 1) { const now = frames; frames = []; now.forEach((frame) => frame(from + index * 16)) } })
  function list(onMove = jest.fn().mockReturnValue(true)) {
    const drawn = jest.fn(); const sections = [{ key: 'songs', data: items }]; const header = <Text>Header</Text>; const footer = <Text>Footer</Text>
    const row = (item: { id: string }, index: number, _section: string, onHold: HoldRow) => { drawn(item.id); return <RowPlace index={index}>{(place) => <Text testID={item.id} {...(onHold ? { onLongPress: onHold } : {})}>{String(place + 1)}</Text>}</RowPlace> }
    const screen = render(<CollectionViewport sections={sections} header={header} footer={footer} resetKey="" scopeKey="x" keyExtractor={(item) => item.id} onMove={onMove} renderItem={row} />)
    fireEvent(screen.getByTestId('collection-viewport'), 'layout', box(0, 600)); fireEvent(screen.getByTestId('collection-viewport'), 'contentSizeChange', 372, 160 + 150 * 72 + 200)
    items.slice(0, 8).forEach(({ id }, index) => { fireEvent(screen.getByTestId(`row-songs:${id}`), 'layout', box(160 + index * 72, 72)); fireEvent(screen.getByTestId(id), 'layout', box(0, 72)) })
    return { screen, drawn, onMove }
  }
  it('draws only the carried row again, however many rows it passes', async () => {
    const { screen, drawn } = list(); await act(async () => undefined); drawn.mockClear()
    act(() => { fireEvent(screen.getByTestId('item-1'), 'longPress', touch(260, 260)) }); for (let by = 0; by < 300; by += 10) carry(screen, by, 260)
    // Rows that come into the window are drawn for the first time; the ones that were there only move.
    const again = drawn.mock.calls.map(([id]) => id as string).filter((id) => Number(id.slice(5)) < 8); expect([...new Set(again)]).toEqual(['item-1']); expect(again.length).toBeLessThan(5)
  })
  it('runs by itself near the edge, stops at the end of the section and carries the row all the way', async () => {
    const { screen, onMove } = list(); await act(async () => undefined)
    act(() => { fireEvent(screen.getByTestId('item-1'), 'longPress', touch(260, 260)) }); run(3); expect(responder.scrollTo).not.toHaveBeenCalled()
    carry(screen, 400, 260); run(4, 100); const early = responder.scrollTo.mock.calls.at(-1)![0].y; expect(early).toBeGreaterThan(0); expect(early).toBeLessThan(30)
    run(2000, 1000); const end = responder.scrollTo.mock.calls.at(-1)![0].y; expect(end).toBe(160 + 150 * 72 + 32 - 600)
    const count = responder.scrollTo.mock.calls.length; run(20, 90000); expect(responder.scrollTo).toHaveBeenCalledTimes(count)
    await letGo(screen); expect(onMove).toHaveBeenCalledWith('songs', 1, 149)
  })
  it('keeps a song that was set down at the bottom in sight when the notice takes its place', async () => {
    const { screen } = list(); await act(async () => undefined)
    act(() => { fireEvent(screen.getByTestId('item-1'), 'longPress', touch(260, 260)) }); carry(screen, 296, 260); await letGo(screen); expect(responder.scrollTo).not.toHaveBeenCalled()
    // Set down at 520 to 592 of 600; the notice leaves 540. A page that gets shorter much later is something else.
    fireEvent(screen.getByTestId('collection-viewport'), 'layout', box(0, 540)); expect(responder.scrollTo.mock.calls).toEqual([[{ x: 0, y: 52, animated: false }]])
    fireEvent(screen.getByTestId('collection-viewport'), 'layout', box(0, 600)); fireEvent(screen.getByTestId('collection-viewport'), 'layout', box(0, 540)); expect(responder.scrollTo).toHaveBeenCalledTimes(1)
    const later = list().screen; await act(async () => undefined); act(() => { fireEvent(later.getByTestId('item-1'), 'longPress', touch(260, 260)) }); carry(later, 296, 260); await letGo(later)
    act(() => { jest.advanceTimersByTime(5000) }); fireEvent(later.getByTestId('collection-viewport'), 'layout', box(0, 540)); expect(responder.scrollTo).toHaveBeenCalledTimes(1)
  })
})
