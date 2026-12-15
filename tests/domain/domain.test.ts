import { compileRunSnapshot, isLiveMode, sampleControllerProfiles, sampleShow, transitionRunState } from '../../src/domain';
import { validateShowDocument } from '../../src/domain/validate-show';
import type { Show } from '../../src/domain';

describe('run snapshot compiler', () => {
  it('compiles the sample into a bounded immutable run snapshot', () => {
    const result = compileRunSnapshot(sampleShow, 'set-main', sampleControllerProfiles);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.voiceLimit).toBe(8);
    expect(Object.isFrozen(result.snapshot)).toBe(true);
    expect(Object.isFrozen(result.snapshot.cueOrder)).toBe(true);
    expect(Object.isFrozen(result.snapshot.cues.opening)).toBe(true);
    expect(result.snapshot.media.map((x) => x.id).sort()).toEqual(['media-bed', 'media-hit', 'media-open']);
  });
  it('accepts groups through eight voices and rejects larger groups', () => {
    const crossfade = sampleShow.cues.crossfade;
    if (crossfade?.type !== 'group') throw new Error('Sample crossfade must be a group cue.');
    for (let size = 1; size <= 12; size += 1) {
      const show: Show = { ...sampleShow, cues: { ...sampleShow.cues, crossfade: { ...crossfade,
        children: Array.from({ length: size }, (_, index) => ({ cueId: index % 2 ? 'bed' : 'reveal', offsetMs: index })) } } };
      const result = compileRunSnapshot(show, 'set-main', sampleControllerProfiles);
      expect(result.ok).toBe(size <= 8);
    }
  });
  it('blocks a wait cue inside a group at preflight but still lets the show be saved', () => {
    const crossfade = sampleShow.cues.crossfade;
    if (crossfade?.type !== 'group' || sampleShow.cues.hold?.type !== 'wait') throw new Error('Sample cues changed.');
    const show: Show = { ...sampleShow, cues: { ...sampleShow.cues,
      crossfade: { ...crossfade, children: [...crossfade.children, { cueId: 'hold', offsetMs: 0 }] } } };
    const result = compileRunSnapshot(show, 'set-main', sampleControllerProfiles);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues).toEqual([expect.objectContaining({ code: 'UNSUPPORTED_GROUP_CHILD', cueId: 'crossfade' })]);
    expect(() => validateShowDocument(show)).not.toThrow();
  });
  it('blocks a panic fade longer than Settings offers at preflight, never when saving', () => {
    expect(compileRunSnapshot({ ...sampleShow, panicFadeMs: 30_000 }, 'set-main', sampleControllerProfiles).ok).toBe(true);
    const show: Show = { ...sampleShow, panicFadeMs: 600_000 };
    const result = compileRunSnapshot(show, 'set-main', sampleControllerProfiles);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues).toEqual([expect.objectContaining({ code: 'PANIC_FADE_TOO_LONG' })]);
    expect(() => validateShowDocument(show)).not.toThrow();
  });
  it('still accepts audio, fade and stop children in a group', () => {
    const crossfade = sampleShow.cues.crossfade;
    if (crossfade?.type !== 'group') throw new Error('Sample cues changed.');
    const children = Object.values(sampleShow.cues).filter((cue) => cue.type === 'audio' || cue.type === 'fade' || cue.type === 'stop').slice(0, 8).map((cue) => ({ cueId: cue.id, offsetMs: 0 }));
    expect(children.some((child) => sampleShow.cues[child.cueId]?.type !== 'audio')).toBe(true);
    const show: Show = { ...sampleShow, cues: { ...sampleShow.cues, crossfade: { ...crossfade, children } } };
    expect(compileRunSnapshot(show, 'set-main', sampleControllerProfiles).ok).toBe(true);
  });
  it('counts only audio children against group voice capacity', () => {
    const crossfade = sampleShow.cues.crossfade;
    const finale = sampleShow.cues.finale;
    if (crossfade?.type !== 'group' || finale?.type !== 'fade') throw new Error('Sample cues changed.');
    const show: Show = { ...sampleShow, cues: { ...sampleShow.cues,
      crossfade: { ...crossfade, children: [
        ...Array.from({ length: 8 }, (_, index) => ({ cueId: index % 2 ? 'bed' : 'reveal', offsetMs: index })),
        ...Array.from({ length: 4 }, (_, index) => ({ cueId: 'finale', offsetMs: index })),
      ] },
    } };
    expect(compileRunSnapshot(show, 'set-main', sampleControllerProfiles).ok).toBe(true);
  });
  it('allows whole-file auto-follow when decoded media supplies a finite end', () => {
    const opening = sampleShow.cues.opening;
    if (opening?.type !== 'audio') throw new Error('Sample opening must be audio.');
    const { trimOutMs: _trimOutMs, ...wholeFileOpening } = opening;
    const show: Show = { ...sampleShow, cues: { ...sampleShow.cues,
      opening: { ...wholeFileOpening, endBehavior: 'autoFollow' },
    } };
    expect(compileRunSnapshot(show, 'set-main', sampleControllerProfiles).ok).toBe(true);
  });
  it('rejects invalid timing, missing controller references, and duplicate stack entries', () => {
    const opening = sampleShow.cues.opening;
    if (opening?.type !== 'audio') throw new Error('Sample opening must be audio.');
    const show: Show = { ...sampleShow,
      cues: { ...sampleShow.cues, opening: { ...opening, trimInMs: Number.NaN } },
      sets: [{ ...sampleShow.sets[0]!, cueOrder: ['opening', 'opening'] }],
    };
    const result = compileRunSnapshot(show, 'set-main');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((item) => item.code === 'INVALID_TIMING')).toBe(true);
      expect(result.issues.some((item) => item.code === 'DUPLICATE_REFERENCE')).toBe(true);
      expect(result.issues.some((item) => item.code === 'CONTROLLER_MISSING')).toBe(true);
    }
  });
  it('rejects a song crossfade the native engine would refuse to prepare', () => {
    const opening = sampleShow.cues.opening;
    if (opening?.type !== 'audio') throw new Error('Sample opening must be audio.');
    const withCrossfade = (crossfadeMs: number): Show => ({ ...sampleShow, cues: { ...sampleShow.cues, opening: { ...opening, crossfadeMs } } });
    expect(compileRunSnapshot(withCrossfade(86_400_000), 'set-main', sampleControllerProfiles).ok).toBe(true);
    const result = compileRunSnapshot(withCrossfade(86_400_001), 'set-main', sampleControllerProfiles);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues).toEqual([expect.objectContaining({ code: 'INVALID_TIMING', cueId: 'opening' })]);
    expect(() => validateShowDocument(withCrossfade(86_400_001))).toThrow('INVALID_TIMING');
  });
  it('reports inherited object names as missing cues and media instead of failing preflight', () => {
    const crossfade = sampleShow.cues.crossfade;
    const opening = sampleShow.cues.opening;
    if (crossfade?.type !== 'group' || opening?.type !== 'audio') throw new Error('Sample cues changed.');
    for (const name of ['toString', 'hasOwnProperty', 'valueOf']) {
      const ordered: Show = { ...sampleShow, sets: [{ ...sampleShow.sets[0]!, cueOrder: [...sampleShow.sets[0]!.cueOrder, name] }] };
      const missingCue = compileRunSnapshot(ordered, 'set-main', sampleControllerProfiles);
      expect(missingCue.ok).toBe(false);
      if (!missingCue.ok) expect(missingCue.issues).toEqual([expect.objectContaining({ code: 'CUE_MISSING', cueId: name })]);
      const child: Show = { ...sampleShow, cues: { ...sampleShow.cues, crossfade: { ...crossfade, children: [...crossfade.children, { cueId: name, offsetMs: 0 }] } } };
      const missingChild = compileRunSnapshot(child, 'set-main', sampleControllerProfiles);
      expect(missingChild.ok).toBe(false);
      if (!missingChild.ok) expect(missingChild.issues.map((item) => item.code)).toContain('CUE_MISSING');
      expect(() => validateShowDocument(child)).toThrow('Local group refers to a missing cue.');
      const media: Show = { ...sampleShow, cues: { ...sampleShow.cues, opening: { ...opening, mediaAssetId: name } } };
      const missingMedia = compileRunSnapshot(media, 'set-main', sampleControllerProfiles);
      expect(missingMedia.ok).toBe(false);
      if (!missingMedia.ok) expect(missingMedia.issues).toEqual([expect.objectContaining({ code: 'MEDIA_MISSING', cueId: 'opening' })]);
      expect(() => validateShowDocument(media)).toThrow('Local cue refers to missing audio.');
    }
  });
  it('rejects missing local media', () => {
    const show = { ...sampleShow, media: {} };
    const result = compileRunSnapshot(show, 'set-main');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues.some((x) => x.code === 'MEDIA_MISSING')).toBe(true);
  });
});
describe('run state', () => {
  it('requires preflight before arming and explicit recovery after interruption', () => {
    let state = transitionRunState('editing', 'PREFLIGHT');
    state = transitionRunState(state, 'ARM'); state = transitionRunState(state, 'GO');
    state = transitionRunState(state, 'INTERRUPT'); expect(state).toBe('interrupted');
    expect(() => transitionRunState(state, 'RESUME')).toThrow();
    state = transitionRunState(state, 'RECOVER'); expect(transitionRunState(state, 'RESUME')).toBe('running');
  });
  it('accepts panic in every live mode, including a repeated press and after audio stopped', () => {
    for (const mode of ['armed', 'running', 'paused', 'fading', 'interrupted', 'fault', 'recovery'] as const) {
      expect(isLiveMode(mode)).toBe(true);
      expect(() => transitionRunState(mode, 'PANIC')).not.toThrow();
    }
    expect(transitionRunState(transitionRunState('running', 'PANIC'), 'PANIC')).toBe('fading');
    // Nothing becomes audible or ready: an interrupted or faulted run still needs deliberate recovery.
    expect(transitionRunState('interrupted', 'PANIC')).toBe('interrupted');
    expect(transitionRunState('fault', 'PANIC')).toBe('fault');
    expect(() => transitionRunState(transitionRunState('interrupted', 'PANIC'), 'RESUME')).toThrow();
  });
});
