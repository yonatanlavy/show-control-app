import type { AudioEngine, EngineCommand, EngineEvent, NativeRunState, Subscription } from '../../src/audio'
import { createSessionClock, ShowSession } from '../../src/runtime'
import { finishedRun } from '../../src/ui/run-screen'
import { tenSongs } from '../support/ten-songs'

/** Speaks as the phone does: a complete state with every progress report, rebuilt from nothing each time. */
class TickingEngine implements AudioEngine {
  readonly dispatched: EngineCommand[] = []
  private readonly listeners = new Set<(event: EngineEvent) => void>()
  async prepare() { /* silent */ }
  async dispatch(command: EngineCommand) { this.dispatched.push(command) }
  subscribe(listener: (event: EngineEvent) => void): Subscription { this.listeners.add(listener); return { remove: () => { this.listeners.delete(listener) } } }
  async shutdown() { /* silent */ }
  emit(event: EngineEvent) { for (const listener of [...this.listeners]) listener(JSON.parse(JSON.stringify(event)) as EngineEvent) }
}
const state = (index: number, changes: Partial<NativeRunState> = {}): NativeRunState => ({
  type: 'RUN_STATE', generation: 4, transportMode: 'oms', phase: 'playing', selectedCueId: `song-${index}`, currentCueId: `song-${index}`, nextCueId: `song-${index + 1}`,
  currentCueIndex: index - 1, nextCueIndex: index, activeVoiceCount: 1, mainSequenceVoiceCount: 1, hasPendingActions: false, countdownRemainingMs: 0, playbackRate: 1, ...changes,
})
async function running() {
  const engine = new TickingEngine(); const session = new ShowSession({ engine })
  await session.prepareShow(tenSongs, 'set-ten')
  const clock = createSessionClock(session.getState()); let redraws = 0
  session.subscribe((next) => { if (clock.accept(next)) redraws += 1 })
  return { engine, session, clock, redraws: () => redraws }
}

describe('a song that simply plays on', () => {
  it('leaves the stage still although every report from the phone repeats where Back leads', async () => {
    const run = await running(); const backTarget = { cueId: 'song-1', positionMs: 41_000, durationMs: 60_000 }
    run.engine.emit(state(2, { backTarget })); run.engine.emit({ type: 'PROGRESS', cueId: 'song-2', voiceId: 'v2', positionMs: 0, durationMs: 60_000, mainTransport: true })
    const before = run.redraws()
    for (let at = 100; at <= 10_000; at += 100) {
      run.engine.emit({ type: 'PROGRESS', cueId: 'song-2', voiceId: 'v2', positionMs: at, durationMs: 60_000, mainTransport: true })
      run.engine.emit(state(2, { backTarget }))
    }
    expect(run.redraws() - before).toBe(0)
    // Another place to go back to is news for the whole stage.
    run.engine.emit(state(2, { backTarget: { ...backTarget, positionMs: 12_000 } }))
    expect(run.redraws() - before).toBe(1)
    expect(run.clock.get().backTarget).toEqual({ ...backTarget, positionMs: 12_000 })
  })
  it('redraws the stage once a second while a song waits for its delay, as often as the count on GO changes', async () => {
    const run = await running(); run.engine.emit(state(2, { phase: 'fading', countdownRemainingMs: 10_000, activeVoiceCount: 0, mainSequenceVoiceCount: 0, hasPendingActions: true }))
    const before = run.redraws(); const seconds: number[] = []
    for (let left = 9_900; left >= 0; left -= 100) {
      run.engine.emit(state(2, { phase: 'fading', countdownRemainingMs: left, activeVoiceCount: 0, mainSequenceVoiceCount: 0, hasPendingActions: true }))
      const shown = Math.ceil(run.clock.get().countdownRemainingMs / 1000); if (seconds.at(-1) !== shown) seconds.push(shown)
    }
    // Ten, nine … one, and then no count at all.
    expect(seconds).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0])
    expect(run.redraws() - before).toBe(10)
  })
})

describe('a bare word from the player beside the complete state', () => {
  it('does not undo the end of the show, although iPhone says "ready" once more as its last voice falls silent', async () => {
    const run = await running(); run.engine.emit(state(10, { nextCueId: '' }))
    run.engine.emit(state(10, { phase: 'stopped', selectedCueId: '', currentCueId: '', nextCueId: '', currentCueIndex: -1, nextCueIndex: 11, activeVoiceCount: 0, mainSequenceVoiceCount: 0 }))
    run.engine.emit({ type: 'STATE', state: 'ready' })
    expect(run.session.getState().phase).toBe('stopped'); expect(finishedRun(run.session.getState())).toBe(true)
  })
  it('does not name a wait step on GO in place of the song GO will start', async () => {
    const run = await running(); const held = state(3, { activeVoiceCount: 0, mainSequenceVoiceCount: 0, hasPendingActions: true })
    run.engine.emit(held); run.engine.emit({ type: 'STATE', state: 'ready' })
    expect(run.session.getState()).toMatchObject({ phase: 'running', currentCueId: 'song-3', nextCueId: 'song-4' })
  })
})
