import { useEffect, useState } from 'react'
import { AccessibilityInfo, Animated, Easing } from 'react-native'
import { motion } from '../design'

// Cached at module scope so the first frame already respects the preference.
let reduced = false
void AccessibilityInfo.isReduceMotionEnabled?.()?.then((value) => { reduced = value }).catch(() => undefined)
AccessibilityInfo.addEventListener?.('reduceMotionChanged', (value) => { reduced = value })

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

/** Position-only entrance for preparation sheets. Content is visible from the first frame. */
export function useSheetEntrance(distance: number) {
  const [offset] = useState(() => new Animated.Value(reduced ? 0 : distance))
  useEffect(() => {
    if (reduced) { offset.setValue(0); return undefined }
    const animation = Animated.timing(offset, { toValue: 0, duration: motion.short, easing: Easing.out(Easing.cubic), useNativeDriver: true })
    animation.start()
    return () => animation.stop()
  }, [offset])
  return { transform: [{ translateY: offset }] }
}
