import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { sampleShow } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS } from '../../library/types'
import { AssistantScreen, MusicScreen, ProviderKeysScreen } from '../service-screens'

const mockGetKey = jest.fn<Promise<string | null>, [string]>()
const mockSetKey = jest.fn().mockResolvedValue(undefined)
const mockGenerate = jest.fn()
const mockExecute = jest.fn()
const mockApp: { library: Record<string, jest.Mock> } & Record<string, unknown> = { show: sampleShow, set: sampleShow.sets[0], library: {}, libraryState: { status: 'ready', saving: false, settings: DEFAULT_LIBRARY_SETTINGS }, busy: false, error: null, clearError: jest.fn(), retryLastTask: jest.fn(), runTask: async (work: () => Promise<unknown>) => { await work(); return true } }
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('../library-screens', () => ({ EmptySelection: () => null, HistoryPanel: () => null, OperationStatus: () => null }))
jest.mock('../audience-display', () => ({ AudienceDisplayPanel: () => null }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }), useLocalSearchParams: () => ({}) }))
jest.mock('../../ai', () => ({ ...jest.requireActual('../../ai'), ProviderKeys: { get: (provider: string) => mockGetKey(provider), set: (...args: unknown[]) => mockSetKey(...args) }, generateMusic: (...args: unknown[]) => mockGenerate(...args), AiAssistant: { execute: (...args: unknown[]) => mockExecute(...args) } }))
const wrap = (content: React.ReactNode) => <I18nProvider>{content}</I18nProvider>

describe('lane 5 provider keys', () => {
  beforeEach(() => { jest.clearAllMocks(); mockGetKey.mockResolvedValue(null) })
  it('saves a key pasted with a trailing newline, as the trimmed key', async () => {
    const screen = render(wrap(<ProviderKeysScreen />))
    await waitFor(() => expect(screen.getByLabelText('OpenAI').props.editable).not.toBe(false))
    fireEvent.changeText(screen.getByLabelText('OpenAI'), '  sk-test-key\n')
    const save = screen.getByRole('button', { name: `${messages.en['common.save']} · OpenAI` })
    expect(save).toBeEnabled()
    fireEvent.press(save)
    await waitFor(() => expect(mockSetKey).toHaveBeenCalledWith('openai', 'sk-test-key'))
  })
  it('still refuses a key with a line break inside it', async () => {
    const screen = render(wrap(<ProviderKeysScreen />))
    await waitFor(() => expect(screen.getByLabelText('OpenAI').props.editable).not.toBe(false))
    fireEvent.changeText(screen.getByLabelText('OpenAI'), 'sk-one\nsk-two')
    expect(screen.getByRole('button', { name: `${messages.en['common.save']} · OpenAI` })).toBeDisabled()
  })
})

describe('lane 5 music generation', () => {
  it('starts one paid generation when Generate is tapped twice', async () => {
    mockGenerate.mockReturnValue(new Promise(() => undefined))
    mockApp.library = { recordPrompt: jest.fn().mockResolvedValue(undefined), importAudio: jest.fn() }
    const screen = render(wrap(<MusicScreen />))
    fireEvent.changeText(screen.getByLabelText(messages.en['music.description']), 'Warm instrumental entrance')
    const generate = screen.getByRole('button', { name: messages.en['music.generate'] })
    // Both taps land before React commits the disabled state.
    act(() => { fireEvent.press(generate); fireEvent.press(generate) })
    await waitFor(() => expect(mockGenerate).toHaveBeenCalled())
    await Promise.resolve()
    expect(mockApp.library.recordPrompt).toHaveBeenCalledTimes(1)
    expect(mockGenerate).toHaveBeenCalledTimes(1)
  })
})

describe('lane 5 assistant requests', () => {
  it('sends one assistant request when Submit is tapped twice', async () => {
    mockExecute.mockReturnValue(new Promise(() => undefined))
    mockApp.library = { listPrompts: jest.fn().mockResolvedValue([]), recordPrompt: jest.fn(), getSnapshot: jest.fn(), updateSettings: jest.fn() }
    const screen = render(wrap(<AssistantScreen />))
    fireEvent.changeText(screen.getByLabelText(messages.en['ai.prompt']), 'Make the opener louder')
    const submit = screen.getByRole('button', { name: messages.en['ai.submit'] })
    act(() => { fireEvent.press(submit); fireEvent.press(submit) })
    await waitFor(() => expect(mockExecute).toHaveBeenCalled())
    await Promise.resolve()
    expect(mockExecute).toHaveBeenCalledTimes(1)
  })
})

describe('lane 5 assistant history restore', () => {
  it('restores the earlier version once when Restore is tapped twice', async () => {
    const entry = { id: 'prompt-1', showId: sampleShow.id, prompt: 'Louder opener', response: 'Done', kind: 'edit', beforeRevisionId: 'revision-1', createdAt: '2026-12-01T10:00:00.000Z' }
    const restoreRevision = jest.fn(() => new Promise(() => undefined))
    mockApp.library = { listPrompts: jest.fn().mockResolvedValue([entry]), restoreRevision, recordPrompt: jest.fn(), getSnapshot: jest.fn(), updateSettings: jest.fn() }
    const screen = render(wrap(<AssistantScreen />))
    fireEvent.press(screen.getByRole('button', { name: messages.en['ai.history'] }))
    const open = await waitFor(() => screen.getAllByRole('button', { name: new RegExp(messages.en['history.restoreDated'].replace('{date}', '.+')) })[0]!)
    fireEvent.press(open)
    const confirm = screen.getAllByRole('button', { name: messages.en['library.restoreRevision'] }).at(-1)!
    act(() => { fireEvent.press(confirm); fireEvent.press(confirm) })
    await waitFor(() => expect(restoreRevision).toHaveBeenCalled())
    expect(restoreRevision).toHaveBeenCalledTimes(1)
  })
})
