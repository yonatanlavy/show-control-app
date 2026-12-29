import type { AudioCue, ControllerProfile, Cue, Id, Show, ShowSet, VoiceRule } from './model';

/**
 * Remote buttons, spoken phrases, fades and stops keep naming the song they were made for, also while that song is part of
 * a combined one. Where a playlist is prepared or shown, this finds the song that holds it now. Nothing is rewritten in the
 * show or in a remote that other shows use too, so an older version and a song that is taken out again need no repair.
 */
type Songs = Pick<Show, 'cues'>;
const own = (show: Songs, id: Id): Cue | undefined => Object.prototype.hasOwnProperty.call(show.cues, id) ? show.cues[id] : undefined;
const parts = (cue: Cue | undefined): NonNullable<AudioCue['mix']>['parts'] => cue?.type === 'audio' && cue.mix ? cue.mix.parts : [];
const holds = (show: Songs, pieceId: Id, id: Id): boolean => parts(own(show, pieceId)).some((part) => part.song.id === id);
const combines = (show: Songs): boolean => Object.values(show.cues).some((cue) => cue.type === 'audio' && cue.mix !== undefined);

/** The song of this list that plays `id`: itself, or the combined song it is in. Undefined when the list has neither. */
export function heldBy(show: Songs, list: readonly Id[], id: Id): Id | undefined {
  return list.includes(id) ? id : list.find((candidate) => holds(show, candidate, id));
}
/** The same for a name on a page: also from another playlist. */
export function homeOf(show: Songs, id: Id): Cue | undefined {
  return own(show, id) ?? Object.values(show.cues).find((cue) => holds(show, cue.id, id));
}

/** What a button means in this playlist. */
export function controllerHere(profile: ControllerProfile, show: Songs, set: ShowSet): ControllerProfile {
  if (!combines(show)) return profile;
  return { ...profile, bindings: profile.bindings.map((binding) => {
    const { command } = binding; if (!('cueId' in command)) return binding;
    const cueId = heldBy(show, command.type === 'TRIGGER_HIT' ? set.hitCueIds : set.cueOrder, command.cueId);
    return cueId === undefined || cueId === command.cueId ? binding : { ...binding, command: { ...command, cueId } };
  }) };
}

/** What a phrase means in this playlist. A phrase that led from one song to the next has nothing left to do where the two are one. */
function phrasesHere(rules: readonly VoiceRule[], show: Songs, set: ShowSet): readonly VoiceRule[] {
  const here = [...set.cueOrder, ...set.hitCueIds]; const said = new Set<string>();
  // A song that is only inside a combined song of another playlist cannot be meant here.
  const known = (list: readonly Id[], id: Id) => heldBy(show, list, id) ?? (own(show, id) ? id : undefined);
  return rules.flatMap((rule): readonly VoiceRule[] => {
    const scope = rule.cueId === undefined ? undefined : known(here, rule.cueId); const target = rule.action.type === 'PLAY' ? known(set.cueOrder, rule.action.cueId) : undefined;
    if (!own(show, rule.cueId ?? '') && rule.cueId !== undefined && scope === undefined && homeOf(show, rule.cueId)) return [];
    if (rule.action.type === 'PLAY' && target === undefined && homeOf(show, rule.action.cueId)) return [];
    const moved = scope !== undefined && scope !== rule.cueId || target !== undefined && rule.action.type === 'PLAY' && target !== rule.action.cueId;
    if (!moved) return [rule];
    if (scope !== undefined && rule.action.type === 'PLAY' && scope === target) return [];
    // GO still leads out of the last song, and would leave the piece early anywhere before it.
    if (rule.action.type === 'GO' && scope !== undefined && parts(own(show, scope)).at(-1)?.song.id !== rule.cueId) return [];
    const meant: VoiceRule = { ...rule, ...(scope === undefined ? {} : { cueId: scope }), ...(rule.action.type === 'PLAY' && target !== undefined ? { action: { ...rule.action, cueId: target } } : {}) };
    // Two songs with the same phrase for the same thing need it only once now.
    const key = JSON.stringify([meant.cueId, meant.phrases, meant.locale, meant.enabled, meant.action, meant.delayMs]);
    if (said.has(key)) return []; said.add(key); return [meant];
  });
}

/** The show as this playlist plays it. A show without a combined song is the very same object. */
export function showHere(show: Show, set: ShowSet): Show {
  if (!combines(show)) return show;
  const here = [...set.cueOrder, ...set.hitCueIds]; const home = (id: Id) => heldBy(show, here, id) ?? homeOf(show, id)?.id ?? id;
  const cues = Object.fromEntries(Object.entries(show.cues).map(([key, cue]): [Id, Cue] => [key, (cue.type === 'fade' || cue.type === 'stop') && cue.selector.kind === 'cueIds'
    ? { ...cue, selector: { kind: 'cueIds', cueIds: cue.selector.cueIds.every((id) => home(id) === id) ? cue.selector.cueIds : [...new Set(cue.selector.cueIds.map(home))] } } : cue]));
  return { ...show, cues, ...(show.voiceRules ? { voiceRules: phrasesHere(show.voiceRules, show, set) } : {}) };
}
