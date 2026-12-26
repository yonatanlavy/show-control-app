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
it('keeps everything a change left alone as the same object, so the screen draws one song and not two hundred', async () => {
  const { store, show } = await longPlaylist(200); const before = store.getSnapshot().shows[0]!
  await store.updateCue(show.id, 'cue-7', { gainDb: -12 }); const after = store.getSnapshot().shows[0]!
  expect(Object.keys(after.cues).filter((id) => after.cues[id] !== before.cues[id])).toEqual(['cue-7']); expect(after.cues['cue-7']).toMatchObject({ gainDb: -12 })
  expect(Object.keys(after.media).filter((id) => after.media[id] !== before.media[id])).toEqual([]); expect(after.sets[0]).toBe(before.sets[0]); expect(after.revisionId).not.toBe(before.revisionId)
  // The same object is only a shortcut: what a caller gets back is still a copy, and the phone holds the whole show.
  const returned = await store.updateCue(show.id, 'cue-8', { gainDb: -3 }); const now = store.getSnapshot().shows[0]!; expect(returned).toEqual(now); expect(returned.cues['cue-9']).not.toBe(now.cues['cue-9'])
  const again = createLibraryStore(); await again.initialize(); expect(again.getSnapshot().shows[0]).toEqual(now)
})
it('reads a new song twice to be sure of it, not four times', async () => {
  const { store, show } = await longPlaylist(1); phone.hashed = []
  await store.importAudio(show.id, show.sets[0]!.id, pickedFile('Three hours.wav')); expect(phone.hashed).toHaveLength(2)
})
