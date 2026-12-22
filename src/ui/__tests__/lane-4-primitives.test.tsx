import { render } from '@testing-library/react-native'
import { I18nProvider } from '../../i18n'
import { Field } from '../primitives'

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }))
const wrap = (node: React.ReactNode) => <I18nProvider>{node}</I18nProvider>

it('announces a read-only field as disabled to screen readers', () => {
  const screen = render(wrap(<Field label="Cue name" value="Opening" onChange={() => undefined} disabled />))
  expect(screen.getByLabelText('Cue name').props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }))
  screen.rerender(wrap(<Field label="Cue name" value="Opening" onChange={() => undefined} />))
  expect(screen.getByLabelText('Cue name').props.accessibilityState).toEqual(expect.objectContaining({ disabled: false }))
})
