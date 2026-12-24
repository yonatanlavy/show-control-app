import type { SQLiteDatabase } from 'expo-sqlite'
import type { Show } from '../../src/domain'
import { newAudioCue, newShow } from '../../src/library/operations'
import { createLibraryStore } from '../../src/library/store'
import { ensureLibraryDirectories } from '../../src/storage/media-files'
import { migrateLibrary, SqliteShowRepository } from '../../src/storage/sqlite'
import { connect, libraryPath, phone, pickedFile, startPhone, stopPhone } from '../support/phone-storage'

jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual<typeof import('node:crypto')>('node:crypto').randomUUID() }))
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').fileSystem())
jest.mock('expo-sqlite', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').sqlite())
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }))
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => undefined) }))
jest.mock('../../modules/show-audio', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').audio())
jest.mock('../../modules/show-visual', () => ({ __esModule: true, default: { probeVisual: jest.fn(async () => ({ kind: 'image', width: 1, height: 1, mimeType: 'image/png' })) } }))

beforeEach(startPhone)
afterEach(stopPhone)

/** A saved library with one long playlist. */
async function longPlaylist(count: number) {
  ensureLibraryDirectories(); const show = newShow('Mind Show', () => `id-${Math.random()}`, () => '2026-12-24T00:00:00Z')
  const songs = Array.from({ length: count }, (_, index) => ({ cue: { ...newAudioCue(`media-${index}`, `Song ${index}`, () => `cue-${index}`) },
    media: { id: `media-${index}`, checksumSha256: String(index).padStart(64, '0'), localUri: `file:///songs/${index}.mp3`, bytes: 1000, durationMs: 60_000, codec: 'mp3', channels: 2, sampleRate: 44_100 } }))
  const saved: Show = { ...show, cues: Object.fromEntries(songs.map(({ cue }) => [cue.id, cue])), media: Object.fromEntries(songs.map(({ media }) => [media.id, media])), sets: [{ ...show.sets[0]!, cueOrder: songs.map(({ cue }) => cue.id) }] }
  const db = connect(libraryPath('library.db')) as unknown as SQLiteDatabase; await migrateLibrary(db, async () => undefined); await new SqliteShowRepository(db).save(saved); await db.closeAsync()
  const store = createLibraryStore(); await store.initialize(); phone.sql = []; return { store, show: saved }
}
const writes = (table: string) => phone.sql.filter((sql) => sql.startsWith(`INSERT OR REPLACE INTO ${table}`)).length

it('does not write every song again when one song of a long playlist changes', async () => {
  const { store, show } = await longPlaylist(200)
  await store.updateCue(show.id, 'cue-7', { gainDb: -12 }); expect(writes('media_assets')).toBe(0); expect(writes('shows')).toBe(1)
  await store.importAudio(show.id, show.sets[0]!.id, pickedFile('New.mp3')); expect(writes('media_assets')).toBe(1)
})
it('reads a new song twice to be sure of it, not four times', async () => {
  const { store, show } = await longPlaylist(1); phone.hashed = []
  await store.importAudio(show.id, show.sets[0]!.id, pickedFile('Three hours.wav')); expect(phone.hashed).toHaveLength(2)
})
