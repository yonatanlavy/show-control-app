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
