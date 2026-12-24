import { size, space } from '../design'

/**
 * Where the rows of a list are while one of them is carried. Pure arithmetic in dp: no React, no clock, no touch.
 * `height` is the row alone, `gap` is what the list keeps under it (the line between two songs). The last row has no gap.
 */
export interface RowExtent { readonly height: number; readonly gap: number }

/** How long a finger rests on a row before the row comes along. Shorter would start by accident while scrolling. */
export const holdMs = 350
/** Movement below this is a finger that is only resting. */
const deliberate = space.xs
const edge = size.control
const fastest = size.contentMax

/** Rows the list has not drawn yet are as high as the ones it has, so the ends of a long list can be judged. */
export function rowExtents(keys: readonly string[], measured: ReadonlyMap<string, RowExtent>): readonly RowExtent[] {
  let height = 0; let gap = 0; let count = 0; let gaps = 0
  for (const key of keys) { const row = measured.get(key); if (row) { height += row.height; count += 1; if (row.gap) { gap += row.gap; gaps += 1 } } }
  const usual = count ? { height: height / count, gap: gaps ? gap / gaps : 0 } : { height: size.coverRow + space.md, gap: 0 }
  return keys.map((key, index) => measured.get(key) ?? (index === keys.length - 1 ? { height: usual.height, gap: 0 } : usual))
}
export function rowTops(rows: readonly RowExtent[]): readonly number[] {
  let top = 0
  return rows.map((row) => { const at = top; top += row.height + row.gap; return at })
}
/** The room a carried row leaves behind and needs again. The last row borrows the line that leads to it. */
export function rowSlot(rows: readonly RowExtent[], from: number): number {
  const row = rows[from]; return row ? row.height + (row.gap || (rows[from - 1]?.gap ?? 0)) : 0
}
/** The place of a row carried `travel` dp: it passes a neighbour once its leading edge is over that neighbour's middle. */
export function placeFor(rows: readonly RowExtent[], from: number, travel: number): number {
  const row = rows[from]
  if (!row || !Number.isFinite(travel)) return from
  const tops = rowTops(rows); const top = tops[from]! + travel; const bottom = top + row.height
  const middle = (index: number) => tops[index]! + rows[index]!.height / 2
  let to = from
  if (travel > 0) while (to < rows.length - 1 && bottom > middle(to + 1)) to += 1
  else while (to > 0 && top < middle(to - 1)) to -= 1
  return to
}
/** How far a row steps aside for the carried one. */
export function shiftFor(index: number, from: number, to: number, slot: number): number {
  return index > from && index <= to ? -slot : index < from && index >= to ? slot : 0
}
/** Where a row stands in the count while another is carried: 1, 2, 3 stays true in every moment. */
export function placeWhile(index: number, from: number, to: number): number {
  return index === from ? to : index + Math.sign(shiftFor(index, from, to, 1))
}
/** From the carried row's old top to its new one. */
export function dropTravel(rows: readonly RowExtent[], from: number, to: number): number {
  const tops = rowTops(rows); const row = rows[from]; const target = rows[to]
  if (!row || !target) return 0
  return to > from ? tops[to]! + target.height - row.height - tops[from]! : tops[to]! - tops[from]!
}
/** A row stays inside its own section: a song never hangs over the Hits. */
export function travelLimits(rows: readonly RowExtent[], from: number): { readonly min: number; readonly max: number } {
  return rows.length ? { min: dropTravel(rows, from, 0), max: dropTravel(rows, from, rows.length - 1) } : { min: 0, max: 0 }
}
/**
 * How fast the list runs by itself, in dp a second, when the carried row nears the top (negative) or the bottom.
 * Only in the direction the finger really went, so lifting the lowest row on the screen moves nothing. `running` is how
 * long it has been at it, in seconds: it sets off gently enough to stop at the next song, then makes real distance, twice as fast in a very long list.
 */
export function edgeSpeed(top: number, bottom: number, viewport: number, moved: number, running = 1): number {
  if (![top, bottom, viewport, moved].every(Number.isFinite) || viewport <= 0) return 0
  const zone = Math.min(edge, viewport / 4)
  const pace = running < 1 ? 0.25 + Math.max(0, running) * 0.75 : Math.min(2, 1 + (running - 1) / 4)
  const ramp = (inside: number) => fastest * pace * Math.min(1, Math.max(0, inside / zone)) ** 2
  if (moved < -deliberate && top < zone) return -ramp(zone - top)
  if (moved > deliberate && bottom > viewport - zone) return ramp(bottom - viewport + zone)
  return 0
}
