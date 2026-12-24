import { once } from 'node:events'
import { Worker } from 'node:worker_threads'
import { createLibraryStore } from '../../src/library/store'
import { operationErrorKey } from '../../src/ui/feedback'
import { connect, libraryPath, phone, pickedFile, startPhone, stopPhone, stored } from '../support/phone-storage'

jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual<typeof import('node:crypto')>('node:crypto').randomUUID() }))
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').fileSystem())
jest.mock('expo-sqlite', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').sqlite())
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }))
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => undefined) }))
jest.mock('../../modules/show-audio', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').audio())
jest.mock('../../modules/show-visual', () => ({ __esModule: true, default: { probeVisual: jest.fn(async () => ({ kind: 'image', width: 1, height: 1, mimeType: 'image/png' })) } }))

beforeEach(startPhone)
afterEach(stopPhone)

/** The screen that Android just closed is still saving: another connection holds the library for a moment. */
async function whileAnotherSaves(ms: number, work: () => Promise<unknown>) {
  const worker = new Worker(`const { parentPort, workerData } = require('node:worker_threads'); const { DatabaseSync } = require('node:sqlite')
    const db = new DatabaseSync(workerData.file); db.exec('BEGIN IMMEDIATE'); parentPort.postMessage('holding')
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, workerData.ms); db.exec('COMMIT'); db.close()`, { eval: true, workerData: { file: libraryPath('library.db'), ms } })
  const ended = once(worker, 'exit'); await once(worker, 'message')
  try { return await work() } finally { await ended }
}

it('saves a change while the screen before it is still saving, instead of refusing it', async () => {
  const store = createLibraryStore(); await store.initialize(); const show = await store.createShow('Mind Show'); const setId = show.sets[0]!.id
  await expect(whileAnotherSaves(150, () => store.renameShow(show.id, 'Renamed'))).resolves.toMatchObject({ name: 'Renamed' })
  await whileAnotherSaves(150, () => store.importAudio(show.id, setId, pickedFile('Opening.mp3'))); await whileAnotherSaves(150, () => store.select(show.id, setId))
  const buttons = { id: 'buttons', name: 'Buttons', bindings: [] }; await whileAnotherSaves(150, () => store.saveControllerProfile(buttons)); await whileAnotherSaves(150, () => store.saveControllerProfile(buttons, undefined, buttons))
  await whileAnotherSaves(150, () => store.recordPrompt(show.id, { prompt: 'Slower', response: 'Done', kind: 'answer' })); await whileAnotherSaves(150, () => store.removeShow(show.id))
  expect(store.getSnapshot().shows).toEqual([])
})
it('keeps songs that the screen before it was still adding when the show is changed in the new screen', async () => {
  const before = createLibraryStore(); await before.initialize(); const show = await before.createShow('Mind Show'); const setId = show.sets[0]!.id
  const after = createLibraryStore(); await after.initialize()
  // The first screen's import goes on behind the second one.
  await before.importAudio(show.id, setId, pickedFile('Walk-in.mp3')); await after.renameShow(show.id, 'Renamed')
  await before.importAudio(show.id, setId, pickedFile('Finale.mp3'))
  const reopened = createLibraryStore(); await reopened.initialize(); const saved = reopened.getSnapshot().shows[0]!
  expect(saved.name).toBe('Renamed'); expect(saved.sets[0]!.cueOrder.map((id) => saved.cues[id]!.name)).toEqual(['Walk-in', 'Finale'])
  // An edit that was made on the old copy as a whole is refused, never saved over the newer show.
  const old = after.getSnapshot().shows[0]!; await before.renameShow(show.id, 'Renamed again')
  await expect(after.saveShow({ ...old, panicFadeMs: 500 })).rejects.toThrow('STALE_REVISION'); expect(after.getSnapshot().shows[0]!.name).toBe('Renamed again')
})
it('never saves over a show that changed while a long import was being copied', async () => {
  const before = createLibraryStore(); await before.initialize(); const show = await before.createShow('Mind Show'); const setId = show.sets[0]!.id
  const after = createLibraryStore(); await after.initialize()
  phone.during = async (step) => { if (step === 'move') await after.renameShow(show.id, 'Renamed') }
  await before.importAudio(show.id, setId, pickedFile('Walk-in.mp3'))
  const reopened = createLibraryStore(); await reopened.initialize(); const saved = reopened.getSnapshot().shows[0]!
  expect(saved.name).toBe('Renamed'); expect(saved.sets[0]!.cueOrder).toHaveLength(1)
})
it('lists the last change first in the version history after the phone clock was put right', async () => {
  let clock = '2026-12-24T21:00:00.000Z'; const time = jest.spyOn(Date.prototype, 'toISOString').mockImplementation(() => clock)
  try {
    const store = createLibraryStore(); await store.initialize(); const show = await store.createShow('Mind Show')
    for (let change = 1; change <= 25; change += 1) await store.renameShow(show.id, `Change ${change}`)
    // The clock ran three hours fast and is corrected before the next change.
    clock = '2026-12-24T18:05:00.000Z'; const last = await store.renameShow(show.id, 'Last change'); await store.recordPrompt(show.id, { prompt: 'First', response: '', kind: 'answer' })
    const first = await store.history(show.id); expect(first.revisions[0]!.id).toBe(last.revisionId)
    const second = await store.history(show.id, first.nextCursor!); expect(new Set([...first.revisions, ...second.revisions].map((revision) => revision.id)).size).toBe(27)
  } finally { time.mockRestore() }
})
it('does not report an import that the performer cancelled as an error', async () => {
  const store = createLibraryStore(); await store.initialize(); const show = await store.createShow('Mind Show'); const cancel = new AbortController()
  const files = ['1.mp3', '2.mp3', '3.mp3'].map((name) => pickedFile(name))
  // The app shows every rejection as a failure with Retry, except one named AbortError.
  await expect(store.importSongs(show.id, show.sets[0]!.id, { picked: files, signal: cancel.signal, onProgress: ({ done }) => { if (done === 2) cancel.abort() } })).rejects.toMatchObject({ name: 'AbortError' })
  expect(store.getSnapshot().error).toBeUndefined(); expect(store.getSnapshot().shows[0]!.sets[0]!.cueOrder).toHaveLength(1)
})
it('says that the phone is full when a change cannot be saved for lack of room', async () => {
  const store = createLibraryStore(); await store.initialize(); const show = await store.createShow('Mind Show')
  phone.full = true; phone.freeSpace = 0; await expect(store.renameShow(show.id, 'Renamed')).rejects.toThrow()
  expect(operationErrorKey(store.getSnapshot().error!)).toBe('error.lowStorage')
  phone.full = false; phone.freeSpace = 10_000_000_000; await expect(store.renameShow(show.id, 'Renamed')).resolves.toMatchObject({ name: 'Renamed' })
})
it('leaves no half copy behind when an app update finds too little room to copy the library first', async () => {
  // The library as an earlier app version saved it. An update copies it before changing anything.
  const first = createLibraryStore(); await first.initialize(); await first.createShow('Mind Show')
  const earlier = connect(libraryPath('library.db')); await earlier.execAsync("PRAGMA user_version = 2; DELETE FROM migration_ledger; INSERT INTO migration_ledger VALUES (2, '2026-10-01T00:00:00Z')")
  phone.backup = jest.fn(async (target) => { await target.execAsync('CREATE TABLE half (a TEXT)'); throw new Error('database or disk is full') })
  for (let attempt = 0; attempt < 3; attempt += 1) await expect(createLibraryStore().initialize()).rejects.toThrow('disk is full')
  expect(stored('recovery')).toEqual([])
  // A library of 40 MB does not even start on a phone with less room than that to spare.
  await earlier.runAsync('INSERT INTO show_revisions VALUES (?, ?, ?, ?, ?)', 'long history', 'gone', '2026-10-01T00:00:00Z', null, 'x'.repeat(40_000_000)); await earlier.closeAsync(); phone.freeSpace = 70_000_000
  await expect(createLibraryStore().initialize()).rejects.toThrow('free storage'); expect(phone.backup).toHaveBeenCalledTimes(3); expect(stored('recovery')).toEqual([])
})
