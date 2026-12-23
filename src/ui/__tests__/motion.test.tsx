import { act, fireEvent, render } from '@testing-library/react-native'
import { AccessibilityInfo, Text } from 'react-native'
import { motion } from '../../design'
import { I18nProvider, messages } from '../../i18n'
import { WorkflowDialog } from '../workflow-components'

const mockApp = { liveSession: false }
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }))

/** The preference is read once and then followed, exactly as a phone reports it. */
const listeners = jest.mocked(AccessibilityInfo.addEventListener).mock.calls as unknown as [string, (reduced: boolean) => void][]
const follow = listeners.find(([event]) => event === 'reduceMotionChanged')![1]
const sheet = (onDismiss: () => void, locked = false) => <I18nProvider><WorkflowDialog title="After Opening" onDismiss={onDismiss} dismissDisabled={locked}><Text>Choices</Text></WorkflowDialog></I18nProvider>

beforeEach(() => { jest.useFakeTimers() })
afterEach(() => { jest.useRealTimers(); follow(true) })

it('closes a sheet at once with reduced motion', async () => {
  const onDismiss = jest.fn(); const screen = render(sheet(onDismiss))
  await act(async () => undefined)
  fireEvent.press(screen.getByRole('button', { name: messages.en['common.close'] }))
  expect(onDismiss).toHaveBeenCalledTimes(1)
})
it('shows the choices from the first frame, whatever the sheet is still doing', () => {
  follow(false)
  const screen = render(sheet(jest.fn()))
  expect(screen.getByText('Choices')).toBeTruthy()
  expect(screen.getByRole('button', { name: messages.en['common.close'] })).toBeEnabled()
})
it('leaves once, after its way out, however often it is asked', () => {
  follow(false)
  const onDismiss = jest.fn(); const screen = render(sheet(onDismiss))
  const close = screen.getByRole('button', { name: messages.en['common.close'] })
  fireEvent.press(close); fireEvent.press(close)
  act(() => { jest.advanceTimersByTime(motion.exit * 2) })
  expect(onDismiss).toHaveBeenCalledTimes(1)
})
it('stays while its work is running', () => {
  const onDismiss = jest.fn(); const screen = render(sheet(onDismiss, true))
  fireEvent.press(screen.getByRole('button', { name: messages.en['common.close'] }))
  act(() => { jest.advanceTimersByTime(motion.exit * 2) })
  expect(onDismiss).not.toHaveBeenCalled()
})
