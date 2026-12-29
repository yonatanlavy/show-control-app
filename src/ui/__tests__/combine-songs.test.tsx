import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import { Alert, BackHandler } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { arranged, mixMs, type AudioCue, type MediaAsset, type Show, type SongMix } from '../../domain'
import { I18nProvider, messages, type MessageKey } from '../../i18n'
import { audioCue, combined, joined, rebased, recipe, remixed, sounding, takenApart, type Sounding } from '../../library/mixing'
import { DEFAULT_LIBRARY_SETTINGS } from '../../library/types'
import { tenSongs } from '../../../tests/support/ten-songs'
import { BuilderScreen } from '../screens'
import { SimpleModeContext } from '../simple-mode'

const setId = 'set-ten'
let counter = 0; const id = () => `new-${++counter}`
const recording = (mix: SongMix, show: Show): MediaAsset => ({ ...Object.values(tenSongs.media)[0]!, id: `mix-${++counter}`, localUri: `file:///library/media/mix-${counter}.wav`, durationMs: mixMs(mix, show.media) })
const combine = (show: Show, cueIds: readonly string[]) => { const mix = joined(show, setId, cueIds, id); return combined(show, setId, cueIds, mix, recording(mix, show), 'Piece', id) }

/** The library as the page sees it: a change goes in, a new show comes out. */
let mockShow: Show = tenSongs; let mockRedraw: () => void = () => undefined
const publish = (show: Show) => { mockShow = { ...show, revisionId: `revision-${++counter}` }; mockApp.show = mockShow; mockApp.set = mockShow.sets[0]!; mockApp.libraryState = { ...mockApp.libraryState, shows: [mockShow] }; mockRedraw() }
const mockLibrary = {
  getSnapshot: () => mockApp.libraryState, waveform: jest.fn(), history: jest.fn(), trash: jest.fn(), updateCue: jest.fn(), importSongs: jest.fn(), restoreRevision: jest.fn(), select: jest.fn(), doneMixing: jest.fn(),
  combineSongs: jest.fn(), saveMix: jest.fn(), takeApart: jest.fn(), excerpt: jest.fn(),
}
const mockApp: Record<string, any> = {
  library: mockLibrary, busy: false, liveSession: false, error: null, clearError: jest.fn(), retryLastTask: jest.fn(), previewState: null, previewPosition: { subscribe: () => () => undefined, get: () => null },
  previewLibrarySong: jest.fn(), stopPreview: jest.fn(), preview: jest.fn(), pausePreview: jest.fn(), resumePreview: jest.fn(), setPreviewLevels: jest.fn(), scrub: jest.fn(),
  libraryState: { status: 'ready', saving: false, shows: [], selectedShowId: tenSongs.id, selectedSetId: setId, controllerProfiles: [], settings: { ...DEFAULT_LIBRARY_SETTINGS, onboardingCompleted: true, simpleModeSeen: true } },
  checks: {}, toggleCheck: jest.fn(), rehearsed: false, setRehearsed: jest.fn(), armShow: jest.fn(), beginRehearsal: jest.fn(), prepareTouchSession: jest.fn(),
  session: { phase: 'idle', engineAvailable: true, snapshot: null, detail: '' },
  runTask: jest.fn(async (work: () => Promise<unknown>) => { try { await work(); return true } catch { return false } }),
}
let mockMade = 0
jest.mock('expo-crypto', () => ({ ...jest.requireActual<object>('expo-crypto'), randomUUID: () => `copy-${++mockMade}` }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true }) }))
jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }))
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))

const view = (page: ReactElement, simple: boolean) => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><SimpleModeContext.Provider value={simple}>{page}</SimpleModeContext.Provider></I18nProvider></SafeAreaInsetsContext.Provider>
const mount = async (simple = true) => { const screen = render(view(<BuilderScreen />, simple)); mockRedraw = () => { act(() => { screen.rerender(view(<BuilderScreen />, simple)) }) }; await act(async () => undefined); return screen }
type Screen = Awaited<ReturnType<typeof mount>>
const text = (key: MessageKey, values: Record<string, string | number> = {}) => Object.entries(values).reduce((value, [name, replacement]) => value.replace(`{${name}}`, String(replacement)), messages.en[key] as string)
const press = async (screen: Screen, name: string | RegExp) => { await act(async () => { fireEvent.press(screen.getByRole('button', { name })) }) }
const has = (screen: Screen, name: string | RegExp) => screen.queryAllByRole('button', { name }).length > 0
const order = () => mockShow.sets[0]!.cueOrder
const piece = () => Object.values(mockShow.cues).find((cue): cue is AudioCue => cue.type === 'audio' && cue.mix !== undefined)!
const open = async (screen: Screen, name: string) => press(screen, `${text('editor.open')} · ${name}`)
/** The moment after which several presses count as one change. */
const settle = async () => { await act(async () => { jest.advanceTimersByTime(800) }); await act(async () => undefined); await act(async () => undefined) }

beforeEach(() => {
  jest.useFakeTimers(); jest.clearAllMocks(); counter = 0; mockRedraw = () => undefined; mockApp.previewState = null; mockApp.busy = false; publish(tenSongs)
  mockLibrary.waveform.mockResolvedValue([0.2, 0.8]); mockLibrary.updateCue.mockResolvedValue(undefined); mockApp.stopPreview.mockResolvedValue(undefined); mockApp.preview.mockResolvedValue(undefined); mockLibrary.restoreRevision.mockResolvedValue(undefined)
  mockLibrary.combineSongs.mockImplementation(async (_show: string, _set: string, cueIds: readonly string[]) => { const made = combine(mockShow, cueIds); publish(made.show); return made.cueId })
  mockLibrary.saveMix.mockImplementation(async (_show: string, _set: string, cueId: string, mix: SongMix, options: { from?: Sounding }) => {
    const wanted = options.from ? rebased(mix, options.from, audioCue(mockShow, cueId)!, mockShow.media) : mix; const show = remixed(mockShow, setId, cueId, wanted, wanted.parts.length > 1 ? recording(wanted, mockShow) : undefined, id); publish(show); return mockShow
  })
  mockLibrary.takeApart.mockImplementation(async (_show: string, cueId: string) => { publish(takenApart(mockShow, cueId, id).show); return mockShow })
  mockLibrary.excerpt.mockImplementation(async (_show: string, _mix: SongMix, range: { fromMs: number; toMs: number }) => ({ asset: { ...Object.values(tenSongs.media)[0]!, id: 'mix-heard', localUri: 'file:///cache/heard.wav', durationMs: range.toMs - range.fromMs }, release: jest.fn() }))
})
afterEach(() => { jest.useRealTimers() })

describe('choosing songs in the playlist', () => {
  it('puts three songs together in five taps, in the order of the taps, and opens the new song', async () => {
    const screen = await mount(); await press(screen, text('mix.combine'))
    expect(screen.getByRole('header', { name: text('mix.choose') })).toBeTruthy(); expect(screen.getByRole('button', { name: text('mix.go') }).props.accessibilityState.disabled).toBe(true)
    await press(screen, 'Song 2'); expect(screen.getByRole('button', { name: text('mix.go') }).props.accessibilityState.disabled).toBe(true)
    await press(screen, 'Song 1'); await press(screen, 'Song 3')
    expect(screen.getByRole('button', { name: 'Song 2 · 1' }).props.accessibilityState.selected).toBe(true); expect(has(screen, 'Song 3 · 3')).toBe(true)
    await press(screen, `${text('mix.go')} (3)`)
    expect(mockLibrary.combineSongs.mock.calls[0]!.slice(0, 3)).toEqual([tenSongs.id, setId, ['song-2', 'song-1', 'song-3']])
    await waitFor(() => expect(screen.getByText(text('mix.inside'))).toBeTruthy()); expect(order()).toHaveLength(8); expect(piece().mix!.parts).toHaveLength(3)
  })
  it('takes a song out of the choice with a second tap, and the numbers close up', async () => {
    const screen = await mount(); await press(screen, text('mix.combine')); await press(screen, 'Song 4'); await press(screen, 'Song 5'); await press(screen, 'Song 4 · 1')
    expect(has(screen, 'Song 5 · 1')).toBe(true); expect(has(screen, 'Song 4')).toBe(true)
  })
  it('leaves everything as it was with Cancel and with the Back key of the phone', async () => {
    const listeners: ((event: never) => boolean | null | undefined)[] = []; const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_name, listener) => { listeners.push(listener); return { remove: () => { listeners.splice(listeners.indexOf(listener), 1) } } })
    const screen = await mount(); const before = listeners.length
    await press(screen, text('mix.combine')); await press(screen, 'Song 1'); await press(screen, text('common.cancel')); expect(screen.queryByText(text('mix.choose'))).toBeNull(); expect(listeners).toHaveLength(before)
    await press(screen, text('mix.combine')); let taken: unknown; act(() => { taken = listeners.at(-1)!(undefined as never) }); expect(taken).toBe(true); expect(screen.queryByText(text('mix.choose'))).toBeNull()
    expect(mockLibrary.combineSongs).not.toHaveBeenCalled(); expect(mockShow.sets[0]!.cueOrder).toEqual(tenSongs.sets[0]!.cueOrder); spy.mockRestore()
  })
  it('says how far it is, and stops on Cancel with the choice still there', async () => {
    let signal: AbortSignal | undefined; mockLibrary.combineSongs.mockImplementation((_show: string, _set: string, _ids: readonly string[], options: { signal: AbortSignal; onProgress: (share: number) => void }) => new Promise((_resolve, reject) => { signal = options.signal; options.onProgress(0.4); options.signal.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError'))) }))
    const screen = await mount(); await press(screen, text('mix.combine')); await press(screen, 'Song 1'); await press(screen, 'Song 2'); await press(screen, `${text('mix.go')} (2)`)
    expect(screen.getByText(text('mix.working'))).toBeTruthy(); expect(screen.getByRole('button', { name: 'Song 3' }).props.accessibilityState.disabled).toBe(true)
    await press(screen, text('common.cancel')); expect(signal!.aborted).toBe(true); expect(screen.queryByText(text('mix.working'))).toBeNull(); expect(has(screen, 'Song 1 · 1')).toBe(true); expect(has(screen, `${text('mix.go')} (2)`)).toBe(true)
  })
  it('offers it from a song and in full mode too, and not where there is only one song', async () => {
    const screen = await mount(); await open(screen, 'Song 4'); await press(screen, text('mix.combineThis')); expect(has(screen, 'Song 4 · 1')).toBe(true); screen.unmount()
    const full = await mount(false); expect(has(full, text('mix.combine'))).toBe(true); full.unmount()
    publish({ ...tenSongs, sets: [{ ...tenSongs.sets[0]!, cueOrder: ['song-1'] }] }); expect(has(await mount(), text('mix.combine'))).toBe(false)
  })
})

describe('the songs inside a combined one', () => {
  const opened = async (cueIds = ['song-1', 'song-2', 'song-3']) => { publish(combine(tenSongs, cueIds).show); const screen = await mount(); await open(screen, 'Piece'); return screen }
  it('changes a join to a fade, hears it, and makes one new recording for several changes', async () => {
    const screen = await opened(); await press(screen, /^From Song 1 to Song 2/)
    fireEvent.press(screen.getByRole('radio', { name: new RegExp(`^${text('mix.fade')}`) })); fireEvent.press(screen.getByRole('radio', { name: new RegExp(`^${text('mix.cut')}`) })); fireEvent.press(screen.getByRole('radio', { name: new RegExp(`^${text('mix.fade')}`) }))
    expect(mockLibrary.saveMix).not.toHaveBeenCalled(); await press(screen, text('mix.hear'))
    expect(mockLibrary.excerpt.mock.calls[0]![1].parts[0].join).toEqual({ kind: 'fade', ms: 2000 }); expect(mockApp.preview).toHaveBeenCalledWith(expect.objectContaining({ mediaAssetId: 'mix-heard', trimInMs: 0 }), 0, expect.objectContaining({ id: 'mix-heard' }))
    await settle(); expect(mockLibrary.saveMix).toHaveBeenCalledTimes(1); expect(piece().mix!.parts[0]!.join).toEqual({ kind: 'fade', ms: 2000 }); expect(piece().mix!.parts[1]!.startMs).toBe(60_000)
  })
  it('keeps a change when the page is left before it was saved', async () => {
    const screen = await opened(); await press(screen, /^From Song 1 to Song 2/); fireEvent.press(screen.getByRole('radio', { name: new RegExp(`^${text('mix.cut')}`) })); await press(screen, text('common.close')); await act(async () => { jest.advanceTimersByTime(400) })
    await press(screen, text('workflow.backPlaylist')); await act(async () => undefined); expect(mockLibrary.saveMix).toHaveBeenCalledTimes(1); expect(piece().mix!.parts[0]!.join).toEqual({ kind: 'cut' }); expect(mockLibrary.doneMixing).toHaveBeenCalled()
  })
  it('keeps what is on the page when saving fails, and saves it again on Retry', async () => {
    const screen = await opened(); mockLibrary.saveMix.mockRejectedValueOnce(new Error('ENOSPC')); await press(screen, /^From Song 1 to Song 2/); fireEvent.press(screen.getByRole('radio', { name: new RegExp(`^${text('mix.cut')}`) })); await press(screen, text('common.close')); await settle()
    expect(screen.getByText(text('studio.notSaved'))).toBeTruthy(); expect(screen.getAllByText(text('mix.cut')).length).toBeGreaterThan(0); expect(piece().mix!.parts[0]!.join!.kind).toBe('crossfade')
    await press(screen, text('common.retry')); await act(async () => undefined); expect(piece().mix!.parts[0]!.join).toEqual({ kind: 'cut' }); expect(screen.queryByText(text('studio.notSaved'))).toBeNull()
  })
  it('puts a sound on the timeline several times, evenly, and moves it there', async () => {
    const screen = await opened(); await act(async () => { fireEvent.press(screen.getByRole('button', { name: text('mix.timeline') })) }); fireEvent(screen.getByTestId('mix-picture'), 'layout', { nativeEvent: { layout: { width: 380 } } }); await press(screen, /^Song 3, /)
    const more = `${text('common.increase')} · ${text('mix.times')}`; await press(screen, more); await press(screen, more); await settle()
    const starts = piece().mix!.parts.filter((part) => part.song.name === 'Song 3').map((part) => part.startMs); expect(piece().mix!.layout).toBe('timeline'); expect(starts).toEqual([116_000, 176_000, 236_000])
    await press(screen, `${text('common.increase')} · ${text('mix.begins')}`); await settle(); expect(piece().mix!.parts.filter((part) => part.song.name === 'Song 3').map((part) => part.startMs)).toEqual([116_100, 176_000, 236_000])
    await press(screen, `${text('common.increase')} · ${text('mix.every')}`); await settle(); expect(piece().mix!.parts.filter((part) => part.song.name === 'Song 3').map((part) => part.startMs)).toEqual([116_100, 176_200, 236_300])
    // Sounds that only follow each other can go back into a row; anything else is asked about first.
    const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); await act(async () => { fireEvent.press(screen.getByRole('button', { name: text('mix.row') })) }); expect(ask).toHaveBeenCalledWith(text('mix.toRow'), text('mix.toRowHelp'), expect.anything()); expect(piece().mix!.layout).toBe('timeline'); ask.mockRestore()
  })
  it('gives a song that is taken out back to the playlist, and the last one left is an ordinary song again', async () => {
    const screen = await opened(['song-1', 'song-2']); await press(screen, `${text('editor.open')} · Song 2`); await press(screen, text('mix.takeOut')); await settle()
    expect(order().slice(0, 3)).toEqual(['song-1', 'song-2', 'song-3']); expect(piece()).toBeUndefined(); expect(screen.queryByText(text('mix.inside'))).toBeNull()
    // The page stays with the song that is left.
    expect(screen.getByRole('button', { name: text('workflow.backPlaylist') })).toBeTruthy(); expect(screen.getByText('Song 1')).toBeTruthy()
  })
  it('takes the whole piece apart after a question', async () => {
    const screen = await opened(); const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); await press(screen, text('mix.apart')); expect(mockLibrary.takeApart).not.toHaveBeenCalled()
    await act(async () => { ask.mock.calls[0]![2]!.find((key) => key.style !== 'cancel')!.onPress!() }); expect(order()).toEqual(tenSongs.sets[0]!.cueOrder); ask.mockRestore()
  })
  it('adds songs of the playlist, which then play inside it', async () => {
    const screen = await opened(['song-1', 'song-2']); await press(screen, text('mix.add')); await press(screen, 'Song 5'); await press(screen, 'Song 4'); await press(screen, text('mix.addGo', { count: 2 })); await settle()
    expect(piece().mix!.parts.map((part) => part.song.name)).toEqual(['Song 1', 'Song 2', 'Song 5', 'Song 4']); expect(order()).not.toContain('song-5')
  })
})

describe('what a hurried hand does', () => {
  const opened = async () => { publish(combine(tenSongs, ['song-1', 'song-2', 'song-3']).show); const screen = await mount(); await open(screen, 'Piece'); return screen }
  const cut = async (screen: Screen) => { await press(screen, /^From Song 1 to Song 2/); fireEvent.press(screen.getByRole('radio', { name: new RegExp(`^${text('mix.cut')}`) })) }
  it('goes on hearing a join while the new recording is saved behind it', async () => {
    const screen = await opened(); await cut(screen); await press(screen, text('mix.hear')); mockApp.stopPreview.mockClear(); await settle(); expect(mockLibrary.saveMix).toHaveBeenCalledTimes(1); expect(mockApp.stopPreview).not.toHaveBeenCalled()
  })
  it('waits with Play for the recording that is on its way, instead of beginning it again', async () => {
    let finish: () => void = () => undefined; const save = mockLibrary.saveMix.getMockImplementation()!; mockLibrary.saveMix.mockImplementation(async (...given: unknown[]) => { await new Promise<void>((resolve) => { finish = resolve }); return save(...given) })
    const screen = await opened(); await cut(screen); await press(screen, text('common.close')); await settle(); await press(screen, text('song.play')); expect(mockLibrary.saveMix).toHaveBeenCalledTimes(1); expect(mockApp.preview).not.toHaveBeenCalled()
    await act(async () => { finish() }); await act(async () => undefined); expect(mockLibrary.saveMix).toHaveBeenCalledTimes(1); expect(mockApp.preview).toHaveBeenCalledTimes(1); expect(mockApp.preview.mock.calls[0]![0].mediaAssetId).toBe(piece().mediaAssetId)
  })
  it('tries once more to save a change that failed when the page is left', async () => {
    const screen = await opened(); mockLibrary.saveMix.mockRejectedValueOnce(new Error('ENOSPC')); await cut(screen); await press(screen, text('common.close')); await settle(); expect(screen.getByText(text('studio.notSaved'))).toBeTruthy()
    await press(screen, text('workflow.backPlaylist')); await act(async () => undefined); expect(piece().mix!.parts[0]!.join).toEqual({ kind: 'cut' })
  })
  it('lets the first sound of a timeline begin later, after a moment of silence', async () => {
    const screen = await opened(); await press(screen, text('mix.timeline')); fireEvent(screen.getByTestId('mix-picture'), 'layout', { nativeEvent: { layout: { width: 380 } } }); await press(screen, /^Song 1, /)
    await press(screen, `${text('common.increase')} · ${text('mix.begins')}`); await settle(); expect(piece().mix!.parts.map((part) => part.startMs)).toEqual([100, 58_000, 116_000])
  })
  it('finds every song again when Combine is pressed on one that was searched for', async () => {
    publish({ ...tenSongs, sets: [{ ...tenSongs.sets[0]!, cueOrder: [...tenSongs.sets[0]!.cueOrder] }] }); const screen = await mount(); await press(screen, text('simple.playlistMore')); await act(async () => { fireEvent.press(screen.getAllByRole('button', { name: text('use.library.findCue') }).at(-1)!) })
    fireEvent.changeText(screen.getByLabelText(text('use.library.findCue')), 'Song 4'); await open(screen, 'Song 4'); await press(screen, text('mix.combineThis')); expect(screen.getAllByRole('button').map((key) => key.props.accessibilityLabel)).toEqual(expect.arrayContaining(['Song 1', 'Song 4 · 1', 'Song 5']))
  })
  it('is told that a song that repeats plays once inside', async () => {
    publish({ ...tenSongs, cues: { ...tenSongs.cues, 'song-2': { ...tenSongs.cues['song-2'] as AudioCue, endBehavior: 'loop' } } }); const screen = await mount(); await press(screen, text('mix.combine')); await press(screen, 'Song 1'); await press(screen, 'Song 2'); await press(screen, `${text('mix.go')} (2)`)
    expect(mockApp.runTask.mock.calls.at(-1)![1]).toEqual({ message: 'mix.loopsOnce', values: { name: 'Song 2' } })
  })
})

describe('a volume that is changed beside an open change', () => {
  it('stays, together with the change', () => {
    const { show, cueId } = combine(tenSongs, ['song-1', 'song-2']); const cue = show.cues[cueId] as AudioCue; const read = recipe(cue, show.media); const louder: AudioCue = { ...cue, gainDb: cue.gainDb + 3, fadeOutMs: 5000 }
    const changed: SongMix = { ...read, parts: read.parts.map((part, index) => index === 0 ? { ...part, join: { kind: 'cut' } } : part) }; const kept = rebased(changed, sounding(read, show.media), louder, show.media)
    expect(sounding(kept, show.media)).toMatchObject({ gainDb: louder.gainDb, fadeOutMs: 5000 }); expect(kept.parts[0]!.join).toEqual({ kind: 'cut' }); expect(rebased(changed, sounding(read, show.media), cue, show.media)).toEqual(arranged(changed, show.media))
  })
})
