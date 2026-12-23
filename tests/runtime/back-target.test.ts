import type { AudioEngine, EngineCommand, EngineEvent, NativeRunState } from '../../src/audio'
import type { RunSnapshot } from '../../src/domain'
import { ShowSession } from '../../src/runtime'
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
  state(changes: Partial<NativeRunState>) { this.native = { ...this.native, ...changes }; this.listeners.forEach((listener) => listener(this.native)) }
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
