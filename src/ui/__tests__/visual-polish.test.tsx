import { fireEvent, render } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import iconSource from '../../../assets/icons/icons.json'
import { color, size } from '../../design'
import { I18nProvider } from '../../i18n'
import { haptics } from '../haptics'
import { iconAssets } from '../icon-assets'
import { ActionPair, Button, ChoiceChip, Disclosure, Surface, TaskRow } from '../primitives'
import { tagInk } from '../song-metadata'

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))
const mount = (node: React.ReactElement) => render(<I18nProvider>{node}</I18nProvider>)

describe('icon assets', () => {
  it('ships one raster for every drawn icon and nothing else', () => {
    const drawn = Object.keys((iconSource as { icons?: Record<string, unknown> }).icons ?? iconSource).sort()
    expect(Object.keys(iconAssets).sort()).toEqual(drawn)
  })
})

describe('short visible labels', () => {
  it('keep the complete task name for assistive technology', () => {
    const screen = mount(<Button label="Import" accessibilityLabel="Import from device" onPress={jest.fn()} />)
    expect(screen.getByRole('button', { name: 'Import from device' })).toBeTruthy()
  })
})

describe('haptic confirmation', () => {
  it('never runs before, or instead of, the action', () => {
    const order: string[] = []
    const tick = jest.spyOn(haptics, 'selection').mockImplementation(() => { order.push('haptic') })
    const screen = mount(<ChoiceChip label="Blue" selected={false} onPress={() => { order.push('action') }} />)
    fireEvent.press(screen.getByRole('button', { name: 'Blue' }))
    expect(order).toEqual(['action', 'haptic'])
    tick.mockRestore()
  })
})

describe('shared layout', () => {
  it.each([[1, size.coverLarge], [2, undefined]])('gives paired actions equal widths at ordinary text sizes and natural widths at %sx', (fontScale, basis) => {
    const dimensions = jest.spyOn(jest.requireActual<typeof import('react-native')>('react-native'), 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 1, fontScale })
    const screen = mount(<ActionPair><Button label="A" onPress={jest.fn()} /><Button label="A much longer label" onPress={jest.fn()} /></ActionPair>)
    const slots = ['A', 'A much longer label'].map((name) => {
      let node = screen.getByRole('button', { name }).parent
      while (node && StyleSheet.flatten(node.props.style)?.flexGrow === undefined) node = node.parent
      return StyleSheet.flatten(node?.props.style)
    })
    expect(slots[0]?.flexGrow).toBe(1)
    expect(slots[0]?.flexBasis).toBe(basis)
    expect(slots[1]).toEqual(slots[0])
    dimensions.mockRestore()
  })
  it('keeps a stacked stage control inside its fixed height at the chrome text cap', () => {
    const screen = mount(<Button label="Timer" icon="clock" stacked stageSafe variant="tool" onPress={jest.fn()} />)
    const style = StyleSheet.flatten(screen.getByRole('button', { name: 'Timer' }).props.style)
    expect(style.height).toBe(size.controlLarge)
    const inner = Number(style.height) - 2 * Number(style.paddingVertical) - 2 * Number(style.borderWidth)
    expect(inner).toBeGreaterThanOrEqual(size.iconSmall + Number(style.gap) + 13 * 1.3 * 1.2)
  })
  it('flattens a disclosure hosted inside a card and still exposes its state', () => {
    const screen = mount(<Surface><Disclosure title="Details"><TaskRow label="Row" onPress={jest.fn()} /></Disclosure></Surface>)
    const row = screen.getByRole('button', { name: 'Details' })
    expect(StyleSheet.flatten(row.props.style).backgroundColor).toBeUndefined()
    fireEvent.press(row)
    expect(screen.getByRole('button', { name: 'Details' }).props.accessibilityState.expanded).toBe(true)
    expect(screen.getByRole('button', { name: 'Row' })).toBeTruthy()
  })
})

it('keeps every song colour distinct in all themes', () => {
  expect(new Set(Object.values(tagInk)).size).toBe(Object.keys(tagInk).length)
  expect(tagInk.blue).toBe(color.accent)
})
