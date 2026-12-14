import type { AudioEngine, EngineCommand, EngineEvent, NativeRunState, PrepareOptions, SessionPurpose } from '../../src/audio'
import { sampleControllerProfiles, sampleShow, type RunSnapshot, type Show } from '../../src/domain'
import { ShowSession } from '../../src/runtime'
import { armablePlace, validResumePoint } from '../../src/runtime/show-session'
import { canGetReadyAgain, getReadyLabel, goContinuesAt } from '../../src/ui/resume-place'
import { normalizeQuietMode } from '../../src/platform/quiet-mode'

jest.mock('../../modules/show-audio', () => ({ __esModule: true, default: { getQuietMode: jest.fn() } }))

const oms: Show = { ...sampleShow, schemaVersion: 2, sets: sampleShow.sets.map((set) => ({ ...set, transportMode: 'oms' })) }
const legacy: Show = sampleShow
const order = sampleShow.sets[0]!.cueOrder
class Engine implements AudioEngine {
  private readonly listeners = new Set<(event: EngineEvent) => void>()
  nativeState!: NativeRunState
  readonly dispatch = jest.fn<Promise<void>, [EngineCommand]>().mockResolvedValue(undefined)
  readonly dispatchUrgent = jest.fn<Promise<void>, [EngineCommand]>().mockResolvedValue(undefined)
  readonly shutdown = jest.fn<Promise<void>, []>().mockResolvedValue(undefined)
  readonly prepare = jest.fn(async (snapshot: RunSnapshot, purpose?: SessionPurpose, options?: PrepareOptions) => {
    const index = Math.max(0, options?.resumePoint ? snapshot.cueOrder.indexOf(options.resumePoint.cueId) : 0)
    this.nativeState = { type: 'RUN_STATE', generation: (this.nativeState?.generation ?? 0) + 1, transportMode: snapshot.transportMode ?? 'legacyCueStack', sessionPurpose: purpose ?? 'performance',
      showId: snapshot.showId, setId: snapshot.setId, revisionId: snapshot.revisionId, phase: 'ready', selectedCueId: snapshot.cueOrder[index] ?? '', currentCueId: '',
      nextCueId: snapshot.cueOrder[index + 1] ?? '', currentCueIndex: -1, nextCueIndex: index + 1, activeVoiceCount: 0, countdownRemainingMs: 0, resumePoint: options?.resumePoint ?? null }
  })
  readonly getState = jest.fn(async () => this.nativeState)
  subscribe(listener: (event: EngineEvent) => void) { this.listeners.add(listener); return { remove: () => this.listeners.delete(listener) } }
  emit(event: EngineEvent) { this.listeners.forEach((listener) => listener(event)) }
}
const own = (show: Show, generation: number) => ({ generation, showId: show.id, setId: 'set-main', revisionId: show.revisionId })
async function running(show = oms, purpose: SessionPurpose = 'performance') {
  const engine = new Engine(); const session = new ShowSession({ engine })
  await session.prepareShow(show, 'set-main', sampleControllerProfiles, purpose)
  engine.emit({ ...engine.nativeState, ...own(show, 1), phase: 'playing', currentCueId: order[0]!, currentCueIndex: 0, activeVoiceCount: 1, resumePoint: null })
  engine.emit({ type: 'PROGRESS', cueId: order[0]!, positionMs: 42_000, durationMs: 78_000, ...own(show, 1) })
  return { engine, session }
}
function call(engine: Engine, show = oms, positionMs: number | null = 42_300) {
  engine.emit({ type: 'INTERRUPTION', reason: 'phone_call', ...own(show, 2) })
  if (positionMs !== null) engine.emit({ ...engine.nativeState, ...own(show, 2), phase: 'interrupted', currentCueId: '', activeVoiceCount: 0, resumePoint: { cueId: order[0]!, positionMs, durationMs: 78_000 } })
}

describe('getting the same run ready after a call', () => {
  it.each([['song playlist', oms], ['cue stack', legacy]] as const)('keeps the exact native place in a %s and never starts sound by itself', async (_name, show) => {
    const { engine, session } = await running(show)
    call(engine, show)
    expect(session.getState()).toMatchObject({ phase: 'interrupted', resumePoint: { cueId: order[0], positionMs: 42_300 } })
    expect(session.go()).toBeNull()
    const snapshot = session.getState().snapshot
    await expect(session.recoverShow()).resolves.toMatchObject({ ok: true, nativePrepared: true })
    expect(engine.prepare).toHaveBeenLastCalledWith(snapshot, 'performance', { resumePoint: { cueId: order[0], positionMs: 42_300, durationMs: 78_000 } })
    expect(session.getState()).toMatchObject({ phase: 'ready', selectedCueId: order[0] })
    expect(goContinuesAt(session.getState(), order[0]!)).toBe('0:42')
    expect(goContinuesAt(session.getState(), order[1]!)).toBeNull()
    expect(engine.shutdown).not.toHaveBeenCalled()
    expect(engine.dispatch).not.toHaveBeenCalled()
    expect(session.go()).not.toBeNull()
  })

  it('arms a new owner at the chosen place after the app was killed, and waits for GO', async () => {
    const engine = new Engine(); const session = new ShowSession({ engine }); const place = { cueId: order[0]!, positionMs: 42_300, durationMs: 78_000 }
    await expect(session.prepareShow(oms, 'set-main', sampleControllerProfiles, 'performance', place)).resolves.toMatchObject({ ok: true, nativePrepared: true })
    expect(engine.prepare).toHaveBeenLastCalledWith(expect.anything(), 'performance', { resumePoint: place })
    expect(goContinuesAt(session.getState(), order[0]!)).toBe('0:42'); expect(session.currentPlace()).toEqual(place)
    expect(engine.dispatch).not.toHaveBeenCalled()
  })

  it('arms the next song when the app was killed in the last half second of a song', async () => {
    const engine = new Engine(); const session = new ShowSession({ engine }); const place = { cueId: order[0]!, positionMs: 77_700, durationMs: 78_000 }
    await session.prepareShow(oms, 'set-main', sampleControllerProfiles, 'performance', place)
    expect(engine.prepare).toHaveBeenLastCalledWith(expect.anything(), 'performance', { resumePoint: { cueId: order[1], positionMs: null, durationMs: null } })
    expect(engine.dispatch).not.toHaveBeenCalled()
  })

  it('replays an older cue-stack song from its beginning even when its place was kept', async () => {
    const { engine, session } = await running(legacy); call(engine, legacy)
    await session.recoverShow()
    engine.emit({ ...engine.nativeState, ...own(legacy, 3), phase: 'ready', currentCueId: order[0]!, currentCueIndex: 0, nextCueIndex: 0 })
    session.replay()
    expect(engine.dispatch).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'TRIGGER_CUE', cueId: order[0], fromStart: true }))
  })

  it('falls back to the last observed position when the native owner could not report one', async () => {
    const { engine, session } = await running()
    call(engine, oms, null)
    expect(session.getState().resumePoint).toMatchObject({ cueId: order[0], positionMs: 42_000 })
    expect(getReadyLabel(session.getState(), 'Get ready')).toBe(`Get ready · 0:42 · ${sampleShow.cues[order[0]!]!.name}`)
  })

  it('stays safely stopped at its place while the call is still active, then succeeds on another press', async () => {
    const { engine, session } = await running()
    call(engine)
    engine.prepare.mockRejectedValueOnce(Object.assign(new Error('A call is active'), { code: 'AUDIO_INTERRUPTED' }))
    const refused = await session.recoverShow()
    expect(refused).toMatchObject({ ok: false }); expect(!refused.ok && refused.detail).toContain('AUDIO_INTERRUPTED')
    expect(session.getState()).toMatchObject({ phase: 'interrupted', resumePoint: { cueId: order[0], positionMs: 42_300 } })
    expect(session.go()).toBeNull(); expect(canGetReadyAgain(session.getState())).toBe(true)
    await expect(session.recoverShow()).resolves.toMatchObject({ ok: true })
    expect(engine.prepare.mock.calls.at(-1)?.[2]?.resumePoint?.positionMs).toBe(42_300)
  })

  it('can deliberately start the interrupted song from its beginning', async () => {
    const { engine, session } = await running(); call(engine)
    await session.recoverShow(true)
    expect(engine.prepare.mock.calls.at(-1)?.[2]).toEqual({ resumePoint: { cueId: order[0], positionMs: null, durationMs: 78_000 } })
    expect(goContinuesAt(session.getState(), order[0]!)).toBeNull()
  })

  it('replaces a faulted native owner before preparing and keeps rehearsal a rehearsal', async () => {
    const { engine, session } = await running(oms, 'rehearsal')
    engine.emit({ type: 'FAULT', code: 'DECODER', message: 'lost', ...own(oms, 2) })
    expect(session.getState().phase).toBe('fault')
    await expect(session.recoverShow()).resolves.toMatchObject({ ok: true })
    expect(engine.shutdown.mock.invocationCallOrder[0]).toBeLessThan(engine.prepare.mock.invocationCallOrder.at(-1)!)
    expect(engine.prepare.mock.calls.at(-1)?.[1]).toBe('rehearsal')
  })

  it('does not reuse an owner whose silent shutdown failed', async () => {
    const { engine, session } = await running()
    engine.emit({ type: 'FAULT', code: 'DECODER', message: 'lost', ...own(oms, 2) })
    engine.shutdown.mockRejectedValueOnce(new Error('still bound'))
    await expect(session.recoverShow()).resolves.toMatchObject({ ok: false })
    expect(engine.prepare).toHaveBeenCalledTimes(1); expect(session.getState().phase).toBe('fault')
  })

  it('a second call during recovery keeps the run stopped', async () => {
    const { engine, session } = await running(); call(engine)
    engine.prepare.mockImplementationOnce(async () => { engine.emit({ type: 'INTERRUPTION', reason: 'phone_call', ...own(oms, 3) }) })
    await expect(session.recoverShow()).resolves.toMatchObject({ ok: false })
    expect(session.getState()).toMatchObject({ phase: 'interrupted', resumePoint: { positionMs: 42_300 } })
    expect(session.go()).toBeNull()
  })

  it('refuses when nothing was interrupted', async () => {
    const { engine, session } = await running()
    await expect(session.recoverShow()).resolves.toMatchObject({ ok: false })
    expect(engine.prepare).toHaveBeenCalledTimes(1)
  })
})

it('accepts only a possible place inside the prepared run', async () => {
  const { session } = await running(); const snapshot = session.getState().snapshot!
  expect(validResumePoint({ cueId: 'missing', positionMs: 4 }, snapshot)).toBeNull()
  expect(validResumePoint({ cueId: order[0], positionMs: 90_000, durationMs: 78_000 }, snapshot)).toEqual({ cueId: order[0], positionMs: null, durationMs: 78_000 })
  expect(validResumePoint({ cueId: order[0], positionMs: Number.NaN, durationMs: -1 }, snapshot)).toEqual({ cueId: order[0], positionMs: null, durationMs: null })
})

it('moves only a non-looping song tail to the next song', async () => {
  const { session } = await running(); const snapshot = session.getState().snapshot!; const last = order.at(-1)!
  expect(armablePlace({ cueId: order[0]!, positionMs: 77_400, durationMs: 78_000 }, snapshot)).toEqual({ cueId: order[0], positionMs: 77_400, durationMs: 78_000 })
  expect(armablePlace({ cueId: order[0]!, positionMs: 77_600, durationMs: 78_000 }, snapshot)).toEqual({ cueId: order[1], positionMs: null, durationMs: null })
  expect(armablePlace({ cueId: last, positionMs: 999, durationMs: 1_000 }, snapshot)).toEqual({ cueId: last, positionMs: 999, durationMs: 1_000 })
  const looping = { ...snapshot, cues: { ...snapshot.cues, [order[0]!]: { ...snapshot.cues[order[0]!]!, endBehavior: 'loop' } } } as RunSnapshot
  expect(armablePlace({ cueId: order[0]!, positionMs: 77_900, durationMs: 78_000 }, looping)?.cueId).toBe(order[0])
  expect(armablePlace(null, snapshot)).toBeNull()
})

it('never reports unknown or impossible Do Not Disturb states as working', () => {
  expect(normalizeQuietMode(undefined)).toBeNull()
  expect(normalizeQuietMode({ platform: 'ios', supported: true, accessGranted: true, active: true })).toEqual({ platform: 'ios', supported: false, accessGranted: false, ruleEnabled: null, active: false })
  expect(normalizeQuietMode({ platform: 'android', supported: true, accessGranted: false, ruleEnabled: true, active: true })).toMatchObject({ accessGranted: false, ruleEnabled: null, active: false })
  expect(normalizeQuietMode({ platform: 'android', supported: true, accessGranted: true, ruleEnabled: false, active: false })).toMatchObject({ accessGranted: true, ruleEnabled: false })
})
