import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { sampleShow, type AudioCue } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS } from '../../library/types'
import { AssistantScreen, MusicScreen } from '../service-screens'

const mockExecute = jest.fn(); const mockArtwork = jest.fn(); const mockMusic = jest.fn()
// Like the app: the work that failed is kept, and Retry in the notice runs that same work again.
let mockFailed: (() => Promise<unknown>) | null = null
const mockRunTask = async (work: () => Promise<unknown>) => { try { await work(); mockFailed = null; return true } catch (error) { if ((error as Error).name !== 'AbortError') mockFailed = work; return false } }
const mockApp: Record<string, unknown> = {}
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('../library-screens', () => ({ EmptySelection: () => null, HistoryPanel: () => null, OperationStatus: () => null }))
jest.mock('../audience-display', () => ({ AudienceDisplayPanel: () => null }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }), useLocalSearchParams: () => ({}) }))
jest.mock('../../ai', () => ({ ...jest.requireActual('../../ai'), AiAssistant: { execute: (...args: unknown[]) => mockExecute(...args) }, generateArtwork: (...args: unknown[]) => mockArtwork(...args), generateMusic: (...args: unknown[]) => mockMusic(...args) }))

const en = messages.en
const names = ['Walk-in', 'Prediction', 'Finale']
const cues = Object.fromEntries(names.map((name) => [name, { ...(sampleShow.cues.opening as AudioCue), id: name, name, artworkAssetId: undefined }]))
const show = { ...sampleShow, cues, sets: [{ ...sampleShow.sets[0]!, cueOrder: names, hitCueIds: [] }] }
const open = (page: React.ReactNode) => render(<I18nProvider>{page}</I18nProvider>)
const key = (name: string) => screen.getByRole('button', { name })
const retry = () => act(async () => { void mockRunTask(mockFailed!); await Promise.resolve() })
const offline = () => new Error('Offline: openai could not be reached')

beforeEach(() => {
  jest.clearAllMocks(); mockFailed = null
  Object.assign(mockApp, { show, set: show.sets[0], busy: false, error: null, runTask: mockRunTask, libraryState: { status: 'ready', saving: false, settings: DEFAULT_LIBRARY_SETTINGS },
    library: { listPrompts: jest.fn().mockResolvedValue([]), recordPrompt: jest.fn().mockResolvedValue(undefined), getSnapshot: () => ({ shows: [show] }), importVisual: jest.fn(async () => ({ id: 'cover' })), updateCue: jest.fn(async () => show), importAudio: jest.fn(async () => show) } })
})

describe('a question that smart editing asks back', () => {
  it('keeps the first answer when a second question follows', async () => {
    mockExecute.mockResolvedValueOnce({ kind: 'clarification', text: 'Which song?', choices: ['Walk-in', 'Finale'] }).mockResolvedValueOnce({ kind: 'clarification', text: 'How much quieter?', choices: ['A little', 'Half'] }).mockResolvedValueOnce({ kind: 'answer', text: 'Done' })
    open(<AssistantScreen />)
    fireEvent.changeText(screen.getByLabelText(en['ai.prompt']), 'Make one song quieter'); fireEvent.press(key(en['ai.submit']))
    fireEvent.press(await screen.findByRole('button', { name: 'Finale' })); fireEvent.press(await screen.findByRole('button', { name: 'Half' }))
    await waitFor(() => expect(mockExecute).toHaveBeenCalledTimes(3))
    expect((mockExecute.mock.calls[2]![0] as { prompt: string }).prompt.split('\n')).toEqual(['Make one song quieter', 'Which song?', 'Finale', 'How much quieter?', 'Half'])
  })
})

describe('Retry after a request that failed on the way', () => {
  it('makes only the covers that are still missing, and does not pay again for the finished ones', async () => {
    mockArtwork.mockResolvedValueOnce({ uri: 'file:///1.png' }).mockResolvedValueOnce({ uri: 'file:///2.png' }).mockRejectedValueOnce(offline()).mockResolvedValue({ uri: 'file:///3.png' })
    open(<AssistantScreen />)
    fireEvent.press(key(en['editor.media'])); fireEvent.press(key(en['ai.missingCovers']))
    await waitFor(() => expect(mockFailed).not.toBeNull())
    await retry(); await waitFor(() => expect(mockFailed).toBeNull())
    expect(mockArtwork.mock.calls.map(([input]) => (input as { prompt: string }).prompt)).toEqual(['Walk-in', 'Prediction', 'Finale', 'Finale'])
  })
  it.each(['smart editing', 'the music page'])('can be cancelled on %s, and does not start beside a new request', async (page) => {
    const request = page === 'smart editing' ? mockExecute : mockMusic
    request.mockRejectedValueOnce(offline()).mockReturnValue(new Promise(() => undefined))
    open(page === 'smart editing' ? <AssistantScreen /> : <MusicScreen />)
    fireEvent.changeText(screen.getByLabelText(en[page === 'smart editing' ? 'ai.prompt' : 'music.description']), 'Louder opener')
    const send = () => key(en[page === 'smart editing' ? 'ai.submit' : 'music.generate'])
    fireEvent.press(send()); await waitFor(() => expect(mockFailed).not.toBeNull())
    await retry()
    expect(send()).toBeDisabled()
    fireEvent.press(key(en['common.cancel']))
    expect((request.mock.calls[1]![0] as { signal: AbortSignal }).signal.aborted).toBe(true)
  })
})
