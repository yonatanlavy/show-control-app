import { act, fireEvent, render } from '@testing-library/react-native'
import { useEffect } from 'react'
import { AppState } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import type { NativeRunState } from '../../audio'
import { I18nProvider, messages } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS } from '../../library/types'
import { setCriticalSessionActive } from '../../runtime'
import { tenSongs } from '../../../tests/support/ten-songs'
import { AppProvider, useApp } from '../AppProvider'
import { useTaskFeedback } from '../feedback'
import { MusicFinderScreen } from '../music-screens'

const en = messages.en
const mockDownload = jest.fn()
const mockLibrary = { status: 'ready', saving: false, shows: [tenSongs], selectedShowId: tenSongs.id, selectedSetId: 'set-ten', controllerProfiles: [], settings: DEFAULT_LIBRARY_SETTINGS }
const mockState = { type: 'RUN_STATE', showId: tenSongs.id, setId: 'set-ten', revisionId: tenSongs.revisionId, generation: 3, transportMode: 'oms', sessionPurpose: 'rehearsal', phase: 'ready', selectedCueId: 'song-1', currentCueId: '', nextCueId: 'song-2', currentCueIndex: -1, nextCueIndex: 1, activeVoiceCount: 0, mainSequenceVoiceCount: 0, hasPendingActions: false, transitionRefusal: null, countdownRemainingMs: 0, playbackRate: 1 } as unknown as NativeRunState
const mockEngine = { prepare: async () => undefined, dispatch: async () => undefined, shutdown: async () => undefined, getState: async () => mockState, subscribe: () => ({ remove: () => undefined }) }
jest.mock('../../audio', () => ({ ...jest.requireActual('../../audio'), resolveNativeAudioEngine: () => ({ available: true, engine: mockEngine }) }))
jest.mock('../../library', () => ({ createLibraryStore: () => ({ getSnapshot: () => mockLibrary, subscribe: () => () => undefined, initialize: async () => undefined, clearError: () => undefined }) }))
jest.mock('../../../modules/show-audio', () => ({ __esModule: true, default: { availability: () => ({ available: true }), addListener: () => ({ remove: () => undefined }), stopPreview: async () => undefined } }))
jest.mock('../../../modules/show-controller', () => ({ __esModule: true, default: { isAvailable: () => false } }))
jest.mock('../../../modules/show-voice', () => ({ VoiceNative: { getStatus: async () => ({ available: false }), subscribe: () => ({ remove: () => undefined }), disarm: async () => undefined } }))
jest.mock('../../../modules/show-visual', () => ({ __esModule: true, default: { configure: async () => undefined } }))
jest.mock('../../music/downloads', () => ({ HelperSettings: { read: async () => null }, hasDownloadTarget: () => true, MusicDownloads: { recover: async () => undefined, jobs: async () => [], download: () => mockDownload(), search: async () => [{ title: 'Quiet piano', uploader: '', durationSeconds: 60, url: 'https://example.com/a' }] } }))
jest.mock('../../ai/music-recommendations', () => ({ recommendMusic: jest.fn() }))
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: jest.fn(), push: jest.fn() }), useLocalSearchParams: () => ({}) }))

let app: ReturnType<typeof useApp>; let failure: ReturnType<typeof useTaskFeedback>['failure']
function Probe() { const value = useApp(); const feedback = useTaskFeedback(); useEffect(() => { app = value; failure = feedback.failure }, [value, feedback]); return null }
beforeEach(() => { setCriticalSessionActive(false); Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' }) })
afterEach(() => { setCriticalSessionActive(false) })

it('leaves every key of the app open while a song is downloading, also when it is tried again', async () => {
  let fail!: (error: Error) => void; mockDownload.mockImplementation(() => new Promise((_resolve, reject) => { fail = reject }))
  const screen = render(<SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><AppProvider><Probe /><MusicFinderScreen /></AppProvider></I18nProvider></SafeAreaInsetsContext.Provider>); await act(async () => undefined)
  fireEvent.press(screen.getByRole('button', { name: en['finder.downloadTab'] })); fireEvent.changeText(screen.getByLabelText(en['download.query']), 'quiet piano')
  await act(async () => { fireEvent(screen.getByLabelText(en['download.query']), 'submitEditing') })
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: en['download.button'] })) })
  expect(mockDownload).toHaveBeenCalledTimes(1); expect(app.busy).toBe(false)
  for (const back of screen.getAllByRole('button', { name: en['workflow.backPlaylist'] })) expect(back).toBeEnabled()
  await act(async () => { fail(new Error('DOWNLOAD_NETWORK')) }); expect(failure?.detail).toBe('DOWNLOAD_NETWORK')
  await act(async () => { failure!.retry() }); expect(mockDownload).toHaveBeenCalledTimes(2); expect(app.busy).toBe(false)
  // And a rehearsal can start beside it.
  await act(async () => { expect(await app.beginRehearsal()).toBe(true) }); expect(app.session.phase).toBe('ready')
})
