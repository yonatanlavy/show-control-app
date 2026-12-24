import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { applyTransition, type Show, type SongTransition } from '../../domain'
import { I18nProvider, messages, type MessageKey } from '../../i18n'
import type { SongsImportOptions } from '../../library/types'
import type { FeedbackOptions } from '../feedback'
import { tenSongs } from '../../../tests/support/ten-songs'
import { BuilderScreen } from '../library-screens'
import { WorkflowDialog } from '../workflow-components'

const mockLibrary = { setTransition: jest.fn(), importSongs: jest.fn(), history: jest.fn().mockResolvedValue({ items: [] }), getSnapshot: jest.fn() }
const mockNotices: unknown[] = []
const mockApp = {
  show: tenSongs as Show, set: tenSongs.sets[0]!, library: mockLibrary, busy: false, error: null, clearError: jest.fn(), retryLastTask: jest.fn(),
  libraryState: { status: 'ready', saving: false, shows: [tenSongs] as readonly Show[], selectedShowId: tenSongs.id, selectedSetId: 'set-ten', settings: { locale: 'en', theme: 'darkBlue' } },
  runTask: async (work: () => Promise<unknown>, options?: FeedbackOptions) => { try { const result = await work(); if (!options?.silent && result !== null) mockNotices.push(options?.describe?.(result) ?? null); return true } catch { return false } },
}
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() }) }))
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
const view = () => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><BuilderScreen /></I18nProvider></SafeAreaInsetsContext.Provider>
const text = (key: MessageKey, values: Record<string, string> = {}) => Object.entries(values).reduce((value, [name, replacement]) => value.replace(`{${name}}`, replacement), messages.en[key])
const use = (show: Show) => { mockApp.show = show; mockApp.set = show.sets[0]!; mockApp.libraryState = { ...mockApp.libraryState, shows: [show] } }
beforeEach(() => {
  jest.clearAllMocks(); mockNotices.length = 0; use(tenSongs)
  mockLibrary.history.mockResolvedValue({ items: [] })
  mockLibrary.setTransition.mockImplementation(async (_show: string, set: string, from: string, transition: SongTransition) => { use(applyTransition(mockApp.show, set, from, transition)) })
})
const gap = (screen: ReturnType<typeof render>, id: string) => screen.getByTestId(`transition-${id}`)

describe('the line between two songs', () => {
  it('shows the one crossfade among songs that wait, and no line after the last song', () => {
    const screen = render(view())
    expect(within(gap(screen, 'song-1')).getByText(messages.en['live.endWaits'])).toBeTruthy()
    expect(within(gap(screen, 'song-3')).getByText('Crossfades into 04 (2 s)')).toBeTruthy()
    expect(within(gap(screen, 'song-4')).getByText(messages.en['live.endWaits'])).toBeTruthy()
    expect(screen.queryByTestId('transition-song-10')).toBeNull()
    // The line says it once; the rows no longer carry two separate chips.
    expect(screen.queryByText('Crossfade')).toBeNull(); expect(screen.queryByText('Autoplay')).toBeNull()
  })
  it('sets a crossfade with one choice, and clears both halves with another', async () => {
    const screen = render(view()); fireEvent.press(gap(screen, 'song-6'))
    const dialog = () => within(screen.UNSAFE_getByType(WorkflowDialog))
    expect(dialog().getByRole('header', { name: text('transition.title', { name: 'Song 6' }) })).toBeTruthy()
    expect(dialog().getByRole('radio', { name: messages.en['transition.wait'] }).props.accessibilityState.checked).toBe(true)
    fireEvent.press(dialog().getByRole('radio', { name: messages.en['transition.crossfade'] }))
    await waitFor(() => expect(mockLibrary.setTransition).toHaveBeenCalledWith(tenSongs.id, 'set-ten', 'song-6', { kind: 'crossfade', ms: 2000 }))
    screen.rerender(view())
    expect(dialog().getByRole('radio', { name: messages.en['transition.crossfade'] }).props.accessibilityState.checked).toBe(true)
    expect(dialog().getByRole('adjustable', { name: messages.en['editor.crossfadeDuration'] })).toBeTruthy()
    expect(within(gap(screen, 'song-6')).getByText('Crossfades into 07 (2 s)')).toBeTruthy()
    fireEvent.press(dialog().getByRole('radio', { name: messages.en['transition.wait'] }))
    await waitFor(() => expect(mockLibrary.setTransition).toHaveBeenLastCalledWith(tenSongs.id, 'set-ten', 'song-6', { kind: 'wait' }))
    const seven = mockApp.show.cues['song-7']!; expect(seven.type === 'audio' && seven.autoPlay).toBe(false)
    // Choosing what is already chosen writes nothing.
    screen.rerender(view()); fireEvent.press(dialog().getByRole('radio', { name: messages.en['transition.wait'] })); expect(mockLibrary.setTransition).toHaveBeenCalledTimes(2)
    expect(mockNotices).toEqual([])
  })
  it('says that a looping song does not move on by itself', () => {
    const third = tenSongs.cues['song-3']!; if (third.type !== 'audio') throw new Error('fixture')
    use({ ...tenSongs, cues: { ...tenSongs.cues, 'song-3': { ...third, endBehavior: 'loop' } } })
    const screen = render(view()); expect(within(gap(screen, 'song-3')).getByText(messages.en['use.editor.loopEnd'])).toBeTruthy()
    fireEvent.press(gap(screen, 'song-3')); expect(screen.getByText(messages.en['refine.loopCrossfade'])).toBeTruthy()
  })
  it('hides the lines while searching, when neighbours on screen are not neighbours in the show', () => {
    const screen = render(view()); fireEvent.press(screen.getByRole('button', { name: messages.en['use.library.findCue'] })); fireEvent.changeText(screen.getByLabelText(messages.en['use.library.findCue']), 'Song 1')
    expect(screen.queryByTestId('transition-song-1')).toBeNull()
  })
})

describe('adding several songs', () => {
  it('shows one progress line, then names what could not be added and retries only that', async () => {
    let finish!: (value: unknown) => void; const failed = { sourceUri: 'file:///07.flac', displayName: '07 Walk-out.flac' }
    mockLibrary.importSongs.mockImplementationOnce((_show: string, _set: string, options: SongsImportOptions) => { options.onProgress?.({ done: 7, total: 10 }); return new Promise((resolve) => { finish = resolve }) })
    const screen = render(view()); fireEvent.press(screen.getByRole('button', { name: messages.en['builder.import'] })); fireEvent.press(screen.getByRole('button', { name: messages.en['builder.import'] }))
    expect(mockLibrary.importSongs).toHaveBeenCalledTimes(1); expect(mockLibrary.importSongs).toHaveBeenCalledWith(tenSongs.id, 'set-ten', expect.not.objectContaining({ picked: expect.anything() }))
    expect(screen.getByText('Adding 7 of 10')).toBeTruthy()
    await act(async () => finish({ added: ['01', '02'], failures: [{ file: failed, reason: 'low storage' }] }))
    expect(mockNotices).toEqual([{ message: 'import.addedCount', values: { count: 2 } }]); expect(screen.queryByText('Adding 7 of 10')).toBeNull()
    expect(screen.getByText('07 Walk-out.flac')).toBeTruthy(); expect(screen.getByText(messages.en['error.lowStorage'])).toBeTruthy()
    mockLibrary.importSongs.mockResolvedValueOnce({ added: ['07 Walk-out'], failures: [] })
    await act(async () => { fireEvent.press(screen.getByRole('button', { name: messages.en['common.retry'] })) })
    expect(mockLibrary.importSongs).toHaveBeenLastCalledWith(tenSongs.id, 'set-ten', expect.objectContaining({ picked: [failed] }))
    expect(mockNotices.at(-1)).toEqual({ message: 'import.added', values: { name: '07 Walk-out' } }); expect(screen.queryByText('07 Walk-out.flac')).toBeNull()
  })
  it('can stop a long import, and says nothing when the picker is closed', async () => {
    let signal!: AbortSignal; let stop!: (error: Error) => void
    mockLibrary.importSongs.mockImplementationOnce((_show: string, _set: string, options: SongsImportOptions) => { signal = options.signal!; options.onProgress?.({ done: 1, total: 10 }); return new Promise((_resolve, reject) => { stop = reject }) })
    const screen = render(view()); fireEvent.press(screen.getByRole('button', { name: messages.en['builder.import'] }))
    fireEvent.press(screen.getByRole('button', { name: messages.en['common.cancel'] })); expect(signal.aborted).toBe(true)
    await act(async () => stop(new DOMException('Cancelled', 'AbortError'))); expect(screen.queryByText('Adding 1 of 10')).toBeNull()
    mockLibrary.importSongs.mockResolvedValueOnce(null); await act(async () => { fireEvent.press(screen.getByRole('button', { name: messages.en['builder.import'] })) })
    expect(mockNotices).toEqual([])
  })
})
