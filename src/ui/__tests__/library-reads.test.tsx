import { act, render, waitFor } from '@testing-library/react-native'
import { sampleShow, type Show } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { LibraryScreen } from '../library-screens'

const mockLibrary = { trash: jest.fn<Promise<readonly Show[]>, []>() }
const mockApp: Record<string, unknown> = { library: mockLibrary, busy: false, error: null, runTask: jest.fn() }
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('../BackgroundReliabilityPanel', () => ({ BackgroundReliabilityPanel: () => null }))
jest.mock('../IncludedMusicPanel', () => ({ IncludedMusicPanel: () => null }))
jest.mock('../BackupPanel', () => ({ BackupPanel: () => null }))

const saved = (shows: readonly Show[]) => { mockApp.libraryState = { status: 'ready', saving: false, shows, selectedShowId: shows[0]?.id ?? null, selectedSetId: null, settings: { locale: 'en', theme: 'darkBlue' } } }
const page = () => <I18nProvider><LibraryScreen /></I18nProvider>

it('reads the deleted shows when one comes or goes, not at every change in a playlist', async () => {
  const old = { ...sampleShow, id: 'old', name: 'Old show' }; mockLibrary.trash.mockResolvedValue([])
  saved([sampleShow, old]); const screen = render(page())
  await waitFor(() => expect(mockLibrary.trash).toHaveBeenCalled())
  // The library page stays alive under the playlist page, so it hears of every song that is moved, renamed or trimmed there.
  for (let change = 1; change <= 10; change += 1) await act(async () => { saved([{ ...sampleShow, revisionId: `change-${change}` }, old]); screen.rerender(page()) })
  expect(mockLibrary.trash).toHaveBeenCalledTimes(1)
  mockLibrary.trash.mockResolvedValue([old])
  await act(async () => { saved([sampleShow]); screen.rerender(page()) })
  expect(mockLibrary.trash).toHaveBeenCalledTimes(2); expect(screen.getByText(messages.en['library.deletedShows'])).toBeTruthy()
})
