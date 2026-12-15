import { sampleShow, type Show } from '../../src/domain'
import { cuesRemovedWith, removeCueCascade } from '../../src/library/operations'

const withStops: Show = { ...sampleShow, cues: { ...sampleShow.cues,
  'stop-hit': { id: 'stop-hit', type: 'stop', name: 'Stop the hit', tags: [], selector: { kind: 'cueIds', cueIds: ['reveal'] } },
  'stop-both': { id: 'stop-both', type: 'stop', name: 'Stop bed and hit', tags: [], selector: { kind: 'cueIds', cueIds: ['bed', 'reveal'] } },
  'already-empty': { id: 'already-empty', type: 'stop', name: 'Empty stop', tags: [], selector: { kind: 'cueIds', cueIds: [] } },
} }

describe('cues removed together with a deleted cue', () => {
  it('lists exactly the cues the delete will also remove', () => {
    expect(cuesRemovedWith(withStops, 'reveal').map((cue) => cue.id)).toEqual(['stop-hit'])
    const after = removeCueCascade(withStops, 'reveal')
    expect(Object.keys(withStops.cues).filter((id) => !(id in after.cues)).sort()).toEqual(['reveal', 'stop-hit'])
  })
  it('lists nothing when every other cue still has something to act on', () => {
    expect(cuesRemovedWith(withStops, 'bed')).toEqual([])
  })
  it('lists nothing for a missing or inherited cue name', () => {
    for (const id of ['missing', 'toString', '__proto__']) expect(cuesRemovedWith(withStops, id)).toEqual([])
  })
})
