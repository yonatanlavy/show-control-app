import { useEffect, useMemo, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, PanResponder } from 'react-native'
import { motion, press, size, space } from '../design'

// Cached at module scope so the first frame already respects the preference.
let reduced = false
void AccessibilityInfo.isReduceMotionEnabled?.()?.then((value) => { reduced = value }).catch(() => undefined)
AccessibilityInfo.addEventListener?.('reduceMotionChanged', (value) => { reduced = value })

/** Starts fast and settles, so a sheet or key feels answered before it has finished moving. */
const settle = Easing.bezier(0.2, 0.8, 0.2, 1)

export function useReducedMotion() {
  const [value, setValue] = useState(reduced)
  useEffect(() => {
    let active = true
    void AccessibilityInfo.isReduceMotionEnabled?.()?.then((next) => { if (active) setValue(next) }).catch(() => undefined)
    const subscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setValue)
    return () => { active = false; subscription?.remove?.() }
  }, [])
  return value
}

/** An ordinary key sinks a little under the finger. The press itself never waits for it, and stage keys do not use it. */
export function usePressScale() {
  const [scale] = useState(() => new Animated.Value(1))
  useEffect(() => () => scale.stopAnimation(), [scale])
  return useMemo(() => {
    const to = (toValue: number, duration: number) => { if (reduced) { scale.setValue(1); return } Animated.timing(scale, { toValue, duration, easing: settle, useNativeDriver: true }).start() }
    return { pressStyle: { transform: [{ scale }] }, onPressIn: () => to(press.scale, motion.micro), onPressOut: () => to(1, motion.short) }
  }, [scale])
}

/** Fades content in where it will stay; `rise` adds a small lift. Its space and its touch targets exist from the first frame. */
export function useAppear(rise = 0) {
  const [progress] = useState(() => new Animated.Value(reduced ? 1 : 0))
  useEffect(() => {
    if (reduced) { progress.setValue(1); return undefined }
    const animation = Animated.timing(progress, { toValue: 1, duration: motion.short, easing: settle, useNativeDriver: true })
    animation.start()
    return () => animation.stop()
  }, [progress])
  return { opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [rise, 0] }) }] }
}

function createSheet(travel: number) {
  const offset = new Animated.Value(reduced ? 0 : travel)
  let height = travel; let closing = false; let locked = false; let onClosed = () => undefined as void
  const close = () => {
    if (closing || locked) return
    if (reduced) { onClosed(); return }
    closing = true
    Animated.timing(offset, { toValue: height, duration: motion.exit, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => { closing = false; onClosed() })
  }
  const settleBack = () => { Animated.timing(offset, { toValue: 0, duration: motion.exit, easing: settle, useNativeDriver: true }).start() }
  const pull = PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => !locked && gesture.dy > space.xxs && gesture.dy > Math.abs(gesture.dx),
    onPanResponderMove: (_, gesture) => { offset.setValue(Math.max(0, gesture.dy)) },
    onPanResponderRelease: (_, gesture) => { if (gesture.dy > size.go || gesture.vy > 0.8) close(); else settleBack() },
    onPanResponderTerminate: settleBack,
  })
  return {
    offset, close, handlers: pull.panHandlers,
    measure: (value: number) => { if (value > 0) height = value },
    sync: (nextClosed: () => void, nextLocked: boolean) => { onClosed = nextClosed; locked = nextLocked },
  }
}

/**
 * A preparation sheet: it rises while the room darkens, follows a pull on its handle, and
 * leaves the way it came. Controls work from the first frame, and with reduced motion it simply appears.
 */
export function useSheetMotion(travel: number, onClosed: () => void, locked: boolean) {
  const [sheet] = useState(() => createSheet(travel)); const { offset } = sheet
  useEffect(() => sheet.sync(onClosed, locked), [sheet, onClosed, locked])
  useEffect(() => {
    if (reduced) { offset.setValue(0); return undefined }
    const animation = Animated.timing(offset, { toValue: 0, duration: motion.sheet, easing: settle, useNativeDriver: true })
    animation.start()
    return () => animation.stop()
  }, [offset])
  return { close: sheet.close, handlers: sheet.handlers, measure: sheet.measure, sheetStyle: { transform: [{ translateY: offset }] }, roomStyle: { opacity: offset.interpolate({ inputRange: [0, Math.max(1, travel)], outputRange: [1, 0], extrapolate: 'clamp' }) } }
}
