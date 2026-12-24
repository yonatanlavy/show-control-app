import { compileRunSnapshot } from '../../src/domain'
import { createSessionClock, sameRun, ShowSession, type ShowSessionState } from '../../src/runtime'
import { tenSongs } from '../support/ten-songs'

const compiled = compileRunSnapshot(tenSongs, 'set-ten', [])
if (!compiled.ok) throw new Error('fixture must compile')
const idle = new ShowSession({ engine: null }).getState()
const playing = (index: number, positionMs: number | null, changes: Partial<ShowSessionState> = {}): ShowSessionState => ({
  ...idle, engineAvailable: true, snapshot: compiled.snapshot, phase: 'running', activeVoiceCount: 1, mainSequenceVoiceCount: 1,
  currentCueId: `song-${index}`, selectedCueId: `song-${index}`, nextCueId: `song-${index + 1}`, progressCueId: positionMs === null ? '' : `song-${index}`,
  progressPositionMs: positionMs, progressDurationMs: positionMs === null ? null : 60_000, pendingCommandIds: [], ...changes,
})

describe('what redraws while a song plays', () => {
  it('tells only the clock that the song moved on, and only when a performer could see it', () => {
    const clock = createSessionClock(playing(1, 10_000)); const seen = jest.fn(); clock.subscribe(seen)
    let app = 0
    for (let at = 10_100; at <= 20_000; at += 100) if (clock.accept(playing(1, at))) app += 1
    // A hundred reports in ten seconds: none of them reach the app, and the clock moves with its seconds and its line.
    expect(app).toBe(0)
    expect(seen.mock.calls.length).toBeGreaterThanOrEqual(10); expect(seen.mock.calls.length).toBeLessThan(90)
    expect(clock.now().progressPositionMs).toBe(20_000)
  })
  it('never lets a second of the clock pass unseen', () => {
    const clock = createSessionClock(playing(1, 0)); const shown = new Set<number>()
    for (let at = 0; at < 60_000; at += 97) { clock.accept(playing(1, at)); shown.add(Math.floor(clock.get().progressPositionMs! / 1000)) }
    expect(shown.size).toBe(60)
  })
  it('counts down to a song that starts by itself', () => {
    const clock = createSessionClock(playing(3, 50_000)); const seen = jest.fn(); clock.subscribe(seen)
    clock.accept(playing(3, 50_010)); expect(seen).not.toHaveBeenCalled()
    clock.accept(playing(3, 51_000)); expect(seen).toHaveBeenCalledTimes(1)
  })
  it('keeps the same state object until something changes', () => {
    const clock = createSessionClock(playing(1, 10_000)); const first = clock.get()
    clock.accept(playing(1, 10_001)); expect(clock.get()).toBe(first)
  })
})

describe('what the whole app must hear about', () => {
  const before = playing(1, 10_000)
  it.each<[string, Partial<ShowSessionState>]>([
    ['a pause', { phase: 'paused' }], ['another song', { currentCueId: 'song-2' }], ['another song made ready', { selectedCueId: 'song-4' }],
    ['a command that waits for its answer', { pendingCommandIds: [7] }], ['a second sound', { activeVoiceCount: 2 }], ['a waiting count', { countdownRemainingMs: 900 }],
    ['a warning', { detail: 'TRANSITION_REFUSED' }], ['the way back', { backTarget: { cueId: 'song-1', positionMs: null, durationMs: null } }],
    ['a song that fades out', { fadingCueId: 'song-1' }], ['another output', { outputRoute: 'bluetooth' }], ['a place that is no longer known', { progressPositionMs: null }],
  ])('%s', (_name, changes) => {
    expect(sameRun(before, { ...before, ...changes })).toBe(false)
    const clock = createSessionClock(before); expect(clock.accept({ ...before, ...changes })).toBe(true); expect(clock.get()).toMatchObject(changes)
  })
  it('hears the first measured place, which makes the clock and the seek keys known', () => {
    expect(createSessionClock(playing(1, null)).accept(playing(1, 0))).toBe(true)
  })
  it('stays quiet about a new but equal list of waiting commands, and about an event that changed nothing', () => {
    expect(createSessionClock(before).accept({ ...before, pendingCommandIds: [], lastEvent: { type: 'VOICE_START', cueId: 'song-1', voiceId: 'v1' } as never })).toBe(false)
  })
})
