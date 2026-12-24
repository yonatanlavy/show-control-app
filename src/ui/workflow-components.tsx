import { type PropsWithChildren, type ReactNode, useRef, useState } from 'react'
import { type AccessibilityActionEvent, Animated, type GestureResponderEvent, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { font, opacity, radius, size, space, useThemeColors } from '../design'
import { useI18n } from '../i18n'
import { AppIcon } from './icons'
import { AppText, Button, Field, IconButton, SectionCard, Surface, uiStyles, useFocusRing } from './primitives'
import type { IconName } from './icons'
import { isolateName } from './CueTitle'
import { useSheetMotion } from './motion'
import { useMounted } from './navigation'
import { holdMs } from './reorder'
import { checkedName, validLibraryName } from '../library/names'

export function CollectionRow({ title, subtitle, hint = subtitle, indicator = 'chevron', leading, children, action, label = title, onPress, disabled = false, selected = false, last = false, numbered = false, slim = false, onHold, onMoveUp, onMoveDown }: PropsWithChildren<{ title: string; subtitle?: string | undefined; hint?: string | undefined; /** `none` for a list where a tap only marks a row. */ indicator?: 'chevron' | 'play' | 'none'; leading?: ReactNode; action?: ReactNode; label?: string; onPress: () => void; disabled?: boolean; selected?: boolean; last?: boolean; numbered?: boolean; /** The mark before the name is a number or an icon, not a cover. */ slim?: boolean; /** A finger resting on the row picks it up. */ onHold?: ((event: GestureResponderEvent) => void) | undefined; /** What carrying the row does, for people who listen to the screen. */ onMoveUp?: (() => void) | undefined; onMoveDown?: (() => void) | undefined }>) {
  const colors = useThemeColors(); const { isRTL, t } = useI18n(); const { focused, focusHandlers } = useFocusRing()
  // The hairline starts at the text edge, so artwork columns read as one group.
  const moves = [...(onMoveUp ? [{ name: 'moveUp', label: t('common.moveUp'), run: onMoveUp }] : []), ...(onMoveDown ? [{ name: 'moveDown', label: t('common.moveDown'), run: onMoveDown }] : [])]
  return <View style={styles.collection}><Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress} {...(onHold ? { onLongPress: onHold, delayLongPress: holdMs } : {})} {...(moves.length ? { accessibilityActions: moves.map(({ name, label: action }) => ({ name, label: action })), onAccessibilityAction: (event: AccessibilityActionEvent) => { if (!disabled) moves.find(({ name }) => name === event.nativeEvent.actionName)?.run() } } : {})} {...focusHandlers} style={({ pressed }) => [styles.collectionMain, pressed && { backgroundColor: colors.surfacePressed }, focused && uiStyles.focusRing, disabled && { opacity: opacity.disabled }]}>{leading}<View style={[uiStyles.grow, styles.collectionCopy]}><AppText tone="label" numberOfLines={2}>{isolateName(title, isRTL)}</AppText>{subtitle ? <AppText tone="caption" muted numberOfLines={2}>{subtitle}</AppText> : null}{children}</View>{selected || !action && indicator !== 'none' ? <AppIcon name={selected ? 'check' : indicator === 'none' ? 'chevron' : indicator} small rtl={isRTL && indicator === 'chevron'} tint={selected ? colors.accent : colors.textSubtle} /> : null}</Pressable>{action}{last ? null : <View pointerEvents="none" style={[styles.separator, leading ? numbered ? styles.separatorNumbered : slim ? styles.separatorSlim : styles.separatorInset : undefined, { backgroundColor: colors.borderSubtle }]} />}</View>
}

/** A titled card, or a plain card when hosted inside a Disclosure that already names it. */
export function PanelFrame({ hosted = false, title, icon, children }: PropsWithChildren<{ hosted?: boolean; title: string; icon?: IconName }>) {
  return hosted ? <Surface>{children}</Surface> : <SectionCard title={title} {...(icon ? { icon } : {})}>{children}</SectionCard>
}

/** One native modal, bounded to the viewport. It never overlays an armed Run. */
export function WorkflowDialog({ title, children, onDismiss, dismissDisabled = false }: PropsWithChildren<{ title: string; onDismiss: () => void; dismissDisabled?: boolean }>) {
  const colors = useThemeColors(); const { t, isRTL } = useI18n(); const viewport = useWindowDimensions()
  const { close, handlers, measure, sheetStyle, roomStyle } = useSheetMotion(viewport.height * 0.6, onDismiss, dismissDisabled)
  return <Modal transparent animationType="none" onRequestClose={close} statusBarTranslucent><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modal}><Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }, roomStyle]} /><Pressable accessible={false} importantForAccessibility="no" disabled={dismissDisabled} onPress={close} style={StyleSheet.absoluteFill} />
    <Animated.View onLayout={(event) => measure(event.nativeEvent.layout.height)} style={[styles.dialogFrame, { maxHeight: viewport.height - space.xxl }, sheetStyle]}><SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.dialog, { backgroundColor: colors.surface, direction: isRTL ? 'rtl' : 'ltr' }]} accessibilityViewIsModal>
      <View {...handlers}><View accessible={false} style={[styles.handle, { backgroundColor: colors.border }]} /><View style={[uiStyles.row, styles.dialogHeader]}><AppText tone="heading" accessibilityRole="header" accessibilityLabel={title} numberOfLines={2} maxFontSizeMultiplier={font.scale.stageMax} adjustsFontSizeToFit style={uiStyles.grow}>{title}</AppText><IconButton label={t('common.close')} icon="close" emphasis onPress={close} disabled={dismissDisabled} /></View></View>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.dialogContent}>{children}</ScrollView></SafeAreaView></Animated.View></KeyboardAvoidingView></Modal>
}

export function TextEntryForm({ initialValue, label, confirmLabel, placeholder, onConfirm, onCancel, onValueChange, multiline = false, allowEmpty = false, libraryName = false }: { initialValue: string; label: string; confirmLabel: string; placeholder?: string; onConfirm: (value: string) => Promise<boolean>; onCancel: () => void; onValueChange?: (value: string) => void; multiline?: boolean; allowEmpty?: boolean; libraryName?: boolean }) {
  const { t } = useI18n(); const mounted = useMounted(); const [value, setValue] = useState(initialValue); const [working, setWorking] = useState(false); const [failed, setFailed] = useState(false); const pending = useRef(false)
  const invalidName = libraryName && !validLibraryName(value)
  const submit = async () => {
    if (pending.current || invalidName || !allowEmpty && !value.trim()) return
    pending.current = true; setWorking(true); setFailed(false)
    try { const saved = await onConfirm(libraryName ? checkedName(value) : value.trim()); if (!saved && mounted.current) setFailed(true) }
    catch { if (mounted.current) setFailed(true) }
    finally { pending.current = false; if (mounted.current) setWorking(false) }
  }
  return <View style={uiStyles.gap}><Field label={label} value={value} onChange={(next) => { setValue(next); onValueChange?.(next) }} multiline={multiline} disabled={working} invalid={invalidName} {...(invalidName ? { helper: t('use.library.nameLimit') } : {})} {...(libraryName ? { maxLength: Math.max(1000, initialValue.length) } : { maxLength: multiline ? 8192 : 256 })} {...(placeholder ? { placeholder } : {})} />{failed ? <AppText accessibilityLiveRegion="polite">{t('common.errorHelp')}</AppText> : null}<Button label={confirmLabel} variant="primary" state={working ? 'loading' : 'idle'} disabled={working || invalidName || !allowEmpty && !value.trim()} onPress={() => { void submit() }} /><Button label={t('common.cancel')} variant="ghost" disabled={working} onPress={onCancel} /></View>
}

const styles = StyleSheet.create({
  collection: { flexDirection: 'row', alignItems: 'center' },
  // The pressed fill reaches a little past the cover, so it reads as the whole row.
  collectionMain: { flex: 1, minHeight: size.coverRow + space.md, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs, marginStart: -space.xs, paddingStart: space.xs, borderRadius: radius.md, borderCurve: 'continuous' },
  collectionCopy: { gap: size.iconStroke },
  // One hairline above the edge: the next list cell paints its own background from that edge on.
  separator: { position: 'absolute', bottom: StyleSheet.hairlineWidth, start: 0, end: 0, height: StyleSheet.hairlineWidth }, separatorInset: { start: size.coverRow + space.md }, separatorSlim: { start: size.icon + space.md }, separatorNumbered: { start: size.coverRow + size.icon + space.xs + space.md },
  modal: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', paddingTop: space.xxl },
  dialogFrame: { width: '100%', maxWidth: size.contentMax, flexShrink: 1 },
  // The sheet extends below the frame so its entrance never shows a gap at the screen edge.
  dialog: { width: '100%', borderTopStartRadius: radius.xl, borderTopEndRadius: radius.xl, borderCurve: 'continuous', flexShrink: 1, marginBottom: -space.xxl, paddingBottom: space.xxl },
  handle: { width: space.xl + space.xxs, height: space.xxs, borderRadius: radius.round, alignSelf: 'center', marginTop: space.xs },
  dialogHeader: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xs },
  dialogContent: { paddingHorizontal: space.lg, paddingTop: space.xs, paddingBottom: space.lg, gap: space.sm },
})
