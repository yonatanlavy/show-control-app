import { act, render } from '@testing-library/react-native'
import { useEffect } from 'react'
import { AppState } from 'react-native'
import type { EngineEvent, NativeRunState } from '../../audio'
import type { ControllerProfile } from '../../domain'
import { I18nProvider } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS } from '../../library/types'
import { setCriticalSessionActive } from '../../runtime'
import { tenSongs } from '../../../tests/support/ten-songs'
import { AppProvider, useApp } from '../AppProvider'
import { useTaskFeedback } from '../feedback'

const mockAudioListeners = new Set<(event: EngineEvent) => void>()
const mockRecover = jest.fn(); const mockPrepare = jest.fn(); const mockShutdown = jest.fn(); const mockDispatch = jest.fn()
let mockState: NativeRunState
const mockEngine = { prepare: (...args: unknown[]) => mockPrepare(...args), dispatch: (...args: unknown[]) => mockDispatch(...args), shutdown: () => mockShutdown(), getState: async () => mockState,
  subscribe: (listener: (event: EngineEvent) => void) => { mockAudioListeners.add(listener); return { remove: () => { mockAudioListeners.delete(listener) } } } }
const mockLibrary = { status: 'ready', saving: false, shows: [tenSongs], selectedShowId: tenSongs.id, selectedSetId: 'set-ten', controllerProfiles: [] as ControllerProfile[], settings: DEFAULT_LIBRARY_SETTINGS }
jest.mock('../../audio', () => ({ ...jest.requireActual('../../audio'), resolveNativeAudioEngine: () => ({ available: true, engine: mockEngine }) }))
jest.mock('../../library', () => ({ createLibraryStore: () => ({ getSnapshot: () => mockLibrary, subscribe: () => () => undefined, initialize: async () => undefined, clearError: () => undefined }) }))
jest.mock('../../../modules/show-audio', () => ({ __esModule: true, default: { availability: () => ({ available: true }), addListener: () => ({ remove: () => undefined }), stopPreview: async () => undefined } }))
const mockRemote = { isAvailable: jest.fn(() => false), stop: jest.fn(async () => undefined), start: jest.fn(async () => undefined), configure: async () => undefined, configureProfile: async () => undefined, health: async () => ({ active: mockRemote.start.mock.calls.length > mockRemote.stop.mock.calls.length - 1 }), addInputListener: () => ({ remove: () => undefined }), addHealthListener: () => ({ remove: () => undefined }), addScanListener: () => ({ remove: () => undefined }) }
jest.mock('../../../modules/show-controller', () => ({ __esModule: true, get default() { return mockRemote } }))
jest.mock('../../../modules/show-voice', () => ({ VoiceNative: { getStatus: async () => ({ available: false }), subscribe: () => ({ remove: () => undefined }), disarm: async () => undefined } }))
jest.mock('../../../modules/show-visual', () => ({ __esModule: true, default: { configure: async () => undefined } }))
jest.mock('../../music/downloads', () => ({ MusicDownloads: { recover: () => mockRecover() } }))

let app: ReturnType<typeof useApp>; let notices: ReturnType<typeof useTaskFeedback>
function Probe() { const value = useApp(); const feedback = useTaskFeedback(); useEffect(() => { app = value; notices = feedback }, [value, feedback]); return null }
const emit = (...events: EngineEvent[]) => act(() => { for (const event of events) mockAudioListeners.forEach((listener) => listener(event)) })
const playing = (index: number, changes: Partial<NativeRunState> = {}): NativeRunState => ({ type: 'RUN_STATE', showId: tenSongs.id, setId: 'set-ten', revisionId: tenSongs.revisionId, generation: 4, transportMode: 'oms', sessionPurpose: 'rehearsal', phase: 'playing', selectedCueId: `song-${index}`, currentCueId: `song-${index}`, nextCueId: `song-${index + 1}`,
  currentCueIndex: index - 1, nextCueIndex: index, activeVoiceCount: 1, mainSequenceVoiceCount: 1, hasPendingActions: false, transitionRefusal: null, countdownRemainingMs: 0, playbackRate: 1, ...changes })
async function start() {
  render(<I18nProvider><AppProvider><Probe /></AppProvider></I18nProvider>); await act(async () => undefined)
  await act(async () => { expect(await app.beginRehearsal()).toBe(true) })
  emit(playing(2))
}
beforeEach(() => {
  jest.clearAllMocks(); mockAudioListeners.clear(); mockRecover.mockReset().mockResolvedValue(undefined); mockPrepare.mockReset().mockResolvedValue(undefined); mockShutdown.mockReset().mockResolvedValue(undefined); mockDispatch.mockReset().mockResolvedValue(undefined)
  mockState = playing(1, { phase: 'ready', currentCueId: '', currentCueIndex: -1, nextCueId: 'song-2', nextCueIndex: 1, activeVoiceCount: 0, mainSequenceVoiceCount: 0, generation: 3 })
  setCriticalSessionActive(false); Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' })
})
afterEach(() => { setCriticalSessionActive(false) })

describe('notices during a show', () => {
  const refusal = { code: 'CAPACITY_REFUSAL', message: 'The incoming cue needs more free voice slots.' }
  it('keeps a refused next song\'s notice closed once the performer closed it, and shows the next refusal', async () => {
    await start()
    emit({ type: 'TRANSITION_REFUSED', ...refusal, cueId: 'song-3' }, playing(2, { transitionRefusal: refusal }))
    expect(notices.failure?.detail).toBe('TRANSITION_REFUSED')
    act(() => notices.failure!.dismiss!()); expect(notices.failure).toBeNull()
    // The song plays on and the phone repeats its last refusal with every report.
    emit(playing(2, { transitionRefusal: { ...refusal } }), playing(2, { transitionRefusal: { ...refusal } }))
    expect(notices.failure).toBeNull()
    emit({ type: 'TRANSITION_REFUSED', ...refusal, cueId: 'song-3' }, playing(2, { transitionRefusal: { ...refusal } }))
    expect(notices.failure?.detail).toBe('TRANSITION_REFUSED')
  })
  it('says nothing about a playback problem any more once the show was made ready again after it', async () => {
    await start()
    emit({ type: 'FAULT', code: 'DECODE_FAILED', message: 'The song could not be read.' })
    expect(app.session.phase).toBe('fault'); expect(notices.failure?.detail).toContain('DECODE_FAILED')
    mockState = { ...mockState, selectedCueId: 'song-2', nextCueId: 'song-3', nextCueIndex: 2, generation: 9 }
    await act(async () => { expect(await app.recoverShow()).toBe(true) })
    expect(app.session.phase).toBe('ready'); expect(app.error).toBeNull(); expect(notices.failure).toBeNull()
  })
  it('does not call it a problem when Fade out all ends the silent getting ready', async () => {
    await start()
    emit({ type: 'INTERRUPTION', reason: 'phone_call' }); expect(app.session.phase).toBe('interrupted')
    let finish!: () => void; mockPrepare.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve }))
    let result!: Promise<boolean>; await act(async () => { result = app.recoverShow() }); expect(app.session.phase).toBe('preparing')
    await act(async () => { app.panic() }); await act(async () => { finish(); expect(await result).toBe(false) })
    expect(app.session.phase).toBe('idle'); expect(notices.failure).toBeNull()
  })
  it('opens the next show lit and unlocked after a dark one ended while it was getting ready', async () => {
    await start()
    act(() => app.setBlackout(true)); expect(app).toMatchObject({ blackout: true, touchGuard: true })
    emit({ type: 'INTERRUPTION', reason: 'phone_call' })
    let finish!: () => void; mockPrepare.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve }))
    let result!: Promise<boolean>; await act(async () => { result = app.recoverShow() })
    await act(async () => { app.panic() }); await act(async () => { finish(); await result })
    expect(app.session.phase).toBe('idle')
    await act(async () => { expect(await app.beginRehearsal()).toBe(true) })
    expect(app).toMatchObject({ blackout: false, touchGuard: false })
  })
  it('lets a show start while a song is still downloading, and does not report the pause of that download on stage', async () => {
    let fail!: (error: Error) => void; mockRecover.mockImplementationOnce(() => new Promise<void>((_resolve, reject) => { fail = reject }))
    render(<I18nProvider><AppProvider><Probe /></AppProvider></I18nProvider>); await act(async () => undefined)
    expect(mockRecover).toHaveBeenCalledTimes(1); expect(app.busy).toBe(false)
    await act(async () => { expect(await app.beginRehearsal()).toBe(true) }); expect(app.session.phase).toBe('ready')
    // The download notices the running show and steps back. It is looked at again when the show is over.
    await act(async () => { fail(new Error('library.armed')) })
    expect(notices.failure).toBeNull()
    await act(async () => { expect(await app.exitShow()).toBe(true) }); expect(mockRecover).toHaveBeenCalledTimes(2)
  })
  it('lets go of the remote when the performer leaves the show', async () => {
    mockRemote.isAvailable.mockReturnValue(true)
    const profile = { id: 'remote', name: 'Flic', bindings: [{ inputKey: 'primary', command: { type: 'GO' } }, { inputKey: 'hold', command: { type: 'PANIC_FADE' } }] } satisfies ControllerProfile
    mockLibrary.shows = [{ ...tenSongs, controllerProfileId: profile.id }]; mockLibrary.controllerProfiles = [profile]
    try {
      await start(); expect(mockRemote.start).toHaveBeenCalledTimes(1)
      const before = mockRemote.stop.mock.calls.length
      await act(async () => { expect(await app.exitShow()).toBe(true) })
      expect(mockRemote.stop.mock.calls.length - before).toBe(1)
      // A show that could not be left keeps its remote.
      await act(async () => { expect(await app.beginRehearsal()).toBe(true) }); mockShutdown.mockRejectedValueOnce(new Error('busy'))
      const during = mockRemote.stop.mock.calls.length
      await act(async () => { expect(await app.exitShow()).toBe(false) }); expect(mockRemote.stop).toHaveBeenCalledTimes(during)
      // A show that Fade out all ends while it is getting ready again lets go of it too.
      emit({ type: 'INTERRUPTION', reason: 'phone_call' }); let finish!: () => void; mockPrepare.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve }))
      let result!: Promise<boolean>; await act(async () => { result = app.recoverShow() }); await act(async () => { app.panic() }); await act(async () => { finish(); await result })
      expect(app.session.phase).toBe('idle'); expect(mockRemote.stop).toHaveBeenCalledTimes(during + 1)
    } finally { mockRemote.isAvailable.mockReturnValue(false); mockLibrary.shows = [tenSongs]; mockLibrary.controllerProfiles = [] }
  })
})
