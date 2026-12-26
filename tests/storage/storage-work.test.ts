import * as fs from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { SQLiteDatabase } from 'expo-sqlite'
import type { Show } from '../../src/domain'
import { newAudioCue, newShow } from '../../src/library/operations'
import { createLibraryStore } from '../../src/library/store'
import { setCriticalSessionActive } from '../../src/runtime/critical-session-gate'
import { ensureLibraryDirectories } from '../../src/storage/media-files'
import { migrateLibrary, SqliteShowRepository } from '../../src/storage/sqlite'
import { operationErrorKey } from '../../src/ui/feedback'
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
/** Writes over one page of the closed library, as a phone that lost power does. */
function damage(table: string) {
  const file = libraryPath('library.db'); const raw = new DatabaseSync(file); raw.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  const page = Number((raw.prepare('SELECT rootpage FROM sqlite_master WHERE name = ?').get(table) as { rootpage: number }).rootpage); const size = Number((raw.prepare('PRAGMA page_size').get() as { page_size: number }).page_size); raw.close()
  const bytes = fs.readFileSync(file); bytes.fill(0xff, (page - 1) * size, page * size); fs.writeFileSync(file, bytes)
}
it('opens the shows of a library whose earlier versions are damaged, says so, and writes nothing more into it', async () => {
  const { show } = await longPlaylist(3); damage('show_revisions'); const store = createLibraryStore(); await store.initialize()
  expect(store.getSnapshot()).toMatchObject({ status: 'ready' }); expect(store.getSnapshot().shows[0]!.cues).toEqual(show.cues)
  phone.sql = []; await expect(store.renameShow(show.id, 'Renamed')).rejects.toThrow('LIBRARY_DAMAGED'); await expect(store.updateSettings({ theme: 'cobra' })).rejects.toThrow('LIBRARY_DAMAGED')
  expect(phone.sql.filter((sql) => /INSERT|UPDATE|DELETE/.test(sql))).toEqual([]); expect(store.getSnapshot().shows[0]!.name).toBe('Mind Show')
  expect(operationErrorKey(store.getSnapshot().error!)).toBe('error.libraryDamaged'); store.clearError(); expect(store.getSnapshot().error).toBeUndefined()
  // A backup only reads. It is the way out, so it is never refused for this.
  await store.exportBackup().catch((error: Error) => { expect(error.message).not.toMatch(/LIBRARY_DAMAGED/) })
})
it('says that the library is damaged as soon as it knows, but never on stage', async () => {
  await longPlaylist(3); damage('show_revisions'); const settled = async () => { for (let turn = 0; turn < 20; turn += 1) await new Promise((resolve) => setImmediate(resolve)) }
  const store = createLibraryStore(); await store.initialize(); await settled(); expect(store.getSnapshot().error).toMatch(/^LIBRARY_DAMAGED/)
  const later = createLibraryStore(); await later.initialize(); setCriticalSessionActive(true)
  try { await settled(); expect(later.getSnapshot()).toMatchObject({ status: 'ready' }); expect(later.getSnapshot().error).toBeUndefined() } finally { setCriticalSessionActive(false) }
  await expect(later.renameShow(later.getSnapshot().shows[0]!.id, 'Renamed')).rejects.toThrow('LIBRARY_DAMAGED')
})
it('refuses to open a library whose shows themselves are damaged', async () => {
  await longPlaylist(200); damage('shows'); const store = createLibraryStore(); await expect(store.initialize()).rejects.toThrow(/integrity|malformed/); expect(store.getSnapshot().status).toBe('error')
})
