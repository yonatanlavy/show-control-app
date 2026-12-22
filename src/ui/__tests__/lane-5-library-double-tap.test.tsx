import { fireEvent, render, waitFor } from '@testing-library/react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { sampleShow, type Show } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { LibraryScreen } from '../library-screens'

const mockRouter = { push: jest.fn(), replace: jest.fn() }
const mockLibrary = {
  trash: jest.fn().mockResolvedValue([]), createShow: jest.fn(), renameShow: jest.fn(), duplicateShow: jest.fn(), removeShow: jest.fn(), restoreDeletedShow: jest.fn(),
  createSet: jest.fn(), renameSet: jest.fn(), duplicateSet: jest.fn(), removeSet: jest.fn(), select: jest.fn(),
}
// `busy` stays false here, as it does between two taps that land before React rerenders.
const mockApp = {
  library: mockLibrary, show: sampleShow as Show, set: sampleShow.sets[0]!, busy: false, error: null,
  libraryState: { status: 'ready', saving: false, shows: [sampleShow] as readonly Show[], selectedShowId: sampleShow.id, selectedSetId: sampleShow.sets[0]!.id },
  runTask: async (work: () => Promise<unknown>) => { await work(); return true },
}
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }))
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('../BackgroundReliabilityPanel', () => ({ BackgroundReliabilityPanel: () => null }))
const wrap = (children: React.ReactNode) => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider>{children}</I18nProvider></SafeAreaInsetsContext.Provider>
const pending = () => new Promise<never>(() => undefined)

beforeEach(() => { jest.clearAllMocks(); mockLibrary.trash.mockResolvedValue([]) })

describe('lane 5 library double taps', () => {
  const manage = async () => {
    const screen = render(wrap(<LibraryScreen />))
    fireEvent.press(screen.getByRole('button', { name: `${messages.en['common.manage']} · ${sampleShow.name}` }))
    await waitFor(() => expect(screen.getByRole('button', { name: messages.en['common.duplicate'] })).toBeTruthy())
    return screen
  }
  it('duplicates the show once when Duplicate is tapped twice', async () => {
    mockLibrary.duplicateShow.mockReturnValue(pending())
    const screen = await manage()
    const duplicate = screen.getByRole('button', { name: messages.en['common.duplicate'] })
    fireEvent.press(duplicate); fireEvent.press(duplicate)
    expect(mockLibrary.duplicateShow).toHaveBeenCalledTimes(1)
  })
  it('deletes the show once when the confirmation is tapped twice', async () => {
    mockLibrary.removeShow.mockReturnValue(pending())
    const screen = await manage()
    fireEvent.press(screen.getByRole('button', { name: messages.en['common.delete'] }))
    const confirm = screen.getByRole('button', { name: messages.en['common.delete'] })
    fireEvent.press(confirm); fireEvent.press(confirm)
    expect(mockLibrary.removeShow).toHaveBeenCalledTimes(1)
  })
})
