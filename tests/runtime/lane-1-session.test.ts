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

describe('late progress events', () => {
  it('ignores progress that arrives after its voice ended while a Hit keeps playing', async () => {
    const { engine, session } = await prepared()
    expect(session.go()).toBe(1)
    engine.emit({ type: 'ACK', commandId: 1, receivedAtMonotonicMs: 1 })
    engine.emit({ type: 'VOICE_START', cueId: 'opening', voiceId: 'v1', mainTransport: true })
    engine.emit({ type: 'STATE', state: 'playing' })
    engine.emit({ type: 'PROGRESS', cueId: 'opening', voiceId: 'v1', positionMs: 1_000, durationMs: 78_000, mainTransport: true })
    engine.emit({ type: 'VOICE_START', cueId: 'reveal', voiceId: 'h1', mainTransport: false })
    engine.emit({ type: 'VOICE_END', cueId: 'opening', voiceId: 'v1', mainTransport: true })
    expect(session.getState()).toMatchObject({ progressCueId: '', progressPositionMs: null, activeVoiceCount: 1 })
    engine.emit({ type: 'PROGRESS', cueId: 'opening', voiceId: 'v1', positionMs: 77_900, durationMs: 78_000, mainTransport: true })
    expect(session.getState()).toMatchObject({ progressCueId: '', progressPositionMs: null })
  })
})

describe('state observers', () => {
  it('keeps notifying other observers and accepts GO when one observer throws', async () => {
    const { engine, session } = await prepared()
    const seen: string[] = []
    session.subscribe(() => { throw new Error('stale screen') })
    session.subscribe((state) => { seen.push(state.pendingCommandIds.join(',')) })
    expect(() => session.go()).not.toThrow()
    expect(seen).toContain('1')
    expect(() => engine.emit({ type: 'ACK', commandId: 1, receivedAtMonotonicMs: 1 })).not.toThrow()
    expect(session.getState()).toMatchObject({ currentCueId: 'opening' })
    expect(seen.at(-1)).toBe('')
  })
})

describe('shutdown racing a new preparation', () => {
  it('does not wipe a run prepared while the previous owner was still shutting down', async () => {
    const engine = new FakeAudioEngine()
    let finishShutdown!: () => void
    engine.shutdown = () => new Promise<void>((resolve) => { finishShutdown = resolve })
    const session = new ShowSession({ engine })
    const stopping = session.shutdown()
    await expect(session.prepareShow(sampleShow, 'set-main', sampleControllerProfiles)).resolves.toMatchObject({ ok: true })
    finishShutdown(); await stopping
    expect(session.getState()).toMatchObject({ phase: 'ready', snapshot: { showId: sampleShow.id } })
    expect(session.panic()).not.toBeNull()
  })
})

describe('a refusal reported during preparation', () => {
  it('fails the preparation into a recoverable fault instead of staying in preparing', async () => {
    const engine = new FakeAudioEngine()
    engine.prepare = async (snapshot) => {
      engine.prepared.push(snapshot)
      engine.emit({ type: 'CAPACITY_REFUSAL', cueId: 'reveal', activeVoices: 8, limit: 8 })
    }
    const session = new ShowSession({ engine })
    await expect(session.prepareShow(sampleShow, 'set-main', sampleControllerProfiles)).resolves.toMatchObject({ ok: false })
    expect(session.getState().phase).toBe('fault')
    expect(session.canRecover()).toBe(true)
    expect(session.panic()).not.toBeNull()
  })
})

describe('the place of a legacy run while only a Hit sounds', () => {
  it('names the next song, not the finished one, once the main sequence has no voice', async () => {
    const { engine, session } = await prepared()
    expect(session.go()).toBe(1)
    engine.emit({ type: 'ACK', commandId: 1, receivedAtMonotonicMs: 1 })
    const base = { type: 'RUN_STATE' as const, generation: 3, transportMode: 'legacyCueStack' as const, phase: 'playing' as const, selectedCueId: 'opening', currentCueId: 'opening', nextCueId: 'crossfade', currentCueIndex: 0, nextCueIndex: 1, countdownRemainingMs: 0 }
    engine.emit({ ...base, activeVoiceCount: 2, mainSequenceVoiceCount: 1 })
    expect(session.currentPlace()).toMatchObject({ cueId: 'opening' })
    engine.emit({ ...base, activeVoiceCount: 1, mainSequenceVoiceCount: 0 })
    expect(session.currentPlace()).toMatchObject({ cueId: 'crossfade', positionMs: null })
  })
})

describe('a fault followed by an interrupted observation', () => {
  it('stays a fault so recovery replaces the faulted owner', async () => {
    const { engine, session } = await prepared()
    let shutdowns = 0
    engine.shutdown = async () => { shutdowns += 1 }
    engine.emit({ type: 'ROUTE_CHANGE', previous: 'wired', current: 'speaker', safeStopped: false })
    expect(session.getState().phase).toBe('fault')
    engine.emit({ type: 'RUN_STATE', generation: 2, transportMode: 'legacyCueStack', phase: 'interrupted', selectedCueId: '', currentCueId: '', nextCueId: 'opening', currentCueIndex: -1, nextCueIndex: 0, activeVoiceCount: 0, countdownRemainingMs: 0 })
    expect(session.getState().phase).toBe('fault')
    await expect(session.recoverShow()).resolves.toMatchObject({ ok: true })
    expect(shutdowns).toBe(1)
  })
})

describe('a call or safe route stop after a fault', () => {
  it.each([
    { type: 'INTERRUPTION' as const, reason: 'AUDIO_INTERRUPTED' },
    { type: 'ROUTE_CHANGE' as const, previous: 'wired', current: 'speaker', safeStopped: true },
  ])('keeps the fault after $type so recovery replaces the owner', async (event) => {
    const { engine, session } = await prepared()
    let shutdowns = 0
    engine.shutdown = async () => { shutdowns += 1 }
    engine.emit({ type: 'FAULT', code: 'ENGINE_FAILED', message: 'decoder stopped' })
    engine.emit(event)
    expect(session.getState().phase).toBe('fault')
    await expect(session.recoverShow()).resolves.toMatchObject({ ok: true })
    expect(shutdowns).toBe(1)
  })
})

describe('foreground reconciliation during a pre-wait', () => {
  const omsShow = { ...sampleShow, schemaVersion: 2 as const, sets: sampleShow.sets.map((set) => ({ ...set, transportMode: 'oms' as const })) }
  const waiting = { type: 'RUN_STATE' as const, showId: sampleShow.id, setId: 'set-main', revisionId: sampleShow.revisionId, generation: 1, transportMode: 'oms' as const, phase: 'fading' as const, selectedCueId: 'opening', currentCueId: 'opening', nextCueId: 'crossfade', currentCueIndex: 0, nextCueIndex: 1, activeVoiceCount: 0, hasPendingActions: true, mainSequenceVoiceCount: 0, countdownRemainingMs: 3_000 }

  it('stops a pending start when native state cannot be read', async () => {
    const engine = new FakeAudioEngine() as FakeAudioEngine & { getState?: () => Promise<typeof waiting> }
    let fail = false
    engine.getState = async () => { if (fail) throw new Error('bridge lost'); return waiting }
    const session = new ShowSession({ engine })
    await session.prepareShow(omsShow, 'set-main', sampleControllerProfiles)
    expect(session.getState()).toMatchObject({ countdownRemainingMs: 3_000, activeVoiceCount: 0 })
    fail = true
    await expect(session.reconcile()).rejects.toThrow('bridge lost')
    await Promise.resolve()
    expect(engine.dispatched.map((command) => command.type)).toEqual(['STOP_ALL'])
  })

  it('stops a pending start of a run that native replaced', async () => {
    const engine = new FakeAudioEngine() as FakeAudioEngine & { getState?: () => Promise<Omit<typeof waiting, 'revisionId'> & { revisionId: string }> }
    let replaced = false
    engine.getState = async () => replaced ? { ...waiting, revisionId: 'other' } : waiting
    const session = new ShowSession({ engine })
    await session.prepareShow(omsShow, 'set-main', sampleControllerProfiles)
    replaced = true
    await expect(session.reconcile()).rejects.toThrow('NATIVE_SESSION_LOST')
    await Promise.resolve()
    expect(engine.dispatched.map((command) => command.type)).toEqual(['STOP_ALL'])
  })
})

describe('an exit the native engine could not confirm', () => {
  it('stays a recoverable fault when native later reports playback', async () => {
    const { engine, session } = await prepared()
    expect(session.go()).toBe(1)
    engine.emit({ type: 'ACK', commandId: 1, receivedAtMonotonicMs: 1 })
    engine.shutdown = async () => { throw new Error('owner busy') }
    await expect(session.exitRun()).resolves.toBe(false)
    expect(session.getState().phase).toBe('fault')
    engine.emit({ type: 'STATE', state: 'playing' })
    expect(session.getState()).toMatchObject({ phase: 'fault', detail: expect.stringContaining('silent exit') })
    expect(session.canRecover()).toBe(true)
    expect(session.panic()).not.toBeNull()
  })
})

describe('a preparation the native engine refused', () => {
  it('stays a recoverable fault when a late native state event arrives', async () => {
    const engine = new FakeAudioEngine()
    engine.prepare = async () => { throw Object.assign(new Error('decoder unavailable'), { code: 'PREPARE_FAILED' }) }
    const session = new ShowSession({ engine })
    await expect(session.prepareShow(sampleShow, 'set-main', sampleControllerProfiles)).resolves.toMatchObject({ ok: false })
    engine.emit({ type: 'STATE', state: 'ready' })
    expect(session.getState()).toMatchObject({ phase: 'fault', detail: expect.stringContaining('PREPARE_FAILED') })
    expect(session.canRecover()).toBe(true)
  })
})

describe('panic while a run is being prepared', () => {
  it('silences by exiting instead of being ignored', async () => {
    const engine = new FakeAudioEngine()
    let finishPrepare!: () => void
    let shutdowns = 0
    engine.prepare = (snapshot) => { engine.prepared.push(snapshot); return new Promise<void>((resolve) => { finishPrepare = resolve }) }
    engine.shutdown = async () => { shutdowns += 1 }
    const session = new ShowSession({ engine })
    const preparing = session.prepareShow(sampleShow, 'set-main', sampleControllerProfiles)
    expect(session.getState().phase).toBe('preparing')
    session.panic('touch:panic')
    await Promise.resolve()
    expect(shutdowns).toBe(1)
    finishPrepare()
    await expect(preparing).resolves.toMatchObject({ ok: false })
    expect(session.getState()).toMatchObject({ phase: 'idle', snapshot: null })
  })
})

describe('a refused Hit while a legacy GO is still pending', () => {
  async function pendingGo() {
    const engine = new FakeAudioEngine()
    const releases: ((error?: Error) => void)[] = []
    engine.dispatch = (command) => { engine.dispatched.push(command); return new Promise<void>((resolve, reject) => { releases.push((error) => error ? reject(error) : resolve()) }) }
    const session = new ShowSession({ engine })
    await session.prepareShow(sampleShow, 'set-main', sampleControllerProfiles)
    expect(session.triggerHit('reveal')).toBe(1)
    expect(session.go()).toBe(2)
    return { engine, session, releases }
  }

  it.each([
    { type: 'CAPACITY_REFUSAL' as const, cueId: 'reveal', activeVoices: 8, limit: 8 as const },
    { type: 'TRANSITION_REFUSED' as const, code: 'CAPACITY_REFUSAL', message: 'full', cueId: 'reveal' },
  ])('keeps the GO pending after a $type naming the Hit', async (event) => {
    const { engine, session } = await pendingGo()
    engine.emit(event)
    expect(session.getState().pendingCommandIds).toEqual([2])
    expect(session.go()).toBeNull()
    engine.emit({ type: 'ACK', commandId: 2, receivedAtMonotonicMs: 2 })
    expect(session.getState()).toMatchObject({ currentCueId: 'opening', nextCueId: 'crossfade', pendingCommandIds: [] })
  })

  it('keeps the GO pending when the Hit dispatch is refused recoverably', async () => {
    const { session, releases } = await pendingGo()
    releases[0]?.(Object.assign(new Error('full'), { code: 'RECOVERABLE_REFUSAL' }))
    await Promise.resolve(); await Promise.resolve()
    expect(session.getState().pendingCommandIds).toEqual([2])
    expect(session.go()).toBeNull()
  })

  it('releases the GO when the refusal names its own cue', async () => {
    const { engine, session } = await pendingGo()
    engine.emit({ type: 'CAPACITY_REFUSAL', cueId: 'opening', activeVoices: 8, limit: 8 })
    expect(session.getState().pendingCommandIds).toEqual([])
  })
})
