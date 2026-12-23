import type { AudioCue, Cue, Id, Show, ShowSet } from './model';

/**
 * What the native OMS transport does between two songs, described as one choice.
 *
 * Native reads two fields on two songs: `crossfadeEnabled` on the outgoing song
 * and `autoPlay` on the incoming one. Authoring always writes them together, so
 * one half can never be left behind and start a song by surprise.
 */
export type SongTransition =
  | { readonly kind: 'wait' }
  | { readonly kind: 'crossfade'; readonly ms: number }
  | { readonly kind: 'follow' };

export const DEFAULT_CROSSFADE_MS = 2000;

type Cues = Readonly<Record<Id, Cue>>;
const audioCue = (cues: Cues, id: Id | undefined): AudioCue | null => {
  const cue = id !== undefined && Object.prototype.hasOwnProperty.call(cues, id) ? cues[id] : undefined;
  return cue?.type === 'audio' ? cue : null;
};

/** Null when there is no following song, or when that step can only be started with GO. */
export function transitionBetween(cues: Cues, fromId: Id | undefined, toId: Id | undefined): SongTransition | null {
  const incoming = audioCue(cues, toId);
  if (fromId === undefined || !Object.prototype.hasOwnProperty.call(cues, fromId) || !incoming) return null;
  // A wait step carries its own answer, whatever the next song says.
  const step = cues[fromId];
  if (step?.type === 'wait') return { kind: step.continue === 'auto' ? 'follow' : 'wait' };
  if (!incoming.autoPlay) return { kind: 'wait' };
  const outgoing = audioCue(cues, fromId);
  const ms = outgoing?.crossfadeMs ?? DEFAULT_CROSSFADE_MS;
  return outgoing?.crossfadeEnabled && ms > 0 ? { kind: 'crossfade', ms } : { kind: 'follow' };
}

/** The transition into the song after `cueId` in this playlist. */
export function transitionAfter(cues: Cues, cueOrder: readonly Id[], cueId: Id): SongTransition | null {
  const index = cueOrder.indexOf(cueId);
  return index < 0 ? null : transitionBetween(cues, cueId, cueOrder[index + 1]);
}

/** Write both halves of one transition together. Every other song keeps its settings. */
export function applyTransition(show: Show, setId: Id, fromCueId: Id, transition: SongTransition): Show {
  const set = show.sets.find((candidate) => candidate.id === setId);
  if (!set) throw new Error('Set does not exist.');
  if (set.transportMode !== 'oms') throw new Error('This playlist does not support transitions.');
  const index = set.cueOrder.indexOf(fromCueId);
  const outgoing = index < 0 ? undefined : show.cues[fromCueId];
  const incoming = index < 0 ? null : audioCue(show.cues, set.cueOrder[index + 1]);
  if (!outgoing || !incoming) throw new Error('There is no following song for this transition.');
  if (transition.kind === 'crossfade' && (outgoing.type !== 'audio' || !Number.isSafeInteger(transition.ms) || transition.ms <= 0)) throw new Error('This crossfade is not valid.');
  return { ...show, cues: { ...show.cues,
    ...(outgoing.type === 'wait' ? { [outgoing.id]: { ...outgoing, continue: transition.kind === 'wait' ? 'manual' as const : 'auto' as const } } : {}),
    ...(outgoing.type === 'audio' ? { [outgoing.id]: { ...outgoing, crossfadeEnabled: transition.kind === 'crossfade', ...(transition.kind === 'crossfade' ? { crossfadeMs: transition.ms } : {}) } } : {}),
    [incoming.id]: { ...incoming, autoPlay: transition.kind !== 'wait' } } };
}

/**
 * A transition belongs to a pair of neighbours. When reordering, removing or
 * copying separates the pair, both halves return to waiting for GO: a song never
 * starts by itself after a neighbour nobody chose for it.
 */
export function keepNeighbourTransitions(before: Show, after: Show, setId: Id): Show {
  const next = after.sets.find((candidate) => candidate.id === setId);
  const previous: ShowSet | undefined = before.sets.find((candidate) => candidate.id === setId);
  if (!next || next.transportMode !== 'oms') return after;
  const pairs = new Set((previous?.cueOrder ?? []).slice(1).map((id, index) => JSON.stringify([previous!.cueOrder[index], id])));
  const paired = (from: Id | undefined, to: Id | undefined) => from !== undefined && to !== undefined && pairs.has(JSON.stringify([from, to]));
  let cues = after.cues;
  next.cueOrder.forEach((id, index) => {
    const cue = audioCue(cues, id);
    if (!cue) return;
    const autoPlay = cue.autoPlay && paired(next.cueOrder[index - 1], id);
    const crossfadeEnabled = cue.crossfadeEnabled && paired(id, next.cueOrder[index + 1]);
    if (Boolean(cue.autoPlay) !== Boolean(autoPlay) || Boolean(cue.crossfadeEnabled) !== Boolean(crossfadeEnabled))
      cues = { ...cues, [id]: { ...cue, autoPlay: Boolean(autoPlay), crossfadeEnabled: Boolean(crossfadeEnabled) } };
  });
  return cues === after.cues ? after : { ...after, cues };
}
