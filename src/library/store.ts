import { randomUUID } from 'expo-crypto';
import { Directory } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import ShowAudio from '../../modules/show-audio';
import ShowVisual from '../../modules/show-visual';
import { applyTransition, arranged, keepNeighbourTransitions, MAX_MIX_MS, MAX_MIX_PARTS, mixMs, sameSound, type AudioCue, type ControllerProfile, type Cue, type MediaAsset, type Show, type SongMix, type SongTransition, type VisualAsset } from '../domain';
import { exportLibraryBackup, importLibraryBackup, shareLibraryBackup } from '../storage/backup';
import { setLibraryHome } from '../storage/library-home';
import { roomForWaves, songWave, waveKept } from '../storage/waves';
import { committedRestoreReloadError, isCommittedRestoreReloadRequired, type BackupExportOptions, type BackupOptions } from '../storage/backup-progress';
import { importCancelled, MediaImportTransaction, type PickedMedia } from '../storage/contracts';
import { inspectStagedFile } from '../storage/staged-inspection';
import { cleanupAbandonedStaging, ensureLibraryDirectories, ExpoMediaFiles, libraryDatabaseBytes, libraryDirectory, mediaKept, pickMedia, pickMediaFiles, releasePickedCopy, removeUnused, requireFreeSpace, sweepPickedCopies } from '../storage/media-files';
import { recordExcerpt, recordMix, type MixingOptions } from '../storage/mixes';
import { configureLibraryBusyTimeout, fileInUse, forgetRecording, listProfiles, migrateLibrary, openingIsWhole, portableSettings, readSetting, retryLibraryRead, saveTogether, SqliteMediaRepository, SqlitePromptRepository, SqliteShowRepository, unusedRecordings, wholeLibrary, writeSetting } from '../storage/sqlite';
import { checkedName, copyDocument, duplicateSetDocument, duplicateShowDocument, editSet, exactOrder, fittingFades, keepUnchanged, newAudioCue, newShow, removeCueCascade, revised } from './operations';
import { audioCue, combined, joined, MIX_ASSET, pieceName, rebased, recipe, remixed, rerecorded, takenApart, type Sounding, withoutOldRecordings } from './mixing';
import { DEFAULT_LIBRARY_SETTINGS, type AssistantPromptInput, type AssistantPromptRecord, type LibrarySettings, type LibrarySnapshot, type LibraryStore, type MixExcerpt, type RevisionHistoryCursor, type RevisionHistoryPage, type SongImportFailure, type SongImportOptions, type SongImportResult, type SongsImportOptions } from './types';
import { validateLocalShow } from './validate';
import { phoneLocale } from '../i18n/phone-locale';
import { isCriticalSessionActive } from '../runtime/critical-session-gate';
import { categoryTags, categoryPreset, type MusicCategory } from '../music/categories';
import { copiedLibraryName, copySuffix, freeName, importedSongName, moreSongs, numberedFiles, songTitle } from './names';
import { copySongToSection } from '../music/library';
import { validateProfile } from '../controllers/normalize';

const now = () => new Date().toISOString();
/** Finer than the widest screen shows, and the same for every page, so each wave is drawn once. */
const WAVE_BUCKETS = 1024;
const DAMAGED = 'LIBRARY_DAMAGED: The library database integrity could not be verified. Nothing more is written to it.';
// Object key order is not profile meaning. Binding order and every canonical
// identity/command field are meaningful, including unrelated newer mappings.
const profileIdentity = (profile: ControllerProfile): string => JSON.stringify([profile.id, profile.name, profile.bindings.map((binding) => [
  binding.adapterId ?? null, binding.deviceId ?? null, binding.inputKey, binding.command.type, 'cueId' in binding.command ? binding.command.cueId : null,
])]);
function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}
/** A saved selection of the wrong shape falls back; the first show is then selected. */
function savedSelection(value: unknown, fallback: { showId: string | null; setId: string | null }): { showId: string | null; setId: string | null } {
  if (!value || typeof value !== 'object') return fallback;
  const { showId, setId } = value as { showId?: unknown; setId?: unknown };
  return { showId: typeof showId === 'string' ? showId : null, setId: typeof setId === 'string' ? setId : null };
}
/** A full phone makes SQLite end the save by itself, and what arrives here is "cannot rollback". Say what is really wrong. */
function savingError(error: unknown): unknown {
  const text = error instanceof Error ? error.message : '';
  if (/disk is full|SQLITE_FULL/i.test(text)) return new Error(`Not enough free storage to save this change. (${text})`, { cause: error });
  if (/cannot rollback/i.test(text)) try { requireFreeSpace(0); } catch (full) { return full; }
  return error;
}
const requireIdleLibrary = () => { if (isCriticalSessionActive()) throw new Error('library.armed'); };
const cancelled = (signal?: AbortSignal) => { if (signal?.aborted) throw importCancelled(); requireIdleLibrary(); };
class PersistentLibraryStore implements LibraryStore {
  private snapshot: LibrarySnapshot = freeze({ status: 'loading', saving: false, shows: [], controllerProfiles: [], selectedShowId: null, selectedSetId: null, settings: DEFAULT_LIBRARY_SETTINGS });
  private readonly listeners = new Set<() => void>();
  private db: SQLite.SQLiteDatabase | null = null;
  private initialization: Promise<void> | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  /** Settles with whether every page of the library file is sound. */
  private whole: Promise<boolean> = Promise.resolve(true);
  getSnapshot = (): LibrarySnapshot => this.snapshot;
  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private publish(value: LibrarySnapshot): void { this.snapshot = freeze(value); this.listeners.forEach((listener) => listener()); }
  private database(): SQLite.SQLiteDatabase { if (!this.db || this.snapshot.status !== 'ready') throw new Error('The library is not ready.'); return this.db; }
  private async readLibrary(db: SQLite.SQLiteDatabase, fallbackSelection: { showId: string | null; setId: string | null }) {
    // Expo query helpers finalize their statements before settling. A failed
    // sibling must not release this batch into close/rollback/reopen while any
    // other helper still owns a native statement or a bounded busy retry.
    const [shows, profiles, preferences, selection] = await Promise.allSettled([
      retryLibraryRead(() => new SqliteShowRepository(db).all()), retryLibraryRead(() => listProfiles(db)),
      retryLibraryRead(() => readSetting(db, 'preferences', { ...DEFAULT_LIBRARY_SETTINGS, locale: phoneLocale() ?? DEFAULT_LIBRARY_SETTINGS.locale })),
      retryLibraryRead(() => readSetting<unknown>(db, 'selection', fallbackSelection)),
    ]);
    const value = <T>(result: PromiseSettledResult<T>): T => { if (result.status === 'rejected') throw result.reason; return result.value; };
    return { shows: value(shows), profiles: value(profiles), preferences: value(preferences), selection: savedSelection(value(selection), fallbackSelection) };
  }
  clearError = (): void => { if (this.snapshot.status === 'ready' && this.snapshot.error) { const { error: _error, ...value } = this.snapshot; this.publish(value); } };
  initialize = (): Promise<void> => {
    if (this.initialization) return this.initialization;
    const reopeningCommittedRestore = isCommittedRestoreReloadRequired(this.snapshot.error);
    const { error: _previousError, ...previous } = this.snapshot;
    this.publish({ ...previous, status: 'loading', saving: false });
    const initialization = (async () => {
      let db: SQLite.SQLiteDatabase | null = null;
      let recovery: SQLite.SQLiteDatabase | null = null;
      let backupReady = false; const copyName = `migration-${randomUUID()}.db`; let copies = '';
      try {
        // A failed close is retained for a later deliberate retry; never open a
        // second connection over a handle whose cleanup did not finish.
        await this.whole; if (this.db) { await this.db.closeAsync(); this.db = null; }
        ensureLibraryDirectories();
        const directory = libraryDirectory(); setLibraryHome(directory.uri); copies = new Directory(directory, 'recovery').uri;
        // This store owns its handle. Expo's fast-refresh cache can retain a
        // released handle across activity/bridge recreation; another store's
        // cleanup must not invalidate this store's connection.
        db = await SQLite.openDatabaseAsync('library.db', { useNewConnection: true }, directory.uri); this.db = db;
        const connection = db;
        await configureLibraryBusyTimeout(db); await db.execAsync('PRAGMA foreign_keys = ON');
        if (!await openingIsWhole(connection)) throw new Error('The library database integrity could not be verified. Its original file has been preserved.');
        await migrateLibrary(db, async () => {
          requireFreeSpace(Math.max(32_000_000, libraryDatabaseBytes()));
          recovery = await SQLite.openDatabaseAsync(copyName, {}, copies);
          await SQLite.backupDatabaseAsync({ sourceDatabase: connection, sourceDatabaseName: 'main', destDatabase: recovery, destDatabaseName: 'main' });
          backupReady = true;
        });
        const { shows, profiles, preferences, selection } = await this.readLibrary(connection, { showId: null, setId: null });
        const selected = shows.find((show) => show.id === selection.showId) ?? shows[0];
        try { cleanupAbandonedStaging(undefined, () => !isCriticalSessionActive()); sweepPickedCopies(); } catch { /* Cleanup must never block a readable library. */ }
        if (recovery) { await (recovery as SQLite.SQLiteDatabase).closeAsync(); recovery = null; }
        this.publish({ status: 'ready', saving: false, shows, controllerProfiles: profiles, settings: portableSettings(preferences), selectedShowId: selected?.id ?? null,
          selectedSetId: selected?.sets.find((set) => set.id === selection.setId)?.id ?? selected?.sets[0]?.id ?? null });
        this.whole = this.checkEverything(connection);
        this.queue = this.queue.then(() => this.sweepRecordings(connection)).catch(() => undefined);
      } catch (error) {
        let failure = savingError(error);
        if (recovery) {
          try { if (backupReady && db) await SQLite.backupDatabaseAsync({ sourceDatabase: recovery, sourceDatabaseName: 'main', destDatabase: db, destDatabaseName: 'main' }); }
          catch { failure = new Error('Library migration recovery failed. The original and recovery files have been preserved.'); }
          finally { await (recovery as SQLite.SQLiteDatabase).closeAsync().catch(() => undefined); }
          // A copy that was never finished protects nothing. Left behind, it keeps the phone too full for the next try.
          if (!backupReady) await Promise.resolve().then(() => SQLite.deleteDatabaseAsync(copyName, copies)).catch(() => undefined);
        }
        if (db) { try { await db.closeAsync(); this.db = null; } catch { /* Retry cleanup before another open. */ } }
        if (reopeningCommittedRestore) failure = committedRestoreReloadError(failure);
        this.publish({ ...this.snapshot, status: 'error', saving: false, error: failure instanceof Error ? failure.message : 'Library could not be opened.' });
        throw failure;
      }
    })();
    this.initialization = initialization.catch((error: unknown) => { this.initialization = undefined; throw error; });
    return this.initialization;
  };
  /**
   * Android can build a second screen, with its own copy of the library, while the first one is still saving. A change
   * made on an old copy would silently undo what the other screen saved, so look before every change.
   */
  private async catchUp(): Promise<void> {
    const db = this.database(); const mine = new Map(this.snapshot.shows.map((show) => [show.id, show.revisionId]));
    const saved = await retryLibraryRead(() => db.getAllAsync<{ id: string; revision_id: string }>('SELECT id, revision_id FROM shows'));
    if (saved.length === mine.size && saved.every((row) => mine.get(row.id) === row.revision_id)) return;
    const { shows, profiles, preferences } = await this.readLibrary(db, { showId: null, setId: null });
    const selected = shows.find((show) => show.id === this.snapshot.selectedShowId) ?? shows[0];
    this.publish({ ...this.snapshot, shows, controllerProfiles: profiles, settings: portableSettings(preferences), selectedShowId: selected?.id ?? null,
      selectedSetId: selected?.sets.find((set) => set.id === this.snapshot.selectedSetId)?.id ?? selected?.sets[0]?.id ?? null });
  }
  /**
   * The shows on the first page are sound; this looks at everything else in the file, behind them. If something is
   * broken there, the shows can still be opened, played and backed up, and every change is refused with the reason:
   * it could destroy a good show. It says so at once, but never on stage.
   */
  private async checkEverything(db: SQLite.SQLiteDatabase): Promise<boolean> {
    try { if (await wholeLibrary(db)) return true; }
    // A file that is only busy says nothing about its pages, and SQLite itself still refuses a broken one.
    catch (error) { if (!/malformed|corrupt|not a database/i.test(error instanceof Error ? error.message : '')) return true; }
    if (this.db === db && !isCriticalSessionActive()) this.publish({ ...this.snapshot, error: DAMAGED });
    return false;
  }
  /** Every change of a combined song makes a new recording of 10 MB a minute. Those that only an older version names are cleared away when the app opens; going back to that version makes them again. */
  private async sweepRecordings(db: SQLite.SQLiteDatabase): Promise<void> {
    const unused = isCriticalSessionActive() ? [] : await unusedRecordings(db, MIX_ASSET);
    if (!unused.length || !await this.whole) return;
    for (const asset of unused) if (this.db === db && !isCriticalSessionActive() && removeUnused(asset)) await forgetRecording(db, asset.id);
  }
  private readonly older: string[] = [];
  /** While a long piece is being changed, only the recording before the last change is kept, for going back to it. The ones before that would fill the phone. */
  private async superseded(asset: MediaAsset | undefined): Promise<void> {
    if (!asset?.id.startsWith(MIX_ASSET)) return;
    this.older.push(asset.id); const db = this.database(); const done = new Set(this.older.splice(0, this.older.length - 1)); if (!done.size) return;
    // Clearing up is never a reason for the change itself to fail.
    try { for (const unused of await unusedRecordings(db, MIX_ASSET)) if (done.has(unused.id) && !isCriticalSessionActive() && removeUnused(unused, true)) await forgetRecording(db, unused.id); } catch { /* The next start clears what is left. */ }
  }
  private serial<T>(work: () => Promise<T>, onlyReads = false): Promise<T> {
    if (isCriticalSessionActive()) return Promise.reject(new Error('library.armed'));
    const pending = this.queue.then(async () => {
      requireIdleLibrary(); this.database(); const { error: _error, ...current } = this.snapshot; this.publish({ ...current, saving: true });
      try { if (!onlyReads && !await this.whole) throw new Error(DAMAGED); await this.catchUp(); const result = await work(); const { error: _savedError, ...saved } = this.snapshot; this.publish({ ...saved, saving: false }); return result; }
      catch (reason) {
        const error = savingError(reason);
        if (error instanceof Error && error.name === 'AbortError') { const { error: _error, ...previous } = this.snapshot; this.publish({ ...previous, saving: false }); }
        else this.publish({ ...this.snapshot, saving: false, error: error instanceof Error ? error.message : 'The change could not be saved.' });
        throw error;
      }
    });
    this.queue = pending.catch(() => undefined); return pending;
  }
  private show(id: string): Show { const value = this.snapshot.shows.find((show) => show.id === id); if (!value) throw new Error('Show does not exist.'); return value; }
  private async persist(value: Show, prompt?: string, signal?: AbortSignal, restoreDeleted = false, selection?: { readonly setId: string | null }, buttons?: ControllerProfile): Promise<Show> {
    const saved = this.snapshot.shows.find((existing) => existing.id === value.id); const show = keepUnchanged(saved, revised(value, randomUUID, now));
    validateLocalShow(show, this.snapshot.controllerProfiles);
    cancelled(signal);
    const db = this.database(); const repository = new SqliteShowRepository(db);
    if (selection && selection.setId !== null && !show.sets.some((set) => set.id === selection.setId)) throw new Error('Set does not exist in the selected show.');
    const shows = [show, ...this.snapshot.shows.filter((existing) => existing.id !== show.id)].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const selected = shows.find((candidate) => candidate.id === (selection ? show.id : this.snapshot.selectedShowId)) ?? shows[0];
    const nextSelection = { showId: selected?.id ?? null,
      setId: selection ? selection.setId : selected?.sets.find((set) => set.id === this.snapshot.selectedSetId)?.id ?? selected?.sets[0]?.id ?? null };
    // Save the active show's canonical selection with its revision. Older
    // libraries may still store a deleted playlist ID behind the UI fallback.
    const selects = selection || show.id === this.snapshot.selectedShowId || nextSelection.showId !== this.snapshot.selectedShowId || nextSelection.setId !== this.snapshot.selectedSetId;
    await saveTogether(db, async (tx) => {
      cancelled(signal);
      const latest = await tx.getFirstAsync<{ revision_id: string }>('SELECT revision_id FROM shows WHERE id = ?', show.id);
      if (latest?.revision_id !== saved?.revisionId) throw new Error('STALE_REVISION');
      await repository.saveIn(tx, show, prompt, saved);
      if (restoreDeleted) await tx.runAsync('DELETE FROM deleted_shows WHERE id = ?', show.id);
      if (selects) await writeSetting(tx, 'selection', nextSelection);
      if (buttons) await tx.runAsync('INSERT OR REPLACE INTO controller_profiles (id, profile_json) VALUES (?, ?)', buttons.id, JSON.stringify(buttons));
      cancelled(signal);
    });
    this.publish({ ...this.snapshot, ...(buttons ? { controllerProfiles: this.snapshot.controllerProfiles.map((profile) => profile.id === buttons.id ? buttons : profile) } : {}), shows, selectedShowId: nextSelection.showId, selectedSetId: nextSelection.setId });
    return copyDocument(show);
  }
  saveShow = (show: Show, prompt?: string, signal?: AbortSignal): Promise<Show> => {
    const candidate = copyDocument(show);
    return this.serial(() => {
      const current = this.snapshot.shows.find((value) => value.id === candidate.id);
      if (current && current.revisionId !== candidate.revisionId) throw new Error('STALE_REVISION');
      return this.persist(candidate, prompt, signal);
    });
  };
  private change(showId: string, edit: (show: Show) => Show, signal?: AbortSignal): Promise<Show> { return this.serial(() => this.persist(edit(copyDocument(this.show(showId))), undefined, signal)); }
  private async persistSelection(showId: string | null, setId?: string): Promise<void> {
    const show = showId === null ? undefined : this.show(showId);
    if (setId && !show?.sets.some((set) => set.id === setId)) throw new Error('Set does not exist in the selected show.');
    const selectedSetId = setId ?? show?.sets[0]?.id ?? null;
    await saveTogether(this.database(), async (tx) => { requireIdleLibrary(); await writeSetting(tx, 'selection', { showId, setId: selectedSetId }); requireIdleLibrary(); });
    this.publish({ ...this.snapshot, selectedShowId: showId, selectedSetId });
  }
  select = (showId: string | null, setId?: string): Promise<void> => this.serial(() => this.persistSelection(showId, setId));
  createShow = (name: string, playlistName?: string): Promise<Show> => this.serial(() => { const show = newShow(name, randomUUID, now, playlistName); return this.persist(show, undefined, undefined, false, { setId: show.sets[0]?.id ?? null }); });
  renameShow = (showId: string, name: string): Promise<Show> => this.change(showId, (show) => ({ ...show, name: checkedName(name) }));
  duplicateShow = (showId: string, name?: string): Promise<Show> => this.serial(() => { const original = this.show(showId); const show = duplicateShowDocument(original, freeName(name ?? copiedLibraryName(original.name, copySuffix(this.snapshot.settings.locale)), this.snapshot.shows.map((value) => value.name)), randomUUID, now); return this.persist(show, undefined, undefined, false, { setId: show.sets[0]?.id ?? null }); });
  removeShow = (showId: string): Promise<void> => this.serial(async () => {
    this.show(showId); const db = this.database(); const shows = this.snapshot.shows.filter((show) => show.id !== showId);
    const selected = shows.find((show) => show.id === this.snapshot.selectedShowId) ?? shows[0];
    const selection = { showId: selected?.id ?? null, setId: selected?.sets.find((set) => set.id === this.snapshot.selectedSetId)?.id ?? selected?.sets[0]?.id ?? null };
    await saveTogether(db, async (tx) => { requireIdleLibrary(); await new SqliteShowRepository(db).deleteIn(tx, showId); await writeSetting(tx, 'selection', selection); requireIdleLibrary(); });
    this.publish({ ...this.snapshot, shows, selectedShowId: selection.showId, selectedSetId: selection.setId });
  });
  trash = (): Promise<readonly Show[]> => new SqliteShowRepository(this.database()).trash();
  restoreDeletedShow = (showId: string): Promise<Show> => this.serial(async () => {
    if (this.snapshot.shows.some((show) => show.id === showId)) throw new Error('Show already exists.');
    const deleted = (await this.trash()).find((show) => show.id === showId); if (!deleted) throw new Error('Deleted show is not available.');
    return this.persist(deleted, 'restore-deleted-show', undefined, true, { setId: deleted.sets[0]?.id ?? null });
  });
  createSet = (showId: string, name: string): Promise<Show> => this.serial(() => { const set = { id: randomUUID(), name: checkedName(name), cueOrder: [], hitCueIds: [], transportMode: 'oms' as const }; return this.persist({ ...this.show(showId), sets: [...this.show(showId).sets, set] }, undefined, undefined, false, { setId: set.id }); });
  renameSet = (showId: string, setId: string, name: string): Promise<Show> => this.change(showId, (show) => editSet(show, setId, (set) => ({ ...set, name: checkedName(name) })));
  setRoutine = (showId: string, setId: string, text: string): Promise<Show> => this.change(showId, (show) => {
    if (text.length > 8192) throw new Error('Routine text is too long');
    return editSet(show, setId, (set) => ({ ...set, routineText: text.trim() }));
  });
  duplicateSet = (showId: string, setId: string, name?: string): Promise<Show> => this.serial(() => { const original = this.show(showId); const set = original.sets.find((value) => value.id === setId); if (!set) throw new Error('Set does not exist.'); const show = duplicateSetDocument(original, setId, freeName(name ?? copiedLibraryName(set.name, copySuffix(this.snapshot.settings.locale)), original.sets.map((value) => value.name)), randomUUID); return this.persist(show, undefined, undefined, false, { setId: show.sets.at(-1)!.id }); });
  removeSet = (showId: string, setId: string): Promise<Show> => this.change(showId, (show) => { if (!show.sets.some((set) => set.id === setId)) throw new Error('Set does not exist.'); return { ...show, sets: show.sets.filter((set) => set.id !== setId) }; });
  reorderSets = (showId: string, setIds: readonly string[]): Promise<Show> => this.change(showId, (show) => ({ ...show, sets: exactOrder(show.sets.map((set) => set.id), setIds).map((id) => show.sets.find((set) => set.id === id)!) }));
  addCue = (showId: string, setId: string, cue: Cue, asHit = false): Promise<Show> => this.change(showId, (show) => {
    if (show.cues[cue.id]) throw new Error('Cue identity already exists.');
    return { ...editSet(show, setId, (set) => asHit ? { ...set, hitCueIds: [...set.hitCueIds, cue.id] } : { ...set, cueOrder: [...set.cueOrder, cue.id] }), cues: { ...show.cues, [cue.id]: copyDocument(cue) } };
  });
  updateCue = (showId: string, cueId: string, changes: Partial<AudioCue>, signal?: AbortSignal): Promise<Show> => this.change(showId, (show) => {
    const cue = show.cues[cueId]; if (!cue || cue.type !== 'audio') throw new Error('Audio cue does not exist.');
    return { ...show, cues: { ...show.cues, [cueId]: { ...cue, ...changes, id: cueId, type: 'audio' } } };
  }, signal);
  duplicateCue = (showId: string, setId: string, cueId: string): Promise<Show> => this.change(showId, (show) => {
    const set = show.sets.find((candidate) => candidate.id === setId); const original = show.cues[cueId];
    if (!set || !original || ![...set.cueOrder, ...set.hitCueIds].includes(cueId)) throw new Error('Cue does not exist in the set.');
    const temporary = { id: randomUUID(), name: 'copy', cueOrder: [cueId], hitCueIds: [] };
    const duplicate = duplicateSetDocument({ ...show, sets: [...show.sets, temporary] }, temporary.id, 'copy', randomUUID);
    const newId = duplicate.sets.at(-1)!.cueOrder[0]!;
    // Cue documents retain their existing 256-character schema bound.
    const copied = { ...duplicate.cues[newId]!, name: freeName(copiedLibraryName(original.name, copySuffix(this.snapshot.settings.locale), 256), [...set.cueOrder, ...set.hitCueIds].map((id) => show.cues[id]?.name ?? ''), 256) };
    return keepNeighbourTransitions(show, { ...editSet({ ...duplicate, sets: show.sets }, setId, (target) => set.cueOrder.includes(cueId) ? { ...target, cueOrder: [...target.cueOrder, newId] } : { ...target, hitCueIds: [...target.hitCueIds, newId] }), cues: { ...duplicate.cues, [newId]: copied } }, setId);
  });
  removeCue = (showId: string, cueId: string): Promise<Show> => this.change(showId, (show) => withoutOldRecordings(show.sets.reduce((changed, set) => keepNeighbourTransitions(show, changed, set.id), removeCueCascade(show, cueId))));
  reorderCues = (showId: string, setId: string, cueIds: readonly string[], asHits = false): Promise<Show> => this.change(showId, (show) => keepNeighbourTransitions(show, editSet(show, setId, (set) => asHits ? { ...set, hitCueIds: exactOrder(set.hitCueIds, cueIds) } : { ...set, cueOrder: exactOrder(set.cueOrder, cueIds) }), setId));
  setTransition = (showId: string, setId: string, fromCueId: string, transition: SongTransition): Promise<Show> => this.change(showId, (show) => applyTransition(show, setId, fromCueId, transition));
  /** Whether a button of some remote starts exactly this piece. The song that takes its place then keeps its identity. */
  private onAButton(cueId: string): boolean { return this.snapshot.controllerProfiles.some((profile) => profile.bindings.some(({ command }) => 'cueId' in command && command.cueId === cueId)); }
  /** Making a recording leaves nothing behind when it fails or is called off. */
  private recording<T>(options: MixingOptions, work: (record: (mix: SongMix, media: Show['media']) => ReturnType<typeof recordMix>) => Promise<T>): Promise<T> {
    return this.serial(async () => {
      const files = new ExpoMediaFiles(() => cancelled(options.signal));
      return work((mix, media) => {
        if (mix.parts.length > MAX_MIX_PARTS) throw new Error('MIX_TOO_MANY');
        if (mixMs(mix, media) > MAX_MIX_MS) throw new Error('MIX_TOO_LONG');
        // Long songs take a few seconds, and every page that waits for them can say what it waits for.
        cancelled(options.signal); this.publish({ ...this.snapshot, mixing: true }); return recordMix(files, mix, media, options).finally(() => { const { mixing: _mixing, ...rest } = this.snapshot; this.publish(rest); });
      }).catch(async (error: unknown) => { await files.takeBack((checksum) => fileInUse(this.database(), checksum)); throw error; });
    });
  }
  combineSongs = (showId: string, setId: string, cueIds: readonly string[], options: MixingOptions = {}): Promise<string> => this.recording(options, async (record) => {
    const show = this.show(showId); const order = show.sets.find((set) => set.id === setId)?.cueOrder ?? []; const mix = joined(show, setId, cueIds, randomUUID);
    const asset = await record(mix, show.media); await this.catchUp(); const current = this.show(showId);
    if (current.revisionId !== show.revisionId) throw new Error('STALE_REVISION');
    const names = order.map((id) => show.cues[id]?.name ?? ''); const numbered = numberedFiles(names);
    const titles = cueIds.map((id) => songTitle(show.cues[id]!.name, order.indexOf(id) + 1, numbered));
    const piece = combined(copyDocument(show), setId, cueIds, mix, asset, pieceName(titles, moreSongs(this.snapshot.settings.locale)), randomUUID);
    await this.persist(piece.show, undefined, options.signal); return piece.cueId;
  });
  saveMix = (showId: string, setId: string, cueId: string, mix: SongMix, options: MixingOptions & { readonly from?: Sounding } = {}): Promise<Show> => this.recording(options, async (record) => {
    const show = this.show(showId); const cue = audioCue(show, cueId); if (!cue?.mix) throw new Error('Combined song does not exist.');
    const wanted = arranged(options.from ? rebased(copyDocument(mix), options.from, cue, show.media) : copyDocument(mix), show.media); const alone = wanted.layout === 'row' && wanted.parts.length === 1;
    const heard = alone || sameSound(recipe(cue, show.media), wanted, show.media) && cue.trimInMs === 0 && cue.trimOutMs === undefined;
    const asset = heard ? undefined : await record(wanted, show.media);
    await this.catchUp(); if (this.show(showId).revisionId !== show.revisionId) throw new Error('STALE_REVISION');
    const saved = await this.persist(remixed(copyDocument(show), setId, cueId, wanted, asset, randomUUID, this.onAButton(cueId)), undefined, options.signal);
    if (asset) await this.superseded(show.media[cue.mediaAssetId]); return saved;
  });
  takeApart = (showId: string, cueId: string): Promise<Show> => this.change(showId, (show) => takenApart(show, cueId, randomUUID, this.onAButton(cueId)).show);
  excerpt = async (showId: string, mix: SongMix, range: { readonly fromMs: number; readonly toMs: number }, options: MixingOptions = {}): Promise<MixExcerpt> => {
    requireIdleLibrary(); const show = this.show(showId); const files = new ExpoMediaFiles();
    const asset = await recordExcerpt(files, arranged(mix, show.media), show.media, range, options);
    return { asset, release: () => { void files.remove(asset.localUri).catch(() => undefined); } };
  };
  doneMixing = (): void => { void Promise.resolve().then(() => ShowAudio.releaseMixes()).catch(() => undefined); };
  copyLibrarySong = (sourceShowId: string, cueId: string, showId: string, setId: string, category?: MusicCategory): Promise<Show> => this.change(showId, (show) => {
    return keepNeighbourTransitions(show, copySongToSection(show, this.show(sourceShowId), cueId, setId, randomUUID, category), setId);
  });
  /** An import that fails or is cancelled leaves no file behind that nothing uses. */
  private importing<T>(picked: PickedMedia, signal: AbortSignal | undefined, work: (files: ExpoMediaFiles) => Promise<T>): Promise<T> {
    return this.serial(async () => {
      const files = new ExpoMediaFiles(() => cancelled(signal));
      const result = await work(files).catch(async (error: unknown) => { await files.takeBack((checksum) => fileInUse(this.database(), checksum)); throw error; });
      releasePickedCopy(picked.sourceUri); return result;
    });
  }
  importAudio = async (showId: string, setId: string, picked?: PickedMedia, signal?: AbortSignal, options?: SongImportOptions): Promise<Show | null> => {
    const selected = picked ?? await pickMedia('audio/*'); if (!selected) return null;
    return this.importing(selected, signal, async (files) => {
      const before = this.show(showId);
      if (!before.sets.some((set) => set.id === setId)) throw new Error('DOWNLOAD_TARGET_MISSING');
      if (options?.downloadId && before.sets.find((set) => set.id === setId)?.cueOrder.some((id) => before.cues[id]?.tags.includes(`download:${options.downloadId}`))) return copyDocument(before);
      cancelled(signal); const db = this.database(); const existing = new SqliteMediaRepository(db, requireIdleLibrary);
      // Metadata and cue references commit together in persist; no intermediate visible media row.
      const importer = new MediaImportTransaction(files, existing, () => cancelled(signal));
      const prepared = await importer.prepare(selected, signal); await this.catchUp(); cancelled(signal);
      const current = this.show(showId);
      // Shared media can carry a key that this show already uses for different audio (a restored
      // backup keeps its own keys). Reusing it would silently repoint this show's songs.
      const taken = Object.prototype.hasOwnProperty.call(current.media, prepared.id) && current.media[prepared.id]!.checksumSha256 !== prepared.checksumSha256;
      const asset = taken ? { ...prepared, id: `media-${prepared.checksumSha256}` } : prepared;
      const fresh = newAudioCue(asset.id, importedSongName(selected.displayName), randomUUID);
      const cue = { ...fittingFades({ ...fresh, ...(options?.applyPreset && options.category ? categoryPreset(options.category) : {}) }, asset.durationMs),
        tags: [...categoryTags(fresh.tags, options?.category ? [options.category] : []), ...(options?.downloadId ? [`download:${options.downloadId}`] : [])],
        ...(options?.notes ? { notes: options.notes.slice(0, 8192) } : {}) };
      const show = { ...editSet(current, setId, (set) => ({ ...set, cueOrder: [...set.cueOrder, cue.id] })), media: { ...current.media, [asset.id]: asset }, cues: { ...current.cues, [cue.id]: cue } };
      return this.persist(show, undefined, signal);
    });
  };
  importSongs = async (showId: string, setId: string, options: SongsImportOptions = {}): Promise<SongImportResult | null> => {
    const files = options.picked ?? await pickMediaFiles('audio/*'); if (!files?.length) return null;
    const added: string[] = []; const failures: SongImportFailure[] = [];
    for (const [index, file] of files.entries()) {
      options.onProgress?.({ done: index + 1, total: files.length });
      try {
        // Every song is its own saved revision, so a later bad file never loses an earlier good one.
        await this.importAudio(showId, setId, file, options.signal, options.song); added.push(importedSongName(file.displayName));
      } catch (error) {
        // A lone file keeps the ordinary error and Retry. Cancelling, or arming the show, ends the whole import.
        if (files.length === 1 || options.signal?.aborted || isCriticalSessionActive()) throw error;
        failures.push({ file, reason: error instanceof Error ? error.message : String(error) });
      }
    }
    // The result reports every failure by name; the last one must not also stay behind as a library error.
    if (failures.length) this.clearError();
    return { added, failures };
  };
  importVisual = async (showId: string, picked?: PickedMedia, signal?: AbortSignal, imageOnly = false): Promise<VisualAsset | null> => {
    const selected = picked ?? await pickMedia(imageOnly ? 'image/*' : ['image/*', 'video/*']); if (!selected) return null;
    return this.importing(selected, signal, async (files) => {
      cancelled(signal); this.show(showId); const staged = await files.stage(selected.sourceUri);
      try {
        cancelled(signal);
        if (selected.declaredBytes !== undefined && selected.declaredBytes !== staged.bytes) throw new Error('Imported visual file size changed.');
        const { metadata: probe, checksum } = await inspectStagedFile(() => ShowVisual.probeVisual(staged.uri), () => files.sha256(staged.uri), () => cancelled(signal)); cancelled(signal);
        if (imageOnly && probe.kind !== 'image') throw new Error('COVER_IMAGE_REQUIRED');
        const ext = /\.([a-z0-9]{1,8})$/i.exec(selected.displayName)?.[1]?.toLowerCase() ?? (probe.kind === 'image' ? 'png' : 'mp4');
        const committed = await files.commit(staged.uri, `visuals/${checksum}.${ext}`); cancelled(signal);
        const asset: VisualAsset = { id: `visual-${checksum}`, ...probe, checksumSha256: checksum, localUri: committed.uri, bytes: committed.bytes };
        await this.catchUp(); const show = this.show(showId); await this.persist({ ...show, visualAssets: { ...show.visualAssets, [asset.id]: asset } }, undefined, signal); return asset;
      } finally { await files.remove(staged.uri).catch(() => undefined); }
    });
  };
  waveform = (uri: string, buckets = WAVE_BUCKETS): Promise<readonly number[]> => songWave(uri, buckets, () => ShowAudio.waveform(uri, buckets));
  waveKept = (uri: string): boolean => waveKept(uri, WAVE_BUCKETS);
  roomForWaves = roomForWaves;
  history = (showId: string, cursor?: RevisionHistoryCursor): Promise<RevisionHistoryPage> => new SqliteShowRepository(this.database()).history(showId, cursor);
  restoreRevision = (showId: string, revisionId: string): Promise<Show> => this.serial(async () => {
    const current = this.show(showId); const revision = await new SqliteShowRepository(this.database()).revision(showId, revisionId); if (!revision) throw new Error('Revision does not exist.');
    // Versions saved before the buttons were first assigned carry no controller. Restoring one
    // restores content; it must not silently leave the next performance without its buttons.
    const keepController = revision.show.controllerProfileId === undefined && current.controllerProfileId !== undefined ? { controllerProfileId: current.controllerProfileId } : {};
    let show: Show = { ...revision.show, id: showId, ...keepController };
    const files = new ExpoMediaFiles(requireIdleLibrary);
    try {
      for (const cue of Object.values(show.cues)) if (cue.type === 'audio' && cue.mix && !mediaKept(show.media[cue.mediaAssetId]!)) show = rerecorded(show, cue.id, await recordMix(files, cue.mix, show.media));
      return await this.persist(show, 'restore');
    } catch (error) { await files.takeBack((checksum) => fileInUse(this.database(), checksum)); throw error; }
  });
  recordPrompt = (showId: string, entry: AssistantPromptInput): Promise<void> => this.serial(() => new SqlitePromptRepository(this.database()).record(showId, entry, randomUUID(), now(), requireIdleLibrary));
  listPrompts = (showId: string): Promise<readonly AssistantPromptRecord[]> => new SqlitePromptRepository(this.database()).list(showId);
  updateSettings = (changes: Partial<LibrarySettings>): Promise<void> => this.serial(async () => { const settings = portableSettings({ ...this.snapshot.settings, ...changes }); await saveTogether(this.database(), async (tx) => { requireIdleLibrary(); await writeSetting(tx, 'preferences', settings); requireIdleLibrary(); }); this.publish({ ...this.snapshot, settings }); });
  saveControllerProfile = (profile: ControllerProfile, capturedShowId?: string, expectedProfile?: ControllerProfile): Promise<void> => {
    const candidate = copyDocument(profile);
    const expected = expectedProfile ? copyDocument(expectedProfile) : undefined;
    return this.serial(async () => {
      const profiles = [...this.snapshot.controllerProfiles.filter((value) => value.id !== candidate.id), candidate];
      const committed: { show?: Show } = {};
      const db = this.database();
      await saveTogether(db, async (tx) => {
        requireIdleLibrary();
        if (expected) {
          const row = await tx.getFirstAsync<{ profile_json: string }>('SELECT profile_json FROM controller_profiles WHERE id = ?', candidate.id);
          if (!row || expected.id !== candidate.id || profileIdentity(JSON.parse(row.profile_json) as ControllerProfile) !== profileIdentity(expected)) throw new Error('STALE_REVISION');
        }
        if (capturedShowId !== undefined) {
          const selected = this.snapshot.shows.find((value) => value.id === capturedShowId);
          if (!selected || this.snapshot.selectedShowId !== capturedShowId || candidate.id !== (selected.controllerProfileId ?? `profile-${selected.id}`)) throw new Error('STALE_REVISION');
          if (!selected.controllerProfileId && validateProfile(candidate).length === 0) {
            committed.show = revised({ ...selected, controllerProfileId: candidate.id }, randomUUID, now);
            validateLocalShow(committed.show, profiles);
          }
        }
        // A completed first profile and its show association are one save.
        // Failure cannot leave testable mappings absent from the prepared show.
        await tx.runAsync('INSERT OR REPLACE INTO controller_profiles (id, profile_json) VALUES (?, ?)', candidate.id, JSON.stringify(candidate));
        requireIdleLibrary();
        if (committed.show) await new SqliteShowRepository(db).saveIn(tx, committed.show, undefined, committed.show);
        requireIdleLibrary();
      });
      const linked = committed.show;
      const shows = linked ? [linked, ...this.snapshot.shows.filter((value) => value.id !== linked.id)].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : this.snapshot.shows;
      this.publish({ ...this.snapshot, controllerProfiles: profiles, shows });
    });
  };
  exportBackup = (options?: BackupExportOptions): Promise<string> => this.serial(() => exportLibraryBackup(this.snapshot, options), true);
  shareBackup = (uri: string, options?: BackupOptions): Promise<void> => this.serial(() => shareLibraryBackup(uri, options), true);
  importBackup = (picked?: PickedMedia, options?: BackupOptions): Promise<number | null> => this.serial(async () => {
    const count = await importLibraryBackup(this.database(), picked, requireIdleLibrary, options);
    if (count === null) return null;
    // The transaction already committed. Only reads may retry; an unavailable
    // view must never invite another import or permit stale edits.
    try {
      const db = this.database();
      const { shows, profiles, preferences, selection } = await this.readLibrary(db, { showId: this.snapshot.selectedShowId, setId: this.snapshot.selectedSetId });
      const selected = shows.find((show) => show.id === selection.showId) ?? shows[0];
      this.publish({ ...this.snapshot, shows, controllerProfiles: profiles, settings: portableSettings(preferences), selectedShowId: selected?.id ?? null, selectedSetId: selected?.sets.find((set) => set.id === selection.setId)?.id ?? selected?.sets[0]?.id ?? null });
      return count;
    } catch (cause) {
      const failure = committedRestoreReloadError(cause);
      this.initialization = undefined;
      this.publish({ ...this.snapshot, status: 'error', saving: false, error: failure.message });
      throw failure;
    }
  });
}
export function createLibraryStore(): LibraryStore { return new PersistentLibraryStore(); }
