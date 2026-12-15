import type { ResumePoint } from '../../src/audio'
import { sampleShow } from '../../src/domain'
import type { RunSnapshot } from '../../src/domain'
import { armablePlace, validResumePoint, type ShowSessionState } from '../../src/runtime'
import { CHECKPOINT_MAX_AGE_MS, readRunCheckpoint, trackRunCheckpoint } from '../../src/storage/run-checkpoint'

const set = sampleShow.sets[0]!; const [first, second] = set.cueOrder as [string, string]
const snapshot = { showId: sampleShow.id, setId: set.id, revisionId: sampleShow.revisionId, cueOrder: set.cueOrder }
const NOW = 1_000_000_000
function fixture() {
  let value: string | null = null; let listener: ((state: ShowSessionState) => void) | null = null; let place: ResumePoint | null = null; let clock = NOW
  const storage = { read: () => value, write: jest.fn((next: string) => { value = next }), clear: jest.fn(() => { value = null }) }
  trackRunCheckpoint({ currentPlace: () => place, subscribe: (next) => { listener = next; return { remove: () => undefined } } }, storage, () => clock)
  return { storage, tick: (ms: number) => { clock += ms }, saved: (now = NOW, show = sampleShow) => readRunCheckpoint(show, set.id, now, storage),
    at: (cueId: string, positionMs: number | null, patch: object = {}) => { place = { cueId, positionMs, durationMs: 78_000 }; listener!({ snapshot, phase: 'running', sessionPurpose: 'performance', nativeSessionPending: false, ...patch } as unknown as ShowSessionState) } }
}

describe('the place kept for a show whose process is killed', () => {
  it('follows the song at most once a second and is found again after relaunch', () => {
    const run = fixture()
    for (let position = 42_000; position < 44_000; position += 100) { run.at(first, position); run.tick(100) }
    expect(run.storage.write).toHaveBeenCalledTimes(2)
    expect(run.saved()).toEqual({ cueId: first, positionMs: 43_000, durationMs: 78_000 })
    run.at(second, null, { phase: 'ready' })
    expect(run.saved()).toEqual({ cueId: second, positionMs: null, durationMs: 78_000 })
  })
  it('writes at most once a real second when the song plays faster', () => {
    const run = fixture()
    for (let position = 42_000; position < 46_000; position += 100) { run.at(first, position); run.tick(50) }
    expect(run.storage.write).toHaveBeenCalledTimes(2)
    run.at(second, null, { phase: 'ready' }); expect(run.storage.write).toHaveBeenCalledTimes(3)
  })
  it('keeps the known position until a continued song has been measured', () => {
    const run = fixture()
    run.at(first, 42_000, { phase: 'ready' }); run.at(first, null); expect(run.saved()?.positionMs).toBe(42_000)
    run.tick(1_200); run.at(first, 43_200); expect(run.saved()?.positionMs).toBe(43_200)
  })
  it('never stores a rehearsal, and arming from the beginning replaces the old place', () => {
    const run = fixture(); run.at(first, 42_000)
    run.at(first, 60_000, { sessionPurpose: 'rehearsal' }); expect(run.saved()?.positionMs).toBe(42_000)
    run.at(first, null, { snapshot: null, phase: 'idle' }); run.at(first, null, { phase: 'ready' }); expect(run.saved()).toBeNull()
  })
  it('keeps the old place when a preparation is refused', () => {
    const run = fixture(); run.at(first, 42_000); run.at(first, null, { snapshot: null, phase: 'idle' })
    run.at(first, null, { phase: 'preparing' }); run.at(first, null, { phase: 'fault' })
    expect(run.saved()?.positionMs).toBe(42_000)
  })
  it('ignores another evening, an edited show and damaged data', () => {
    const run = fixture(); run.at(first, 42_000)
    expect(run.saved(NOW + CHECKPOINT_MAX_AGE_MS + 1)).toBeNull()
    expect(run.saved(NOW, { ...sampleShow, revisionId: 'edited' })).toBeNull()
    run.storage.write('{"version":1,'); expect(run.saved()).toBeNull()
  })
  it('offers the same song arming will start when a damaged place lies past its end', () => {
    const run = fixture()
    run.storage.write(JSON.stringify({ version: 1, showId: sampleShow.id, setId: set.id, revisionId: sampleShow.revisionId, savedAt: NOW, place: { cueId: first, positionMs: 90_000, durationMs: 78_000 } }))
    const offered = run.saved()
    expect(offered).toEqual({ cueId: first, positionMs: null, durationMs: 78_000 })
    // The armable place and the place preparation accepts now name the same song.
    const runSnapshot = { cues: sampleShow.cues, cueOrder: set.cueOrder } as unknown as RunSnapshot
    expect(armablePlace(offered, runSnapshot)).toEqual(armablePlace(validResumePoint(offered, runSnapshot as RunSnapshot), runSnapshot))
    expect(armablePlace(offered, runSnapshot)?.cueId).toBe(first)
    run.storage.write(JSON.stringify({ version: 1, showId: sampleShow.id, setId: set.id, revisionId: sampleShow.revisionId, savedAt: NOW, place: { cueId: first, positionMs: 78_000, durationMs: 78_000 } }))
    expect(run.saved()?.positionMs).toBeNull()
    run.storage.write(JSON.stringify({ version: 1, showId: sampleShow.id, setId: set.id, revisionId: sampleShow.revisionId, savedAt: NOW, place: { cueId: first, positionMs: 77_999, durationMs: 78_000 } }))
    expect(run.saved()?.positionMs).toBe(77_999)
  })
  it('never lets a storage failure reach the show', () => {
    const run = fixture(); run.storage.write.mockImplementation(() => { throw new Error('full') })
    expect(() => run.at(first, 42_000)).not.toThrow(); expect(run.saved()).toBeNull()
  })
})
