import { Directory, File, Paths } from 'expo-file-system'

/**
 * Drawing the wave of a long song means decoding all of it, which takes seconds. The picture is only a few kilobytes,
 * so it stays on the phone. It is named after the fingerprint of the recording itself: another file never finds it,
 * and trims, volume and speed are not part of it. It lies in the phone's own cache folder, which the phone may empty
 * whenever it needs the room; then it is drawn again. It is never part of a show, a version or a backup.
 */
const KEPT_WAVES = 1000
const folder = () => new Directory(Paths.cache, 'show-control-waves')
/** Null for a file that is not one of the library's own, whose content may change under its name. */
function waveFile(uri: string, buckets: number): File | null {
  const fingerprint = /\/show-control-library\/media\/([a-f0-9]{64})\.[a-z0-9]{1,8}$/.exec(uri)?.[1]
  return fingerprint ? new File(folder(), `${fingerprint}-${buckets}.json`) : null
}
let count: number | null = null

/** Whether this wave needs no drawing. */
export function waveKept(uri: string, buckets: number): boolean { try { return waveFile(uri, buckets)?.exists ?? false } catch { return false } }
/** Whether one more wave fits without another one having to go. */
export function roomForWaves(): boolean { try { return kept() < KEPT_WAVES } catch { return false } }
function kept(): number { return count ??= folder().exists ? folder().list().length : 0 }

async function read(file: File, buckets: number): Promise<readonly number[] | null> {
  try {
    if (!file.exists) return null
    const peaks: unknown = JSON.parse(await file.text())
    if (Array.isArray(peaks) && peaks.length === buckets && peaks.every((peak) => typeof peak === 'number' && peak >= 0 && peak <= 1)) return peaks as number[]
  } catch { /* A half-written or emptied file is only a picture to draw again. */ }
  return null
}
function keep(file: File, peaks: readonly number[]): void {
  try {
    if (!folder().exists) { folder().create({ intermediates: true, idempotent: true }); count = 0 }
    if (kept() >= KEPT_WAVES) for (const old of folder().list().slice(0, KEPT_WAVES / 10)) { old.delete(); count = kept() - 1 }
    if (!file.exists) count = kept() + 1
    file.write(JSON.stringify(peaks))
  } catch { count = null }
}
/** The wave as it was kept, or freshly drawn and kept for the next time. A full phone only means drawing it again. */
export async function songWave(uri: string, buckets: number, draw: () => Promise<readonly number[]>): Promise<readonly number[]> {
  const file = waveFile(uri, buckets); const known = file && await read(file, buckets)
  if (known) return known
  // A thousandth is finer than any screen shows, and makes the file a third as long.
  const peaks = (await draw()).map((peak) => Math.round(peak * 1000) / 1000)
  if (file && peaks.length === buckets) keep(file, peaks)
  return peaks
}
