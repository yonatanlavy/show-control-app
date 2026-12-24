import { compileRunSnapshot, type AudioCue, type Show, type TransportMode } from '../../src/domain'
import { tenSongs } from '../support/ten-songs'

type Timing = Partial<Pick<AudioCue, 'trimInMs' | 'trimOutMs' | 'fadeInMs' | 'fadeOutMs' | 'playbackRate' | 'endBehavior' | 'autoPlay' | 'crossfadeEnabled' | 'crossfadeMs'>>
/** What the phone gets for songs 1, 2 … with these times. */
function prepared(songs: readonly Timing[], transportMode: TransportMode = 'oms'): readonly AudioCue[] {
  const cues = Object.fromEntries(songs.map((timing, index) => { const id = `song-${index + 1}`; return [id, { ...tenSongs.cues[id] as AudioCue, autoPlay: false, crossfadeEnabled: false, ...timing }] }))
  const show: Show = { ...tenSongs, cues, sets: [{ ...tenSongs.sets[0]!, cueOrder: Object.keys(cues), transportMode }] }
  const compiled = compileRunSnapshot(show, 'set-ten'); if (!compiled.ok) throw new Error(compiled.issues.map((issue) => issue.message).join())
  return compiled.snapshot.cueOrder.map((id) => compiled.snapshot.cues[id] as AudioCue)
}
describe('a song shorter than its crossfade', () => {
  it('is brought in and taken out by a crossfade no longer than itself', () => {
    const enter = { autoPlay: true, fadeOutMs: 0 }; const cross = { crossfadeEnabled: true, crossfadeMs: 10_000 }
    // The next sound is three seconds, or four at double speed: it must reach its volume before it ends.
    expect(prepared([{ trimOutMs: 60_000, ...cross }, { trimOutMs: 3_000, ...enter }])[0]!.crossfadeMs).toBe(3_000)
    expect(prepared([{ trimOutMs: 60_000, ...cross }, { trimOutMs: 4_000, playbackRate: 2, ...enter }])[0]!.crossfadeMs).toBe(2_000)
    // The song before is the short one: it must be gone when it ends.
    expect(prepared([{ trimOutMs: 5_000, ...cross }, { trimOutMs: 60_000, ...enter }])[0]!.crossfadeMs).toBe(5_000)
  })
  it('keeps a crossfade that fits, one into a loop, one that is switched off, and older cue stacks', () => {
    const enter = { autoPlay: true }; const cross = { crossfadeEnabled: true, crossfadeMs: 10_000 }
    expect(prepared([{ trimOutMs: 60_000, ...cross }, { trimOutMs: 10_000, ...enter }])[0]!.crossfadeMs).toBe(10_000)
    expect(prepared([{ trimOutMs: 60_000, ...cross }, { trimOutMs: 3_000, endBehavior: 'loop', ...enter }])[0]!.crossfadeMs).toBe(10_000)
    expect(prepared([{ trimOutMs: 60_000, ...cross }, { trimOutMs: 3_000 }])[0]!.crossfadeMs).toBe(10_000)
    expect(prepared([{ trimOutMs: 60_000, crossfadeMs: 10_000 }, { trimOutMs: 3_000, ...enter }])[0]!.crossfadeMs).toBe(10_000)
    expect(prepared([{ trimOutMs: 60_000, ...cross }, { trimOutMs: 3_000, ...enter }], 'legacyCueStack')[0]!.crossfadeMs).toBe(10_000)
  })
  it('leaves nothing of a crossfade of no length, which an early version could save, so GO still fades the old song out', () => {
    const [cue] = prepared([{ trimOutMs: 60_000, fadeOutMs: 1_800, crossfadeEnabled: true, crossfadeMs: 0 }, { trimOutMs: 60_000, autoPlay: true }])
    expect(cue).toMatchObject({ crossfadeEnabled: false, fadeOutMs: 1_800 })
  })
})
