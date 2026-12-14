import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { AppState, Platform, Switch } from 'react-native'
import { I18nProvider, messages } from '../../i18n'
import { BackgroundReliability } from '../../platform/background-reliability'
import { readQuietMode } from '../../platform/quiet-mode'
import { QuietModeControl } from '../QuietModeControl'

const mockUpdate = jest.fn(async () => undefined)
const mockApp = { library: { updateSettings: mockUpdate }, libraryState: { status: 'ready', settings: { quietMode: true } }, busy: false, liveSession: false, runTask: jest.fn((work: () => Promise<unknown>) => work()) }
jest.mock('../AppProvider', () => ({ useApp: () => mockApp }))
jest.mock('../../platform/quiet-mode', () => ({ readQuietMode: jest.fn() }))
jest.mock('../../platform/background-reliability', () => ({ BackgroundReliability: { openSettings: jest.fn() } }))
jest.mock('expo-router', () => { const { useEffect } = jest.requireActual<typeof import('react')>('react'); return { useFocusEffect: (work: () => void) => useEffect(work, [work]) } })

const en = messages.en
const android = { platform: 'android', supported: true, accessGranted: true, ruleEnabled: null, active: false } as const
const read = jest.mocked(readQuietMode); const open = jest.mocked(BackgroundReliability.openSettings)
const view = () => render(<I18nProvider><QuietModeControl /></I18nProvider>)
const originalOS = Platform.OS
let wake: (state: string) => void = () => undefined
beforeEach(() => {
  jest.clearAllMocks(); Platform.OS = 'android'; mockApp.libraryState.settings.quietMode = true; read.mockResolvedValue(android)
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => { wake = listener as (state: string) => void; return { remove: jest.fn() } as never })
})
afterEach(() => { Platform.OS = originalOS; jest.restoreAllMocks() })

it('asks for Android access once and shows Ready only after a fresh read on return', async () => {
  read.mockResolvedValueOnce({ ...android, accessGranted: false }); open.mockResolvedValue({ opened: true } as never)
  const screen = view()
  await waitFor(() => expect(screen.getByText(en['quiet.access'])).toBeTruthy())
  expect(screen.queryByText(en['quiet.ready'])).toBeNull()
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: en['quiet.allow'] })) })
  expect(open).toHaveBeenCalledWith('quietMode'); expect(screen.getByText(en['quiet.access'])).toBeTruthy()
  await act(async () => wake('active'))
  expect(screen.getByText(en['quiet.ready'])).toBeTruthy(); expect(screen.queryByText(en['quiet.access'])).toBeNull()
})

it('respects a mode the performer turned off in Android settings and reports a page that did not open', async () => {
  read.mockResolvedValue({ ...android, ruleEnabled: false }); open.mockRejectedValue(new Error('none'))
  const screen = view()
  await waitFor(() => expect(screen.getByText(en['quiet.disabled'])).toBeTruthy())
  await act(async () => { fireEvent.press(screen.getByRole('button', { name: en['quiet.open'] })) })
  expect(screen.getByText(en['background.actionFailed'])).toBeTruthy()
})

it('can be switched off, then tells the performer to do it themselves', async () => {
  const screen = view()
  await waitFor(() => expect(screen.getByText(en['quiet.ready'])).toBeTruthy())
  fireEvent(screen.UNSAFE_getByType(Switch), 'valueChange', false)
  expect(mockUpdate).toHaveBeenCalledWith({ quietMode: false })
  mockApp.libraryState.settings.quietMode = false; screen.rerender(<I18nProvider><QuietModeControl /></I18nProvider>)
  expect(screen.getByText(en['quiet.off'])).toBeTruthy(); expect(screen.queryByText(en['quiet.ready'])).toBeNull()
})

it('never claims an unreadable state works, and never offers a switch where the system has none', async () => {
  read.mockResolvedValue(null)
  const unknown = view(); await waitFor(() => expect(unknown.getByText(en['quiet.unknown'])).toBeTruthy()); unknown.unmount()
  read.mockResolvedValue({ ...android, supported: false, accessGranted: false })
  const old = view(); await waitFor(() => expect(old.getByText(en['quiet.unsupported'])).toBeTruthy()); expect(old.UNSAFE_queryByType(Switch)).toBeNull(); old.unmount()
  Platform.OS = 'ios'
  const ios = view(); await act(async () => undefined); expect(ios.getByText(en['quiet.ios'])).toBeTruthy(); expect(ios.UNSAFE_queryByType(Switch)).toBeNull()
})
