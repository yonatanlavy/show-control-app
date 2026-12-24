import { act, fireEvent, render, within } from '@testing-library/react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { compileRunSnapshot } from '../../domain'
import { I18nProvider, messages, type MessageKey } from '../../i18n'
import { ShowSession, type ShowSessionState } from '../../runtime'
import { tenSongIds, tenSongs } from '../../../tests/support/ten-songs'
import { RecoveryScreen, RunScreen } from '../screens'

const compiled = compileRunSnapshot(tenSongs, 'set-ten', [])
if (!compiled.ok) throw new Error('fixture must compile')
const mockSnapshot = compiled.snapshot
const mockRouter = { push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() }
const mockApp = {
  show: tenSongs, set: tenSongs.sets[0], libraryState: { controllerProfiles: [] }, touchGuard: false, blackout: false, error: null, busy: false, voiceStatus: null,
  go: jest.fn(), panic: jest.fn(), stopAll: jest.fn(), previous: jest.fn(), skip: jest.fn(), replay: jest.fn(), selectCue: jest.fn(), startCue: jest.fn(), pauseResume: jest.fn(), triggerHit: jest.fn(), recoverShow: jest.fn(),
  setTouchGuard: jest.fn(), setBlackout: jest.fn(), disarmVoice: jest.fn(), runTask: jest.fn(), exitShow: jest.fn(),
  session: {} as ShowSessionState, currentCueId: '', nextCueId: '', cueIndex: -1,
}
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }))
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
const idle = new ShowSession({ engine: null }).getState()
const view = (page = <RunScreen />) => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider>{page}</I18nProvider></SafeAreaInsetsContext.Provider>
function set(changes: Partial<ShowSessionState>) {
  mockApp.session = { ...idle, engineAvailable: true, snapshot: mockSnapshot, sessionPurpose: 'performance', backTarget: null, endedCueId: '', ...changes }
  mockApp.currentCueId = mockApp.session.currentCueId; mockApp.nextCueId = mockApp.session.nextCueId
}
const playing = (index: number, changes: Partial<ShowSessionState> = {}) => set({ phase: 'running', currentCueId: tenSongIds[index]!, selectedCueId: tenSongIds[index]!, currentCueIndex: index, nextCueIndex: index + 1, nextCueId: tenSongIds[index + 1] ?? '', activeVoiceCount: 1, mainSequenceVoiceCount: 1, ...changes })
const waiting = (index: number, changes: Partial<ShowSessionState> = {}) => set({ phase: 'ready', selectedCueId: tenSongIds[index]!, currentCueIndex: -1, nextCueIndex: index + 1, nextCueId: tenSongIds[index + 1] ?? '', ...changes })
const text = (key: MessageKey, values: Record<string, string> = {}) => Object.entries(values).reduce((value, [name, replacement]) => value.replace(`{${name}}`, replacement), messages.en[key])
const run = async () => { const screen = render(view()); await act(async () => undefined); return screen }
beforeEach(() => { jest.clearAllMocks(); mockApp.previous.mockReturnValue(1); mockApp.libraryState = { controllerProfiles: [] }; mockApp.show = tenSongs })

describe('one GO too many', () => {
  it('offers the cut song and its place beside the fade, and one press only goes back', async () => {
    playing(5, { backTarget: { cueId: 'song-5', positionMs: 41_000, durationMs: 60_000 } })
    const screen = await run(); const back = screen.getByRole('button', { name: 'Back to 05 · 0:41 · Song 5' })
    expect(back).toBeEnabled(); expect(back.props.accessibilityHint).toBe(text('live.backHint', { name: 'Song 5' }))
    fireEvent.press(back)
    expect(mockApp.previous).toHaveBeenCalledTimes(1); expect(mockApp.go).not.toHaveBeenCalled(); expect(mockApp.panic).not.toHaveBeenCalled(); expect(mockRouter.push).not.toHaveBeenCalled()
  })
  it('then says that GO continues, and that one more Back starts the same song from the top', async () => {
    waiting(4, { resumePoint: { cueId: 'song-5', positionMs: 41_000, durationMs: 60_000 }, backTarget: { cueId: 'song-5', positionMs: null, durationMs: null } })
    const screen = await run()
    expect(screen.getByRole('button', { name: '05 from the top · Song 5' })).toBeEnabled()
    expect(screen.getAllByText(/0:41/).length).toBeGreaterThan(0)
  })
  it('has nothing to undo before the first GO, and ignores a second press while it is fading back', async () => {
    waiting(0); const screen = await run()
    expect(screen.getByRole('button', { name: messages.en['command.PREVIOUS'] })).toBeDisabled(); screen.unmount()
    playing(5, { phase: 'fading', backTarget: null }); const fading = await run()
    expect(fading.getByRole('button', { name: messages.en['command.PREVIOUS'] })).toBeDisabled()
  })
})

describe('what happens at the end of the song', () => {
  const line = (screen: Awaited<ReturnType<typeof run>>) => within(screen.getByTestId('run-outlook'))
  it('says that an ordinary song waits, and counts down to the one crossfade', async () => {
    playing(0); const first = await run(); expect(line(first).getByText(messages.en['live.endWaits'])).toBeTruthy(); first.unmount()
    playing(2, { progressCueId: 'song-3', progressPositionMs: 52_000, progressDurationMs: 60_000 })
    const third = await run(); expect(line(third).getByText('Crossfades into 04 in 0:06')).toBeTruthy()
  })
  it('explains what one more GO does now', async () => {
    playing(0); const first = await run(); expect(first.getByText(text('live.goFades', { current: '01', next: '02', seconds: '1.8' }))).toBeTruthy(); first.unmount()
    playing(2); const third = await run(); expect(third.getByText(text('live.goCrossfades', { current: '03', next: '04', seconds: '2' }))).toBeTruthy()
  })
  it('tells a song that ended apart from a show that has not started', async () => {
    waiting(0); const before = await run(); expect(before.getByText(messages.en['live.upFirst'])).toBeTruthy(); expect(before.queryByText(/Song ended/)).toBeNull(); before.unmount()
    waiting(1, { endedCueId: 'song-1' }); const after = await run(); expect(after.getByText(text('live.ended', { number: '02' }))).toBeTruthy()
  })
  it('names what the last GO does', async () => {
    playing(9); const screen = await run()
    const end = screen.getByRole('button', { name: `${messages.en['live.endShow']} · ${text('live.fadesOut', { name: 'Song 10' })}` })
    expect(screen.queryByRole('button', { name: messages.en['run.next'] })).toBeNull(); fireEvent.press(end); expect(mockApp.go).toHaveBeenCalledTimes(1)
  })
})

describe('only what this show uses', () => {
  it('leaves Hits, Voice and the remote badge out of a show without them', async () => {
    playing(0); const screen = await run()
    for (const key of ['run.hits', 'voice.off', 'voice.disarm'] as const) expect(screen.queryByRole('button', { name: messages.en[key] })).toBeNull()
    expect(screen.queryByLabelText(new RegExp(messages.en['refine.voices']))).toBeNull()
    expect(screen.queryByText(messages.en['live.remoteHelp'])).toBeNull()
    expect(screen.getByRole('button', { name: text('run.fade', { seconds: '2' }) })).toBeEnabled()
  })
  it('opens Recovery without stopping or fading anything', async () => {
    playing(5); const screen = await run(); fireEvent.press(screen.getByRole('button', { name: messages.en['run.recovery'] }))
    expect(mockRouter.push).toHaveBeenCalledWith('/recovery')
    expect(mockApp.stopAll).not.toHaveBeenCalled(); expect(mockApp.panic).not.toHaveBeenCalled(); expect(mockApp.previous).not.toHaveBeenCalled()
  })
  it('keeps the count of active sounds in Recovery diagnostics', async () => {
    playing(5); const screen = render(view(<RecoveryScreen />)); await act(async () => undefined)
    expect(screen.queryByLabelText(`${messages.en['refine.voices']}: 1 / 8`)).toBeNull()
    fireEvent.press(screen.getByRole('button', { name: messages.en['common.diagnostics'] }))
    expect(screen.getByLabelText(`${messages.en['refine.voices']}: 1 / 8`)).toBeTruthy(); expect(mockApp.stopAll).not.toHaveBeenCalled()
  })
})

describe('while a song simply plays', () => {
  it('moves the clock without redrawing the rest of the stage', async () => {
    playing(2, { progressCueId: 'song-3', progressPositionMs: 40_000, progressDurationMs: 60_000 })
    const listeners = new Set<() => void>(); let moved = mockApp.session
    Object.assign(mockApp, { sessionClock: { subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }, get: () => moved, now: () => moved } })
    try {
      const screen = await run(); expect(screen.getByLabelText(messages.en['run.remaining']).props.accessibilityValue.text).toBe('00:20')
      // The stage itself reads `session`. Taking it away proves that nothing but the clock asks again.
      const go = screen.getByRole('button', { name: /Song 4/ }); const press = go.props.onClick
      moved = { ...moved, progressPositionMs: 50_000 }; act(() => { listeners.forEach((listener) => listener()) })
      expect(screen.getByLabelText(messages.en['run.remaining']).props.accessibilityValue.text).toBe('00:10')
      expect(within(screen.getByTestId('run-outlook')).getByText('Crossfades into 04 in 0:08')).toBeTruthy()
      expect(screen.getByRole('button', { name: /Song 4/ }).props.onClick).toBe(press)
    } finally { Object.assign(mockApp, { sessionClock: undefined }) }
  })
})
