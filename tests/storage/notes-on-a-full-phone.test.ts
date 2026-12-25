import type { ResumePoint } from '../../src/audio'
import { sampleShow } from '../../src/domain'
import type { ShowSessionState } from '../../src/runtime'
import { trackRunCheckpoint } from '../../src/storage/run-checkpoint'

const set = sampleShow.sets[0]!; const [song] = set.cueOrder as [string]
const snapshot = { showId: sampleShow.id, setId: set.id, revisionId: sampleShow.revisionId, cueOrder: set.cueOrder }

it('tries to keep the place once a second on a full phone, not at every step of the clock', () => {
  let clock = 1_000_000; let place: ResumePoint | null = null; let listener: ((state: ShowSessionState) => void) | null = null; let full = true
  const write = jest.fn((_value: string) => { if (full) throw new Error('ENOSPC: no space left on device') })
  trackRunCheckpoint({ currentPlace: () => place, subscribe: (next) => { listener = next; return { remove: () => undefined } } }, { read: () => null, write, clear: () => undefined }, () => clock)
  // The native player reports the song's place ten times a second.
  const play = (from: number, to: number) => { for (let positionMs = from; positionMs < to; positionMs += 100) { place = { cueId: song, positionMs, durationMs: 78_000 }; listener!({ snapshot, phase: 'running', sessionPurpose: 'performance', nativeSessionPending: false } as unknown as ShowSessionState); clock += 100 } }
  play(2_000, 12_000); expect(write).toHaveBeenCalledTimes(10)
  full = false; play(12_000, 13_000); expect(JSON.parse(write.mock.calls.at(-1)![0]).place.positionMs).toBe(12_000)
})
