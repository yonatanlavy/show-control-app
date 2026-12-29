import type { AppLocale, AudioCue, ControllerProfile, Cue, MediaAsset, Show, SongMix, SongTransition, StageTheme, VisualAsset } from '../domain';
import type { MixingOptions } from '../storage/mixes';
import type { Sounding } from './mixing';
import type { PickedMedia } from '../storage/contracts';
import type { MusicCategory } from '../music/categories';
import type { BackupExportOptions, BackupOptions } from '../storage/backup-progress';

export interface SongImportOptions { readonly category?: MusicCategory; readonly downloadId?: string; readonly notes?: string; readonly applyPreset?: boolean }

/** One file that could not be added, kept so the performer can retry it without finding it again. */
export interface SongImportFailure { readonly file: PickedMedia; readonly reason: string }
export interface SongImportResult { readonly added: readonly string[]; readonly failures: readonly SongImportFailure[] }
export interface SongsImportOptions {
  /** Retry these files instead of opening the picker. */
  readonly picked?: readonly PickedMedia[];
  /** `done` counts the file being added now, from 1. */
  readonly onProgress?: (progress: { readonly done: number; readonly total: number }) => void;
  readonly signal?: AbortSignal;
  /** Applied to every song in this import. */
  readonly song?: SongImportOptions;
}

export interface LibrarySettings {
  readonly locale: AppLocale;
  readonly theme: StageTheme;
  readonly onboardingCompleted: boolean;
  readonly externalDisplayEnabled: boolean;
  /** Device preference: silence calls and notifications while a performance is armed. Never exported. */
  readonly quietMode: boolean;
  /** Only what a show needs is on the screen; everything else is one tap further. This phone's own choice. Never exported. */
  readonly simpleMode: boolean;
  /** The performer has seen, before a show, what simple mode moved. New installs start with it and have nothing to be told. */
  readonly simpleModeSeen: boolean;
  readonly voiceModel: 'base' | 'small';
  readonly assistantProvider: 'openai' | 'anthropic';
  readonly assistantModel: string;
  readonly artworkModel: string;
  readonly musicModel: string;
}
/** Kept on this phone: a backup neither carries nor changes them, so earlier versions still read a new one. */
export type DevicePreference = 'quietMode' | 'simpleMode' | 'simpleModeSeen';
export const DEFAULT_LIBRARY_SETTINGS: LibrarySettings = {
  locale: 'en', theme: 'darkBlue', onboardingCompleted: false, externalDisplayEnabled: false, quietMode: true, simpleMode: true, simpleModeSeen: false,
  voiceModel: 'base', assistantProvider: 'openai', assistantModel: 'gpt-5.6-terra',
  artworkModel: 'gpt-image-2.5-flare', musicModel: 'music_v2_5',
};
export interface LibrarySnapshot {
  readonly status: 'loading' | 'ready' | 'error';
  readonly saving: boolean;
  /** Saving waits for the recording of a combined song. */
  readonly mixing?: true;
  readonly shows: readonly Show[];
  readonly controllerProfiles: readonly ControllerProfile[];
  readonly selectedShowId: string | null;
  readonly selectedSetId: string | null;
  readonly settings: LibrarySettings;
  readonly error?: string;
}
export interface ShowRevisionSummary {
  readonly id: string;
  readonly createdAt: string;
  readonly prompt?: string;
}
export interface ShowRevision extends ShowRevisionSummary {
  readonly show: Show;
}
export interface RevisionHistoryCursor { readonly createdAt: string; readonly id: string }
export interface RevisionHistoryPage {
  readonly revisions: readonly ShowRevisionSummary[];
  readonly nextCursor: RevisionHistoryCursor | null;
}
export const REVISION_HISTORY_PAGE_SIZE = 20;
export type AssistantPromptKind = 'answer' | 'clarification' | 'edit' | 'generateArtwork' | 'generateMusic';
export interface AssistantPromptInput {
  readonly prompt: string;
  readonly response: string;
  readonly kind: AssistantPromptKind;
  readonly beforeRevisionId?: string;
}
export interface AssistantPromptRecord extends AssistantPromptInput {
  readonly id: string;
  readonly createdAt: string;
}
export interface MixExcerpt { readonly asset: MediaAsset; release(): void }
export interface LibraryStore {
  getSnapshot(): LibrarySnapshot;
  subscribe(listener: () => void): () => void;
  initialize(): Promise<void>;
  clearError(): void;
  saveShow(show: Show, prompt?: string, signal?: AbortSignal): Promise<Show>;
  select(showId: string | null, setId?: string): Promise<void>;
  /** A show starts with one playlist. Give it a name of its own, or the show's name is used for both. */
  createShow(name: string, playlistName?: string): Promise<Show>;
  renameShow(showId: string, name: string): Promise<Show>;
  duplicateShow(showId: string, name?: string): Promise<Show>;
  removeShow(showId: string): Promise<void>;
  trash(): Promise<readonly Show[]>;
  restoreDeletedShow(showId: string): Promise<Show>;
  createSet(showId: string, name: string): Promise<Show>;
  renameSet(showId: string, setId: string, name: string): Promise<Show>;
  setRoutine(showId: string, setId: string, text: string): Promise<Show>;
  duplicateSet(showId: string, setId: string, name?: string): Promise<Show>;
  removeSet(showId: string, setId: string): Promise<Show>;
  reorderSets(showId: string, setIds: readonly string[]): Promise<Show>;
  addCue(showId: string, setId: string, cue: Cue, asHit?: boolean): Promise<Show>;
  updateCue(showId: string, cueId: string, changes: Partial<AudioCue>, signal?: AbortSignal): Promise<Show>;
  duplicateCue(showId: string, setId: string, cueId: string): Promise<Show>;
  removeCue(showId: string, cueId: string): Promise<Show>;
  reorderCues(showId: string, setId: string, cueIds: readonly string[], asHits?: boolean): Promise<Show>;
  importAudio(showId: string, setId: string, picked?: PickedMedia, signal?: AbortSignal, options?: SongImportOptions): Promise<Show | null>;
  /** Pick several songs at once. They join the playlist in file-name order; one bad file never stops the others. */
  importSongs(showId: string, setId: string, options?: SongsImportOptions): Promise<SongImportResult | null>;
  /** What happens between a song and the one after it. Both songs change in one revision. */
  setTransition(showId: string, setId: string, fromCueId: string, transition: SongTransition): Promise<Show>;
  /** Several songs of a playlist become one, in the order given. Answers with the song they are now. A cancelled or failed job changes nothing. */
  combineSongs(showId: string, setId: string, cueIds: readonly string[], options?: MixingOptions): Promise<string>;
  /** The same combined song with other parts, places or joins. Its recording and the change are saved together. */
  saveMix(showId: string, setId: string, cueId: string, mix: SongMix, options?: MixingOptions & { /** How the whole song sounded when `mix` was read from it. */ readonly from?: Sounding }): Promise<Show>;
  /** The songs on their own again, at the same place in the playlist. */
  takeApart(showId: string, cueId: string): Promise<Show>;
  /** A few seconds of a combined song as it would sound, before it is saved. Only for listening; `release` it afterwards. */
  excerpt(showId: string, mix: SongMix, range: { readonly fromMs: number; readonly toMs: number }, options?: MixingOptions): Promise<MixExcerpt>;
  /** Nobody is changing a combined song any more: what was only kept to make the next change quick can go. */
  doneMixing(): void;
  copyLibrarySong(sourceShowId: string, cueId: string, showId: string, setId: string, category?: MusicCategory): Promise<Show>;
  importVisual(showId: string, picked?: PickedMedia, signal?: AbortSignal, imageOnly?: boolean): Promise<VisualAsset | null>;
  waveform(mediaUri: string, buckets?: number): Promise<readonly number[]>;
  /** Whether the wave of this recording is on the phone already, so that showing it needs no decoding. */
  waveKept(mediaUri: string): boolean;
  /** Whether waves may still be drawn ahead of time. The phone keeps a limited number of them. */
  roomForWaves(): boolean;
  history(showId: string, cursor?: RevisionHistoryCursor): Promise<RevisionHistoryPage>;
  restoreRevision(showId: string, revisionId: string): Promise<Show>;
  recordPrompt(showId: string, entry: AssistantPromptInput): Promise<void>;
  listPrompts(showId: string): Promise<readonly AssistantPromptRecord[]>;
  updateSettings(changes: Partial<LibrarySettings>): Promise<void>;
  saveControllerProfile(profile: ControllerProfile, capturedShowId?: string, expectedProfile?: ControllerProfile): Promise<void>;
  exportBackup(options?: BackupExportOptions): Promise<string>;
  shareBackup(uri: string, options?: BackupOptions): Promise<void>;
  importBackup(picked?: PickedMedia, options?: BackupOptions): Promise<number | null>;
}
