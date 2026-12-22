import { act, fireEvent, render } from '@testing-library/react-native'
import { useEffect } from 'react'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { compileRunSnapshot, sampleControllerProfiles, sampleShow } from '../../domain'
import { I18nProvider, messages, useI18n, type Locale } from '../../i18n'
import type { SessionPhase } from '../../runtime/show-session'
import { RunScreen } from '../screens'

const mockCompiled = compileRunSnapshot({ ...sampleShow, panicFadeMs: 2500 }, sampleShow.sets[0]!.id, sampleControllerProfiles)
if (!mockCompiled.ok) throw new Error('fixture must compile')
const mockSnapshot = mockCompiled.snapshot
const mockRouter = { push: jest.fn(), replace: jest.fn() }
const mockApp = {
  show: sampleShow, set: sampleShow.sets[0], currentCueId: '', nextCueId: 'crossfade', cueIndex: 0,
  touchGuard: false, blackout: false, error: null as string | null, busy: false, voiceStatus: null as { armed: boolean } | null,
  go: jest.fn(), panic: jest.fn(), stopAll: jest.fn(), pauseResume: jest.fn(), triggerHit: jest.fn(), recoverShow: jest.fn(),
  setTouchGuard: jest.fn(), setBlackout: jest.fn(), disarmVoice: jest.fn(), runTask: jest.fn(),
  session: {
    phase: 'ready' as SessionPhase, snapshot: mockSnapshot, activeVoiceCount: 0, pendingCommandIds: [] as number[],
    selectedCueId: 'opening', currentCueId: '', nextCueId: 'opening', countdownRemainingMs: 0,
    currentCueIndex: -1, nextCueIndex: 0, nativeSessionPending: false, hasPendingActions: false,
    detail: '', progressCueId: '', progressPositionMs: null, progressDurationMs: null, sessionPurpose: 'performance', engineAvailable: true,
  },
}
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }))
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
function SelectLocale({ locale }: { locale: Locale }) { const { setLocale } = useI18n(); useEffect(() => setLocale(locale), [locale, setLocale]); return null }
const wrap = (locale: Locale = 'en') => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><SelectLocale locale={locale} /><RunScreen /></I18nProvider></SafeAreaInsetsContext.Provider>

beforeEach(() => {
  jest.clearAllMocks()
  mockApp.touchGuard = false; mockApp.blackout = false; mockApp.error = null; mockApp.busy = false; mockApp.voiceStatus = null
  Object.assign(mockApp.session, { phase: 'ready', snapshot: mockSnapshot, activeVoiceCount: 0, pendingCommandIds: [], selectedCueId: 'opening', currentCueId: '', nextCueId: 'opening', countdownRemainingMs: 0 })
})

it('writes the panic fade length with the language decimal separator', async () => {
  const screen = render(wrap('de'))
  await act(async () => undefined)
  expect(screen.getByRole('button', { name: messages.de['run.fade'].replace('{seconds}', '2,5') })).toBeTruthy()
})

it('disarms voice without clearing the warning the Run screen is showing', async () => {
  mockApp.voiceStatus = { armed: true }; mockApp.error = 'ROUTE_CHANGE'
  const screen = render(wrap())
  await act(async () => undefined)
  fireEvent.press(screen.getByRole('button', { name: messages.en['voice.disarm'] }))
  expect(mockApp.runTask).toHaveBeenCalledWith(mockApp.disarmVoice, expect.anything(), true)
})

it('tells screen readers whether the Hits and stopwatch panels are open', async () => {
  const screen = render(wrap())
  await act(async () => undefined)
  const hits = () => screen.getByRole('button', { name: messages.en['run.hits'] })
  const timer = () => screen.getByRole('button', { name: messages.en['timer.title'] })
  expect(hits().props.accessibilityState).toEqual(expect.objectContaining({ expanded: false }))
  expect(timer().props.accessibilityState).toEqual(expect.objectContaining({ expanded: false }))
  fireEvent.press(hits())
  expect(hits().props.accessibilityState).toEqual(expect.objectContaining({ expanded: true }))
  fireEvent.press(timer())
  expect(timer().props.accessibilityState).toEqual(expect.objectContaining({ expanded: true }))
  expect(hits().props.accessibilityState).toEqual(expect.objectContaining({ expanded: false }))
})
