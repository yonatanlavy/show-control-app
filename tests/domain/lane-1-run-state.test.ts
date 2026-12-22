import { transitionRunState, type RunMode } from '../../src/domain'

describe('run state under native interruption and faults', () => {
  it.each(['armed', 'running', 'paused', 'fading', 'recovery'] as RunMode[])('enters interrupted when a call interrupts %s', (mode) => {
    expect(transitionRunState(mode, 'INTERRUPT')).toBe('interrupted')
  })
  it.each(['armed', 'running', 'paused', 'fading', 'recovery'] as RunMode[])('enters fault when the engine faults during %s', (mode) => {
    expect(transitionRunState(mode, 'FAULT')).toBe('fault')
  })
})
