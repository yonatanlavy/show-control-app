import { act, render } from '@testing-library/react-native'
import { I18nProvider } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS } from '../../library/types'
import { tenSongs } from '../../../tests/support/ten-songs'
import { AppProvider, useApp } from '../AppProvider'

const mockLibrary = { status: 'ready', saving: false, shows: [tenSongs], selectedShowId: tenSongs.id, selectedSetId: 'set-ten', controllerProfiles: [], settings: DEFAULT_LIBRARY_SETTINGS }
let mockReport: (status: object) => void = () => undefined
jest.mock('../../library', () => ({ createLibraryStore: () => ({ getSnapshot: () => mockLibrary, subscribe: () => () => undefined, initialize: async () => undefined, clearError: () => undefined }) }))
jest.mock('../../../modules/show-audio', () => ({ __esModule: true, default: { availability: () => ({ available: false }), addListener: () => ({ remove: () => undefined }), stopPreview: async () => undefined } }))
jest.mock('../../../modules/show-controller', () => ({ __esModule: true, default: { isAvailable: () => false } }))
jest.mock('../../../modules/show-voice', () => ({ VoiceNative: { getStatus: async () => ({ available: true, armed: false, modelReady: true, calibrated: true, detail: '' }), subscribe: (listener: typeof mockReport) => { mockReport = listener; return { remove: () => undefined } }, disarm: async () => undefined } }))
jest.mock('../../../modules/show-visual', () => ({ __esModule: true, default: { configure: async () => undefined } }))
jest.mock('../../music/downloads', () => ({ MusicDownloads: { recover: async () => undefined } }))

it('leaves the stage still while the microphone only hears words, and shows at once that voice went off', async () => {
  let draws = 0; let armed: boolean | undefined
  function Stage() { const { voiceStatus } = useApp(); draws += 1; armed = voiceStatus?.armed; return null }
  render(<I18nProvider><AppProvider><Stage /></AppProvider></I18nProvider>); await act(async () => undefined)
  const listening = { available: true, armed: true, modelReady: true, calibrated: true, detail: 'Local voice recognition armed' }
  act(() => mockReport(listening)); expect(armed).toBe(true)
  const before = draws
  // Ten minutes on stage: every sentence is reported, and sometimes a command and its answer.
  for (let sentence = 0; sentence < 200; sentence += 1) act(() => mockReport({ ...listening, transcript: `sentence ${sentence}`, confidence: 0.8, monotonicMs: sentence }))
  act(() => mockReport({ ...listening, lastAction: 'GO', actionReceipt: 'accepted' }))
  expect(draws - before).toBe(0)
  act(() => mockReport({ ...listening, armed: false, detail: 'The microphone was unplugged' })); expect(armed).toBe(false)
})
