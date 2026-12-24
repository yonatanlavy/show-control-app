import { act, render } from '@testing-library/react-native'
import { useState } from 'react'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { compileRunSnapshot } from '../../domain'
import { I18nProvider } from '../../i18n'
import { ShowSession, type ShowSessionState } from '../../runtime'
import { tenSongIds, tenSongs } from '../../../tests/support/ten-songs'
import { RunScreen } from '../screens'

const compiled = compileRunSnapshot(tenSongs, 'set-ten', [])
if (!compiled.ok) throw new Error('fixture must compile')
const mockSnapshot = compiled.snapshot
const mockRouter = { push: jest.fn(), replace: jest.fn() }
const mockLog: string[] = []
const mockApp: Record<string, unknown> = {
  show: tenSongs, set: tenSongs.sets[0], error: null, busy: false, voiceStatus: null,
  go: jest.fn(), panic: jest.fn(), previous: jest.fn(), pauseResume: jest.fn(), triggerHit: jest.fn(), recoverShow: jest.fn(), disarmVoice: jest.fn(), runTask: jest.fn(),
  session: {} as ShowSessionState, currentCueId: '', nextCueId: '', cueIndex: -1,
}
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }))
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
/** The same two setters as AppProvider: blackout on also turns Touch Guard on. */
function Provider() {
  const [touchGuard, setTouchGuard] = useState(false); const [blackout, setBlackoutState] = useState(false)
  Object.assign(mockApp, { touchGuard, blackout, setTouchGuard, setBlackout: (next: boolean) => { mockLog.push(`blackout ${next}`); setBlackoutState(next); if (next) setTouchGuard(true) } })
  return <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><RunScreen /></I18nProvider></SafeAreaInsetsContext.Provider>
}
const event = () => ({ persist: () => undefined, currentTarget: 1, target: 1, nativeEvent: { pageX: 300, pageY: 600, locationX: 10, locationY: 10, identifier: 0, timestamp: 0, touches: [{}], changedTouches: [{}] } })
/** A finger, told to the real React Native Pressability by its host view. */
const finger = async (screen: ReturnType<typeof render>, name: RegExp, holdMs: number) => {
  const host = () => screen.getByRole('button', { name })
  const view = host(); expect(view.props.onStartShouldSetResponder()).toBe(true)
  act(() => { view.props.onResponderGrant(event()) })
  act(() => { jest.advanceTimersByTime(holdMs) })
  act(() => { view.props.onResponderRelease(event()) })
  act(() => { jest.advanceTimersByTime(300) })
}
beforeEach(() => { jest.useFakeTimers(); mockLog.length = 0; mockApp.session = { ...new ShowSession({ engine: null }).getState(), engineAvailable: true, snapshot: mockSnapshot, phase: 'running', currentCueId: tenSongIds[1]!, selectedCueId: tenSongIds[1]!, nextCueId: tenSongIds[2]!, activeVoiceCount: 1, mainSequenceVoiceCount: 1 } })
afterEach(() => jest.useRealTimers())

it('a real held finger leaves the blackout', async () => {
  const screen = render(<Provider />); await act(async () => undefined)
  await finger(screen, /^Blackout/, 80); expect(mockLog).toEqual(['blackout true']); expect(mockApp.blackout).toBe(true); expect(mockApp.touchGuard).toBe(true)
  await finger(screen, /^Blackout on/, 700)
  expect(mockLog).toEqual(['blackout true', 'blackout false'])
  expect(mockApp.blackout).toBe(false); expect(mockApp.touchGuard).toBe(false)
})
it('a real held finger opens the touch guard', async () => {
  const screen = render(<Provider />); await act(async () => undefined)
  await finger(screen, /^Touch|^Lock/i, 80); expect(mockApp.touchGuard).toBe(true)
  await finger(screen, /^Touch|^Lock/i, 700); expect(mockApp.touchGuard).toBe(false)
})
