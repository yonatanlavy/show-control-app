import { type ReactNode, useState } from 'react'
import { Animated, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { font, opacity, radius, size, space, useThemeColors } from '../design'
import { type Show } from '../domain'
import { useI18n } from '../i18n'
import { AppIcon, type IconName } from './icons'
import { usePressScale } from './motion'
import { AppText, Button, CoverTile, LeadIcon, uiStyles, useFocusRing } from './primitives'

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
export function BrandMark() {
  const colors = useThemeColors(); const unit = size.iconTile
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.brand, { width: unit, height: unit, gap: unit / 12, borderRadius: radius.sm, backgroundColor: colors.accentSurface }]}>{[0.34, 0.62, 0.46].map((level, index) => <View key={level} style={{ width: unit / 9, height: unit * level, backgroundColor: index === 1 ? colors.text : colors.accent, borderRadius: radius.round }} />)}</View>
}

export function StudioMasthead() {
  const { t } = useI18n(); const colors = useThemeColors()
  return <View style={styles.masthead}><View style={[uiStyles.row, { flexShrink: 1 }]}><BrandMark /><AppText tone="label" numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }}>{t('common.appName')}</AppText></View><View style={styles.offline}><View accessible={false} style={[styles.dot, { backgroundColor: colors.success }]} /><AppText tone="caption" muted>{t('library.offline')}</AppText></View></View>
}

export function SectionLabel({ title, trailing }: { title: string; trailing?: ReactNode }) {
  return <View style={uiStyles.row}><AppText accessibilityRole="header" tone="heading" style={uiStyles.grow}>{title}</AppText>{trailing}</View>
}

/** Which show or playlist this screen is about: its cover and its name, straight on the page. */
export function ScreenIdentity({ title, subtitle, artworkUri, children }: { title: string; subtitle?: string | undefined; artworkUri?: string | undefined; children?: ReactNode }) {
  return <View style={[uiStyles.row, styles.identity]}><CoverTile title={title} uri={artworkUri} /><View style={[uiStyles.grow, styles.toolCopy]}><AppText tone="heading" numberOfLines={2}>{title}</AppText>{subtitle ? <AppText tone="caption" muted>{subtitle}</AppText> : null}{children}</View></View>
}

/** Shared preparation introduction. Reading content grows; live controls never use it. */
export function WorkflowHero({ title, body, icon, eyebrow, children }: { title: string; body?: string; icon: IconName; eyebrow?: string; children?: ReactNode }) {
  return <View style={styles.workflowHero}><View style={[uiStyles.row, styles.topAligned]}><LeadIcon icon={icon} /><View style={[uiStyles.grow, styles.toolCopy]}>{eyebrow ? <AppText tone="eyebrow" muted>{eyebrow}</AppText> : null}<AppText tone="label" accessibilityRole="header">{title}</AppText>{body ? <AppText tone="caption" muted>{body}</AppText> : null}</View></View>{children}</View>
}

/** One named task with a full-size target, a readable explanation and focus state. */
export function ActionCard({ title, detail, icon, onPress, disabled = false }: { title: string; detail?: string; icon: IconName; onPress: () => void; disabled?: boolean }) {
  const colors = useThemeColors(); const { isRTL } = useI18n(); const [focused, setFocused] = useState(false)
  return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={detail} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={({ pressed }) => [styles.actionCard, { backgroundColor: pressed ? colors.surfacePressed : colors.surfaceRaised, opacity: disabled ? opacity.disabled : 1 }, focused && uiStyles.focusRing]}><LeadIcon icon={icon} /><View style={[uiStyles.grow, styles.toolCopy]}><AppText tone="label">{title}</AppText>{detail ? <AppText tone="caption" muted>{detail}</AppText> : null}</View><AppIcon name="chevron" small rtl={isRTL} tint={colors.textSubtle} /></Pressable>
}

/** The first thing a new performer sees: what the app is for, in one line, and the one key that starts it. */
export function StudioWelcome({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  // On a short screen the art steps back, so the words and the next step are in view without scrolling.
  const short = useWindowDimensions().height < size.contentMax
  return <View style={[styles.welcome, short && styles.welcomeShort]}><View accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.welcomeArt, short && styles.welcomeArtShort]}><View style={styles.welcomeBack}><CoverTile title="stage left" large /></View><View style={styles.welcomeSide}><CoverTile title="stage right" large /></View><View style={styles.welcomeFront}><CoverTile title="centre stage" large /></View></View><View style={styles.welcomeCopy}><AppText tone="display" accessibilityRole="header" style={styles.welcomeText}>{title}</AppText><AppText muted style={styles.welcomeText}>{body}</AppText></View>{action}</View>
}

/** Nothing here yet: what will be here, how to start, and no box around it. */
export function EmptyState({ title, body, children }: { title: string; body?: string; children?: ReactNode }) {
  return <View style={styles.empty}><View style={styles.emptyCopy}><AppText tone="heading" accessibilityRole="header" style={styles.welcomeText}>{title}</AppText>{body ? <AppText muted style={styles.welcomeText}>{body}</AppText> : null}</View>{children}</View>
}

/** The current show: its cover across the whole width, its name, and the way in. */
export function ShowHero({ title, eyebrow, subtitle, artworkUri, action, accessory, children }: { title: string; eyebrow: string; subtitle?: readonly string[]; artworkUri?: string | undefined; action?: ReactNode; accessory?: ReactNode; children?: ReactNode }) {
  const colors = useThemeColors(); const short = useWindowDimensions().height < size.contentMax
  return <View style={[styles.hero, { backgroundColor: colors.surface }]}><View style={short && styles.heroBandShort}><CoverTile title={title} uri={artworkUri} band /></View><View style={styles.heroBody}>
    <View style={styles.heroHeading}><View style={styles.heroCopy}><AppText tone="eyebrow" muted>{eyebrow}</AppText><AppText tone="title" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8} accessibilityRole="header">{title}</AppText>{subtitle?.length ? <AppText tone="caption" muted>{subtitle.join(' · ')}</AppText> : null}</View>{accessory ? <View style={styles.heroAccessory}>{accessory}</View> : null}</View>
    {children}{action}</View></View>
}

export interface ToolItem { readonly id: string; readonly title: string; readonly detail?: string; readonly icon: IconName; readonly onPress: () => void; readonly disabled?: boolean }
export function ToolGrid({ items }: { items: readonly ToolItem[] }) {
  const viewport = useWindowDimensions(); const stacked = viewport.width < size.control * 7 || viewport.fontScale > font.scale.stageMax
  return <View style={styles.toolGrid}>{items.map((item) => <ToolTile key={item.id} item={item} stacked={stacked} />)}</View>
}
function ToolTile({ item, stacked }: { item: ToolItem; stacked: boolean }) {
  const colors = useThemeColors(); const { focused, focusHandlers } = useFocusRing(); const { pressStyle, onPressIn, onPressOut } = usePressScale()
  return <Animated.View style={[stacked ? styles.toolFull : styles.toolHalf, pressStyle]}><Pressable accessibilityRole="button" accessibilityLabel={item.title} accessibilityHint={item.detail} accessibilityState={{ disabled: Boolean(item.disabled) }} disabled={item.disabled} onPress={item.onPress} onPressIn={onPressIn} onPressOut={onPressOut} {...focusHandlers} style={({ pressed }) => [styles.tool, stacked && styles.toolRow, { backgroundColor: pressed ? colors.surfacePressed : colors.surface, opacity: item.disabled ? opacity.disabled : 1 }, focused && uiStyles.focusRing]}><AppIcon name={item.icon} tint={colors.text} /><View style={[styles.toolCopy, stacked && uiStyles.grow]}><AppText tone="label" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.9}>{item.title}</AppText>{item.detail ? <AppText tone="caption" muted>{item.detail}</AppText> : null}</View></Pressable></Animated.View>
}

/** The one light key of a preparation screen, with a mark. */
export function PrimaryAction({ label, icon, onPress, disabled = false, accessibilityLabel }: { label: string; icon: IconName; onPress: () => void; disabled?: boolean; accessibilityLabel?: string }) {
  return <Button label={label} icon={icon} variant="primary" onPress={onPress} disabled={disabled} accessibilityLabel={accessibilityLabel ?? label} />
}

const styles = StyleSheet.create({
  topAligned: { alignItems: 'flex-start' },
  workflowHero: { gap: space.md }, identity: { gap: space.md },
  actionCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderCurve: 'continuous', minHeight: size.controlLarge },
  masthead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  welcome: { paddingTop: space.xl, paddingBottom: space.lg, gap: space.xl }, welcomeText: { textAlign: 'center' }, welcomeCopy: { gap: space.sm, paddingHorizontal: space.xs },
  welcomeArt: { height: size.coverPoster, alignItems: 'center', justifyContent: 'center', direction: 'ltr' },
  welcomeShort: { paddingTop: 0, paddingBottom: 0, gap: space.md }, welcomeArtShort: { height: size.coverLarge + space.md },
  // Three covers under one light: the outer two lean away and sit further back.
  welcomeFront: { transform: [{ scale: 1.5 }] },
  welcomeBack: { position: 'absolute', opacity: opacity.muted, transform: [{ translateX: -size.coverLarge * 0.92 }, { rotate: '-8deg' }] },
  welcomeSide: { position: 'absolute', opacity: opacity.muted, transform: [{ translateX: size.coverLarge * 0.92 }, { rotate: '8deg' }] },
  empty: { paddingVertical: space.xl, gap: space.lg }, emptyCopy: { gap: space.xs, paddingHorizontal: space.md },
  brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexShrink: 0, direction: 'ltr' },
  offline: { flexDirection: 'row', alignItems: 'center', gap: space.xs }, dot: { width: size.dot, height: size.dot, borderRadius: radius.round },
  hero: { borderRadius: radius.xl, borderCurve: 'continuous', overflow: 'hidden' },
  // The middle of the same band: on a short screen the other shows matter more than a taller picture.
  heroBandShort: { height: size.coverMedium, overflow: 'hidden', justifyContent: 'center' },
  heroBody: { padding: space.gutter, gap: space.md },
  heroHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  heroCopy: { flex: 1, minWidth: 0, gap: space.xxs },
  heroAccessory: { marginTop: -space.xs, marginEnd: -space.xs },
  toolGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }, toolHalf: { flexGrow: 1, flexBasis: '45%' }, toolFull: { width: '100%' },
  tool: { flexGrow: 1, borderRadius: radius.lg, borderCurve: 'continuous', padding: space.md, gap: space.lg, minHeight: size.go, justifyContent: 'space-between' }, toolRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.controlLarge }, toolCopy: { gap: space.xxs },
})
