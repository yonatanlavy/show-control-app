import type { AudioEngine, EngineCommand, EngineEvent } from '../../src/audio'
import { SerializedCommandRouter } from '../../src/audio'

const subscription = { remove() {} }
function engine(dispatched: EngineCommand[]): AudioEngine {
  return { prepare: async () => undefined, dispatch: async (command) => { dispatched.push(command) }, dispatchUrgent: async (command) => { dispatched.push(command) },
    subscribe: (_listener: (event: EngineEvent) => void) => subscription, shutdown: async () => undefined }
}

describe('default router clock', () => {
  afterEach(() => jest.restoreAllMocks())

  it('measures the bounce window on the monotonic clock, not the wall clock', () => {
    let monotonic = 1_000; let wall = 1_700_000_000_000
    jest.spyOn(performance, 'now').mockImplementation(() => monotonic)
    jest.spyOn(Date, 'now').mockImplementation(() => wall)
    const router = new SerializedCommandRouter(engine([]))
    expect(router.enqueue({ type: 'GO' }, 'touch:go')).toBe(1)
    // 200 ms really pass, but network time pulls the wall clock back by 150 ms.
    monotonic += 200; wall += 50
    expect(router.enqueue({ type: 'GO' }, 'touch:go')).toBe(2)
    // A true bounce is still suppressed even when the wall clock jumps ahead.
    monotonic += 10; wall += 60_000
    expect(router.enqueue({ type: 'GO' }, 'touch:go')).toBeNull()
  })
})
