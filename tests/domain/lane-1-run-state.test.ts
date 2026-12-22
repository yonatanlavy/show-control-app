import { transitionRunState, type RunMode } from '../../src/domain'

describe('run state under native interruption and faults', () => {
  it.each(['armed', 'running', 'paused', 'fading', 'recovery'] as RunMode[])('enters interrupted when a call interrupts %s', (mode) => {
    expect(transitionRunState(mode, 'INTERRUPT')).toBe('interrupted')
  })
  it.each(['armed', 'running', 'paused', 'fading', 'recovery'] as RunMode[])('enters fault when the engine faults during %s', (mode) => {
    expect(transitionRunState(mode, 'FAULT')).toBe('fault')
  })
})

describe('panic after the show completed', () => {
  it('accepts a late panic press without throwing or leaving the completed state', () => {
    const complete = transitionRunState('running', 'FINISH')
    expect(() => transitionRunState(complete, 'PANIC')).not.toThrow()
    expect(transitionRunState(complete, 'PANIC')).toBe('complete')
    expect(() => transitionRunState(transitionRunState(complete, 'PANIC'), 'RESUME')).toThrow()
  })
})
