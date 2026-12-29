import type { Show, SongMix } from '../domain'
import { partMs } from '../domain'

export interface Block { readonly id: string; readonly startMs: number; readonly endMs: number; readonly lane: number }

/** Sounds that are heard at the same time lie under each other. A sound that comes back stays on its own line where there is room. */
export function blocksOf(mix: SongMix, media: Show['media']): readonly Block[] {
  const free: number[] = []; const homes = new Map<string, number>()
  return mix.parts.map(({ song, startMs }) => {
    const endMs = startMs + partMs(song, media); const sound = song.name + song.mediaAssetId; const home = homes.get(sound)
    const open = (lane: number) => (free[lane] ?? 0) <= startMs
    const taken = new Set(homes.values())
    const lane = home !== undefined && open(home) ? home : [...free.keys(), free.length].find((at) => open(at) && (mix.layout === 'row' || !taken.has(at) || at === free.length)) ?? free.length
    free[lane] = endMs; if (!homes.has(sound)) homes.set(sound, lane)
    return { id: song.id, startMs, endMs, lane }
  })
}

const STEPS = [100, 200, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000, 120_000, 300_000, 600_000, 1_800_000]
/** Whole times that are far enough apart to be read. */
export function rulerStep(pixelsPerMs: number, room: number): number { return STEPS.find((step) => step * pixelsPerMs >= room) ?? STEPS.at(-1)! }

/** A place near the begin or the end of another sound means exactly there. Anything else becomes a round time. */
export function settled(startMs: number, lengthMs: number, others: readonly Block[], reachMs: number): number {
  const wanted = Math.max(0, startMs)
  const near = [0, ...others.flatMap((other) => [other.startMs, other.endMs, other.startMs - lengthMs])].filter((place) => place >= 0 && Math.abs(place - wanted) <= reachMs).sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0]
  if (near !== undefined) return near
  const round = reachMs >= 400 ? 100 : 10; return Math.round(wanted / round) * round
}

/** The copies of one sound, in the order in which they play. */
export function copiesOf(mix: SongMix, id: string): SongMix['parts'] {
  const one = mix.parts.find((part) => part.song.id === id)?.song; if (!one) return []
  return mix.parts.filter(({ song }) => song.name === one.name && song.mediaAssetId === one.mediaAssetId && song.trimInMs === one.trimInMs && song.trimOutMs === one.trimOutMs && (song.playbackRate ?? 1) === (one.playbackRate ?? 1))
}
