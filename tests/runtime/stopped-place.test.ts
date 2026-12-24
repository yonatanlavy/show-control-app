import type { AudioEngine, EngineCommand, EngineEvent, NativeRunState, PrepareOptions, SessionPurpose } from '../../src/audio'
import type { RunSnapshot } from '../../src/domain'
import { ShowSession } from '../../src/runtime'
import { getReadyLabel } from '../../src/ui/resume-place'
import { tenSongs } from '../support/ten-songs'

class Engine implements AudioEngine {
  private readonly listeners = new Set<(event: EngineEvent) => void>()
  readonly dispatch = jest.fn<Promise<void>, [EngineCommand]>().mockResolvedValue(undefined)
  readonly prepare = jest.fn(async (_snapshot: RunSnapshot, _purpose?: SessionPurpose, _options?: PrepareOptions) => undefined)
  readonly shutdown = jest.fn(async () => undefined)
  subscribe(listener: (event: EngineEvent) => void) { this.listeners.add(listener); return { remove: () => { this.listeners.delete(listener) } } }
  emit(...events: EngineEvent[]) { for (const event of events) this.listeners.forEach((listener) => listener(event)) }
}
const state = (index: number, changes: Partial<NativeRunState> = {}): NativeRunState => ({
  type: 'RUN_STATE', generation: 4, transportMode: 'oms', phase: 'playing', selectedCueId: `song-${index}`, currentCueId: `song-${index}`, nextCueId: `song-${index + 1}`,
  currentCueIndex: index - 1, nextCueIndex: index, activeVoiceCount: 1, mainSequenceVoiceCount: 1, hasPendingActions: false, countdownRemainingMs: 0, playbackRate: 1, ...changes,
})
async function playing(index: number, positionMs: number) {
  const engine = new Engine(); const session = new ShowSession({ engine })
  await session.prepareShow(tenSongs, 'set-ten')
  engine.emit(state(index), { type: 'PROGRESS', cueId: `song-${index}`, voiceId: 'v', positionMs, durationMs: 60_000, mainTransport: true })
  return { engine, session }
}

describe('the place kept when the player is lost without a word about it', () => {
  it('is the next song when the song on stage had less than half a second left', async () => {
    const { engine, session } = await playing(5, 59_700)
    engine.emit({ type: 'FAULT', code: 'PLAYER_LOST', message: 'The player is gone.' })
    expect(getReadyLabel(session.getState(), 'Get ready')).toBe('Get ready · Song 6')
    await session.recoverShow()
    expect(engine.prepare.mock.calls.at(-1)?.[2]).toEqual({ resumePoint: { cueId: 'song-6', positionMs: null, durationMs: null } })
  })
})
