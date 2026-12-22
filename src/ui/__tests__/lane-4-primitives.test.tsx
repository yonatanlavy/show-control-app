import { act, fireEvent, render } from '@testing-library/react-native'
import { StyleSheet, View } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { I18nProvider, messages } from '../../i18n'
import { FeedbackContext } from '../feedback'
import { AppShell, Field, SwitchRow, ValueSlider } from '../primitives'

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }))
const wrap = (node: React.ReactNode) => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><I18nProvider>{node}</I18nProvider></SafeAreaInsetsContext.Provider>

it('announces a read-only field as disabled to screen readers', () => {
  const screen = render(wrap(<Field label="Cue name" value="Opening" onChange={() => undefined} disabled />))
  expect(screen.getByLabelText('Cue name').props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }))
  screen.rerender(wrap(<Field label="Cue name" value="Opening" onChange={() => undefined} />))
  expect(screen.getByLabelText('Cue name').props.accessibilityState).toEqual(expect.objectContaining({ disabled: false }))
})

it('draws a visible keyboard focus ring on the slider track', () => {
  const screen = render(wrap(<ValueSlider label="Fade" value={2} min={0} max={30} step={0.1} onChange={() => undefined} />))
  const track = () => screen.getByRole('adjustable', { name: 'Fade' })
  expect(StyleSheet.flatten(track().props.style).outlineWidth).toBeUndefined()
  act(() => { fireEvent(track(), 'focus') })
  expect(StyleSheet.flatten(track().props.style).outlineWidth).toBeGreaterThan(0)
  act(() => { fireEvent(track(), 'blur') })
  expect(StyleSheet.flatten(track().props.style).outlineWidth).toBeUndefined()
})

it('tells screen readers whether the error notice diagnostics are shown', () => {
  const failure = { detail: 'IMPORT_FAILED: disk full', busy: false, retry: jest.fn(), dismiss: jest.fn() }
  const screen = render(wrap(<FeedbackContext.Provider value={{ feedback: null, dismiss: jest.fn(), undo: jest.fn(), failure }}><AppShell current="/"><View /></AppShell></FeedbackContext.Provider>))
  const toggle = () => screen.getByRole('button', { name: messages.en['common.diagnostics'] })
  expect(toggle().props.accessibilityState).toEqual(expect.objectContaining({ expanded: false }))
  fireEvent.press(toggle())
  expect(toggle().props.accessibilityState).toEqual(expect.objectContaining({ expanded: true }))
})

it('dims a disabled switch row title so the unavailable state is visible, not only the native switch', () => {
  const screen = render(wrap(<SwitchRow title="Loop" body="Repeats" value={false} disabled onValueChange={jest.fn()} />))
  expect(StyleSheet.flatten(screen.getByTestId('switch-row-copy').props.style).opacity).toBeLessThan(1)
  screen.rerender(wrap(<SwitchRow title="Loop" body="Repeats" value={false} onValueChange={jest.fn()} />))
  expect(StyleSheet.flatten(screen.getByTestId('switch-row-copy').props.style).opacity).toBeUndefined()
})
