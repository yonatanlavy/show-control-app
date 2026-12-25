import { existsSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createLibraryStore } from '../../src/library/store'
import { phone, pickedFile, startPhone, stopPhone } from '../support/phone-storage'

jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual<typeof import('node:crypto')>('node:crypto').randomUUID() }))
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').fileSystem())
jest.mock('expo-sqlite', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').sqlite())
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }))
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => undefined) }))
jest.mock('../../modules/show-audio', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').audio())
jest.mock('../../modules/show-visual', () => ({ __esModule: true, default: { probeVisual: jest.fn(async () => ({ kind: 'image', width: 1, height: 1, mimeType: 'image/png' })) } }))

beforeEach(startPhone)
afterEach(stopPhone)

const uris = (show: { media: Readonly<Record<string, { localUri: string }>> } | undefined) => Object.values(show?.media ?? {}).map((asset) => asset.localUri)
/** An iPhone gives the app a folder with a new name after an app update; the files move with it. */
function updateApp() { const next = join(phone.root, 'documents-after-update'); renameSync(join(phone.root, 'documents'), next); phone.documents = pathToFileURL(next).href }

it('finds every song after an app update gave the library folder a new address', async () => {
  const before = createLibraryStore(); await before.initialize(); const show = await before.createShow('Mind Show')
  const saved = await before.importAudio(show.id, show.sets[0]!.id, pickedFile('Opening.mp3'))
  await before.renameShow(show.id, 'Mind Show 2'); const deleted = await before.duplicateShow(show.id); await before.removeShow(deleted.id)
  updateApp()
  const after = createLibraryStore(); await after.initialize(); const opened = after.getSnapshot().shows[0]
  expect(uris(opened)).toHaveLength(1); expect(uris(opened).every((uri) => existsSync(fileURLToPath(uri)))).toBe(true)
  // Versions, the trash and the same file added again find it too.
  expect(uris(await after.restoreRevision(show.id, saved!.revisionId))).toEqual(uris(opened)); expect(uris((await after.trash())[0])).toEqual(uris(opened))
  expect(uris((await after.importAudio(show.id, show.sets[0]!.id, pickedFile('Opening again.mp3', 'Opening.mp3')))!)).toEqual(uris(opened))
})
