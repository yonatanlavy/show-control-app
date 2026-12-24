import type { AudioCue, Show } from '../../src/domain'
import { librarySongs } from '../../src/music/library'
import { tenSongs } from '../support/ten-songs'

describe('names that begin with their place', () => {
  it('stand in their order in the song finder, where 2 comes before 10', () => {
    const base = tenSongs.cues['song-1'] as AudioCue; const names = ['10 Bows', '2 Card to pocket', '1 Walk-in', 'Encore']
    const show: Show = { ...tenSongs, cues: Object.fromEntries(names.map((name, index) => [`c${index}`, { ...base, id: `c${index}`, name, mediaAssetId: `m${index}` }])),
      media: Object.fromEntries(names.map((_name, index) => [`m${index}`, { ...Object.values(tenSongs.media)[0]!, id: `m${index}`, checksumSha256: String(index).repeat(64) }])) }
    expect(librarySongs([show]).map((song) => song.name)).toEqual(['1 Walk-in', '2 Card to pocket', '10 Bows', 'Encore'])
  })
})
