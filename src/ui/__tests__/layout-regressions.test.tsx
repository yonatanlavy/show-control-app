import { cleanupAsync, render } from '@testing-library/react-native'
import RootLayout from '../../../app/_layout'

let mockLive = false
const mockScreens: { name: string; options?: { gestureEnabled?: boolean } }[] = []
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }))
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }))
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default)
jest.mock('expo-router', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native')
  const Stack = Object.assign(({ children }: { children: React.ReactNode }) => <View testID="root-navigator">{children}</View>, { Screen: (props: { name: string; options?: { gestureEnabled?: boolean } }) => { mockScreens.push(props); return null } })
  return { Stack, usePathname: () => '/rehearsal', useRouter: () => ({ replace: jest.fn() }), useNavigationContainerRef: () => ({ isReady: () => true, addListener: () => () => undefined }) }
})
jest.mock('../../ui', () => ({ AppProvider: ({ children }: { children: React.ReactNode }) => children, useApp: () => ({ liveSession: mockLive, session: { sessionPurpose: 'rehearsal', nativeSessionPending: false, phase: mockLive ? 'ready' : 'idle', snapshot: mockLive ? {} : null }, libraryState: { status: 'ready', settings: { onboardingCompleted: true } } }) }))
jest.mock('../AppProvider', () => ({ useApp: () => ({ liveSession: mockLive }) }))
afterEach(async () => { await cleanupAsync(); mockScreens.length = 0 })
const rehearsal = () => mockScreens.filter((screen) => screen.name === 'rehearsal').at(-1)

it('turns off the iOS back swipe on Rehearsal only while a rehearsal is live', () => {
  mockLive = true
  const screen = render(<RootLayout />)
  expect(rehearsal()?.options?.gestureEnabled).toBe(false)
  mockLive = false; screen.rerender(<RootLayout />)
  expect(rehearsal()?.options?.gestureEnabled).toBe(true)
})
