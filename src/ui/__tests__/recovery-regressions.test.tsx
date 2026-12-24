import { act, cleanup, fireEvent, render } from '@testing-library/react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { compileRunSnapshot, sampleControllerProfiles, sampleShow, type RunSnapshot } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { setCriticalSessionActive } from '../../runtime/critical-session-gate'
import type { ShowSessionState } from '../../runtime'
import { RecoveryScreen } from '../screens'

const legacyCompiled = compileRunSnapshot(sampleShow, sampleShow.sets[0]!.id, sampleControllerProfiles)
const omsCompiled = compileRunSnapshot({ ...sampleShow, schemaVersion: 2 }, sampleShow.sets[0]!.id, sampleControllerProfiles)
if (!legacyCompiled.ok || !omsCompiled.ok) throw new Error('fixtures must compile')
const legacy = legacyCompiled.snapshot
const oms = omsCompiled.snapshot
const first = legacy.cueOrder[0]!
const mockRouter = { push: jest.fn(), replace: jest.fn(), dismissAll: jest.fn() }
const mockApp = {
  session: { snapshot: legacy as RunSnapshot | null, selectedCueId: first, currentCueId: first, currentCueIndex: 0, activeVoiceCount: 1, pendingCommandIds: [] as number[], phase: 'running' as ShowSessionState['phase'], detail: '', sessionPurpose: 'performance', nativeGeneration: 1 },
  liveSession: true, busy: false, error: null as string | null, clearError: jest.fn(), retryLastTask: jest.fn(),
  libraryState: { status: 'ready', error: null, saving: false },
  replay: jest.fn(), previous: jest.fn(), skip: jest.fn(), selectCue: jest.fn(), startCue: jest.fn(),
  panic: jest.fn(), stopAll: jest.fn(), exitShow: jest.fn(), voiceStatus: null as { armed: boolean } | null, disarmVoice: jest.fn(), runTask: jest.fn(), recoverShow: jest.fn(),
}
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }))
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
const view = () => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><RecoveryScreen /></I18nProvider></SafeAreaInsetsContext.Provider>
const openTools = (screen: ReturnType<typeof render>) => fireEvent.press(screen.getByRole('button', { name: messages.en['stage.moreTools'] }))
const again = messages.en['stage.playAgain'].replace('{number}', '01')
beforeEach(() => {
  jest.clearAllMocks(); setCriticalSessionActive(true); mockApp.voiceStatus = null; mockApp.error = null
  mockApp.session = { ...mockApp.session, snapshot: legacy, selectedCueId: first, currentCueId: first, currentCueIndex: 0, pendingCommandIds: [], phase: 'running', nativeGeneration: 1, activeVoiceCount: 1 }
  mockApp.runTask.mockImplementation(async (work: () => Promise<unknown>) => { try { await work(); return true } catch { return false } })
})
afterEach(() => { cleanup(); setCriticalSessionActive(false) })

it('disables Replay while a legacy show is paused, because the paused engine refuses a fresh trigger', () => {
  mockApp.session.phase = 'paused'
  const screen = render(view()); openTools(screen)
  const replay = screen.getByRole('button', { name: again })
  expect(replay).toBeDisabled()
  fireEvent.press(replay)
  expect(mockApp.replay).not.toHaveBeenCalled()
})

it('keeps Play again available while an OMS show is paused, where native replays the paused song', () => {
  mockApp.session = { ...mockApp.session, snapshot: oms, phase: 'paused' }
  const screen = render(view()); openTools(screen)
  expect(screen.getByRole('button', { name: again })).toBeEnabled()
})

it('disables Skip on a legacy show, whose engine has no pointer command for it', () => {
  const screen = render(view()); openTools(screen)
  const button = screen.getByRole('button', { name: messages.en['recovery.skip'] })
  expect(button).toBeDisabled(); fireEvent.press(button)
  expect(mockApp.skip).not.toHaveBeenCalled()
})

it('keeps Skip available on an OMS show', () => {
  mockApp.session = { ...mockApp.session, snapshot: oms }
  const screen = render(view()); openTools(screen)
  expect(screen.getByRole('button', { name: messages.en['recovery.skip'] })).toBeEnabled()
})

it('disarms voice without clearing the interruption notice Recovery is explaining', () => {
  mockApp.voiceStatus = { armed: true }; mockApp.session = { ...mockApp.session, phase: 'interrupted' }; mockApp.error = 'PLAYBACK_FAULT: AUDIO_INTERRUPTED'
  const screen = render(view())
  fireEvent.press(screen.getByRole('button', { name: messages.en['voice.disarm'] }))
  expect(mockApp.runTask).toHaveBeenCalledWith(mockApp.disarmVoice, expect.anything(), true)
})

it('returns to the show by collapsing the stack, so a pushed Recovery never leaves a second Run underneath', () => {
  const screen = render(view())
  fireEvent.press(screen.getByRole('button', { name: messages.en['recovery.armed'] }))
  expect(mockRouter.dismissAll).toHaveBeenCalledTimes(1)
  expect(mockRouter.replace).toHaveBeenCalledWith('/run')
  expect(mockRouter.dismissAll.mock.invocationCallOrder[0]).toBeLessThan(mockRouter.replace.mock.invocationCallOrder[0]!)
})

it('collapses the stack the same way after getting an interrupted run ready again', async () => {
  mockApp.session = { ...mockApp.session, phase: 'interrupted' }; mockApp.recoverShow.mockResolvedValueOnce(true)
  const screen = render(view())
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: messages.en['interrupt.getReady'] })) })
  expect(mockRouter.dismissAll).toHaveBeenCalledTimes(1); expect(mockRouter.replace).toHaveBeenCalledWith('/run')
})

it('gets no song ready while an earlier command is still pending, like every other transport here', () => {
  mockApp.session = { ...mockApp.session, pendingCommandIds: [7] }
  const screen = render(view())
  const second = legacy.cues[legacy.cueOrder[1]!]!.name; const ready = () => screen.getByRole('button', { name: `${messages.en['stage.getReady'].replace('{number}', '02')} · ${second}` })
  fireEvent.press(screen.getByLabelText(`02 · ${second}`))
  expect(ready()).toBeDisabled(); fireEvent.press(ready()); expect(mockApp.selectCue).not.toHaveBeenCalled()
  mockApp.session = { ...mockApp.session, pendingCommandIds: [] }; screen.rerender(view())
  fireEvent.press(ready()); expect(mockApp.selectCue).toHaveBeenCalledWith(legacy.cueOrder[1])
})
