import { act, render } from '@testing-library/react-native'
import { useEffect } from 'react'
import { AppState } from 'react-native'
import { sampleShow } from '../../domain'
import { I18nProvider } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS, type LibrarySnapshot } from '../../library/types'
import { AppProvider, useApp } from '../AppProvider'

const mockRecover = jest.fn().mockResolvedValue(undefined)
let mockSnapshot: LibrarySnapshot
const mockLibraryListeners = new Set<() => void>()
const mockInitialize = jest.fn().mockResolvedValue(undefined)
const mockClearError = jest.fn(() => { if (mockSnapshot.status === 'ready' && mockSnapshot.error) { const { error: removed, ...snapshot } = mockSnapshot; void removed; mockSnapshot = snapshot; mockLibraryListeners.forEach((listener) => listener()) } })
jest.mock('../../library', () => ({ createLibraryStore: () => ({ getSnapshot: () => mockSnapshot, subscribe: (listener: () => void) => { mockLibraryListeners.add(listener); return () => { mockLibraryListeners.delete(listener) } }, initialize: () => mockInitialize(), clearError: () => mockClearError() }) }))
jest.mock('../../audio', () => ({ ...jest.requireActual('../../audio'), resolveNativeAudioEngine: () => ({ available: false, reason: 'No native audio in this test' }) }))
jest.mock('../../../modules/show-audio', () => ({ __esModule: true, default: { availability: () => ({ available: false }) } }))
let mockInputListener: ((event: unknown) => void) | null = null
let mockDuringSwitch: (() => void) | null = null
const mockHealth = { sdkAvailable: true, configured: true, restored: false, bluetoothState: 'on', pairedCount: 1, readyCount: 1, connectingCount: 0, staleEventsSuppressed: 0, backgroundRequested: false, diagnosticMode: 'learn', diagnosticSessionId: 'learn-1' }
jest.mock('../../../modules/show-controller', () => ({ __esModule: true, default: {
  isAvailable: () => true,
  addInputListener: (listener: (event: unknown) => void) => { mockInputListener = listener; return { remove: () => { mockInputListener = null } } },
  addHealthListener: () => ({ remove: () => undefined }), addScanListener: () => ({ remove: () => undefined }),
  configure: async () => undefined, configureProfile: async () => undefined, start: async () => undefined, stop: async () => undefined,
  health: async () => mockHealth,
  // Native accepts the mode, then a press arrives before the follow-up health read returns.
  setDiagnosticMode: async () => { mockDuringSwitch?.(); return mockHealth },
} }))
jest.mock('../../../modules/show-voice', () => ({ VoiceNative: { getStatus: async () => ({ available: false }), subscribe: () => ({ remove: () => undefined }), disarm: async () => undefined } }))
jest.mock('../../music/downloads', () => ({ MusicDownloads: { recover: (...args: unknown[]) => mockRecover(...args) } }))

let app: ReturnType<typeof useApp>
function Probe() { const value = useApp(); useEffect(() => { app = value }, [value]); return null }
beforeEach(() => {
  jest.clearAllMocks(); mockRecover.mockReset().mockResolvedValue(undefined); mockDuringSwitch = null
  mockSnapshot = { status: 'ready', saving: false, shows: [sampleShow], selectedShowId: sampleShow.id, selectedSetId: sampleShow.sets[0]!.id, controllerProfiles: [], settings: DEFAULT_LIBRARY_SETTINGS }
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: () => undefined }))
})
afterEach(() => jest.restoreAllMocks())

it('keeps the first learn-mode press that arrives while diagnostics are switching on', async () => {
  render(<I18nProvider><AppProvider><Probe /></AppProvider></I18nProvider>); await act(async () => undefined)
  const press = { eventId: 'press-1', sourceSessionId: 's', sequence: 1, adapterId: 'flic2', deviceId: 'flic-a', inputKey: 'click', phase: 'down', monotonicMs: 1, isRepeat: false, wasQueued: false, ageMs: 0, deliveryEvidence: 'app_received_only', diagnosticMode: 'learn', diagnosticSessionId: 'learn-1' }
  mockDuringSwitch = () => { mockInputListener?.(press) }
  await act(async () => { await app.beginControllerDiagnostics('learn') })
  expect(app.controllerInputs.map((input) => input.eventId)).toEqual(['press-1'])
  expect(app.lastInput?.eventId).toBe('press-1')
})
