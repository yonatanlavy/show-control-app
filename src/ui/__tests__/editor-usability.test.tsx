import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { Alert } from 'react-native'
import type { NativePreviewState } from '../../audio/contracts'
import { sampleShow, type AudioCue, type Show } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { useState } from 'react'
import { SongEditor, type EditorSection } from '../song-editor'

let mockShow: Show
const mockLibrary = { getSnapshot: () => ({ shows: [mockShow] }), updateCue: jest.fn(), saveShow: jest.fn(), setTransition: jest.fn(), importVisual: jest.fn(), waveform: jest.fn() }
const mockApp: Record<string, any> & { previewState: NativePreviewState | null } = {
  library: mockLibrary, libraryState: { saving: false }, busy: false, previewState: null,
  preview: jest.fn(), pausePreview: jest.fn(), resumePreview: jest.fn(), scrub: jest.fn(), stopPreview: jest.fn(), clearError: jest.fn(), setPreviewLevels: jest.fn(),
  previewPosition: { subscribe: () => () => undefined, get: () => mockApp.previewState?.positionMs ?? null },
  runTask: async (work: () => Promise<unknown>) => { try { await work(); return true } catch { return false } },
}
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))

function opening(): AudioCue { const cue = mockShow.cues.opening; if (cue?.type !== 'audio') throw Error('Fixture'); return cue }
const openSong = jest.fn()
/** The playlist owns the open tab in the app; this stands in for it. */
function Editor({ onClose }: { onClose: () => void }) { const [section, setSection] = useState<EditorSection>('audio'); return <SongEditor cue={opening()} show={mockShow} set={mockShow.sets[0]!} section={section} onSection={setSection} onOpenSong={openSong} onClose={onClose} /> }
function mount(onClose = jest.fn()) { return render(<I18nProvider><Editor onClose={onClose} /></I18nProvider>) }
type Screen = ReturnType<typeof mount>
function select(screen: Screen, section: 'audio' | 'playback' | 'details') { fireEvent.press(screen.getByRole('button', { name: messages.en[`use.editor.${section}`] })) }
type Label = keyof typeof messages.en
const press = (screen: Screen, key: Label) => fireEvent.press(screen.getByRole('button', { name: messages.en[key] }))
/** The box a time is typed in, beside its slider. */
const typed = (screen: Screen, key: Label) => screen.getByLabelText(messages.en['workflow.exactTiming'].replace('{name}', messages.en[key]))
const done = (screen: Screen, key: Label) => fireEvent(typed(screen, key), 'submitEditing')
function editFade(screen: Screen, value: string) { select(screen, 'playback'); press(screen, 'studio.fades'); fireEvent.changeText(typed(screen, 'editor.fadeIn'), value) }
beforeEach(() => {
  jest.clearAllMocks(); mockShow = structuredClone(sampleShow); mockApp.busy = false; mockApp.previewState = null; mockApp.library = { ...mockLibrary }
  mockLibrary.waveform.mockResolvedValue([0.1, 0.9]); mockLibrary.importVisual.mockResolvedValue(null)
  mockLibrary.updateCue.mockImplementation(async (_showId: string, cueId: string, changes: Partial<AudioCue>) => { mockShow = { ...mockShow, cues: { ...mockShow.cues, [cueId]: { ...mockShow.cues[cueId], ...changes } as AudioCue } } })
  mockApp.preview.mockResolvedValue(undefined); mockApp.stopPreview.mockResolvedValue(undefined); mockApp.pausePreview.mockResolvedValue(undefined); mockApp.resumePreview.mockResolvedValue(undefined)
  mockApp.runTask = async (work: () => Promise<unknown>) => { try { await work(); return true } catch { return false } }
})

describe('focused song settings workflow', () => {
  it('opens on Audio and exposes the selected section while keeping every setting reachable', () => {
    const screen = mount()
    expect(screen.getByRole('button', { name: messages.en['use.editor.audio'] }).props.accessibilityState.selected).toBe(true)
    expect(screen.getByRole('adjustable', { name: messages.en['editor.volume'] })).toBeTruthy()
    expect(screen.queryByRole('switch', { name: messages.en['builder.loop'] })).toBeNull()
    select(screen, 'playback')
    expect(screen.getByRole('button', { name: messages.en['use.editor.playback'] }).props.accessibilityState.selected).toBe(true)
    expect(screen.getByRole('switch', { name: messages.en['builder.loop'] })).toBeTruthy()
    select(screen, 'details')
    expect(screen.getByLabelText(messages.en['common.name'])).toBeTruthy()
    expect(screen.getByRole('switch', { name: messages.en['editor.hit'] })).toBeTruthy()
    press(screen, 'song.audience'); expect(screen.getByRole('button', { name: messages.en['editor.visual'] })).toBeTruthy()
    for (const row of ['song.cover', 'song.tags', 'editor.voice'] as const) expect(screen.getByRole('button', { name: messages.en[row] }).props.accessibilityState.expanded).toBe(false)
    expect(mockLibrary.updateCue).not.toHaveBeenCalled(); expect(mockApp.preview).not.toHaveBeenCalled(); expect(mockApp.resumePreview).not.toHaveBeenCalled()
  })

  it('saves a name, notes and a typed time when another section is opened, and never plays', async () => {
    const screen = mount(); select(screen, 'details')
    fireEvent.changeText(screen.getByLabelText(messages.en['common.name']), 'My reveal')
    fireEvent.changeText(screen.getByLabelText(messages.en['editor.notes']), 'Wait for applause')
    editFade(screen, '0.053'); select(screen, 'details')
    await waitFor(() => expect(opening()).toMatchObject({ name: 'My reveal', notes: 'Wait for applause', fadeInMs: 53 }))
    expect(mockLibrary.updateCue.mock.calls).toEqual([[mockShow.id, 'opening', { name: 'My reveal', notes: 'Wait for applause' }], [mockShow.id, 'opening', { fadeInMs: 53 }]])
    expect(screen.getByLabelText(messages.en['common.name']).props.value).toBe('My reveal')
    await waitFor(() => expect(screen.getByText(messages.en['studio.saved'])).toBeTruthy())
    expect(mockApp.preview).not.toHaveBeenCalled(); expect(mockApp.scrub).not.toHaveBeenCalled()
  })

  it('keeps an invalid time visible as a problem after switching away, never saves it, and lets it go in one press', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined)
    try {
      const close = jest.fn(); const screen = mount(close); editFade(screen, '-1'); select(screen, 'details')
      expect(screen.getByText(messages.en['song.stuckTime'])).toBeTruthy(); expect(screen.getByText(messages.en['studio.notSaved'])).toBeTruthy()
      press(screen, 'workflow.backPlaylist')
      expect(alert.mock.calls.at(-1)![2]!.some((button) => button.text === messages.en['common.retry'])).toBe(false)
      expect(close).not.toHaveBeenCalled(); expect(mockLibrary.updateCue).not.toHaveBeenCalled()
      press(screen, 'workflow.discard'); expect(screen.queryByText(messages.en['song.stuckTime'])).toBeNull(); expect(screen.getByText(messages.en['studio.saved'])).toBeTruthy()
      select(screen, 'playback'); press(screen, 'studio.fades'); expect(typed(screen, 'editor.fadeIn').props.value).toBe(String(opening().fadeInMs / 1000))
    } finally { alert.mockRestore() }
  })

  it('saves what fits beside a time that does not', async () => {
    const screen = mount(); editFade(screen, '-1'); select(screen, 'details'); fireEvent.changeText(screen.getByLabelText(messages.en['common.name']), 'My reveal'); fireEvent(screen.getByLabelText(messages.en['common.name']), 'blur')
    await waitFor(() => expect(mockLibrary.updateCue.mock.calls).toEqual([[mockShow.id, 'opening', { name: 'My reveal' }]])); expect(screen.getByText(messages.en['song.stuckTime'])).toBeTruthy()
  })

  it('preserves words after a failed save and retries them, with later corrections, from any section', async () => {
    const screen = mount(); select(screen, 'details')
    fireEvent.changeText(screen.getByLabelText(messages.en['common.name']), 'My reveal')
    fireEvent.changeText(screen.getByLabelText(messages.en['editor.notes']), 'Wait for applause')
    mockLibrary.updateCue.mockRejectedValueOnce(new Error('ENOSPC')); fireEvent(screen.getByLabelText(messages.en['editor.notes']), 'blur')
    await waitFor(() => expect(screen.getByText(messages.en['editor.savedError'])).toBeTruthy())
    expect(opening().name).not.toBe('My reveal'); expect(screen.queryByText(messages.en['studio.saved'])).toBeNull()
    expect(screen.getByLabelText(messages.en['common.name']).props.value).toBe('My reveal')
    fireEvent.changeText(screen.getByLabelText(messages.en['common.name']), 'My revised reveal')
    press(screen, 'common.retry')
    await waitFor(() => expect(screen.queryByText(messages.en['editor.savedError'])).toBeNull())
    await waitFor(() => expect(opening()).toMatchObject({ name: 'My revised reveal', notes: 'Wait for applause' }))
    expect(mockLibrary.updateCue).toHaveBeenCalledTimes(2); expect(mockApp.preview).not.toHaveBeenCalled()
  })

  it('owns a failed save locally instead of exposing a raw global retry that bypasses reconciliation', async () => {
    const globalFailures: (() => Promise<unknown>)[] = []
    mockApp.runTask = async (work: () => Promise<unknown>) => { try { await work(); return true } catch { globalFailures.push(work); return false } }
    const screen = mount(); select(screen, 'details')
    fireEvent.changeText(screen.getByLabelText(messages.en['common.name']), 'My reveal')
    mockLibrary.updateCue.mockRejectedValueOnce(new Error('SQLITE_FULL'))
    fireEvent(screen.getByLabelText(messages.en['common.name']), 'submitEditing')
    await waitFor(() => expect(screen.getByText(messages.en['editor.savedError'])).toBeTruthy())
    expect(globalFailures).toEqual([]); expect(mockApp.clearError).toHaveBeenCalledTimes(1)
    fireEvent.press(screen.getByRole('button', { name: messages.en['common.diagnostics'] }))
    expect(screen.getByText('SQLITE_FULL')).toBeTruthy()
    fireEvent.changeText(screen.getByLabelText(messages.en['common.name']), 'Revised reveal')
    press(screen, 'common.retry')
    await waitFor(() => expect(screen.queryByText(messages.en['editor.savedError'])).toBeNull())
    await waitFor(() => expect(opening().name).toBe('Revised reveal'))
  })

  it('retains the global failure fallback if a write fails after the editor unmounts', async () => {
    const globalFailures: (() => Promise<unknown>)[] = []; let reject!: (error: Error) => void
    mockApp.runTask = async (work: () => Promise<unknown>) => { try { await work(); return true } catch { globalFailures.push(work); return false } }
    mockLibrary.updateCue.mockReturnValueOnce(new Promise<void>((_resolve, fail) => { reject = fail }))
    const screen = mount()
    fireEvent(screen.getByRole('adjustable', { name: messages.en['editor.speed'] }), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } })
    screen.unmount()
    await act(async () => reject(new Error('SQLITE_FULL')))
    expect(globalFailures).toHaveLength(1); expect(mockApp.clearError).not.toHaveBeenCalled()
  })

  it('does not submit the same draft twice when typing ends twice', async () => {
    let finish!: () => void
    mockLibrary.updateCue.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve }))
    const screen = mount(); select(screen, 'details'); const name = screen.getByLabelText(messages.en['common.name'])
    fireEvent.changeText(name, 'My reveal')
    act(() => { fireEvent(screen.getByLabelText(messages.en['common.name']), 'submitEditing'); fireEvent(screen.getByLabelText(messages.en['common.name']), 'blur') })
    expect(mockLibrary.updateCue).toHaveBeenCalledTimes(1)
    await act(async () => finish())
  })

  it.each([false, true])('stops the old preview before committing a trim draft (stop failure: %s)', async (stopFails) => {
    mockApp.previewState = { type: 'PREVIEW_STATE', generation: 4, cueId: 'opening', phase: 'playing', positionMs: 1000, trimInMs: 0, trimOutMs: 78000 }
    const screen = mount(); press(screen, 'song.trim'); fireEvent.changeText(typed(screen, 'editor.trimEnd'), '5.053')
    if (stopFails) mockApp.stopPreview.mockRejectedValueOnce(new Error('STOP_FAILED'))
    done(screen, 'editor.trimEnd')
    await waitFor(() => expect(mockApp.stopPreview).toHaveBeenCalledTimes(1))
    if (stopFails) {
      await waitFor(() => expect(screen.getByText(messages.en['editor.savedError'])).toBeTruthy())
      expect(mockLibrary.updateCue).not.toHaveBeenCalled()
      expect(typed(screen, 'editor.trimEnd').props.value).toBe('5.053')
      expect(screen.getByRole('button', { name: messages.en['common.retry'] })).toBeEnabled()
    } else {
      await waitFor(() => expect(mockLibrary.updateCue).toHaveBeenCalledWith(mockShow.id, 'opening', expect.objectContaining({ trimOutMs: 5053 })))
      expect(mockApp.stopPreview.mock.invocationCallOrder[0]).toBeLessThan(mockLibrary.updateCue.mock.invocationCallOrder[0]!)
    }
    expect(mockApp.preview).not.toHaveBeenCalled(); expect(mockApp.resumePreview).not.toHaveBeenCalled()
  })

  const trimActions = [
    ['slider', 'trimInMs', 100], ['field', 'trimOutMs', 5053], ['mark start', 'trimInMs', 5000], ['mark end', 'trimOutMs', 5000],
  ] as const
  function changeTrim(screen: Screen, action: typeof trimActions[number][0]) {
    if (action === 'slider') {
      press(screen, 'song.trim'); fireEvent(screen.getByRole('adjustable', { name: messages.en['editor.trimStart'] }), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } })
    } else if (action === 'field') { press(screen, 'song.trim'); fireEvent.changeText(typed(screen, 'editor.trimEnd'), '5.053'); done(screen, 'editor.trimEnd') }
    else press(screen, action === 'mark start' ? 'studio.markStart' : 'studio.markEnd')
  }
  it.each(trimActions)('waits for confirmed preview stop before a %s trim write', async (action, key, value) => {
    mockApp.previewState = { type: 'PREVIEW_STATE', generation: 4, cueId: 'opening', phase: 'playing', positionMs: 5000, trimInMs: 0, trimOutMs: 78000 }
    let finish!: () => void
    mockApp.stopPreview.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve }))
    const screen = mount(); changeTrim(screen, action)
    await waitFor(() => expect(mockApp.stopPreview).toHaveBeenCalledTimes(1))
    expect(mockLibrary.updateCue).not.toHaveBeenCalled()
    expect(screen.getByText(messages.en['studio.saving'])).toBeTruthy()
    await act(async () => finish())
    expect(mockLibrary.updateCue).toHaveBeenCalledWith(mockShow.id, 'opening', { [key]: value })
    expect(mockApp.preview).not.toHaveBeenCalled(); expect(mockApp.resumePreview).not.toHaveBeenCalled()
  })
  it.each(trimActions)('retains the desired %s trim after stop failure and retries exactly that', async (action, key, value) => {
    mockApp.previewState = { type: 'PREVIEW_STATE', generation: 4, cueId: 'opening', phase: 'playing', positionMs: 5000, trimInMs: 0, trimOutMs: 78000 }
    const close = jest.fn(); const screen = mount(close); mockApp.stopPreview.mockRejectedValueOnce(new Error('STOP_FAILED'))
    changeTrim(screen, action)
    await waitFor(() => expect(screen.getByText(messages.en['editor.savedError'])).toBeTruthy())
    expect(mockLibrary.updateCue).not.toHaveBeenCalled(); expect(screen.getAllByText(messages.en['studio.notSaved']).length).toBeGreaterThan(0)
    if (action.startsWith('mark')) press(screen, 'song.trim')
    expect(typed(screen, key === 'trimInMs' ? 'editor.trimStart' : 'editor.trimEnd').props.value).toBe({ 100: '0:00.1', 5053: '5.053', 5000: '0:05' }[value])
    press(screen, 'common.retry')
    await waitFor(() => expect(mockLibrary.updateCue.mock.calls).toEqual([[mockShow.id, 'opening', { [key]: value }]]))
    await waitFor(() => expect(screen.getByText(messages.en['studio.saved'])).toBeTruthy())
    expect(mockApp.preview).not.toHaveBeenCalled(); expect(mockApp.resumePreview).not.toHaveBeenCalled()
  })
  it('does not commit a pending trim after its editor unmounts', async () => {
    let finish!: () => void
    mockApp.stopPreview.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve }))
    const screen = mount(); changeTrim(screen, 'field'); screen.unmount()
    await act(async () => finish())
    expect(mockLibrary.updateCue).not.toHaveBeenCalled()
  })
  it('ignores an older trim callback after a newer trim is confirmed', async () => {
    const finishes: (() => void)[] = []
    mockApp.stopPreview.mockImplementation(() => new Promise<void>((resolve) => { finishes.push(resolve) }))
    const screen = mount(); press(screen, 'song.trim')
    fireEvent.changeText(typed(screen, 'editor.trimStart'), '1'); done(screen, 'editor.trimStart'); fireEvent.changeText(typed(screen, 'editor.trimStart'), '2'); done(screen, 'editor.trimStart')
    await act(async () => finishes[1]!())
    await act(async () => finishes[0]!())
    expect(mockLibrary.updateCue.mock.calls).toEqual([[mockShow.id, 'opening', { trimInMs: 2000 }]])
    mockApp.stopPreview.mockResolvedValue(undefined)
  })
  it('keeps both ends when they are cut faster than the audition can stop', async () => {
    const finishes: (() => void)[] = []
    mockApp.stopPreview.mockImplementation(() => new Promise<void>((resolve) => { finishes.push(resolve) }))
    const screen = mount(); press(screen, 'song.trim')
    fireEvent.changeText(typed(screen, 'editor.trimStart'), '1'); done(screen, 'editor.trimStart'); fireEvent.changeText(typed(screen, 'editor.trimEnd'), '1:10'); done(screen, 'editor.trimEnd')
    await act(async () => finishes[1]!())
    await act(async () => finishes[0]!())
    expect(mockLibrary.updateCue.mock.calls).toEqual([[mockShow.id, 'opening', { trimInMs: 1000, trimOutMs: 70000 }]])
    expect(screen.getByText(messages.en['studio.saved'])).toBeTruthy()
    mockApp.stopPreview.mockResolvedValue(undefined)
  })
  it('does not invalidate a pending trim when a newer volume setting is saved', async () => {
    let finish!: () => void
    mockApp.stopPreview.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve }))
    const screen = mount(); press(screen, 'song.trim')
    const start = screen.getByRole('adjustable', { name: messages.en['editor.trimStart'] }).props.onAccessibilityAction
    const volume = screen.getByRole('adjustable', { name: messages.en['editor.volume'] }).props.onAccessibilityAction
    const gainDb = opening().gainDb + 0.5
    act(() => { start({ nativeEvent: { actionName: 'increment' } }); volume({ nativeEvent: { actionName: 'increment' } }) })
    await waitFor(() => expect(mockLibrary.updateCue).toHaveBeenCalledWith(mockShow.id, 'opening', { gainDb }))
    await act(async () => finish())
    expect(mockLibrary.updateCue.mock.calls).toEqual([[mockShow.id, 'opening', { gainDb }], [mockShow.id, 'opening', { trimInMs: 100 }]])
  })
  it.each([false, true])('replaces a typed start with the marked one and keeps a typed end that does not fit yet (stop failure: %s)', async (stopFails) => {
    mockApp.previewState = { type: 'PREVIEW_STATE', generation: 4, cueId: 'opening', phase: 'playing', positionMs: 2000, trimInMs: 0, trimOutMs: 78000 }
    const screen = mount(); press(screen, 'song.trim')
    fireEvent.changeText(typed(screen, 'editor.trimStart'), '1'); fireEvent.changeText(typed(screen, 'editor.trimEnd'), '1.5')
    if (stopFails) mockApp.stopPreview.mockRejectedValueOnce(new Error('STOP_FAILED'))
    press(screen, 'studio.markStart')
    if (stopFails) {
      await waitFor(() => expect(screen.getByText(messages.en['editor.savedError'])).toBeTruthy()); expect(mockLibrary.updateCue).not.toHaveBeenCalled()
      expect(typed(screen, 'editor.trimEnd').props.value).toBe('1.5'); fireEvent.changeText(typed(screen, 'editor.trimEnd'), '1:15.053'); press(screen, 'common.retry')
      await waitFor(() => expect(mockLibrary.updateCue.mock.calls).toEqual([[mockShow.id, 'opening', { trimInMs: 2000, trimOutMs: 75053 }]]))
    } else {
      await waitFor(() => expect(mockLibrary.updateCue).toHaveBeenCalledWith(mockShow.id, 'opening', { trimInMs: 2000 }))
      expect(typed(screen, 'editor.trimEnd').props.value).toBe('1.5'); fireEvent.changeText(typed(screen, 'editor.trimEnd'), '1:15.053'); done(screen, 'editor.trimEnd')
      await waitFor(() => expect(mockLibrary.updateCue).toHaveBeenLastCalledWith(mockShow.id, 'opening', { trimOutMs: 75053 }))
    }
    await waitFor(() => expect(typed(screen, 'editor.trimStart').props.value).toBe('0:02')); expect(opening()).toMatchObject({ trimInMs: 2000, trimOutMs: 75053 })
  })

  it.each(['empty name', 'invalid timing'] as const)('retries a failed speed setting without committing or losing an unrelated %s draft', async (draftKind) => {
    const screen = mount()
    if (draftKind === 'empty name') { select(screen, 'details'); fireEvent.changeText(screen.getByLabelText(messages.en['common.name']), '') }
    else editFade(screen, '-1')
    select(screen, 'audio'); mockLibrary.updateCue.mockRejectedValueOnce(new Error('ENOSPC'))
    fireEvent(screen.getByRole('adjustable', { name: messages.en['editor.speed'] }), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } })
    await waitFor(() => expect(screen.getByText(messages.en['editor.savedError'])).toBeTruthy())
    expect(screen.getByRole('adjustable', { name: messages.en['editor.speed'] }).props.accessibilityValue.now).toBe(1)
    press(screen, 'common.retry')
    await waitFor(() => expect(screen.queryByText(messages.en['editor.savedError'])).toBeNull())
    await waitFor(() => expect(opening().playbackRate).toBe(1.05))
    expect(mockLibrary.updateCue.mock.calls).toEqual([
      [mockShow.id, 'opening', { playbackRate: 1.05 }],
      [mockShow.id, 'opening', { playbackRate: 1.05 }],
    ])
    if (draftKind === 'empty name') { select(screen, 'details'); expect(screen.getByLabelText(messages.en['common.name']).props.value).toBe(''); expect(screen.getAllByText(messages.en['song.nameNeeded']).length).toBeGreaterThan(0) }
    else expect(screen.getByText(messages.en['song.stuckTime'])).toBeTruthy()
    expect(mockApp.preview).not.toHaveBeenCalled()
  })

  it.each(['audio', 'playback', 'details'] as const)('keeps paused preview controls available in %s without resuming on section selection', async (section) => {
    mockApp.previewState = { type: 'PREVIEW_STATE', generation: 4, cueId: 'opening', phase: 'paused', positionMs: 1000, trimInMs: 0, trimOutMs: 78000 }
    const screen = mount(); select(screen, section)
    expect(screen.getByRole('button', { name: messages.en['song.play'] })).toBeTruthy()
    expect(mockApp.resumePreview).not.toHaveBeenCalled(); expect(mockApp.preview).not.toHaveBeenCalled()
    fireEvent.press(screen.getByRole('button', { name: messages.en['song.stop'] }))
    await waitFor(() => expect(mockApp.stopPreview).toHaveBeenCalledTimes(1))
  })

  it('shows a new choice at once and says it is still being saved', async () => {
    mockShow = { ...mockShow, cues: { ...mockShow.cues, opening: { ...opening(), endBehavior: 'stopAndReadyNext' } } }
    let finish!: () => void
    mockLibrary.updateCue.mockImplementationOnce((_showId: string, cueId: string, changes: Partial<AudioCue>) => new Promise<void>((resolve) => { finish = () => { mockShow = { ...mockShow, cues: { ...mockShow.cues, [cueId]: { ...mockShow.cues[cueId], ...changes } as AudioCue } }; resolve() } }))
    const screen = mount(); select(screen, 'playback')
    fireEvent(screen.getByRole('switch', { name: messages.en['builder.loop'] }), 'valueChange', true)
    expect(screen.getByRole('switch', { name: messages.en['builder.loop'] }).props.value).toBe(true); expect(screen.getByText(messages.en['studio.saving'])).toBeTruthy(); expect(screen.queryByText(messages.en['studio.saved'])).toBeNull()
    expect(screen.getByRole('switch', { name: messages.en['builder.loop'] })).toBeEnabled()
    await act(async () => finish())
    expect(screen.getByText(messages.en['studio.saved'])).toBeTruthy()
  })

  it('explains independent Hit behavior and offers no transition into the first main song', () => {
    mockShow = { ...mockShow, cues: { ...mockShow.cues, opening: { ...opening(), endBehavior: 'loop', autoPlay: true, crossfadeEnabled: true } }, sets: [{ ...mockShow.sets[0]!, transportMode: 'oms', cueOrder: ['bed'], hitCueIds: ['opening'] }] }
    const screen = mount(); expect(screen.getByText(messages.en['song.hitPlace'].replace('{number}', '1').replace('{count}', '1'))).toBeTruthy()
    select(screen, 'playback'); expect(screen.getByText(messages.en['use.editor.hitLoopEnd'])).toBeTruthy()
    expect(screen.getByText(messages.en['use.editor.hitPlaybackHelp'])).toBeTruthy()
    expect(screen.queryByText(messages.en['transition.next'])).toBeNull(); expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect(screen.queryByRole('switch', { name: messages.en['editor.autoplay'] })).toBeNull()
    expect(mockLibrary.updateCue).not.toHaveBeenCalled()
  })

  it('asks before a Hit-only song is removed with a name that cannot be saved, and supports an explicit discard', async () => {
    mockShow = { ...mockShow, sets: [{ ...mockShow.sets[0]!, cueOrder: ['bed'], hitCueIds: ['opening'] }] }
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined)
    try {
      const screen = mount(); select(screen, 'details'); const before = opening().name
      fireEvent.changeText(screen.getByLabelText(messages.en['common.name']), ' ')
      fireEvent(screen.getByRole('switch', { name: messages.en['editor.hit'] }), 'valueChange', false)
      expect(alert).toHaveBeenCalledWith(messages.en['song.stuckTitle'], messages.en['song.nameNeeded'], expect.any(Array))
      expect(mockLibrary.saveShow).not.toHaveBeenCalled(); expect(screen.getByLabelText(messages.en['common.name']).props.value).toBe(' ')
      await act(async () => alert.mock.calls.at(-1)![2]!.find((button) => button.style === 'destructive')!.onPress?.())
      await waitFor(() => expect(mockLibrary.saveShow).toHaveBeenCalledTimes(1))
      expect(mockLibrary.saveShow.mock.calls[0]![0].sets[0].hitCueIds).toEqual([]); expect(opening().name).toBe(before)
      expect(mockLibrary.updateCue).not.toHaveBeenCalled()
      expect(mockApp.stopPreview.mock.invocationCallOrder[0]).toBeLessThan(mockLibrary.saveShow.mock.invocationCallOrder[0]!)
    } finally { alert.mockRestore() }
  })

  it('retains Hit-only drafts and membership when Save before removal fails', async () => {
    mockShow = { ...mockShow, sets: [{ ...mockShow.sets[0]!, cueOrder: ['bed'], hitCueIds: ['opening'] }] }
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined)
    try {
      const screen = mount(); select(screen, 'details')
      fireEvent.changeText(screen.getByLabelText(messages.en['common.name']), 'Unfinished reveal')
      mockLibrary.updateCue.mockRejectedValueOnce(new Error('ENOSPC'))
      fireEvent(screen.getByRole('switch', { name: messages.en['editor.hit'] }), 'valueChange', false)
      await waitFor(() => expect(mockLibrary.updateCue).toHaveBeenCalledTimes(1)); await waitFor(() => expect(screen.getByText(messages.en['editor.savedError'])).toBeTruthy()); expect(alert).not.toHaveBeenCalled()
      expect(mockLibrary.saveShow).not.toHaveBeenCalled()
      expect(screen.getByLabelText(messages.en['common.name']).props.value).toBe('Unfinished reveal')
      expect(mockShow.sets[0]!.hitCueIds).toContain('opening')
      expect(mockApp.stopPreview).not.toHaveBeenCalled()
      fireEvent.press(screen.getByRole('button', { name: messages.en['common.retry'] }))
      await waitFor(() => expect(mockLibrary.saveShow).toHaveBeenCalledTimes(1))
      expect(opening().name).toBe('Unfinished reveal')
      expect(mockLibrary.saveShow.mock.calls[0]![0].sets[0].hitCueIds).toEqual([])
    } finally { alert.mockRestore() }
  })
})
