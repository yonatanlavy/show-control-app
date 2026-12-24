import { act, fireEvent, render, within } from '@testing-library/react-native'
import { AppState, StyleSheet } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { size } from '../../design'
import type { AudioCue, Show } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { tenSongs } from '../../../tests/support/ten-songs'
import { BuilderScreen } from '../library-screens'
import { WorkflowDialog } from '../workflow-components'

const named = (names: readonly string[], hits: readonly string[] = []): Show => ({ ...tenSongs, sets: [{ ...tenSongs.sets[0]!, cueOrder: names.map((_, index) => `n-${index}`), hitCueIds: hits.map((_, index) => `h-${index}`) }],
  cues: Object.fromEntries([...names.map((name, index) => [`n-${index}`, name]), ...hits.map((name, index) => [`h-${index}`, name])].map(([id, name]) => [id, { ...tenSongs.cues['song-1'] as AudioCue, id: id!, name: name! }])) })
const mockLibrary = { history: jest.fn().mockResolvedValue({ items: [] }), getSnapshot: jest.fn(), reorderCues: jest.fn() }
const mockApp = {
  show: tenSongs as Show, set: tenSongs.sets[0]!, library: mockLibrary, busy: false, liveSession: false, error: null, clearError: jest.fn(), retryLastTask: jest.fn(),
  previewState: null as { cueId: string; phase: string } | null, previewLibrarySong: jest.fn(), stopPreview: jest.fn(),
  libraryState: { status: 'ready', saving: false, shows: [tenSongs] as readonly Show[], selectedShowId: tenSongs.id, selectedSetId: 'set-ten', settings: { locale: 'en', theme: 'darkBlue' } },
  runTask: async (work: () => Promise<unknown>) => { try { await work(); return true } catch { return false } },
}
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() }) }))
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('../song-editor', () => ({ SongEditor: () => null }))
const view = () => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><BuilderScreen /></I18nProvider></SafeAreaInsetsContext.Provider>
const use = (show: Show) => { mockApp.show = show; mockApp.set = show.sets[0]!; mockApp.libraryState = { ...mockApp.libraryState, shows: [show] } }
beforeEach(() => { jest.useFakeTimers(); jest.clearAllMocks(); use(tenSongs); mockApp.busy = false; mockApp.previewState = null; mockLibrary.history.mockResolvedValue({ items: [] }); mockApp.previewLibrarySong.mockResolvedValue(undefined); mockApp.stopPreview.mockResolvedValue(undefined) })
afterEach(() => { jest.useRealTimers() })
const en = messages.en

describe('the playlist gives its room to the songs', () => {
  it('names the show, the playlist, its songs and its length once, and opens the playlists from the name', () => {
    const screen = render(view())
    expect(screen.getByText('Mind Show')).toBeTruthy(); expect(screen.getByRole('header', { name: 'Main playlist' })).toBeTruthy(); expect(screen.getByText('10 songs')).toBeTruthy(); expect(screen.getByText('10:00')).toBeTruthy()
    // One list needs no heading, and searching waits behind its key.
    expect(screen.queryByRole('header', { name: en['refine.songs'] })).toBeNull(); expect(screen.queryByTestId('collection-search')).toBeNull()
    fireEvent.press(screen.getByRole('header', { name: 'Main playlist' })); expect(within(screen.UNSAFE_getByType(WorkflowDialog)).getByRole('header', { name: en['library.playlists'] })).toBeTruthy()
  })
  it('lets the search take the place of the name, keeps Run where it is, and puts both back', () => {
    const screen = render(view()); fireEvent.press(screen.getByRole('button', { name: en['use.library.findCue'] }))
    const field = screen.getByLabelText(en['use.library.findCue']); expect(field.props.autoFocus).toBe(true); expect(screen.queryByRole('header', { name: 'Main playlist' })).toBeNull(); expect(screen.getAllByRole('button', { name: en['nav.run'] }).length).toBeGreaterThan(0)
    fireEvent.changeText(field, 'Song 10'); expect(screen.getByText('1 of 10 entries')).toBeTruthy()
    fireEvent.press(screen.getByRole('button', { name: en['use.library.clearSearch'] })); expect(screen.getByRole('header', { name: 'Main playlist' })).toBeTruthy(); expect(screen.getByText('Song 1')).toBeTruthy()
  })
  it('keeps the line between two songs a full target that never reaches the menu key above it', () => {
    const screen = render(view()); const line = StyleSheet.flatten(screen.getByTestId('transition-song-1').props.style)
    expect(line.minHeight).toBe(size.control); expect(line.marginEnd).toBe(size.control)
  })
})

describe('one number per song', () => {
  it('takes the file number off a name that stands beside the same number, for the eye only', () => {
    use(named(['01 Walk-in', '03 Moved here', '3 Rings', '04_Finale'], ['01 Sting'])); const screen = render(view())
    // A song that was moved keeps only its place here: two different numbers would read as two songs.
    for (const name of ['Walk-in', 'Moved here', '3 Rings', 'Finale', 'Sting']) expect(screen.getByText(name)).toBeTruthy()
    // Said once, in full, exactly as it was saved. Searching finds it by that name too.
    expect(screen.getByRole('button', { name: en['editor.open'] + ' · 01 Walk-in' })).toBeTruthy()
    fireEvent.press(screen.getByRole('button', { name: en['use.library.findCue'] })); fireEvent.changeText(screen.getByLabelText(en['use.library.findCue']), '04_fin'); expect(screen.getByText('Finale')).toBeTruthy(); expect(screen.queryByText('Walk-in')).toBeNull()
  })
  it('reads the tenth file like the others when the playlist numbers its files', () => {
    use(named([...Array.from({ length: 9 }, (_, index) => `0${index + 1} Song`), '10 Bows'])); const screen = render(view())
    fireEvent.press(screen.getByRole('button', { name: en['use.library.findCue'] })); fireEvent.changeText(screen.getByLabelText(en['use.library.findCue']), 'bows'); expect(screen.getByText('Bows')).toBeTruthy()
  })
})

describe('listening to one song from its menu', () => {
  const menu = (screen: ReturnType<typeof render>) => { fireEvent.press(screen.getByRole('button', { name: en['common.manage'] + ' · Song 2' })) }
  it('plays only on that press, turns into Stop, and stops on it', async () => {
    const screen = render(view()); menu(screen); expect(mockApp.previewLibrarySong).not.toHaveBeenCalled()
    await act(async () => { fireEvent.press(screen.getByRole('button', { name: en['playlist.listen'] })) }); expect(mockApp.previewLibrarySong.mock.calls).toEqual([[tenSongs.id, 'song-2']])
    mockApp.previewState = { cueId: 'song-2', phase: 'playing' }; screen.rerender(view()); expect(screen.queryByRole('button', { name: en['playlist.listen'] })).toBeNull()
    await act(async () => { fireEvent.press(screen.getByRole('button', { name: en['playlist.stopListening'] })) }); expect(mockApp.stopPreview).toHaveBeenCalledTimes(1)
    mockApp.previewState = { cueId: 'song-2', phase: 'stopped' }; screen.rerender(view()); expect(screen.getByRole('button', { name: en['playlist.listen'] })).toBeTruthy()
  })
  it.each<[string, (screen: ReturnType<typeof render>) => void]>([
    ['the sheet closes', (screen) => fireEvent.press(screen.getByRole('button', { name: en['common.close'] }))],
    ['the screen goes', (screen) => screen.unmount()],
    ['deleting is asked for', (screen) => fireEvent.press(screen.getByRole('button', { name: en['common.delete'] }))],
    ['the phone turns to something else', () => (AppState.addEventListener as jest.Mock).mock.calls.filter(([name]) => name === 'change').forEach(([, listener]) => listener('background'))],
  ])('goes quiet when %s', async (_name, leave) => {
    jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }))
    const screen = render(view()); menu(screen); await act(async () => { fireEvent.press(screen.getByRole('button', { name: en['playlist.listen'] })) }); mockApp.previewState = { cueId: 'song-2', phase: 'playing' }; screen.rerender(view())
    await act(async () => leave(screen)); expect(mockApp.stopPreview).toHaveBeenCalledTimes(1)
  })
  it('does not stop anything when nothing was played', async () => { const screen = render(view()); menu(screen); await act(async () => { fireEvent.press(screen.getByRole('button', { name: en['common.close'] })) }); expect(mockApp.stopPreview).not.toHaveBeenCalled() })
})

it('mentions the name rule only when a name breaks it', () => {
  const screen = render(view()); fireEvent.press(screen.getByRole('button', { name: en['library.playlists'] })); const dialog = within(screen.UNSAFE_getByType(WorkflowDialog))
  expect(dialog.queryByText(en['use.library.nameLimit'])).toBeNull(); fireEvent.changeText(dialog.getByLabelText(en['common.name']), 'x'.repeat(201)); expect(dialog.getByText(en['use.library.nameLimit'])).toBeTruthy()
})
