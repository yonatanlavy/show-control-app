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

describe('unknown system media key names', () => {
  const input = { adapterId: 'system-media', deviceId: 'system-media', phase: 'down' as const, monotonicMs: 1, isRepeat: false }
  it.each(['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf'])('never reports built-in object property %s as an action', (inputKey) => {
    expect(diagnosticAction({ ...input, inputKey })).toBeNull()
  })
  it('keeps the real system media defaults', () => {
    expect(diagnosticAction({ ...input, inputKey: 'MEDIA_NEXT' })).toBe('GO')
  })
})
