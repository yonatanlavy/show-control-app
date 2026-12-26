import { useContext, useEffect } from 'react'
import { AppState } from 'react-native'
import { isCriticalSessionActive } from '../runtime/critical-session-gate'
import { useApp } from './AppProvider'
import { InSightContext } from './in-sight'

/** Long enough that opening a page, scrolling and typing are over. */
const QUIET_MS = 1500
const BETWEEN_MS = 300
/** Files the phone cannot read stay unreadable; asking again would only keep it busy. */
const unreadable = new Set<string>()

/**
 * While the performer only looks at the page, the waves of its songs are drawn one by one and kept, so a song's page
 * opens with its picture. It stops for anything else: a task, listening, a rehearsal, a show, another app in front.
 */
export function useWavesAhead(uris: readonly string[]) {
  const { library, busy, liveSession, previewState } = useApp()
  // A page that another one covers no longer hears of a task or a song someone listens to, so it waits.
  const inSight = useContext(InSightContext); const quiet = inSight && !busy && !liveSession && previewState === null; const list = uris.join('\n')
  useEffect(() => {
    if (!quiet || !list) return undefined
    const songs = list.split('\n'); let at = 0; let timer: ReturnType<typeof setTimeout> | undefined
    const step = () => {
      if (isCriticalSessionActive() || !library.roomForWaves()) return
      while (at < songs.length && (unreadable.has(songs[at]!) || library.waveKept(songs[at]!))) at += 1
      const uri = songs[at]; if (uri === undefined) return
      const next = (wait: number) => { if (timer !== undefined) timer = setTimeout(step, wait) }
      if (AppState.currentState === 'background') { next(QUIET_MS); return }
      library.waveform(uri).catch(() => { unreadable.add(uri) }).finally(() => { at += 1; next(BETWEEN_MS) })
    }
    timer = setTimeout(step, QUIET_MS)
    return () => { clearTimeout(timer); timer = undefined }
  }, [library, quiet, list])
}
