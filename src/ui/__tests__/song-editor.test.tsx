import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { Alert } from 'react-native'
import type { NativePreviewState } from '../../audio/contracts'
import { sampleShow, type AudioCue, type Show } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { useState } from 'react'
import { SongEditor, type EditorSection, auditionPosition, levelScale, sourceClock } from '../song-editor'

const mockRouter = { push: jest.fn() }
const mockLibrary = { getSnapshot: () => ({ shows: [mockShow] }), updateCue: jest.fn(), saveShow: jest.fn(), setTransition: jest.fn(), importVisual: jest.fn(), waveform: jest.fn() }
let mockShow: Show
const mockApp: Record<string, any> & { previewState: NativePreviewState | null } = { library: mockLibrary, libraryState: { saving: false }, busy: false, previewState: null,
  preview: jest.fn(), pausePreview: jest.fn(), resumePreview: jest.fn(), scrub: jest.fn(), stopPreview: jest.fn(), clearError: jest.fn(), setPreviewLevels: jest.fn(),
  previewPosition: { subscribe: () => () => undefined, get: () => mockApp.previewState?.positionMs ?? null },
  runTask: async (work: () => Promise<unknown>) => { try { await work(); return true } catch { return false } },
}
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }))
function cue(): AudioCue { const value = mockShow.cues.opening; if (value?.type !== 'audio') throw Error('Fixture'); return value }
const openSong = jest.fn()
/** The playlist owns the open tab in the app; this stands in for it. */
function Editor({ onClose }: { onClose: () => void }) { const [section, setSection] = useState<EditorSection>('audio'); return <SongEditor cue={cue()} show={mockShow} set={mockShow.sets[0]!} section={section} onSection={setSection} onOpenSong={openSong} onClose={onClose} /> }
function mount(onClose = jest.fn()) { return render(<I18nProvider><Editor onClose={onClose} /></I18nProvider>) }
type Label = keyof typeof messages.en
const text = (key: Label) => messages.en[key]
const press = (screen: ReturnType<typeof mount>, key: Label) => fireEvent.press(screen.getByRole('button', { name: text(key) }))
/** The box a time is typed in, beside its slider. */
const typed = (screen: ReturnType<typeof mount>, key: Label) => screen.getByLabelText(text('workflow.exactTiming').replace('{name}', text(key)))
beforeEach(() => {
  jest.clearAllMocks(); mockShow = structuredClone(sampleShow); mockApp.previewState = null; mockApp.busy = false; mockApp.library = { ...mockLibrary }
  mockLibrary.waveform.mockResolvedValue([0.1, 0.9, 0.4]); mockLibrary.updateCue.mockResolvedValue(undefined)
  mockLibrary.importVisual.mockResolvedValue(null); mockApp.stopPreview.mockResolvedValue(undefined)
  mockApp.preview.mockResolvedValue(undefined); mockApp.pausePreview.mockResolvedValue(undefined); mockApp.resumePreview.mockResolvedValue(undefined); mockApp.scrub.mockResolvedValue(undefined)
})

describe('song studio editing and isolated audition', () => {
  it('keeps a typed time while its panel is closed, and saves it on the way out without a question', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); const close = jest.fn(); const screen = mount(close)
    press(screen, 'use.editor.playback'); press(screen, 'studio.fades'); fireEvent.changeText(typed(screen, 'editor.fadeIn'), '0,053')
    press(screen, 'studio.fades'); press(screen, 'studio.fades'); expect(typed(screen, 'editor.fadeIn').props.value).toBe('0.053')
    expect(mockLibrary.updateCue).not.toHaveBeenCalled(); expect(screen.getByText(text('studio.notSaved'))).toBeTruthy()
    press(screen, 'workflow.backPlaylist')
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1))
    expect(mockLibrary.updateCue.mock.calls).toEqual([[mockShow.id, 'opening', { fadeInMs: 53 }]]); expect(alert).not.toHaveBeenCalled()
    alert.mockRestore()
  })
  it('keeps a time that failed to save, and asks before leaving one that does not fit', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); const close = jest.fn(); const screen = mount(close)
    press(screen, 'use.editor.playback'); press(screen, 'studio.fades'); fireEvent.changeText(typed(screen, 'editor.fadeIn'), '0.053')
    mockLibrary.updateCue.mockRejectedValueOnce(new Error('ENOSPC'))
    fireEvent(typed(screen, 'editor.fadeIn'), 'submitEditing')
    await waitFor(() => expect(screen.getByText(text('editor.savedError'))).toBeTruthy())
    expect(typed(screen, 'editor.fadeIn').props.value).toBe('0.053')
    fireEvent.changeText(typed(screen, 'editor.fadeIn'), '-1'); press(screen, 'workflow.backPlaylist')
    expect(alert).toHaveBeenCalledWith(text('song.stuckTitle'), text('song.stuckTime'), expect.any(Array))
    expect(alert.mock.calls.at(-1)![2]!.map((button) => button.text)).toEqual([text('song.keepEditing'), text('workflow.discard')])
    expect(close).not.toHaveBeenCalled(); expect(mockLibrary.updateCue).toHaveBeenCalledTimes(1)
    await act(async () => { alert.mock.calls.at(-1)![2]!.at(-1)!.onPress!() })
    expect(close).toHaveBeenCalledTimes(1); expect(mockLibrary.updateCue).toHaveBeenCalledTimes(1)
    alert.mockRestore()
  })
  it('offers a way out when the phone cannot save, and leaves by itself once it can', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); const close = jest.fn(); const screen = mount(close)
    press(screen, 'use.editor.details'); fireEvent.changeText(screen.getByLabelText(text('common.name')), 'New name')
    mockLibrary.updateCue.mockRejectedValue(new Error('ENOSPC')); press(screen, 'workflow.backPlaylist')
    await waitFor(() => expect(screen.getByText(text('editor.savedError'))).toBeTruthy()); expect(close).not.toHaveBeenCalled(); expect(alert).not.toHaveBeenCalled()
    press(screen, 'workflow.backPlaylist')
    expect(alert).toHaveBeenCalledWith(text('song.stuckTitle'), text('song.stuckSave'), expect.any(Array)); expect(mockLibrary.updateCue).toHaveBeenCalledTimes(1)
    mockLibrary.updateCue.mockResolvedValue(undefined); press(screen, 'common.retry')
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1)); expect(mockLibrary.updateCue).toHaveBeenLastCalledWith(mockShow.id, 'opening', { name: 'New name' })
    alert.mockRestore()
  })
  it('opens silently, says which song this is, and shows volume and speed with their units', () => {
    const screen = mount()
    expect(mockApp.preview).not.toHaveBeenCalled(); expect(mockLibrary.updateCue).not.toHaveBeenCalled()
    expect(screen.getByText(text('song.place').replace('{number}', '1').replace('{count}', String(mockShow.sets[0]!.cueOrder.length)))).toBeTruthy(); expect(screen.getByText(text('studio.saved'))).toBeTruthy()
    expect(screen.getByRole('adjustable', { name: text('editor.volume') }).props.accessibilityValue.text).toBe('-2 dB')
    expect(screen.getByText(text('song.levelLouder').replace('{amount}', '16'))).toBeTruthy()
    expect(screen.getByRole('adjustable', { name: text('editor.speed') }).props.accessibilityValue.text).toBe('1×')
    expect(screen.getByText('0:00 to 1:18 · plays for 1:18')).toBeTruthy()
  })
  it.each([
    ['song.trim', 'editor.trimStart', '78'],
    ['song.trim', 'editor.trimEnd', '0'],
    ['transition.previous', 'editor.delay', '60.001'],
  ] as const)('never saves a time that does not fit: %s / %s', (panel, label, value) => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined)
    try {
      const close = jest.fn(); const screen = mount(close)
      if (panel === 'transition.previous') press(screen, 'use.editor.playback')
      press(screen, panel); fireEvent.changeText(typed(screen, label), value); fireEvent(typed(screen, label), 'blur')
      expect(screen.getByText(/^Range: /)).toBeTruthy(); expect(screen.queryByText(text('song.stuckTime'))).toBeNull()
      press(screen, panel); expect(screen.getByText(text('song.stuckTime'))).toBeTruthy(); expect(screen.getByText(text('studio.notSaved'))).toBeTruthy()
      press(screen, 'workflow.backPlaylist')
      expect(alert.mock.calls.at(-1)![2]!.map((button) => button.text)).toEqual([text('song.keepEditing'), text('workflow.discard')])
      expect(close).not.toHaveBeenCalled(); expect(mockLibrary.updateCue).not.toHaveBeenCalled()
    } finally { alert.mockRestore() }
  })
  it.each([0.7, 1, 2])('auditions a real-time fade-out at a source position for %s×', async (rate) => {
    const source = cue(); mockShow = { ...mockShow, cues: { ...mockShow.cues, opening: { ...source, playbackRate: rate, trimOutMs: 12000, fadeOutMs: 2000 } } }
    const screen = mount(); fireEvent.press(screen.getByRole('button', { name: messages.en['use.editor.playback'] })); fireEvent.press(screen.getByRole('button', { name: messages.en['studio.fades'] }))
    fireEvent.press(screen.getByRole('button', { name: messages.en['common.preview'] + ' · ' + messages.en['editor.fadeOut'] }))
    await waitFor(() => expect(mockApp.preview).toHaveBeenCalledWith(expect.objectContaining({ fadeOutMs: 2000, playbackRate: rate }), Math.round(12000 - 2750 * rate)))
  })
  it('clamps the audition of a fade longer than the trimmed clip', () => {
    expect(auditionPosition({ ...cue(), trimInMs: 9000, trimOutMs: 9100, fadeOutMs: 30000, playbackRate: 2 }, 10000, true)).toBe(9000)
    expect(sourceClock(90061)).toBe('1:30.061')
  })
  it('rejects exact trims that leave an empty or reversed interval', async () => {
    const screen = mount(); press(screen, 'song.trim'); expect(typed(screen, 'editor.trimEnd').props.value).toBe('1:18')
    fireEvent.changeText(typed(screen, 'editor.trimEnd'), '0'); fireEvent(typed(screen, 'editor.trimEnd'), 'submitEditing'); fireEvent(typed(screen, 'editor.trimEnd'), 'blur')
    expect(mockLibrary.updateCue).not.toHaveBeenCalled()
  })
  it('shows a native paused position and moves through a paused song without a sound', async () => {
    mockApp.previewState = { type: 'PREVIEW_STATE', generation: 5, cueId: 'opening', phase: 'paused', positionMs: 5000, trimInMs: 0, trimOutMs: 12000 }
    const screen = mount()
    expect(screen.getByRole('button', { name: messages.en['song.play'] })).toBeTruthy()
    fireEvent(screen.getByRole('adjustable', { name: messages.en['editor.waveform'] }), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } })
    await waitFor(() => expect(mockApp.scrub).toHaveBeenCalledWith(expect.any(Object), 6000, false))
    expect(mockApp.resumePreview).not.toHaveBeenCalled()
    fireEvent.press(screen.getByRole('button', { name: messages.en['song.play'] }))
    expect(mockApp.resumePreview).toHaveBeenCalledTimes(1)
  })
  it('keeps paused waveform adjustments inside the trim without losing the next one-second seek', async () => {
    mockShow = { ...mockShow, cues: { ...mockShow.cues, opening: { ...cue(), trimInMs: 10000, trimOutMs: 12000 } } }
    mockApp.previewState = { type: 'PREVIEW_STATE', generation: 5, cueId: 'opening', phase: 'paused', positionMs: 10000, trimInMs: 10000, trimOutMs: 12000 }
    const screen = mount(); const label = messages.en['editor.waveform']
    expect(screen.getByRole('button', { name: messages.en['common.decrease'] + ' · ' + label })).toBeDisabled()
    const position = screen.getByRole('adjustable', { name: label })
    expect(position.props.accessibilityValue).toMatchObject({ min: 10, max: 11.999, now: 10 })
    fireEvent(position, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } })
    expect(mockApp.scrub).not.toHaveBeenCalled()
    fireEvent.press(screen.getByRole('button', { name: messages.en['common.increase'] + ' · ' + label }))
    await waitFor(() => expect(mockApp.scrub).toHaveBeenCalledWith(expect.any(Object), 11000, false))
    expect(mockApp.preview).not.toHaveBeenCalled(); expect(mockApp.resumePreview).not.toHaveBeenCalled()
  })
  it('clamps a paused waveform increase to the final playable millisecond and disables further increases', async () => {
    mockShow = { ...mockShow, cues: { ...mockShow.cues, opening: { ...cue(), trimInMs: 10000, trimOutMs: 12000 } } }
    mockApp.previewState = { type: 'PREVIEW_STATE', generation: 5, cueId: 'opening', phase: 'paused', positionMs: 11900, trimInMs: 10000, trimOutMs: 12000 }
    const screen = mount(); const label = messages.en['editor.waveform']
    fireEvent.press(screen.getByRole('button', { name: messages.en['common.increase'] + ' · ' + label }))
    await waitFor(() => expect(mockApp.scrub).toHaveBeenCalledWith(expect.any(Object), 11999, false))
    mockApp.previewState = { ...mockApp.previewState, positionMs: 11999 }
    screen.rerender(<I18nProvider><Editor onClose={jest.fn()} /></I18nProvider>)
    expect(screen.getByRole('button', { name: messages.en['common.increase'] + ' · ' + label })).toBeDisabled()
    fireEvent(screen.getByRole('adjustable', { name: label }), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } })
    expect(mockApp.scrub).toHaveBeenCalledTimes(1)
    fireEvent.press(screen.getByRole('button', { name: messages.en['common.decrease'] + ' · ' + label }))
    await waitFor(() => expect(mockApp.scrub).toHaveBeenLastCalledWith(expect.any(Object), 10999, false))
    expect(mockApp.preview).not.toHaveBeenCalled(); expect(mockApp.resumePreview).not.toHaveBeenCalled()
  })
  it('can stop an audition even while other preparation is busy', async () => {
    mockApp.busy = true
    const screen = mount(); const stop = screen.getByRole('button', { name: messages.en['song.stop'] })
    expect(stop).toBeEnabled(); fireEvent.press(stop)
    await waitFor(() => expect(mockApp.stopPreview).toHaveBeenCalled())
  })
  it('waits for a change to be saved, then goes back by itself', async () => {
    let finish!: () => void; mockLibrary.updateCue.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve }))
    const close = jest.fn(); const screen = mount(close)
    fireEvent(screen.getByRole('adjustable', { name: messages.en['editor.speed'] }), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } })
    expect(screen.getByText(messages.en['studio.saving'])).toBeTruthy(); expect(mockLibrary.updateCue).not.toHaveBeenCalled()
    press(screen, 'workflow.backPlaylist'); expect(mockLibrary.updateCue).toHaveBeenCalledWith(mockShow.id, 'opening', { playbackRate: 1.05 })
    expect(screen.getByRole('button', { name: messages.en['workflow.backPlaylist'] })).toBeEnabled()
    expect(close).not.toHaveBeenCalled(); await act(async () => finish()); expect(close).toHaveBeenCalledTimes(1)
  })
  it('stays on the page when that save fails', async () => {
    const close = jest.fn(); const screen = mount(close); mockLibrary.updateCue.mockRejectedValueOnce(new Error('ENOSPC'))
    fireEvent(screen.getByRole('adjustable', { name: messages.en['editor.speed'] }), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } })
    press(screen, 'workflow.backPlaylist'); await waitFor(() => expect(screen.getByText(text('editor.savedError'))).toBeTruthy()); expect(close).not.toHaveBeenCalled()
  })
  it('does not attach anything when the image-only cover picker is cancelled', async () => {
    const screen = mount(); fireEvent.press(screen.getByRole('button', { name: messages.en['use.editor.details'] })); press(screen, 'song.cover'); fireEvent.press(screen.getByRole('button', { name: messages.en['editor.artwork'] }))
    await waitFor(() => expect(mockLibrary.importVisual).toHaveBeenCalledWith(mockShow.id, undefined, undefined, true))
    expect(mockLibrary.updateCue).not.toHaveBeenCalled()
  })
  it('protects a cover removal with a confirmation', async () => {
    const source = cue(); mockShow = { ...mockShow, cues: { ...mockShow.cues, opening: { ...source, artworkAssetId: 'cover' } } }
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined)
    try {
      const screen = mount(); fireEvent.press(screen.getByRole('button', { name: messages.en['use.editor.details'] })); press(screen, 'song.cover'); fireEvent.press(screen.getByRole('button', { name: messages.en['editor.clearArtwork'] }))
      expect(mockLibrary.saveShow).not.toHaveBeenCalled()
      await act(async () => alert.mock.calls[0]![2]!.find((button) => button.style === 'destructive')!.onPress?.())
      expect(mockLibrary.saveShow.mock.calls[0]![0].cues.opening.artworkAssetId).toBeUndefined()
    } finally { alert.mockRestore() }
  })
  it('stops preview before navigating to the captured song’s voice rules', async () => {
    const screen = mount(); fireEvent.press(screen.getByRole('button', { name: messages.en['use.editor.details'] })); press(screen, 'editor.voice'); fireEvent.press(screen.getAllByRole('button', { name: messages.en['editor.voice'] }).at(-1)!)
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/voice', params: { cueId: 'opening' } }))
    expect(mockApp.stopPreview.mock.invocationCallOrder[0]).toBeLessThan(mockRouter.push.mock.invocationCallOrder[0]!)
  })
  it('makes waveform failure recoverable without starting audio', async () => {
    mockLibrary.waveform.mockRejectedValueOnce(new Error('unreadable'))
    const screen = mount(); await waitFor(() => expect(screen.getByText(messages.en['studio.waveformError'])).toBeTruthy())
    fireEvent.press(screen.getByRole('button', { name: messages.en['common.retry'] }))
    await waitFor(() => expect(mockLibrary.waveform).toHaveBeenCalledTimes(2)); await waitFor(() => expect(screen.queryByText(messages.en['studio.waveformError'])).toBeNull())
    expect(mockApp.preview).not.toHaveBeenCalled()
  })
  it('does not read the sound of a song that is only passed on the way, and reads each song once', async () => {
    const passing = mount(); passing.unmount(); await act(async () => { await new Promise((resolve) => setTimeout(resolve, 260)) }); expect(mockLibrary.waveform).not.toHaveBeenCalled()
    const first = mount(); expect(first.getByText(text('song.reading'))).toBeTruthy(); await waitFor(() => expect(first.queryAllByText(text('song.reading')).length).toBe(0)); first.unmount()
    const again = mount(); expect(again.queryByText(text('song.reading'))).toBeNull(); expect(mockLibrary.waveform).toHaveBeenCalledTimes(1)
  })
  it('disables audition and trim controls for a missing audio asset', () => {
    mockShow = { ...mockShow, media: {} }; const screen = mount()
    expect(screen.getByRole('button', { name: messages.en['song.play'] })).toBeDisabled()
    expect(screen.getByRole('adjustable', { name: messages.en['editor.waveform'] })).toBeDisabled()
    expect(screen.getByRole('adjustable', { name: messages.en['editor.speed'] })).toBeDisabled()
  })
  it('reads half a crossfade as waiting, and one choice sets both songs', async () => {
    mockShow = { ...mockShow, sets: mockShow.sets.map((set) => ({ ...set, transportMode: 'oms' as const, cueOrder: ['opening', 'bed'] })) }
    mockShow = { ...mockShow, cues: { ...mockShow.cues, opening: { ...cue(), crossfadeEnabled: true, crossfadeMs: 2500 } } }
    mockLibrary.setTransition.mockResolvedValue(undefined)
    const screen = mount(); fireEvent.press(screen.getByRole('button', { name: messages.en['use.editor.playback'] }))
    expect(screen.getByRole('radio', { name: messages.en['transition.wait'] }).props.accessibilityState.checked).toBe(true)
    expect(screen.queryByRole('adjustable', { name: messages.en['editor.crossfadeDuration'] })).toBeNull()
    fireEvent.press(screen.getByRole('radio', { name: messages.en['transition.crossfade'] }))
    await waitFor(() => expect(mockLibrary.setTransition).toHaveBeenCalledWith(mockShow.id, mockShow.sets[0]!.id, 'opening', { kind: 'crossfade', ms: 2500 }))
    expect(mockLibrary.updateCue).not.toHaveBeenCalled()
  })
  it('says what starts and ends the song, and lets the gap before it be changed here', async () => {
    mockShow = { ...mockShow, sets: mockShow.sets.map((set) => ({ ...set, transportMode: 'oms' as const, cueOrder: ['bed', 'opening', 'reveal'] })),
      cues: { ...mockShow.cues, opening: { ...cue(), autoPlay: true, crossfadeEnabled: true, crossfadeMs: 2000 }, bed: { ...mockShow.cues.bed as AudioCue, endBehavior: 'stopAndReadyNext', crossfadeEnabled: false }, reveal: { ...mockShow.cues.reveal as AudioCue, autoPlay: true } } }
    mockLibrary.setTransition.mockResolvedValue(undefined)
    const screen = mount()
    fireEvent.press(screen.getByRole('button', { name: messages.en['use.editor.playback'] }))
    expect(screen.getByText('Starts by itself after 01')).toBeTruthy()
    expect(screen.getByRole('radio', { name: messages.en['transition.crossfade'] }).props.accessibilityState.checked).toBe(true)
    expect(screen.getByRole('adjustable', { name: messages.en['editor.crossfadeDuration'] })).toBeEnabled()
    fireEvent.press(screen.getByRole('button', { name: messages.en['transition.previous'] }))
    fireEvent.press(screen.getAllByRole('radio', { name: messages.en['transition.wait'] })[1]!)
    await waitFor(() => expect(mockLibrary.setTransition).toHaveBeenCalledWith(mockShow.id, mockShow.sets[0]!.id, 'bed', { kind: 'wait' }))
  })
  it('steps to the next and previous song on the same tab, and never past the ends', async () => {
    mockShow = { ...mockShow, sets: mockShow.sets.map((set) => ({ ...set, transportMode: 'oms' as const, cueOrder: ['opening', 'bed'] })) }
    const screen = mount(); const next = `${messages.en['editor.nextSong']} · ${mockShow.cues.bed!.name}`
    expect(screen.getByRole('button', { name: messages.en['editor.previousSong'] })).toBeDisabled()
    fireEvent.press(screen.getByRole('button', { name: next }))
    await waitFor(() => expect(openSong).toHaveBeenCalledWith('bed')); expect(mockApp.stopPreview).toHaveBeenCalled()
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); openSong.mockClear()
    fireEvent.press(screen.getByRole('button', { name: messages.en['use.editor.details'] })); fireEvent.changeText(screen.getByLabelText(messages.en['common.name']), 'New name')
    fireEvent.press(screen.getByRole('button', { name: next }))
    await waitFor(() => expect(openSong).toHaveBeenCalledTimes(1)); expect(mockLibrary.updateCue.mock.calls).toEqual([[mockShow.id, 'opening', { name: 'New name' }]]); expect(alert).not.toHaveBeenCalled(); openSong.mockClear()
    fireEvent.changeText(screen.getByLabelText(messages.en['common.name']), ' '); fireEvent.press(screen.getByRole('button', { name: next }))
    expect(alert).toHaveBeenCalledWith(text('song.stuckTitle'), text('song.nameNeeded'), expect.any(Array)); expect(openSong).not.toHaveBeenCalled(); alert.mockRestore()
  })
  it('shows only this song’s local voice rules', () => {
    mockShow = { ...mockShow, voiceRules: [
      { id: 'local', cueId: 'opening', phrases: ['music please'], locale: 'en', enabled: true, action: { type: 'GO' }, delayMs: 0 },
      { id: 'other', cueId: 'bed', phrases: ['other song'], locale: 'en', enabled: true, action: { type: 'GO' }, delayMs: 0 },
    ] }
    const screen = mount(); fireEvent.press(screen.getByRole('button', { name: messages.en['use.editor.details'] })); expect(screen.getByText('music please')).toBeTruthy(); expect(screen.queryByText('other song')).toBeNull()
  })
  it('preserves legacy auto-follow through the autoplay control', async () => {
    mockShow = { ...mockShow, sets: mockShow.sets.map((set) => ({ ...set, transportMode: 'legacyCueStack' })) }
    const screen = mount(); fireEvent.press(screen.getByRole('button', { name: messages.en['use.editor.playback'] })); fireEvent(screen.getByRole('switch', { name: messages.en['editor.autoplay'] }), 'valueChange', true)
    await waitFor(() => expect(mockLibrary.updateCue).toHaveBeenCalledWith(mockShow.id, 'opening', { endBehavior: 'autoFollow' }))
    expect(screen.queryByText(messages.en['transition.next'])).toBeNull()
  })
  it('keeps saved independent volume settings outside the normal positive range readable', () => {
    mockShow = { ...mockShow, cues: { ...mockShow.cues, opening: { ...cue(), gainDb: 9 } } }
    const screen = mount(); const value = screen.getByRole('adjustable', { name: messages.en['editor.volume'] }).props.accessibilityValue
    expect(value.now).toBe(9); expect(value.max).toBe(9)
    expect(mockLibrary.updateCue).not.toHaveBeenCalled()
  })
  it('explains deliberate loop crossfades and keeps delay/overlap out of isolated preview', () => {
    mockShow = { ...mockShow, sets: mockShow.sets.map((set) => ({ ...set, transportMode: 'oms' as const, cueOrder: ['opening', 'bed'] })), cues: { ...mockShow.cues, opening: { ...cue(), endBehavior: 'loop', crossfadeEnabled: true }, bed: { ...mockShow.cues.bed as AudioCue, autoPlay: true } } }
    const screen = mount()
    fireEvent.press(screen.getByRole('button', { name: messages.en['use.editor.playback'] }))
    expect(screen.getByText(messages.en['refine.loopCrossfade'])).toBeTruthy()
    fireEvent.press(screen.getByRole('button', { name: messages.en['transition.previous'] }))
    expect(screen.getByRole('adjustable', { name: messages.en['editor.delay'] })).toBeTruthy()
    expect(screen.queryByRole('button', { name: messages.en['common.preview'] + ' · ' + messages.en['editor.delay'] })).toBeNull()
    expect(screen.queryByRole('button', { name: messages.en['common.preview'] + ' · ' + messages.en['editor.crossfadeDuration'] })).toBeNull()
    expect(mockApp.preview).not.toHaveBeenCalled()
  })
  it('offers no overlap in a playlist from before contextual transport and cannot mark a fractional zero-length trim', () => {
    mockShow = { ...mockShow, cues: { ...mockShow.cues, opening: { ...cue(), crossfadeEnabled: true } } }
    mockApp.previewState = { type: 'PREVIEW_STATE', generation: 2, cueId: 'opening', phase: 'paused', positionMs: 0.4, trimInMs: 0, trimOutMs: 78000 }
    const screen = mount()
    fireEvent.press(screen.getByRole('button', { name: messages.en['use.editor.playback'] }))
    expect(screen.queryByRole('adjustable', { name: messages.en['editor.crossfadeDuration'] })).toBeNull()
    fireEvent.press(screen.getByRole('button', { name: messages.en['use.editor.audio'] }))
    expect(screen.getByRole('button', { name: messages.en['studio.markEnd'] })).toBeDisabled()
    expect(mockLibrary.updateCue).not.toHaveBeenCalled()
  })

  describe('setting the volume by ear', () => {
    const touch = (x: number, y = 0) => ({ nativeEvent: { locationX: x, locationY: y } })
    const volume = (screen: ReturnType<typeof mount>) => { const slider = screen.getByRole('adjustable', { name: text('editor.volume') }); fireEvent(slider, 'layout', { nativeEvent: { layout: { width: 200 } } }); return slider }
    it('is heard while the finger moves and written once when it has settled', async () => {
      const screen = mount(); const slider = volume(screen); mockApp.setPreviewLevels.mockClear()
      for (let slide = 0; slide < 3; slide++) { fireEvent(slider, 'touchStart', touch(60)); for (let x = 60; x <= 160; x += 10) fireEvent(slider, 'touchMove', touch(x)); fireEvent(slider, 'touchEnd', touch(160 + slide)) }
      const heard = mockApp.setPreviewLevels.mock.calls.map((call: unknown[]) => (call[1] as { gainDb: number }).gainDb)
      expect(heard.length).toBeGreaterThan(15); expect(mockApp.setPreviewLevels).toHaveBeenLastCalledWith('opening', { gainDb: screen.getByRole('adjustable', { name: text('editor.volume') }).props.accessibilityValue.now, playbackRate: 1 })
      expect(mockLibrary.updateCue).not.toHaveBeenCalled(); expect(screen.getByText(text('studio.saving'))).toBeTruthy()
      await waitFor(() => expect(mockLibrary.updateCue).toHaveBeenCalledTimes(1)); expect(mockLibrary.updateCue).toHaveBeenCalledWith(mockShow.id, 'opening', { gainDb: heard.at(-1) })
      expect(mockApp.preview).not.toHaveBeenCalled(); expect(mockApp.stopPreview).not.toHaveBeenCalled()
    })
    it('does not change the sound of a finger that scrolls past, and puts it back when a slide turns into a scroll', () => {
      const screen = mount(); const slider = volume(screen); mockApp.setPreviewLevels.mockClear()
      fireEvent(slider, 'touchStart', touch(190)); fireEvent(slider, 'touchMove', touch(191, 2)); fireEvent(slider, 'touchMove', touch(192, 60)); fireEvent(slider, 'touchEnd', touch(192, 60))
      expect(mockApp.setPreviewLevels).not.toHaveBeenCalled()
      fireEvent(slider, 'touchStart', touch(100)); fireEvent(slider, 'touchMove', touch(190)); fireEvent(slider, 'touchCancel')
      expect(mockApp.setPreviewLevels).toHaveBeenLastCalledWith('opening', { gainDb: -2, playbackRate: 1 }); expect(mockLibrary.updateCue).not.toHaveBeenCalled()
    })
    it('makes one change of ten quick presses, half a decibel each', async () => {
      const screen = mount(); const more = screen.getByRole('button', { name: `${text('common.increase')} · ${text('editor.volume')}` })
      for (let count = 0; count < 10; count++) fireEvent.press(more)
      expect(screen.getByText('3 dB')).toBeTruthy(); await waitFor(() => expect(mockLibrary.updateCue.mock.calls).toEqual([[mockShow.id, 'opening', { gainDb: 3 }]]))
    })
    it('writes nothing when the slider is back where it was', async () => {
      const screen = mount(); fireEvent.press(screen.getByRole('button', { name: `${text('common.increase')} · ${text('editor.volume')}` })); fireEvent.press(screen.getByRole('button', { name: `${text('common.decrease')} · ${text('editor.volume')}` }))
      await waitFor(() => expect(screen.getByText(text('studio.saved'))).toBeTruthy()); expect(mockLibrary.updateCue).not.toHaveBeenCalled()
    })
    it('gives back what the show will really play when the save fails', async () => {
      const screen = mount(); mockLibrary.updateCue.mockRejectedValueOnce(new Error('ENOSPC'))
      fireEvent.press(screen.getByRole('button', { name: `${text('common.increase')} · ${text('editor.volume')}` })); expect(mockApp.setPreviewLevels).toHaveBeenLastCalledWith('opening', { gainDb: -1.5, playbackRate: 1 })
      await waitFor(() => expect(screen.getByText(text('editor.savedError'))).toBeTruthy()); expect(mockApp.setPreviewLevels).toHaveBeenLastCalledWith('opening', { gainDb: -2, playbackRate: 1 })
    })
    it('spends the track on what is heard, keeps a lower saved level, and ends in silence', () => {
      const scale = levelScale(6)
      for (const value of [-96, -58.5, -40, -39.5, -18, -6, 0, 5.5, 6]) if (value === -96 || value >= -40) expect(scale.toValue(scale.toShare(value))).toBeCloseTo(value, 6)
      expect(scale.toShare(-58.5)).toBeGreaterThan(0); expect(scale.toShare(-58.5)).toBeLessThan(scale.toShare(-40))
      const perStep = (at: number) => scale.toShare(at + 0.5) - scale.toShare(at); expect(perStep(-2)).toBeGreaterThan(perStep(-20)); expect(perStep(-20)).toBeGreaterThan(perStep(-39))
      expect(scale.toShare(-18)).toBeGreaterThan(0.35); expect([scale.nudge(-18, 1), scale.nudge(-40, -1), scale.nudge(-96, 1), scale.nudge(-58.5, -1), scale.nudge(-58.5, 1)]).toEqual([-17.5, -96, -40, -96, -40])
      mockShow = { ...mockShow, cues: { ...mockShow.cues, opening: { ...cue(), gainDb: -96 } } }; const screen = mount()
      expect(screen.getByText(text('song.silent'))).toBeTruthy(); expect(screen.getByText(text('song.silentNote'))).toBeTruthy()
    })
  })

  describe('cutting by ear', () => {
    beforeEach(() => { mockLibrary.updateCue.mockImplementation(async (_show: string, id: string, changes: Partial<AudioCue>) => { mockShow = { ...mockShow, cues: { ...mockShow.cues, [id]: { ...mockShow.cues[id], ...changes } as AudioCue } } }) })
    it('cuts the end where the song is, and one press plays that ending', async () => {
      mockApp.previewState = { type: 'PREVIEW_STATE', generation: 5, cueId: 'opening', phase: 'playing', positionMs: 30000, trimInMs: 0, trimOutMs: 78000 }
      mockApp.stopPreview.mockImplementation(async () => { mockApp.previewState = null })
      const screen = mount(); press(screen, 'studio.markEnd')
      await waitFor(() => expect(mockLibrary.updateCue).toHaveBeenCalledWith(mockShow.id, 'opening', { trimOutMs: 30000 })); expect(mockApp.stopPreview).toHaveBeenCalledTimes(1)
      await waitFor(() => expect(screen.getByRole('button', { name: text('song.playEnding') })).toBeEnabled()); press(screen, 'song.playEnding')
      const lead = auditionPosition({ ...cue(), trimOutMs: 30000 }, 78000, true); expect(lead).toBeLessThan(28500)
      await waitFor(() => expect(mockApp.preview).toHaveBeenCalledWith(expect.objectContaining({ trimOutMs: 30000 }), lead))
    })
    it('takes the whole song back in one press', async () => {
      mockShow = { ...mockShow, cues: { ...mockShow.cues, opening: { ...cue(), trimInMs: 5000, trimOutMs: 9000 } } }
      const screen = mount(); press(screen, 'song.trim'); press(screen, 'song.wholeSong')
      await waitFor(() => expect(mockLibrary.updateCue).toHaveBeenCalledWith(mockShow.id, 'opening', { trimInMs: 0, trimOutMs: mockShow.media[cue().mediaAssetId]!.durationMs }))
      await waitFor(() => expect(screen.queryByRole('button', { name: text('song.wholeSong') })).toBeNull())
    })
    it('takes minutes as a clock shows them', async () => {
      const screen = mount(); press(screen, 'song.trim'); fireEvent.changeText(typed(screen, 'editor.trimEnd'), '1:02.5'); fireEvent(typed(screen, 'editor.trimEnd'), 'submitEditing')
      await waitFor(() => expect(mockLibrary.updateCue).toHaveBeenCalledWith(mockShow.id, 'opening', { trimOutMs: 62500 }))
    })
    it('does not play after all when Stop is pressed while the cut is still being written', async () => {
      let finish!: () => void; mockLibrary.updateCue.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve }))
      const screen = mount(); press(screen, 'song.trim'); fireEvent.changeText(typed(screen, 'editor.trimStart'), '10'); press(screen, 'song.play')
      await waitFor(() => expect(mockLibrary.updateCue).toHaveBeenCalledTimes(1)); press(screen, 'song.stop'); await act(async () => finish()); expect(mockApp.preview).not.toHaveBeenCalled()
    })
    it('waits for a cut to be written before it plays, so the audition is what the show will play', async () => {
      let finish!: () => void; const write = mockLibrary.updateCue.getMockImplementation()!; mockLibrary.updateCue.mockImplementationOnce(async (...args: unknown[]) => { await new Promise<void>((resolve) => { finish = resolve }); await write(...args) })
      const screen = mount(); press(screen, 'song.trim'); fireEvent.changeText(typed(screen, 'editor.trimStart'), '10'); press(screen, 'song.play')
      await waitFor(() => expect(mockLibrary.updateCue).toHaveBeenCalledTimes(1)); expect(mockApp.preview).not.toHaveBeenCalled()
      await act(async () => finish()); expect(mockApp.preview).toHaveBeenCalledWith(expect.objectContaining({ trimInMs: 10000 }), 10000)
    })
  })

  it('saves a new name once when typing is over, however it ends', async () => {
    const screen = mount(); press(screen, 'use.editor.details'); const name = () => screen.getByLabelText(text('common.name'))
    fireEvent.changeText(name(), '  The reveal '); expect(mockLibrary.updateCue).not.toHaveBeenCalled(); expect(screen.getByText(text('studio.notSaved'))).toBeTruthy()
    fireEvent(name(), 'submitEditing'); fireEvent(name(), 'blur')
    await waitFor(() => expect(mockLibrary.updateCue.mock.calls).toEqual([[mockShow.id, 'opening', { name: 'The reveal' }]])); expect(name().props.value).toBe('The reveal')
    fireEvent.changeText(screen.getByLabelText(text('editor.notes')), 'Wait for the laugh'); fireEvent(screen.getByLabelText(text('editor.notes')), 'blur')
    await waitFor(() => expect(mockLibrary.updateCue).toHaveBeenLastCalledWith(mockShow.id, 'opening', expect.objectContaining({ notes: 'Wait for the laugh' })))
  })
})
