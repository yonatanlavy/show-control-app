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
