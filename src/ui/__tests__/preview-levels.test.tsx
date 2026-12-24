import { act, render } from '@testing-library/react-native'
import { useEffect } from 'react'
import type { EngineEvent } from '../../audio/contracts'
import { sampleShow, type AudioCue } from '../../domain'
import { I18nProvider } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS, type LibrarySnapshot } from '../../library/types'
import { setCriticalSessionActive } from '../../runtime'
import { AppProvider, useApp } from '../AppProvider'

const mockSnapshot: LibrarySnapshot = { status: 'ready', saving: false, shows: [sampleShow], selectedShowId: sampleShow.id, selectedSetId: sampleShow.sets[0]!.id, controllerProfiles: [], settings: DEFAULT_LIBRARY_SETTINGS }
const mockNative: Record<string, any> = {
  availability: () => ({ available: true }), addListener: (listener: (event: EngineEvent) => void) => { emit = listener; return { remove: () => undefined } },
  previewCue: jest.fn(), seekPreview: jest.fn(), pausePreview: jest.fn(), resumePreview: jest.fn(), stopPreview: jest.fn(),
}
let emit: (event: EngineEvent) => void = () => undefined
jest.mock('../../library', () => ({ createLibraryStore: () => ({ getSnapshot: () => mockSnapshot, subscribe: () => () => undefined, initialize: async () => undefined, clearError: () => undefined }) }))
jest.mock('../../audio', () => ({ ...jest.requireActual('../../audio'), resolveNativeAudioEngine: () => ({ available: false, reason: 'No native audio in this test' }) }))
jest.mock('../../../modules/show-audio', () => ({ __esModule: true, get default() { return mockNative } }))
jest.mock('../../../modules/show-controller', () => ({ __esModule: true, default: { isAvailable: () => false } }))
jest.mock('../../../modules/show-voice', () => ({ VoiceNative: { getStatus: async () => ({ available: false }), subscribe: () => ({ remove: () => undefined }), disarm: async () => undefined } }))
jest.mock('../../music/downloads', () => ({ MusicDownloads: { recover: async () => undefined } }))

const cue = sampleShow.cues.opening as AudioCue
let app: ReturnType<typeof useApp>; let renders = 0
function Probe() { const value = useApp(); useEffect(() => { app = value; renders += 1 }, [value]); return null }
const state = (generation: number, positionMs: number, phase: 'playing' | 'paused' | 'stopped' = 'playing') => ({ type: 'PREVIEW_STATE' as const, generation, cueId: cue.id, phase, positionMs, trimInMs: 0, trimOutMs: 78000 })
const flush = () => act(async () => { for (let turn = 0; turn < 12; turn++) await Promise.resolve() })
const started = () => mockNative.previewCue.mock.calls.map(([played, position, paused]: [AudioCue, number, boolean]) => [played.gainDb, position, paused])
beforeEach(async () => {
  jest.useFakeTimers(); jest.clearAllMocks(); setCriticalSessionActive(false); delete mockNative.setPreviewLevels
  for (const call of ['previewCue', 'seekPreview', 'pausePreview', 'resumePreview', 'stopPreview']) mockNative[call].mockResolvedValue(undefined)
  render(<I18nProvider><AppProvider><Probe /></AppProvider></I18nProvider>); await flush()
  await act(async () => { await app.preview(cue, 1500); emit(state(3, 1600)) })
})
afterEach(() => { jest.useRealTimers() })

describe('volume and speed while listening', () => {
  it('changes the playing sound itself, sends the last value, and later seeks without starting again', async () => {
    let answer!: (followed: boolean) => void; mockNative.setPreviewLevels = jest.fn().mockImplementationOnce(() => new Promise((resolve) => { answer = resolve })).mockResolvedValue(true)
    act(() => { app.setPreviewLevels(cue.id, { gainDb: -10, playbackRate: 1 }) }); await flush()
    act(() => { for (const gainDb of [-9, -8, -7]) app.setPreviewLevels(cue.id, { gainDb, playbackRate: 1.5 }) })
    await act(async () => { answer(true) }); await flush()
    expect(mockNative.setPreviewLevels.mock.calls).toEqual([[{ gainDb: -10, playbackRate: 1 }], [{ gainDb: -7, playbackRate: 1.5 }]])
    await act(async () => { await app.scrub({ ...cue, name: 'Renamed meanwhile', gainDb: -7, playbackRate: 1.5 }, 9000, false) })
    expect(mockNative.previewCue).toHaveBeenCalledTimes(1); expect(mockNative.seekPreview).toHaveBeenCalledWith(9000)
  })
  it.each(['missing', 'refusing'] as const)('starts the sound again in place when the native call is %s, four times a second at most and always ending on the last value', async (kind) => {
    if (kind === 'refusing') mockNative.setPreviewLevels = jest.fn().mockResolvedValue(false)
    const gains = Array.from({ length: 50 }, (_, step) => -20 + step / 2)
    for (const [step, gainDb] of gains.entries()) { act(() => { app.setPreviewLevels(cue.id, { gainDb, playbackRate: 1 }); emit(state(100, 2000 + step * 20)) }); await flush(); act(() => { jest.advanceTimersByTime(20) }); await flush() }
    act(() => { jest.advanceTimersByTime(300) }); await flush()
    const restarts = started().slice(1); expect(restarts.length).toBeGreaterThan(1); expect(restarts.length).toBeLessThanOrEqual(6)
    expect(restarts.at(-1)![0]).toBe(gains.at(-1)); expect(restarts.at(-1)![1]).toBeGreaterThanOrEqual(2000); expect(restarts.at(-1)![2]).toBe(false)
  })
  it('keeps a paused song paused and in its place, and keeps the page from showing a stop in between', async () => {
    await act(async () => { emit(state(3, 4200, 'paused')) }); let resolve!: () => void; mockNative.previewCue.mockImplementationOnce(() => new Promise<void>((done) => { resolve = done }))
    act(() => { app.setPreviewLevels(cue.id, { gainDb: -12, playbackRate: 1 }) }); await flush()
    expect(started().at(-1)).toEqual([-12, 4200, true]); expect(app.previewState?.phase).toBe('paused'); expect(app.previewPosition.get()).toBe(4200)
    await act(async () => { resolve() }); expect(mockNative.resumePreview).not.toHaveBeenCalled()
  })
  it('does nothing for another song, after the end, after Stop, or in a live show', async () => {
    mockNative.setPreviewLevels = jest.fn().mockResolvedValue(true); const levels = { gainDb: -10, playbackRate: 1 }
    act(() => { app.setPreviewLevels('bed', levels); app.setPreviewLevels(cue.id, { gainDb: cue.gainDb, playbackRate: 1 }) }); await flush()
    act(() => { setCriticalSessionActive(true); app.setPreviewLevels(cue.id, levels); setCriticalSessionActive(false) }); await flush()
    act(() => { emit(state(3, 0, 'stopped')); app.setPreviewLevels(cue.id, levels) }); await flush()
    await act(async () => { await app.preview(cue, 0); await app.stopPreview(); app.setPreviewLevels(cue.id, levels) }); await flush()
    expect(mockNative.setPreviewLevels).not.toHaveBeenCalled(); expect(mockNative.previewCue).toHaveBeenCalledTimes(2)
  })
  it('does not start a stopped song again when Stop comes between two values', async () => {
    act(() => { app.setPreviewLevels(cue.id, { gainDb: -10, playbackRate: 1 }) }); await flush(); expect(mockNative.previewCue).toHaveBeenCalledTimes(2)
    act(() => { app.setPreviewLevels(cue.id, { gainDb: -8, playbackRate: 1 }) }); await flush(); await act(async () => { await app.stopPreview() })
    act(() => { jest.advanceTimersByTime(1000) }); await flush(); expect(mockNative.previewCue).toHaveBeenCalledTimes(2); expect(app.previewState).toBeNull()
  })
  it('shows a stop when the sound cannot start again', async () => {
    mockNative.previewCue.mockRejectedValueOnce(new Error('decode')); act(() => { app.setPreviewLevels(cue.id, { gainDb: -10, playbackRate: 1 }) }); await flush()
    expect(app.previewState).toBeNull(); expect(app.previewPosition.get()).toBeNull()
  })
  it('moves the running place without redrawing everything that reads the app', async () => {
    const heard: (number | null)[] = []; const unsubscribe = app.previewPosition.subscribe(() => heard.push(app.previewPosition.get())); const before = renders
    await act(async () => { for (let tick = 1; tick <= 10; tick++) emit(state(3, 1600 + tick * 100)) })
    expect(heard).toHaveLength(10); expect(heard.at(-1)).toBe(2600); expect(renders).toBe(before); expect(app.previewState?.phase).toBe('playing')
    await act(async () => { emit(state(3, 2700, 'paused')) }); expect(app.previewState?.phase).toBe('paused'); unsubscribe()
  })
})
