import type { AudioEngine, EngineCommand, EngineEvent, NativeRunState } from '../../src/audio'
import type { RunSnapshot } from '../../src/domain'
import { ShowSession } from '../../src/runtime'
import { playbackReadout } from '../../src/runtime/playback-readout'
import { tenSongIds, tenSongs } from '../support/ten-songs'

class Engine implements AudioEngine {
  private readonly listeners = new Set<(event: EngineEvent) => void>()
  native!: NativeRunState
  readonly dispatch = jest.fn<Promise<void>, [EngineCommand]>().mockResolvedValue(undefined)
  readonly dispatchUrgent = jest.fn<Promise<void>, [EngineCommand]>().mockResolvedValue(undefined)
  readonly shutdown = jest.fn<Promise<void>, []>().mockResolvedValue(undefined)
  readonly prepare = jest.fn(async (snapshot: RunSnapshot) => {
    this.native = { type: 'RUN_STATE', generation: 1, transportMode: 'oms', sessionPurpose: 'performance', showId: snapshot.showId, setId: snapshot.setId, revisionId: snapshot.revisionId, phase: 'ready',
      selectedCueId: 'song-1', currentCueId: '', nextCueId: 'song-2', currentCueIndex: -1, nextCueIndex: 1, activeVoiceCount: 0, mainSequenceVoiceCount: 0, countdownRemainingMs: 0, resumePoint: null, backTarget: null }
  })
  readonly getState = jest.fn(async () => this.native)
  subscribe(listener: (event: EngineEvent) => void) { this.listeners.add(listener); return { remove: () => this.listeners.delete(listener) } }
  emit(event: EngineEvent) { this.listeners.forEach((listener) => listener(event)) }
  state(changes: Partial<NativeRunState>) { this.native = { ...this.native, ...changes }; this.emit(this.native) }
}
const playing = (index: number): Partial<NativeRunState> => ({ phase: 'playing', currentCueId: tenSongIds[index]!, selectedCueId: tenSongIds[index]!, currentCueIndex: index, nextCueIndex: index + 1, nextCueId: tenSongIds[index + 1] ?? '', activeVoiceCount: 1, mainSequenceVoiceCount: 1 })
const waitingFor = (index: number): Partial<NativeRunState> => ({ phase: index < 10 ? 'ready' : 'stopped', currentCueId: '', selectedCueId: tenSongIds[index] ?? '', currentCueIndex: -1, nextCueIndex: index + 1, nextCueId: tenSongIds[index + 1] ?? '', activeVoiceCount: 0, mainSequenceVoiceCount: 0 })
async function prepared() {
  const engine = new Engine(); const session = new ShowSession({ engine })
  await session.prepareShow(tenSongs, 'set-ten'); return { engine, session }
}

it('mirrors where native says Back leads, with the place where a GO cut the song', async () => {
  const { engine, session } = await prepared()
  engine.state({ ...playing(5), backTarget: { cueId: 'song-5', positionMs: 41_000, durationMs: 60_000 } })
  expect(session.getState().backTarget).toEqual({ cueId: 'song-5', positionMs: 41_000, durationMs: 60_000 })
  expect(session.previous()).not.toBeNull()
  expect(engine.dispatch.mock.calls.map(([command]) => command.type)).toEqual(['PREVIOUS'])
  engine.state({ ...waitingFor(4), generation: 2, resumePoint: { cueId: 'song-5', positionMs: 41_000, durationMs: 60_000 }, backTarget: { cueId: 'song-5', positionMs: null, durationMs: null } })
  expect(session.getState()).toMatchObject({ phase: 'ready', selectedCueId: 'song-5', endedCueId: '', resumePoint: { cueId: 'song-5', positionMs: 41_000 }, backTarget: { cueId: 'song-5', positionMs: null } })
})
it('accepts no Back target outside the prepared run, and none from an older native module', async () => {
  const { engine, session } = await prepared()
  engine.state({ ...playing(1), backTarget: { cueId: 'someone-else', positionMs: 5, durationMs: 10 } }); expect(session.getState().backTarget).toBeNull()
  engine.state({ backTarget: { cueId: 'song-1', positionMs: 90_000, durationMs: 60_000 } }); expect(session.getState().backTarget).toEqual({ cueId: 'song-1', positionMs: null, durationMs: 60_000 })
  const { backTarget: _absent, ...older } = engine.native; engine.native = older as NativeRunState
  engine.state({}); expect(session.getState().backTarget).toBeNull()
})
it('forgets Back when the run is interrupted or prepared again', async () => {
  const { engine, session } = await prepared()
  engine.state({ ...playing(1), backTarget: { cueId: 'song-1', positionMs: null, durationMs: null } })
  engine.state({ phase: 'interrupted', currentCueId: '', activeVoiceCount: 0, generation: 2 }); expect(session.getState().backTarget).toBeNull()
  await session.prepareShow(tenSongs, 'set-ten'); expect(session.getState()).toMatchObject({ backTarget: null, endedCueId: '' })
})

describe('knowing that a song ended by itself', () => {
  it('names the song that ended and keeps it through later observations of the same wait', async () => {
    const { engine, session } = await prepared()
    engine.state(playing(0)); expect(session.getState().endedCueId).toBe('')
    engine.state(waitingFor(1)); expect(session.getState().endedCueId).toBe('song-1')
    engine.state({}); expect(session.getState().endedCueId).toBe('song-1')
    engine.state(playing(1)); expect(session.getState().endedCueId).toBe('')
  })
  it('recognises the end of the last song', async () => {
    const { engine, session } = await prepared()
    engine.state(playing(9)); engine.state(waitingFor(10)); expect(session.getState().endedCueId).toBe('song-10')
  })
  it.each([
    ['Back', { ...waitingFor(1), generation: 2 }], ['Skip', { ...waitingFor(3), generation: 2 }], ['a chosen song', { ...waitingFor(7), generation: 2 }], ['Stop, which keeps the song selected', waitingFor(2)],
  ] as const)('does not claim that a song ended after %s', async (_name, next) => {
    const { engine, session } = await prepared()
    engine.state(playing(2)); engine.state(next); expect(session.getState().endedCueId).toBe('')
  })
})

describe('a song finished by Fade out all or Stop all', () => {
  const place = { cueId: 'song-3', positionMs: 41_000, durationMs: 60_000 }
  const fading = (index: number): Partial<NativeRunState> => ({ ...waitingFor(index), phase: 'fading', generation: 2, activeVoiceCount: 1, mainSequenceVoiceCount: 1, backTarget: place, fadingCueId: 'song-3' })

  it('agrees with native from the first moment of the fade: what is heard, what is ready and where Back leads', async () => {
    const { engine, session } = await prepared()
    engine.state(playing(2)); engine.emit({ type: 'PROGRESS', cueId: 'song-3', positionMs: 41_000, durationMs: 60_000, voiceId: 'voice', mainTransport: true })
    expect(session.currentPlace()).toEqual(place)
    engine.emit({ type: 'STATE', state: 'fading' }); engine.state(fading(3))
    expect(session.getState()).toMatchObject({ phase: 'fading', fadingCueId: 'song-3', selectedCueId: 'song-4', nextCueId: 'song-5', currentCueId: '', endedCueId: '', backTarget: place, progressPositionMs: null })
    // Late progress of the leaving voice belongs to no song on the clock, and a killed app comes back at the song that is ready.
    engine.emit({ type: 'PROGRESS', cueId: 'song-3', positionMs: 41_500, durationMs: 60_000, voiceId: 'voice', mainTransport: true })
    expect(session.getState()).toMatchObject({ progressCueId: '', progressPositionMs: null })
    expect(session.currentPlace()).toEqual({ cueId: 'song-4', positionMs: null, durationMs: null })
    expect(playbackReadout(session.getState())).toMatchObject({ kind: 'prepared', positionMs: 0, durationMs: 60_000 })
    // GO waits for silence, and nothing stays pending.
    expect(session.go()).toBeNull(); expect(session.getState().pendingCommandIds).toEqual([])
    engine.state({ ...waitingFor(3), generation: 2, backTarget: place, fadingCueId: '' })
    // The performer ended this song. It did not play to its end.
    expect(session.getState()).toMatchObject({ phase: 'ready', fadingCueId: '', selectedCueId: 'song-4', endedCueId: '', backTarget: place })
    expect(session.go()).not.toBeNull()
  })
  it('is complete after the last song, with Back still leading to it', async () => {
    const { engine, session } = await prepared(); const last = { cueId: 'song-10', positionMs: 20_000, durationMs: 60_000 }
    engine.state(playing(9)); engine.state({ ...waitingFor(10), phase: 'fading', generation: 2, backTarget: last, fadingCueId: 'song-10' })
    expect(session.getState()).toMatchObject({ selectedCueId: '', fadingCueId: 'song-10' }); expect(session.currentPlace()).toBeNull()
    engine.state({ ...waitingFor(10), generation: 2, backTarget: last, fadingCueId: '' })
    expect(session.getState()).toMatchObject({ phase: 'stopped', selectedCueId: '', endedCueId: '', backTarget: last })
  })
  it('never shows a fading song that native no longer names, or one from another run', async () => {
    const { engine, session } = await prepared()
    engine.state(playing(2)); engine.state({ ...fading(3), fadingCueId: 'someone-else' }); expect(session.getState().fadingCueId).toBe('')
    engine.state(fading(3)); engine.state({ ...playing(3), generation: 3, fadingCueId: 'song-3' }); expect(session.getState().fadingCueId).toBe('')
    engine.state(fading(4)); engine.emit({ type: 'INTERRUPTION', reason: 'audio_focus' }); expect(session.getState()).toMatchObject({ phase: 'interrupted', fadingCueId: '' })
    await session.prepareShow(tenSongs, 'set-ten'); expect(session.getState().fadingCueId).toBe('')
    const { fadingCueId: _absent, ...older } = { ...engine.native, ...fading(3) }; engine.native = older as NativeRunState; engine.state({ phase: 'fading' }); expect(session.getState().fadingCueId).toBe('')
  })
})
