import { act, fireEvent, render } from '@testing-library/react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { sampleShow, type Show } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { phoneLocale } from '../../i18n/phone-locale'
import { OnboardingScreen } from '../screens'

let mockLanguage: string | null = 'en'
jest.mock('expo-localization', () => ({ getLocales: () => mockLanguage === null ? [] : [{ languageCode: mockLanguage }] }))
const mockReplace = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace, push: jest.fn() }) }))
let mockShows: readonly Show[] = []; let mockLast: (() => Promise<unknown>) | null = null
const mockLibrary = { getSnapshot: () => ({ shows: mockShows }), createShow: jest.fn(), updateSettings: jest.fn() }
const mockApp = { library: mockLibrary, busy: false, error: null, clearError: jest.fn(), libraryState: { status: 'ready', saving: false, shows: [] as readonly Show[], settings: { locale: 'en', theme: 'darkBlue', onboardingCompleted: false } },
  runTask: async (work: () => Promise<unknown>) => { mockLast = work; try { await work(); return true } catch { return false } } }
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
const view = () => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><OnboardingScreen /></I18nProvider></SafeAreaInsetsContext.Provider>
const use = (shows: readonly Show[]) => { mockShows = shows; mockApp.libraryState = { ...mockApp.libraryState, shows } }
beforeEach(() => { jest.clearAllMocks(); mockLanguage = 'en'; use([]); mockLibrary.createShow.mockImplementation(async () => { mockShows = [sampleShow]; return sampleShow }); mockLibrary.updateSettings.mockResolvedValue(undefined) })
const en = messages.en; const start = (screen: ReturnType<typeof render>) => screen.getByRole('button', { name: en['simple.add'] })

describe('the first launch', () => {
  it('goes from the welcome to an empty playlist in one press, with one show however often it is pressed', async () => {
    const screen = render(view()); await act(async () => { fireEvent.press(start(screen)); fireEvent.press(start(screen)) })
    expect(mockLibrary.createShow.mock.calls).toEqual([[en['library.newShowName'], en['library.newPlaylistName']]]); expect(mockLibrary.updateSettings.mock.calls).toEqual([[{ onboardingCompleted: true, simpleModeSeen: true }]]); expect(mockReplace.mock.calls).toEqual([['/builder']])
  })
  it('makes no extra show for someone who already has shows', async () => {
    use([sampleShow]); const screen = render(view()); expect(screen.queryByRole('button', { name: en['playlist.haveBackup'] })).toBeNull(); await act(async () => { fireEvent.press(start(screen)) })
    expect(mockLibrary.createShow).not.toHaveBeenCalled(); expect(mockReplace.mock.calls).toEqual([['/']])
  })
  it('makes no show for someone who comes with a backup', async () => {
    const screen = render(view()); await act(async () => { fireEvent.press(screen.getByRole('button', { name: en['playlist.haveBackup'] })) })
    expect(mockLibrary.createShow).not.toHaveBeenCalled(); expect(mockLibrary.updateSettings).toHaveBeenCalledWith({ onboardingCompleted: true, simpleModeSeen: true }); expect(mockReplace.mock.calls).toEqual([['/']])
  })
  it('does not leave when saving fails, and a retry never makes a second show', async () => {
    mockLibrary.updateSettings.mockRejectedValueOnce(new Error('disk full')); const screen = render(view()); await act(async () => { fireEvent.press(start(screen)) }); expect(mockReplace).not.toHaveBeenCalled()
    await act(async () => { await mockLast!() }); expect(mockLibrary.createShow).toHaveBeenCalledTimes(1); expect(mockReplace).toHaveBeenCalledTimes(1)
  })
  it('keeps the languages in one closed row, and opens it when the phone speaks another one', () => {
    const screen = render(view()); const row = () => screen.getByRole('button', { name: en['settings.language'] }); expect(row().props.accessibilityState.expanded).toBe(false); expect(screen.getByText('English')).toBeTruthy(); expect(screen.queryByRole('button', { name: 'עברית' })).toBeNull()
    fireEvent.press(row()); expect(screen.getByRole('button', { name: 'עברית' })).toBeTruthy(); screen.unmount()
    mockLanguage = 'nl'; const other = render(view()); expect(other.getByRole('button', { name: 'עברית' })).toBeTruthy()
  })
  it.each([['he', 'he'], ['iw', 'he'], ['ar', 'ar'], ['nl', null], ['', null], [null, null]])('takes %j from the phone as %j', (code, locale) => { mockLanguage = code; expect(phoneLocale()).toBe(locale) })
})
