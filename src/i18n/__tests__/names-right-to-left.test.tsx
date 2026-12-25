import { act, renderHook } from '@testing-library/react-native'
import { I18nProvider, type Locale, useI18n } from '..'

const isolated = (name: string) => `\u2068${name}\u2069`
it('a numbered or Latin song name keeps its order inside a Hebrew or Arabic sentence', () => {
  const { result } = renderHook(useI18n, { wrapper: I18nProvider }); const speak = (locale: Locale) => act(() => result.current.setLocale(locale))
  speak('he')
  expect(result.current.t('import.added', { name: '04 Closer (Remix)' })).toBe(`${isolated('04 Closer (Remix)')} נוסף`)
  expect(result.current.t('transition.crossfadeHelp', { current: '01 Walk-in!', next: isolated('Perfect (Live)') })).toBe(`${isolated('Perfect (Live)')} מתחיל מעצמו בזמן ש־${isolated('01 Walk-in!')} דועך.`)
  expect(result.current.t('import.addedCount', { count: 3 })).not.toContain('\u2068')
  speak('ar'); expect(result.current.t('live.deleted', { name: '7 Rings' })).toContain(isolated('7 Rings'))
  speak('en'); expect(result.current.t('import.added', { name: '04 Closer (Remix)' })).toBe('Added 04 Closer (Remix)')
})
