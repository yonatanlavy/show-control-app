import { randomUUID } from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import ShowAudio from '../../modules/show-audio';
import type { MediaAsset } from '../domain';
import type { MediaCommitResult, MediaImportPort, PickedMedia, ProbedMedia } from './contracts';
import { ZIP_LIMITS, type ZipReader, type ZipWriter } from './zip';
import { compareFileNames } from '../library/names';

let activeFileJobs = 0;
const activeStaging = new Set<string>();
const canonicalPromotions = new Map<string, Promise<unknown>>();
/** Separate stores/adapters may prepare together; only one may promote a given path. */
async function serializeCanonicalPromotion<T>(uri: string, work: () => Promise<T>): Promise<T> {
  const previous = canonicalPromotions.get(uri) ?? Promise.resolve();
  const pending = previous.catch(() => undefined).then(work); canonicalPromotions.set(uri, pending);
  try { return await pending; }
  finally { if (canonicalPromotions.get(uri) === pending) canonicalPromotions.delete(uri); }
}
export function beginFileJob(): () => void {
  activeFileJobs += 1; let finished = false;
  return () => { if (!finished) { finished = true; activeFileJobs -= 1; } };
}
const uuid = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
/** Temporary files from before this moment belong to a run of the app that ended in the middle of its work. */
const openedAt = Date.now();
/** Only source-owned temporary paths of an earlier run. Canonical media, recovery and ZIPs are never swept. */
export function cleanupAbandonedStaging(cutoff = openedAt, canClean: () => boolean = () => true): number {
  if (activeFileJobs || activeStaging.size || !canClean()) return 0;
  let removed = 0;
  const old = (entry: File | Directory) => { const modified = entry.info().modificationTime; return typeof modified === 'number' && Number.isFinite(modified) && modified > 0 && modified < cutoff; };
  for (const name of ['staging', 'backups']) {
    const directory = new Directory(libraryDirectory(), name);
    if (!directory.exists) continue;
    for (const entry of directory.list()) {
      if (activeFileJobs || activeStaging.size || !canClean()) return removed;
      const prefix = directory.uri.replace(/\/$/, '') + '/';
      if (!entry.uri.startsWith(prefix) || entry.uri.slice(prefix.length).includes('/') || !old(entry)) continue;
      const recognized = entry instanceof File
        ? new RegExp(`^${uuid}\\.${name === 'staging' ? 'stage' : 'partial'}$`).test(entry.name)
        : name === 'staging' && new RegExp(`^${uuid}$`).test(entry.name) && abandonedBackupTree(entry, old);
      if (!recognized) continue;
      try { entry.delete(); removed += 1; } catch { /* A later idle launch may retry inaccessible temporary content. */ }
    }
  }
  return removed;
}
function abandonedBackupTree(directory: Directory, old: (entry: File | Directory) => boolean): boolean {
  let count = 0; const most = ZIP_LIMITS.maxFiles + 2;
  for (const entry of directory.list()) {
    if (++count > most || !old(entry)) return false;
    if (entry instanceof File) { if (entry.name !== 'archive.zip') return false; }
    else {
      if (!['media', 'visuals'].includes(entry.name)) return false;
      for (const payload of entry.list()) if (++count > most || !(payload instanceof File) || !/^[a-f0-9]{64}\.[a-z0-9]{1,8}$/.test(payload.name) || !old(payload)) return false;
    }
  }
  return true;
}

export const libraryDirectory = () => new Directory(Paths.document, 'show-control-library');
export function ensureLibraryDirectories(): void {
  for (const name of ['', 'media', 'visuals', 'staging', 'backups', 'recovery']) new Directory(libraryDirectory(), name).create({ intermediates: true, idempotent: true });
}
export function libraryDatabaseBytes(): number { const file = new File(libraryDirectory(), 'library.db'); return file.exists ? file.size : 0; }
export function requireFreeSpace(bytes: number): void {
  const free = Paths.availableDiskSpace;
  if (!Number.isSafeInteger(bytes) || bytes < 0 || !Number.isFinite(free) || free < bytes + 32_000_000) throw new Error('Not enough free storage to complete this operation safely.');
}
export async function pickMedia(type: string | string[]): Promise<PickedMedia | null> {
  const result = await DocumentPicker.getDocumentAsync({ type, multiple: false, copyToCacheDirectory: true });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset) throw new Error('The picker did not return a file.');
  return pickedMedia(asset);
}
/** Several files in one trip through the picker, in file-name order ("2" before "10"). */
export async function pickMediaFiles(type: string | string[]): Promise<readonly PickedMedia[] | null> {
  const result = await DocumentPicker.getDocumentAsync({ type, multiple: true, copyToCacheDirectory: true });
  if (result.canceled) return null;
  if (!result.assets.length) throw new Error('The picker did not return a file.');
  return result.assets.map(pickedMedia).sort((a, b) => compareFileNames(a.displayName, b.displayName));
}
const pickerCopies = () => new Directory(Paths.cache, 'DocumentPicker');
/** The picker hands over its own full-size copy in the cache. Once the library holds the file, that copy only fills the phone. */
export function releasePickedCopy(uri: string): void {
  try {
    const prefix = pickerCopies().uri.replace(/\/$/, '') + '/';
    if (!uri.startsWith(prefix) || !/^[^/]+$/.test(uri.slice(prefix.length))) return;
    const copy = new File(uri); if (copy.exists) copy.delete();
  } catch { /* The phone clears its cache itself when it runs low. */ }
}
let pickerCopiesSwept = false;
/** Copies from an earlier run: nothing can ask for them any more. */
export function sweepPickedCopies(): void {
  if (pickerCopiesSwept) return;
  pickerCopiesSwept = true; const directory = pickerCopies();
  if (directory.exists) for (const entry of directory.list()) releasePickedCopy(entry.uri);
}
function pickedMedia(asset: DocumentPicker.DocumentPickerAsset): PickedMedia {
  // Providers report an unknown size as null or 0. That declares nothing; the staged copy is still measured.
  const size: unknown = asset.size; const mimeType: unknown = asset.mimeType;
  return { sourceUri: asset.uri, displayName: asset.name, ...(typeof size === 'number' && Number.isSafeInteger(size) && size > 0 ? { declaredBytes: size } : {}), ...(typeof mimeType === 'string' && mimeType ? { mimeType } : {}) };
}
/** How often each library file was handed to a job since the app opened: one that another job also got is never taken back. */
const handedOut = new Map<string, number>();
export class ExpoMediaFiles implements MediaImportPort {
  /** Files that were not in the library before this job. */
  private readonly added = new Map<string, string>();
  /** Checksums this job already took of its own temporary files. Reading a long recording again takes seconds. */
  private readonly measured = new Map<string, string>();
  constructor(private readonly commitGuard?: () => void) {}
  async stage(sourceUri: string): Promise<{ uri: string; bytes: number }> {
    if (!/^(file|content):\/\//.test(sourceUri)) throw new Error('Only local file selections can be imported.');
    if (/[\u0000-\u001f]/.test(sourceUri)) throw new Error('Invalid local file selection.');
    if (sourceUri.startsWith('file://')) {
      const authority = /^file:\/\/([^/]*)(?:\/|$)/.exec(sourceUri)?.[1] ?? '';
      if (authority && authority.toLowerCase() !== 'localhost') throw new Error('Only local file selections can be imported.');
    }
    ensureLibraryDirectories();
    const source = new File(sourceUri); const sourceBytes = source.size;
    if (sourceBytes !== null && sourceBytes > 0) requireFreeSpace(sourceBytes * 2);
    const target = new File(libraryDirectory(), 'staging', `${randomUUID()}.stage`);
    activeStaging.add(target.uri);
    try {
      // SDK 57 copies asynchronously; measure only after the destination is complete.
      await source.copy(target);
      const bytes = target.size;
      if (!Number.isSafeInteger(bytes) || bytes <= 0) throw new Error('Media is empty or its file size is invalid.');
      requireFreeSpace(bytes);
      return { uri: target.uri, bytes };
    } catch (error) {
      try { if (target.exists) target.delete(); } catch { /* Preserve the copy/storage failure; idle cleanup may retry the partial. */ }
      finally { activeStaging.delete(target.uri); }
      throw error;
    }
  }
  probe(uri: string): Promise<ProbedMedia> { return ShowAudio.probeMedia(uri); }
  async sha256(uri: string): Promise<string> {
    const checksum = await ShowAudio.sha256File(uri);
    if (uri.startsWith(new Directory(libraryDirectory(), 'staging').uri)) this.measured.set(uri, checksum);
    return checksum;
  }
  async reuseExisting(asset: MediaAsset, stagedUri: string): Promise<MediaAsset> {
    const prefix = libraryDirectory().uri.replace(/\/$/, '') + '/';
    const managedName = asset.localUri.startsWith(prefix) ? asset.localUri.slice(prefix.length) : '';
    if (!/^media\/[a-f0-9]{64}\.[a-z0-9]{1,8}$/.test(managedName) ||
        managedName.split('/')[1]?.split('.')[0] !== asset.checksumSha256) throw new Error('Shared media location is invalid.');
    const file = new File(asset.localUri);
    if (file.exists && file.size === asset.bytes && await this.sha256(file.uri) === asset.checksumSha256) { this.handOut(asset.localUri); return asset; }
    // Promotion also repairs an interrupted or damaged canonical copy, retaining
    // the original in recovery and leaving picker files untouched.
    const repaired = await this.commit(stagedUri, managedName);
    if (repaired.uri !== asset.localUri || repaired.bytes !== asset.bytes || repaired.checksumSha256 !== asset.checksumSha256)
      throw new Error('Shared media repair failed integrity verification.');
    return asset;
  }
  private handOut(uri: string): void { handedOut.set(uri, (handedOut.get(uri) ?? 0) + 1); }
  /** A place in staging for a file that the phone writes itself. It is swept like any other that was left behind. */
  reserve(): string {
    ensureLibraryDirectories();
    const uri = new File(libraryDirectory(), 'staging', `${randomUUID()}.stage`).uri; activeStaging.add(uri); return uri;
  }
  /** `written` by the app itself into staging: it needs no second copy, only its lasting name. */
  async commit(stagedUri: string, managedName: string, written = false): Promise<MediaCommitResult> {
    const committed = await this.promote(stagedUri, managedName, written);
    this.handOut(committed.uri); if (committed.created) this.added.set(committed.uri, committed.checksumSha256);
    return committed;
  }
  /** After a failed or cancelled job: remove the files it added that no saved show uses, so they cannot fill the phone unseen. */
  async takeBack(inUse: (checksum: string) => Promise<boolean>): Promise<void> {
    for (const [uri, checksum] of this.added) try {
      if (handedOut.get(uri) !== 1 || await inUse(checksum) || handedOut.get(uri) !== 1) continue;
      const file = new File(uri); if (file.exists) file.delete(); handedOut.delete(uri);
    } catch { /* A leftover costs room, never a show. The job's own error is the one to report. */ }
    this.added.clear();
  }
  private async promote(stagedUri: string, managedName: string, written: boolean): Promise<MediaCommitResult> {
    if (!/^(media|visuals)\/[a-f0-9]{64}\.[a-z0-9]{1,8}$/.test(managedName)) throw new Error('Managed file name is invalid.');
    const source = new File(stagedUri); const bytes = source.size; const checksum = this.measured.get(stagedUri) ?? await this.sha256(stagedUri);
    if (managedName.split('/')[1]?.split('.')[0] !== checksum) throw new Error('Managed file checksum does not match its name.');
    const target = new File(libraryDirectory(), managedName);
    const verified = async () => target.exists && target.size === bytes && await this.sha256(target.uri) === checksum;
    if (await verified()) return { uri: target.uri, bytes, checksumSha256: checksum, managedName, created: false, ownership: 'app-owned' };
    this.commitGuard?.(); requireFreeSpace(written ? 0 : bytes);
    const pendingUri = written ? stagedUri : new File(libraryDirectory(), 'staging', `${randomUUID()}.stage`).uri;
    const pending = new File(pendingUri); activeStaging.add(pendingUri);
    try {
      // Never expose a partial checksum-named file. Copy and verify first, then
      // rename on the same volume. A failed copy is safe to retry immediately.
      if (!written) await source.copy(pending);
      if (!written && (pending.size !== bytes || await this.sha256(pendingUri) !== checksum)) throw new Error('The managed copy failed integrity verification.');
      return await serializeCanonicalPromotion<MediaCommitResult>(target.uri, async () => {
        this.commitGuard?.();
        // Recheck inside a per-path lease. Two completed copies must never both
        // move the same target or claim creation when one merely reuses it.
        const canonical = new File(libraryDirectory(), managedName);
        if (canonical.exists && canonical.size === bytes && await this.sha256(canonical.uri) === checksum)
          return { uri: canonical.uri, bytes, checksumSha256: checksum, managedName, created: false, ownership: 'app-owned' };
        this.commitGuard?.(); const created = !canonical.exists;
        let damagedUri: string | undefined;
        if (canonical.exists) {
          damagedUri = new File(libraryDirectory(), 'recovery', `${randomUUID()}.damaged-${managedName.startsWith('media/') ? 'media' : 'visual'}`).uri;
          await canonical.move(new File(damagedUri));
        }
        try {
          this.commitGuard?.();
          // File.move changes its object's URI. Retain separate canonical and
          // staging identities so cleanup can never delete the promoted asset.
          await pending.move(new File(libraryDirectory(), managedName));
        } catch (error) {
          const original = new File(libraryDirectory(), managedName);
          if (damagedUri && !original.exists) await new File(damagedUri).move(original).catch(() => undefined);
          throw error;
        }
        // The verified copy was only renamed: its bytes cannot have changed since.
        const promoted = new File(libraryDirectory(), managedName);
        if (promoted.size !== bytes) throw new Error('The managed copy failed integrity verification.');
        return { uri: promoted.uri, bytes, checksumSha256: checksum, managedName, created, ownership: 'app-owned' };
      });
    } finally {
      try { const temporary = new File(pendingUri); if (temporary.exists) temporary.delete(); }
      catch { /* A redundant temporary file must not fail completed promotion or mask its error. */ }
      finally { activeStaging.delete(pendingUri); this.measured.delete(pendingUri); }
    }
  }
  async remove(uri: string): Promise<void> {
    // Import cleanup cannot remove canonical assets or arbitrary caller paths.
    const stagingPrefix = new Directory(libraryDirectory(), 'staging').uri.replace(/\/$/, '') + '/';
    if (!uri.startsWith(stagingPrefix) || !new RegExp(`^${uuid}\\.stage$`).test(uri.slice(stagingPrefix.length))) throw new Error('Only staged files may be removed by import cleanup.');
    try { const file = new File(uri); if (file.exists) file.delete(); } finally { activeStaging.delete(uri); this.measured.delete(uri); }
  }
}
/** Whether the library still holds the file of this recording. */
export function mediaKept(asset: Pick<MediaAsset, 'localUri' | 'bytes'>): boolean { const file = new File(asset.localUri); return file.exists && file.size === asset.bytes; }
/** Removes a recording that no show names any more. Never one that a job in this run of the app has in its hands, unless that job is known to have `finished`. */
export function removeUnused(asset: Pick<MediaAsset, 'localUri' | 'checksumSha256'>, finished = false): boolean {
  const prefix = new Directory(libraryDirectory(), 'media').uri.replace(/\/$/, '') + '/';
  if (!finished && handedOut.has(asset.localUri) || asset.localUri !== `${prefix}${asset.checksumSha256}.wav`) return false;
  const file = new File(asset.localUri); if (file.exists) file.delete(); handedOut.delete(asset.localUri); return true;
}
export function fileReader(file: File): ZipReader {
  const size = file.size;
  return { size, read: async (offset, length) => {
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0 || offset + length > size) throw new Error('File read is out of bounds.');
    const handle = file.open(); try { handle.offset = offset; return handle.readBytes(length); } finally { handle.close(); }
  } };
}
export function fileWriter(file: File): { sink: ZipWriter; close: () => void } {
  file.create({ overwrite: false, intermediates: true });
  const handle = (() => { try { return file.open(); } catch (error) { try { if (file.exists) file.delete(); } catch { /* Preserve the opening error. */ } throw error; } })();
  return { sink: { write: async (bytes) => { handle.writeBytes(bytes); } }, close: () => handle.close() };
}
