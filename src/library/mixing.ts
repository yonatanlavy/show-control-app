import { arranged, keepNeighbourTransitions, MAX_MIX_PARTS, mixLevel, mixPlan, onTimeline, outerFades, partMs, suggestedJoin, transitionBetween,
  type AudioCue, type Cue, type Id, type MediaAsset, type MixJoin, type MixPart, type MixSong, type Show, type SongMix } from '../domain';
import { copyDocument, editSet, type IdFactory } from './operations';

/** A recording that the app made itself. Its songs are in the show, so it can always be made again. */
export const MIX_ASSET = 'mix-';
/** `gainDb` stays inside what the volume control offers. */
const loudness = (gainDb: number): number => Math.max(-96, Math.min(12, Math.round(gainDb * 100) / 100));

export function plainSong(cue: AudioCue): MixSong { const { mix: _mix, ...song } = cue; return song; }
export function audioCue(show: Pick<Show, 'cues'>, cueId: Id | undefined): AudioCue | null {
  const cue = cueId !== undefined && Object.prototype.hasOwnProperty.call(show.cues, cueId) ? show.cues[cueId] : undefined;
  return cue?.type === 'audio' ? cue : null;
}

/**
 * The parts as they sound now. The volume and the two outer fades can be changed on the finished song, like any song's;
 * here they go back to the parts they belong to, so nothing is lost when a part is moved, added or taken out.
 */
export function recipe(cue: AudioCue, media: Show['media']): SongMix {
  const mix = arranged(cue.mix ?? { layout: 'row', parts: [{ song: plainSong(cue), startMs: 0 }] }, media);
  const louder = cue.gainDb - mixLevel(mix); const now = outerFades(mix, media); const end = (part: MixPart) => part.startMs + partMs(part.song, media);
  const last = mix.parts.reduce((latest, part, index) => end(part) > end(mix.parts[latest]!) ? index : latest, 0);
  return { ...mix, parts: mix.parts.map((part, index) => ({ ...part, song: { ...part.song, gainDb: loudness(part.song.gainDb + louder),
    ...(index === 0 && cue.fadeInMs !== now.fadeInMs ? { fadeInMs: cue.fadeInMs } : {}),
    ...(index === last && cue.fadeOutMs !== now.fadeOutMs ? { fadeOutMs: cue.fadeOutMs } : {}),
    ...(index === last && cue.fadeCurve !== now.fadeCurve ? { fadeCurve: cue.fadeCurve } : {}) } })) };
}

/** One sound that was set six times is still one song. */
const soundOf = (song: MixSong): string => JSON.stringify([song.name, song.mediaAssetId, song.trimInMs, song.trimOutMs ?? null, song.playbackRate ?? 1]);

/** What the finished song takes over from its parts. Everything else on it is the performer's own. */
export type Sounding = Pick<AudioCue, 'gainDb' | 'fadeInMs' | 'fadeOutMs' | 'fadeCurve'>
export function sounding(mix: SongMix, media: Show['media']): Sounding { return { gainDb: loudness(mixLevel(mix)), ...outerFades(mix, media) }; }

/**
 * A recipe that was changed on the page while the volume or a fade of the whole song was changed beside it. `from` is how the
 * song sounded when the recipe was read, and `cue` how it sounds now: both changes are kept.
 */
export function rebased(mix: SongMix, from: Sounding, cue: AudioCue, media: Show['media']): SongMix {
  const own = sounding(mix, media); const kept = <K extends keyof Sounding>(key: K) => cue[key] === from[key] ? own[key] : cue[key];
  const next = { ...cue, mix, gainDb: loudness(mixLevel(mix) + cue.gainDb - from.gainDb), fadeInMs: kept('fadeInMs'), fadeOutMs: kept('fadeOutMs'), fadeCurve: kept('fadeCurve') };
  return recipe(next, media);
}

/** How two neighbours already hand over in the playlist. A pair that waits for GO gets the suggestion: joining them is the point. */
function chosenJoin(show: Show, order: readonly Id[], from: AudioCue, to: AudioCue): MixJoin {
  const transition = order.indexOf(to.id) === order.indexOf(from.id) + 1 ? transitionBetween(show.cues, from.id, to.id) : null;
  if (transition?.kind === 'crossfade') return { kind: 'crossfade', ms: Math.min(30_000, transition.ms) };
  if (transition?.kind === 'follow') return from.fadeOutMs > 0 ? { kind: 'fade', ms: Math.min(30_000, from.fadeOutMs) } : { kind: 'cut' };
  return suggestedJoin(plainSong(from), plainSong(to), show.media);
}
/** Its songs can only be taken over one by one while nothing was cut off or slowed down on the whole. */
const open = (cue: AudioCue, media: Show['media']): boolean => Boolean(cue.mix) && cue.trimInMs === 0 && (cue.playbackRate ?? 1) === 1 && (cue.trimOutMs === undefined || cue.trimOutMs >= (media[cue.mediaAssetId]?.durationMs ?? 0));

/** One piece out of these songs, in this order. A combined song among them hands over its own songs, so there is never one inside another. */
export function joined(show: Show, setId: Id, cueIds: readonly Id[], id: IdFactory): SongMix {
  const order = show.sets.find((set) => set.id === setId)?.cueOrder ?? [];
  const cues = cueIds.map((cueId) => { const cue = audioCue(show, cueId); if (!cue) throw new Error('Song does not exist.'); return cue; });
  const joins = cues.map((cue, index) => cues[index + 1] ? chosenJoin(show, order, cue, cues[index + 1]!) : undefined);
  const whole: SongMix = arranged({ layout: 'row', parts: cues.map((cue, index) => ({ song: plainSong(cue), startMs: 0, ...(joins[index] ? { join: joins[index] } : {}) })) }, show.media);
  const inside = cues.map((cue) => open(cue, show.media) ? recipe(cue, show.media) : null);
  const free = inside.some((mix) => mix?.layout === 'timeline'); const outer = free ? onTimeline(whole, show.media) : whole;
  const parts = outer.parts.flatMap((part, index): MixPart[] => {
    const mix = inside[index]; if (!mix) return [part];
    if (!free) return mix.parts.map((inner, at) => at < mix.parts.length - 1 ? inner : { song: inner.song, startMs: 0, ...(part.join ? { join: part.join } : {}) });
    // On a timeline the whole keeps its place, and how it begins and ends is up to its first and last sound.
    const placed = onTimeline(mix, show.media).parts; const end = (one: MixPart) => one.startMs + partMs(one.song, show.media);
    const last = placed.reduce((latest, one, at) => end(one) > end(placed[latest]!) ? at : latest, 0);
    return placed.map((one, at) => ({ startMs: one.startMs + part.startMs, song: { ...one.song,
      ...(at === 0 ? { fadeInMs: part.song.fadeInMs } : {}), ...(at === last ? { fadeOutMs: part.song.fadeOutMs, fadeCurve: part.song.fadeCurve } : {}) } }));
  });
  if (parts.length > MAX_MIX_PARTS) throw new Error('MIX_TOO_MANY');
  const seen = new Set<Id>();
  return arranged({ layout: free ? 'timeline' : 'row', parts: parts.map((part) => { const known = seen.has(part.song.id); seen.add(part.song.id); return known ? { ...part, song: { ...part.song, id: id() } } : part; }) }, show.media);
}

/** Where a cue is needed apart from this one playlist: as a Hit, in another playlist or inside a group. */
function neededElsewhere(show: Show, setId: Id, cueId: Id): boolean {
  return show.sets.some((set) => set.hitCueIds.includes(cueId) || set.id !== setId && set.cueOrder.includes(cueId)) ||
    Object.values(show.cues).some((cue) => cue.type === 'group' && cue.children.some((child) => child.cueId === cueId));
}
/** Buttons, spoken phrases, fades and stops that meant one of the songs now mean the piece they became. */
function retarget(show: Show, moved: ReadonlySet<Id>, pieceId: Id): Show {
  const target = (cueId: Id) => moved.has(cueId) ? pieceId : cueId;
  const cues = Object.fromEntries(Object.entries(show.cues).map(([key, cue]): [Id, Cue] => [key, (cue.type === 'fade' || cue.type === 'stop') && cue.selector.kind === 'cueIds' && cue.selector.cueIds.some((cueId) => moved.has(cueId))
    ? { ...cue, selector: { kind: 'cueIds', cueIds: [...new Set(cue.selector.cueIds.map(target))] } } : cue]));
  const said = new Set<string>();
  const voiceRules = show.voiceRules?.map((rule) => ({ ...rule, ...(rule.cueId ? { cueId: target(rule.cueId) } : {}), action: rule.action.type === 'PLAY' ? { ...rule.action, cueId: target(rule.action.cueId) } : rule.action }))
    // Two songs with the same phrase for the same thing need it only once now.
    .filter((rule) => { const key = JSON.stringify([rule.cueId, rule.phrases, rule.locale, rule.enabled, rule.action, rule.delayMs]); if (rule.cueId !== pieceId || !said.has(key)) { said.add(key); return true; } return false; });
  return { ...show, cues, ...(voiceRules ? { voiceRules } : {}) };
}
/** Recordings of earlier versions of a piece are not named any more. Songs the performer added always stay on record. */
function withoutOldRecordings(show: Show): Show {
  const used = new Set(Object.values(show.cues).flatMap((cue) => cue.type === 'audio' ? [cue.mediaAssetId, ...(cue.mix?.parts ?? []).map((part) => part.song.mediaAssetId)] : []));
  return { ...show, media: Object.fromEntries(Object.entries(show.media).filter(([key]) => used.has(key) || !key.startsWith(MIX_ASSET))) };
}

export interface CombinedSongs { readonly show: Show; readonly cueId: Id; /** Songs that are only inside the piece now. */ readonly absorbed: ReadonlySet<Id> }

/** Put the finished recording where the first of its songs stood, in place of all of them. */
export function combined(show: Show, setId: Id, cueIds: readonly Id[], mix: SongMix, recording: MediaAsset, name: string, id: IdFactory): CombinedSongs {
  const set = show.sets.find((candidate) => candidate.id === setId); const picked = new Set(cueIds);
  if (!set || cueIds.length < 2 || picked.size !== cueIds.length || cueIds.some((cueId) => !set.cueOrder.includes(cueId))) throw new Error('Choose at least two songs of this playlist.');
  const songs = cueIds.map((cueId) => audioCue(show, cueId)!); const first = songs[0]!; const last = songs.at(-1)!;
  const keeps = new Set(cueIds.filter((cueId) => neededElsewhere(show, setId, cueId)));
  const cueId = keeps.has(first.id) ? id() : first.id; const absorbed = new Set(cueIds.filter((song) => !keeps.has(song)));
  const notes = [...new Set(songs.flatMap((song) => song.notes?.trim() ? [song.notes.trim()] : []))].join('\n\n');
  const artwork = songs.find((song) => song.artworkAssetId)?.artworkAssetId; const visual = songs.find((song) => song.visualAssetId)?.visualAssetId;
  const piece: AudioCue = {
    id: cueId, type: 'audio', name, tags: [...new Set(songs.flatMap((song) => song.tags))].filter((tag) => !tag.startsWith('download:')), ...(first.colorToken ? { colorToken: first.colorToken } : {}), ...(notes ? { notes: notes.slice(0, 8192) } : {}),
    mediaAssetId: recording.id, trimInMs: 0, ...sounding(mix, show.media), preWaitMs: first.preWaitMs, endBehavior: last.endBehavior === 'autoFollow' ? 'autoFollow' : 'stopAndReadyNext', playbackRate: 1,
    autoPlay: first.autoPlay ?? false, crossfadeEnabled: last.crossfadeEnabled ?? false, crossfadeMs: last.crossfadeMs ?? 2000,
    ...(artwork ? { artworkAssetId: artwork } : {}), ...(visual ? { visualAssetId: visual } : {}),
    // A song that stays elsewhere keeps its identity there; the one inside the piece is another one.
    mix: { ...mix, parts: mix.parts.map((part) => keeps.has(part.song.id) ? { ...part, song: { ...part.song, id: id() } } : part) },
  };
  const place = set.cueOrder.findIndex((song) => picked.has(song)); const others = set.cueOrder.filter((song) => !picked.has(song));
  const cueOrder = [...others.slice(0, place), cueId, ...others.slice(place)];
  const cues = Object.fromEntries(Object.entries({ ...show.cues, [cueId]: piece }).filter(([key]) => key === cueId || !absorbed.has(key)));
  const next = editSet({ ...show, cues, media: { ...show.media, [recording.id]: recording } }, setId, (value) => ({ ...value, cueOrder }));
  // Only what led into the first song and out of the last one is still a pair that somebody chose.
  const gap = id(); const before = editSet(show, setId, (value) => ({ ...value, cueOrder: value.cueOrder.flatMap((song) => song === first.id ? [cueId, gap] : song === last.id ? [gap, cueId] : picked.has(song) ? [gap] : [song]) }));
  return { show: withoutOldRecordings(keepNeighbourTransitions(before, retarget(next, absorbed, cueId), setId)), cueId, absorbed };
}


/**
 * The same piece with other parts. Songs of the playlist that were added move into it, and a song that was taken out stands
 * behind it again, so nothing is lost either way. `recording` is left out when only its volume or its outer fades changed.
 */
export function remixed(show: Show, setId: Id, cueId: Id, mix: SongMix, recording: MediaAsset | undefined, id: IdFactory): Show {
  const cue = audioCue(show, cueId); if (!cue?.mix) throw new Error('Combined song does not exist.');
  const set = show.sets.find((candidate) => candidate.id === setId); if (!set) throw new Error('Set does not exist.');
  const before = recipe(cue, show.media); const known = new Set(before.parts.map((part) => part.song.id));
  const added = mix.parts.map((part) => part.song.id).filter((song) => !known.has(song) && song !== cueId && set.cueOrder.includes(song));
  const moved = new Set(added.filter((song) => !neededElsewhere(show, setId, song)));
  const parts = mix.parts.map((part) => added.includes(part.song.id) && !moved.has(part.song.id) ? { ...part, song: { ...part.song, id: id() } } : part);
  const { trimOutMs, ...whole } = cue; const only = parts.length === 1 && mix.layout === 'row' ? parts[0]!.song : null;
  // With one song left there is nothing combined any more: it is that song again, under the identity of the piece.
  const piece: AudioCue = only ? { ...copyDocument(only), id: cueId, preWaitMs: cue.preWaitMs, autoPlay: cue.autoPlay ?? false, crossfadeEnabled: cue.crossfadeEnabled ?? false, crossfadeMs: cue.crossfadeMs ?? 2000 }
    : { ...whole, ...(recording ? { mediaAssetId: recording.id, trimInMs: 0 } : trimOutMs === undefined ? {} : { trimOutMs }), ...sounding(mix, show.media), mix: { ...mix, parts } };
  const inside = new Set(parts.map((part) => part.song.id)); const sounds = new Set(parts.map((part) => soundOf(part.song)));
  const back = before.parts.map((part) => part.song).filter((song) => { const key = soundOf(song); if (inside.has(song.id) || sounds.has(key)) return false; sounds.add(key); return true; })
    .map((song): AudioCue => ({ ...copyDocument(song), id: Object.prototype.hasOwnProperty.call(show.cues, song.id) ? id() : song.id, autoPlay: false, crossfadeEnabled: false }));
  const kept = Object.entries({ ...show.cues, [cueId]: piece, ...Object.fromEntries(back.map((song) => [song.id, song])) }).filter(([key]) => !moved.has(key));
  const next = editSet({ ...show, cues: Object.fromEntries(kept), media: { ...show.media, ...(recording ? { [recording.id]: recording } : {}) } }, setId, (value) => {
    const order = value.cueOrder.filter((song) => !moved.has(song)); const at = order.indexOf(cueId); const place = at < 0 ? order.length : at + 1;
    return { ...value, cueOrder: [...order.slice(0, place), ...back.map((song) => song.id), ...order.slice(place)] };
  });
  return withoutOldRecordings(keepNeighbourTransitions(show, retarget(next, moved, cueId), setId));
}

/** A version from the history whose recording was cleared away since: the same piece with the recording made again. */
export function rerecorded(show: Show, cueId: Id, recording: MediaAsset): Show {
  const cue = audioCue(show, cueId); if (!cue) return show;
  const trimmed = cue.trimOutMs !== undefined && cue.trimOutMs > recording.durationMs ? { ...cue, trimOutMs: recording.durationMs } : cue;
  return withoutOldRecordings({ ...show, cues: { ...show.cues, [cueId]: { ...trimmed, mediaAssetId: recording.id } }, media: { ...show.media, [recording.id]: recording } });
}

/** The songs on their own again, at the place of the piece, each as loud as it was in it. They wait for GO: nobody chose how they follow each other alone. */
export function takenApart(show: Show, cueId: Id, id: IdFactory): { readonly show: Show; readonly cueIds: readonly Id[] } {
  const cue = audioCue(show, cueId); if (!cue?.mix) throw new Error('Combined song does not exist.');
  const known = new Set<string>(); const taken = new Set<Id>(Object.keys(show.cues));
  const songs = recipe(cue, show.media).parts.map((part) => part.song).filter((song) => { const key = soundOf(song); if (known.has(key)) return false; known.add(key); return true; });
  const cues = songs.map((song, index): AudioCue => {
    // The first one keeps the identity of the piece, so a button or a spoken phrase for it still starts something.
    const own = index === 0 ? cueId : taken.has(song.id) ? id() : song.id; taken.add(own);
    return { ...copyDocument(song), id: own, preWaitMs: index === 0 ? cue.preWaitMs : song.preWaitMs, autoPlay: index === 0 ? cue.autoPlay ?? false : false, crossfadeEnabled: index === songs.length - 1 && cue.crossfadeEnabled === true, crossfadeMs: index === songs.length - 1 ? cue.crossfadeMs ?? 2000 : song.crossfadeMs ?? 2000 };
  });
  const last = cues.at(-1)!.id;
  let next: Show = { ...show, cues: { ...show.cues, ...Object.fromEntries(cues.map((song) => [song.id, song])) } };
  const spread = (order: readonly Id[]) => order.flatMap((song) => song === cueId ? cues.map((one) => one.id) : [song]);
  next = { ...next, sets: next.sets.map((set) => ({ ...set, cueOrder: spread(set.cueOrder), hitCueIds: spread(set.hitCueIds) })) };
  for (const set of show.sets) {
    const before = editSet(show, set.id, (value) => ({ ...value, cueOrder: value.cueOrder.flatMap((song) => song === cueId ? last === cueId ? [cueId] : [cueId, id(), last] : [song]) }));
    next = keepNeighbourTransitions(before, next, set.id);
  }
  return { show: withoutOldRecordings(next), cueIds: cues.map((song) => song.id) };
}

/** What the phone has to play into the recording, as the native renderer reads it. */
export function mixRequest(mix: SongMix, media: Show['media']): readonly object[] {
  return mixPlan(mix, media).map(({ mediaAssetId, gainDb, ...part }) => ({ ...part, uri: media[mediaAssetId]!.localUri, gain: 10 ** (Math.min(0, gainDb) / 20) }));
}

const LONGEST_NAME = 60;
const short = (name: string, most: number): string => { const letters = [...name]; return letters.length > most ? `${letters.slice(0, most - 1).join('').trimEnd()}…` : name; };
/** "Rain + Thunder", or the first one and how many more when that would be a paragraph. */
export function pieceName(titles: readonly string[], more: (first: string, count: number) => string): string {
  const names = titles.filter((title, index) => titles.indexOf(title) === index); const whole = names.join(' + ');
  if ([...whole].length <= LONGEST_NAME || names.length === 1) return short(whole, 200);
  return names.length === 2 ? names.map((name) => short(name, 40)).join(' + ') : more(short(names[0]!, 60), names.length - 1);
}
