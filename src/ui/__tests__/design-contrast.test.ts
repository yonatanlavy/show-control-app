import { color } from '../../design'
import { themeColors } from '../../design/ThemeProvider'

/** DESIGN.md promises these numbers for every theme, so a palette change that breaks one fails here. */
function luminance(hex: string): number {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`Expected opaque sRGB color: ${hex}`)
  const [red, green, blue] = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
}
function contrast(first: string, second: string): number {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (light! + 0.05) / (dark! + 0.05)
}

describe.each(['darkBlue', 'purpleNight', 'cobra'] as const)('%s', (theme) => {
  const palette = themeColors[theme]
  const grounds = ['canvas', 'surface', 'surfaceRaised', 'control'] as const

  it.each(grounds)('keeps words readable on %s', (ground) => {
    expect(contrast(palette.text, palette[ground])).toBeGreaterThanOrEqual(7)
    expect(contrast(palette.textMuted, palette[ground])).toBeGreaterThanOrEqual(4.5)
    expect(contrast(palette.textSubtle, palette[ground])).toBeGreaterThanOrEqual(4.5)
    expect(contrast(palette.accent, palette[ground])).toBeGreaterThanOrEqual(4.5)
  })
  it('keeps chosen, warning and stopping words readable on their own fills', () => {
    expect(contrast(palette.accent, palette.accentSurface)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(palette.textMuted, palette.accentSurface)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(palette.danger, palette.dangerSurface)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(palette.textMuted, palette.warningSurface)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(palette.text, palette.successSurface)).toBeGreaterThanOrEqual(7)
  })
  it('keeps everything read on stage clear from a distance', () => {
    for (const ink of ['text', 'textMuted', 'accent', 'warning'] as const) expect(contrast(palette[ink], palette.canvas)).toBeGreaterThanOrEqual(7)
    for (const ink of ['text', 'textMuted'] as const) expect(contrast(palette[ink], palette.surface)).toBeGreaterThanOrEqual(7)
    expect(contrast(palette.text, palette.control)).toBeGreaterThanOrEqual(7)
  })
  it('keeps the light key, the marks and the outlines that carry meaning clear', () => {
    expect(contrast(palette.goInk, palette.go)).toBeGreaterThanOrEqual(7)
    expect(contrast(palette.goInk, palette.goPressed)).toBeGreaterThanOrEqual(7)
    for (const ground of ['canvas', 'surface', 'surfaceRaised'] as const) {
      expect(contrast(palette.borderStrong, palette[ground])).toBeGreaterThanOrEqual(3)
      for (const mark of ['success', 'warning', 'danger', 'accent'] as const) expect(contrast(palette[mark], palette[ground])).toBeGreaterThanOrEqual(3)
    }
  })
})

it('keeps a blacked-out stage truly black, with keys that can still be found', () => {
  expect(color.blackout).toBe('#000000')
  expect(contrast(color.textSubtle, color.blackout)).toBeGreaterThanOrEqual(4.5)
})
