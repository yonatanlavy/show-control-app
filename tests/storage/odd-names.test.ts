import { getDocumentAsync } from 'expo-document-picker'
import { numberedFiles, songTitle } from '../../src/library/names'
import { createLibraryStore } from '../../src/library/store'
import { pickedFile, startPhone, stopPhone } from '../support/phone-storage'

jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual<typeof import('node:crypto')>('node:crypto').randomUUID() }))
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').fileSystem())
jest.mock('expo-sqlite', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').sqlite())
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }))
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => undefined) }))
jest.mock('../../modules/show-audio', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').audio())
jest.mock('../../modules/show-visual', () => ({ __esModule: true, default: { probeVisual: jest.fn(async () => ({ kind: 'image', width: 1, height: 1, mimeType: 'image/png' })) } }))

beforeEach(startPhone)
afterEach(stopPhone)

async function library() {
  const store = createLibraryStore(); await store.initialize(); const show = await store.createShow('Mind Show')
  const names = () => { const latest = store.getSnapshot().shows.find((candidate) => candidate.id === show.id)!; return latest.sets[0]!.cueOrder.map((id) => latest.cues[id]!.name) }
  return { store, show, setId: show.sets[0]!.id, names }
}

it('adds a song called prototype, and lets a show or playlist be called constructor', async () => {
  const { store, show, setId, names } = await library()
  await store.importAudio(show.id, setId, pickedFile('prototype.mp3')); expect(names()).toEqual(['prototype'])
  await store.renameSet(show.id, setId, 'constructor'); await expect(store.renameShow(show.id, 'constructor')).resolves.toMatchObject({ name: 'constructor' })
})
/** Pick these files together, in this order, and read the playlist. */
async function pickTogether(files: readonly string[]) {
  const { store, show, setId, names } = await library()
  jest.mocked(getDocumentAsync).mockResolvedValueOnce({ canceled: false, assets: files.map((name) => { const file = pickedFile(name); return { uri: file.sourceUri, name, lastModified: 0 } }) })
  await store.importSongs(show.id, setId); return names()
}
it('puts songs numbered with Arabic digits in order, and shows their number once', async () => {
  const names = await pickTogether(['١٠ ختام.mp3', '٢ كشف.mp3', '٠١ دخول.mp3'])
  expect(names).toEqual(['٠١ دخول', '٢ كشف', '١٠ ختام'])
  expect(songTitle(names[0]!, 1, numberedFiles(names))).toBe('دخول')
})
it('ignores the invisible direction marks that Hebrew file names carry', async () => {
  expect(await pickTogether(['\u200f10 סיום.mp3', '2 חשיפה.mp3', '\u202b01 פתיחה\u202c.mp3'])).toEqual(['01 פתיחה', '2 חשיפה', '10 סיום'])
  // A name with nothing to see in it is no name, and a line break inside one is a space.
  expect(await pickTogether(['\u200f\u200e.mp3'])).toEqual(['Audio']); expect(await pickTogether(['Line\nbreak.mp3'])).toEqual(['Line break'])
  // Songs saved before keep their names; only what the playlist shows changes.
  expect(songTitle('\u200f01 פתיחה', 1)).toBe('פתיחה')
})
it('gives a second copy of a show, playlist or song a name of its own', async () => {
  const { store, show, setId } = await library(); await store.importAudio(show.id, setId, pickedFile('Walk-in.mp3')); const cueId = store.getSnapshot().shows[0]!.sets[0]!.cueOrder[0]!
  for (let copy = 0; copy < 3; copy += 1) { await store.duplicateShow(show.id); await store.duplicateSet(show.id, setId); await store.duplicateCue(show.id, setId, cueId) }
  const latest = store.getSnapshot().shows.find((candidate) => candidate.id === show.id)!; const copies = (name: string) => [name, `${name} copy`, `${name} copy 2`, `${name} copy 3`]
  expect(store.getSnapshot().shows.map((candidate) => candidate.name).sort()).toEqual(copies('Mind Show')); expect(latest.sets.map((set) => set.name).sort()).toEqual(copies('Mind Show'))
  expect(latest.sets[0]!.cueOrder.map((id) => latest.cues[id]!.name).sort()).toEqual(copies('Walk-in'))
})
it('names a copy in the language of the app', async () => {
  const { store, show, setId } = await library(); await store.importAudio(show.id, setId, pickedFile('Walk-in.mp3')); const cueId = store.getSnapshot().shows[0]!.sets[0]!.cueOrder[0]!
  await store.updateSettings({ locale: 'he' }); const copied = await store.duplicateCue(show.id, setId, cueId); expect(copied.cues[copied.sets[0]!.cueOrder[1]!]!.name).toBe('Walk-in עותק')
  expect((await store.duplicateSet(show.id, setId)).sets[1]!.name).toBe('Mind Show עותק')
})
