import { playbackReadout } from './playback-readout'
import type { ShowSessionState } from './show-session'
import { songOutlook } from './song-outlook'

/**
 * A playing song reports its place about ten times a second. Only the clock, its line and the
 * countdown under it can show that, so everything else on stage stays still and a press on GO
 * never waits behind a redraw of the whole screen.
 */
export interface SessionClock {
  readonly subscribe: (listener: () => void) => () => void
  /** The latest state whose clock looks different from the one before. The same object until then. */
  readonly get: () => ShowSessionState
  /** The newest state, also when nothing on screen shows the difference. For a press that needs the exact place. */
  readonly now: () => ShowSessionState
  /** Takes the newest state in. True when more than the running place changed, so the whole app has to know. */
  readonly accept: (next: ShowSessionState) => boolean
}

/** Finer than a pixel of the line on any phone, and rarer than the engine's own reports. */
const lineSteps = 400

const sameIds = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((id, index) => id === b[index])
/** Every report from the phone brings its places as new objects. Only another song or another moment in it is news. */
const samePlace = (a: ShowSessionState['backTarget'], b: ShowSessionState['backTarget']) => !!a && !!b && a.cueId === b.cueId && a.positionMs === b.positionMs && a.durationMs === b.durationMs

/** Everything about the run except how far the song has come. */
export function sameRun(a: ShowSessionState, b: ShowSessionState): boolean {
  if (a === b) return true
  const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof ShowSessionState)[])
  for (const key of keys) {
    if (Object.is(a[key], b[key]) || key === 'lastEvent') continue
    // The first measured place makes the clock known, and with it the seek keys. Later ones only move it.
    if (key === 'progressPositionMs' && (a.progressPositionMs === null) === (b.progressPositionMs === null)) continue
    if (key === 'pendingCommandIds' && sameIds(a.pendingCommandIds, b.pendingCommandIds)) continue
    // A wait is shown, and closes GO, by its whole seconds. Zero stays apart from the last of them.
    if (key === 'countdownRemainingMs' && Math.ceil(a[key] / 1000) === Math.ceil(b[key] / 1000)) continue
    if ((key === 'backTarget' || key === 'resumePoint') && samePlace(a[key], b[key])) continue
    return false
  }
  return true
}

/** What a performer can see of the running place: both clocks in seconds, the line, and the countdown to the next song. */
function visiblePlace(state: ShowSessionState): string {
  const { elapsedMs, remainingMs, fraction } = playbackReadout(state)
  const outlook = songOutlook(state); const inMs = outlook && 'inMs' in outlook ? outlook.inMs : null
  return [elapsedMs === null ? '' : Math.floor(elapsedMs / 1000), remainingMs === null ? '' : Math.ceil(remainingMs / 1000), fraction === null ? '' : Math.round(fraction * lineSteps), inMs === null ? '' : Math.ceil(inMs / 1000)].join('|')
}

export function createSessionClock(initial: ShowSessionState): SessionClock {
  const listeners = new Set<() => void>()
  let run = initial; let shown = initial; let newest = initial; let place = visiblePlace(initial)
  return {
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    get: () => shown,
    now: () => newest,
    accept: (next) => {
      newest = next
      const changed = !sameRun(run, next)
      if (changed) run = next
      const nextPlace = visiblePlace(next)
      if (!changed && nextPlace === place) return false
      shown = next; place = nextPlace
      // A changed run reaches the clock through the app's own state, in the same redraw as everything else.
      if (!changed) listeners.forEach((listener) => listener())
      return changed
    },
  }
}
