import { render } from '@testing-library/react-native'
import { ThemeProvider, themeColors } from '../../design'
import { I18nProvider } from '../../i18n'
import { PromotionSlot } from '../PromotionSlot'

describe('lane 5 promotion theme', () => {
  it.each(['purpleNight', 'cobra'] as const)('paints the placement with the %s theme instead of the default blue', (theme) => {
    const screen = render(<ThemeProvider theme={theme}><I18nProvider><PromotionSlot surface="library" /></I18nProvider></ThemeProvider>)
    expect(screen.getByTestId('first-party-promotion:library')).toHaveStyle({ backgroundColor: themeColors[theme].canvas })
    expect(screen.getByRole('summary')).toHaveStyle({ backgroundColor: themeColors[theme].surface })
  })
})
