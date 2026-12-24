import { parseSeconds, tenthClock, typedClock } from '../timing'
import { operationErrorKey } from '../feedback'

describe('portable exact timing entry', () => {
  it.each(['Image cannot be decoded', 'Unsupported video', "Call to function 'ShowVisual.probeVisual' has been rejected: setDataSource failed"])('gives visual-file guidance rather than audio instructions for %s', (error) => {
    expect(operationErrorKey(error)).toBe('error.visualUnreadable')
  })
  it.each(['0.053', '0,053', '٠٫٠٥٣', '۰٫۰۵۳', ' .053 '])('preserves millisecond precision for %s', (text) => {
    expect(parseSeconds(text)).toBe(53)
  })
  it.each(['', ' ', '.', '1.', '0.0001', '-1', '+1', '1e3', 'NaN', 'Infinity', '1,2.3', '1٬000', '9007199254740991'])('rejects ambiguous or unsafe input %s', (text) => {
    expect(parseSeconds(text)).toBeNull()
  })
  it.each([['1:02.5', 62500], ['1:2', 62000], ['0:00', 0], ['90:00.053', 5400053], ['١:٠٥', 65000]] as const)('takes a clock as it is shown: %s', (text, value) => { expect(parseSeconds(text)).toBe(value) })
  it.each(['1:60', ':30', '1:', '1:2:3', '-1:00', '1:.5', '1 :00'])('rejects %s, which no clock shows', (text) => { expect(parseSeconds(text)).toBeNull() })
  it('shows every set millisecond in a field and reads its own text back', () => {
    expect([0, 100, 12340, 60000, 62500, 600000, 5400053].map(typedClock)).toEqual(['0:00', '0:00.1', '0:12.34', '1:00', '1:02.5', '10:00', '90:00.053'])
    for (const value of [0, 1, 10, 999, 59999, 60000, 3600000, 5399990]) expect(parseSeconds(typedClock(value))).toBe(value)
    expect([0, 49, 50, 59960, 5400000].map(tenthClock)).toEqual(['0:00.0', '0:00.0', '0:00.1', '1:00.0', '90:00.0'])
  })
  it('gives useful messages for actual file-size and free-storage failures', () => {
    expect(operationErrorKey('Declared file size is invalid')).toBe('error.mediaSize')
    expect(operationErrorKey('Media is empty or its file size is invalid.')).toBe('error.mediaSize')
    expect(operationErrorKey('Not enough free storage to complete this operation safely.')).toBe('error.lowStorage')
    expect(operationErrorKey('Backup SHA-256 checksum mismatch.')).toBe('error.backupInvalid')
  })
})
