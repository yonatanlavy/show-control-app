import { type ReactNode, useState } from 'react'
import { Image, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { font, opacity, radius, size, space, useThemeColors } from '../design'
import { type Show } from '../domain'
import { useI18n } from '../i18n'
import { AppIcon, type IconName } from './icons'
import { AppText, Badge, CoverTile, IconTile, uiStyles } from './primitives'

/** Artwork is presentational: it never starts a preview or mutates song data. */
export function showArtwork(show: Show): string | undefined {
  for (const set of show.sets) for (const id of set.cueOrder) {
    const cue = show.cues[id]
    if (cue?.type === 'audio' && cue.artworkAssetId) {
      const image = show.visualAssets?.[cue.artworkAssetId]
      if (image?.kind === 'image') return image.localUri
    }
  }
  return undefined
}

/** The three-level mark shared with the app icon. */
export function BrandMark({ large = false }: { large?: boolean }) {
  const colors = useThemeColors(); const unit = large ? size.coverLarge : size.iconTile
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.brand, { width: unit, height: unit, gap: unit / 12, borderRadius: large ? radius.xl : radius.md, backgroundColor: colors.accentSurface }]}>{[0.34, 0.62, 0.46].map((level, index) => <View key={level} style={{ width: unit / 9, height: unit * level, backgroundColor: index === 1 ? colors.text : colors.accent, borderRadius: radius.round }} />)}</View>
}

export function StudioMasthead() {
  const { t } = useI18n(); const colors = useThemeColors()
  return <View style={styles.masthead}><View style={[uiStyles.row, { flexShrink: 1 }]}><BrandMark /><AppText tone="label" numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }}>{t('common.appName')}</AppText></View><View style={styles.offline}><View accessible={false} style={[styles.dot, { backgroundColor: colors.success }]} /><AppText tone="caption" muted>{t('library.offline')}</AppText></View></View>
}

export function SectionLabel({ title, trailing }: { title: string; trailing?: ReactNode }) {
  return <View style={uiStyles.row}><AppText accessibilityRole="header" tone="heading" style={uiStyles.grow}>{title}</AppText>{trailing}</View>
}

/** Shared preparation introduction. Reading content grows; live controls never use it. */
export function WorkflowHero({ title, body, icon, eyebrow, children }: { title: string; body?: string; icon: IconName; eyebrow?: string; children?: ReactNode }) {
  const colors = useThemeColors()
  return <View style={[styles.workflowHero, { backgroundColor: colors.surface }]}><View style={[uiStyles.row, styles.topAligned]}><IconTile icon={icon} /><View style={[uiStyles.grow, styles.toolCopy]}>{eyebrow ? <AppText tone="eyebrow" style={{ color: colors.accent }}>{eyebrow}</AppText> : null}<AppText tone="label" accessibilityRole="header">{title}</AppText>{body ? <AppText tone="caption" muted>{body}</AppText> : null}</View></View>{children}</View>
}

/** One named task with a full-size target, a readable explanation and focus state. */
export function ActionCard({ title, detail, icon, onPress, disabled = false, tone = 'accent' }: { title: string; detail?: string; icon: IconName; onPress: () => void; disabled?: boolean; tone?: 'accent' | 'neutral' }) {
  const colors = useThemeColors(); const { isRTL } = useI18n(); const [focused, setFocused] = useState(false)
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={detail} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={({ pressed }) => [styles.actionCard, { backgroundColor: pressed ? colors.surfacePressed : colors.surfaceRaised, opacity: disabled ? opacity.disabled : 1 }, focused && uiStyles.focusRing]}><IconTile icon={icon} tone={tone} /><View style={[uiStyles.grow, styles.toolCopy]}><AppText tone="label">{title}</AppText>{detail ? <AppText tone="caption" muted>{detail}</AppText> : null}</View><AppIcon name="chevron" small rtl={isRTL} tint={colors.textSubtle} /></Pressable>
}

export function StudioWelcome({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  // Two covers peek out behind the mark. Letters on them would only read as cut-off words.
  return <View style={styles.welcome}><View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.welcomeArt}><View style={styles.welcomeBack}><CoverTile title="left" large plain /></View><View style={styles.welcomeSide}><CoverTile title="right" large plain /></View><BrandMark large /></View><View style={styles.welcomeCopy}><AppText tone="display" accessibilityRole="header" style={styles.welcomeText}>{title}</AppText><AppText muted style={styles.welcomeText}>{body}</AppText></View>{action}</View>
}

/** The current show. Its own artwork, softened, sets the mood behind the same readable card. */
export function ShowHero({ title, eyebrow, subtitle, artworkUri, badge, action, accessory, children }: { title: string; eyebrow: string; subtitle?: readonly string[]; artworkUri?: string | undefined; badge?: string; action?: ReactNode; accessory?: ReactNode; children?: ReactNode }) {
  const colors = useThemeColors(); const viewport = useWindowDimensions(); const [failedUri, setFailedUri] = useState<string | undefined>()
  const stacked = viewport.fontScale > font.scale.stageMax
  const backdrop = artworkUri && artworkUri !== failedUri ? artworkUri : undefined
  return <View style={[styles.hero, { backgroundColor: colors.surfaceRaised }]}>{backdrop ? <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}><Image source={{ uri: backdrop }} blurRadius={size.icon} resizeMode="cover" fadeDuration={0} onError={() => setFailedUri(backdrop)} style={styles.backdrop} /><View style={[StyleSheet.absoluteFill, { backgroundColor: colors.surface, opacity: opacity.veil }]} /></View> : null}<View style={[styles.heroBody, stacked && styles.stacked]}><CoverTile title={title} uri={artworkUri} large /><View style={[styles.heroCopy, stacked && styles.heroCopyStacked]}><AppText tone="eyebrow" style={{ color: colors.accent }}>{eyebrow}</AppText><AppText tone="title" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8} accessibilityRole="header">{title}</AppText>{subtitle?.map((line) => <AppText key={line} tone="caption" muted>{line}</AppText>)}{badge ? <Badge label={badge} tone="success" /> : null}</View>{accessory ? <View style={styles.heroAccessory}>{accessory}</View> : null}</View>{children}{action}</View>
}

export interface ToolItem { readonly id: string; readonly title: string; readonly detail?: string; readonly icon: IconName; readonly onPress: () => void; readonly disabled?: boolean; readonly tone?: 'accent' | 'purple' | 'green' | 'warm' }
export function ToolGrid({ items }: { items: readonly ToolItem[] }) {
  const colors = useThemeColors(); const viewport = useWindowDimensions()
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const stacked = viewport.width < size.control * 7 || viewport.fontScale > font.scale.stageMax
  return <View style={styles.toolGrid}>{items.map((item) => {
    return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.title} accessibilityHint={item.detail} accessibilityState={{ disabled: Boolean(item.disabled) }} disabled={item.disabled} onPress={item.onPress} onFocus={() => setFocusedId(item.id)} onBlur={() => setFocusedId((current) => current === item.id ? null : current)} style={({ pressed }) => [styles.tool, { width: stacked ? '100%' : '48%', backgroundColor: pressed ? colors.surfacePressed : colors.surface, opacity: item.disabled ? opacity.disabled : 1 }, focusedId === item.id && uiStyles.focusRing]}><IconTile icon={item.icon} tone={item.tone ?? 'accent'} /><View style={styles.toolCopy}><AppText tone="label" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.9}>{item.title}</AppText>{item.detail ? <AppText tone="caption" muted>{item.detail}</AppText> : null}</View></Pressable>
  })}</View>
}

export function PrimaryAction({ label, icon, onPress, disabled = false, accessibilityLabel }: { label: string; icon: IconName; onPress: () => void; disabled?: boolean; accessibilityLabel?: string }) {
  const colors = useThemeColors()
  const [focused, setFocused] = useState(false)
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={({ pressed }) => [styles.action, { backgroundColor: colors.accent, opacity: disabled ? opacity.disabled : pressed ? opacity.pressed : 1 }, focused && uiStyles.focusRing]}><AppIcon name={icon} small tint={colors.accentInk} /><AppText tone="label" style={{ color: colors.accentInk, flexShrink: 1, textAlign: 'center' }}>{label}</AppText></Pressable>
}

const styles = StyleSheet.create({
  topAligned: { alignItems: 'flex-start' },
  workflowHero: { padding: space.md, borderRadius: radius.xl, gap: space.md },
  actionCard: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, minHeight: size.controlLarge },
  masthead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  welcome: { paddingVertical: space.lg, gap: space.lg }, welcomeText: { textAlign: 'center' }, welcomeCopy: { gap: space.xs, paddingHorizontal: space.md },
  welcomeArt: { height: size.coverPoster, alignItems: 'center', justifyContent: 'center', direction: 'ltr' },
  welcomeBack: { position: 'absolute', opacity: opacity.muted, transform: [{ translateX: -size.coverLarge * 0.72 }, { rotate: '-10deg' }, { scale: 0.86 }] },
  welcomeSide: { position: 'absolute', opacity: opacity.muted, transform: [{ translateX: size.coverLarge * 0.72 }, { rotate: '10deg' }, { scale: 0.86 }] },
  brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexShrink: 0, direction: 'ltr' },
  offline: { flexDirection: 'row', alignItems: 'center', gap: space.xs }, dot: { width: space.xs, height: space.xs, borderRadius: radius.round },
  hero: { padding: space.md, gap: space.md, borderRadius: radius.xl, overflow: 'hidden' }, backdrop: { width: '100%', height: '100%' },
  heroBody: { flexDirection: 'row', alignItems: 'center', gap: space.md }, stacked: { flexDirection: 'column', alignItems: 'flex-start' },
  heroCopy: { flex: 1, minWidth: 0, gap: space.xxs }, heroCopyStacked: { flex: 0, width: '100%' },
  heroAccessory: { alignSelf: 'flex-start', marginTop: -space.xs, marginEnd: -space.xs },
  toolGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: space.sm },
  tool: { borderRadius: radius.xl, padding: space.md, gap: space.sm, minHeight: size.coverLarge }, toolCopy: { gap: space.xxs },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, borderRadius: radius.md, minHeight: size.control, paddingHorizontal: space.md, paddingVertical: space.sm },
})
