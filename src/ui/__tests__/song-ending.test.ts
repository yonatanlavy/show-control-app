import { isEnding } from '../CueDeck'

const song = (overrides: Partial<Parameters<typeof isEnding>[0]> = {}) => isEnding({ phase: 'running', loop: false, elapsedMs: 140_000, remainingMs: 9_500, ...overrides })

describe('the last seconds of a song', () => {
  it('starts at ten seconds and lasts to the end', () => {
    expect(song({ remainingMs: 10_001 })).toBe(false)
    expect(song({ remainingMs: 10_000 })).toBe(true)
    expect(song({ remainingMs: 0 })).toBe(true)
  })
  it('stays quiet when nothing is about to end', () => {
    expect(song({ loop: true })).toBe(false)
    expect(song({ phase: 'paused' })).toBe(false)
    expect(song({ phase: 'ready' })).toBe(false)
    expect(song({ remainingMs: null })).toBe(false)
  })
  it('leaves a short sound alone, which would be amber from its start', () => {
    expect(song({ elapsedMs: 0, remainingMs: 8_000 })).toBe(false)
    expect(song({ elapsedMs: 14_000, remainingMs: 6_000 })).toBe(false)
  })
})
