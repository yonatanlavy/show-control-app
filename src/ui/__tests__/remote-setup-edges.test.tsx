import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import type { ControllerHealth, NativeControllerInput } from '../../../modules/show-controller'
import { sampleShow, type ControllerProfile } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { ControllersScreen } from '../controller-screen'

const en = messages.en
const health: ControllerHealth = { sdkAvailable: true, configured: true, restored: true, bluetoothState: 'powered_on', pairedCount: 0, readyCount: 0, connectingCount: 0, staleEventsSuppressed: 0, backgroundRequested: false, initialPairingMayRequireInternet: true, detail: '', diagnosticMode: 'off', diagnosticSessionId: '', genericKeyboardConnected: true }
const mockAssign = jest.fn().mockResolvedValue(undefined)
const mockApp = {
  show: sampleShow, libraryState: { status: 'ready', saving: false, controllerProfiles: [] as ControllerProfile[], error: null },
  controllerHealth: health, controllerInputs: [] as NativeControllerInput[], controllerScan: null, busy: false, liveSession: false, error: null, clearError: jest.fn(), retryLastTask: jest.fn(),
  pairController: jest.fn(), cancelControllerPairing: jest.fn(), refreshControllers: jest.fn().mockResolvedValue(undefined), endControllerDiagnostics: jest.fn().mockResolvedValue(undefined),
  beginControllerDiagnostics: async (mode: 'learn' | 'test') => { mockApp.controllerHealth = { ...health, diagnosticMode: mode, diagnosticSessionId: 'now' }; return mockApp.controllerHealth },
  assignControllerInput: mockAssign, removeControllerBinding: jest.fn(),
  runTask: async (work: () => Promise<unknown>) => { try { await work(); return true } catch { return false } },
}
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('../../../modules/show-controller', () => ({ __esModule: true, default: { isAvailable: () => true } }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }), useLocalSearchParams: () => ({}) }))
const wrap = () => <I18nProvider><ControllersScreen /></I18nProvider>
const input = (sequence: number, inputKey: string): NativeControllerInput => ({ eventId: `press:${sequence}`, sourceSessionId: 'phone', sequence, adapterId: 'generic-native', deviceId: 'pedal', inputKey, phase: 'down', monotonicMs: sequence, isRepeat: false, wasQueued: false, ageMs: 0, deliveryEvidence: 'app_received_only', diagnosticMode: 'learn', diagnosticSessionId: 'now', handledNatively: true })

beforeEach(() => { jest.clearAllMocks(); mockApp.controllerHealth = health; mockApp.controllerInputs = []; mockApp.libraryState = { ...mockApp.libraryState, controllerProfiles: [] } })

it('learns the button pressed last, so a wrong first press can simply be pressed over', async () => {
  const screen = render(wrap())
  fireEvent.press(screen.getByRole('button', { name: en['use.remote.buttons'] }))
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: en['remote.learn'].replace('{action}', en['command.PANIC_FADE']) })) })
  mockApp.controllerInputs = [input(1, 'KEYCODE_PAGE_DOWN')]; screen.rerender(wrap())
  expect(screen.getByText(/KEYCODE_PAGE_DOWN/)).toBeTruthy()
  mockApp.controllerInputs = [input(1, 'KEYCODE_PAGE_DOWN'), input(2, 'KEYCODE_PAGE_UP')]; screen.rerender(wrap())
  expect(screen.getByText(/KEYCODE_PAGE_UP/)).toBeTruthy(); expect(screen.queryByText(/KEYCODE_PAGE_DOWN/)).toBeNull()
  fireEvent.press(screen.getByRole('button', { name: en['remote.save'] }))
  await waitFor(() => expect(mockAssign).toHaveBeenCalledWith({ type: 'PANIC_FADE' }, input(2, 'KEYCODE_PAGE_UP'), sampleShow.id))
})

it('says that Bluetooth access was taken away when an assigned Flic button cannot connect', async () => {
  mockApp.controllerHealth = { ...health, bluetoothState: 'unauthorized' }
  const screen = render(wrap()); await act(async () => undefined)
  // Before the first pairing the phone simply has not asked yet.
  expect(screen.queryByText(en['remote.permissions'])).toBeNull()
  mockApp.libraryState = { ...mockApp.libraryState, controllerProfiles: [{ id: sampleShow.controllerProfileId!, name: 'Flic', bindings: [{ adapterId: 'flic2', deviceId: 'AA:BB', inputKey: 'primary', command: { type: 'GO' } }] }] }
  screen.rerender(wrap())
  expect(screen.getByText(en['remote.permissions'])).toBeTruthy()
  mockApp.controllerHealth = health; screen.rerender(wrap())
  expect(screen.queryByText(en['remote.permissions'])).toBeNull()
})
