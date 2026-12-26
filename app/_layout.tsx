import { Geist_400Regular, Geist_600SemiBold } from '@expo-google-fonts/geist'
import { GeistMono_500Medium } from '@expo-google-fonts/geist-mono'
import { Heebo_400Regular, Heebo_600SemiBold } from '@expo-google-fonts/heebo'
import { useFonts } from 'expo-font'
import { Stack, usePathname, useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { createContext, type PropsWithChildren, useContext, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { color, motion } from '../src/design'
import { FontProvider } from '../src/design/FontProvider'
import { I18nProvider, useI18n } from '../src/i18n'
import { AppProvider, StillWhileHidden, useApp } from '../src/ui'
import { useReducedMotion } from '../src/ui/motion'
import { useRootNavigationReady } from '../src/ui/navigation'
import { TypographyGate, useStartupFontReadiness } from '../src/ui/TypographyGate'

const FontsReadyContext = createContext(false)
function SessionFontPolicy({ loaded, children }: PropsWithChildren<{ loaded: boolean }>) {
  const { liveSession } = useApp()
  const [renderBundledFonts, setRenderBundledFonts] = useState(loaded)
  // Font registration may finish during a show. Keep the policy used on entry
  // until idle, without replacing routes, drafts, or the native session owner.
  if (!liveSession && renderBundledFonts !== loaded) setRenderBundledFonts(loaded)
  return <FontProvider loaded={renderBundledFonts}>{children}</FontProvider>
}
// The pages that hold a running show always know the present moment, also behind Recovery.
const livePages = ['run', 'rehearsal', 'recovery']
interface ScreenLayout { readonly route: { readonly name: string } }
function ScreenTypographyLayout({ live, children }: PropsWithChildren<{ live: boolean }>) {
  const fontsReady = useContext(FontsReadyContext)
  const navigationReady = useRootNavigationReady()
  return <TypographyGate fontsReady={fontsReady} navigationReady={navigationReady}>{live ? children : <StillWhileHidden>{children}</StillWhileHidden>}</TypographyGate>
}
// React Navigation invokes screenLayout once per descriptor as a plain callback.
// Hooks belong to the stable component it returns, not to that route loop.
function renderScreenTypographyLayout({ route, children }: PropsWithChildren<ScreenLayout>) {
  return <ScreenTypographyLayout live={livePages.includes(route.name)}>{children}</ScreenTypographyLayout>
}

function LiveRouteGuard() {
  const pathname = usePathname()
  const router = useRouter()
  const { liveSession, session, libraryState } = useApp()
  const navigationReady = useRootNavigationReady()
  const inspectionDestination = useRef<string | null>(null)
  const inspectingNativeOwner = session.nativeSessionPending === true && session.phase === 'preparing' && !session.snapshot
  const hasNativeSnapshot = session.snapshot !== null && session.snapshot !== undefined

  useEffect(() => {
    if (!navigationReady) return
    const sessionRoute = session.sessionPurpose === 'rehearsal' ? '/rehearsal' : '/run'
    if (inspectingNativeOwner) {
      // Unknown surviving audio still needs immediate touch Stop/Panic. Keep the
      // intended idle destination so a null inspection cannot strand an empty Run.
      inspectionDestination.current ??= pathname === '/run' || pathname === '/recovery' ? '/preflight' : pathname
      if (pathname !== '/recovery') router.replace('/recovery')
      return
    }
    if (inspectionDestination.current !== null) {
      const destination = inspectionDestination.current
      inspectionDestination.current = null
      if (!liveSession && session.phase === 'idle') {
        if (pathname !== destination) router.replace(destination as never)
        return
      }
      if (liveSession && hasNativeSnapshot) {
        const adoptedRoute = ['interrupted', 'fault'].includes(session.phase) ? '/recovery' : sessionRoute
        if (pathname !== adoptedRoute) router.replace(adoptedRoute)
        return
      }
      // A failed read stays in Recovery. A later deliberate Exit owns its route.
    }
    if (liveSession && pathname !== sessionRoute && pathname !== '/recovery') {
      // The stage stands alone, whoever opens it first: nothing below it to draw, and no way back into it by accident.
      if (sessionRoute === '/run' && router.canDismiss()) router.dismissAll()
      router.replace(sessionRoute)
    }
    else if (!liveSession && libraryState.status === 'ready' && !libraryState.settings.onboardingCompleted && pathname !== '/onboarding') router.replace('/onboarding')
  }, [libraryState.status, libraryState.settings.onboardingCompleted, liveSession, session.sessionPurpose, session.phase, inspectingNativeOwner, hasNativeSnapshot, navigationReady, pathname, router])

  return null
}

function StartupCover({ fontsReady }: { fontsReady: boolean }) {
  const { liveSession } = useApp(); const { t } = useI18n(); const navigationReady = useRootNavigationReady()
  if (liveSession || (fontsReady && navigationReady)) return null
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={t('common.loading')} style={[StyleSheet.absoluteFill, { backgroundColor: color.canvas, justifyContent: 'center', alignItems: 'center' }]}><ActivityIndicator color={color.accent} /></View>
}

// Preparation subpages cross-fade briefly. Primary tabs, Run and Recovery always switch instantly.
const subpages = ['assistant', 'audience-display', 'controllers', 'downloads', 'find-music', 'help', 'music', 'provider-keys', 'settings', 'voice'] as const

function SessionStack() {
  const reducedMotion = useReducedMotion()
  // A live rehearsal owns audio like Run: an iOS edge swipe must not pop it and remount the screen.
  const { liveSession } = useApp()
  return <Stack screenLayout={renderScreenTypographyLayout} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.canvas }, animation: 'none' }}><Stack.Screen name="run" options={{ gestureEnabled: false }} /><Stack.Screen name="recovery" options={{ gestureEnabled: false }} /><Stack.Screen name="rehearsal" options={{ gestureEnabled: !liveSession }} />{subpages.map((name) => <Stack.Screen key={name} name={name} options={{ animation: reducedMotion ? 'none' : 'fade', animationDuration: motion.short }} />)}</Stack>
}

export default function RootLayout() {
  const [loaded, error] = useFonts({ Geist: Geist_400Regular, GeistMedium: Geist_600SemiBold, GeistMono: GeistMono_500Medium, Heebo: Heebo_400Regular, HeeboMedium: Heebo_600SemiBold })
  const fontsReady = useStartupFontReadiness(loaded || Boolean(error))
  return <SafeAreaProvider><I18nProvider><AppProvider><SessionFontPolicy loaded={loaded}><StatusBar style="light" /><FontsReadyContext.Provider value={fontsReady}><LiveRouteGuard /><SessionStack /><StartupCover fontsReady={fontsReady} /></FontsReadyContext.Provider></SessionFontPolicy></AppProvider></I18nProvider></SafeAreaProvider>
}
