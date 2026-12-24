import { act, render } from '@testing-library/react-native'
import { useEffect } from 'react'
import type { EngineEvent } from '../../audio'
import { sampleControllerProfiles, sampleShow } from '../../domain'
import { I18nProvider } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS, type LibrarySnapshot } from '../../library/types'
import { AppProvider, useApp } from '../AppProvider'
import { operationErrorKey } from '../feedback'

let mockSnapshot: LibrarySnapshot
let mockEmit: (event: EngineEvent) => void = () => undefined
const mockEngine = { prepare: async () => undefined, dispatch: async () => undefined, subscribe: (listener: (event: EngineEvent) => void) => { mockEmit = listener; return { remove: () => undefined } }, shutdown: async () => undefined }
jest.mock('../../library', () => ({ createLibraryStore: () => ({ getSnapshot: () => mockSnapshot, subscribe: () => () => undefined, initialize: async () => undefined, clearError: jest.fn() }) }))
jest.mock('../../audio', () => ({ ...jest.requireActual('../../audio'), resolveNativeAudioEngine: () => ({ available: true, engine: mockEngine }) }))
jest.mock('../../../modules/show-audio', () => ({ __esModule: true, default: { availability: () => ({ available: true }), addListener: () => ({ remove: () => undefined }), stopPreview: async () => undefined } }))
jest.mock('../../../modules/show-controller', () => ({ __esModule: true, default: { isAvailable: () => false, stop: async () => undefined, addInputListener: () => ({ remove: () => undefined }), addHealthListener: () => ({ remove: () => undefined }), addScanListener: () => ({ remove: () => undefined }) } }))
jest.mock('../../../modules/show-visual', () => ({ __esModule: true, default: { configure: async () => undefined, prepare: async () => undefined } }))
jest.mock('../../../modules/show-voice', () => ({ VoiceNative: { getStatus: async () => ({ available: false }), subscribe: () => ({ remove: () => undefined }), disarm: async () => undefined } }))
let app: ReturnType<typeof useApp>
function Probe() { const value = useApp(); useEffect(() => { app = value }, [value]); return null }

it('says that an effect cannot be read, and never sends the performer to GO for it', async () => {
  mockSnapshot = { status: 'ready', saving: false, shows: [sampleShow], selectedShowId: sampleShow.id, selectedSetId: sampleShow.sets[0]!.id, controllerProfiles: sampleControllerProfiles, settings: DEFAULT_LIBRARY_SETTINGS } as LibrarySnapshot
  render(<I18nProvider><AppProvider><Probe /></AppProvider></I18nProvider>)
  await act(async () => { app.setRehearsed(true) }); await act(async () => { expect(await app.armShow()).toBe(true) })
  const state = (currentCueId: string, currentCueIndex: number) => ({ type: 'RUN_STATE', generation: 1, transportMode: sampleShow.sets[0]!.transportMode ?? 'legacyCueStack', phase: 'playing', selectedCueId: currentCueId, currentCueId, nextCueId: '', currentCueIndex, nextCueIndex: currentCueIndex + 1, activeVoiceCount: 1, countdownRemainingMs: 0 }) as EngineEvent
  await act(async () => mockEmit(state('opening', 0)))
  await act(async () => mockEmit({ type: 'TRANSITION_REFUSED', code: 'MEDIA_NOT_LOCAL', message: 'Cue reveal media is missing.', cueId: 'reveal', mainTransport: false, generation: 1 }))
  expect(operationErrorKey(app.error!)).toBe('error.mediaUnreadable'); expect(app.session.phase).toBe('running')
  // The note goes with the song it came in, as the other two do.
  await act(async () => mockEmit(state('bed', 1))); expect(app.error).toBeNull()
  // The next song itself, refused, still asks for GO.
  await act(async () => mockEmit({ type: 'TRANSITION_REFUSED', code: 'DECODE_FAILED', message: 'Incoming audio failed preparation', generation: 1 }))
  expect(operationErrorKey(app.error!)).toBe('practice.transitionRefused')
})
