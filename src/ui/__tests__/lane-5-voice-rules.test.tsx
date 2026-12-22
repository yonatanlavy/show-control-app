import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { sampleShow, type Show, type ShowSet } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS } from '../../library/types'
import { themeColors } from '../../design'
import { VoiceScreen } from '../service-screens'

const mockDirector: Record<'getStatus' | 'subscribe' | 'calibrate' | 'suggestVariants' | 'downloadModel', jest.Mock> = {
  getStatus: jest.fn().mockResolvedValue({ available: true, armed: false, modelReady: true, calibrated: true, detail: '' }),
  subscribe: jest.fn().mockReturnValue({ remove: jest.fn() }), calibrate: jest.fn(), suggestVariants: jest.fn().mockResolvedValue([]), downloadModel: jest.fn(),
}
const mockSaveShow = jest.fn<Promise<void>, [Show]>().mockResolvedValue(undefined)
const mockApp = {
  show: sampleShow as Show, set: sampleShow.sets[0] as ShowSet, busy: false, liveSession: false,
  library: { getSnapshot: () => ({ shows: [mockApp.show] }), saveShow: (show: Show) => mockSaveShow(show), restoreRevision: jest.fn() },
  libraryState: { settings: DEFAULT_LIBRARY_SETTINGS, controllerProfiles: [] },
  runTask: async (work: () => Promise<unknown>) => { try { await work(); return true } catch { return false } },
}
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('../../voice', () => ({ resolveVoiceDirector: () => mockDirector }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }), useLocalSearchParams: () => ({}) }))
const wrap = () => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><VoiceScreen /></I18nProvider></SafeAreaInsetsContext.Provider>
const save = (screen: ReturnType<typeof render>) => screen.getByRole('button', { name: messages.en['common.save'] })
const ready = async (screen: ReturnType<typeof render>) => { await waitFor(() => expect(mockDirector.getStatus).toHaveBeenCalled()); fireEvent.changeText(screen.getByLabelText(messages.en['voice.phrases']), 'lights') }

afterEach(() => { jest.clearAllMocks(); mockApp.show = sampleShow; mockApp.set = sampleShow.sets[0]! })

describe('lane 5 voice rules', () => {
  it('cannot save a Play rule when the playlist has no song to play', async () => {
    mockApp.set = { ...sampleShow.sets[0]!, cueOrder: [] }
    const screen = render(wrap()); await ready(screen)
    expect(save(screen)).toBeEnabled()
    fireEvent.press(screen.getByRole('button', { name: messages.en['command.PLAY'] }))
    expect(save(screen)).toBeDisabled()
  })
  it('still saves a Play rule for the first song of a filled playlist', async () => {
    const screen = render(wrap()); await ready(screen)
    fireEvent.press(screen.getByRole('button', { name: messages.en['command.PLAY'] }))
    fireEvent.press(save(screen))
    await waitFor(() => expect(mockSaveShow).toHaveBeenCalled())
    expect(mockSaveShow.mock.calls[0]![0].voiceRules?.at(-1)?.action).toEqual({ type: 'PLAY', cueId: sampleShow.sets[0]!.cueOrder[0] })
  })
})

describe('lane 5 voice phrase limits', () => {
  it('refuses more than 20 phrases, which the show cannot store', async () => {
    const screen = render(wrap()); await ready(screen)
    fireEvent.changeText(screen.getByLabelText(messages.en['voice.phrases']), Array.from({ length: 21 }, (_, index) => `cue ${index}`).join('\n'))
    expect(save(screen)).toBeDisabled()
    fireEvent.changeText(screen.getByLabelText(messages.en['voice.phrases']), Array.from({ length: 20 }, (_, index) => `cue ${index}`).join('\n'))
    expect(save(screen)).toBeEnabled()
  })
  it('refuses a phrase longer than 256 characters', async () => {
    const screen = render(wrap()); await ready(screen)
    fireEvent.changeText(screen.getByLabelText(messages.en['voice.phrases']), 'a'.repeat(257))
    expect(save(screen)).toBeDisabled()
    fireEvent.changeText(screen.getByLabelText(messages.en['voice.phrases']), ` ${'a'.repeat(256)} `)
    expect(save(screen)).toBeEnabled()
  })
})

describe('lane 5 voice delay field', () => {
  it('marks an out-of-range delay invalid instead of only disabling Save', async () => {
    const screen = render(wrap()); await ready(screen)
    const field = () => screen.getByLabelText(messages.en['voice.delay'])
    expect(field()).not.toHaveStyle({ borderColor: themeColors.darkBlue.danger })
    fireEvent.changeText(field(), '4000')
    expect(field()).toHaveStyle({ borderColor: themeColors.darkBlue.danger })
    expect(save(screen)).toBeDisabled()
  })
})

describe('lane 5 voice model download', () => {
  it('starts one model download, which Cancel can still stop, when Download is tapped twice', async () => {
    mockDirector.getStatus.mockResolvedValueOnce({ available: true, armed: false, modelReady: false, calibrated: false, detail: '' })
    const signals: AbortSignal[] = []
    mockDirector.downloadModel = jest.fn((signal: AbortSignal) => { signals.push(signal); return new Promise<void>(() => undefined) })
    const screen = render(wrap())
    const download = await waitFor(() => { const button = screen.getByRole('button', { name: messages.en['voice.download'] }); expect(button).toBeEnabled(); return button })
    act(() => { fireEvent.press(download); fireEvent.press(download) })
    await waitFor(() => expect(mockDirector.downloadModel).toHaveBeenCalled())
    expect(mockDirector.downloadModel).toHaveBeenCalledTimes(1)
    fireEvent.press(screen.getByRole('button', { name: messages.en['common.cancel'] }))
    expect(signals[0]!.aborted).toBe(true)
  })
})
