import { File, Paths } from 'expo-file-system'

/**
 * Which stage this phone draws, read before the library is open. A show can outlive the app's screens: when they come
 * back in the middle of it, every key must be where it was, without waiting for the library to say so.
 * The library's own setting stays the truth. This is only its copy, and a missing one means the app's default.
 */
export interface ScreenModeStorage { read(): string | null; write(value: string): void }
const file = () => new File(Paths.document, 'show-control-screens.json')
const fileStorage: ScreenModeStorage = { read: () => { const saved = file(); return saved.exists ? saved.textSync() : null }, write: (value) => { file().write(value) } }

export function createScreenMode(storage: ScreenModeStorage = fileStorage) {
  let known: boolean | null = null
  const read = () => {
    if (known !== null) return known
    try { const raw = JSON.parse(storage.read() ?? 'null') as { simple?: unknown } | null; known = raw?.simple !== false } catch { known = true }
    return known
  }
  return { read, write(simple: boolean) { if (read() === simple) return; known = simple; try { storage.write(JSON.stringify({ simple })) } catch { /* The setting itself is saved; only the first moment after a restart would differ. */ } } }
}
