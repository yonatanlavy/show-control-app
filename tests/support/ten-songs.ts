import { sampleShow, type AudioCue, type MediaAsset, type Show } from '../../src/domain'

/** The critique's scenario: ten songs, song 3 crossfades into song 4, every other song waits for GO. */
const media = sampleShow.media['media-open'] as MediaAsset
const base = sampleShow.cues.opening as AudioCue
export const tenSongIds = Array.from({ length: 10 }, (_, index) => `song-${index + 1}`)
export const tenSongs: Show = {
  id: 'show-ten', revisionId: 'revision-ten', name: 'Mind Show', updatedAt: '2026-12-23T00:00:00.000Z', schemaVersion: 2, panicFadeMs: 2000,
  media: { [media.id]: media }, visualAssets: {}, voiceRules: [],
  sets: [{ id: 'set-ten', name: 'Main playlist', cueOrder: tenSongIds, hitCueIds: [], transportMode: 'oms' }],
  cues: Object.fromEntries(tenSongIds.map((id, index): [string, AudioCue] => [id, { ...base, id, name: `Song ${index + 1}`, trimInMs: 0, trimOutMs: 60_000, preWaitMs: 0, fadeInMs: 0, fadeOutMs: 1800,
    playbackRate: 1, autoPlay: index === 3, crossfadeEnabled: index === 2, crossfadeMs: 2000 }])),
}
