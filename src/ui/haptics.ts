import * as Haptics from 'expo-haptics'
import { Platform } from 'react-native'

/**
 * Touch confirmation only. It follows the system haptic setting, never carries
 * information on its own, and is always requested after the action it confirms.
 */
function play(android: keyof typeof Haptics.AndroidHaptics, ios: () => Promise<void>) {
  try {
    const work = Platform.OS === 'android' ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics[android]) : Platform.OS === 'ios' ? ios() : undefined
    void work?.catch(() => undefined)
  } catch { /* A missing haptic engine must never affect the control. */ }
}
export const haptics = {
  selection: () => play('Segment_Tick', () => Haptics.selectionAsync()),
  stage: () => play('Confirm', () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
}
