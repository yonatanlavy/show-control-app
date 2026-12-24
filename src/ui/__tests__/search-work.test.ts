import * as names from '../../library/names'
import { collectionSearchMatches } from '../CollectionSearch'

it('typing in the search prepares each song name once, not again at every letter', () => {
  const prepare = jest.spyOn(names, 'searchText')
  const songs = Array.from({ length: 500 }, (_, index) => ({ name: `${index + 1} Song about ${index % 7 ? 'rain' : 'magic'}`, notes: `Cue sheet ${index}` }))
  const find = (query: string) => songs.filter((song) => collectionSearchMatches(query, song.name, song.notes)).length
  const found = ['m', 'ma', 'mag', 'magi', 'magic'].map(find)
  expect(found.at(-1)).toBe(72); expect(prepare.mock.calls.length).toBeLessThanOrEqual(505)
  // A song that gets another name is prepared again.
  songs[1] = { ...songs[1]!, name: '2 Song about magic' }; expect(find('magic')).toBe(73)
})
