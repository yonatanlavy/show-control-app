import { copyFileSync, existsSync, mkdirSync, readdirSync, truncateSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ShowAudio from '../../modules/show-audio'
import { newAudioCue, newShow } from '../../src/library/operations'
import { createLibraryStore } from '../../src/library/store'
import { DEFAULT_LIBRARY_SETTINGS, type LibrarySnapshot } from '../../src/library/types'
import { exportLibraryBackup } from '../../src/storage/backup'
import { ensureLibraryDirectories } from '../../src/storage/media-files'
import { libraryPath, phone, pickedFile, startPhone, stopPhone, stored } from '../support/phone-storage'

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

/** Carry a finished backup to another phone with an empty library. */
async function carry(uri: string) {
  const zip = pickedFile('backup.zip'); const outside = join(phone.root, 'music', 'backup.zip'); copyFileSync(fileURLToPath(uri), outside)
  phone.documents = pathToFileURL(join(phone.root, 'other-phone')).href; copyFileSync(outside, fileURLToPath(zip.sourceUri))
  const store = createLibraryStore(); await store.initialize(); return { store, zip }
}

/** A library of songs this long. The files are empty but as big as they say, and take no room. */
function longSongs(count: number, bytes: number): LibrarySnapshot {
  ensureLibraryDirectories(); const show = newShow('Mind Show', () => `id-${Math.random()}`, () => '2026-12-24T00:00:00Z')
  const songs = Array.from({ length: count }, (_, index) => { const checksum = String(index).padStart(64, '0'); const file = libraryPath('media', `${checksum}.wav`); writeFileSync(file, ''); truncateSync(file, bytes)
    return { cue: { ...newAudioCue(`song-${index}`, `Song ${index}`, () => `cue-${index}`) }, media: { id: `song-${index}`, checksumSha256: checksum, localUri: pathToFileURL(file).href, bytes, durationMs: 60_000, codec: 'pcm', channels: 2, sampleRate: 44_100 } } })
  jest.spyOn(ShowAudio, 'sha256File').mockImplementation(async (uri) => { phone.hashed.push(uri); return /(\w{64})\.wav$/.exec(uri)![1]! })
  return { status: 'ready', saving: false, controllerProfiles: [], settings: DEFAULT_LIBRARY_SETTINGS, selectedShowId: show.id, selectedSetId: show.sets[0]!.id,
    shows: [{ ...show, cues: Object.fromEntries(songs.map(({ cue }) => [cue.id, cue])), media: Object.fromEntries(songs.map(({ media }) => [media.id, media])), sets: [{ ...show.sets[0]!, cueOrder: songs.map(({ cue }) => cue.id) }] }] }
}
afterEach(() => { jest.restoreAllMocks() })

describe('what a backup holds', () => {
  it('leaves out songs that were deleted from their show, also when their file is gone', async () => {
    const { store, latest, song } = await library('Walk-in.mp3', 'Old finale.mp3'); const results: unknown[] = []
    const old = Object.values(latest().media).find((asset) => asset.id === (song('Old finale') as { mediaAssetId: string }).mediaAssetId)!
    await store.removeCue(latest().id, song('Old finale').id); unlinkSync(fileURLToPath(old.localUri))
    await store.exportBackup({ share: false, onResult: (value) => results.push(value) })
    expect(results).toEqual([expect.objectContaining({ songs: 1, files: 1 })])
  })
  it('is named after the day on the performer\'s own clock, also just after midnight', async () => {
    // 00:30 on 24 December in Tel Aviv is still the 23rd in London.
    const local = [jest.spyOn(Date.prototype, 'getFullYear').mockReturnValue(2026), jest.spyOn(Date.prototype, 'getMonth').mockReturnValue(11), jest.spyOn(Date.prototype, 'getDate').mockReturnValue(24)]
    const utc = jest.spyOn(Date.prototype, 'toISOString').mockReturnValue('2026-12-23T22:30:00.000Z')
    try { const { store } = await library('Walk-in.mp3'); expect(await store.exportBackup({ share: false })).toMatch(/\/Show-Control-2026-12-24-[a-f0-9-]{36}\.zip$/) }
    finally { [...local, utc].forEach((spy) => spy.mockRestore()) }
  })
})

describe('room on the phone', () => {
  it('keeps the newest backup and the one before it, not every backup ever made', async () => {
    const { store } = await library('Walk-in.mp3'); const made: string[] = []
    for (let day = 1; day <= 5; day += 1) {
      const uri = await store.exportBackup({ share: false }); made.push(uri.split('/').at(-1)!)
      const saved = new Date(Date.now() - (10 - day) * 86_400_000); utimesSync(fileURLToPath(uri), saved, saved)
    }
    expect(stored('backups').sort()).toEqual(made.slice(-2).sort())
  })
  it('leaves no copied song behind when a restore is cancelled or a song cannot be saved', async () => {
    const { store } = await library('Walk-in.mp3', 'Finale.mp3')
    const other = await carry(await store.exportBackup({ share: false })); const cancel = new AbortController()
    // Cancel once the files are in place and only the last step, the saving, is left.
    await expect(other.store.importBackup(other.zip, { signal: cancel.signal, onProgress: ({ stage }) => { if (stage === 'saving') cancel.abort() } })).rejects.toThrow()
    expect(stored('media')).toEqual([])
    const show = await other.store.createShow('New'); phone.fail = (step, sql) => { if (step === 'sql' && sql.startsWith('INSERT OR REPLACE INTO shows')) throw new Error('database or disk is full') }
    await expect(other.store.importAudio(show.id, show.sets[0]!.id, pickedFile('Reveal.mp3'))).rejects.toThrow('disk is full'); expect(stored('media')).toEqual([])
    // A song that is saved, and one that another show already uses, stay where they are.
    phone.fail = () => undefined; await other.store.importAudio(show.id, show.sets[0]!.id, pickedFile('Reveal.mp3')); const kept = stored('media'); expect(kept).toHaveLength(1)
    phone.fail = (step, sql) => { if (step === 'sql' && sql.startsWith('INSERT OR REPLACE INTO shows')) throw new Error('database or disk is full') }
    await expect(other.store.importAudio(show.id, show.sets[0]!.id, pickedFile('Reveal.mp3'))).rejects.toThrow('disk is full'); expect(stored('media')).toEqual(kept)
  })
})

describe('the copies the file picker makes', () => {
  const picked = () => readdirSync(join(phone.root, 'cache', 'DocumentPicker'))
  it('are gone once the song, or the restored backup, is in the library, and stay while a file waits for Retry', async () => {
    const { store, latest } = await library(); const set = latest().sets[0]!.id
    const result = await store.importSongs(latest().id, set, { picked: [pickedFile('1.mp3'), pickedFile('2.mp3'), pickedFile('empty.mp3', '')] })
    expect(result!.added).toEqual(['1', '2']); expect(picked()).toHaveLength(1)
    writeFileSync(fileURLToPath(result!.failures[0]!.file.sourceUri), 'whole again'); await store.importSongs(latest().id, set, { picked: [result!.failures[0]!.file] }); expect(picked()).toEqual([])
    const other = await carry(await store.exportBackup({ share: false })); await other.store.importBackup(other.zip); expect(picked()).toEqual([])
    // A song that was not picked, such as a finished download, is not the picker's to remove.
    const own = join(phone.root, 'music', 'own.mp3'); writeFileSync(own, 'own'); const show = other.store.getSnapshot().shows[0]!
    await other.store.importAudio(show.id, show.sets[0]!.id, { sourceUri: pathToFileURL(own).href, displayName: 'own.mp3' }); expect(existsSync(own)).toBe(true)
  })
})

describe('after the app was closed in the middle of a restore', () => {
  it('frees the half-restored files the next time the app opens, not a day later', async () => {
    ensureLibraryDirectories(); const half = libraryPath('staging', '3f0c1a52-6a0e-4c5e-9a43-0d8f8f0e7a11'); mkdirSync(join(half, 'media'), { recursive: true })
    const files = [join(half, 'archive.zip'), join(half, 'media', `${'a'.repeat(64)}.wav`), libraryPath('staging', '9d2b7c14-1f7b-4a0a-8f6e-5b1f2c3d4e5f.stage')]
    const minutesAgo = new Date(Date.now() - 5 * 60_000); for (const file of files) writeFileSync(file, 'half'); for (const entry of [...files, join(half, 'media'), half]) utimesSync(entry, minutesAgo, minutesAgo)
    await createLibraryStore().initialize()
    expect(stored('staging')).toEqual([])
  })
})

describe('very large libraries', () => {
  it('says at once that a library is too big for one backup, before reading a single song', async () => {
    await expect(exportLibraryBackup(longSongs(5, 900_000_000), { share: false })).rejects.toThrow('size limit')
    expect(phone.hashed).toEqual([]); expect(stored('backups')).toEqual([])
  })
  it('backs up a library that holds one three-hour recording', async () => {
    // Three hours at CD quality are 1.9 GB. Stop where the writing starts: the refusal came before.
    const cancel = new AbortController(); const library = longSongs(1, 1_900_000_000)
    await expect(exportLibraryBackup(library, { share: false, signal: cancel.signal, onProgress: ({ stage }) => { if (stage === 'writing') cancel.abort() } })).rejects.toMatchObject({ name: 'AbortError' })
    expect(phone.hashed).toHaveLength(1)
  })
  it('backs up a library of more than 500 songs', async () => {
    const cancel = new AbortController(); const library = longSongs(600, 1_000)
    await expect(exportLibraryBackup(library, { share: false, signal: cancel.signal, onProgress: ({ stage }) => { if (stage === 'writing') cancel.abort() } })).rejects.toMatchObject({ name: 'AbortError' })
    expect(phone.hashed).toHaveLength(600)
  })
})
