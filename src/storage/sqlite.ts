import type { SQLiteDatabase } from 'expo-sqlite';
import type { ControllerProfile, MediaAsset, Show } from '../domain';
import { copyDocument, upgradeShowDocument } from '../library/operations';
import { DEFAULT_LIBRARY_SETTINGS, REVISION_HISTORY_PAGE_SIZE, type AssistantPromptInput, type AssistantPromptKind, type AssistantPromptRecord, type DevicePreference, type LibrarySettings, type RevisionHistoryCursor, type RevisionHistoryPage, type ShowRevision } from '../library/types';
import { importCancelled, migrateSqlite, SQLITE_MIGRATIONS, type MediaAssetRepository, type ShowRepository, type ShowSummary, type SqliteDriver, type SqliteExecutor, type SqlValueMap } from './contracts';
import { atHome, showAtHome } from './library-home';

export const LIBRARY_SQLITE_MIGRATIONS = [...SQLITE_MIGRATIONS, { version: 2, name: 'oms-revisions-settings-recovery', statements: [
  'CREATE TABLE IF NOT EXISTS show_revisions (id TEXT PRIMARY KEY NOT NULL, show_id TEXT NOT NULL, created_at TEXT NOT NULL, prompt TEXT, document_json TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS revision_show_time ON show_revisions(show_id, created_at DESC)',
  'CREATE TABLE IF NOT EXISTS library_settings (key TEXT PRIMARY KEY NOT NULL, value_json TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS deleted_shows (id TEXT PRIMARY KEY NOT NULL, deleted_at TEXT NOT NULL, document_json TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS migration_ledger (version INTEGER PRIMARY KEY NOT NULL, applied_at TEXT NOT NULL)',
] }, { version: 3, name: 'complete-assistant-prompt-history', statements: [
  "CREATE TABLE IF NOT EXISTS assistant_prompts (id TEXT PRIMARY KEY NOT NULL, show_id TEXT NOT NULL, created_at TEXT NOT NULL, prompt TEXT NOT NULL, response TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('answer','clarification','edit','generateArtwork','generateMusic')), before_revision_id TEXT)",
  'CREATE INDEX IF NOT EXISTS assistant_prompt_show_time ON assistant_prompts(show_id, created_at DESC)',
] }] as const;
export const LIBRARY_DATABASE_VERSION = 3;
type SQLConnection = Pick<SQLiteDatabase, 'runAsync' | 'getFirstAsync' | 'getAllAsync' | 'execAsync'>;
/** This is connection-local; Expo exclusive transactions open a separate handle. */
export async function configureLibraryBusyTimeout(db: Pick<SQLiteDatabase, 'execAsync'>): Promise<void> {
  await db.execAsync('PRAGMA busy_timeout = 1000');
}
type Transaction = Parameters<Parameters<SQLiteDatabase['withExclusiveTransactionAsync']>[0]>[0];
/** Each save has its own connection, and it must wait its turn too: Android can open a new screen while the last one still saves. */
export async function saveTogether(db: SQLiteDatabase, work: (tx: Transaction) => Promise<void>): Promise<void> {
  await db.withExclusiveTransactionAsync(async (tx) => {
    // SQLite waits only when a transaction starts by writing, so take the turn with a write that changes nothing.
    await configureLibraryBusyTimeout(tx); await tx.execAsync('UPDATE library_settings SET value_json = value_json WHERE key IS NULL');
    await work(tx);
  });
}
/** Retry only read-only startup queries, never transaction bodies or mutations. */
export async function retryLibraryRead<T>(read: () => Promise<T>): Promise<T> {
  const delays = [75, 225];
  for (let attempt = 0; ; attempt += 1) {
    try { return await read(); }
    catch (error) {
      const busy = error instanceof Error && /\b(?:database(?: table| schema)? is (?:locked|busy)|SQLITE_(?:BUSY|LOCKED)(?:_\w+)?)\b/i.test(error.message);
      if (!busy || attempt >= delays.length) throw error;
      await new Promise<void>((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }
}
const FULL_CHECK = 'PRAGMA quick_check';
/** What the first page is drawn from. */
const OPENING_TABLES = ['shows', 'library_settings', 'media_assets', 'controller_profiles', 'migration_ledger'] as const;
const ofThisVersion = async (db: Pick<SQLiteDatabase, 'getFirstAsync'>) => (await retryLibraryRead(() => db.getFirstAsync<{ user_version: number }>('PRAGMA user_version')))?.user_version === LIBRARY_DATABASE_VERSION;
async function answersOk(db: Pick<SQLiteDatabase, 'getFirstAsync'>, checks: readonly string[]): Promise<boolean> {
  for (const check of checks) {
    const answer = Object.values(await retryLibraryRead(() => db.getFirstAsync<Record<string, string>>(check)) ?? {});
    if (answer.length !== 1 || answer[0] !== 'ok') return false;
  }
  return true;
}
/**
 * Whether the library can be opened. Every version ever saved stands in it too, and reading all of those first would
 * make the app slower to open with every edit. So the first page waits only for what it shows, and the first change
 * waits for everything (`wholeLibrary`). Before an update changes the file, everything in it is read here.
 */
export async function openingIsWhole(db: Pick<SQLiteDatabase, 'getFirstAsync'>): Promise<boolean> {
  return answersOk(db, await ofThisVersion(db) ? OPENING_TABLES.map((table) => `PRAGMA quick_check('${table}')`) : [FULL_CHECK]);
}
/** Whether every page of the file is sound and belongs to one table only. A change written into a file that is not could destroy a good show. */
export async function wholeLibrary(db: Pick<SQLiteDatabase, 'getFirstAsync'>): Promise<boolean> { return answersOk(db, [FULL_CHECK]); }
const executor = (db: SQLConnection): SqliteExecutor => ({
  execute: async (sql, parameters = []) => { if (parameters.length) await db.runAsync(sql, [...parameters]); else await db.execAsync(sql); },
  first: <T extends SqlValueMap>(sql: string, parameters: readonly (string | number | null)[] = []) => db.getFirstAsync<T>(sql, [...parameters]),
});
export function expoSqliteDriver(db: SQLiteDatabase): SqliteDriver {
  return { ...executor(db), exclusiveTransaction: async <T>(work: (tx: SqliteExecutor) => Promise<T>): Promise<T> => {
    let result!: T;
    await db.withExclusiveTransactionAsync(async (tx) => { result = await work(executor(tx)); });
    return result;
  } };
}
function parseShow(json: string): Show { return showAtHome(upgradeShowDocument(JSON.parse(json) as Show)); }
export class SqliteShowRepository implements ShowRepository {
  constructor(private readonly db: SQLiteDatabase) {}
  async list(): Promise<readonly ShowSummary[]> {
    const rows = await this.db.getAllAsync<{ id: string; revision_id: string; name: string; updated_at: string }>('SELECT id, revision_id, name, updated_at FROM shows ORDER BY updated_at DESC, name');
    return rows.map((row) => ({ id: row.id, revisionId: row.revision_id, name: row.name, updatedAt: row.updated_at }));
  }
  async all(): Promise<readonly Show[]> { return (await this.db.getAllAsync<{ document_json: string }>('SELECT document_json FROM shows ORDER BY updated_at DESC, name')).map((row) => parseShow(row.document_json)); }
  async get(id: string): Promise<Show | null> {
    const row = await this.db.getFirstAsync<{ document_json: string }>('SELECT document_json FROM shows WHERE id = ?', id);
    return row ? parseShow(row.document_json) : null;
  }
  async save(show: Show, prompt?: string, signal?: AbortSignal, restoreDeleted = false, commitGuard?: () => void, saved?: Show): Promise<void> {
    await saveTogether(this.db, async (tx) => {
      commitGuard?.();
      if (signal?.aborted) throw importCancelled();
      await this.saveIn(tx, show, prompt, saved);
      if (restoreDeleted) await tx.runAsync('DELETE FROM deleted_shows WHERE id = ?', show.id);
      if (signal?.aborted) throw importCancelled();
      commitGuard?.();
    });
  }
  /** `saved` is the version this one replaces: its files are on record already, and a long show has hundreds. */
  async saveIn(tx: SQLConnection, show: Show, prompt?: string, saved?: Show): Promise<void> {
    const json = JSON.stringify(show);
    await tx.runAsync('INSERT OR REPLACE INTO shows (id, revision_id, name, updated_at, document_json) VALUES (?, ?, ?, ?, ?)', show.id, show.revisionId, show.name, show.updatedAt, json);
    await tx.runAsync('INSERT OR IGNORE INTO show_revisions (id, show_id, created_at, prompt, document_json) VALUES (?, ?, ?, ?, ?)', show.revisionId, show.id, show.updatedAt, prompt ?? null, json);
    const known = (id: string) => saved && Object.prototype.hasOwnProperty.call(saved.media, id) ? JSON.stringify(saved.media[id]) : undefined;
    for (const [id, asset] of Object.entries(show.media)) { if (saved?.media[id] === asset) continue; const record = JSON.stringify(asset); if (record !== known(id)) await tx.runAsync('INSERT OR REPLACE INTO media_assets (id, checksum_sha256, local_uri, bytes, metadata_json) VALUES (?, ?, ?, ?, ?)', asset.id, asset.checksumSha256, asset.localUri, asset.bytes, record); }
  }
  async delete(id: string, commitGuard?: () => void): Promise<void> {
    await saveTogether(this.db, async (tx) => {
      commitGuard?.();
      await this.deleteIn(tx, id);
      commitGuard?.();
    });
  }
  async deleteIn(tx: SQLConnection, id: string): Promise<void> {
    await tx.runAsync('INSERT OR REPLACE INTO deleted_shows (id, deleted_at, document_json) SELECT id, ?, document_json FROM shows WHERE id = ?', new Date().toISOString(), id);
    await tx.runAsync('DELETE FROM shows WHERE id = ?', id);
  }
  async history(showId: string, cursor?: RevisionHistoryCursor): Promise<RevisionHistoryPage> {
    if (cursor !== undefined && (!cursor || typeof cursor !== 'object' || typeof cursor.createdAt !== 'string' || !cursor.createdAt || cursor.createdAt.length > 128 || typeof cursor.id !== 'string' || !cursor.id || cursor.id.length > 1024)) throw new Error('Invalid revision history cursor.');
    // Keep complete documents in SQLite. Even a very long history crosses the
    // bridge as at most one page of metadata, in the order it was saved: a clock
    // that was put right must not bury the last change below older ones.
    const where = cursor ? ' AND rowid < (SELECT rowid FROM show_revisions WHERE id = ?)' : '';
    const parameters = cursor ? [showId, cursor.id, REVISION_HISTORY_PAGE_SIZE + 1] : [showId, REVISION_HISTORY_PAGE_SIZE + 1];
    const rows = await this.db.getAllAsync<{ id: string; created_at: string; prompt: string | null }>(`SELECT id, created_at, prompt FROM show_revisions WHERE show_id = ?${where} ORDER BY rowid DESC LIMIT ?`, parameters);
    const revisions = rows.slice(0, REVISION_HISTORY_PAGE_SIZE).map((row) => ({ id: row.id, createdAt: row.created_at, ...(row.prompt === null ? {} : { prompt: row.prompt }) }));
    const last = revisions.at(-1);
    return { revisions, nextCursor: rows.length > REVISION_HISTORY_PAGE_SIZE && last ? { createdAt: last.createdAt, id: last.id } : null };
  }
  async revision(showId: string, revisionId: string): Promise<ShowRevision | null> {
    const row = await this.db.getFirstAsync<{ id: string; created_at: string; prompt: string | null; document_json: string }>('SELECT id, created_at, prompt, document_json FROM show_revisions WHERE show_id = ? AND id = ?', showId, revisionId);
    return row ? { id: row.id, createdAt: row.created_at, ...(row.prompt === null ? {} : { prompt: row.prompt }), show: parseShow(row.document_json) } : null;
  }
  async trash(): Promise<readonly Show[]> {
    return (await this.db.getAllAsync<{ document_json: string }>('SELECT document_json FROM deleted_shows ORDER BY deleted_at DESC')).map((row) => parseShow(row.document_json));
  }
}
export class SqliteMediaRepository implements MediaAssetRepository {
  constructor(private readonly db: SQLiteDatabase, private readonly commitGuard?: () => void) {}
  private async find(sql: string, value: string): Promise<MediaAsset | null> {
    const row = await this.db.getFirstAsync<{ metadata_json: string }>(sql, value);
    return row ? atHome(JSON.parse(row.metadata_json) as MediaAsset) : null;
  }
  get(id: string): Promise<MediaAsset | null> { return this.find('SELECT metadata_json FROM media_assets WHERE id = ?', id); }
  getByChecksum(checksum: string): Promise<MediaAsset | null> { return this.find('SELECT metadata_json FROM media_assets WHERE checksum_sha256 = ?', checksum); }
  async save(asset: MediaAsset): Promise<void> { await saveTogether(this.db, async (tx) => {
    this.commitGuard?.();
    await tx.runAsync('INSERT OR REPLACE INTO media_assets (id, checksum_sha256, local_uri, bytes, metadata_json) VALUES (?, ?, ?, ?, ?)', asset.id, asset.checksumSha256, asset.localUri, asset.bytes, JSON.stringify(asset));
    this.commitGuard?.();
  }); }
  async delete(id: string): Promise<void> { await this.db.runAsync('DELETE FROM media_assets WHERE id = ?', id); }
}
/** Whether anything saved still names this file. A question that cannot be answered counts as yes. */
export async function fileInUse(db: SQLConnection, checksum: string): Promise<boolean> {
  try { return await db.getFirstAsync('SELECT 1 AS used FROM media_assets WHERE checksum_sha256 = ? UNION ALL SELECT 1 FROM shows WHERE instr(document_json, ?) > 0 UNION ALL SELECT 1 FROM deleted_shows WHERE instr(document_json, ?) > 0 LIMIT 1', checksum, checksum, checksum) !== null; }
  catch { return true; }
}
/**
 * Recordings that the app can make again: no show uses them, and no older version has them as a song of their own. That
 * happens when a combined song with a cut of its own became one part of another one: then nothing says how it was made.
 */
export async function unusedRecordings(db: SQLConnection, prefix: string): Promise<readonly MediaAsset[]> {
  const rows = await db.getAllAsync<{ metadata_json: string }>('SELECT metadata_json FROM media_assets AS media WHERE substr(id, 1, ?) = ? AND NOT EXISTS (SELECT 1 FROM shows WHERE instr(document_json, media.checksum_sha256) > 0) AND NOT EXISTS (SELECT 1 FROM deleted_shows WHERE instr(document_json, media.checksum_sha256) > 0)', prefix.length, prefix);
  const free: typeof rows = [];
  for (const row of rows) {
    const { id, checksumSha256 } = JSON.parse(row.metadata_json) as MediaAsset;
    const kept = await db.getFirstAsync<{ kept: number }>(`SELECT 1 AS kept FROM show_revisions AS version, json_each(version.document_json, '$.cues') AS cue WHERE instr(version.document_json, ?) > 0 AND (
      json_extract(cue.value, '$.mix') IS NULL AND json_extract(cue.value, '$.mediaAssetId') = ? OR EXISTS (SELECT 1 FROM json_each(cue.value, '$.mix.parts') AS part WHERE json_extract(part.value, '$.song.mediaAssetId') = ?)) LIMIT 1`, checksumSha256, id, id);
    if (!kept) free.push(row);
  }
  return free.map((row) => atHome(JSON.parse(row.metadata_json) as MediaAsset));
}
export async function forgetRecording(db: SQLConnection, id: string): Promise<void> { await db.runAsync('DELETE FROM media_assets WHERE id = ?', id); }
export class SqlitePromptRepository {
  constructor(private readonly db: SQLiteDatabase) {}
  async record(showId: string, entry: AssistantPromptInput, id: string, createdAt: string, commitGuard?: () => void): Promise<void> {
    if (typeof entry.prompt !== 'string' || !entry.prompt.trim() || entry.prompt.length > 32_000 ||
        typeof entry.response !== 'string' || entry.response.length > 256_000 ||
        !['answer', 'clarification', 'edit', 'generateArtwork', 'generateMusic'].includes(entry.kind)) throw new Error('Assistant prompt history entry is invalid.');
    await saveTogether(this.db, async (tx) => {
      commitGuard?.();
      const show = await tx.getFirstAsync<{ id: string }>('SELECT id FROM shows WHERE id = ? UNION SELECT id FROM deleted_shows WHERE id = ?', showId, showId);
      if (!show) throw new Error('Show does not exist.');
      if (entry.beforeRevisionId !== undefined) {
        const revision = await tx.getFirstAsync<{ id: string }>('SELECT id FROM show_revisions WHERE id = ? AND show_id = ?', entry.beforeRevisionId, showId);
        if (!revision) throw new Error('The original show revision is not available.');
      }
      // Only the documented text and undo target are written; provider keys/configuration are never serialized here.
      await tx.runAsync('INSERT INTO assistant_prompts (id, show_id, created_at, prompt, response, kind, before_revision_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
        id, showId, createdAt, entry.prompt, entry.response, entry.kind, entry.beforeRevisionId ?? null);
      commitGuard?.();
    });
  }
  async list(showId: string): Promise<readonly AssistantPromptRecord[]> {
    const rows = await this.db.getAllAsync<{ id: string; created_at: string; prompt: string; response: string; kind: AssistantPromptKind; before_revision_id: string | null }>(
      'SELECT id, created_at, prompt, response, kind, before_revision_id FROM assistant_prompts WHERE show_id = ? ORDER BY rowid DESC', showId);
    return rows.map((row) => ({ id: row.id, createdAt: row.created_at, prompt: row.prompt, response: row.response, kind: row.kind,
      ...(row.before_revision_id === null ? {} : { beforeRevisionId: row.before_revision_id }) }));
  }
}
export async function readSetting<T>(db: SQLConnection, key: string, fallback: T): Promise<T> {
  const row = await db.getFirstAsync<{ value_json: string }>('SELECT value_json FROM library_settings WHERE key = ?', key);
  if (!row) return fallback;
  // Preferences and selection are recoverable view state. A damaged value must
  // not keep every show closed; database errors still propagate unchanged.
  try { return JSON.parse(row.value_json) as T; } catch { return fallback; }
}
export async function writeSetting(db: SQLConnection, key: string, value: unknown): Promise<void> {
  await db.runAsync('INSERT OR REPLACE INTO library_settings (key, value_json) VALUES (?, ?)', key, JSON.stringify(value));
}
export function portableSettings(value: unknown): LibrarySettings {
  const raw = value && typeof value === 'object' ? value as Partial<LibrarySettings> : {};
  const locale = ['en', 'he', 'es', 'fr', 'de', 'it', 'pt', 'ru', 'ja', 'ar'].includes(String(raw.locale)) ? raw.locale! : 'en';
  const theme = ['darkBlue', 'purpleNight', 'cobra'].includes(String(raw.theme)) ? raw.theme! : 'darkBlue';
  const model = (candidate: unknown, fallback: string) => typeof candidate === 'string' && /^[\w.:-]{1,100}$/.test(candidate) ? candidate : fallback;
  return { locale, theme, onboardingCompleted: raw.onboardingCompleted === true, externalDisplayEnabled: raw.externalDisplayEnabled === true, quietMode: raw.quietMode !== false,
    simpleMode: raw.simpleMode !== false, simpleModeSeen: raw.simpleModeSeen === true,
    voiceModel: raw.voiceModel === 'small' ? 'small' : 'base', assistantProvider: raw.assistantProvider === 'anthropic' ? 'anthropic' : 'openai',
    assistantModel: model(raw.assistantModel, DEFAULT_LIBRARY_SETTINGS.assistantModel), artworkModel: model(raw.artworkModel, DEFAULT_LIBRARY_SETTINGS.artworkModel), musicModel: model(raw.musicModel, DEFAULT_LIBRARY_SETTINGS.musicModel) };
}
export async function listProfiles(db: SQLConnection): Promise<readonly ControllerProfile[]> {
  return (await db.getAllAsync<{ profile_json: string }>('SELECT profile_json FROM controller_profiles')).map((row) => JSON.parse(row.profile_json) as ControllerProfile);
}
export async function migrateLibrary(db: SQLiteDatabase, backup: () => Promise<void>): Promise<void> {
  const version = (await retryLibraryRead(() => db.getFirstAsync<{ user_version: number }>('PRAGMA user_version')))?.user_version;
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) throw new Error('Database schema could not be verified. Preserve the original database.');
  if (version > LIBRARY_DATABASE_VERSION) throw new Error('Database schema is newer than this app. Preserve it and use the newer app to export.');
  if (version >= 2) {
    const ledger = await retryLibraryRead(() => db.getAllAsync<{ version: number; applied_at: string }>('SELECT version, applied_at FROM migration_ledger'));
    if (ledger.some((entry) => !LIBRARY_SQLITE_MIGRATIONS.some((migration) => migration.version === entry.version) || entry.version > version || !Number.isFinite(Date.parse(entry.applied_at))))
      throw new Error('Database migration history is unsupported. Preserve the original database.');
    // A current, completed migration needs no journal-mode change, transaction or
    // document rewrite. The previous Activity may still be committing settings.
    if (version === LIBRARY_DATABASE_VERSION && ledger.some((entry) => entry.version === version)) {
      const journal = await retryLibraryRead(() => db.getFirstAsync<{ journal_mode: string }>('PRAGMA journal_mode'));
      if (journal?.journal_mode.toLowerCase() !== 'wal') {
        const configured = await db.getFirstAsync<{ journal_mode: string }>('PRAGMA journal_mode = WAL');
        // SQLite in-memory databases cannot use WAL. Managed on-device files
        // must establish WAL successfully before becoming a usable library.
        if (!['wal', 'memory'].includes(configured?.journal_mode.toLowerCase() ?? '')) throw new Error('The library journal could not be prepared safely.');
      }
      return;
    }
  }
  if (version > 0 && version < LIBRARY_DATABASE_VERSION) await backup();
  await migrateSqlite(expoSqliteDriver(db), LIBRARY_SQLITE_MIGRATIONS);
  await db.withExclusiveTransactionAsync(async (tx) => {
    await configureLibraryBusyTimeout(tx);
    const repository = new SqliteShowRepository(db);
    const rows = await tx.getAllAsync<{ document_json: string }>('SELECT document_json FROM shows');
    for (const row of rows) await repository.saveIn(tx, parseShow(row.document_json));
    await tx.runAsync('INSERT OR IGNORE INTO migration_ledger (version, applied_at) VALUES (?, ?)', LIBRARY_DATABASE_VERSION, new Date().toISOString());
  });
}
export async function replaceLibrary(db: SQLiteDatabase, shows: readonly Show[], profiles: readonly ControllerProfile[], settings: Omit<LibrarySettings, DevicePreference>, commitGuard?: () => void, selection?: { readonly showId: string; readonly setId: string | null }, preservePreferences = false): Promise<void> {
  await saveTogether(db, async (tx) => {
    commitGuard?.();
    const repository = new SqliteShowRepository(db);
    // Restore merges as new identities; existing user work and revision history remain recoverable.
    for (const show of shows) await repository.saveIn(tx, copyDocument(show));
    for (const profile of profiles) await tx.runAsync('INSERT OR REPLACE INTO controller_profiles (id, profile_json) VALUES (?, ?)', profile.id, JSON.stringify(profile));
    if (!preservePreferences) {
      // Do Not Disturb belongs to this phone. A backup from another one cannot change it.
      const { quietMode, simpleMode, simpleModeSeen } = portableSettings(await readSetting<unknown>(tx, 'preferences', null));
      await writeSetting(tx, 'preferences', { ...portableSettings(settings), quietMode, simpleMode, simpleModeSeen });
    }
    if (selection) await writeSetting(tx, 'selection', selection);
    commitGuard?.();
  });
}
