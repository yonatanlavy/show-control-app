import { compileRunSnapshot, type AudioCue } from '../../src/domain'
import { ShowSession, type ShowSessionState } from '../../src/runtime'
import { playbackReadout } from '../../src/runtime/playback-readout'
import { formatTime } from '../../src/ui/CueDeck'
import { tenSongs } from '../support/ten-songs'

/** The whole length under the line, worked out as the stage does it: played plus left. */
const lengths = (playbackRate: number, songMs: number, state: (positionMs: number) => Partial<ShowSessionState>) => {
  const cue = tenSongs.cues['song-1'] as AudioCue
  const media = Object.fromEntries(Object.entries(tenSongs.media).map(([id, asset]) => [id, { ...asset, durationMs: songMs }]))
  const compiled = compileRunSnapshot({ ...tenSongs, media, sets: [{ ...tenSongs.sets[0]!, cueOrder: ['song-1'] }], cues: { 'song-1': { ...cue, trimOutMs: songMs, playbackRate } } }, 'set-ten')
  if (!compiled.ok) throw new Error('fixture must compile')
  const idle: ShowSessionState = { ...new ShowSession({ engine: null }).getState(), snapshot: compiled.snapshot, selectedCueId: 'song-1' }
  const shown = new Set<string | null>()
  for (let at = 0; at < songMs; at += 100) { const { elapsedMs, remainingMs } = playbackReadout({ ...idle, ...state(at) }); shown.add(formatTime(elapsedMs! + remainingMs!, 'ceil')) }
  return [...shown]
}
describe('the whole length of a song at another speed', () => {
  it.each([[1.2, 126_000, '01:45'], [1.2, 180_000, '02:30'], [0.7, 210_000, '05:00'], [1.4, 126_000, '01:30']])('at speed %s a song of %s ms reads %s from its first second to its last', (rate, songMs, length) => {
    expect(lengths(rate, songMs, (at) => ({ phase: 'running', activeVoiceCount: 1, mainSequenceVoiceCount: 1, currentCueId: 'song-1', progressCueId: 'song-1', progressPositionMs: at, progressDurationMs: songMs }))).toEqual([length])
    expect(lengths(rate, songMs, (at) => ({ phase: 'ready', resumePoint: { cueId: 'song-1', positionMs: at, durationMs: songMs } }))).toEqual([length])
  })
})
