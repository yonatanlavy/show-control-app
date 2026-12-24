export function sourceClock(milliseconds: number) {
  const value = Math.max(0, Math.round(milliseconds))
  return `${Math.floor(value / 60000)}:${String(Math.floor(value / 1000) % 60).padStart(2, '0')}.${String(value % 1000).padStart(3, '0')}`
}

/** The same clock read at a glance: tenths, always there, so a running time keeps its width. */
export function tenthClock(milliseconds: number) {
  const tenths = Math.max(0, Math.round(milliseconds / 100))
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`
}
/** A time to read or type back: whole seconds stay whole, and every millisecond that was set is shown. */
export function typedClock(milliseconds: number) { return sourceClock(milliseconds).replace(/\.(\d*?)0*$/, (_all, digits: string) => digits ? `.${digits}` : '') }

/** User-entered time: seconds, or minutes and seconds as a clock shows them. Accepts common decimal keyboards and Arabic/Persian digits. */
export function parseSeconds(text: string): number | null {
  const clean = text.trim().replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) - (digit <= '\u0669' ? 0x0660 : 0x06f0))).replace(/[,\u066b]/g, '.')
  const clock = /^(\d+):([0-5]?\d(?:\.\d{1,3})?)$/.exec(clean)
  if (!clock && !/^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(clean)) return null
  const value = Math.round(clock ? Number(clock[1]) * 60000 + Number(clock[2]) * 1000 : Number(clean) * 1000)
  return Number.isSafeInteger(value) && value >= 0 ? value : null
}

/** Whole-second duration for lists; exact source times stay in the editor and rehearsal tools. */
export function listClock(milliseconds: number) {
  const seconds = Math.floor(Math.max(0, Number.isFinite(milliseconds) ? milliseconds : 0) / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
