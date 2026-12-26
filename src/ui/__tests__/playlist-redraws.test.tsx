import { fireEvent, render } from '@testing-library/react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { sampleShow, type AudioCue, type Show } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { BuilderScreen } from '../library-screens'

let mockDrawn: string[] = []
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('../HistoryPanel', () => ({ HistoryPanel: () => null }))
jest.mock('../song-metadata', () => { const actual = jest.requireActual('../song-metadata'); return { ...actual, SongMetadata: (props: { cue: { id: string } }) => { mockDrawn.push(props.cue.id); return actual.SongMetadata(props) } } })
const mockApp: Record<string, unknown> = {}
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))

const order = Array.from({ length: 200 }, (_, index) => `song-${index + 1}`)
const show: Show = { ...sampleShow, cues: Object.fromEntries(order.map((id) => [id, { ...(sampleShow.cues.opening as AudioCue), id, name: `Magic ${id}` }])), sets: [{ ...sampleShow.sets[0]!, cueOrder: order, hitCueIds: [] }] }
Object.assign(mockApp, { show, set: show.sets[0], library: {}, busy: false, error: null, liveSession: false, runTask: jest.fn(), clearError: jest.fn(), libraryState: { status: 'ready', saving: false, shows: [show], selectedShowId: show.id, selectedSetId: show.sets[0]!.id, controllerProfiles: [], settings: { locale: 'en', theme: 'darkBlue' } } })
const page = () => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><BuilderScreen /></I18nProvider></SafeAreaInsetsContext.Provider>

it('opening a menu, a search or a notice does not draw the songs of a long playlist again', () => {
  const screen = render(page()); const t = messages.en; const find = t['use.library.findCue']
  const drawnBy = (happens: () => void) => { mockDrawn = []; happens(); return mockDrawn.length }
  expect(mockDrawn.length).toBeGreaterThan(5)
  expect(drawnBy(() => fireEvent.press(screen.getByRole('button', { name: `${t['common.manage']} · Magic song-3` })))).toBe(0)
  expect(drawnBy(() => fireEvent.press(screen.getByRole('button', { name: t['common.close'] })))).toBe(0)
  // A press on the remote, or an audition that starts: the app says something new that no song here shows.
  expect(drawnBy(() => { mockApp.receiptCount = 1; screen.rerender(page()) })).toBe(0)
  expect(drawnBy(() => fireEvent.press(screen.getByRole('button', { name: find })))).toBe(0)
  fireEvent.changeText(screen.getByLabelText(find), 'm'); expect(drawnBy(() => fireEvent.changeText(screen.getByLabelText(find), 'mag'))).toBe(0)
  // What a song does show still counts at once: its name, and that nothing can be pressed while a change is saved.
  fireEvent.changeText(screen.getByLabelText(find), 'song-3'); expect(screen.queryByText('Magic song-1')).toBeNull(); expect(screen.getByText('Magic song-3')).toBeTruthy()
  fireEvent.press(screen.getByRole('button', { name: t['use.library.clearSearch'] }))
  mockApp.busy = true; screen.rerender(page()); expect(screen.getByRole('button', { name: `${t['editor.open']} · Magic song-3` })).toBeDisabled()
  const renamed = { ...show, revisionId: 'renamed', cues: { ...show.cues, 'song-3': { ...show.cues['song-3']!, name: 'Finale' } } }
  Object.assign(mockApp, { busy: false, show: renamed, set: renamed.sets[0] }); screen.rerender(page()); expect(screen.getByText('Finale')).toBeTruthy()
})
it('draws only the song that changed, and a song that was not drawn again still moves in the order of this moment', () => {
  const moved = jest.fn(async (_show: string, _set: string, order: readonly string[]) => { void order })
  Object.assign(mockApp, { show, set: show.sets[0], busy: false, library: { reorderCues: moved }, runTask: async (work: () => Promise<unknown>) => { await work(); return true } })
  const screen = render(page()); const t = messages.en
  // As the library saves it: what a change left alone stays the same object.
  const louder = { ...show, revisionId: 'louder', cues: { ...show.cues, 'song-4': { ...show.cues['song-4']!, trimInMs: 1000 } as AudioCue } }
  mockDrawn = []; Object.assign(mockApp, { show: louder, set: louder.sets[0] }); screen.rerender(page()); expect(new Set(mockDrawn)).toEqual(new Set(['song-4']))
  const added = { ...louder, revisionId: 'added', cues: { ...louder.cues, last: { ...show.cues['song-1']!, id: 'last', name: 'Encore' } }, sets: [{ ...louder.sets[0]!, cueOrder: [...order, 'last'] }] }
  mockDrawn = []; Object.assign(mockApp, { show: added, set: added.sets[0] }); screen.rerender(page()); expect(mockDrawn).toEqual([])
  // The third song was drawn before the last one existed. Its key moves it within all 201.
  fireEvent(screen.getByRole('button', { name: `${t['editor.open']} · Magic song-3` }), 'accessibilityAction', { nativeEvent: { actionName: 'moveUp' } })
  expect(moved.mock.calls[0]![2]).toEqual(['song-1', 'song-3', 'song-2', ...order.slice(3), 'last'])
})
