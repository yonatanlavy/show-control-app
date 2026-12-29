import { randomUUID } from 'expo-crypto';
import ShowAudio from '../../modules/show-audio';
import type { MediaAsset, Show, SongMix } from '../domain';
import { MIX_ASSET, mixRequest } from '../library/mixing';
import { importCancelled } from './contracts';
import { inspectStagedFile } from './staged-inspection';
import type { ExpoMediaFiles } from './media-files';

export interface MixingOptions {
  readonly signal?: AbortSignal;
  /** From 0 to 1. */
  readonly onProgress?: (share: number) => void;
}
const PROGRESS_MS = 150;

/** Runs one native job that can be watched and called off. */
async function render(outputUri: string, mix: SongMix, media: Show['media'], options: MixingOptions, range: { readonly fromMs?: number; readonly toMs?: number } = {}) {
  if (options.signal?.aborted) throw importCancelled();
  const jobId = randomUUID(); const stop = () => { void ShowAudio.cancelMix(jobId).catch(() => undefined); };
  const watch = options.onProgress ? setInterval(() => { void ShowAudio.mixProgress(jobId).then((share) => { if (!options.signal?.aborted) options.onProgress?.(share); }).catch(() => undefined); }, PROGRESS_MS) : undefined;
  options.signal?.addEventListener('abort', stop);
  try { return await ShowAudio.renderMix({ jobId, outputUri, ...range, parts: mixRequest(mix, media) }); }
  catch (error) { if (options.signal?.aborted || error instanceof Error && error.message.includes('MIX_CANCELLED')) throw importCancelled(); throw error; }
  finally { if (watch) clearInterval(watch); options.signal?.removeEventListener('abort', stop); }
}

/** Makes the recording of a combined song and gives it its lasting name. Nothing is saved in a show here. */
export async function recordMix(files: ExpoMediaFiles, mix: SongMix, media: Show['media'], options: MixingOptions = {}): Promise<MediaAsset> {
  const uri = files.reserve();
  try {
    await render(uri, mix, media, options);
    // Measured like an imported song, so that what the show relies on is what the player will find.
    const { metadata, checksum } = await inspectStagedFile(() => files.probe(uri), () => files.sha256(uri), () => { if (options.signal?.aborted) throw importCancelled(); });
    const committed = await files.commit(uri, `media/${checksum.toLowerCase()}.wav`, true);
    return { id: `${MIX_ASSET}${checksum.toLowerCase()}`, checksumSha256: checksum.toLowerCase(), localUri: committed.uri, bytes: committed.bytes,
      durationMs: metadata.durationMs, codec: metadata.codec.trim(), channels: metadata.channels, sampleRate: metadata.sampleRate };
  } finally { await files.remove(uri).catch(() => undefined); }
}

/** A few seconds of a combined song to listen to, without making all of it. Whoever asked for it removes it. */
export async function recordExcerpt(files: ExpoMediaFiles, mix: SongMix, media: Show['media'], range: { readonly fromMs: number; readonly toMs: number }, options: MixingOptions = {}): Promise<MediaAsset> {
  const uri = files.reserve();
  try {
    const made = await render(uri, mix, media, options, { fromMs: Math.round(range.fromMs), toMs: Math.round(range.toMs) });
    return { id: `excerpt-${randomUUID()}`, checksumSha256: '0'.repeat(64), localUri: uri, bytes: made.bytes, durationMs: made.durationMs, codec: 'audio/raw', channels: made.channels, sampleRate: made.sampleRate };
  } catch (error) { await files.remove(uri).catch(() => undefined); throw error; }
}
