import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { useEffect } from 'react'
import { Switch } from 'react-native'
import { size } from '../../design'
import { sampleShow } from '../../domain'
import { I18nProvider, messages, useI18n, type Locale } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS } from '../../library/types'
import { Disclosure, NavBar, SwitchRow, WorkflowStep } from '../primitives'
import { localDateTime, VoiceScreen } from '../service-screens'

const mockDirector = { getStatus: jest.fn(), subscribe: jest.fn() }
const rule = { id: 'rule-1', phrases: ['abracadabra', 'now'], locale: 'en' as const, enabled: true, action: { type: 'GO' as const }, delayMs: 1500 }
const ruledShow = { ...sampleShow, voiceRules: [rule] }
const runTask = async (work: () => Promise<unknown>) => { try { await work(); return true } catch { return false } }
const mockApp = {
  show: ruledShow, set: ruledShow.sets[0], busy: false, liveSession: false, session: { snapshot: null }, error: null, clearError: jest.fn(), retryLastTask: jest.fn(), runTask,
  library: { getSnapshot: () => ({ shows: [ruledShow] }), saveShow: jest.fn(), restoreRevision: jest.fn() },
  libraryState: { status: 'ready', saving: false, settings: DEFAULT_LIBRARY_SETTINGS, controllerProfiles: [] },
}
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), dismissTo: jest.fn(), back: jest.fn(), canGoBack: () => false, replace: jest.fn() }), useLocalSearchParams: () => ({}) }))
jest.mock('../../voice', () => ({ resolveVoiceDirector: () => mockDirector }))

const en = messages.en
function Localized({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const { setLocale } = useI18n(); useEffect(() => { setLocale(locale) }, [locale, setLocale]); return <>{children}</>
}
const wrap = (node: React.ReactNode, locale: Locale = 'en') => <I18nProvider><Localized locale={locale}>{node}</Localized></I18nProvider>
const idleStatus = { available: true, armed: false, modelReady: true, calibrated: true, detail: '', transcript: '' }

afterEach(() => jest.restoreAllMocks())
beforeEach(() => {
  jest.clearAllMocks()
  mockDirector.getStatus.mockResolvedValue(idleStatus)
  mockDirector.subscribe.mockReturnValue({ remove: jest.fn() })
})

describe('switch explanation', () => {
  it('reads the row explanation to screen readers, not only the title', () => {
    const screen = render(wrap(<SwitchRow title="Loop" body="Repeats until stopped" value={false} onValueChange={jest.fn()} />))
    const toggle = screen.UNSAFE_getByType(Switch)
    expect(toggle.props.accessibilityLabel).toBe('Loop')
    expect(toggle.props.accessibilityHint).toBe('Repeats until stopped')
  })
})

describe('collapsed disclosure summary', () => {
  it('announces the summary while closed and drops it once the content is shown', () => {
    const screen = render(wrap(<Disclosure title="Advanced" summary="Fade, loop and delay">{null}</Disclosure>))
    const header = screen.getByRole('button', { name: 'Advanced' })
    expect(header.props.accessibilityHint).toBe('Fade, loop and delay')
    fireEvent.press(header)
    expect(screen.getByRole('button', { name: 'Advanced' }).props.accessibilityHint).toBeUndefined()
  })
})

describe('bottom navigation focus', () => {
  it('shows a layout-neutral outline when a tab receives keyboard or switch focus', () => {
    const screen = render(wrap(<NavBar current="/" />))
    const style = () => { const target = screen.getByRole('button', { name: en['nav.builder'] }); const value = target.props.style; return Object.assign({}, ...[typeof value === 'function' ? value({ pressed: false }) : value].flat(3).filter(Boolean)) as Record<string, unknown> }
    expect(style().outlineWidth).toBeUndefined()
    fireEvent(screen.getByRole('button', { name: en['nav.builder'] }), 'focus')
    expect(style().outlineWidth).toBe(size.iconStroke)
    fireEvent(screen.getByRole('button', { name: en['nav.builder'] }), 'blur')
    expect(style().outlineWidth).toBeUndefined()
  })
})

describe('workflow step state', () => {
  it('names the step and whether it is done instead of a bare digit or check mark', () => {
    const screen = render(wrap(<><WorkflowStep number={1} title="Download" complete /><WorkflowStep number={2} title="Calibrate" /></>))
    expect(screen.getByLabelText(en['polish.stepDone'].replace('{number}', '1'))).toBeTruthy()
    expect(screen.getByLabelText(en['polish.step'].replace('{number}', '2'))).toBeTruthy()
  })
  it('speaks the step number in the app language', async () => {
    const screen = render(wrap(<WorkflowStep number={3} title="Arm" />, 'ar'))
    const number = (3).toLocaleString('ar')
    await waitFor(() => expect(screen.getByLabelText(messages.ar['polish.step'].replace('{number}', number))).toBeTruthy())
  })
})

describe('saved voice rules', () => {
  it('shows the delay with a translated unit and locale digits', async () => {
    const screen = render(wrap(<VoiceScreen />, 'he'))
    const expected = messages.he['polish.voiceRuleTiming'].replace('{action}', messages.he['command.GO']).replace('{seconds}', (1.5).toLocaleString('he'))
    await waitFor(() => expect(screen.getByText(expected)).toBeTruthy())
    expect(screen.queryByText(/1\.5s$/)).toBeNull()
  })
  it('names the rule on its Edit and Delete actions, and marks Delete as destructive', async () => {
    const screen = render(wrap(<VoiceScreen />))
    await waitFor(() => expect(mockDirector.getStatus).toHaveBeenCalled())
    const phrases = 'abracadabra / now'
    expect(screen.getByRole('button', { name: `${en['edge.editRule']} · ${phrases}` })).toBeTruthy()
    const remove = screen.getByRole('button', { name: `${en['common.delete']} · ${phrases}` })
    expect(screen.UNSAFE_getAllByProps({ accessibilityLabel: `${en['common.delete']} · ${phrases}`, variant: 'danger' }).length).toBe(1)
    expect(remove.props.accessibilityState.disabled).toBe(false)
  })
})

describe('dates follow the app language', () => {
  it('formats with the requested locale and reports an unreadable stamp as missing', () => {
    const stamp = '2026-12-15T18:30:00.000Z'
    expect(localDateTime(stamp, 'he')).toBe(new Date(stamp).toLocaleString('he'))
    expect(localDateTime(stamp, 'ar', true)).toBe(new Date(stamp).toLocaleTimeString('ar'))
    expect(localDateTime('not a date', 'en')).toBeNull()
  })
  it('stamps the voice log in the app language', async () => {
    let listener: ((value: typeof idleStatus & { lastAction?: string }) => void) | undefined
    mockDirector.subscribe.mockImplementation((next: typeof listener) => { listener = next; return { remove: jest.fn() } })
    const now = new Date('2026-12-15T18:30:00.000Z').getTime()
    jest.spyOn(Date, 'now').mockReturnValue(now)
    const screen = render(wrap(<VoiceScreen />, 'he'))
    await waitFor(() => expect(listener).toBeDefined())
    await act(async () => { listener!({ ...idleStatus, lastAction: 'GO' }) })
    fireEvent.press(screen.getByRole('button', { name: messages.he['voice.terminal'] }))
    await waitFor(() => expect(screen.getByText(`${new Date(now).toLocaleTimeString('he')} · GO`)).toBeTruthy())
  })
})
