import { applyEditOperations, type EditOperation } from '../../src/ai/operations';
import { sampleShow, transitionAfter, type AudioCue, type Show } from '../../src/domain';

const base: EditOperation = { kind: 'setBoolean', cueIds: [], field: null, numberValue: null, boolValue: null, textValue: null, destinationIndex: null, phrase: null, action: null, scopeCueId: null, targetCueId: null, delayMs: null };
const song = (id: string, more: Partial<AudioCue> = {}): AudioCue => ({ ...(sampleShow.cues.opening as AudioCue), id, name: id, autoPlay: false, crossfadeEnabled: false, crossfadeMs: 2000, ...more });
const playlist = (...songs: AudioCue[]): Show => ({ ...sampleShow, cues: Object.fromEntries(songs.map((cue) => [cue.id, cue])), sets: [{ id: 'set-main', name: 'Main', cueOrder: songs.map((cue) => cue.id), hitCueIds: [], transportMode: 'oms' }] });
const between = (show: Show) => show.sets[0]!.cueOrder.slice(0, -1).map((id) => transitionAfter(show.cues, show.sets[0]!.cueOrder, id)!.kind);
let sequence = 0; const nextId = () => `ai-crossfade-${++sequence}`;

describe('crossfades made with the smart editing page', () => {
  it('happen between the songs when they are turned on, and wait for GO again when they are turned off', () => {
    const on = applyEditOperations(playlist(song('a'), song('b'), song('c')), 'set-main', [{ ...base, cueIds: ['a', 'b', 'c'], field: 'crossfadeEnabled', boolValue: true }], 'en', nextId);
    expect(between(on)).toEqual(['crossfade', 'crossfade']);
    const off = applyEditOperations(on, 'set-main', [{ ...base, cueIds: ['a', 'b', 'c'], field: 'crossfadeEnabled', boolValue: false }], 'en', nextId);
    expect(between(off)).toEqual(['wait', 'wait']);
  });
  it('leave alone what the same request says about the next song, and songs that play straight on', () => {
    const start = playlist(song('a', { crossfadeEnabled: true }), song('b', { autoPlay: true }), song('c', { autoPlay: true }), song('d'));
    const follow = { ...base, cueIds: ['b'], field: 'autoPlay' as const, boolValue: true }; const plain = { ...base, cueIds: ['a'], field: 'crossfadeEnabled' as const, boolValue: false };
    expect(between(applyEditOperations(start, 'set-main', [follow, plain], 'en', nextId))).toEqual(['follow', 'follow', 'wait']);
    expect(between(applyEditOperations(start, 'set-main', [plain, follow], 'en', nextId))).toEqual(['follow', 'follow', 'wait']);
    expect(between(applyEditOperations(start, 'set-main', [{ ...plain, cueIds: ['a', 'b', 'c', 'd'] }], 'en', nextId))).toEqual(['wait', 'follow', 'wait']);
  });
});
