import type { AudioEngine, EngineCommand, EngineEvent, Subscription } from '../../src/audio'
import { sampleControllerProfiles, sampleShow } from '../../src/domain'
import { ShowSession } from '../../src/runtime'

class FakeAudioEngine implements AudioEngine {
  readonly prepared = [] as unknown[]
  readonly dispatched: EngineCommand[] = []
  private readonly listeners = new Set<(event: EngineEvent) => void>()
  async prepare(snapshot: Parameters<AudioEngine['prepare']>[0]) { this.prepared.push(snapshot) }
  async dispatch(command: EngineCommand) { this.dispatched.push(command) }
  subscribe(listener: (event: EngineEvent) => void): Subscription {
    this.listeners.add(listener)
    return { remove: () => this.listeners.delete(listener) }
  }
  async shutdown(): Promise<void> { return undefined }
  emit(event: EngineEvent) { for (const listener of this.listeners) listener(event) }
}

async function prepared() {
  const engine = new FakeAudioEngine()
  const session = new ShowSession({ engine })
  await session.prepareShow(sampleShow, 'set-main', sampleControllerProfiles)
  return { engine, session }
}

describe('controller pause and resume bindings', () => {
  it('does not send a pause the native engine would fault on when nothing is playing', async () => {
    const { engine, session } = await prepared()
    expect(session.dispatchController({ type: 'PAUSE' })).toBeNull()
    expect(session.dispatchController({ type: 'RESUME' })).toBeNull()
    await Promise.resolve()
    expect(engine.dispatched).toEqual([])
  })

  it('pauses only a playing run and resumes only a paused one', async () => {
    const { engine, session } = await prepared()
    expect(session.go()).toBe(1)
    engine.emit({ type: 'ACK', commandId: 1, receivedAtMonotonicMs: 1 })
    engine.emit({ type: 'STATE', state: 'playing' })
    expect(session.dispatchController({ type: 'RESUME' })).toBeNull()
    expect(session.dispatchController({ type: 'PAUSE' })).not.toBeNull()
    engine.emit({ type: 'STATE', state: 'paused' })
    expect(session.dispatchController({ type: 'PAUSE' })).toBeNull()
    expect(session.dispatchController({ type: 'RESUME' })).not.toBeNull()
    await Promise.resolve(); await Promise.resolve()
    expect(engine.dispatched.map((command) => command.type)).toEqual(['TRIGGER_CUE', 'PAUSE', 'RESUME'])
  })
})
