import { act, fireEvent, render } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { sampleShow, type Show } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS, type LibrarySnapshot } from '../../library/types'
import { PreflightScreen } from '../screens'

const mockRouter = { push: jest.fn(), replace: jest.fn(), dismissAll: jest.fn(), dismissTo: jest.fn() }
const mockSnapshot: LibrarySnapshot = { status: 'ready', saving: false, shows: [sampleShow], selectedShowId: sampleShow.id, selectedSetId: sampleShow.sets[0]!.id, settings: DEFAULT_LIBRARY_SETTINGS, controllerProfiles: [] }
const mockApp = {
  show: sampleShow as Show, set: sampleShow.sets[0]!, libraryState: mockSnapshot,
  library: { getSnapshot: () => mockSnapshot }, checks: { local: false, readable: false, order: false } as Record<string, boolean>,
  session: { phase: 'idle', engineAvailable: true, snapshot: null, sessionPurpose: 'performance', nativeGeneration: 0, currentCueId: '', selectedCueId: '', pendingCommandIds: [], countdownRemainingMs: 0, activeVoiceCount: 0, detail: '' },
  busy: false, liveSession: false, error: null, toggleCheck: jest.fn(), armShow: jest.fn(), beginRehearsal: jest.fn(),
  prepareTouchSession: jest.fn(), clearError: jest.fn(), retryLastTask: jest.fn(),
}
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }))
jest.mock('../BackgroundReliabilityPanel', () => ({ BackgroundReliabilityPanel: () => null }))
jest.mock('../QuietModeControl', () => ({ QuietModeControl: () => null }))
const view = () => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><PreflightScreen /></I18nProvider></SafeAreaInsetsContext.Provider>
beforeEach(() => { jest.clearAllMocks(); mockApp.busy = false; mockApp.checks = { local: false, readable: false, order: false } })

it('draws a visible keyboard focus ring on a preflight check row', () => {
  const screen = render(view())
  const row = () => screen.getByRole('checkbox', { name: messages.en['preflight.local'] })
  expect(StyleSheet.flatten(row().props.style).outlineWidth).toBeUndefined()
  act(() => { fireEvent(row(), 'focus') })
  expect(StyleSheet.flatten(row().props.style).outlineWidth).toBeGreaterThan(0)
  act(() => { fireEvent(row(), 'blur') })
  expect(StyleSheet.flatten(row().props.style).outlineWidth).toBeUndefined()
})

it('tells screen readers whether the fault diagnostics are shown', () => {
  mockApp.session = { ...mockApp.session, phase: 'fault', detail: 'NATIVE_DETAIL' }
  const screen = render(view())
  const toggle = () => screen.getByRole('button', { name: messages.en['common.diagnostics'] })
  expect(toggle().props.accessibilityState).toEqual(expect.objectContaining({ expanded: false }))
  fireEvent.press(toggle())
  expect(toggle().props.accessibilityState).toEqual(expect.objectContaining({ expanded: true }))
  expect(screen.getByText('NATIVE_DETAIL')).toBeTruthy()
  mockApp.session = { ...mockApp.session, phase: 'idle', detail: '' }
})
