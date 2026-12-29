import { arranged, keepNeighbourTransitions, MAX_MIX_PARTS, mixLevel, mixPlan, onTimeline, outerFades, partMs, sharedEdges, suggestedJoin, transitionBetween,
  type AudioCue, type Cue, type Id, type MediaAsset, type MixJoin, type MixPart, type MixSong, type Show, type SongMix } from '../domain';
import { copyDocument, editSet, type IdFactory } from './operations';

/** A recording that the app made itself. Its songs are in the show, so it can always be made again. */
export const MIX_ASSET = 'mix-';
/** `gainDb` stays inside what the volume control offers. */
const loudness = (gainDb: number): number => Math.max(-96, Math.min(12, Math.round(gainDb * 100) / 100));

export function plainSong(cue: AudioCue): MixSong { const { mix: _mix, endsAsRecorded: _own, ...song } = cue; return song; }
export function audioCue(show: Pick<Show, 'cues'>, cueId: Id | undefined): AudioCue | null {
  const cue = cueId !== undefined && Object.prototype.hasOwnProperty.call(show.cues, cueId) ? show.cues[cueId] : undefined;
  return cue?.type === 'audio' ? cue : null;
}

/**
 * The parts as they sound now. The volume and the two outer fades can be changed on the finished song, like any song's;
 * here they go back to the parts they belong to, so nothing is lost when a part is moved, added or taken out. A fade that
 * is over several sounds at once belongs to none of them and stays with the finished song.
 */
export function recipe(cue: AudioCue, media: Show['media']): SongMix {
  const mix = arranged(cue.mix ?? { layout: 'row', parts: [{ song: plainSong(cue), startMs: 0 }] }, media);
  const louder = cue.gainDb - mixLevel(mix); const now = outerFades(mix, media); const shared = sharedEdges(mix, media); const last = lastHeard(mix, media);
  return { ...mix, parts: mix.parts.map((part, index) => {
    const fades = { ...(index === 0 && !shared.start && cue.fadeInMs !== now.fadeInMs ? { fadeInMs: cue.fadeInMs } : {}),
      ...(index === last && !shared.end && cue.fadeOutMs !== now.fadeOutMs ? { fadeOutMs: cue.fadeOutMs } : {}),
      ...(index === last && !shared.end && cue.fadeCurve !== now.fadeCurve ? { fadeCurve: cue.fadeCurve } : {}) };
    return { ...part, ...(part.own ? { own: { ...part.own, ...fades } } : {}), song: { ...part.song, gainDb: loudness(part.song.gainDb + louder), ...fades } };
  }) };
}
const endOf = (part: MixPart, media: Show['media']): number => part.startMs + partMs(part.song, media);
function lastHeard(mix: SongMix, media: Show['media']): number { return mix.parts.reduce((latest, part, index) => endOf(part, media) > endOf(mix.parts[latest]!, media) ? index : latest, 0); }

/** One sound that was set six times is still one song: the one that its copies repeat. */
export const rootOf = (part: MixPart): Id => part.copyOf ?? part.song.id;
/** The song as it was before it became a part: with the fades it had before the timeline gave it others. */
const song = (part: MixPart): MixSong => ({ ...part.song, ...part.own });
/** Every song once, in the order in which they are heard. */
function songsOf(parts: readonly MixPart[]): readonly MixSong[] {
  const known = new Set<Id>();
  return parts.flatMap((part): MixSong[] => { const root = rootOf(part); if (known.has(root)) return []; known.add(root); return [{ ...song(parts.find((one) => one.song.id === root) ?? part), id: root }]; });
}

/** What the finished song takes over from its parts. Everything else on it is the performer's own. */
export type Sounding = Pick<AudioCue, 'gainDb' | 'fadeInMs' | 'fadeOutMs' | 'fadeCurve'>
export function sounding(mix: SongMix, media: Show['media']): Sounding { return { gainDb: loudness(mixLevel(mix)), ...outerFades(mix, media) }; }
/** The same for a piece that is there already: a fade over several sounds at once was chosen for the whole, so it stays. */
function heard(cue: AudioCue, before: SongMix, mix: SongMix, media: Show['media']): Sounding & Pick<AudioCue, 'endsAsRecorded'> {
  const was = sharedEdges(before, media); const now = sharedEdges(mix, media);
  return { ...sounding(mix, media), ...(was.start && now.start ? { fadeInMs: cue.fadeInMs } : {}), ...(was.end && now.end ? { fadeOutMs: cue.fadeOutMs, fadeCurve: cue.fadeCurve } : {}), ...(now.end ? { endsAsRecorded: true } : {}) };
}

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
/** What a change of speed on the whole means for its parts. Null where a part would leave the speeds that the player has. */
function atSpeed(mix: SongMix, rate: number): SongMix | null {
  if (rate === 1) return mix;
  const real = (ms: number) => Math.round(ms / rate); const fades = <T extends { readonly fadeInMs: number; readonly fadeOutMs: number }>(value: T): T => ({ ...value, fadeInMs: real(value.fadeInMs), fadeOutMs: real(value.fadeOutMs) });
  const parts = mix.parts.map((part): MixPart => ({ ...part, startMs: real(part.startMs), song: { ...fades(part.song), playbackRate: Math.round((part.song.playbackRate ?? 1) * rate * 1e4) / 1e4 },
    ...(part.own ? { own: fades(part.own) } : {}), ...(part.join && part.join.kind !== 'cut' ? { join: { kind: part.join.kind, ms: Math.max(1, real(part.join.ms)) } } : {}) }));
  return parts.every((part) => part.song.playbackRate! >= 0.7 && part.song.playbackRate! <= 2) ? { ...mix, parts } : null;
}
/** The songs of a combined one, one by one. Null while something was cut off the whole: then only the recording says how it sounds. */
function opened(cue: AudioCue, media: Show['media']): SongMix | null {
  if (!cue.mix || cue.trimInMs !== 0 || cue.trimOutMs !== undefined && cue.trimOutMs < (media[cue.mediaAssetId]?.durationMs ?? 0)) return null;
  return atSpeed(recipe(cue, media), cue.playbackRate ?? 1);
}

/** One piece out of these songs, in this order. A combined song among them hands over its own songs, so there is never one inside another. */
export function joined(show: Show, setId: Id, cueIds: readonly Id[], id: IdFactory): SongMix {
  const order = show.sets.find((set) => set.id === setId)?.cueOrder ?? [];
  const cues = cueIds.map((cueId) => { const cue = audioCue(show, cueId); if (!cue) throw new Error('Song does not exist.'); return cue; });
  const joins = cues.map((cue, index) => cues[index + 1] ? chosenJoin(show, order, cue, cues[index + 1]!) : undefined);
  const whole: SongMix = arranged({ layout: 'row', parts: cues.map((cue, index) => ({ song: plainSong(cue), startMs: 0, ...(joins[index] ? { join: joins[index] } : {}) })) }, show.media);
  const inside = cues.map((cue) => opened(cue, show.media));
  const free = inside.some((mix) => mix?.layout === 'timeline'); const outer = free ? onTimeline(whole, show.media) : whole;
  const parts = outer.parts.flatMap((part, index): MixPart[] => {
    const mix = inside[index]; if (!mix) return [part];
    if (!free) return mix.parts.map(({ join, ...inner }, at) => ({ ...inner, ...(at < mix.parts.length - 1 ? join ? { join } : {} : part.join ? { join: part.join } : {}) }));
    // On a timeline the whole keeps its place, and how it begins and ends is up to its first and last sound.
    const loose = onTimeline(mix, show.media); const placed = loose.parts; const last = lastHeard(loose, show.media);
    return placed.map((one, at) => ({ ...one, startMs: one.startMs + part.startMs, song: { ...one.song,
      ...(at === 0 ? { fadeInMs: part.song.fadeInMs } : {}), ...(at === last ? { fadeOutMs: part.song.fadeOutMs, fadeCurve: part.song.fadeCurve } : {}) } }));
  });
  if (parts.length > MAX_MIX_PARTS) throw new Error('MIX_TOO_MANY');
  // The same song from two combined ones is two songs here, and each keeps its own copies.
  const seen = new Set<Id>(); let from = 0;
  const own = outer.parts.flatMap((_part, index): MixPart[] => {
    const group = parts.slice(from, from += inside[index]?.parts.length ?? 1); const names = new Map(group.filter((part) => seen.has(part.song.id)).map((part) => [part.song.id, id()])); group.forEach((part) => seen.add(part.song.id));
    return group.map((part) => ({ ...part, song: { ...part.song, id: names.get(part.song.id) ?? part.song.id }, ...(part.copyOf ? { copyOf: names.get(part.copyOf) ?? part.copyOf } : {}) }));
  });
  return arranged({ layout: free ? 'timeline' : 'row', parts: own }, show.media);
}

/** Where a cue is needed apart from this one playlist: as a Hit, in another playlist or inside a group. */
function neededElsewhere(show: Show, setId: Id, cueId: Id): boolean {
  return show.sets.some((set) => set.hitCueIds.includes(cueId) || set.id !== setId && set.cueOrder.includes(cueId)) ||
    Object.values(show.cues).some((cue) => cue.type === 'group' && cue.children.some((child) => child.cueId === cueId));
}
/** Everything in the show that names one song names another one now. */
function renamed(show: Show, from: Id, to: (use: 'first' | 'last') => Id): Show {
  const cues = Object.fromEntries(Object.entries(show.cues).map(([key, cue]): [Id, Cue] => [key, (cue.type === 'fade' || cue.type === 'stop') && cue.selector.kind === 'cueIds' && cue.selector.cueIds.includes(from)
    ? { ...cue, selector: { kind: 'cueIds', cueIds: cue.selector.cueIds.map((id) => id === from ? to('first') : id) } } : cue]));
  const voiceRules = show.voiceRules?.map((rule) => ({ ...rule, ...(rule.cueId === from ? { cueId: to(rule.action.type === 'GO' ? 'last' : 'first') } : {}), action: rule.action.type === 'PLAY' && rule.action.cueId === from ? { ...rule.action, cueId: to('first') } : rule.action }));
  return { ...show, cues, ...(voiceRules ? { voiceRules } : {}) };
}
/** Recordings of earlier versions of a piece are not named any more. Songs the performer added always stay on record. */
export function withoutOldRecordings(show: Show): Show {
  const used = new Set(Object.values(show.cues).flatMap((cue) => cue.type === 'audio' ? [cue.mediaAssetId, ...(cue.mix?.parts ?? []).map((part) => part.song.mediaAssetId)] : []));
  return { ...show, media: Object.fromEntries(Object.entries(show.media).filter(([key]) => used.has(key) || !key.startsWith(MIX_ASSET))) };
}

export interface CombinedSongs { readonly show: Show; readonly cueId: Id; /** Songs that are only inside the piece now. */ readonly absorbed: ReadonlySet<Id> }

/**
 * Put the finished recording where the first of its songs stood, in place of all of them. It is a song of its own: the
 * others keep their identity inside it, so whatever was made for one of them still finds it.
 */
export function combined(show: Show, setId: Id, cueIds: readonly Id[], mix: SongMix, recording: MediaAsset, name: string, id: IdFactory): CombinedSongs {
  const set = show.sets.find((candidate) => candidate.id === setId); const picked = new Set(cueIds);
  if (!set || cueIds.length < 2 || picked.size !== cueIds.length || cueIds.some((cueId) => !set.cueOrder.includes(cueId))) throw new Error('Choose at least two songs of this playlist.');
  const songs = cueIds.map((cueId) => audioCue(show, cueId)!); const first = songs[0]!; const last = songs.at(-1)!;
  const keeps = new Set(cueIds.filter((cueId) => neededElsewhere(show, setId, cueId)));
  // A combined song that is among them stays itself and only grows, so a remote button for it still starts it.
  const pieces = songs.filter((one) => one.mix && !keeps.has(one.id)); const cueId = pieces[0]?.id ?? id(); const absorbed = new Set(cueIds.filter((song) => !keeps.has(song)));
  const notes = [...new Set(songs.flatMap((song) => song.notes?.trim() ? [song.notes.trim()] : []))].join('\n\n');
  const artwork = songs.find((song) => song.artworkAssetId)?.artworkAssetId; const visual = songs.find((song) => song.visualAssetId)?.visualAssetId;
  const piece: AudioCue = {
    id: cueId, type: 'audio', name, tags: [...new Set(songs.flatMap((song) => song.tags))].filter((tag) => !tag.startsWith('download:')), ...(first.colorToken ? { colorToken: first.colorToken } : {}), ...(notes ? { notes: notes.slice(0, 8192) } : {}),
    mediaAssetId: recording.id, trimInMs: 0, ...sounding(mix, show.media), ...(sharedEdges(mix, show.media).end ? { endsAsRecorded: true } : {}), preWaitMs: first.preWaitMs, endBehavior: last.endBehavior === 'autoFollow' ? 'autoFollow' : 'stopAndReadyNext', playbackRate: 1,
    autoPlay: first.autoPlay ?? false, crossfadeEnabled: last.crossfadeEnabled ?? false, crossfadeMs: last.crossfadeMs ?? 2000,
    ...(artwork ? { artworkAssetId: artwork } : {}), ...(visual ? { visualAssetId: visual } : {}),
    mix,
  };
  const place = set.cueOrder.findIndex((song) => picked.has(song)); const others = set.cueOrder.filter((song) => !picked.has(song));
  const cueOrder = [...others.slice(0, place), cueId, ...others.slice(place)];
  const cues = Object.fromEntries(Object.entries({ ...show.cues, [cueId]: piece }).filter(([key]) => key === cueId || !absorbed.has(key)));
  const next = editSet({ ...show, cues, media: { ...show.media, [recording.id]: recording } }, setId, (value) => ({ ...value, cueOrder }));
  // Only what led into the first song and out of the last one is still a pair that somebody chose.
  const gap = id(); const before = editSet(show, setId, (value) => ({ ...value, cueOrder: value.cueOrder.flatMap((song) => song === first.id ? [cueId, gap] : song === last.id ? [gap, cueId] : picked.has(song) ? [gap] : [song]) }));
  return { show: withoutOldRecordings(keepNeighbourTransitions(before, pieces.slice(1).reduce((changed, one) => renamed(changed, one.id, () => cueId), next), setId)), cueId, absorbed };
}


/**
 * The same piece with other parts. Songs of the playlist that were added move into it, and a song that was taken out stands
 * behind it again, so nothing is lost either way. `recording` is left out when only its volume or its outer fades changed.
 * With one song left there is nothing combined any more: it is that song again. `stays` keeps the identity of the piece
 * for it, because a remote button starts the piece.
 */
export function remixed(show: Show, setId: Id, cueId: Id, mix: SongMix, recording: MediaAsset | undefined, id: IdFactory, stays = false): Show {
  const cue = audioCue(show, cueId); if (!cue?.mix) throw new Error('Combined song does not exist.');
  const set = show.sets.find((candidate) => candidate.id === setId); if (!set) throw new Error('Set does not exist.');
  const before = recipe(cue, show.media); const known = new Set(before.parts.map((part) => part.song.id)); const has = (key: Id) => Object.prototype.hasOwnProperty.call(show.cues, key);
  const added = new Set(mix.parts.map((part) => part.song.id).filter((one) => !known.has(one) && one !== cueId && set.cueOrder.includes(one)));
  const moved = new Set([...added].filter((one) => !neededElsewhere(show, setId, one)));
  const { trimOutMs, endsAsRecorded: _own, ...whole } = cue; const only = mix.parts.length === 1 && mix.layout === 'row' ? songsOf(mix.parts)[0]! : null;
  const pieceId = only && !stays && !has(only.id) ? only.id : cueId;
  const piece: AudioCue = only ? { ...copyDocument(only), id: pieceId, preWaitMs: cue.preWaitMs, autoPlay: cue.autoPlay ?? false, crossfadeEnabled: cue.crossfadeEnabled ?? false, crossfadeMs: cue.crossfadeMs ?? 2000 }
    : { ...whole, ...(recording ? { mediaAssetId: recording.id, trimInMs: 0 } : trimOutMs === undefined ? {} : { trimOutMs }), ...heard(cue, before, mix, show.media), mix };
  const inside = new Set(mix.parts.map(rootOf));
  const back = songsOf(before.parts).filter((one) => !inside.has(one.id)).map((one): AudioCue => ({ ...copyDocument(one), id: has(one.id) ? id() : one.id, autoPlay: false, crossfadeEnabled: false }));
  const kept = Object.entries({ ...show.cues, [pieceId]: piece, ...Object.fromEntries(back.map((one) => [one.id, one])) }).filter(([key]) => !moved.has(key) && (key !== cueId || pieceId === cueId));
  const place = (order: readonly Id[]) => order.map((one) => one === cueId ? pieceId : one);
  const swapped = { ...show, sets: show.sets.map((value) => ({ ...value, cueOrder: place(value.cueOrder), hitCueIds: place(value.hitCueIds) })) };
  const next = editSet({ ...swapped, cues: Object.fromEntries(kept), media: { ...show.media, ...(recording ? { [recording.id]: recording } : {}) } }, setId, (value) => {
    const order = value.cueOrder.filter((one) => !added.has(one)); const at = order.indexOf(pieceId); const behind = at < 0 ? order.length : at + 1;
    return { ...value, cueOrder: [...order.slice(0, behind), ...back.map((one) => one.id), ...order.slice(behind)] };
  });
  return withoutOldRecordings(keepNeighbourTransitions(swapped, pieceId === cueId ? next : renamed(next, cueId, () => pieceId), setId));
}

/** A version from the history whose recording was cleared away since: the same piece with the recording made again. */
export function rerecorded(show: Show, cueId: Id, recording: MediaAsset): Show {
  const cue = audioCue(show, cueId); if (!cue) return show;
  const trimmed = cue.trimOutMs !== undefined && cue.trimOutMs > recording.durationMs ? { ...cue, trimOutMs: recording.durationMs } : cue;
  return withoutOldRecordings({ ...show, cues: { ...show.cues, [cueId]: { ...trimmed, mediaAssetId: recording.id } }, media: { ...show.media, [recording.id]: recording } });
}

/**
 * The songs on their own again, at the place of the piece, each as loud as it was in it. They wait for GO: nobody chose how
 * they follow each other alone. Each has its own identity back, but the first one stays the piece when a remote button starts that.
 */
export function takenApart(show: Show, cueId: Id, id: IdFactory, stays = false): { readonly show: Show; readonly cueIds: readonly Id[] } {
  const cue = audioCue(show, cueId); if (!cue?.mix) throw new Error('Combined song does not exist.');
  const taken = new Set<Id>(Object.keys(show.cues)); const now = recipe(cue, show.media); const songs = songsOf((atSpeed(now, cue.playbackRate ?? 1) ?? now).parts);
  const cues = songs.map((one, index): AudioCue => {
    const own = index === 0 && stays ? cueId : taken.has(one.id) ? id() : one.id; taken.add(own);
    return { ...copyDocument(one), id: own, preWaitMs: index === 0 ? cue.preWaitMs : one.preWaitMs, autoPlay: index === 0 ? cue.autoPlay ?? false : false, crossfadeEnabled: index === songs.length - 1 && cue.crossfadeEnabled === true, crossfadeMs: index === songs.length - 1 ? cue.crossfadeMs ?? 2000 : one.crossfadeMs ?? 2000 };
  });
  const first = cues[0]!.id; const last = cues.at(-1)!.id; const gap = id();
  const spread = (order: readonly Id[]) => order.flatMap((one) => one === cueId ? cues.map((song) => song.id) : [one]);
  let next: Show = renamed({ ...show, cues: Object.fromEntries([...Object.entries(show.cues).filter(([key]) => key !== cueId), ...cues.map((one) => [one.id, one] as const)]), sets: show.sets.map((set) => ({ ...set, cueOrder: spread(set.cueOrder), hitCueIds: spread(set.hitCueIds) })) }, cueId, (use) => use === 'last' ? last : first);
  for (const set of show.sets) {
    const before = editSet(show, set.id, (value) => ({ ...value, cueOrder: value.cueOrder.flatMap((one) => one !== cueId ? [one] : first === last ? [first] : [first, gap, last]) }));
    next = keepNeighbourTransitions(before, next, set.id);
  }
  return { show: withoutOldRecordings(next), cueIds: cues.map((one) => one.id) };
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
