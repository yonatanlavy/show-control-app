import { act, fireEvent, render } from '@testing-library/react-native'
import * as ReactNative from 'react-native'
import { StyleSheet } from 'react-native'
import { sampleShow, type Show } from '../../domain'
import { I18nProvider, messages } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS } from '../../library/types'
import { SettingsScreen } from '../screens'

const mockApp = {
  busy: false, liveSession: false, show: { ...sampleShow } as Show | null,
  library: { updateSettings: jest.fn().mockResolvedValue(undefined), getSnapshot: () => ({ shows: [sampleShow] }), saveShow: jest.fn().mockResolvedValue(undefined) },
  libraryState: { status: 'ready', settings: { ...DEFAULT_LIBRARY_SETTINGS } },
  runTask: jest.fn(async (work: () => Promise<unknown>) => { await work(); return true }),
}
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), canGoBack: () => false, replace: jest.fn() }) }))
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('../library-screens', () => ({ OperationStatus: () => null }))
jest.mock('../BackupPanel', () => ({ BackupPanel: () => null }))
jest.mock('../BackgroundReliabilityPanel', () => ({ BackgroundReliabilityPanel: () => null }))
jest.mock('../QuietModeControl', () => ({ QuietModeControl: () => null }))

beforeEach(() => {
  jest.clearAllMocks(); mockApp.busy = false
  jest.spyOn(jest.requireActual<typeof ReactNative>('react-native'), 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 })
})
afterEach(() => jest.restoreAllMocks())

it('draws a visible keyboard focus ring on a theme tile', () => {
  const screen = render(<I18nProvider><SettingsScreen /></I18nProvider>)
  const tile = screen.getByRole('button', { name: messages.en['theme.purpleNight'] })
  expect(StyleSheet.flatten(tile.props.style).outlineWidth).toBeUndefined()
  act(() => { fireEvent(tile, 'focus') })
  expect(StyleSheet.flatten(screen.getByRole('button', { name: messages.en['theme.purpleNight'] }).props.style).outlineWidth).toBeGreaterThan(0)
  act(() => { fireEvent(screen.getByRole('button', { name: messages.en['theme.purpleNight'] }), 'blur') })
  expect(StyleSheet.flatten(screen.getByRole('button', { name: messages.en['theme.purpleNight'] }).props.style).outlineWidth).toBeUndefined()
})

it('has VoiceOver read each language name in that language', () => {
  const screen = render(<I18nProvider><SettingsScreen /></I18nProvider>)
  fireEvent.press(screen.getByRole('button', { name: messages.en['settings.language'] }))
  expect(screen.getByRole('button', { name: 'עברית' }).props.accessibilityLanguage).toBe('he')
  expect(screen.getByRole('button', { name: '日本語' }).props.accessibilityLanguage).toBe('ja')
})
