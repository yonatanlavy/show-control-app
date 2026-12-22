import { applyEditOperations, type EditOperation } from '../../src/ai/operations';
import { sampleShow } from '../../src/domain';
const base: EditOperation = { kind: 'setNumber', cueIds: ['opening'], field: 'trimInMs', numberValue: 0, boolValue: null, textValue: null, destinationIndex: null, phrase: null, action: null, scopeCueId: null, targetCueId: null, delayMs: null };
const trim = (field: 'trimInMs' | 'trimOutMs', numberValue: number): EditOperation => ({ ...base, field, numberValue });
let sequence = 0; const nextId = () => `lane3-${++sequence}`;

describe('lane 3: assistant trim edits', () => {
  it.each([
    ['a start after the end', [trim('trimInMs', 80_000)]],
    ['a start equal to the end', [trim('trimInMs', 78_000)]],
    ['an end beyond the file', [trim('trimOutMs', 90_000)]],
    ['an end before the start', [trim('trimInMs', 10_000), trim('trimOutMs', 5_000)]],
  ] as const)('rejects %s, which preflight could never arm', (_label, operations) => {
    expect(() => applyEditOperations(sampleShow, 'set-main', operations, 'en', nextId)).toThrow('Invalid millisecond timing');
  });
  it('accepts a valid final trim reached in either order', () => {
    const updated = applyEditOperations(sampleShow, 'set-main', [trim('trimOutMs', 20_000), trim('trimInMs', 10_000)], 'en', nextId);
    expect(updated.cues.opening).toMatchObject({ trimInMs: 10_000, trimOutMs: 20_000 });
    const short = { ...sampleShow, cues: { ...sampleShow.cues, opening: { ...sampleShow.cues.opening!, trimOutMs: 30_000 } as never } };
    expect(applyEditOperations(short, 'set-main', [trim('trimInMs', 40_000), trim('trimOutMs', 50_000)], 'en', nextId).cues.opening).toMatchObject({ trimInMs: 40_000, trimOutMs: 50_000 });
  });
});
