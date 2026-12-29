import { createHash } from 'node:crypto'
import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

/**
 * A phone's private storage on a temporary folder: real files, a real library database, and the counters the
 * storage tests read. Expo's modules are replaced by these in `jest.mock`; nothing here decides anything.
 */
export const phone = {
  root: '', documents: '', cache: '', freeSpace: 10_000_000_000, copies: 0, hashed: [] as string[], sql: [] as string[],
  /** Nothing more fits. SQLite then ends the transaction by itself, as it does on a really full disk. */
  full: false,
  /** Throw from any file or database step, by name. */
  fail: (_step: string, _detail: string): void => undefined,
  /** SQLite's own copy of the library, made before an update changes it. */
  backup: async (_target: { execAsync(sql: string): Promise<void> }): Promise<void> => { throw new Error('Not used') },
  /** Let something else happen while a file is being copied or moved. */
  during: async (_step: string): Promise<void> => undefined,
  probe: { durationMs: 30_000, codec: 'pcm', channels: 1, sampleRate: 44_100 },
  /** Every recording of a combined song that was asked for, and those that were called off. */
  mixes: [] as MixJob[], stopped: new Set<string>(),
}
const path = (uri: string) => fileURLToPath(uri)
const joined = (parts: readonly (string | { uri: string })[]) => parts.map((part) => typeof part === 'string' ? part : part.uri).reduce((base, part) => `${base.replace(/\/$/, '')}/${part}`, '').slice(1)

class PhoneFile {
  uri: string
  constructor(...parts: (string | { uri: string })[]) { this.uri = joined(parts) }
  get name() { return this.uri.split('/').at(-1)! }
  get exists() { return fs.existsSync(path(this.uri)) }
  get size() { return this.exists ? fs.statSync(path(this.uri)).size : 0 }
  create() { fs.mkdirSync(dirname(path(this.uri)), { recursive: true }); fs.writeFileSync(path(this.uri), new Uint8Array(), { flag: 'wx' }) }
  async copy(target: PhoneFile) { await phone.during('copy'); phone.fail('copy', this.uri); phone.copies += 1; fs.copyFileSync(path(this.uri), path(target.uri)) }
  async move(target: PhoneFile) { await phone.during('move'); phone.fail('move', this.uri); fs.renameSync(path(this.uri), path(target.uri)); this.uri = target.uri }
  delete() { phone.fail('delete', this.uri); fs.unlinkSync(path(this.uri)) }
  async text() { return fs.readFileSync(path(this.uri), 'utf8') }
  write(content: string) { phone.fail('write', this.uri); if (phone.full) throw new Error('No space left on device'); fs.writeFileSync(path(this.uri), content) }
  info() { return { modificationTime: fs.statSync(path(this.uri)).mtimeMs } }
  open() {
    const fd = fs.openSync(path(this.uri), 'r+')
    return { offset: 0,
      readBytes(length: number) { const data = Buffer.alloc(length); const count = fs.readSync(fd, data, 0, length, this.offset); this.offset += count; return data.subarray(0, count) },
      writeBytes(bytes: Uint8Array) { phone.fail('write', ''); this.offset += fs.writeSync(fd, bytes, 0, bytes.length, this.offset) }, close() { fs.closeSync(fd) } }
  }
}
class PhoneDirectory {
  uri: string
  constructor(...parts: (string | { uri: string })[]) { this.uri = joined(parts) }
  get name() { return this.uri.split('/').filter(Boolean).at(-1)! }
  get exists() { return fs.existsSync(path(this.uri)) }
  create() { fs.mkdirSync(path(this.uri), { recursive: true }) }
  info() { return { modificationTime: fs.statSync(path(this.uri)).mtimeMs } }
  list() { return fs.readdirSync(path(this.uri)).map((name) => fs.statSync(join(path(this.uri), name)).isDirectory() ? new PhoneDirectory(this, name) : new PhoneFile(this, name)) }
  delete() { fs.rmSync(path(this.uri), { recursive: true }) }
}
export const fileSystem = () => ({ File: PhoneFile, Directory: PhoneDirectory, Paths: {
  get document() { return new PhoneDirectory(phone.documents) }, get cache() { return new PhoneDirectory(phone.cache) }, get availableDiskSpace() { return phone.freeSpace } } })

const open = new Set<DatabaseSync>()
/** Expo's shape over node:sqlite. An exclusive transaction is its own connection, as on a phone. */
export function connect(file: string) {
  const raw = new DatabaseSync(file); open.add(raw)
  const values = (input: unknown[]) => (Array.isArray(input[0]) ? input[0] : input) as (string | number | null)[]
  const seen = (sql: string) => {
    phone.sql.push(sql); phone.fail('sql', sql)
    if (phone.full && sql === 'COMMIT') { raw.exec('ROLLBACK'); throw new Error('database or disk is full') }
  }
  const close = () => { if (open.delete(raw)) raw.close() }
  // Node's own errors belong to another realm inside Jest; the app must see an ordinary Error, as from Expo.
  const run = <T>(step: () => T): T => { try { return step() } catch (error) { throw new Error((error as Error).message) } }
  const port = {
    execAsync: async (sql: string) => { seen(sql); run(() => raw.exec(sql)) },
    runAsync: async (sql: string, ...input: unknown[]) => { seen(sql); return run(() => raw.prepare(sql).run(...values(input))) },
    getFirstAsync: async (sql: string, ...input: unknown[]) => { seen(sql); return run(() => raw.prepare(sql).get(...values(input))) ?? null },
    getAllAsync: async (sql: string, ...input: unknown[]) => { seen(sql); return run(() => raw.prepare(sql).all(...values(input))) },
    withExclusiveTransactionAsync: async (work: (tx: unknown) => Promise<void>) => {
      const tx = connect(file)
      try { await tx.execAsync('BEGIN'); await work(tx); await tx.execAsync('COMMIT') } catch (error) { await tx.execAsync('ROLLBACK'); throw error } finally { await tx.closeAsync() }
    },
    closeAsync: async () => close(),
  }
  return port
}
export const sqlite = () => ({
  openDatabaseAsync: async (name: string, _options: unknown, directory: string) => connect(join(path(directory), name)),
  backupDatabaseAsync: ({ destDatabase }: { destDatabase: { execAsync(sql: string): Promise<void> } }) => phone.backup(destDatabase),
  deleteDatabaseAsync: async (name: string, directory: string) => { fs.unlinkSync(join(path(directory), name)) },
})
interface MixJob { jobId: string; outputUri: string; fromMs?: number; toMs?: number; parts: { uri: string; startMs: number; lengthMs: number }[] }
export const audio = () => ({ __esModule: true, default: {
  probeMedia: async (uri: string) => { const made = /^MIX (\d+)\n/.exec(fs.readFileSync(path(uri), 'latin1').slice(0, 40)); return made ? { durationMs: Number(made[1]), codec: 'audio/raw', channels: 2, sampleRate: 48_000 } : phone.probe },
  /** The recording says what was asked for, so the same songs give the same file and any other mix another one. */
  renderMix: async (job: MixJob) => {
    phone.mixes.push(job); await phone.during('mix'); phone.fail('mix', job.outputUri); if (phone.stopped.has(job.jobId)) throw new Error('MIX_CANCELLED')
    if (job.parts.some((part) => !fs.existsSync(path(part.uri)))) throw new Error('A part is missing.')
    const end = Math.max(...job.parts.map((part) => part.startMs + part.lengthMs)); const durationMs = Math.min(end, job.toMs ?? end) - (job.fromMs ?? 0)
    fs.writeFileSync(path(job.outputUri), `MIX ${durationMs}\n${JSON.stringify({ ...job, jobId: '', outputUri: '' })}`); return { durationMs, bytes: fs.statSync(path(job.outputUri)).size, channels: 2, sampleRate: 48_000 }
  },
  mixProgress: async () => 0.5,
  cancelMix: async (jobId: string) => { phone.stopped.add(jobId) },
  releaseMixes: async () => true,
  sha256File: async (uri: string) => { phone.hashed.push(uri); return createHash('sha256').update(fs.readFileSync(path(uri))).digest('hex') },
} })

export function startPhone() {
  phone.root = fs.mkdtempSync(join(tmpdir(), 'show-phone-')); phone.documents = pathToFileURL(join(phone.root, 'documents')).href; phone.cache = pathToFileURL(join(phone.root, 'cache')).href
  fs.mkdirSync(join(phone.root, 'documents')); fs.mkdirSync(join(phone.root, 'cache', 'DocumentPicker'), { recursive: true }); fs.mkdirSync(join(phone.root, 'music'))
  phone.freeSpace = 10_000_000_000; phone.copies = 0; phone.hashed = []; phone.sql = []; phone.fail = () => undefined; phone.full = false; phone.during = async () => undefined; phone.mixes = []; phone.stopped.clear()
  phone.probe = { durationMs: 30_000, codec: 'pcm', channels: 1, sampleRate: 44_100 }
}
export function stopPhone() {
  open.forEach((raw) => raw.close()); open.clear()
  if (!resolve(phone.root).startsWith(resolve(join(tmpdir(), 'show-phone-')))) throw new Error('Unexpected test cleanup path')
  fs.rmSync(phone.root, { recursive: true, force: true })
}
/** A file as the system picker hands it over: a private copy in the app's cache. */
export function pickedFile(name: string, contents: string | Uint8Array = name) {
  const file = join(phone.root, 'cache', 'DocumentPicker', `${createHash('sha256').update(name).digest('hex').slice(0, 12)}.${/\.(\w+)$/.exec(name)?.[1] ?? 'bin'}`)
  fs.writeFileSync(file, contents); return { sourceUri: pathToFileURL(file).href, displayName: name }
}
export const libraryPath = (...parts: string[]) => join(path(phone.documents), 'show-control-library', ...parts)
/** Bytes and files of one library folder. */
export const stored = (folder: string) => fs.readdirSync(libraryPath(folder))
