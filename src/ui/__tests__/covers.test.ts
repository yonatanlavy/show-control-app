import { coverAssets } from '../cover-assets'
import { coverFor } from '../primitives'

jest.mock('../AppProvider', () => ({ useApp: () => ({ liveSession: false }) }))

it('gives a name the same drawn cover every time', () => {
  expect(coverFor('02 Opener')).toBe(coverFor('02 Opener'))
  expect(coverFor('פתיחה')).toBe(coverFor('פתיחה'))
})
it('spreads names over all twelve covers', () => {
  const used = new Set(Array.from({ length: 300 }, (_, index) => coverFor(`Song ${index}`)))
  expect(coverAssets).toHaveLength(12)
  expect(used.size).toBe(coverAssets.length)
})
