import { createContext, useContext, useEffect, useState } from 'react'
import { createScreenMode } from '../storage/screen-mode'

/**
 * Simple mode is how the app starts: the screens show what one show needs, and everything else waits one named tap
 * further. It never takes a feature away, and what a prepared show uses is always on its stage (docs/simple-mode.md).
 * Off, every key and every line is on the screen again. A part drawn on its own, without the app around it, is whole.
 */
export const SimpleModeContext = createContext(false)
/** A list this long fits two screens. Up to here simple mode has no search field, because looking is quicker than typing. */
export const searchFrom = 12
export const useSimpleMode = () => useContext(SimpleModeContext)

/**
 * The mode to draw now. It is chosen before a show and stays through it: no key may move because the library has only just
 * been read, or because the setting was changed somewhere else. `saved` is null until the library is open.
 */
export function useScreenMode(saved: boolean | null, live: boolean, create = createScreenMode): boolean {
  const [note] = useState(create); const [mode, setMode] = useState(note.read)
  if (saved !== null && saved !== mode && !live) setMode(saved)
  useEffect(() => { if (saved !== null) note.write(saved) }, [saved, note])
  return mode
}
