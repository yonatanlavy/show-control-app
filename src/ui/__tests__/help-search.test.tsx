import { fireEvent, render } from '@testing-library/react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { I18nProvider, messages } from '../../i18n'
import { HelpScreen } from '../help-screen'
import { SimpleModeContext } from '../simple-mode'

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('../AppProvider', () => ({ useApp: () => ({}) }))

it('the help search finds every topic that is on the page, and shows no topic without the word', () => {
  const en = messages.en
  const screen = render(<SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><HelpScreen /></I18nProvider></SafeAreaInsetsContext.Provider>)
  const search = (words: string) => fireEvent.changeText(screen.getByLabelText(en['use.help.search']), words)
  const optional = () => screen.queryByRole('button', { name: en['setup.optional'] })
  expect(optional()).toBeTruthy()
  search('speech model'); expect(screen.queryByText(en['use.help.noMatches'])).toBeNull(); expect(screen.getByText(en['voice.permission'])).toBeTruthy()
  search('stopwatch'); expect(screen.getByRole('button', { name: en['timer.title'] })).toBeTruthy(); expect(optional()).toBeNull()
  search('volcano'); expect(screen.getByText(en['use.help.noMatches'])).toBeTruthy()
})
it('says in simple mode where a crossfade is chosen there, and how to bring every key back', () => {
  const en = messages.en
  const screen = render(<SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider><SimpleModeContext.Provider value><HelpScreen /></SimpleModeContext.Provider></I18nProvider></SafeAreaInsetsContext.Provider>)
  fireEvent.changeText(screen.getByLabelText(en['use.help.search']), en['editor.crossfade']); expect(screen.getByText(en['simple.helpCrossfade'])).toBeTruthy(); expect(screen.queryByText(en['help.crossfade'])).toBeNull()
  fireEvent.changeText(screen.getByLabelText(en['use.help.search']), en['simple.title']); expect(screen.getByText(en['simple.body'])).toBeTruthy()
})
