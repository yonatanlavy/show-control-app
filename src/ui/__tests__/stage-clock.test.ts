import { font, size } from '../../design'
import { formatTime, stageClock } from '../CueDeck'

const room = (overrides: Partial<Parameters<typeof stageClock>[0]> = {}) => stageClock({ height: 440, width: 372, figures: 4, ...overrides })

describe('the stage clock', () => {
  it('is as big as the free room allows, in three steps', () => {
    expect(room()).toBe('clock')
    expect(room({ height: size.runReadout })).toBe('clockSmall')
    expect(room({ height: size.runReadoutCompact })).toBe('time')
  })
  it('steps down for a narrow pane, a very long recording or larger text instead of being cut', () => {
    expect(room({ width: 280 })).toBe('clockSmall')
    expect(room({ width: 320, figures: 5 })).toBe('clockSmall')
    expect(room({ width: 200 })).toBe('time')
    expect(room({ height: 330 })).toBe('clock')
    expect(room({ height: 330, fontScale: 2 })).toBe('clockSmall')
  })
  it('keeps one size through a whole song, because it never looks at the digits themselves', () => {
    const sizes = new Set([599_000, 71_000, 9_000, 0].map((ms) => room({ figures: formatTime(ms)!.length - 1 })))
    expect([...sizes]).toEqual(['clock'])
  })
  it('stays readable from a distance even at its smallest', () => {
    expect(font.size.time).toBeGreaterThanOrEqual(font.size.title)
  })
})
