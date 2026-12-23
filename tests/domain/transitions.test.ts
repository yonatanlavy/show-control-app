import { applyTransition, keepNeighbourTransitions, sampleShow, transitionAfter, transitionBetween, type AudioCue, type Show, type WaitCue } from '../../src/domain'

const opening = sampleShow.cues.opening as AudioCue
const song = (id: string, changes: Partial<AudioCue> = {}): AudioCue => ({ ...opening, id, name: id, playbackRate: 1, autoPlay: false, crossfadeEnabled: false, crossfadeMs: 2000, ...changes })
const show = (...songs: AudioCue[]): Show => ({ ...sampleShow, schemaVersion: 2, cues: Object.fromEntries(songs.map((cue) => [cue.id, cue])),
  sets: [{ id: 'set', name: 'Main', cueOrder: songs.map((cue) => cue.id), hitCueIds: [], transportMode: 'oms' }] })
const reorder = (value: Show, order: string[]): Show => ({ ...value, sets: [{ ...value.sets[0]!, cueOrder: order }] })
const kinds = (value: Show) => value.sets[0]!.cueOrder.map((id) => transitionAfter(value.cues, value.sets[0]!.cueOrder, id)?.kind ?? 'end')
const audio = (value: Show, id: string) => value.cues[id] as AudioCue

it('waits for GO by default, and needs both halves for a crossfade', () => {
  expect(kinds(show(song('a'), song('b')))).toEqual(['wait', 'end'])
  // The state the critique found: one switch on, the other forgotten.
  expect(kinds(show(song('a', { crossfadeEnabled: true }), song('b')))).toEqual(['wait', 'end'])
  expect(transitionAfter(show(song('a', { crossfadeEnabled: true, crossfadeMs: 3500 }), song('b', { autoPlay: true })).cues, ['a', 'b'], 'a')).toEqual({ kind: 'crossfade', ms: 3500 })
  expect(kinds(show(song('a'), song('b', { autoPlay: true })))).toEqual(['follow', 'end'])
  expect(kinds(show(song('a', { crossfadeEnabled: true, crossfadeMs: 0 }), song('b', { autoPlay: true })))).toEqual(['follow', 'end'])
})

it('offers no transition into something that is not a song', () => {
  expect(transitionBetween(sampleShow.cues, 'opening', 'crossfade')).toBeNull()
  expect(transitionBetween(sampleShow.cues, 'opening', undefined)).toBeNull()
  expect(transitionBetween(sampleShow.cues, 'missing', 'opening')).toBeNull()
  expect(transitionBetween(sampleShow.cues, 'opening', 'constructor')).toBeNull()
})

it('writes and clears both songs together and leaves the others alone', () => {
  const before = show(song('a'), song('b'), song('c'))
  const crossfade = applyTransition(before, 'set', 'a', { kind: 'crossfade', ms: 2500 })
  expect(audio(crossfade, 'a')).toMatchObject({ crossfadeEnabled: true, crossfadeMs: 2500, autoPlay: false })
  expect(audio(crossfade, 'b')).toMatchObject({ autoPlay: true, crossfadeEnabled: false })
  expect(crossfade.cues.c).toBe(before.cues.c)
  const waiting = applyTransition(crossfade, 'set', 'a', { kind: 'wait' })
  expect(kinds(waiting)).toEqual(['wait', 'wait', 'end'])
  expect(audio(waiting, 'b').autoPlay).toBe(false)
  // The chosen length survives, so turning the crossfade back on does not lose it.
  expect(audio(waiting, 'a')).toMatchObject({ crossfadeEnabled: false, crossfadeMs: 2500 })
  expect(kinds(applyTransition(crossfade, 'set', 'a', { kind: 'follow' }))).toEqual(['follow', 'wait', 'end'])
})

it('reads and writes a wait step by its own answer, whatever the next song says', () => {
  const step = (next: 'manual' | 'auto'): WaitCue => ({ id: 'pause', type: 'wait', name: 'Pause', notes: '', tags: [], durationMs: 5000, continue: next })
  const value = (next: 'manual' | 'auto', autoPlay: boolean): Show => { const base = show(song('b', { autoPlay })); return { ...reorder(base, ['pause', 'b']), cues: { ...base.cues, pause: step(next) } } }
  expect(kinds(value('auto', false))).toEqual(['follow', 'end']); expect(kinds(value('manual', true))).toEqual(['wait', 'end'])
  const held = applyTransition(value('auto', true), 'set', 'pause', { kind: 'wait' })
  expect(held.cues.pause).toMatchObject({ continue: 'manual' }); expect(audio(held, 'b').autoPlay).toBe(false)
  expect(applyTransition(held, 'set', 'pause', { kind: 'follow' }).cues.pause).toMatchObject({ continue: 'auto' })
  expect(() => applyTransition(held, 'set', 'pause', { kind: 'crossfade', ms: 2000 })).toThrow('not valid')
})

it('refuses a transition that native could not perform', () => {
  const value = show(song('a'), song('b'))
  expect(() => applyTransition(value, 'set', 'b', { kind: 'follow' })).toThrow('no following song')
  expect(() => applyTransition(value, 'set', 'nope', { kind: 'follow' })).toThrow('no following song')
  expect(() => applyTransition(value, 'other', 'a', { kind: 'follow' })).toThrow('Set does not exist')
  for (const ms of [0, -1, 1.5, Number.NaN]) expect(() => applyTransition(value, 'set', 'a', { kind: 'crossfade', ms })).toThrow('not valid')
  expect(() => applyTransition({ ...value, sets: [{ ...value.sets[0]!, transportMode: 'legacyCueStack' }] }, 'set', 'a', { kind: 'follow' })).toThrow('does not support')
})

describe('keeping transitions with their pair', () => {
  const linked = show(song('1'), song('2'), song('3', { crossfadeEnabled: true }), song('4', { autoPlay: true }), song('5'))
  it('keeps a crossfade when its two songs move together', () => {
    expect(kinds(keepNeighbourTransitions(linked, reorder(linked, ['3', '4', '1', '2', '5']), 'set'))).toEqual(['crossfade', 'wait', 'wait', 'wait', 'end'])
  })
  it('never lets a moved song start by itself after a neighbour nobody chose', () => {
    const moved = keepNeighbourTransitions(linked, reorder(linked, ['1', '4', '2', '3', '5']), 'set')
    expect(kinds(moved)).toEqual(['wait', 'wait', 'wait', 'wait', 'end'])
    expect(audio(moved, '4').autoPlay).toBe(false); expect(audio(moved, '3').crossfadeEnabled).toBe(false)
    // Moving back does not silently restore it either.
    expect(kinds(keepNeighbourTransitions(moved, reorder(moved, ['1', '2', '3', '4', '5']), 'set'))).toEqual(['wait', 'wait', 'wait', 'wait', 'end'])
  })
  it('waits for GO after the song between two linked songs is removed', () => {
    const chain = show(song('a', { crossfadeEnabled: true }), song('b', { autoPlay: true }), song('c', { autoPlay: true }))
    expect(kinds(keepNeighbourTransitions(chain, reorder(chain, ['a', 'c']), 'set'))).toEqual(['wait', 'end'])
  })
  it('makes a song copied to the end wait, and changes nothing when every pair stayed', () => {
    const copy = { ...linked, cues: { ...linked.cues, copy: song('copy', { autoPlay: true, crossfadeEnabled: true }) } }
    const added = keepNeighbourTransitions(linked, reorder(copy, ['1', '2', '3', '4', '5', 'copy']), 'set')
    expect(kinds(added)).toEqual(['wait', 'wait', 'crossfade', 'wait', 'wait', 'end']); expect(audio(added, 'copy')).toMatchObject({ autoPlay: false, crossfadeEnabled: false })
    expect(keepNeighbourTransitions(linked, linked, 'set')).toBe(linked)
  })
  it('does not touch a playlist from before contextual transport', () => {
    const legacy = { ...linked, sets: [{ ...linked.sets[0]!, transportMode: 'legacyCueStack' as const }] }
    const moved = reorder(legacy, ['4', '3', '2', '1', '5'])
    expect(keepNeighbourTransitions(legacy, moved, 'set')).toBe(moved)
  })
})
