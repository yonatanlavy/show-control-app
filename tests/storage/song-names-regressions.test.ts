import { importedSongName } from '../../src/library/names'

describe('song names from file names', () => {
  it.each([
    ['Mr. Blue Sky', 'Mr. Blue Sky'],
    ['Track 01. Intro', 'Track 01. Intro'],
    ['Act 2. Finale (live).mp3', 'Act 2. Finale (live)'],
    ['Overture.FLAC', 'Overture'],
    ['bows.m4a', 'bows'],
    ['Version 2.0', 'Version 2.0'],
  ])('names %p as %p, removing only a file extension', (file, name) => {
    expect(importedSongName(file)).toBe(name)
  })
})
