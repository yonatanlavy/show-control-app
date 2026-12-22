import { fireEvent, render, waitFor } from '@testing-library/react-native'
import { sampleShow } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS } from '../../library/types'
import { ProviderKeysScreen } from '../service-screens'

const mockGetKey = jest.fn<Promise<string | null>, [string]>()
const mockSetKey = jest.fn().mockResolvedValue(undefined)
const mockApp = { show: sampleShow, set: sampleShow.sets[0], library: {}, libraryState: { status: 'ready', saving: false, settings: DEFAULT_LIBRARY_SETTINGS }, busy: false, error: null, clearError: jest.fn(), retryLastTask: jest.fn(), runTask: async (work: () => Promise<unknown>) => { await work(); return true } }
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }), useLocalSearchParams: () => ({}) }))
jest.mock('../../ai', () => ({ ...jest.requireActual('../../ai'), ProviderKeys: { get: (provider: string) => mockGetKey(provider), set: (...args: unknown[]) => mockSetKey(...args) } }))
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
