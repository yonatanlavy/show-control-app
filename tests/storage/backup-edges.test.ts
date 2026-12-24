import { unlinkSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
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

async function library(...songs: string[]) {
  const store = createLibraryStore(); await store.initialize(); const show = await store.createShow('Mind Show')
  for (const name of songs) await store.importAudio(show.id, show.sets[0]!.id, pickedFile(name))
  const latest = () => store.getSnapshot().shows.find((candidate) => candidate.id === show.id)!
  return { store, latest, song: (name: string) => Object.values(latest().cues).find((cue) => cue.name === name)! }
}

describe('what a backup holds', () => {
  it('leaves out songs that were deleted from their show, also when their file is gone', async () => {
    const { store, latest, song } = await library('Walk-in.mp3', 'Old finale.mp3'); const results: unknown[] = []
    const old = Object.values(latest().media).find((asset) => asset.id === (song('Old finale') as { mediaAssetId: string }).mediaAssetId)!
    await store.removeCue(latest().id, song('Old finale').id); unlinkSync(fileURLToPath(old.localUri))
    await store.exportBackup({ share: false, onResult: (value) => results.push(value) })
    expect(results).toEqual([expect.objectContaining({ songs: 1, files: 1 })])
  })
})
