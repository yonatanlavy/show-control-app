import type { AudioCue, MixPart, SongMix } from '../../domain'
import { plainSong } from '../../library/mixing'
import { tenSongs } from '../../../tests/support/ten-songs'
import { blocksOf, copiesOf, rulerStep, settled } from '../mix-lanes'

const { media } = tenSongs
/** A minute of song `name` that begins at `startMs`. */
const part = (name: number, startMs: number, id = `${name}@${startMs}`): MixPart => ({ startMs, song: { ...plainSong(tenSongs.cues[`song-${name}`] as AudioCue), id } })
const timeline = (...parts: MixPart[]): SongMix => ({ layout: 'timeline', parts })
const lanes = (mix: SongMix) => blocksOf(mix, media).map((block) => block.lane)

describe('sounds on a timeline', () => {
  it('lie under each other where they are heard together, and a sound that comes back keeps its line', () => {
    expect(lanes(timeline(part(1, 0), part(2, 30_000), part(3, 95_000), part(2, 120_000)))).toEqual([0, 1, 2, 1])
    // Two of the same sound at once cannot share a line.
    expect(lanes(timeline(part(1, 0), part(1, 10_000), part(1, 80_000)))).toEqual([0, 1, 0])
  })
  it('use only two lines for songs in a row that crossfade', () => {
    expect(lanes({ layout: 'row', parts: [part(1, 0), part(2, 58_000), part(3, 116_000), part(4, 174_000)] })).toEqual([0, 1, 0, 1])
  })
  it('settle exactly at an edge that is near, and at a round time anywhere else', () => {
    const others = blocksOf(timeline(part(1, 0), part(2, 100_000)), media)
    expect(settled(59_700, 60_000, others, 500)).toBe(60_000); expect(settled(40_300, 60_000, others, 500)).toBe(40_000); expect(settled(-900, 60_000, others, 500)).toBe(0)
    expect(settled(72_347, 60_000, others, 500)).toBe(72_300); expect(settled(72_347, 60_000, others, 50)).toBe(72_350)
  })
  it('are copies of each other when one was repeated, whatever their names are', () => {
    const again = { ...part(2, 130_000), copyOf: '2@60000' }; const mix = timeline(part(1, 0), part(2, 60_000), again, part(2, 200_000, 'another with this name'))
    expect(copiesOf(mix, '2@60000').map((one) => one.startMs)).toEqual([60_000, 130_000]); expect(copiesOf(mix, again.song.id)).toHaveLength(2); expect(copiesOf(mix, 'another with this name')).toHaveLength(1); expect(copiesOf(mix, 'gone')).toEqual([])
  })
  it('have times below them that stay apart at every length', () => {
    for (const total of [800, 12_000, 240_000, 3_600_000]) { const scale = 360 / total; expect(rulerStep(scale, 56) * scale).toBeGreaterThanOrEqual(56) }
  })
})
