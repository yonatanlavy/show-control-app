import { act, fireEvent, render, within } from '@testing-library/react-native'
import { StyleSheet, Text } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { size } from '../../design'
import { compileRunSnapshot } from '../../domain'
import { I18nProvider, messages, type MessageKey } from '../../i18n'
import { ShowSession, type ShowSessionState } from '../../runtime'
import { tenSongIds, tenSongs } from '../../../tests/support/ten-songs'
import { operationErrorKey } from '../feedback'
import { confirmMs } from '../run-screen'
import { RunScreen } from '../screens'
import { stageCover } from '../simple-deck'
import { SimpleModeContext } from '../simple-mode'

const compiled = compileRunSnapshot(tenSongs, 'set-ten', [])
if (!compiled.ok) throw new Error('fixture must compile')
const mockSnapshot = compiled.snapshot
const mockRouter = { push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), dismissAll: jest.fn() }
const mockApp = {
  show: tenSongs, set: tenSongs.sets[0], libraryState: { controllerProfiles: [] }, touchGuard: false, blackout: false, error: null as string | null, busy: false, voiceStatus: null as { armed: boolean } | null,
  go: jest.fn(), panic: jest.fn(), stopAll: jest.fn(), previous: jest.fn(), pauseResume: jest.fn(), triggerHit: jest.fn(), recoverShow: jest.fn(),
  setTouchGuard: jest.fn(), setBlackout: jest.fn(), disarmVoice: jest.fn(), runTask: jest.fn((work: () => Promise<unknown>) => work().then(() => true, () => false)), exitShow: jest.fn(),
  session: {} as ShowSessionState, currentCueId: '', nextCueId: '', cueIndex: -1,
}
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }))
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
const idle = new ShowSession({ engine: null }).getState()
const view = (simple = true) => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><SimpleModeContext.Provider value={simple}><RunScreen /></SimpleModeContext.Provider></I18nProvider></SafeAreaInsetsContext.Provider>
function set(changes: Partial<ShowSessionState>) {
  mockApp.session = { ...idle, engineAvailable: true, snapshot: mockSnapshot, sessionPurpose: 'performance', backTarget: null, endedCueId: '', outputRoute: 'bluetooth', ...changes }
  mockApp.currentCueId = mockApp.session.currentCueId; mockApp.nextCueId = mockApp.session.nextCueId
}
const playing = (index: number, changes: Partial<ShowSessionState> = {}) => set({ phase: 'running', currentCueId: tenSongIds[index]!, selectedCueId: tenSongIds[index]!, currentCueIndex: index, nextCueIndex: index + 1, nextCueId: tenSongIds[index + 1] ?? '', activeVoiceCount: 1, mainSequenceVoiceCount: 1, ...changes })
const finish = (changes: Partial<ShowSessionState> = {}) => set({ phase: 'stopped', currentCueId: '', selectedCueId: '', currentCueIndex: 9, nextCueIndex: 11, nextCueId: '', ...changes })
const en = messages.en
const text = (key: MessageKey, values: Record<string, string> = {}) => Object.entries(values).reduce((value, [name, replacement]) => value.replace(`{${name}}`, replacement), en[key])
const mount = async (simple = true) => { const screen = render(view(simple)); await act(async () => undefined); return screen }
type Screen = Awaited<ReturnType<typeof mount>>
const names = (screen: Screen) => screen.getAllByRole('button').map((key) => String(key.props.accessibilityLabel))
const key = (screen: Screen, name: string) => screen.getByRole('button', { name })
const fade = text('run.fade', { seconds: '2' })
/** The clock that tells a hurried tap from a meant one. */
let ahead = 0; const later = (ms: number) => { ahead += ms }
beforeAll(() => { jest.spyOn(performance, 'now').mockImplementation(() => Date.now() + ahead) })
beforeEach(() => { jest.clearAllMocks(); Object.assign(mockApp, { touchGuard: false, blackout: false, error: null, voiceStatus: null }); mockApp.previous.mockReturnValue(1); mockApp.exitShow.mockResolvedValue(true) })

describe('the stage in simple mode', () => {
  it('has six keys while a song plays, and names the next song once, on the key that starts it', async () => {
    playing(0); const screen = await mount()
    expect(names(screen)).toEqual([en['command.PREVIOUS'], fade, 'NEXT · Song 2', en['run.pause'], en['practice.songs'], en['nav.more']])
    expect(screen.getByText('Song 1')).toBeTruthy(); expect(screen.queryAllByText(/Song 2/)).toHaveLength(1)
    fireEvent.press(key(screen, 'NEXT · Song 2')); expect(mockApp.go).toHaveBeenCalledTimes(1)
  })
  it('has every key of the full stage on it or under More', async () => {
    playing(0); const full = await mount(false); const everything = names(full); full.unmount()
    const screen = await mount(); fireEvent.press(key(screen, en['nav.more'])); const reached = names(screen)
    // The place of the sound is said on the full stage at all times, and here when it needs a look.
    for (const name of everything.filter((candidate) => candidate !== en['stage.output.bluetooth'])) expect(reached).toContain(name)
    expect(reached).toContain(en['recovery.exit'])
  })
  it('keeps the keys of a show that uses Hits or voice on the stage, never under More', async () => {
    playing(0, { snapshot: { ...mockSnapshot, hitCueIds: ['song-9'] } }); mockApp.voiceStatus = { armed: true }; const screen = await mount()
    expect(names(screen)).toEqual(expect.arrayContaining([en['run.hits'], en['voice.disarm']]))
    fireEvent.press(key(screen, en['run.hits'])); fireEvent.press(key(screen, 'Song 9')); expect(mockApp.triggerHit).toHaveBeenCalledWith('song-9')
  })
  it('fades everything out in one press from every state, with a full target', async () => {
    const states: (() => void)[] = [() => playing(0), () => playing(0, { phase: 'paused' }), () => { playing(0); mockApp.touchGuard = true }, () => { playing(0); mockApp.touchGuard = true; mockApp.blackout = true }, () => playing(0, { phase: 'fault' }), () => { playing(0); mockApp.error = 'CAPACITY_REFUSAL' }]
    for (const state of states) {
      Object.assign(mockApp, { touchGuard: false, blackout: false, error: null }); state(); mockApp.panic.mockClear(); const screen = await mount()
      const panic = key(screen, fade); expect(panic).toBeEnabled(); expect(StyleSheet.flatten(panic.props.style).minHeight).toBeGreaterThanOrEqual(size.control)
      fireEvent.press(panic); expect(mockApp.panic).toHaveBeenCalledTimes(1); screen.unmount()
    }
    // With the tray open it is the same key in the same place.
    playing(0); mockApp.touchGuard = false; mockApp.blackout = false; mockApp.error = null; const screen = await mount(); fireEvent.press(key(screen, en['nav.more'])); fireEvent.press(key(screen, fade)); expect(mockApp.panic).toHaveBeenCalledTimes(2)
  })
  it('closes the tray with GO, and with each thing that is chosen in it', async () => {
    playing(0); const screen = await mount(); const open = () => fireEvent.press(key(screen, en['nav.more'])); const shut = () => expect(screen.queryByRole('button', { name: en['run.blackout'] })).toBeNull()
    open(); fireEvent.press(key(screen, 'NEXT · Song 2')); shut()
    open(); fireEvent.press(key(screen, en['run.guard'])); expect(mockApp.setTouchGuard).toHaveBeenCalledWith(true); shut()
    open(); fireEvent.press(key(screen, en['run.blackout'])); expect(mockApp.setBlackout).toHaveBeenCalledWith(true); shut()
    open(); fireEvent.press(key(screen, en['timer.title'])); shut(); expect(names(screen).length).toBeGreaterThan(6)
  })
  it('turns More into the way out of a locked or dark stage, which a stray tap cannot take', async () => {
    playing(0); mockApp.touchGuard = true; const screen = await mount(); const lock = `${en['run.guardOn']} · ${en['run.unlock']}`
    fireEvent.press(key(screen, lock)); expect(mockApp.setTouchGuard).not.toHaveBeenCalled()
    expect(key(screen, 'NEXT · Song 2')).toBeDisabled(); expect(key(screen, en['run.pause'])).toBeDisabled(); expect(key(screen, en['practice.songs'])).toBeDisabled()
    fireEvent(key(screen, lock), 'longPress'); expect(mockApp.setTouchGuard).toHaveBeenCalledWith(false); screen.unmount()
    mockApp.touchGuard = false; mockApp.blackout = true; mockApp.setTouchGuard.mockClear(); const dark = await mount(); const leave = `${en['run.blackoutOn']} · ${en['stage.leaveBlackout']}`
    fireEvent.press(key(dark, leave)); expect(mockApp.setBlackout).not.toHaveBeenCalled()
    // A screen reader has no hold, so its own press opens.
    fireEvent(key(dark, leave), 'accessibilityAction', { nativeEvent: { actionName: 'activate' } }); expect(mockApp.setBlackout).toHaveBeenCalledWith(false)
  })
  it('asks before a running show ends, with the way on where the first tap was', async () => {
    playing(0); const screen = await mount(); const open = () => fireEvent.press(key(screen, en['nav.more'])); open(); const places = names(screen); const place = places.indexOf(en['recovery.exit'])
    fireEvent.press(key(screen, en['recovery.exit'])); expect(mockApp.exitShow).not.toHaveBeenCalled()
    // The two answers stand on the row End show was on. The one on its own side keeps the show, so a hurried second tap ends nothing.
    expect(names(screen)).toEqual([en['recovery.exit'], en['simple.endNo'], ...places.slice(place + 1)]); expect(screen.getByText(en['simple.endYes'])).toBeTruthy()
    fireEvent.press(key(screen, en['simple.endNo'])); expect(names(screen)).toEqual(places); expect(mockApp.exitShow).not.toHaveBeenCalled()
    fireEvent.press(key(screen, en['recovery.exit'])); await act(async () => { fireEvent.press(key(screen, en['recovery.exit'])) })
    expect(mockApp.exitShow).toHaveBeenCalledTimes(1); expect(mockRouter.replace).toHaveBeenCalledWith('/')
  })
  it('takes the question back when nobody answers it', async () => {
    jest.useFakeTimers(); playing(0); const screen = await mount(); fireEvent.press(key(screen, en['nav.more'])); fireEvent.press(key(screen, en['recovery.exit'])); act(() => { jest.advanceTimersByTime(confirmMs) })
    expect(screen.queryByText(en['simple.endYes'])).toBeNull(); expect(key(screen, en['run.blackout'])).toBeTruthy(); screen.unmount(); jest.useRealTimers()
  })
  it('leaves a finished show in one press, but asks while a Hit still sounds', async () => {
    finish(); const over = await mount(); expect(over.getByText(en['refine.finished'])).toBeTruthy(); expect(over.getByText(en['simple.leave'])).toBeTruthy()
    await act(async () => { fireEvent.press(key(over, en['recovery.exit'])) }); expect(mockApp.exitShow).toHaveBeenCalledTimes(1); over.unmount()
    mockApp.exitShow.mockClear(); finish({ activeVoiceCount: 1 }); const sounding = await mount(); await act(async () => { fireEvent.press(key(sounding, en['recovery.exit'])) }); expect(mockApp.exitShow).not.toHaveBeenCalled()
    await act(async () => { fireEvent.press(key(sounding, en['recovery.exit'])) }); expect(mockApp.exitShow).toHaveBeenCalledTimes(1)
  })
  it('does not take the tap that opened the stage for a GO, and takes every one after it', async () => {
    set({ phase: 'ready', selectedCueId: 'song-1', nextCueId: 'song-1', nextCueIndex: 0 }); const screen = await mount(); const go = () => fireEvent.press(screen.getByRole('button', { name: /^GO/ }))
    go(); expect(mockApp.go).not.toHaveBeenCalled(); later(1300); go(); expect(mockApp.go).toHaveBeenCalledTimes(1); screen.unmount()
    // Once something has been heard there is no such wait: coming back from Songs, GO answers at once.
    mockApp.go.mockClear(); set({ phase: 'ready', selectedCueId: 'song-2', nextCueId: 'song-2', nextCueIndex: 1, backTarget: { cueId: 'song-1', positionMs: 900 } as NonNullable<ShowSessionState['backTarget']> }); const back = await mount()
    fireEvent.press(back.getByRole('button', { name: /^GO/ })); expect(mockApp.go).toHaveBeenCalledTimes(1); back.unmount()
  })
  it('lights the cover and the clock while a song plays, and only then', async () => {
    const light = (screen: Screen) => StyleSheet.flatten(screen.getByTestId('stage-cover', { includeHiddenElements: true }).props.style)?.opacity ?? 1
    playing(0); const on = await mount(); expect(light(on)).toBe(1); expect(on.getByText(en['run.now'])).toBeTruthy(); on.unmount()
    playing(0, { phase: 'paused' }); const paused = await mount(); expect(light(paused)).toBeLessThan(1); expect(paused.getByText(en['state.paused'].toUpperCase())).toBeTruthy(); expect(paused.queryByText(en['run.now'])).toBeNull(); paused.unmount()
    set({ phase: 'ready', selectedCueId: 'song-1', nextCueId: 'song-1', nextCueIndex: 0 }); expect(light(await mount())).toBeLessThan(1)
  })
  it('keeps the countdown to what starts by itself in view beside a warning, and the warning in view beside the Hits', async () => {
    playing(2, { snapshot: { ...mockSnapshot, hitCueIds: ['song-9'] } }); mockApp.error = 'CAPACITY_REFUSAL'; const screen = await mount(); const said = text(operationErrorKey('CAPACITY_REFUSAL'))
    expect(screen.getByTestId('run-outlook')).toBeTruthy(); expect(screen.getByText(said)).toBeTruthy(); fireEvent.press(key(screen, en['run.hits'])); expect(key(screen, 'Song 9')).toBeTruthy()
    expect(screen.getByText(said).props.accessibilityLiveRegion).toBe('polite')
  })
  it('says how a locked and a dark stage open', async () => {
    playing(0); mockApp.touchGuard = true; const locked = await mount(); expect(locked.getByText(en['run.unlock'])).toBeTruthy(); locked.unmount()
    mockApp.blackout = true; expect((await mount()).getByText(en['simple.darkHint'])).toBeTruthy()
  })
  it('stays on the stage when the sound could not be stopped', async () => {
    finish(); mockApp.exitShow.mockResolvedValue(false); const screen = await mount(); await act(async () => { fireEvent.press(key(screen, en['recovery.exit'])) })
    expect(mockRouter.replace).not.toHaveBeenCalled(); expect(key(screen, en['recovery.exit'])).toBeEnabled()
  })
  it('says what is wrong in words on the stage, and leads to Recovery', async () => {
    playing(0); mockApp.error = 'TRANSITION_REFUSED'; const refused = await mount(); expect(within(refused.getByTestId('stage-note')).getByText(en['practice.transitionRefused'])).toBeTruthy(); expect(refused.getByTestId('stage-note').props.accessibilityLiveRegion).toBe('polite'); refused.unmount()
    mockApp.error = null; playing(0, { phase: 'fault' }); const broken = await mount(); expect(broken.getByText(en['interrupt.hint'])).toBeTruthy(); expect(broken.getByText(en['state.fault'])).toBeTruthy()
    fireEvent.press(key(broken, en['run.recovery'])); expect(mockRouter.push).toHaveBeenCalledWith('/recovery')
  })
  it('names the sound when it leaves the phone itself or is not known, and stays quiet when it is connected', async () => {
    playing(0, { outputRoute: 'speaker' }); const phone = await mount(); fireEvent.press(key(phone, en['stage.output.speaker'])); expect(phone.getByText(en['stage.speakerHelp'])).toBeTruthy(); phone.unmount()
    playing(0, { outputRoute: 'wired' }); expect((await mount()).queryByText(en['stage.output.wired'])).toBeNull()
  })
  it('counts down to what will happen by itself, and does not explain GO', async () => {
    playing(2); const crossfade = await mount(); expect(crossfade.getByTestId('run-outlook')).toBeTruthy(); crossfade.unmount()
    playing(0); expect((await mount()).queryByTestId('run-outlook')).toBeNull()
  })
  it('gives GO more room than the full stage does, and the same room whatever is written on it', async () => {
    const height = (screen: Screen) => StyleSheet.flatten(screen.getByRole('button', { name: /^(NEXT|GO|Complete|Fading)/ }).props.style).height as number
    playing(0); const simple = await mount(); const tall = height(simple); expect(tall).toBeGreaterThanOrEqual(size.go); simple.unmount(); const full = await mount(false); expect(tall).toBeGreaterThan(height(full)); full.unmount()
    finish(); expect(height(await mount())).toBe(tall)
  })
  it('never lets the cover take room from the clock', () => {
    expect(stageCover({ height: 620, width: 380, figures: 4 })).toBe(size.coverHero)
    // Too little for a picture worth looking at: the small cover stands beside the name instead.
    expect(stageCover({ height: 300, width: 380, figures: 4 })).toBeNull(); expect(stageCover({ height: 620, width: 200, figures: 4 })).toBeNull()
    for (let height = 300; height < 700; height += 10) { const cover = stageCover({ height, width: 380, figures: 4 }); expect(cover === null || cover >= size.coverLarge && cover <= size.coverHero).toBe(true) }
  })
  it('says which song of a combined one is on, and gives the place to a warning', async () => {
    const parts = { 'song-1': [{ name: '01 Walk-in', startMs: 0 }, { name: '02 Reveal', startMs: 20_000 }, { name: '03 Bows', startMs: 40_000 }] }; const at = (positionMs: number, changes: Partial<ShowSessionState> = {}) => playing(0, { snapshot: { ...mockSnapshot, mixParts: parts }, progressCueId: 'song-1', progressPositionMs: positionMs, progressDurationMs: 60_000, ...changes })
    for (const [positionMs, line] of [[19_900, '1 of 3 · Walk-in'], [20_000, '2 of 3 · Reveal'], [59_000, '3 of 3 · Bows']] as const) for (const simple of [true, false]) { at(positionMs); const screen = await mount(simple); expect(screen.getByTestId('run-inside').props.children).toBe(line); screen.unmount() }
    // A song that is one song says nothing about it, and neither does a place that is not known.
    playing(0, { progressCueId: 'song-1', progressPositionMs: 30_000, progressDurationMs: 60_000 }); const plain = await mount(); expect(plain.queryByTestId('run-inside')).toBeNull(); plain.unmount()
    at(30_000, { progressPositionMs: null }); expect((await mount()).queryByTestId('run-inside')).toBeNull()
  })
  it('draws the whole stage without the app around it, so nothing is hidden by accident', async () => {
    playing(0); const screen = render(<SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><Text>app</Text><RunScreen /></I18nProvider></SafeAreaInsetsContext.Provider>); await act(async () => undefined)
    expect(names(screen)).toContain(en['run.guard'])
  })
})
