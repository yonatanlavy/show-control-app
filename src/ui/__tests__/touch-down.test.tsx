import { act, fireEvent, render } from '@testing-library/react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { compileRunSnapshot } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { ShowSession, type ShowSessionState } from '../../runtime'
import { tenSongIds, tenSongs } from '../../../tests/support/ten-songs'
import { Badge, Button } from '../primitives'
import { RunScreen } from '../screens'
import { createTouchDown } from '../touch-down'

const compiled = compileRunSnapshot(tenSongs, 'set-ten', [])
if (!compiled.ok) throw new Error('fixture must compile')
const mockSnapshot = compiled.snapshot
const mockRouter = { push: jest.fn(), replace: jest.fn() }
const mockApp = {
  show: tenSongs, set: tenSongs.sets[0], touchGuard: false, blackout: false, error: null, busy: false, voiceStatus: null,
  go: jest.fn(), panic: jest.fn(), previous: jest.fn(), pauseResume: jest.fn(), triggerHit: jest.fn(), recoverShow: jest.fn(), setTouchGuard: jest.fn(), setBlackout: jest.fn(), disarmVoice: jest.fn(), runTask: jest.fn(),
  session: {} as ShowSessionState, currentCueId: '', nextCueId: '', cueIndex: -1,
}
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }))
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
const idle = new ShowSession({ engine: null }).getState()
const view = () => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><RunScreen /></I18nProvider></SafeAreaInsetsContext.Provider>
const stage = (changes: Partial<ShowSessionState>) => { mockApp.session = { ...idle, engineAvailable: true, snapshot: mockSnapshot, phase: 'ready', selectedCueId: tenSongIds[0]!, nextCueId: tenSongIds[1]!, nextCueIndex: 1, ...changes } }
const mount = async () => { const screen = render(view()); await act(async () => undefined); return screen }
type Screen = Awaited<ReturnType<typeof mount>>

/** What React Native tells the key about one finger, in its own order. */
const at = (pageX: number, id = 0, touches = 1) => ({ nativeEvent: { pageX, pageY: 600, identifier: id, touches: Array.from({ length: touches }, () => ({})) } })
const key = (screen: Screen, name: RegExp) => screen.UNSAFE_getAllByType(Button).find((button) => name.test(button.props.accessibilityLabel ?? button.props.label))!
/** The pressable inside the key, with the handlers Button gives it. */
const pressable = (screen: Screen, name: RegExp) => key(screen, name).findAll((node) => typeof node.props.onPressIn === 'function' && typeof node.props.onTouchStart === 'function')[0]!.props
let clock = 0
const later = (ms: number) => { clock += ms; act(() => { jest.advanceTimersByTime(ms) }) }
beforeEach(() => { jest.useFakeTimers(); clock = 10_000; jest.spyOn(performance, 'now').mockImplementation(() => clock); jest.clearAllMocks(); mockApp.touchGuard = false; mockApp.blackout = false; stage({}) })
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers() })

describe('GO answers the finger, not its release', () => {
  it('starts as the finger lands, and once', async () => {
    const screen = await mount(); later(600); const go = pressable(screen, /^GO/)
    act(() => { go.onTouchStart(at(200)); go.onPressIn(at(200)) }); expect(mockApp.go).toHaveBeenCalledTimes(1)
    act(() => { go.onTouchEnd(at(200)); go.onPress() }); later(10); expect(mockApp.go).toHaveBeenCalledTimes(1)
    // The next touch is a new GO. The engine has its own guard against a nervous second one.
    act(() => { go.onTouchStart(at(200)); go.onPressIn(at(200)); go.onTouchEnd(at(200)); go.onPress() }); expect(mockApp.go).toHaveBeenCalledTimes(2)
  })
  it('does not start again when the finger slides off the key and back', async () => {
    const screen = await mount(); later(600); const go = pressable(screen, /^GO/)
    act(() => { go.onTouchStart(at(200)); go.onPressIn(at(200)) }); later(400)
    act(() => { go.onPressIn(at(210)) }); act(() => { go.onTouchEnd(at(210)); go.onPress() }); later(10)
    expect(mockApp.go).toHaveBeenCalledTimes(1)
  })
  it('lets a finger that left the key and lifted elsewhere be followed by a real GO', async () => {
    const screen = await mount(); later(600); const go = pressable(screen, /^GO/)
    act(() => { go.onTouchStart(at(200)); go.onPressIn(at(200)); go.onTouchEnd(at(200)) }); later(10)
    act(() => { go.onTouchStart(at(200)); go.onPressIn(at(200)) }); expect(mockApp.go).toHaveBeenCalledTimes(2)
  })
  it('acts for a screen reader, a keyboard or a switch, which press without a touch', async () => {
    const screen = await mount()
    fireEvent.press(screen.getByRole('button', { name: /^GO/ })); expect(mockApp.go).toHaveBeenCalledTimes(1)
    fireEvent.press(screen.getByRole('button', { name: /^GO/ })); expect(mockApp.go).toHaveBeenCalledTimes(2)
  })
  it('waits for the release beside the edges, where the phone’s own back swipe begins', async () => {
    const screen = await mount(); later(600); const go = pressable(screen, /^GO/)
    act(() => { go.onTouchStart(at(12)); go.onPressIn(at(12)) }); expect(mockApp.go).not.toHaveBeenCalled()
    act(() => { go.onTouchEnd(at(12)); go.onPress() }); expect(mockApp.go).toHaveBeenCalledTimes(1)
  })
  it('ignores the second half of a double tap on the key before the show', async () => {
    const screen = await mount(); const go = pressable(screen, /^GO/)
    later(180); act(() => { go.onTouchStart(at(200)); go.onPressIn(at(200)); go.onTouchEnd(at(200)); go.onPress() }); expect(mockApp.go).not.toHaveBeenCalled()
    later(600); act(() => { go.onTouchStart(at(200)); go.onPressIn(at(200)) }); expect(mockApp.go).toHaveBeenCalledTimes(1)
  })
  it('answers a finger that landed a moment too early when it lifts, and Resume at once', async () => {
    const screen = await mount(); const go = pressable(screen, /^GO/)
    later(350); act(() => { go.onPressIn(at(200)) }); expect(mockApp.go).not.toHaveBeenCalled(); later(100); act(() => { go.onPress() }); expect(mockApp.go).toHaveBeenCalledTimes(1)
    stage({ phase: 'paused', currentCueId: 'song-1', selectedCueId: 'song-1', activeVoiceCount: 1, mainSequenceVoiceCount: 1 }); screen.rerender(view()); later(60)
    const resume = pressable(screen, /^Resume/); act(() => { resume.onPressIn(at(200)) }); expect(mockApp.go).toHaveBeenCalledTimes(2)
  })
  it('gets ready after a call only on release, and the GO that replaces it does not take the same tap', async () => {
    stage({ phase: 'interrupted' }); const screen = await mount(); later(600)
    const ready = key(screen, /^Get ready/); expect(ready.props.onTouchDown).toBeUndefined()
    act(() => { ready.props.onPress() }); expect(mockApp.recoverShow).toHaveBeenCalledTimes(1); expect(mockApp.go).not.toHaveBeenCalled()
    stage({}); screen.rerender(view()); later(150); const go = pressable(screen, /^GO/)
    act(() => { go.onTouchStart(at(200)); go.onPressIn(at(200)); go.onTouchEnd(at(200)); go.onPress() }); expect(mockApp.go).not.toHaveBeenCalled()
  })
  it('keeps Fade out all and every other key on the release', async () => {
    const screen = await mount()
    for (const button of screen.UNSAFE_getAllByType(Button)) if (button.props.variant !== 'go') expect(button.props.onTouchDown).toBeUndefined()
  })
})

describe('one touch, one act', () => {
  const [one, two, three] = [{}, {}, {}]
  it('treats a second finger on the key as part of the first', () => {
    const touch = createTouchDown(); const act = jest.fn()
    touch.start('0', one, true); touch.land('0', one, act); touch.start('1', two, false); touch.end('1'); touch.end('0'); touch.lift(act, act)
    expect(act).toHaveBeenCalledTimes(1)
  })
  it('knows the touch that has just landed, whether the phone names the press or the touch first', () => {
    const touch = createTouchDown(); const act = jest.fn()
    touch.land('0', one, act); touch.start('0', one, true); touch.lift(act, act); touch.end('0'); expect(act).toHaveBeenCalledTimes(1)
    touch.start('0', two, true); touch.land('0', two, act); touch.lift(act, act); touch.end('0'); expect(act).toHaveBeenCalledTimes(2)
  })
  it('recovers when the end of a touch was never told', () => {
    const touch = createTouchDown(); const act = jest.fn()
    touch.start('0', one, true); touch.land('0', one, act); touch.start('1', two, true); touch.land('1', two, act)
    expect(act).toHaveBeenCalledTimes(2)
    // The same finger number again, told in the phone's order: the key is late, never dead.
    touch.land('1', three, act); touch.start('1', three, true); touch.lift(act, act); expect(act).toHaveBeenCalledTimes(3)
  })
  it('answers every press of a pointer that tells no touches, also when the key was busy at the last release', () => {
    const touch = createTouchDown(); const act = jest.fn()
    touch.land('0', one, act); touch.land('0', two, act); touch.lift(act, act); expect(act).toHaveBeenCalledTimes(2)
  })
  it('asks once more on release when the landing came too early', () => {
    const touch = createTouchDown(); const press = jest.fn(); const act = jest.fn().mockReturnValueOnce(false)
    touch.land('0', one, act); touch.start('0', one, true); touch.lift(press, act); expect(act).toHaveBeenCalledTimes(2); expect(press).not.toHaveBeenCalled()
  })
  it('does not let the end of the last touch open the release of the next one', () => {
    const touch = createTouchDown(); const act = jest.fn()
    touch.start('0', one, true); touch.land('0', one, act); touch.end('0')
    touch.start('0', two, true); touch.land('0', two, act); jest.advanceTimersByTime(50); touch.lift(act, act)
    expect(act).toHaveBeenCalledTimes(2)
  })
})

describe('after Fade out all', () => {
  it('stays on the stage and says what is happening on the key itself', async () => {
    stage({ phase: 'running', currentCueId: 'song-5', selectedCueId: 'song-5', nextCueId: 'song-6', activeVoiceCount: 1, mainSequenceVoiceCount: 1 })
    const screen = await mount()
    fireEvent.press(screen.getByRole('button', { name: messages.en['run.fade'].replace('{seconds}', '2') }))
    expect(mockApp.panic).toHaveBeenCalledTimes(1); expect(mockRouter.push).not.toHaveBeenCalled(); expect(mockRouter.replace).not.toHaveBeenCalled()
    stage({ phase: 'fading', currentCueId: '', selectedCueId: 'song-6', nextCueId: 'song-7', fadingCueId: 'song-5', activeVoiceCount: 1, backTarget: { cueId: 'song-5', positionMs: 41_000, durationMs: 60_000 } }); screen.rerender(view())
    const fading = screen.getByRole('button', { name: 'Fading out 05 · Song 6' }); expect(fading).toBeDisabled()
    const go = pressable(screen, /^Fading/); expect(go.disabled).toBe(true)
    stage({ phase: 'ready', currentCueId: '', selectedCueId: 'song-6', nextCueId: 'song-7', backTarget: { cueId: 'song-5', positionMs: 41_000, durationMs: 60_000 } }); screen.rerender(view())
    expect(screen.getByRole('button', { name: 'GO · Song 6' })).toBeEnabled(); expect(screen.getByText('05 faded out. Press GO for 06.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Back to 05 · 0:41 · Song 5' })).toBeEnabled()
  })
})

describe('a dark stage', () => {
  const dark = async () => { mockApp.blackout = true; mockApp.touchGuard = true; stage({ phase: 'running', currentCueId: 'song-5', selectedCueId: 'song-5', nextCueId: 'song-6', activeVoiceCount: 1, mainSequenceVoiceCount: 1, progressCueId: 'song-5', progressPositionMs: 41_000, progressDurationMs: 60_000 }); return mount() }
  it('keeps the song and its time left, and takes the light off every key', async () => {
    const screen = await dark()
    expect(screen.getByLabelText(messages.en['run.remaining']).props.accessibilityValue.text).toBe('00:19'); expect(screen.getByText('05 Song 5')).toBeTruthy()
    for (const button of screen.UNSAFE_getAllByType(Button)) expect(button.props.dimmed).toBe(true)
  })
  it('is left by holding, never by a tap', async () => {
    const screen = await dark(); const leave = key(screen, /^Blackout on/)
    act(() => { leave.props.onPress() }); expect(mockApp.setBlackout).not.toHaveBeenCalled(); expect(mockApp.setTouchGuard).not.toHaveBeenCalled()
    act(() => { leave.props.onLongPress() }); expect(mockApp.setBlackout).toHaveBeenCalledWith(false); expect(mockApp.setTouchGuard).toHaveBeenCalledWith(false)
  })
})

describe('where the sound goes', () => {
  it.each([['speaker', 'Phone speaker', 'warning'], ['bluetooth', 'Bluetooth', 'neutral'], ['wired', 'Cable', 'neutral'], ['', 'OUTPUT ?', 'warning']] as const)('names %s, and is amber only when it needs a look', async (outputRoute, label, tone) => {
    stage({ outputRoute }); const screen = await mount()
    expect(screen.UNSAFE_getAllByType(Badge).find((badge) => badge.props.label === label)!.props.tone).toBe(tone)
    fireEvent.press(screen.getByRole('button', { name: label }))
    // It never promises that the room hears anything.
    expect(screen.getByText(outputRoute === 'speaker' ? messages.en['stage.speakerHelp'] : outputRoute ? messages.en['stage.outputHelp'] : messages.en['live.outputHelp'])).toBeTruthy()
  })
})
