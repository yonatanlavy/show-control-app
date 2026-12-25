import { renderHook } from '@testing-library/react-native'
import { I18nProvider, useI18n } from '..'

jest.mock('../phone-locale', () => ({ phoneLocale: () => 'en' }))

describe('a name inside a sentence', () => {
  it.each(['Pay $$ now', "Cash $& carry", 'The {count} trick', "$' and $`"])('is written exactly as the performer wrote it: %s', async (name) => {
    const { result } = await renderHook(() => useI18n(), { wrapper: I18nProvider })
    expect(result.current.t('live.deleted', { name, count: 3 })).toBe(`Deleted ${name}`)
  })
})
