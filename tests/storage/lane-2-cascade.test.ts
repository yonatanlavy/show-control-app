import { sampleShow, type Show } from '../../src/domain'
import { validateShowDocument } from '../../src/domain/validate-show'
import { cuesRemovedWith, removeCueCascade } from '../../src/library/operations'

describe('deleting a cue never leaves a Fade or Stop unsavable', () => {
  it('removes a tag Stop when the last song carrying its tag is deleted', () => {
    const show: Show = { ...sampleShow, cues: { ...sampleShow.cues,
      'stop-hits': { id: 'stop-hits', type: 'stop', name: 'Stop hits', tags: [], selector: { kind: 'tags', tags: ['hit'] } } },
      sets: [{ ...sampleShow.sets[0]!, cueOrder: [...sampleShow.sets[0]!.cueOrder, 'stop-hits'] }] }
    validateShowDocument(show)
    // The group also plays the hit; remove that path first so only one carrier remains.
    const withoutGroup = removeCueCascade(show, 'crossfade')
    validateShowDocument(withoutGroup)
    const after = removeCueCascade(withoutGroup, 'reveal')
    expect(() => validateShowDocument(after)).not.toThrow()
    expect(after.cues['stop-hits']).toBeUndefined()
    expect(cuesRemovedWith(withoutGroup, 'reveal').map((cue) => cue.id)).toEqual(['stop-hits'])
  })
  it('keeps a tag Stop that still has another song to act on', () => {
    const show: Show = { ...sampleShow, cues: { ...sampleShow.cues,
      'stop-program': { id: 'stop-program', type: 'stop', name: 'Stop program', tags: [], selector: { kind: 'tags', tags: ['program'] } } },
      sets: [{ ...sampleShow.sets[0]!, cueOrder: [...sampleShow.sets[0]!.cueOrder, 'stop-program'] }] }
    expect(cuesRemovedWith(show, 'opening')).toEqual([])
  })
})

describe('deleting a group never leaves a Stop aimed at its child unsavable', () => {
  const base: Show = { ...sampleShow, cues: { ...sampleShow.cues,
    'stop-reveal': { id: 'stop-reveal', type: 'stop', name: 'Stop reveal', tags: [], selector: { kind: 'cueIds', cueIds: ['bed'] } },
    'stop-pair': { id: 'stop-pair', type: 'stop', name: 'Stop pair', tags: [], selector: { kind: 'cueIds', cueIds: ['bed', 'opening'] } } },
    sets: [{ ...sampleShow.sets[0]!, cueOrder: [...sampleShow.sets[0]!.cueOrder, 'stop-reveal', 'stop-pair'] }] }
  it('drops the child it can no longer reach and removes a Stop left with nothing', () => {
    validateShowDocument(base)
    const after = removeCueCascade(base, 'crossfade')
    expect(() => validateShowDocument(after)).not.toThrow()
    expect(after.cues['stop-reveal']).toBeUndefined()
    expect(after.cues['stop-pair']).toMatchObject({ selector: { kind: 'cueIds', cueIds: ['opening'] } })
    expect(cuesRemovedWith(base, 'crossfade').map((cue) => cue.id)).toEqual(['stop-reveal'])
  })
})
