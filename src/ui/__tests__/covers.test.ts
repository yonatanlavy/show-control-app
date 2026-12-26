import { coverAssets } from '../cover-assets'
import { coverOf, drawingOf, neighbourCovers, ownCover } from '../cover-choice'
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
it('never puts the same drawing beside itself, and changes only the second of two that match', () => {
  const names = Array.from({ length: 300 }, (_, index) => `Song ${index}`); const chosen = neighbourCovers(names)
  names.forEach((name, index) => { if (index) expect(chosen.get(name.toLowerCase())).not.toBe(chosen.get(names[index - 1]!.toLowerCase())) })
  // Most songs keep the cover their name finds, so a show looks the same as before.
  expect(names.filter((name) => chosen.get(name.toLowerCase()) !== ownCover(name)).length).toBeLessThan(60)
  const twin = names.find((name) => name !== 'Song 0' && ownCover(name) === ownCover('Song 0'))!; const pair = neighbourCovers(['Song 0', twin])
  expect(coverOf('Song 0', pair)).toBe(coverFor('Song 0')); expect(coverOf(twin, pair)).not.toBe(coverFor(twin)); expect(drawingOf(twin, pair)).not.toBe(drawingOf('Song 0', pair))
})
it('leaves songs with a picture of their own, and a song that is in the playlist twice, alone', () => {
  const twin = Array.from({ length: 100 }, (_, index) => `Song ${index + 1}`).find((name) => ownCover(name) === ownCover('Song 0'))!
  expect(neighbourCovers(['Song 0', null, twin]).get(twin.toLowerCase())).toBe(ownCover(twin)); expect(neighbourCovers(['Song 0', 'Song 0']).get('song 0')).toBe(ownCover('Song 0'))
})
