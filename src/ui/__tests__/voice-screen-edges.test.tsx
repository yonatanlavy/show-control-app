import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import type { VoiceStatus } from '../../../modules/show-voice'
import { sampleShow, type Show, type ShowSet, type VoiceRule } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS } from '../../library/types'
import { VoiceScreen } from '../service-screens'

const en = messages.en
const ready: VoiceStatus = { available: true, armed: false, modelReady: true, calibrated: true, detail: '' }
let mockHeard: (status: VoiceStatus) => void = () => undefined
const mockDirector = {
  getStatus: jest.fn<Promise<VoiceStatus>, []>(), arm: jest.fn<Promise<VoiceStatus>, unknown[]>(), disarm: jest.fn<Promise<VoiceStatus>, []>(),
  calibrate: jest.fn<Promise<VoiceStatus>, []>(), suggestVariants: jest.fn<readonly string[], [string]>(), downloadModel: jest.fn<Promise<void>, [AbortSignal, (percent: number) => void]>(),
  subscribe: (listener: (status: VoiceStatus) => void) => { mockHeard = listener; return { remove: jest.fn() } },
}
const mockSaveShow = jest.fn<Promise<void>, [Show]>()
const mockApp = {
  show: sampleShow as Show, set: sampleShow.sets[0] as ShowSet, busy: false, liveSession: false,
  library: { getSnapshot: () => ({ shows: [mockApp.show] }), saveShow: (show: Show) => mockSaveShow(show), restoreRevision: jest.fn() },
  libraryState: { settings: DEFAULT_LIBRARY_SETTINGS, controllerProfiles: [] },
  runTask: async (work: () => Promise<unknown>) => { try { await work(); return true } catch { return false } },
}
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('../../voice', () => ({ resolveVoiceDirector: () => mockDirector }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }), useLocalSearchParams: () => ({}) }))

const rule = (changes: Partial<VoiceRule> = {}): VoiceRule => ({ id: 'rule-one', phrases: ['lights out'], locale: 'en', enabled: true, action: { type: 'GO' }, delayMs: 0, ...changes })
const { controllerProfileId: _remote, ...touchShow } = sampleShow
const open = async (rules: readonly VoiceRule[] = [], status: VoiceStatus = ready) => {
  mockApp.show = { ...touchShow, voiceRules: rules }
  mockDirector.getStatus.mockResolvedValue(status)
  const screen = render(<SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><VoiceScreen /></I18nProvider></SafeAreaInsetsContext.Provider>)
  await waitFor(() => expect(screen.queryByText(en['common.loading'])).toBeNull(), { timeout: 10_000 })
  return screen
}
type Screen = Awaited<ReturnType<typeof open>>
const button = (screen: Screen, name: string) => screen.getByRole('button', { name })
const press = async (screen: Screen, name: string) => { await act(async () => { fireEvent.press(button(screen, name)) }) }
const type = (screen: Screen, text: string) => fireEvent.changeText(screen.getByLabelText(en['voice.phrases']), text)

beforeEach(() => {
  jest.clearAllMocks(); mockApp.set = sampleShow.sets[0]!
  mockSaveShow.mockResolvedValue(undefined); mockDirector.suggestVariants.mockReturnValue([])
  mockDirector.downloadModel.mockResolvedValue(undefined); mockDirector.arm.mockResolvedValue({ ...ready, armed: true })
})

describe('words that were heard', () => {
  it('stay readable after the command they started is reported', async () => {
    const screen = await open([rule()])
    await press(screen, en['voice.transcript'])
    act(() => mockHeard({ ...ready, armed: true, transcript: 'lights out please' }))
    expect(screen.getByText('lights out please')).toBeTruthy()
    act(() => mockHeard({ ...ready, armed: true, lastAction: 'GO', actionReceipt: 'dispatched' }))
    act(() => mockHeard({ ...ready, armed: true, lastAction: 'GO', actionReceipt: 'accepted' }))
    expect(screen.getByText('lights out please')).toBeTruthy()
    act(() => mockHeard({ ...ready, armed: true, transcript: 'thank you' }))
    expect(screen.queryByText('lights out please')).toBeNull(); expect(screen.getByText('thank you')).toBeTruthy()
  })
})

describe('download progress', () => {
  it.each(['cancelled', 'finished'])('takes the bar away once the download is %s', async (end) => {
    let settle: () => void = () => undefined
    mockDirector.downloadModel.mockImplementation((_signal, onProgress) => new Promise<void>((resolve, reject) => { onProgress(43); settle = () => { if (end === 'finished') resolve(); else reject(new Error('Cancelled')) } }))
    const screen = await open([], { ...ready, modelReady: false, calibrated: false })
    await press(screen, en['voice.download'])
    expect(screen.getByRole('progressbar')).toBeTruthy()
    await act(async () => { settle() })
    expect(screen.queryByRole('progressbar')).toBeNull()
  })
})

describe('arming voice', () => {
  it('starts once while the speech model is still being checked, however often the button is tapped', async () => {
    let finish: (status: VoiceStatus) => void = () => undefined
    mockDirector.arm.mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    const screen = await open([rule()])
    await press(screen, en['voice.arm'])
    await press(screen, en['voice.arm'])
    expect(mockDirector.arm).toHaveBeenCalledTimes(1)
    expect(button(screen, en['voice.arm'])).toBeDisabled()
    await act(async () => { finish({ ...ready, armed: true }) })
    expect(button(screen, en['voice.disarm'])).toBeEnabled()
  })
})

describe('rules this playlist cannot use', () => {
  const elsewhere = Object.keys(sampleShow.cues)[0]!
  it.each([
    ['a rule for a song of another playlist', rule({ cueId: elsewhere })],
    ['a Play rule for a song of another playlist', rule({ action: { type: 'PLAY', cueId: elsewhere } })],
  ])('do not count as ready to arm: %s', async (_name, only) => {
    mockApp.set = { ...sampleShow.sets[0]!, cueOrder: sampleShow.sets[0]!.cueOrder.filter((id) => id !== elsewhere), hitCueIds: [] }
    const screen = await open([only])
    expect(button(screen, en['voice.arm'])).toBeDisabled()
    expect(screen.getByText(en['edge.voice.needRule'].replace('{language}', 'English'))).toBeTruthy()
  })
  it('still arms with a rule for a song of this playlist', async () => {
    const screen = await open([rule({ cueId: sampleShow.sets[0]!.cueOrder[0]! })])
    expect(button(screen, en['voice.arm'])).toBeEnabled()
  })
})

describe('editing a rule made in another language', () => {
  const edit = en['edge.editRule']
  it('keeps the language its words are in', async () => {
    const screen = await open([rule({ phrases: ['אורות'], locale: 'he' })])
    await press(screen, `${edit} · אורות`)
    fireEvent.changeText(screen.getByLabelText(en['voice.delay']), '2')
    await press(screen, en['common.save'])
    expect(mockSaveShow.mock.calls[0]![0].voiceRules).toEqual([rule({ phrases: ['אורות'], locale: 'he', delayMs: 2000 })])
  })
  it('moves to the language on screen once every phrase is new', async () => {
    const screen = await open([rule({ phrases: ['אורות'], locale: 'he' })])
    await press(screen, `${edit} · אורות`); type(screen, 'lights')
    await press(screen, en['common.save'])
    expect(mockSaveShow.mock.calls[0]![0].voiceRules).toEqual([rule({ phrases: ['lights'] })])
  })
})

describe('suggested phrases', () => {
  it('leave with the phrase they were suggested for', async () => {
    mockDirector.suggestVariants.mockReturnValue(['ok'])
    const screen = await open([rule()])
    type(screen, 'okay'); await press(screen, en['voice.variants'])
    expect(button(screen, 'ok')).toBeTruthy()
    await press(screen, en['common.save'])
    expect(screen.queryByRole('button', { name: 'ok' })).toBeNull()
    type(screen, 'okay'); await press(screen, en['voice.variants'])
    await press(screen, `${en['edge.editRule']} · lights out`)
    expect(screen.queryByRole('button', { name: 'ok' })).toBeNull()
  })
})

describe('calibration that cannot start', () => {
  it.each([
    ['Connect an external microphone before calibration', 'edge.voice.connectMicrophone'],
    ['Connect a compatible external microphone and retry calibration', 'edge.voice.connectMicrophone'],
    ['Microphone permission was denied', 'edge.voice.allowMicrophone'],
  ] as const)('says what is missing: %s', async (failure, words) => {
    mockDirector.calibrate.mockRejectedValueOnce(new Error(failure))
    const screen = await open([rule()], { ...ready, calibrated: false })
    await press(screen, en['voice.calibrate'])
    expect(screen.getByText(en[words])).toBeTruthy()
    mockDirector.calibrate.mockResolvedValueOnce(ready)
    await press(screen, en['voice.calibrate'])
    expect(screen.queryByText(en[words])).toBeNull()
  })
})
