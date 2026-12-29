import type { AudioCue, FadeCurve, Id, MediaAsset, MixJoin, MixMark, MixPart, MixSong, SongMix, VisualAsset } from './model';
import { DEFAULT_CROSSFADE_MS } from './transitions';

/**
 * Several songs or sounds that play as one.
 *
 * The parts are put together into one recording on the phone before the show, so on stage a combined song is a song
 * like any other: one GO, one clock, one Fade out. Everything here is arithmetic about the parts. Nothing here plays.
 */
export const MAX_MIX_PARTS = 64;
/** One finished recording takes about 10 MB a minute, so this is also a limit on what it can take of the phone. */
export const MAX_MIX_MS = 2 * 60 * 60 * 1000;
export const LONGEST_JOIN_MS = 30_000;
/** A cut without any fade would click where two waves do not meet. Nobody hears this one. */
const SEAM_MS = 6;

type Media = Readonly<Record<Id, MediaAsset>>;

/** What the phone is asked to play into the recording for one part. */
export interface PlannedPart {
  readonly mediaAssetId: Id;
  readonly trimInMs: number;
  readonly trimOutMs: number;
  readonly playbackRate: number;
  /** Against the loudest part, so nothing is ever made louder than its own file. */
  readonly gainDb: number;
  readonly startMs: number;
  readonly lengthMs: number;
  readonly fadeInMs: number;
  readonly fadeInCurve: FadeCurve;
  readonly fadeOutMs: number;
  readonly fadeOutCurve: FadeCurve;
  /** It begins the moment the part before it ends, also when that file turns out a little shorter than it says. */
  readonly follows?: true;
}

/** How long a part sounds, at its own speed and between its own cuts. */
export function partMs(song: MixSong, media: Media): number {
  const end = song.trimOutMs ?? media[song.mediaAssetId]?.durationMs ?? song.trimInMs + 1;
  return Math.max(1, Math.round((end - song.trimInMs) / (song.playbackRate ?? 1)));
}

/** A crossfade cannot be longer than either song, and not reach into the one that this song came in with. */
function fits(join: MixJoin, lengthMs: number, usedMs: number, nextMs: number): MixJoin {
  if (join.kind === 'cut') return join;
  const ms = Math.min(join.ms, LONGEST_JOIN_MS, Math.max(0, lengthMs - usedMs), join.kind === 'crossfade' ? nextMs : Number.POSITIVE_INFINITY);
  return ms > 0 ? { kind: join.kind, ms } : { kind: 'cut' };
}

/** What is suggested between two songs: a crossfade, shorter between short sounds, and none between effects. */
export function suggestedJoin(before: MixSong, after: MixSong, media: Media): MixJoin {
  const ms = Math.min(DEFAULT_CROSSFADE_MS, Math.floor(Math.min(partMs(before, media), partMs(after, media)) / 4 / 100) * 100);
  return ms >= 300 ? { kind: 'crossfade', ms } : { kind: 'cut' };
}

/** The joins as they will really sound. Entry `n` lies between part `n` and part `n + 1`. */
export function soundingJoins(mix: SongMix, media: Media): readonly MixJoin[] {
  let used = 0;
  return mix.parts.slice(0, -1).map((part, index) => {
    const next = mix.parts[index + 1]!;
    const join = fits(part.join ?? suggestedJoin(part.song, next.song, media), partMs(part.song, media), used, partMs(next.song, media));
    used = join.kind === 'crossfade' ? join.ms : 0;
    return join;
  });
}

/** Every part at its place: a row is laid out again from its first part, and a timeline is in the order in which it is heard. */
export function arranged(mix: SongMix, media: Media): SongMix {
  if (mix.layout === 'timeline') {
    const parts = mix.parts.map(({ join: _join, ...part }) => ({ ...part, startMs: Math.max(0, Math.round(part.startMs)) }));
    return { layout: 'timeline', parts: parts.map((part, index) => ({ part, index })).sort((a, b) => a.part.startMs - b.part.startMs || a.index - b.index).map(({ part }) => part) };
  }
  const joins = soundingJoins(mix, media); let at = 0;
  return { layout: 'row', parts: mix.parts.map((part, index): MixPart => {
    const startMs = at; const join = joins[index];
    at += partMs(part.song, media) - (join?.kind === 'crossfade' ? join.ms : 0);
    // The chosen length stays as it was chosen: it comes back when the songs get longer again.
    return { song: part.song, startMs, ...(part.copyOf ? { copyOf: part.copyOf } : {}), ...(part.own ? { own: part.own } : {}), ...(join ? { join: part.join ?? join } : {}) };
  }) };
}

export function mixMs(mix: SongMix, media: Media): number {
  return mix.parts.reduce((end, part) => Math.max(end, part.startMs + partMs(part.song, media)), 0);
}

/** The volume the finished song needs, so that each part is as loud as it was on its own. */
export function mixLevel(mix: SongMix): number { return Math.max(...mix.parts.map((part) => part.song.gainDb)); }

const firstPart = (mix: SongMix): number => mix.parts.reduce((first, part, index) => part.startMs < mix.parts[first]!.startMs ? index : first, 0);
function lastPart(mix: SongMix, media: Media): number {
  const end = (part: MixPart) => part.startMs + partMs(part.song, media);
  return mix.parts.reduce((last, part, index) => end(part) > end(mix.parts[last]!) ? index : last, 0);
}
/**
 * Whether something else is heard while the first part still fades in, or while the last one fades out. A fade of the
 * finished song would then fade that too, so it goes into the recording instead, where it is only on its own part.
 */
export function sharedEdges(mix: SongMix, media: Media): { readonly start: boolean; readonly end: boolean } {
  const end = (part: MixPart) => part.startMs + partMs(part.song, media);
  const first = mix.parts[firstPart(mix)]!; const last = mix.parts[lastPart(mix, media)]!;
  return {
    start: first.startMs > 0 || mix.parts.some((part) => part !== first && part.startMs < first.startMs + Math.min(first.song.fadeInMs, partMs(first.song, media))),
    end: mix.parts.some((part) => part !== last && end(part) > end(last) - Math.min(last.song.fadeOutMs, partMs(last.song, media))),
  };
}
/** The very beginning and the very end are the finished song's own fades, where the performer can change them like any song's. */
export function outerFades(mix: SongMix, media: Media): Pick<AudioCue, 'fadeInMs' | 'fadeOutMs' | 'fadeCurve'> {
  const last = mix.parts[lastPart(mix, media)]!.song;
  return { fadeInMs: sharedEdges(mix, media).start ? 0 : mix.parts[firstPart(mix)]!.song.fadeInMs, fadeOutMs: last.fadeOutMs, fadeCurve: last.fadeCurve };
}

/** Exactly what is played into the recording. `mix` has to be `arranged`. */
export function mixPlan(mix: SongMix, media: Media): readonly PlannedPart[] {
  const level = mixLevel(mix); const joins = mix.layout === 'row' ? soundingJoins(mix, media) : [];
  const first = firstPart(mix); const last = lastPart(mix, media); const shared = sharedEdges(mix, media);
  return mix.parts.map(({ song, startMs }, index): PlannedPart => {
    const lengthMs = partMs(song, media); const before = joins[index - 1]; const after = joins[index];
    const fadeIn = index === first ? { ms: shared.start ? song.fadeInMs : 0, curve: song.fadeCurve }
      : mix.layout === 'timeline' || before?.kind === 'fade' ? { ms: song.fadeInMs, curve: song.fadeCurve }
        : before?.kind === 'crossfade' ? { ms: before.ms, curve: 'equalPower' as const } : { ms: SEAM_MS, curve: 'linear' as const };
    const fadeOut = index === last ? { ms: shared.end ? song.fadeOutMs : 0, curve: song.fadeCurve }
      : mix.layout === 'timeline' ? { ms: song.fadeOutMs, curve: song.fadeCurve }
        : after?.kind === 'crossfade' ? { ms: after.ms, curve: 'equalPower' as const } : after?.kind === 'fade' ? { ms: after.ms, curve: 'smooth' as const } : { ms: SEAM_MS, curve: 'linear' as const };
    return {
      mediaAssetId: song.mediaAssetId, trimInMs: song.trimInMs, trimOutMs: song.trimOutMs ?? media[song.mediaAssetId]!.durationMs, playbackRate: song.playbackRate ?? 1,
      gainDb: song.gainDb - level, startMs, lengthMs,
      ...(before?.kind === 'cut' ? { follows: true } : {}),
      fadeInMs: Math.min(fadeIn.ms, lengthMs), fadeInCurve: fadeIn.curve, fadeOutMs: Math.min(fadeOut.ms, lengthMs), fadeOutCurve: fadeOut.curve,
    };
  });
}

/** Two recipes that need only one recording. Its volume and its outer fades belong to the finished song, and names are not heard. */
export function sameSound(a: SongMix, b: SongMix, media: Media): boolean {
  return JSON.stringify(mixPlan(arranged(a, media), media)) === JSON.stringify(mixPlan(arranged(b, media), media));
}

/** From a row to free places: nothing moves and nothing sounds different until a part is moved. */
export function onTimeline(mix: SongMix, media: Media): SongMix {
  if (mix.layout === 'timeline') return mix;
  const row = arranged(mix, media); const plan = mixPlan(row, media); const last = row.parts.length - 1;
  return arranged({ layout: 'timeline', parts: row.parts.map(({ join: _join, ...part }, index): MixPart => {
    const { song } = part; const played = plan[index]!; const inner = played.fadeInCurve === 'equalPower' || played.fadeOutCurve === 'equalPower';
    return { ...part, own: part.own ?? { fadeInMs: song.fadeInMs, fadeOutMs: song.fadeOutMs, fadeCurve: song.fadeCurve },
      song: { ...song, fadeCurve: inner ? 'equalPower' : song.fadeCurve, fadeInMs: index === 0 ? song.fadeInMs : played.fadeInMs, fadeOutMs: index === last ? song.fadeOutMs : played.fadeOutMs } };
  }) }, media);
}
/** Back into a row, in the order in which the parts begin. Where two overlapped, that becomes their crossfade. */
export function inARow(mix: SongMix, media: Media): SongMix {
  if (mix.layout === 'row') return mix;
  const { parts } = arranged(mix, media);
  return arranged({ layout: 'row', parts: parts.map(({ own, ...part }, index): MixPart => {
    const { song, startMs } = part; const next = parts[index + 1]; const kept: MixPart = { ...part, song: { ...song, ...own } }; if (!next) return kept;
    const overlap = startMs + partMs(song, media) - next.startMs;
    return { ...kept, join: overlap >= 100 ? { kind: 'crossfade', ms: Math.min(overlap, LONGEST_JOIN_MS) } : song.fadeOutMs >= 100 ? { kind: 'fade', ms: Math.min(song.fadeOutMs, LONGEST_JOIN_MS) } : { kind: 'cut' } };
  }) }, media);
}

/** Whether a recipe could not be made into a recording again: a sound or a picture is gone, or a cut lies outside its sound. */
export function brokenPart(mix: SongMix, media: Media, visuals: Readonly<Record<Id, VisualAsset>> = {}): boolean {
  const has = (record: object, id: Id | undefined) => id === undefined || Object.prototype.hasOwnProperty.call(record, id);
  return new Set(mix.parts.map(({ song }) => song.id)).size !== mix.parts.length || mix.parts.some(({ song }) => !has(media, song.mediaAssetId) || !has(visuals, song.artworkAssetId) || !has(visuals, song.visualAssetId)
    || song.trimInMs >= (song.trimOutMs ?? media[song.mediaAssetId]!.durationMs) || (song.trimOutMs ?? 0) > media[song.mediaAssetId]!.durationMs) || mixMs(mix, media) > MAX_MIX_MS;
}

/** The part of a combined song that begins last before this place: what the performer hears as "now". */
export function markAt(marks: readonly MixMark[], positionMs: number): number {
  let current = 0;
  marks.forEach((mark, index) => { if (mark.startMs <= positionMs) current = index; });
  return current;
}
