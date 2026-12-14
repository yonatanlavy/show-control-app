import type { ShowSessionState } from '../runtime'
import { listClock } from './timing'

type PlaceState = Pick<ShowSessionState, 'phase' | 'snapshot' | 'nativeSessionPending' | 'resumePoint'>

/** True when the same prepared run can be made ready again without leaving the stage screens. */
export function canGetReadyAgain(state: PlaceState): boolean {
  return state.snapshot !== null && !state.nativeSessionPending && ['interrupted', 'fault'].includes(state.phase)
}

/** Real time at the saved speed, so it always matches the elapsed clock beside it. */
function placeClock(state: PlaceState): string | null {
  const point = state.resumePoint; const cue = point ? state.snapshot?.cues[point.cueId] : undefined
  return point?.positionMs ? listClock(point.positionMs / (cue?.type === 'audio' ? cue.playbackRate ?? 1 : 1)) : null
}

/** The confirmed stopping place, or the cue start (no clock) when no position was measured. */
export function stoppedPlace(state: PlaceState): { readonly name: string; readonly clock: string | null } | null {
  const point = state.resumePoint
  if (!point || !state.snapshot) return null
  return { name: state.snapshot.cues[point.cueId]?.name ?? point.cueId, clock: placeClock(state) }
}

/** Clock shown on GO only when GO would really continue inside that cue. */
export function goContinuesAt(state: PlaceState, target: string): string | null {
  const point = state.resumePoint
  return point && point.cueId === target && ['ready', 'stopped'].includes(state.phase) ? placeClock(state) : null
}

export function getReadyLabel(state: PlaceState, action: string): string {
  const place = stoppedPlace(state)
  return place ? [action, ...(place.clock ? [place.clock] : []), place.name].join(' · ') : action
}
