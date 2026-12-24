import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { sampleShow, type AudioCue } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS } from '../../library/types'
import { AssistantScreen } from '../service-screens'

const mockExecute = jest.fn()
const mockRunTask = async (work: () => Promise<unknown>) => { await work(); return true }
const mockApp: Record<string, unknown> = {}
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('../library-screens', () => ({ EmptySelection: () => null, HistoryPanel: () => null, OperationStatus: () => null }))
jest.mock('../audience-display', () => ({ AudienceDisplayPanel: () => null }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }), useLocalSearchParams: () => ({}) }))
jest.mock('../../ai', () => ({ ...jest.requireActual('../../ai'), AiAssistant: { execute: (...args: unknown[]) => mockExecute(...args) } }))

const en = messages.en
const names = ['Walk-in', 'Prediction', 'Finale']
const cues = Object.fromEntries(names.map((name) => [name, { ...(sampleShow.cues.opening as AudioCue), id: name, name, artworkAssetId: undefined }]))
const show = { ...sampleShow, cues, sets: [{ ...sampleShow.sets[0]!, cueOrder: names, hitCueIds: [] }] }
const open = (page: React.ReactNode) => render(<I18nProvider>{page}</I18nProvider>)
const key = (name: string) => screen.getByRole('button', { name })

beforeEach(() => {
  jest.clearAllMocks()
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
