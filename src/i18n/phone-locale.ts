import { getLocales } from 'expo-localization'
import type { AppLocale } from '../domain'

const spoken: ReadonlySet<string> = new Set(['en', 'he', 'es', 'fr', 'de', 'it', 'pt', 'ru', 'ja', 'ar'] satisfies AppLocale[])

/** The phone's own language, when it is one of ours. Android still reports Hebrew by its old code on many phones. */
export function phoneLocale(): AppLocale | null {
  try { const code = getLocales()[0]?.languageCode; const known = code === 'iw' ? 'he' : code; return known && spoken.has(known) ? known as AppLocale : null } catch { return null }
}
