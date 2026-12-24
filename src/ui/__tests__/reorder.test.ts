import { dropTravel, edgeSpeed, placeFor, placeWhile, rowExtents, rowSlot, shiftFor, travelLimits, type RowExtent } from '../reorder'

const even: readonly RowExtent[] = [72, 72, 72, 72, 72].map((height, index) => ({ height, gap: index < 4 ? 32 : 0 }))
const uneven: readonly RowExtent[] = [{ height: 72, gap: 32 }, { height: 140, gap: 52 }, { height: 72, gap: 32 }, { height: 96, gap: 0 }]
const topsAfter = (rows: readonly RowExtent[], from: number, to: number, gap: number) => {
  const order = rows.map((_, index) => index); order.splice(to, 0, order.splice(from, 1)[0]!)
  let top = 0; const tops = new Map<number, number>()
  for (const index of order) { tops.set(index, top); top += rows[index]!.height + gap }
  return tops
}

describe('which place a carried row has', () => {
  it('passes a neighbour when its leading edge crosses the middle of it, in both directions', () => {
    // From 0: the lower edge is at 72, the middle of the next row at 140.
    expect(placeFor(even, 0, 68)).toBe(0); expect(placeFor(even, 0, 69)).toBe(1)
    expect(placeFor(even, 2, -68)).toBe(2); expect(placeFor(even, 2, -69)).toBe(1)
    expect(placeFor(even, 1, 0)).toBe(1); expect(placeFor(even, 3, -104 * 3)).toBe(0)
  })
  it('never leaves the list, however far the finger goes', () => {
    for (let from = 0; from < even.length; from += 1) { expect(placeFor(even, from, 1e9)).toBe(4); expect(placeFor(even, from, -1e9)).toBe(0) }
    expect(placeFor(even, 1, Number.NaN)).toBe(1); expect(placeFor(even, 9, 10)).toBe(9); expect(placeFor([], 0, 10)).toBe(0); expect(placeFor([{ height: 72, gap: 0 }], 0, 500)).toBe(0)
  })
  it('needs more travel past a tall row than past a short one', () => {
    expect(placeFor(uneven, 0, 32 + 70)).toBe(0); expect(placeFor(uneven, 0, 32 + 71)).toBe(1)
    expect(placeFor(uneven, 3, -(32 + 36))).toBe(3); expect(placeFor(uneven, 3, -(32 + 37))).toBe(2)
  })
  it('only ever moves forward as the finger goes down', () => {
    let last = 0
    for (let travel = 0; travel < 600; travel += 1) { const place = placeFor(uneven, 0, travel); expect(place).toBeGreaterThanOrEqual(last); last = place }
    expect(last).toBe(3)
  })
})

describe('making room', () => {
  it('moves exactly the rows between the old and the new place, to where they will really be', () => {
    for (let from = 0; from < even.length; from += 1) for (let to = 0; to < even.length; to += 1) {
      const slot = rowSlot(even, from); const after = topsAfter(even, from, to, 32)
      even.forEach((_, index) => {
        if (index !== from) expect(index * 104 + shiftFor(index, from, to, slot)).toBe(after.get(index))
      })
      expect(from * 104 + dropTravel(even, from, to)).toBe(after.get(from))
    }
  })
  it('counts every row once while one is in the air', () => {
    for (let from = 0; from < 5; from += 1) for (let to = 0; to < 5; to += 1) {
      const places = even.map((_, index) => placeWhile(index, from, to))
      expect([...places].sort()).toEqual([0, 1, 2, 3, 4]); expect(places[from]).toBe(to)
    }
  })
  it('lands a tall or short row on the edge of its new place', () => {
    expect(dropTravel(uneven, 0, 1)).toBe(104 + 140 - 72); expect(dropTravel(uneven, 3, 0)).toBe(-(104 + 192 + 104)); expect(dropTravel(uneven, 1, 1)).toBe(0)
  })
  it('keeps a row inside its own section', () => {
    expect(travelLimits(even, 2)).toEqual({ min: -208, max: 208 }); expect(travelLimits(even, 0).min).toBe(0); expect(travelLimits(even, 4).max).toBe(0); expect(travelLimits([], 0)).toEqual({ min: 0, max: 0 })
  })
  it('judges rows that were never drawn by the ones that were', () => {
    const rows = rowExtents(['a', 'b', 'c', 'd'], new Map([['a', { height: 70, gap: 30 }], ['b', { height: 90, gap: 34 }]]))
    expect(rows).toEqual([{ height: 70, gap: 30 }, { height: 90, gap: 34 }, { height: 80, gap: 32 }, { height: 80, gap: 0 }])
    expect(rowExtents(['a'], new Map())[0]!.height).toBeGreaterThan(0)
  })
})

describe('the list running by itself', () => {
  it('starts gently near an edge and is fastest at it', () => {
    expect(edgeSpeed(200, 272, 600, 50)).toBe(0)
    const near = edgeSpeed(490, 562, 600, 200); const at = edgeSpeed(528, 600, 600, 200)
    expect(near).toBeGreaterThan(0); expect(at).toBeGreaterThan(near * 5); expect(edgeSpeed(900, 972, 600, 200)).toBe(at)
    expect(edgeSpeed(0, 72, 600, -200)).toBe(-at)
    // The first moment is slow enough to stop at the next song.
    expect(edgeSpeed(528, 600, 600, 200, 0)).toBeCloseTo(at / 4); expect(edgeSpeed(528, 600, 600, 200, 60)).toBe(at * 2)
  })
  it('does not run when the row was only lifted there, or is carried the other way', () => {
    expect(edgeSpeed(528, 600, 600, 0)).toBe(0); expect(edgeSpeed(528, 600, 600, -40)).toBe(0); expect(edgeSpeed(0, 72, 600, 40)).toBe(0)
  })
  it('stays still when the screen has not been measured', () => { expect(edgeSpeed(0, 72, 0, -50)).toBe(0); expect(edgeSpeed(Number.NaN, 72, 600, -50)).toBe(0) })
})
