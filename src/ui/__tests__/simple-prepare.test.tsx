import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import { Alert } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import type { AudioCue, Show } from '../../domain'
import { I18nProvider, messages, type MessageKey } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS, type LibrarySettings } from '../../library/types'
import { SONG_DEFAULTS } from '../../music/categories'
import { tenSongs } from '../../../tests/support/ten-songs'
import { BuilderScreen, LibraryScreen, MoreScreen, OnboardingScreen, PreflightScreen, SettingsScreen } from '../screens'
import { SimpleModeContext, searchFrom } from '../simple-mode'
import { WorkflowDialog } from '../workflow-components'

const mockRouter = { push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), dismissAll: jest.fn(), back: jest.fn(), canGoBack: () => true }
const mockLibrary = {
  history: jest.fn(), trash: jest.fn(), getSnapshot: () => mockApp.libraryState, reorderCues: jest.fn(), importSongs: jest.fn(), createShow: jest.fn(), updateSettings: jest.fn(), select: jest.fn(),
  waveform: jest.fn(), updateCue: jest.fn(), duplicateCue: jest.fn(), removeCue: jest.fn(), setTransition: jest.fn(), restoreRevision: jest.fn(),
}
const mockApp = {
  show: tenSongs as Show | null, set: tenSongs.sets[0] as Show['sets'][number] | null, library: mockLibrary, busy: false, liveSession: false, error: null, clearError: jest.fn(), retryLastTask: jest.fn(),
  previewState: null, previewPosition: { subscribe: () => () => undefined, get: () => null }, previewLibrarySong: jest.fn(), stopPreview: jest.fn(), preview: jest.fn(), setPreviewLevels: jest.fn(), scrub: jest.fn(),
  libraryState: { status: 'ready', saving: false, shows: [tenSongs] as readonly Show[], selectedShowId: tenSongs.id, selectedSetId: 'set-ten', controllerProfiles: [], settings: { ...DEFAULT_LIBRARY_SETTINGS, simpleModeSeen: true } as LibrarySettings },
  checks: {}, toggleCheck: jest.fn(), rehearsed: false, setRehearsed: jest.fn(), armShow: jest.fn(), beginRehearsal: jest.fn(), prepareTouchSession: jest.fn(),
  session: { phase: 'idle', engineAvailable: true, snapshot: null, detail: '' },
  runTask: jest.fn(async (work: () => Promise<unknown>) => { try { await work(); return true } catch { return false } }),
}
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }))
jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }))
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('../QuietModeControl', () => ({ QuietModeControl: () => null }))
jest.mock('../BackgroundReliabilityPanel', () => ({ BackgroundReliabilityPanel: () => null }))
jest.mock('../IncludedMusicPanel', () => ({ IncludedMusicPanel: () => null }))
const view = (page: ReactElement, simple: boolean) => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><SimpleModeContext.Provider value={simple}>{page}</SimpleModeContext.Provider></I18nProvider></SafeAreaInsetsContext.Provider>
const mount = async (page: ReactElement, simple = true) => { const screen = render(view(page, simple)); await act(async () => undefined); return screen }
type Screen = Awaited<ReturnType<typeof mount>>
const en = messages.en
const text = (key: MessageKey, values: Record<string, string | number> = {}) => Object.entries(values).reduce((value, [name, replacement]) => value.replace(`{${name}}`, String(replacement)), en[key] as string)
const press = (screen: Screen, name: string) => fireEvent.press(screen.getByRole('button', { name }))
const has = (screen: Screen, name: string) => screen.queryAllByRole('button', { name }).length > 0
const use = (show: Show) => { mockApp.show = show; mockApp.set = show.sets[0]!; mockApp.libraryState = { ...mockApp.libraryState, shows: [show] } }
const withSongs = (count: number, set: Partial<Show['sets'][number]> = {}): Show => { const ids = Array.from({ length: count }, (_, index) => `s-${index + 1}`); return { ...tenSongs, sets: [{ ...tenSongs.sets[0]!, cueOrder: ids, ...set }], cues: { ...tenSongs.cues, ...Object.fromEntries(ids.map((id, index) => [id, { ...tenSongs.cues['song-1'] as AudioCue, id, name: `Track ${index + 1}` }])) } } }
/** Everything a hand or a screen reader can act on, by the name it is read with. */
const controls = (screen: Screen) => new Set((['button', 'switch', 'adjustable', 'radio', 'checkbox', 'tab'] as const).flatMap((role) => screen.queryAllByRole(role).map((item) => String(item.props.accessibilityLabel ?? ''))).filter(Boolean))
/** Opens every closed row, again and again, until nothing is folded. */
const unfold = async (screen: Screen, found = new Set<string>()) => {
  for (let round = 0; round < 6; round += 1) {
    controls(screen).forEach((name) => found.add(name)); const closed = screen.queryAllByRole('button').filter((item) => item.props.accessibilityState?.expanded === false)
    if (!closed.length) break
    for (const row of closed) await act(async () => { fireEvent.press(row) })
  }
  controls(screen).forEach((name) => found.add(name)); return found
}
/** The clock that tells a hurried tap from a meant one. */
let ahead = 0; const later = (ms: number) => { ahead += ms }
beforeAll(() => { jest.spyOn(performance, 'now').mockImplementation(() => Date.now() + ahead) })
beforeEach(() => {
  jest.clearAllMocks(); use(tenSongs); Object.assign(mockApp, { busy: false, rehearsed: false, session: { phase: 'idle', engineAvailable: true, snapshot: null, detail: '' } })
  mockApp.libraryState = { ...mockApp.libraryState, settings: { ...DEFAULT_LIBRARY_SETTINGS, onboardingCompleted: true, simpleModeSeen: true } }
  mockLibrary.history.mockResolvedValue({ revisions: [] }); mockLibrary.trash.mockResolvedValue([]); mockLibrary.waveform.mockResolvedValue([0.2, 0.8]); mockLibrary.select.mockResolvedValue(undefined); mockLibrary.updateSettings.mockResolvedValue(undefined); mockLibrary.updateCue.mockResolvedValue(undefined)
  mockLibrary.importSongs.mockResolvedValue({ added: [], failures: [] }); mockApp.armShow.mockResolvedValue(true); mockApp.beginRehearsal.mockResolvedValue(true); mockApp.stopPreview.mockResolvedValue(undefined)
})

describe('the playlist in simple mode', () => {
  it('shows the songs, and five keys around them', async () => {
    const screen = await mount(<BuilderScreen />); const songs = tenSongs.sets[0]!.cueOrder.map((id) => en['editor.open'] + ' · ' + tenSongs.cues[id]!.name)
    expect([...controls(screen)].filter((name) => !songs.some((song) => song === name) && !name.includes(en['transition.title'].split('{')[0]!.trim()))).toEqual([en['simple.add'], en['simple.playlistMore'], en['mix.combine'], en['simple.rehearse'], en['simple.run'], en['nav.library'], en['nav.builder'], en['nav.more']])
    // A show with one playlist goes by its own name.
    expect(screen.getByRole('header', { name: 'Mind Show' })).toBeTruthy(); expect(screen.queryByText('Main playlist')).toBeNull(); expect(screen.getByText(en['simple.listHint'])).toBeTruthy()
  })
  it('writes between two songs only where one starts by itself, and the choice opens from there', async () => {
    const screen = await mount(<BuilderScreen />)
    expect(screen.queryByTestId('transition-song-1')).toBeNull(); fireEvent.press(screen.getByTestId('transition-song-3')); expect(screen.getAllByRole('radio')).toHaveLength(3)
  })
  it('keeps the name of the playlist, and the way to the others, once there are two', async () => {
    use({ ...tenSongs, sets: [...tenSongs.sets, { ...tenSongs.sets[0]!, id: 'second', name: 'Matinee' }] }); const screen = await mount(<BuilderScreen />)
    expect(screen.getByText('Mind Show')).toBeTruthy(); fireEvent.press(screen.getByRole('header', { name: 'Main playlist' })); expect(within(screen.UNSAFE_getByType(WorkflowDialog)).getByText('Matinee')).toBeTruthy()
  })
  it('has everything of the full page within reach', async () => {
    const full = await mount(<BuilderScreen />, false); const everything = await unfold(full); full.unmount()
    const screen = await mount(<BuilderScreen />); press(screen, en['simple.playlistMore']); const reached = await unfold(screen)
    press(screen, en['library.playlists']); controls(screen).forEach((name) => reached.add(name)); expect(screen.getByRole('header', { name: en['library.playlists'] })).toBeTruthy()
    // Import and Add songs are one act with two names, and so are Run and Start show. Managing one song moved to its page, which the next test follows, and what follows a song to its page as well.
    const moved = (name: string) => [en['builder.import'], en['nav.run'], en['nav.rehearsal']].includes(name) || name.startsWith(en['common.manage'] + ' · Song') || name.startsWith(en['transition.title'].split('{')[0]!.trim())
    for (const name of everything) if (!moved(name)) expect(reached).toContain(name)
  })
  it('leads from a song to moving, copying or deleting it', async () => {
    const screen = await mount(<BuilderScreen />); press(screen, en['editor.open'] + ' · Song 2'); await act(async () => { press(screen, en['simple.manage']) })
    await waitFor(() => expect(screen.UNSAFE_getByType(WorkflowDialog).props.title).toBe('Song 2'))
    for (const key of ['playlist.listen', 'common.duplicate', 'common.moveUp', 'common.moveDown', 'common.delete'] as const) expect(has(screen, en[key])).toBe(true)
  })
  it('manages a song as the Hit it was opened from, also when the playlist has it too', async () => {
    use({ ...tenSongs, sets: [{ ...tenSongs.sets[0]!, cueOrder: ['song-1', 'song-2'], hitCueIds: ['song-2'] }] }); const screen = await mount(<BuilderScreen />); expect(has(screen, en['editor.open'] + ' · Song 2')).toBe(true)
    await act(async () => { press(screen, en['use.library.editHit'] + ' · Song 2') }); await act(async () => { press(screen, en['simple.manage']) }); await waitFor(() => expect(screen.UNSAFE_getByType(WorkflowDialog).props.title).toBe('Song 2'))
    // Alone in the bank, it has nowhere to move to. In the playlist it would.
    expect(screen.getByRole('button', { name: en['common.moveUp'] })).toBeDisabled(); expect(screen.getByRole('button', { name: en['common.moveDown'] })).toBeDisabled()
  })
  it('restores an earlier version inside the sheet, with no second window over it', async () => {
    mockLibrary.history.mockResolvedValue({ revisions: [{ id: 'old', createdAt: '2026-10-24T08:00:00Z', prompt: 'old' }], nextCursor: null }); mockLibrary.restoreRevision.mockResolvedValue(undefined)
    const screen = await mount(<BuilderScreen />); press(screen, en['simple.playlistMore']); await act(async () => { press(screen, en['library.history']) }); const restore = () => screen.getByRole('button', { name: new RegExp(en['library.restoreRevision']) })
    fireEvent.press(restore()); expect(screen.UNSAFE_getAllByType(WorkflowDialog)).toHaveLength(1); expect(screen.getByText(en['history.restoreHelp'])).toBeTruthy(); expect(mockLibrary.restoreRevision).not.toHaveBeenCalled()
    await act(async () => { press(screen, en['library.restoreRevision']) }); expect(mockLibrary.restoreRevision).toHaveBeenCalledWith(tenSongs.id, 'old'); expect(screen.UNSAFE_queryByType(WorkflowDialog)).toBeNull()
  })
  it('offers a search once the list is long, and always from the sheet', async () => {
    use(withSongs(searchFrom)); const short = await mount(<BuilderScreen />); expect(has(short, en['use.library.findCue'])).toBe(false)
    press(short, en['simple.playlistMore']); press(short, en['use.library.findCue']); expect(short.queryByText(en['simple.playlistMore'])).toBeNull(); fireEvent.changeText(short.getByLabelText(en['use.library.findCue']), 'Track 7'); expect(short.getByText('Track 7')).toBeTruthy(); expect(short.queryByText('Track 1')).toBeNull(); short.unmount()
    use(withSongs(searchFrom + 1)); expect(has(await mount(<BuilderScreen />), en['use.library.findCue'])).toBe(true)
  })
  it('asks an empty playlist only for songs, in the words of the key', async () => {
    use(withSongs(0)); const screen = await mount(<BuilderScreen />); expect(screen.getByText(text('playlist.emptyHelp', { import: en['simple.add'] }))).toBeTruthy(); expect(has(screen, en['simple.run'])).toBe(false)
    await act(async () => { press(screen, en['simple.add']) }); expect(mockLibrary.importSongs).toHaveBeenCalledTimes(1); expect(has(screen, en['finder.title'])).toBe(true)
  })
})

describe('a song in simple mode', () => {
  // The file is as long as the song: nothing is cut away.
  beforeEach(() => { use({ ...tenSongs, media: Object.fromEntries(Object.entries(tenSongs.media).map(([id, asset]) => [id, { ...asset, durationMs: 60_000 }])) }) })
  const open = async (simple = true) => { const screen = await mount(<BuilderScreen />, simple); await act(async () => { press(screen, en['editor.open'] + ' · Song 2') }); return screen }
  it('is one page: hear it, set how loud it is, and four rows that say what they hold', async () => {
    const screen = await open(); for (const tab of ['audio', 'playback', 'details'] as const) expect(has(screen, en[`use.editor.${tab}`])).toBe(false)
    for (const key of ['transition.next', 'simple.startEnd', 'simple.nameCover', 'simple.songMore'] as const) expect(screen.getByRole('button', { name: en[key] }).props.accessibilityState.expanded).toBe(false)
    expect(screen.getByText(text('simple.wholeSong', { length: '1:00' }))).toBeTruthy(); expect(screen.getByText(en['simple.endsHint'])).toBeTruthy(); expect(screen.queryByText(en['studio.saved'])).toBeNull()
  })
  it('has every control of the three tabs', async () => {
    const full = await open(false); const everything = new Set<string>()
    for (const tab of ['audio', 'playback', 'details'] as const) { press(full, en[`use.editor.${tab}`]); await unfold(full, everything) }
    full.unmount(); const reached = await unfold(await open())
    // Two rows changed their name with their content: Trim is Start and end, Cover is Name, cover and notes.
    const renamed = new Set<string>([en['song.trim'], en['song.cover'], ...(['audio', 'playback', 'details'] as const).map((tab) => en[`use.editor.${tab}`])])
    expect(everything.size).toBeGreaterThan(40); for (const name of everything) if (!renamed.has(name)) expect(reached).toContain(name)
  })
  it('says how loud a song is in words, in steps that can be heard', async () => {
    const song = mockApp.show!.cues['song-2'] as AudioCue; use({ ...mockApp.show!, cues: { ...mockApp.show!.cues, 'song-2': { ...song, gainDb: SONG_DEFAULTS.gainDb } } })
    const screen = await open(); const volume = () => screen.getByRole('adjustable', { name: en['editor.volume'] }); expect(volume().props.accessibilityValue.text).toBe(en['simple.volume.normal'])
    const step = async (actionName: string) => { await act(async () => { fireEvent(volume(), 'accessibilityAction', { nativeEvent: { actionName } }) }) }; await step('increment'); expect(volume().props.accessibilityValue.text).toBe(en['simple.volume.louder1'])
    await step('decrement'); await step('decrement'); expect(volume().props.accessibilityValue.text).toBe(en['simple.volume.quieter1']); expect(screen.queryByText(/dB/)).toBeNull()
  })
  it('puts the keys that cut under the picture only while Start and end is open', async () => {
    const screen = await open(); expect(has(screen, en['studio.markStart'])).toBe(false); press(screen, en['simple.startEnd']); expect(has(screen, en['studio.markStart'])).toBe(true); expect(has(screen, en['studio.markEnd'])).toBe(true); expect(screen.getByText(en['simple.cutHint'])).toBeTruthy()
    press(screen, en['simple.startEnd']); expect(has(screen, en['studio.markStart'])).toBe(false)
  })
  it('says on the closed row that a time does not fit, and asks before leaving it', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); const screen = await open(); press(screen, en['simple.startEnd'])
    fireEvent.changeText(screen.getByLabelText(text('workflow.exactTiming', { name: en['editor.trimEnd'] })), '9:59'); press(screen, en['simple.startEnd'])
    expect(screen.getByText(en['song.stuckTime'])).toBeTruthy(); expect(screen.getByText(en['studio.notSaved'])).toBeTruthy(); press(screen, en['workflow.backPlaylist'])
    expect(alert).toHaveBeenCalledWith(en['song.stuckTitle'], en['song.stuckTime'], expect.any(Array)); expect(mockLibrary.updateCue).not.toHaveBeenCalled(); alert.mockRestore()
  })
  it('saves a new name from its row, and never plays by itself', async () => {
    const screen = await open(); press(screen, en['simple.nameCover']); fireEvent.changeText(screen.getByLabelText(en['common.name']), 'Opening')
    await act(async () => { fireEvent(screen.getByLabelText(en['common.name']), 'submitEditing') }); expect(mockLibrary.updateCue).toHaveBeenCalledWith(tenSongs.id, 'song-2', { name: 'Opening' }); expect(mockApp.preview).not.toHaveBeenCalled()
  })
})

describe('before the show in simple mode', () => {
  it('asks its one question with two keys, and Yes is the answer and the start', async () => {
    const screen = await mount(<PreflightScreen />); expect(screen.getByText(en['ready.question'])).toBeTruthy(); expect(screen.getByText(en['use.audio.media'])).toBeTruthy(); expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    // The key that opened this page was where these are now, so the same finger does not answer the question.
    press(screen, en['simple.yesStart']); press(screen, en['simple.rehearseFirst']); expect(mockRouter.push).not.toHaveBeenCalled(); expect(mockApp.setRehearsed).not.toHaveBeenCalled(); later(700)
    press(screen, en['simple.rehearseFirst']); expect(mockRouter.push).toHaveBeenCalledWith('/rehearsal'); expect(mockApp.setRehearsed).not.toHaveBeenCalled(); expect(mockApp.armShow).not.toHaveBeenCalled()
    await act(async () => { press(screen, en['simple.yesStart']) }); expect(mockApp.setRehearsed).toHaveBeenCalledWith(true); expect(mockApp.setRehearsed.mock.invocationCallOrder[0]).toBeLessThan(mockApp.armShow.mock.invocationCallOrder[0]!); expect(mockApp.armShow).toHaveBeenCalledWith(); expect(mockRouter.replace).toHaveBeenCalledWith('/run')
  })
  it('does not ask again once the show was rehearsed', async () => {
    mockApp.rehearsed = true; const screen = await mount(<PreflightScreen />); expect(screen.queryByText(en['ready.question'])).toBeNull(); expect(screen.getByText(en['use.preflight.ready'])).toBeTruthy()
    later(700); await act(async () => { press(screen, en['simple.start']) }); expect(mockApp.setRehearsed).not.toHaveBeenCalled(); expect(mockApp.armShow).toHaveBeenCalledTimes(1)
  })
  it('stays here when the show could not be made ready, and starts nothing without a phone that can play', async () => {
    mockApp.armShow.mockResolvedValue(false); const screen = await mount(<PreflightScreen />); later(700); await act(async () => { press(screen, en['simple.yesStart']) }); expect(mockApp.armShow).toHaveBeenCalledTimes(1); expect(mockRouter.replace).not.toHaveBeenCalled(); screen.unmount()
    mockApp.session = { ...mockApp.session, engineAvailable: false }; const silent = await mount(<PreflightScreen />); expect(silent.getByRole('button', { name: en['simple.yesStart'] })).toBeDisabled(); expect(silent.getByText(en['preflight.engineUnavailable'])).toBeTruthy()
  })
  it('says once that the playlist is empty, and offers no start', async () => {
    use(withSongs(0)); const screen = await mount(<PreflightScreen />); expect(screen.getAllByText(en['edge.playlistEmpty'])).toHaveLength(1); expect(screen.queryByText(en['ready.question'])).toBeNull(); expect(screen.getByRole('button', { name: en['simple.start'] })).toBeDisabled()
  })
  it('has every check of the full page in one row', async () => {
    const full = await mount(<PreflightScreen />, false); const everything = await unfold(full); full.unmount(); const reached = await unfold(await mount(<PreflightScreen />))
    const renamed = new Set<string>([en['preflight.arm'], en['preflight.recommended'], en['nav.run']]); for (const name of everything) if (!renamed.has(name)) expect(reached).toContain(name)
    expect(reached).toContain(en['preflight.venue'])
  })
})

describe('shows, settings and the first launch', () => {
  it('has Settings and Help on the More page, and every tool in two rows that say what they hold', async () => {
    const full = await mount(<MoreScreen />, false); const everything = await unfold(full); full.unmount(); const screen = await mount(<MoreScreen />)
    expect([...controls(screen)].slice(0, 4)).toEqual([en['more.settings'], en['help.title'], en['more.showTools'], en['more.music']]); expect(screen.getByText(new RegExp(en['more.controllers']))).toBeTruthy()
    // Run is a tab of the full app only: here a show starts from the playlist and from the first page.
    const reached = await unfold(screen); for (const name of everything) if (name !== en['nav.run']) expect(reached).toContain(name)
    press(screen, en['voice.title']); expect(mockRouter.push).toHaveBeenCalledWith('/voice')
  })
  it('starts the show of the day in one press from the first page', async () => {
    const screen = await mount(<LibraryScreen />); expect(has(screen, en['nav.rehearsal'])).toBe(false)
    await act(async () => { press(screen, en['simple.run']) }); expect(mockLibrary.select).toHaveBeenCalledWith(tenSongs.id, 'set-ten'); expect(mockRouter.push).toHaveBeenCalledWith('/preflight')
  })
  it('has three tabs, because Run starts from the playlist, and the page before the show belongs to it', async () => {
    const screen = await mount(<PreflightScreen />); expect(has(screen, en['nav.run'])).toBe(false); expect(screen.getByRole('button', { name: en['nav.builder'] }).props.accessibilityState.selected).toBe(true); press(screen, en['nav.builder']); expect(mockRouter.dismissTo).toHaveBeenCalledWith('/builder')
  })
  it('is one switch in Settings', async () => {
    const screen = await mount(<SettingsScreen />); const toggle = screen.getByRole('switch', { name: en['simple.title'] }); expect(toggle.props.accessibilityState.checked).toBe(true)
    await act(async () => { fireEvent(toggle, 'valueChange', false) }); expect(mockLibrary.updateSettings).toHaveBeenCalledWith({ simpleMode: false, simpleModeSeen: true })
  })
  it('tells people who knew the app what moved, once, with the way back beside it', async () => {
    mockApp.libraryState = { ...mockApp.libraryState, settings: { ...mockApp.libraryState.settings, simpleModeSeen: false } }
    for (const page of [<LibraryScreen key="l" />, <BuilderScreen key="b" />, <PreflightScreen key="p" />]) { const screen = await mount(page); expect(screen.getByText(en['simple.introBody'])).toBeTruthy(); screen.unmount() }
    const screen = await mount(<BuilderScreen />); await act(async () => { press(screen, en['simple.keepAll']) }); expect(mockLibrary.updateSettings).toHaveBeenLastCalledWith({ simpleMode: false, simpleModeSeen: true })
    await act(async () => { press(screen, en['simple.gotIt']) }); expect(mockLibrary.updateSettings).toHaveBeenLastCalledWith({ simpleMode: true, simpleModeSeen: true }); screen.unmount()
    mockApp.libraryState = { ...mockApp.libraryState, settings: { ...mockApp.libraryState.settings, simpleModeSeen: true } }; expect((await mount(<BuilderScreen />)).queryByText(en['simple.introBody'])).toBeNull()
  })
  it('opens the files of the phone from the first key, once', async () => {
    const empty = withSongs(0); mockApp.libraryState = { ...mockApp.libraryState, shows: [], settings: { ...mockApp.libraryState.settings, onboardingCompleted: false } }
    const welcome = await mount(<OnboardingScreen />); await act(async () => { press(welcome, en['simple.add']) }); expect(mockRouter.replace).toHaveBeenCalledWith('/builder'); welcome.unmount()
    use(empty); const playlist = await mount(<BuilderScreen />); expect(mockLibrary.importSongs).toHaveBeenCalledTimes(1); playlist.unmount()
    await mount(<BuilderScreen />); expect(mockLibrary.importSongs).toHaveBeenCalledTimes(1)
  })
})
