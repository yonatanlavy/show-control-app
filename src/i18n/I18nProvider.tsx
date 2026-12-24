import { createContext, type PropsWithChildren, useContext, useMemo, useState } from 'react'
import { messages, type Locale, type MessageKey } from './messages'
import { phoneLocale } from './phone-locale'

export type TranslationValues = Readonly<Record<string, string | number>>
interface I18nValue {
  locale: Locale
  isRTL: boolean
  setLocale: (locale: Locale) => void
  t: (key: MessageKey, params?: TranslationValues) => string
}

const I18nContext = createContext<I18nValue | null>(null)
const initialLocale = (): Locale => phoneLocale() ?? 'en'

export function I18nProvider({ children }: PropsWithChildren) {
  const [locale, setLocale] = useState<Locale>(initialLocale)
  const value = useMemo<I18nValue>(() => ({
    locale,
    isRTL: locale === 'he' || locale === 'ar',
    setLocale,
    // One pass over our own sentence. What goes in is a performer's own name, which may itself hold "$&" or "{count}".
    t: (key, params = {}) => messages[locale][key].replace(/\{(\w+)\}/g, (gap, name: string) => Object.hasOwn(params, name) ? String(params[name]) : gap),
  }), [locale])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  const value = useContext(I18nContext)
  if (!value) throw new Error('useI18n must be used inside I18nProvider')
  return value
}
