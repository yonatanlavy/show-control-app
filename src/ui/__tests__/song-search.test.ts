import { collectionSearchMatches } from '../CollectionSearch'
import { filterLibrarySongs, type LibrarySong } from '../../music/library'

const inPlaylist = (query: string, name: string) => collectionSearchMatches(query, name)
const inFinder = (query: string, name: string) => filterLibrarySongs([{ name, categories: [] } as unknown as LibrarySong], query).length === 1

describe.each([['the playlist', inPlaylist], ['the song finder', inFinder]] as const)('searching in %s', (_where, finds) => {
  it.each([
    ['Don\u2019t', "Don't Stop Me Now"], ["don't", 'Don\u2019t Stop Me Now'], ['\u201cheroes\u201d', '"Heroes"'], ['ד"ש', 'ד\u05f4ש חם'],
    ['beyonce', 'Beyonce\u0301 - Halo'], ['cafe', 'Caf\u00e9 del Mar'], ['CORAZON', 'Coraz\u00f3n'], ['שלום', 'שָׁלוֹם עליכם'], ['بيت', 'بَيْت'],
  ])('finds what the phone\'s keyboard writes: %s in %s', (query, name) => { expect(finds(query, name)).toBe(true) })
  it('still tells different words, and Japanese sounds, apart', () => {
    expect(finds('halo', 'Hello')).toBe(false); expect(finds('かき', 'かぎ')).toBe(false); expect(finds('ガラス', 'カラス')).toBe(false); expect(finds('ガラス', 'ｶﾞﾗｽの靴')).toBe(true)
  })
})
