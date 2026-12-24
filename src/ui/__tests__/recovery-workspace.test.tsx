import { act, cleanup, fireEvent, render } from '@testing-library/react-native'
import { Keyboard, KeyboardAvoidingView, SectionList } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { compileRunSnapshot, sampleControllerProfiles, sampleShow, type AudioCue, type RunSnapshot } from '../../domain'
import { I18nProvider, messages, useI18n, type Locale } from '../../i18n'
import { setCriticalSessionActive } from '../../runtime/critical-session-gate'
import type { ShowSessionState } from '../../runtime'
import { RecoveryScreen } from '../screens'
import { AppShell, Button } from '../primitives'
import { CollectionRow } from '../workflow-components'
import { CollectionSearch } from '../CollectionSearch'

const cueOrder = Array.from({ length: 1200 }, (_, index) => `recovery-${index}`)
const original = sampleShow.cues.opening as AudioCue
const cues = Object.fromEntries(cueOrder.map((id, index) => [id, { ...original, id, name: `Recovery cue ${String(index + 1).padStart(4, '0')}` }]))
const compiled = compileRunSnapshot({ ...sampleShow, cues: { ...sampleShow.cues, ...cues }, sets: [{ ...sampleShow.sets[0]!, cueOrder }] }, sampleShow.sets[0]!.id, sampleControllerProfiles)
if (!compiled.ok) throw new Error('The large Recovery fixture must compile')
const snapshot = compiled.snapshot
const mockRouter = { push: jest.fn(), replace: jest.fn(), dismissAll: jest.fn() }
const mockApp = {
  session: { snapshot: snapshot as RunSnapshot | null, selectedCueId: cueOrder[0]!, currentCueId: '', backTarget: null as ShowSessionState['backTarget'], replayCueId: '', pendingCommandIds: [] as number[], phase: 'ready' as ShowSessionState['phase'], detail: '', sessionPurpose: 'performance', nativeGeneration: 1, activeVoiceCount: 0 },
  liveSession: true, busy: false, error: null as string | null, clearError: jest.fn(), retryLastTask: jest.fn(),
  libraryState: { status: 'ready', error: null, saving: false },
  replay: jest.fn(), previous: jest.fn(), skip: jest.fn(), selectCue: jest.fn(), startCue: jest.fn(),
  panic: jest.fn(), stopAll: jest.fn(), exitShow: jest.fn(), voiceStatus: null, disarmVoice: jest.fn(), runTask: jest.fn(), recoverShow: jest.fn(),
}
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }))
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
function view() { return <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><RecoveryScreen /></I18nProvider></SafeAreaInsetsContext.Provider> }
function mount() { return render(view()) }
function action(screen: ReturnType<typeof mount>, label: string) { return screen.UNSAFE_getAllByType(Button).find((button) => button.props.label === label)!.props.onPress as () => void }
/** The one key that acts on a marked song. */
const readyKey = (number: string, name = `Recovery cue ${number.padStart(4, '0')}`) => `${messages.en['stage.getReady'].replace('{number}', number)} · ${name}`
const mark = (screen: ReturnType<typeof mount>, label: string) => fireEvent.press(screen.getByLabelText(new RegExp(`^${label.replace(/[()[\]{}.*+?^$|\\]/g, '\\$&')}`)))
const readyAction = (screen: ReturnType<typeof mount>, number: string) => action(screen, messages.en['stage.getReady'].replace('{number}', number))
beforeEach(() => {
  jest.clearAllMocks(); setCriticalSessionActive(true)
  mockApp.session = { ...mockApp.session, snapshot, selectedCueId: cueOrder[0]!, currentCueId: '', activeVoiceCount: 0, backTarget: null, pendingCommandIds: [], phase: 'ready', nativeGeneration: 1, detail: '' }
  mockApp.error = null
  mockApp.exitShow.mockResolvedValue(true)
  mockApp.runTask.mockImplementation(async (work: () => Promise<unknown>) => { try { await work(); return true } catch { return false } })
})
afterEach(() => { cleanup(); setCriticalSessionActive(false); jest.restoreAllMocks() })

const safetyKeys: string[] = [messages.en['recovery.stop'], messages.en['run.fade'].replace('{seconds}', '2')]
it('offers one deliberate native recovery path without telling the operator to open the current page', () => {
  mockApp.session.phase = 'interrupted'; mockApp.session.detail = 'TEST_INTERRUPT'; mockApp.error = 'PLAYBACK_FAULT: TEST_INTERRUPT'
  const screen = mount()
  expect(screen.queryByText(messages.en['run.playbackWarning'])).toBeNull()
  expect(screen.getByText(messages.en['interrupt.body'])).toBeTruthy()
  expect(screen.getByRole('button', { name: messages.en['interrupt.getReady'] })).toBeEnabled()
  expect(screen.getByRole('button', { name: messages.en['use.audio.recheck'] })).toBeEnabled()
  expect(screen.queryByRole('button', { name: messages.en['common.retry'] })).toBeNull()
  fireEvent.press(screen.getByRole('button', { name: messages.en['stage.moreTools'] }))
  expect(screen.getByText('TEST_INTERRUPT')).toBeTruthy()
  expect(mockApp.retryLastTask).not.toHaveBeenCalled(); expect(mockApp.startCue).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: messages.en['recovery.stop'] })).toBeEnabled()
  expect(screen.getByRole('button', { name: messages.en['run.fade'].replace('{seconds}', '2') })).toBeEnabled()
})

it('windows the actual 1,200-cue Recovery chooser without shrinking its source order', () => {
  const screen = mount()
  expect(screen.getAllByRole('button', { name: /Recovery cue \d+/ }).length).toBeLessThan(50)
  const list = screen.UNSAFE_getByType(SectionList)
  expect(list.props.sections[0].data).toHaveLength(1200)
  expect(list.props.sections[0].data.at(-1).id).toBe(cueOrder.at(-1))
  expect(snapshot.cueOrder).toEqual(cueOrder)
  expect(mockApp.selectCue).not.toHaveBeenCalled()
  expect(mockApp.startCue).not.toHaveBeenCalled()
})

it('keeps the recovery footer within the keyboard-avoiding surface during a critical session', () => {
  const screen = mount()
  const surfaces = screen.UNSAFE_getAllByType(KeyboardAvoidingView)
  const shell = surfaces.find((surface) => surface.props.testID === 'app-keyboard-surface')!
  expect(shell.props.enabled).toBe(true)
  expect(shell.props.keyboardVerticalOffset).toBe(0)
  expect(shell.findAllByType(Button).filter((button) => safetyKeys.includes(button.props.label))).toHaveLength(2)
  expect(surfaces.filter((surface) => surface !== shell).every((surface) => surface.props.enabled === false)).toBe(true)
})

it('keeps the editable search outside the windowed cue region so resizing cannot recycle its focused input', () => {
  const screen = mount(), list = screen.UNSAFE_getByType(SectionList)
  expect(list.findAllByProps({ accessibilityLabel: messages.en['finder.search'] })).toHaveLength(0)
  expect(screen.getByLabelText(messages.en['finder.search'])).toBeTruthy()
})

it('retains the same native text input and its assistive name when search becomes compact', () => {
  const search = (compact: boolean) => <I18nProvider><CollectionSearch compact={compact} value="1199" onChange={jest.fn()} label="Recovery search" resultCount={1} totalCount={1200} /></I18nProvider>
  const screen = render(search(false)), input = screen.getByLabelText('Recovery search')
  screen.rerender(search(true))
  expect(screen.getByLabelText('Recovery search')).toBe(input)
  expect(input.props.value).toBe('1199')
  expect(input.props.placeholder).toBe('Recovery search')
  expect(input.props.disableFullscreenUI).toBe(true)
})

it('retains the fixed keyboard policy for other critical shells', () => {
  const screen = render(<I18nProvider><AppShell current="/more"><Button label="Fixed safety" onPress={() => undefined} /></AppShell></I18nProvider>)
  expect(screen.UNSAFE_getByType(KeyboardAvoidingView).props.enabled).toBe(false)
})

it('prevents the Android landscape keyboard from extracting recovery search over the safety controls', () => {
  const screen = mount()
  expect(screen.getByLabelText(messages.en['finder.search']).props.disableFullscreenUI).toBe(true)
})

it('submits a search by dismissing the keyboard while preserving its results without transport', () => {
  const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined)
  const screen = mount()
  fireEvent.changeText(screen.getByLabelText(messages.en['finder.search']), '1200')
  dismiss.mockClear()
  fireEvent(screen.getByLabelText(messages.en['finder.search']), 'submitEditing')
  expect(dismiss).toHaveBeenCalledTimes(1)
  expect(screen.getByLabelText(messages.en['finder.search']).props.value).toBe('1200')
  expect(screen.getByLabelText(/^1200 · Recovery cue 1200/)).toBeTruthy()
  expect(mockApp.selectCue).not.toHaveBeenCalled()
  expect(mockApp.startCue).not.toHaveBeenCalled()
})

it('finds the last cue with normalized search while keeping selection and transport silent', async () => {
  const screen = mount()
  fireEvent.changeText(screen.getByLabelText(messages.en['finder.search']), 'Ｒｅｃｏｖｅｒｙ １２００')
  await act(async () => { await Promise.resolve() })
  expect(screen.getByRole('button', { name: /Recovery cue 1200/ })).toBeTruthy()
  expect(mockApp.selectCue).not.toHaveBeenCalled()
  expect(mockApp.startCue).not.toHaveBeenCalled()
  expect(snapshot.cueOrder).toHaveLength(1200)
})

it('marks the last result without a sound, and one key gets it ready and returns to the stage', () => {
  const screen = mount()
  fireEvent.changeText(screen.getByLabelText(messages.en['finder.search']), '1200 Recovery')
  mark(screen, '1200 · Recovery cue 1200')
  expect(mockApp.selectCue).not.toHaveBeenCalled(); expect(mockRouter.replace).not.toHaveBeenCalled()
  expect(screen.getByLabelText('1200 · Recovery cue 1200').props.accessibilityState.selected).toBe(true)
  fireEvent.press(screen.getByRole('button', { name: readyKey('1200') }))
  expect(mockApp.selectCue).toHaveBeenCalledTimes(1); expect(mockApp.selectCue).toHaveBeenCalledWith(cueOrder.at(-1))
  // Nothing starts here: the song waits on the stage for GO.
  expect(mockApp.startCue).not.toHaveBeenCalled(); expect(mockRouter.replace).toHaveBeenCalledWith('/run')
})

it('says what getting a song ready does to the one that is playing', () => {
  mockApp.session = { ...mockApp.session, phase: 'running', currentCueId: cueOrder[4]!, selectedCueId: cueOrder[4]!, activeVoiceCount: 1 }
  const screen = mount()
  expect(screen.getByLabelText(`05 · Recovery cue 0005 · ${messages.en['stage.playing']}`)).toBeTruthy()
  mark(screen, '02 · Recovery cue 0002')
  expect(screen.getByText(messages.en['stage.fadesFirst'].replace('{number}', '05'))).toBeTruthy()
  expect(mockApp.selectCue).not.toHaveBeenCalled()
})

it('stays when the engine does not take the song, and lets a second tap take the mark away', () => {
  mockApp.selectCue.mockReturnValueOnce(null as never)
  const screen = mount(); mark(screen, '02 · Recovery cue 0002')
  fireEvent.press(screen.getByRole('button', { name: readyKey('02') })); expect(mockRouter.replace).not.toHaveBeenCalled()
  mark(screen, '02 · Recovery cue 0002')
  expect(screen.queryByRole('button', { name: readyKey('02') })).toBeNull(); expect(screen.getByText(messages.en['stage.songsHelp'])).toBeTruthy()
})

it('asks twice before it ends a show that is still running, and forgets the question after a while', async () => {
  jest.useFakeTimers()
  try {
    mockApp.session = { ...mockApp.session, phase: 'running', currentCueId: cueOrder[0]!, activeVoiceCount: 1 }
    const screen = mount(); fireEvent.press(screen.getByRole('button', { name: messages.en['stage.moreTools'] }))
    fireEvent.press(screen.getByRole('button', { name: messages.en['recovery.exit'] })); expect(mockApp.exitShow).not.toHaveBeenCalled()
    act(() => { jest.advanceTimersByTime(4100) })
    fireEvent.press(screen.getByRole('button', { name: messages.en['recovery.silent'] })); expect(mockApp.stopAll).not.toHaveBeenCalled()
    fireEvent.press(screen.getByRole('button', { name: messages.en['recovery.exit'] })); expect(mockApp.exitShow).not.toHaveBeenCalled()
    await act(async () => { fireEvent.press(screen.getByRole('button', { name: messages.en['stage.confirmExit'] })) })
    expect(mockApp.exitShow).toHaveBeenCalledTimes(1); expect(mockRouter.replace).toHaveBeenCalledWith('/')
  } finally { jest.useRealTimers() }
})

it('distinguishes duplicate names by original ordinal while retaining exact cue IDs', () => {
  const first = cueOrder[0]!, last = cueOrder.at(-1)!
  mockApp.session.snapshot = { ...snapshot, cues: { ...snapshot.cues, [first]: { ...snapshot.cues[first]!, name: 'Duplicate reveal' }, [last]: { ...snapshot.cues[last]!, name: 'Duplicate reveal' } } }
  const screen = mount()
  fireEvent.changeText(screen.getByLabelText(messages.en['finder.search']), 'reveal duplicate')
  expect(screen.getByLabelText(/^01 · Duplicate reveal/)).toBeTruthy()
  mark(screen, '1200 · Duplicate reveal'); fireEvent.press(screen.getByRole('button', { name: readyKey('1200', 'Duplicate reveal') }))
  expect(mockApp.selectCue).toHaveBeenCalledWith(last)
  expect(mockApp.startCue).not.toHaveBeenCalled()
})

it('normalizes composed accents without changing cue identity or saved names', () => {
  const last = cueOrder.at(-1)!, name = 'Révélation finale — 世界'
  mockApp.session.snapshot = { ...snapshot, cues: { ...snapshot.cues, [last]: { ...snapshot.cues[last]!, name } } }
  const screen = mount()
  fireEvent.changeText(screen.getByLabelText(messages.en['finder.search']), 'Re\u0301ve\u0301lation 世界')
  mark(screen, `1200 · ${name}`); fireEvent.press(screen.getByRole('button', { name: readyKey('1200', name) }))
  expect(mockApp.selectCue).toHaveBeenCalledWith(last)
  expect(mockApp.session.snapshot.cues[last]!.name).toBe(name)
  expect(mockApp.startCue).not.toHaveBeenCalled()
})

it('keeps a long mixed-script song name complete for people who listen to the screen', () => {
  const id = cueOrder[0]!, name = '🎭 Révélation — מוזיקת סיום — موسيقى العرض — showcontrol-smoke-tone-with-a-long-original-filename.mp3'
  mockApp.session.snapshot = { ...snapshot, cues: { ...snapshot.cues, [id]: { ...snapshot.cues[id]!, name } } }
  const screen = mount()
  fireEvent.changeText(screen.getByLabelText(messages.en['finder.search']), 'מוזיקת mp3')
  mark(screen, `01 · ${name}`)
  fireEvent.press(screen.getByRole('button', { name: readyKey('01', name) }))
  expect(mockApp.selectCue).toHaveBeenCalledWith(id)
  expect(mockApp.startCue).not.toHaveBeenCalled()
  expect(mockApp.session.snapshot.cues[id]!.name).toBe(name)
})

it('keeps Stop and Fade outside the virtualized reading region and active during pending work', () => {
  mockApp.session.pendingCommandIds = [42]
  const screen = mount(); mark(screen, '02 · Recovery cue 0002'); const list = screen.UNSAFE_getByType(SectionList)
  for (const name of safetyKeys) {
    expect(list.findAllByProps({ accessibilityLabel: name })).toHaveLength(0)
    expect(screen.getByRole('button', { name })).toBeEnabled()
    fireEvent.press(screen.getByRole('button', { name }))
  }
  expect(mockApp.stopAll).toHaveBeenCalledTimes(1)
  expect(mockApp.panic).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button', { name: readyKey('02') })).toBeDisabled()
  expect(mockApp.selectCue).not.toHaveBeenCalled()
})

it.each(['interrupted', 'fault', 'preparing', 'unavailable'] as const)('withholds ordinary actions in %s without disabling safety', (phase) => {
  mockApp.session.phase = phase
  const screen = mount()
  const row = screen.getByLabelText(/^01 · Recovery cue 0001/)
  expect(row).toBeDisabled(); fireEvent.press(row)
  expect(screen.queryByRole('button', { name: /^Get 01 ready/ })).toBeNull()
  expect(screen.getByRole('button', { name: messages.en['run.fade'].replace('{seconds}', '2') })).toBeEnabled()
  expect(mockApp.startCue).not.toHaveBeenCalled()
})

it('offers nothing to start without a prepared show, and keeps the stop keys', () => {
  mockApp.session.selectedCueId = 'missing-cue'
  const screen = mount()
  mockApp.session.snapshot = null; screen.rerender(view())
  expect(screen.UNSAFE_getByType(SectionList).props.sections[0].data).toHaveLength(0)
  expect(screen.queryByRole('button', { name: /^Get / })).toBeNull()
  expect(screen.getByRole('button', { name: messages.en['recovery.stop'] })).toBeEnabled()
})

it('rejects old Get ready, replay and exit callbacks after native generation changes while retaining the show search', async () => {
  const screen = mount(); mark(screen, '02 · Recovery cue 0002')
  fireEvent.press(screen.getByRole('button', { name: messages.en['stage.moreTools'] }))
  const oldReady = readyAction(screen, '02')
  const oldReplay = action(screen, messages.en['stage.playAgain'].replace('{number}', '01'))
  fireEvent.press(screen.getByRole('button', { name: messages.en['recovery.exit'] })); const oldExit = action(screen, messages.en['stage.confirmExit'])
  fireEvent.changeText(screen.getByLabelText(messages.en['finder.search']), '1200')
  mockApp.session.nativeGeneration = 2; screen.rerender(view())
  expect(screen.getByLabelText(messages.en['finder.search']).props.value).toBe('1200')
  await act(async () => { oldReady(); oldReplay(); oldExit() })
  expect(mockApp.selectCue).not.toHaveBeenCalled()
  expect(mockApp.replay).not.toHaveBeenCalled()
  expect(mockApp.exitShow).not.toHaveBeenCalled()
})

it('clears the search when the prepared revision changes without issuing transport', () => {
  const screen = mount()
  fireEvent.changeText(screen.getByLabelText(messages.en['finder.search']), '1200')
  mockApp.session.snapshot = { ...snapshot, revisionId: 'other-revision' }; screen.rerender(view())
  expect(screen.getByLabelText(messages.en['finder.search']).props.value).toBe('')
  expect(mockApp.selectCue).not.toHaveBeenCalled()
  expect(mockApp.startCue).not.toHaveBeenCalled()
})

it('names the song that Play again really starts, in the engine’s own words', () => {
  const screen = mount(); fireEvent.press(screen.getByRole('button', { name: messages.en['stage.moreTools'] }))
  const again = (number: string) => screen.getByRole('button', { name: messages.en['stage.playAgain'].replace('{number}', number) })
  expect(again('01')).toBeEnabled()
  // 02 was started by mistake and stopped at once: it waits, Back leads to 01, and Play again starts 02.
  const ready = { selectedCueId: cueOrder[1]!, backTarget: { cueId: cueOrder[0]!, positionMs: 30_000, durationMs: 60_000 } }
  mockApp.session = { ...mockApp.session, ...ready, replayCueId: cueOrder[1]! }; screen.rerender(view()); expect(again('02')).toBeEnabled()
  // 01 was really heard and faded: 02 waits, and Play again starts 01.
  mockApp.session = { ...mockApp.session, ...ready, replayCueId: cueOrder[0]! }; screen.rerender(view()); expect(again('01')).toBeEnabled()
  fireEvent.press(again('01')); expect(mockApp.replay).toHaveBeenCalledTimes(1)
  // An engine that does not say: no name, rather than a wrong one.
  mockApp.session = { ...mockApp.session, ...ready, replayCueId: '' }; screen.rerender(view())
  expect(screen.queryByRole('button', { name: /^Play 0/ })).toBeNull(); expect(screen.getByRole('button', { name: messages.en['recovery.replay'] })).toBeEnabled()
})

it('rejects callbacks after leaving and dismisses the keyboard only on a deliberate choice', () => {
  const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined)
  const screen = mount()
  dismiss.mockClear()
  fireEvent.changeText(screen.getByLabelText(messages.en['finder.search']), '1200')
  expect(dismiss).not.toHaveBeenCalled()
  mark(screen, '1200 · Recovery cue 1200'); const ready = readyAction(screen, '1200')
  expect(dismiss).toHaveBeenCalledTimes(1)
  screen.unmount(); ready()
  expect(mockApp.selectCue).not.toHaveBeenCalled()
})

it('does not let a late old Exit completion replace a newly observed native owner', async () => {
  let finish!: (exited: boolean) => void
  mockApp.exitShow.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
  const screen = mount(); fireEvent.press(screen.getByRole('button', { name: messages.en['stage.moreTools'] }))
  fireEvent.press(screen.getByRole('button', { name: messages.en['recovery.exit'] })); fireEvent.press(screen.getByRole('button', { name: messages.en['stage.confirmExit'] }))
  mockApp.session = { ...mockApp.session, snapshot: { ...snapshot, revisionId: 'other-revision' }, nativeGeneration: 2 }
  screen.rerender(view())
  await act(async () => finish(true))
  expect(mockRouter.replace).not.toHaveBeenCalled()
  expect(mockApp.startCue).not.toHaveBeenCalled()
})

it('reserves one exit and withholds stale playback while shutdown is pending', async () => {
  let finish!: (exited: boolean) => void
  mockApp.exitShow.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
  const screen = mount(); mark(screen, '02 · Recovery cue 0002'); fireEvent.press(screen.getByRole('button', { name: messages.en['stage.moreTools'] }))
  fireEvent.press(screen.getByRole('button', { name: messages.en['recovery.exit'] }))
  const ready = readyAction(screen, '02'), exit = action(screen, messages.en['stage.confirmExit'])
  act(() => { exit(); exit(); ready() })
  expect(mockApp.exitShow).toHaveBeenCalledTimes(1)
  expect(mockApp.selectCue).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: messages.en['recovery.stop'] })).toBeEnabled()
  await act(async () => finish(false))
  expect(mockRouter.replace).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: messages.en['recovery.exit'] })).toBeEnabled()
})

it('rejects an old row selection after the native owner changes', () => {
  const screen = mount()
  const oldRow = screen.UNSAFE_getAllByType(CollectionRow).find((row) => (row.props.label as string).startsWith('01 · Recovery cue 0001'))!.props.onPress as () => void
  mockApp.session.nativeGeneration = 2; screen.rerender(view())
  act(() => { oldRow() })
  expect(screen.queryByRole('button', { name: /^Get / })).toBeNull()
  expect(mockApp.selectCue).not.toHaveBeenCalled()
  expect(mockApp.startCue).not.toHaveBeenCalled()
})

function LocalizedRecovery({ locale }: { locale: Locale }) {
  const { setLocale } = useI18n()
  return <><Button label="Test locale" onPress={() => setLocale(locale)} /><RecoveryScreen /></>
}
it.each(Object.keys(messages) as Locale[])('retains full cue identity, search and safety labels in %s', (locale) => {
  const screen = render(<I18nProvider><LocalizedRecovery locale={locale} /></I18nProvider>)
  fireEvent.press(screen.getByRole('button', { name: 'Test locale' }))
  fireEvent.changeText(screen.getByLabelText(messages[locale]['finder.search']), '１２００')
  expect(screen.getByLabelText(/^1200 · Recovery cue 1200/)).toBeTruthy()
  expect(screen.getByRole('button', { name: messages[locale]['recovery.stop'] })).toBeEnabled()
  expect(screen.getByRole('button', { name: messages[locale]['run.fade'].replace('{seconds}', '2') })).toBeEnabled()
  expect(mockApp.startCue).not.toHaveBeenCalled()
})
