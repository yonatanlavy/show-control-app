import { compileRunSnapshot, type AudioCue } from '../../src/domain'
import { ShowSession, songOutlook, type ShowSessionState } from '../../src/runtime'
import { tenSongIds, tenSongs } from '../support/ten-songs'

const compiled = compileRunSnapshot(tenSongs, 'set-ten', [])
if (!compiled.ok) throw new Error('fixture must compile')
const idle = new ShowSession({ engine: null }).getState()
const at = (index: number, changes: Partial<ShowSessionState> = {}, cue: Partial<AudioCue> = {}): ShowSessionState => {
  const id = tenSongIds[index]!
  return { ...idle, phase: 'running', snapshot: { ...compiled.snapshot, cues: { ...compiled.snapshot.cues, [id]: { ...compiled.snapshot.cues[id]!, ...cue } as AudioCue } },
    currentCueId: id, selectedCueId: id, currentCueIndex: index, nextCueIndex: index + 1, nextCueId: tenSongIds[index + 1] ?? '', activeVoiceCount: 1, mainSequenceVoiceCount: 1,
    progressCueId: id, progressPositionMs: 52_000, progressDurationMs: 60_000, ...changes }
}

it('says that an ordinary song waits for GO', () => { expect(songOutlook(at(0))).toEqual({ kind: 'waits' }) })
it('counts down to the start of the crossfade, not to the end of the song', () => {
  expect(songOutlook(at(2))).toEqual({ kind: 'crossfades', nextCueId: 'song-4', inMs: 6000 })
  expect(songOutlook(at(2, { progressPositionMs: 59_500 }))).toEqual({ kind: 'crossfades', nextCueId: 'song-4', inMs: 0 })
})
it('uses real time when the song plays faster', () => {
  expect(songOutlook(at(2, {}, { playbackRate: 2 }))).toEqual({ kind: 'crossfades', nextCueId: 'song-4', inMs: 2000 })
})
it('gives no countdown while the clock is unknown, paused or not started', () => {
  expect(songOutlook(at(2, { progressCueId: '', progressPositionMs: null, progressDurationMs: null }))).toEqual({ kind: 'crossfades', nextCueId: 'song-4', inMs: null })
  expect(songOutlook(at(2, { phase: 'paused' }))).toEqual({ kind: 'crossfades', nextCueId: 'song-4', inMs: null })
  expect(songOutlook(at(2, { phase: 'ready', currentCueId: '', activeVoiceCount: 0 }))).toEqual({ kind: 'crossfades', nextCueId: 'song-4', inMs: null })
})
it('adds the next song’s own delay when it plays straight after', () => {
  const state = at(3); const next = state.snapshot!.cues['song-5'] as AudioCue
  const snapshot = { ...state.snapshot!, cues: { ...state.snapshot!.cues, 'song-5': { ...next, autoPlay: true, preWaitMs: 3000 } } }
  expect(songOutlook({ ...state, snapshot })).toEqual({ kind: 'follows', nextCueId: 'song-5', inMs: 11_000 })
})
it('says that an automatic wait step starts what comes next, even when that song would wait after another song', () => {
  const state = at(4); const step = (next: 'manual' | 'auto') => ({ ...state, snapshot: { ...state.snapshot!, cues: { ...state.snapshot!.cues, 'song-5': { id: 'song-5', type: 'wait' as const, name: 'Pause', notes: '', tags: [], durationMs: 60_000, continue: next } } } } as ShowSessionState)
  expect(songOutlook(step('auto'))).toMatchObject({ kind: 'follows', nextCueId: 'song-6' })
  expect(songOutlook(step('manual'))).toEqual({ kind: 'waits' })
})
it('describes a loop and the last song', () => {
  expect(songOutlook(at(2, {}, { endBehavior: 'loop' }))).toEqual({ kind: 'loops' })
  expect(songOutlook(at(9))).toEqual({ kind: 'last' })
})
it('says nothing during a transition, after an interruption or with no song', () => {
  for (const phase of ['fading', 'interrupted', 'fault', 'preparing', 'idle'] as const) expect(songOutlook(at(2, { phase }))).toBeNull()
  expect(songOutlook({ ...at(0), snapshot: null })).toBeNull()
  expect(songOutlook(at(0, { phase: 'stopped', currentCueId: '', selectedCueId: '' }))).toBeNull()
})
it('describes a playlist from before contextual transport by its own rule', () => {
  const state = at(0, {}, { endBehavior: 'autoFollow' })
  expect(songOutlook({ ...state, snapshot: { ...state.snapshot!, transportMode: 'legacyCueStack' } })).toEqual({ kind: 'follows', nextCueId: 'song-2', inMs: 8000 })
  expect(songOutlook({ ...at(2), snapshot: { ...at(2).snapshot!, transportMode: 'legacyCueStack' } })).toEqual({ kind: 'waits' })
})
