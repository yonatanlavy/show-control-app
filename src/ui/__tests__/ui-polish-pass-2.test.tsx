import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native'
import { useEffect } from 'react'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import type { ControllerHealth, NativeControllerInput } from '../../../modules/show-controller'
import { size } from '../../design'
import { sampleShow, type Show } from '../../domain'
import { I18nProvider, messages, useI18n, type Locale } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS } from '../../library/types'
import { ControllersScreen } from '../controller-screen'
import { FeedbackContext } from '../feedback'
import { BuilderScreen } from '../library-screens'
import { AppShell, AppText } from '../primitives'
import { AssistantScreen, localDateTime, ProviderKeysScreen } from '../service-screens'
import { WorkflowDialog } from '../workflow-components'

const health: ControllerHealth = { sdkAvailable: true, configured: true, restored: true, bluetoothState: 'powered_on', pairedCount: 0, readyCount: 0, connectingCount: 0, staleEventsSuppressed: 0, backgroundRequested: false, initialPairingMayRequireInternet: true, detail: '', diagnosticMode: 'off', diagnosticSessionId: '', genericKeyboardConnected: true }
const mockGetKey = jest.fn<Promise<string | null>, [string]>()
const mockLibrary = {
  listPrompts: jest.fn(), restoreRevision: jest.fn(), history: jest.fn(), select: jest.fn(), trash: jest.fn(),
  renameSet: jest.fn(), duplicateSet: jest.fn(), reorderSets: jest.fn(), removeSet: jest.fn(), createSet: jest.fn(),
  getSnapshot: () => ({ shows: [mockApp.show] }),
}
const mockApp = {
  show: sampleShow as Show, set: sampleShow.sets[0]!, library: mockLibrary, busy: false, liveSession: false, error: null, clearError: jest.fn(), retryLastTask: jest.fn(),
  libraryState: { status: 'ready', saving: false, settings: DEFAULT_LIBRARY_SETTINGS, controllerProfiles: [], shows: [sampleShow] as readonly Show[], selectedShowId: sampleShow.id, selectedSetId: sampleShow.sets[0]!.id, error: null },
  controllerHealth: { ...health }, controllerInputs: [] as NativeControllerInput[], controllerScan: null,
  pairController: jest.fn(), cancelControllerPairing: jest.fn(), refreshControllers: jest.fn().mockResolvedValue(undefined),
  beginControllerDiagnostics: jest.fn(async (mode: 'learn' | 'test') => { const result: ControllerHealth = { ...health, diagnosticMode: mode, diagnosticSessionId: 'polish-session' }; mockApp.controllerHealth = result; return result }),
  endControllerDiagnostics: jest.fn().mockResolvedValue(undefined), assignControllerInput: jest.fn(), removeControllerBinding: jest.fn(),
  runTask: async (work: () => Promise<unknown>) => { try { await work(); return true } catch { return false } },
}
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), back: jest.fn(), canGoBack: () => false }), useLocalSearchParams: () => ({}) }))
jest.mock('../BackgroundReliabilityPanel', () => ({ BackgroundReliabilityPanel: () => null }))
jest.mock('../../../modules/show-controller', () => ({ __esModule: true, default: { isAvailable: () => true } }))
jest.mock('../../ai', () => ({ ...jest.requireActual('../../ai'), ProviderKeys: { get: (provider: string) => mockGetKey(provider), set: jest.fn().mockResolvedValue(undefined) } }))

const en = messages.en
function Localized({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const { setLocale } = useI18n(); useEffect(() => { setLocale(locale) }, [locale, setLocale]); return <>{children}</>
}
const wrap = (node: React.ReactNode, locale: Locale = 'en') => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><Localized locale={locale}>{node}</Localized></I18nProvider></SafeAreaInsetsContext.Provider>
const flatStyle = (value: unknown) => Object.assign({}, ...[typeof value === 'function' ? value({ pressed: false }) : value].flat(3).filter(Boolean)) as Record<string, unknown>

afterEach(() => jest.restoreAllMocks())
beforeEach(() => {
  jest.clearAllMocks()
  mockApp.show = structuredClone(sampleShow); mockApp.set = mockApp.show.sets[0]!; mockApp.busy = false
  mockApp.libraryState = { ...mockApp.libraryState, shows: [mockApp.show] }
  mockApp.controllerHealth = { ...health }; mockApp.controllerInputs = []
  mockGetKey.mockResolvedValue(null)
  mockLibrary.history.mockResolvedValue({ revisions: [] }); mockLibrary.restoreRevision.mockResolvedValue(undefined)
})

describe('assistant prompt history', () => {
  const createdAt = '2026-12-15T18:30:00.000Z'
  beforeEach(() => { mockLibrary.listPrompts.mockResolvedValue([{ id: 'prompt-1', prompt: 'Make the opening calmer', response: 'Lowered the opening', kind: 'edit', createdAt, beforeRevisionId: 'revision-before' }]) })
  const open = async () => {
    const screen = render(wrap(<AssistantScreen />))
    fireEvent.press(screen.getByRole('button', { name: en['ai.history'] }))
    await waitFor(() => expect(screen.getByText('Make the opening calmer')).toBeTruthy())
    return screen
  }
  const restoreName = () => en['history.restoreDated'].replace('{date}', localDateTime(createdAt, 'en')!)

  it('asks before restoring the version from before an AI change, like the main History panel', async () => {
    const screen = await open()
    fireEvent.press(screen.getByRole('button', { name: restoreName() }))
    expect(mockLibrary.restoreRevision).not.toHaveBeenCalled()
    const dialog = within(screen.UNSAFE_getByType(WorkflowDialog))
    expect(dialog.getByText(en['history.restoreHelp'])).toBeTruthy()
    await act(async () => { fireEvent.press(dialog.getByRole('button', { name: en['library.restoreRevision'] })) })
    expect(mockLibrary.restoreRevision).toHaveBeenCalledTimes(1)
    expect(mockLibrary.restoreRevision).toHaveBeenCalledWith(mockApp.show.id, 'revision-before')
    await waitFor(() => expect(screen.UNSAFE_queryByType(WorkflowDialog)).toBeNull())
  })
  it('leaves the show untouched when the confirmation is cancelled', async () => {
    const screen = await open()
    fireEvent.press(screen.getByRole('button', { name: restoreName() }))
    fireEvent.press(within(screen.UNSAFE_getByType(WorkflowDialog)).getByRole('button', { name: en['common.cancel'] }))
    expect(screen.UNSAFE_queryByType(WorkflowDialog)).toBeNull()
    expect(mockLibrary.restoreRevision).not.toHaveBeenCalled()
  })
})

describe('provider key actions', () => {
  it('names the provider on each card’s Save and Delete for screen readers', async () => {
    mockGetKey.mockImplementation(async (provider) => provider === 'anthropic' ? 'stored-key' : null)
    const screen = render(wrap(<ProviderKeysScreen />))
    await waitFor(() => expect(screen.getByLabelText('Claude').props.editable).toBe(true))
    for (const name of ['OpenAI', 'Claude', 'ElevenLabs']) {
      expect(screen.UNSAFE_getAllByProps({ accessibilityLabel: `${en['common.save']} · ${name}` }).length).toBeGreaterThan(0)
      expect(screen.UNSAFE_getAllByProps({ accessibilityLabel: `${en['common.delete']} · ${name}`, variant: 'danger' })).toHaveLength(1)
    }
    expect(screen.getByRole('button', { name: `${en['common.delete']} · Claude` })).toBeEnabled()
    expect(screen.getByRole('button', { name: `${en['common.delete']} · OpenAI` })).toBeDisabled()
  })
})

describe('playlist actions', () => {
  it('names the playlist on Rename, Duplicate, Move and Delete, including the delete confirmation', () => {
    const second = { ...mockApp.show.sets[0]!, id: 'second-set', name: 'Encore' }
    mockApp.show = { ...mockApp.show, sets: [mockApp.show.sets[0]!, second] }; mockApp.libraryState = { ...mockApp.libraryState, shows: [mockApp.show] }
    const screen = render(wrap(<BuilderScreen />))
    fireEvent.press(screen.getByRole('button', { name: en['library.playlists'] }))
    fireEvent.press(screen.getByRole('button', { name: en['common.manage'] + ' · Encore' }))
    for (const key of ['common.rename', 'common.duplicate', 'common.moveUp', 'common.moveDown', 'common.delete'] as const) expect(screen.UNSAFE_getAllByProps({ accessibilityLabel: `${en[key]} · Encore` }).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: `${en['common.moveDown']} · Encore` })).toBeDisabled()
    fireEvent.press(screen.getByRole('button', { name: `${en['common.delete']} · Encore` }))
    expect(screen.getByText(en['common.confirmDelete'])).toBeTruthy()
    expect(screen.UNSAFE_getAllByProps({ accessibilityLabel: `${en['common.delete']} · Encore`, variant: 'danger' })).toHaveLength(1)
    expect(mockLibrary.removeSet).not.toHaveBeenCalled()
  })
})

describe('remote test counts', () => {
  it('shows and speaks press counts in the app language’s digits', async () => {
    // Node's ICU writes Arabic with Latin digits; some device runtimes use Arabic-Indic digits.
    // Simulate that runtime so the test proves the counts go through the app locale.
    const original = Number.prototype.toLocaleString
    jest.spyOn(Number.prototype, 'toLocaleString').mockImplementation(function (this: number, locale?: Intl.LocalesArgument, options?: Intl.NumberFormatOptions) {
      const text = original.call(this, locale, options); return locale === 'ar' ? text.replace(/[0-9]/g, (digit) => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]!) : text
    })
    const ar = messages.ar
    const screen = render(wrap(<ControllersScreen />, 'ar'))
    fireEvent.press(await screen.findByRole('button', { name: ar['remote.test'] }))
    await waitFor(() => expect(mockApp.beginControllerDiagnostics).toHaveBeenCalledWith('test'))
    const press = (sequence: number, inputKey: string): NativeControllerInput => ({ eventId: `media:${sequence}`, sourceSessionId: 'media', sequence, adapterId: 'system-media', deviceId: 'system-media', inputKey, phase: 'down', monotonicMs: sequence, isRepeat: false, wasQueued: false, ageMs: 0, deliveryEvidence: 'app_received_only', diagnosticMode: 'test', diagnosticSessionId: 'polish-session', handledNatively: true })
    mockApp.controllerInputs = [press(1, 'MEDIA_PLAY'), press(2, 'MEDIA_PAUSE'), press(3, 'MEDIA_PLAY')]
    screen.rerender(wrap(<ControllersScreen />, 'ar'))
    expect(screen.getByText(ar['remote.testCount'].replace('{count}', '٣').replace('{total}', '١٠'))).toBeTruthy()
    const row = screen.getByLabelText(ar['command.PAUSE_RESUME'])
    expect(row.props.accessibilityValue.text).toBe('٣')
    expect(within(row).getByText('٣')).toBeTruthy()
    expect(screen.queryByText('3')).toBeNull()
  })
})

describe('notice close button focus', () => {
  it('shows the layout-neutral focus ring on the notice’s close button', () => {
    const screen = render(wrap(<FeedbackContext.Provider value={{ feedback: { id: 1, message: 'common.saved' }, dismiss: jest.fn(), undo: jest.fn(), failure: null }}><AppShell current="/preflight"><AppText>Page</AppText></AppShell></FeedbackContext.Provider>))
    fireEvent(screen.getByTestId('app-bottom-section'), 'layout', { nativeEvent: { layout: { height: 200 } } })
    const close = () => within(screen.getByTestId('app-feedback-notice')).getByRole('button', { name: en['common.dismiss'] })
    expect(flatStyle(close().props.style).outlineWidth).toBeUndefined()
    fireEvent(close(), 'focus')
    expect(flatStyle(close().props.style).outlineWidth).toBe(size.iconStroke)
    expect(flatStyle(close().props.style).width).toBe(size.control)
    fireEvent(close(), 'blur')
    expect(flatStyle(close().props.style).outlineWidth).toBeUndefined()
  })
})
