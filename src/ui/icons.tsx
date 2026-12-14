import { Image, StyleSheet, View } from 'react-native'
import { size, useThemeColors } from '../design'
import { iconAssets } from './icon-assets'

export type IconName = keyof typeof iconAssets

const reading: ReadonlySet<IconName> = new Set(['chevron', 'back'])

/**
 * Source-owned marks, drawn once as vectors and shipped as tintable templates.
 * Reading arrows mirror; transport symbols never do.
 */
export function AppIcon({ name, tint, rtl = false, small = false }: { name: IconName; tint?: string; rtl?: boolean; small?: boolean }) {
  const colors = useThemeColors()
  return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.icon, small && styles.small, reading.has(name) && rtl && styles.mirrored]}>
    <Image source={iconAssets[name]} fadeDuration={0} resizeMode="contain" style={[styles.art, small && styles.small, { tintColor: tint ?? colors.textMuted }]} />
  </View>
}

const styles = StyleSheet.create({
  icon: { width: size.icon, height: size.icon, flexShrink: 0 },
  art: { width: size.icon, height: size.icon },
  small: { width: size.iconSmall, height: size.iconSmall },
  mirrored: { transform: [{ scaleX: -1 }] },
})
