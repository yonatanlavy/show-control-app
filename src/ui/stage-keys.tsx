import { type ReactNode, useLayoutEffect, useRef } from 'react'
import { StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { font, size, space } from '../design'
import { useI18n } from '../i18n'
import { haptics } from './haptics'
import { AppText, Button, uiStyles } from './primitives'
import type { useRunCopy } from './run-copy'

/** Everything below the song at its full size. The show and its rehearsal share it, so the hand learns one place for every key. */
const stageHeight = size.go + size.controlLarge * 2 + font.lineHeight.body + space.sm * 3
export const stageKeysHeight = stageHeight + space.xs + size.controlLarge
const stageHeightCompact = size.goCompact + size.control * 2 + space.xs * 2
export const stageKeysHeightCompact = stageHeightCompact + space.xs + size.control
/** Simple mode has no keys and no line of help between GO and the tools, so GO is taller and the song still gets more room. */
const simpleHeight = size.goTall + size.controlLarge + space.sm
const simpleHeightCompact = size.go + size.control + space.xs
export const simpleKeysHeight = simpleHeight + space.sm + size.controlLarge
export const simpleKeysHeightCompact = simpleHeightCompact + space.xs + size.control

/** Status row, readout, keys and tools at their full sizes. A shorter safe area uses the compact map instead of clipping. */
export const stageStatusHeight = space.xl + space.xs
const regularHeight = space.md * 2 + stageStatusHeight + size.runReadout + space.sm + stageKeysHeight

/** Where the stage and its keys go on this screen: one column, or two halves on a phone held sideways. */
export function useStageLayout() {
  const viewport = useWindowDimensions(); const insets = useSafeAreaInsets()
  const landscape = viewport.width > viewport.height
  const safeHeight = viewport.height - insets.top - insets.bottom
  const compact = landscape || viewport.height < size.contentMax + size.control || safeHeight < regularHeight
  const contentWidth = Math.min(viewport.width - insets.left - insets.right, size.contentMax)
  const contentHeight = safeHeight - (compact ? space.xs : space.md) * 2
  const paneWidth = (contentWidth - space.xs * 2 - space.md) / 2
  return {
    landscape, compact, contentWidth, contentHeight, paneWidth,
    landscapePane: landscape ? { flex: 0, flexBasis: 'auto' as const, width: paneWidth, minWidth: paneWidth, maxWidth: paneWidth } : undefined,
    /** Sideways, more than one row of tools when the height allows it. */
    wraps: (tools: number) => landscape && contentHeight >= size.goCompact + (size.control + space.xs) * (2 + Math.ceil(tools / 2)),
  }
}

/**
 * A key that has just appeared, or just changed what it does, takes no touch yet: the finger was meant for what was there before.
 * `calm` is for a role that a hurried finger may always press, such as Resume right after Pause.
 */
export function useSettled(role: string, calm = false, waitMs = 400): () => boolean {
  const since = useRef(Number.POSITIVE_INFINITY)
  useLayoutEffect(() => { since.current = calm ? Number.NEGATIVE_INFINITY : performance.now() }, [role, calm])
  return () => performance.now() - since.current >= waitMs
}

/**
 * Back and Fade out all above GO, two quiet keys below it, one line of help, and the tools.
 * Every key keeps its place and its height, whatever the words on it are.
 */
export function StageKeys({ copy, fadeMs, go, pair, hint, tools, compact, wrapped = false, dimmed = false, locked, onBack, onFade, style }: {
  copy: ReturnType<typeof useRunCopy>; fadeMs: number; go: ReactNode
  /** The two keys under GO, and one line of help. Simple mode has neither: its deck says what cannot wait. */
  pair?: readonly [ReactNode, ReactNode]; hint?: string; tools: readonly ReactNode[]
  compact: boolean; wrapped?: boolean; dimmed?: boolean; locked: boolean; onBack: () => void; onFade: () => void; style?: ViewStyle | undefined
}) {
  const { t } = useI18n(); const { back } = copy; const simple = !pair
  // "Back to 01" beside song 01 says less than what it does, and 0:00 is a beginning, not a place.
  const backWords = simple && back.sameSong ? { label: back.restart, detail: undefined } : { label: back.label, detail: simple ? back.clock ?? undefined : back.detail }
  const slot = [uiStyles.grow, wrapped ? styles.wrappedSlot : styles.slot]
  return <View style={[styles.pane, simple && !compact && { gap: space.sm }, style]}><View style={[styles.stage, compact && styles.stageCompact, simple && { height: compact ? simpleHeightCompact : simpleHeight }]}>
    <View style={styles.pair}><View style={uiStyles.grow}><Button {...backWords} accessibilityLabel={back.accessibilityLabel} accessibilityHint={back.hint} compact={compact} stageSafe icon="previous" dimmed={dimmed} disabled={locked || !back.available} onPress={() => { onBack(); haptics.stage() }} /></View>
      <View style={uiStyles.grow}><Button label={simple ? t('simple.fade') : t('run.fade', { seconds: copy.duration(fadeMs) })} accessibilityLabel={t('run.fade', { seconds: copy.duration(fadeMs) })} compact={compact} stageSafe variant="danger" dimmed={dimmed} onPress={() => { onFade(); haptics.stage() }} /></View></View>
    {go}
    {pair ? <View style={styles.pair}><View style={uiStyles.grow}>{pair[0]}</View><View style={uiStyles.grow}>{pair[1]}</View></View> : null}
    {compact || simple ? null : <View style={styles.hint}><AppText tone="caption" muted numberOfLines={1} adjustsFontSizeToFit accessibilityLiveRegion="polite">{hint}</AppText></View>}
  </View>
    <View key={wrapped ? 'wrapped-tools' : 'single-row-tools'} style={[styles.tools, wrapped && styles.wrappedTools]}>{tools.map((tool, index) => tool ? <View key={index} style={slot}>{tool}</View> : null)}</View>
  </View>
}

const styles = StyleSheet.create({
  // Keys never mirror: the hand finds them in the same place in every language.
  pane: { minWidth: 0, direction: 'ltr', justifyContent: 'flex-end', gap: space.xs },
  stage: { height: stageHeight, gap: space.sm }, stageCompact: { height: stageHeightCompact, gap: space.xs },
  pair: { flexDirection: 'row', gap: space.sm },
  hint: { height: font.lineHeight.body, justifyContent: 'center' },
  tools: { flexDirection: 'row', flexWrap: 'nowrap', justifyContent: 'space-between', gap: space.xs }, wrappedTools: { flexWrap: 'wrap', gap: space.xs },
  slot: { flex: 1, flexBasis: 0, width: 'auto', minWidth: 0 }, wrappedSlot: { flex: 0, flexBasis: 'auto', width: '48%', minWidth: 0 },
})
