import { act, fireEvent, render } from '@testing-library/react-native'
import { SectionList } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import type { AudioCue, Show } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { tenSongs } from '../../../tests/support/ten-songs'
import { BuilderScreen } from '../library-screens'

const ids = Array.from({ length: 60 }, (_, index) => `n-${index + 1}`)
const mockShow: Show = { ...tenSongs, sets: [{ ...tenSongs.sets[0]!, cueOrder: ids, hitCueIds: [] }], cues: Object.fromEntries(ids.map((id, index) => [id, { ...tenSongs.cues['song-1'] as AudioCue, id, name: `Song ${index + 1}` }])) }
const mockApp = {
  show: mockShow, set: mockShow.sets[0]!, busy: false, liveSession: false, error: null, clearError: jest.fn(), retryLastTask: jest.fn(), previewState: null, previewLibrarySong: jest.fn(), stopPreview: jest.fn(),
  library: { history: jest.fn().mockResolvedValue({ items: [] }), getSnapshot: jest.fn(), reorderCues: jest.fn() },
  libraryState: { status: 'ready', saving: false, shows: [mockShow], selectedShowId: mockShow.id, selectedSetId: 'set-ten', settings: { locale: 'en', theme: 'darkBlue' } },
  runTask: async (work: () => Promise<unknown>) => { try { await work(); return true } catch { return false } },
}
/** The song page, as far as the playlist sees it: it can step to another song, and it can be closed. */
let mockEditor: { cue: AudioCue; onOpenSong: (id: string) => void; onClose: () => void } | null = null
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() }) }))
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('../song-editor', () => ({ SongEditor: (props: NonNullable<typeof mockEditor>) => { mockEditor = props; return null } }))
const view = () => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><BuilderScreen /></I18nProvider></SafeAreaInsetsContext.Provider>
beforeEach(() => { jest.useFakeTimers(); mockEditor = null })
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks() })

it('opens the playlist again where the song that was just edited stands, not at its top', () => {
  const scroll = jest.spyOn(SectionList.prototype, 'scrollToLocation').mockImplementation(() => undefined)
  const screen = render(view()); const laidOut = () => act(() => { screen.getByTestId('collection-viewport').props.onContentSizeChange(390, 6000) })
  laidOut(); expect(scroll).not.toHaveBeenCalled()
  // Two songs from the top needs no scrolling at all.
  fireEvent.press(screen.getByRole('button', { name: messages.en['editor.open'] + ' · Song 2' })); act(() => mockEditor!.onClose())
  laidOut(); expect(scroll).not.toHaveBeenCalled(); expect(screen.queryByText('Song 41')).toBeNull()
  // Stepping through the songs on their own page, and closing it at the 41st.
  fireEvent.press(screen.getByRole('button', { name: messages.en['editor.open'] + ' · Song 2' })); act(() => mockEditor!.onOpenSong('n-41')); act(() => mockEditor!.onClose())
  expect(screen.getByText('Song 41')).toBeTruthy(); laidOut()
  expect(scroll.mock.calls).toEqual([[{ sectionIndex: 0, itemIndex: 41, viewPosition: 0.35, animated: false }]])
  // Only once: the list that is open never jumps by itself.
  laidOut(); expect(scroll).toHaveBeenCalledTimes(1)
})
