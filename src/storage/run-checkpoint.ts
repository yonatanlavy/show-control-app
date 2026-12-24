import { File, Paths } from 'expo-file-system'
import type { ResumePoint } from '../audio/contracts'
import type { Show } from '../domain'
import type { ShowSession, ShowSessionState } from '../runtime/show-session'

/**
 * The last measured place of a performance, kept only so a show whose process
 * was killed can be armed there again. It is never evidence that audio is
 * playing and never starts anything. Only ids and a position are stored.
 */
interface RunCheckpoint { readonly version: 1; readonly showId: string; readonly setId: string; readonly revisionId: string; readonly place: ResumePoint; readonly savedAt: number }
export interface CheckpointStorage { read(): string | null; write(value: string): void; clear(): void }

/** Long enough for one evening's show, short enough not to greet the next one. */
export const CHECKPOINT_MAX_AGE_MS = 3 * 60 * 60_000
const MIN_POSITION_MS = 1_000
const MIN_SAVE_INTERVAL_MS = 1_000
const file = () => new File(Paths.document, 'show-control-run-checkpoint.json')
const pendingFile = () => new File(Paths.document, 'show-control-run-checkpoint.json.tmp')
// The process may be killed mid-write, so a place is written whole beside the old one and then
// moved over it. A leftover pending file is complete only when the old one is already gone.
const fileStorage: CheckpointStorage = {
  read: () => { const saved = file(); if (saved.exists) return saved.textSync(); const pending = pendingFile(); return pending.exists ? pending.textSync() : null },
  write: (value) => { const pending = pendingFile(); pending.write(value); pending.moveSync(file(), { overwrite: true }) },
  clear: () => { for (const saved of [file(), pendingFile()]) if (saved.exists) saved.delete() },
}

export function clearRunCheckpoint(storage: CheckpointStorage = fileStorage): void {
  try { storage.clear() } catch { /* An old place expires by itself and must never block an exit. */ }
}

/** The saved place, only for this exact playlist revision. Anything doubtful means none. */
export function readRunCheckpoint(show: Show | null, setId: string | undefined, now = Date.now(), storage: CheckpointStorage = fileStorage): ResumePoint | null {
  if (!show || !setId) return null
  try {
    const raw = JSON.parse(storage.read() ?? 'null') as Partial<RunCheckpoint> | null
    const place = raw?.place
    if (!raw || raw.version !== 1 || raw.showId !== show.id || raw.setId !== setId || raw.revisionId !== show.revisionId) return null
    if (typeof raw.savedAt !== 'number' || !(Math.abs(now - raw.savedAt) <= CHECKPOINT_MAX_AGE_MS)) return null
    if (!place || !show.sets.find((set) => set.id === setId)?.cueOrder.includes(place.cueId)) return null
    const measured = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
    const durationMs = measured(place.durationMs); const positionMs = measured(place.positionMs)
    // Preparation drops a position at or past the song's end and starts that song, so the
    // offer must too: otherwise it would name the following song and a clock beyond the end.
    return { cueId: place.cueId, positionMs: positionMs !== null && (durationMs === null || positionMs < durationMs) ? positionMs : null, durationMs }
  } catch { return null }
}

/** Follow a performance and keep its place at most once a real second. Storage failures never reach the show. */
export function trackRunCheckpoint(session: Pick<ShowSession, 'subscribe' | 'currentPlace'>, storage: CheckpointStorage = fileStorage, now: () => number = Date.now) {
  let saved: string | null = null; let kept: { run: string; place: ResumePoint } | null = null; let savedAt = -Infinity
  return session.subscribe((state: ShowSessionState) => {
    const { snapshot, phase } = state
    if (!snapshot) { saved = null; kept = null; return }
    if (state.nativeSessionPending || state.sessionPurpose !== 'performance' || ['preparing', 'idle', 'unavailable'].includes(phase)) return
    const place = session.currentPlace(); const run = `${snapshot.showId}\n${snapshot.setId}\n${snapshot.revisionId}`
    // GO was accepted but no position was measured yet: the earlier place is still the best one known.
    if (phase === 'running' && place && place.positionMs === null && kept?.run === run && kept.place.cueId === place.cueId) return
    const useful = place !== null && ((place.positionMs ?? 0) >= MIN_POSITION_MS || snapshot.cueOrder.indexOf(place.cueId) > 0)
    // A refused preparation knows nothing new, so it must not erase the place it tried to use.
    if (!useful && ['interrupted', 'fault'].includes(phase)) return
    const key = useful ? `${run}\n${place.cueId}\n${Math.floor((place.positionMs ?? -1) / 1000)}` : ''
    if (key === saved) return
    // Real seconds, not song seconds: a faster playback rate must not write more often. A new
    // song or a clear is never held back, and nothing is deferred to a timer that could outlive an exit.
    // A pause or a call stops emitting, so its last state is never held back. A clock moved backwards
    // does not stop the saves either.
    const time = now(); const sameSong = useful && kept?.run === run && kept.place.cueId === place.cueId
    if (sameSong && phase === 'running' && time >= savedAt && time - savedAt < MIN_SAVE_INTERVAL_MS) return
    saved = key; kept = useful ? { run, place } : null
    if (!useful) { clearRunCheckpoint(storage); savedAt = -Infinity; return }
    const value: RunCheckpoint = { version: 1, showId: snapshot.showId, setId: snapshot.setId, revisionId: snapshot.revisionId, place, savedAt: time }
    // A full phone refuses every write: it is asked again after a second, not at every step of the clock.
    savedAt = time; try { storage.write(JSON.stringify(value)) } catch { saved = null }
  })
}
