import { createContext } from 'react'
import { coverAssets } from './cover-assets'

const key = (title: string) => title.trim().toLocaleLowerCase()
/** The drawn cover a name finds by itself, always the same one. */
export function ownCover(title: string): number {
  let hash = 7
  for (const letter of key(title)) hash = (hash * 31 + letter.codePointAt(0)!) % 1_000_003
  return hash % coverAssets.length
}
/** The covers are six drawings in two colours each. Which drawing a cover is, so a group of three can show three. */
const drawings = [0, 1, 2, 3, 4, 5, 1, 3, 0, 2, 4, 5]
export const drawingOf = (title: string, chosen: ReadonlyMap<string, number>) => drawings[chosen.get(key(title)) ?? ownCover(title)] ?? 0
/**
 * Two songs in a row never look alike, so the picture changes when the song does. A song only gives its own cover up
 * when the one before it has the same; a song with a picture of its own (undefined here) takes no part.
 */
export function neighbourCovers(names: readonly (string | null | undefined)[]): ReadonlyMap<string, number> {
  const chosen = new Map<string, number>(); let before = -1
  for (const name of names) {
    if (!name) { before = -1; continue }
    const own = chosen.get(key(name)) ?? ownCover(name); const cover = own === before && !chosen.has(key(name)) ? (own + 3) % coverAssets.length : own
    chosen.set(key(name), cover); before = cover
  }
  return chosen
}
export const CoverChoiceContext = createContext<ReadonlyMap<string, number>>(new Map())
export const coverOf = (title: string, chosen?: ReadonlyMap<string, number>) => coverAssets[chosen?.get(key(title)) ?? ownCover(title)]!
