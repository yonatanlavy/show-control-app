import { compileRunSnapshot, type AudioCue } from '../../src/domain'
import { createLibraryStore } from '../../src/library/store'
import { recipe } from '../../src/library/mixing'
import type { LibraryStore } from '../../src/library'
import { exportLibraryBackup } from '../../src/storage/backup'
import { phone, pickedFile, startPhone, stopPhone, stored } from '../support/phone-storage'

jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual<typeof import('node:crypto')>('node:crypto').randomUUID() }))
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').fileSystem())
jest.mock('expo-sqlite', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').sqlite())
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }))
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => undefined) }))
jest.mock('../../modules/show-audio', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').audio())
jest.mock('../../modules/show-visual', () => ({ __esModule: true, default: { probeVisual: jest.fn(async () => ({ kind: 'image', width: 1, height: 1, mimeType: 'image/png' })) } }))

beforeEach(startPhone)
afterEach(stopPhone)

async function playlist(...names: string[]) {
  const store = createLibraryStore(); await store.initialize(); const show = await store.createShow('Mind Show'); const setId = show.sets[0]!.id
  await store.importSongs(show.id, setId, { picked: names.map((name) => pickedFile(`${name}.mp3`)) })
  const now = () => store.getSnapshot().shows[0]!; const ids = () => now().sets[0]!.cueOrder
  return { store, showId: show.id, setId, now, ids, song: (id: string) => now().cues[id] as AudioCue, names: () => ids().map((id) => now().cues[id]!.name) }
}
const wavs = () => stored('media').filter((name) => name.endsWith('.wav'))
/** The app was closed and is started again: nothing it only remembered is left, the phone's files are. */
async function nextRun() {
  jest.resetModules(); Object.assign(jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').phone, phone)
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const store = (require('../../src/library/store') as typeof import('../../src/library/store')).createLibraryStore(); await store.initialize(); return store
}
const reopened = async () => { const store: LibraryStore = createLibraryStore(); await store.initialize(); await store.clearError(); return store }

it('makes one song and its recording in one step, and leaves nothing half done', async () => {
  const page = await playlist('01 Rain', '02 Thunder', '03 Finale'); const before = page.now().revisionId; const shares: number[] = []
  const id = await page.store.combineSongs(page.showId, page.setId, page.ids().slice(0, 2), { onProgress: (share) => shares.push(share) })
  expect(page.names()).toEqual(['Rain + Thunder', '03 Finale']); const piece = page.song(id); const recording = page.now().media[piece.mediaAssetId]!
  expect(recording).toMatchObject({ durationMs: 58_000, codec: 'audio/raw' }); expect(wavs()).toEqual([`${recording.checksumSha256}.wav`]); expect(stored('staging')).toEqual([])
  // One step in the history, and one copy of the file: what the phone wrote itself is only given its name.
  expect((await page.store.history(page.showId)).revisions[1]!.id).toBe(before); expect(phone.mixes).toHaveLength(1)
})
it('changes nothing when it is called off or fails, and leaves no file behind', async () => {
  const page = await playlist('Rain', 'Thunder'); const before = JSON.stringify(page.now()); const cancel = new AbortController()
  phone.during = async (step) => { if (step === 'mix') { cancel.abort(); await Promise.resolve() } }
  await expect(page.store.combineSongs(page.showId, page.setId, page.ids(), { signal: cancel.signal })).rejects.toMatchObject({ name: 'AbortError' }); expect(page.store.getSnapshot().error).toBeUndefined()
  phone.during = async () => undefined; phone.fail = (step) => { if (step === 'mix') throw new Error('Not enough free storage to put the songs together.') }
  await expect(page.store.combineSongs(page.showId, page.setId, page.ids())).rejects.toThrow('free storage'); phone.fail = (step, detail) => { if (step === 'sql' && detail.startsWith('INSERT OR REPLACE INTO shows')) throw new Error('database or disk is full') }
  await expect(page.store.combineSongs(page.showId, page.setId, page.ids())).rejects.toThrow(); phone.fail = () => undefined
  expect(JSON.stringify(page.now())).toBe(before); expect(wavs()).toEqual([]); expect(stored('staging')).toEqual([])
})
it('records again only what is heard, and saves a volume or a last fade without it', async () => {
  const page = await playlist('Rain', 'Thunder'); const id = await page.store.combineSongs(page.showId, page.setId, page.ids()); const mix = () => recipe(page.song(id), page.now().media)
  const [first, second] = mix().parts
  await page.store.saveMix(page.showId, page.setId, id, { ...mix(), parts: [first!, { ...second!, song: { ...second!.song, fadeOutMs: 6000 } }] }); expect(phone.mixes).toHaveLength(1); expect(page.song(id).fadeOutMs).toBe(6000)
  const old = page.song(id).mediaAssetId
  await page.store.saveMix(page.showId, page.setId, id, { ...mix(), parts: [{ ...mix().parts[0]!, join: { kind: 'fade', ms: 3000 } }, mix().parts[1]!] })
  expect(phone.mixes).toHaveLength(2); expect(page.song(id).mediaAssetId).not.toBe(old); expect(page.now().media[old]).toBeUndefined(); expect(page.now().media[page.song(id).mediaAssetId]!.durationMs).toBe(60_000)
})
it('clears old recordings away when the app opens, and makes one again for a version that needs it', async () => {
  const page = await playlist('Rain', 'Thunder'); const id = await page.store.combineSongs(page.showId, page.setId, page.ids()); const first = page.now()
  const mix = recipe(page.song(id), first.media); await page.store.saveMix(page.showId, page.setId, id, { ...mix, parts: mix.parts.map((part, index) => index ? part : { ...part, join: { kind: 'cut' as const } }) })
  expect(wavs()).toHaveLength(2)
  // Within one run of the app nothing is cleared away, so Undo is always quick. The next run knows nothing of these files.
  const store = await nextRun(); await store.select(page.showId)
  expect(wavs()).toHaveLength(1)
  const restored = await store.restoreRevision(page.showId, first.revisionId); const piece = restored.cues[id] as AudioCue
  expect(wavs()).toHaveLength(2); expect(wavs()).toContain(`${restored.media[piece.mediaAssetId]!.checksumSha256}.wav`); expect(piece.mix!.parts[0]!.join).toEqual({ kind: 'crossfade', ms: 2000 })
})
it('keeps the recording of a deleted show, which can still come back', async () => {
  const page = await playlist('Rain', 'Thunder'); await page.store.combineSongs(page.showId, page.setId, page.ids()); await page.store.removeShow(page.showId)
  const store = await nextRun(); await store.restoreDeletedShow(page.showId); expect(wavs()).toHaveLength(1)
})
it('is the same song after the app is closed and opened, and after it was copied', async () => {
  const page = await playlist('Rain', 'Thunder', 'Finale'); const id = await page.store.combineSongs(page.showId, page.setId, page.ids().slice(0, 2)); await page.store.duplicateCue(page.showId, page.setId, id); await page.store.duplicateSet(page.showId, page.setId)
  const store = await reopened(); const show = store.getSnapshot().shows[0]!; expect(show).toEqual(page.now()); expect(Object.values(show.cues).filter((cue) => cue.type === 'audio' && cue.mix)).toHaveLength(4); expect(wavs()).toHaveLength(1)
  const other = await store.createShow('Second show'); const copied = await store.copyLibrarySong(show.id, id, other.id, other.sets[0]!.id); const cue = Object.values(copied.cues)[0] as AudioCue
  expect(Object.keys(copied.media)).toHaveLength(3); expect((await store.takeApart(other.id, cue.id)).sets[0]!.cueOrder).toHaveLength(2)
})
it('leaves the buttons of a remote as they are, so an older version needs no repair', async () => {
  const page = await playlist('Rain', 'Thunder', 'Finale'); const [rain, thunder] = page.ids(); const profile = `profile-${page.showId}`; const bind = (inputKey: string, command: object) => ({ inputKey, command }) as never
  await page.store.saveControllerProfile({ id: profile, name: 'Buttons', bindings: [bind('a', { type: 'GO' }), bind('b', { type: 'PANIC_FADE' }), bind('c', { type: 'PLAY', cueId: thunder })] }, page.showId); const before = page.now().revisionId
  const started = () => { const result = compileRunSnapshot(page.now(), page.setId, page.store.getSnapshot().controllerProfiles); return result.ok ? result.snapshot.controllerProfile!.bindings[2]!.command : result.issues }
  const id = await page.store.combineSongs(page.showId, page.setId, [rain!, thunder!]); expect(started()).toEqual({ type: 'PLAY', cueId: id })
  await page.store.restoreRevision(page.showId, before); expect(started()).toEqual({ type: 'PLAY', cueId: thunder })
})
it('keeps one recording to go back to while a piece is being changed, not one for every change', async () => {
  const page = await playlist('Rain', 'Thunder'); const id = await page.store.combineSongs(page.showId, page.setId, page.ids()); const { mix } = page.song(id)
  const versions: string[] = []; for (const ms of [500, 1000, 1500, 2500]) { versions.push(page.now().revisionId); await page.store.saveMix(page.showId, page.setId, id, { ...mix!, parts: [{ ...mix!.parts[0]!, join: { kind: 'fade', ms } }, mix!.parts[1]!] }) }
  expect(wavs()).toHaveLength(2); expect(wavs()).toContain(`${page.now().media[page.song(id).mediaAssetId]!.checksumSha256}.wav`)
  // An older version still comes back whole: its recording is made again.
  await page.store.restoreRevision(page.showId, versions[1]!); expect(page.song(id).mix!.parts[0]!.join).toEqual({ kind: 'fade', ms: 500 }); expect(stored('media')).toContain(`${page.now().media[page.song(id).mediaAssetId]!.checksumSha256}.wav`)
})
it('never clears away a recording that an older version has as a song of its own', async () => {
  const page = await playlist('Rain', 'Thunder', 'Finale'); const id = await page.store.combineSongs(page.showId, page.setId, page.ids().slice(0, 2)); const first = page.now().media[page.song(id).mediaAssetId]!
  // With its beginning cut off, only the recording says how the piece sounds. It goes into the next one as it is.
  await page.store.updateCue(page.showId, id, { trimInMs: 5000 }); const again = await page.store.combineSongs(page.showId, page.setId, page.ids()); expect(page.song(again).mix!.parts).toHaveLength(2); const before = page.now().revisionId
  await page.store.removeCue(page.showId, again); expect(page.now().media[first.id]).toBeUndefined()
  const later = await nextRun(); await later.select(null).catch(() => undefined); expect(stored('media')).toContain(`${first.checksumSha256}.wav`)
  await expect(later.restoreRevision(page.showId, before)).resolves.toBeTruthy()
})
it('travels in a backup together with its songs, and can be changed on the other phone', async () => {
  const page = await playlist('Rain', 'Thunder'); const id = await page.store.combineSongs(page.showId, page.setId, page.ids())
  const uri = await exportLibraryBackup(page.store.getSnapshot(), { share: false }); await page.store.importBackup({ sourceUri: uri, displayName: 'backup.zip' })
  const restored = page.store.getSnapshot().shows.find((show) => show.id !== page.showId)!; const piece = restored.cues[id] as AudioCue
  expect(piece.mix!.parts.map((part) => part.song.name)).toEqual(['Rain', 'Thunder']); expect(Object.keys(restored.media)).toHaveLength(3)
  await expect(page.store.saveMix(restored.id, restored.sets[0]!.id, id, { ...piece.mix!, parts: [{ ...piece.mix!.parts[0]!, join: { kind: 'cut' } }, piece.mix!.parts[1]!] })).resolves.toBeTruthy()
})
it('lets a join be heard without saving anything, and takes the excerpt away afterwards', async () => {
  const page = await playlist('Rain', 'Thunder'); const id = await page.store.combineSongs(page.showId, page.setId, page.ids()); const revision = page.now().revisionId
  const heard = await page.store.excerpt(page.showId, recipe(page.song(id), page.now().media), { fromMs: 24_000, toMs: 34_000 }); expect(heard.asset.durationMs).toBe(10_000); expect(stored('staging')).toHaveLength(1)
  heard.release(); await Promise.resolve(); expect(stored('staging')).toEqual([]); expect(page.now().revisionId).toBe(revision); expect(wavs()).toHaveLength(1)
})
it('says so when more is put together than a phone should hold', async () => {
  const page = await playlist('Rain', 'Thunder'); const id = await page.store.combineSongs(page.showId, page.setId, page.ids()); const mix = recipe(page.song(id), page.now().media)
  await expect(page.store.saveMix(page.showId, page.setId, id, { layout: 'timeline', parts: [mix.parts[0]!, { ...mix.parts[1]!, startMs: 3 * 3_600_000 }] })).rejects.toThrow('MIX_TOO_LONG')
  await expect(page.store.saveMix(page.showId, page.setId, id, { layout: 'timeline', parts: Array.from({ length: 65 }, (_, index) => ({ song: { ...mix.parts[0]!.song, id: `p${index}` }, startMs: index * 1000 })) })).rejects.toThrow('MIX_TOO_MANY'); expect(wavs()).toHaveLength(1)
})
