import { act, fireEvent, render } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import { I18nProvider } from '../../i18n'
import { Field, ValueSlider } from '../primitives'

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }))
const wrap = (node: React.ReactNode) => <I18nProvider>{node}</I18nProvider>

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
