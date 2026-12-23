import type { Id } from '../domain'
import { transitionBetween } from '../domain'
import { playbackReadout } from './playback-readout'
import type { ShowSessionState } from './show-session'

/**
 * What the prepared run will do when the song on stage ends.
 *
 * A read-only description of saved behaviour and measured time. Native owns the
 * transition itself; an unknown clock means no countdown, never a guess.
 */
export type SongOutlook =
  | { readonly kind: 'waits' }
  | { readonly kind: 'loops' }
  | { readonly kind: 'last' }
  | { readonly kind: 'crossfades'; readonly nextCueId: Id; readonly inMs: number | null }
  | { readonly kind: 'follows'; readonly nextCueId: Id; readonly inMs: number | null }

export function songOutlook(state: ShowSessionState): SongOutlook | null {
  const { snapshot } = state
  if (!snapshot || !['ready', 'stopped', 'running', 'paused'].includes(state.phase)) return null
  const cueId = state.currentCueId || state.selectedCueId
  const cue = snapshot.cues[cueId]
  const index = snapshot.cueOrder.indexOf(cueId)
  if (!cue || index < 0) return null
  if (cue.type === 'audio' && cue.endBehavior === 'loop') return { kind: 'loops' }
  const nextCueId = snapshot.cueOrder[index + 1]
  if (nextCueId === undefined) return { kind: 'last' }
  const oms = snapshot.transportMode === 'oms'
  const remaining = state.phase === 'running' ? playbackReadout(state) : null
  const left = remaining?.kind === 'measured' ? remaining.remainingMs : null
  if (!oms) return cue.type === 'audio' && cue.endBehavior === 'autoFollow' ? { kind: 'follows', nextCueId, inMs: left } : { kind: 'waits' }
  // An automatic wait step starts whatever comes next, a song or another step.
  if (cue.type === 'wait' && cue.continue === 'auto') return { kind: 'follows', nextCueId, inMs: left }
  const transition = transitionBetween(snapshot.cues, cueId, nextCueId)
  if (!transition || transition.kind === 'wait') return { kind: 'waits' }
  const next = snapshot.cues[nextCueId]
  const preWaitMs = next?.type === 'audio' ? next.preWaitMs : 0
  // The incoming delay runs before the overlap, so a crossfade is admitted that much earlier and
  // still becomes audible one crossfade length before the end.
  if (transition.kind === 'crossfade') return { kind: 'crossfades', nextCueId, inMs: left === null ? null : Math.max(0, left - transition.ms) }
  return { kind: 'follows', nextCueId, inMs: left === null ? null : left + preWaitMs }
}
