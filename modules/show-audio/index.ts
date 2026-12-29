import { requireOptionalNativeModule } from 'expo';
import type { EngineCommand, EngineEvent, NativeRunState, PrepareOptions, SessionPurpose, Subscription } from '../../src/audio/contracts';
import type { AppLocale, ResolvedCue, RunSnapshot } from '../../src/domain';
import type { BackgroundReliabilityStatus, BackgroundSettingsTarget, SettingsOpenResult } from '../../src/platform/background-reliability';
import type { QuietModeStatus } from '../../src/platform/quiet-mode';
export interface NativeMediaProbe { readonly durationMs: number; readonly codec: string; readonly channels: number; readonly sampleRate: number }
/** One recording that native made out of several sounds, with a header any player reads. */
export interface RenderedMix { readonly durationMs: number; readonly bytes: number; readonly sampleRate: number; readonly channels: number }
export interface MixRequest { readonly jobId: string; readonly outputUri: string; readonly fromMs?: number; readonly toMs?: number; readonly parts: readonly object[] }

type RawModule = {
  prepare(snapshotJson: string): Promise<void>;
  dispatch(commandJson: string): Promise<void>;
  dispatchUrgent?(commandJson: string): Promise<void>;
  shutdown(): Promise<void>;
  getState(): Promise<NativeRunState>;
  getPreparedSession?(): Promise<{ snapshotJson: string; state: NativeRunState; commandIdWatermark: number } | null>;
  getBackgroundReliability?(): Promise<BackgroundReliabilityStatus>;
  getQuietMode?(): Promise<QuietModeStatus>;
  openBackgroundSettings?(target: BackgroundSettingsTarget): Promise<SettingsOpenResult>;
  dispatchSemantic(commandJson: string): Promise<void>;
  probeMedia(uri: string): Promise<NativeMediaProbe>;
  sha256File(uri: string): Promise<string>;
  waveform(uri: string, bucketCount: number): Promise<readonly number[]>;
  renderMix?(requestJson: string): Promise<RenderedMix>;
  mixProgress?(jobId: string): Promise<number>;
  cancelMix?(jobId: string): Promise<void>;
  releaseMixes?(): Promise<unknown>;
  previewCue(cueJson: string, positionMs: number, initialPaused: boolean): Promise<void>;
  seekPreview(positionMs: number): Promise<void>;
  pausePreview(): Promise<void>;
  resumePreview(): Promise<void>;
  setPreviewLevels?(gainDb: number, playbackRate: number): Promise<boolean>;
  stopPreview(): Promise<void>;
  addListener(eventName: 'onEngineEvent', listener: (event: EngineEvent) => void): Subscription;
};

let raw: RawModule | null = null;
let loadFailure: unknown;
// Captured into the next native preparation only. This never changes a live
// owner's language, device locale, transport, or persisted song data.
let presentationLocale: AppLocale | undefined;
// The performer's saved choice. Native applies it to performances only.
let quietMode = false;
/** A recording is stored under a name of its own content, so its wave never changes. Reading a long song takes seconds, and a rehearsal goes back and forth between the same songs. */
const waves = new Map<string, Promise<readonly number[]>>();
const KEPT_WAVES = 40;

try {
  raw = requireOptionalNativeModule<RawModule>('ShowAudio');
} catch (error) {
  loadFailure = error;
}

export type ShowAudioAvailability =
  | { readonly available: true }
  | { readonly available: false; readonly reason: string };

export function getShowAudioAvailability(): ShowAudioAvailability {
  if (raw) return { available: true };
  const detail = loadFailure instanceof Error ? ` ${loadFailure.message}` : '';
  return {
    available: false,
    reason: `ShowAudio is unavailable. Build the native development client; Expo Go, Jest, and web are unsupported.${detail}`,
  };
}

function required(): RawModule {
  if (!raw) {
    const availability = getShowAudioAvailability();
    throw new Error(availability.available ? 'ShowAudio is unavailable.' : availability.reason);
  }
  return raw;
}

export default {
  availability: getShowAudioAvailability,
  configurePresentationLocale: (locale: AppLocale) => { presentationLocale = locale; },
  configureQuietMode: (enabled: boolean) => { quietMode = enabled; },
  prepare: (snapshot: RunSnapshot, sessionPurpose: SessionPurpose = 'performance', options?: PrepareOptions) => required().prepare(JSON.stringify({
    ...snapshot, sessionPurpose, presentationLocale, ...(quietMode ? { quietMode } : {}),
    ...(options?.resumePoint ? { resumePoint: { cueId: options.resumePoint.cueId, positionMs: options.resumePoint.positionMs === null ? null : Math.round(options.resumePoint.positionMs) } } : {}),
  })),
  dispatch: (command: EngineCommand) => required().dispatch(JSON.stringify(command)),
  dispatchUrgent: (command: EngineCommand) => {
    const native = required();
    return native.dispatchUrgent
      ? native.dispatchUrgent(JSON.stringify(command))
      : native.dispatch(JSON.stringify(command));
  },
  shutdown: () => required().shutdown(),
  getState: () => required().getState(),
  getPreparedSession: () => required().getPreparedSession?.() ?? Promise.resolve(null),
  getBackgroundReliability: () => {
    const native = required();
    if (!native.getBackgroundReliability) throw new Error('Background status requires the updated native app.');
    return native.getBackgroundReliability();
  },
  /** Null when this build predates quiet mode; never a reassuring default. */
  getQuietMode: () => required().getQuietMode?.() ?? Promise.resolve(null),
  openBackgroundSettings: (target: BackgroundSettingsTarget) => {
    const native = required();
    if (!native.openBackgroundSettings) throw new Error('System settings shortcuts require the updated native app.');
    return native.openBackgroundSettings(target);
  },
  dispatchSemantic: (command: {type: string; cueId?: string; delayMs?: number; eventId?: string; generation?: number; capturedCueId?: string}) => required().dispatchSemantic(JSON.stringify(command)),
  probeMedia: (uri: string) => required().probeMedia(uri),
  sha256File: (uri: string) => required().sha256File(uri),
  hashFile: (uri: string) => required().sha256File(uri),
  waveform: (uri: string, bucketCount = 1024) => {
    const key = `${bucketCount} ${uri}`; const known = waves.get(key);
    if (known) return known;
    const read = required().waveform(uri, bucketCount); waves.set(key, read);
    // Retry reads again.
    read.catch(() => { if (waves.get(key) === read) waves.delete(key); });
    const [oldest] = waves.keys(); if (waves.size > KEPT_WAVES && oldest !== undefined) waves.delete(oldest);
    return read;
  },
  /** Puts several sounds together into one file, off the path of any show. Rejects with MIX_CANCELLED after `cancelMix`. */
  renderMix: (request: MixRequest) => {
    const native = required();
    if (!native.renderMix) return Promise.reject(new Error('Combining songs requires the updated native app.'));
    return native.renderMix(JSON.stringify(request));
  },
  /** From 0 to 1. */
  mixProgress: (jobId: string) => required().mixProgress?.(jobId) ?? Promise.resolve(0),
  cancelMix: (jobId: string) => required().cancelMix?.(jobId) ?? Promise.resolve(),
  /** The decoded sounds take 10 MB a minute, and are only good for the next change of the same songs. */
  releaseMixes: () => required().releaseMixes?.() ?? Promise.resolve(true),
  previewCue: (cue: ResolvedCue, positionMs = cue.type === 'audio' ? cue.trimInMs : 0, initialPaused = false) => required().previewCue(JSON.stringify(cue), positionMs, initialPaused),
  // Android's Double.toLong() turns NaN into 0 and jumps the audition to its
  // start; iOS refuses it. Refuse a non-finite position on both platforms.
  seekPreview: (positionMs: number) => {
    const native = required();
    return Number.isFinite(positionMs) ? native.seekPreview(positionMs) : Promise.reject(new Error('Cannot seek preview to a non-finite position.'));
  },
  pausePreview: () => required().pausePreview(),
  resumePreview: () => required().resumePreview(),
  /** New loudness and speed for the audition that is playing or paused, without starting it again. False when nothing was changed: no audition, or a build that predates this. */
  setPreviewLevels: ({ gainDb, playbackRate }: { gainDb: number; playbackRate: number }): Promise<boolean> => {
    const native = required();
    if (!Number.isFinite(gainDb) || !Number.isFinite(playbackRate)) return Promise.reject(new Error('Cannot audition a non-finite level or speed.'));
    return native.setPreviewLevels?.(gainDb, playbackRate) ?? Promise.resolve(false);
  },
  stopPreview: () => required().stopPreview(),
  addListener: (listener: (event: EngineEvent) => void) => required().addListener('onEngineEvent', listener),
};
