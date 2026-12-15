import type { AudioEngine, EngineCommand, EngineEvent } from '../../src/audio'
import { SerializedCommandRouter } from '../../src/audio'
import { diagnosticAction } from '../../src/controllers'

const subscription = { remove() {} }
function engine(dispatched: EngineCommand[]): AudioEngine {
  return { prepare: async () => undefined, dispatch: async (command) => { dispatched.push(command) }, dispatchUrgent: async (command) => { dispatched.push(command) },
    subscribe: (_listener: (event: EngineEvent) => void) => subscription, shutdown: async () => undefined }
}

describe('duplicate suppression across wall-clock steps', () => {
  it('still suppresses a genuine bounce inside the window', () => {
    let clock = 10_000; const dispatched: EngineCommand[] = []
    const router = new SerializedCommandRouter(engine(dispatched), () => clock)
    expect(router.enqueue({ type: 'GO' }, 'touch:go')).toBe(1)
    clock += 119; expect(router.enqueue({ type: 'GO' }, 'touch:go')).toBeNull()
    clock += 1; expect(router.enqueue({ type: 'GO' }, 'touch:go')).toBe(2)
  })
  it.each([120, 60_000, 3_600_000])('accepts touch GO and panic after the clock steps back %i ms', (step) => {
    let clock = 10_000_000; const dispatched: EngineCommand[] = []
    const router = new SerializedCommandRouter(engine(dispatched), () => clock)
    expect(router.enqueue({ type: 'GO' }, 'touch:go')).toBe(1)
    expect(router.enqueue({ type: 'PANIC_FADE' }, 'touch:panic')).toBe(2)
    clock -= step
    expect(router.enqueue({ type: 'GO' }, 'touch:go')).toBe(3)
    expect(router.enqueue({ type: 'PANIC_FADE' }, 'touch:panic')).toBe(4)
    // The stepped clock becomes the new reference, so a real bounce is still caught.
    clock += 50; expect(router.enqueue({ type: 'PANIC_FADE' }, 'touch:panic')).toBeNull()
  })
  it('treats a small backwards step inside the window as a bounce', () => {
    let clock = 10_000_000; const dispatched: EngineCommand[] = []
    const router = new SerializedCommandRouter(engine(dispatched), () => clock)
    expect(router.enqueue({ type: 'GO' }, 'touch:go')).toBe(1)
    clock -= 1; expect(router.enqueue({ type: 'GO' }, 'touch:go')).toBeNull()
    clock -= 118; expect(router.enqueue({ type: 'GO' }, 'touch:go')).toBeNull()
    clock += 500; expect(router.enqueue({ type: 'GO' }, 'touch:go')).toBe(2)
  })
})

describe('bounce memory across a long show', () => {
  const seenSize = (router: SerializedCommandRouter) => (router as unknown as { seen: Map<string, number> }).seen.size
  it('forgets unique native presses once they are outside the bounce window', () => {
    let clock = 5_000; const dispatched: EngineCommand[] = []
    const router = new SerializedCommandRouter(engine(dispatched), () => clock)
    for (let press = 0; press < 1_000; press += 1) {
      clock += 10
      expect(router.enqueue({ type: 'GO' }, `native:${press}`)).not.toBeNull()
    }
    // Only presses from the last 120 ms can still bounce.
    expect(seenSize(router)).toBeLessThanOrEqual(12)
    clock += 120
    expect(router.enqueue({ type: 'PANIC_FADE' }, 'touch:panic')).not.toBeNull()
    expect(seenSize(router)).toBe(1)
  })
  it('keeps suppressing a bounce that arrives among other presses', () => {
    let clock = 5_000; const dispatched: EngineCommand[] = []
    const router = new SerializedCommandRouter(engine(dispatched), () => clock)
    expect(router.enqueue({ type: 'GO' }, 'touch:go')).toBe(1)
    clock += 60; expect(router.enqueue({ type: 'PANIC_FADE' }, 'native:a')).toBe(2)
    clock += 59; expect(router.enqueue({ type: 'GO' }, 'touch:go')).toBeNull()
    expect(router.enqueue({ type: 'PANIC_FADE' }, 'native:a')).toBeNull()
    clock += 1; expect(router.enqueue({ type: 'GO' }, 'touch:go')).toBe(3)
    clock -= 30; expect(router.enqueue({ type: 'PANIC_FADE' }, 'native:a')).toBeNull()
  })
})

describe('unknown system media key names', () => {
  const input = { adapterId: 'system-media', deviceId: 'system-media', phase: 'down' as const, monotonicMs: 1, isRepeat: false }
  it.each(['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf'])('never reports built-in object property %s as an action', (inputKey) => {
    expect(diagnosticAction({ ...input, inputKey })).toBeNull()
  })
  it('keeps the real system media defaults', () => {
    expect(diagnosticAction({ ...input, inputKey: 'MEDIA_NEXT' })).toBe('GO')
  })
})
