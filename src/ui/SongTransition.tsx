import { type ReactNode, useMemo } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { color, opacity, radius, size, space, useThemeColors } from '../design'
import { DEFAULT_CROSSFADE_MS, transitionAfter, type Show, type ShowSet, type SongTransition } from '../domain'
import { useI18n } from '../i18n'
import { isolateName } from './CueTitle'
import { haptics } from './haptics'
import { AppIcon } from './icons'
import { AppText, uiStyles, useFocusRing, ValueSlider } from './primitives'
import { songNumber } from './run-copy'

type Document = Pick<Show, 'cues'>
type Playlist = Pick<ShowSet, 'cueOrder' | 'transportMode'>

/** The saved transition out of one song, in the same words everywhere. Null when nothing can follow by itself. */
export function useTransitionCopy(show: Document, set: Playlist) {
  const { t, locale } = useI18n()
  const seconds = useMemo(() => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }), [locale])
  const loops = (cueId: string) => { const cue = show.cues[cueId]; return cue?.type === 'audio' && cue.endBehavior === 'loop' }
  const after = (cueId: string) => set.transportMode === 'oms' ? transitionAfter(show.cues, set.cueOrder, cueId) : null
  const nextId = (cueId: string) => set.cueOrder[set.cueOrder.indexOf(cueId) + 1] ?? ''
  const previousId = (cueId: string) => set.cueOrder[set.cueOrder.indexOf(cueId) - 1] ?? ''
  /** What the end of this song does. A looping song never ends, so only GO moves on. */
  const ending = (cueId: string, waiting = t('live.endWaits')) => {
    const transition = after(cueId)
    if (loops(cueId)) return t('use.editor.loopEnd')
    if (transition?.kind === 'crossfade') return t('transition.into', { number: songNumber(set.cueOrder, nextId(cueId)), seconds: seconds.format(transition.ms / 1000) })
    return transition?.kind === 'follow' ? t('transition.straightInto', { number: songNumber(set.cueOrder, nextId(cueId)) }) : waiting
  }
  const starting = (cueId: string) => {
    const from = previousId(cueId); const transition = from ? after(from) : null
    return transition && transition.kind !== 'wait' && !loops(from) ? t('transition.startsAfter', { number: songNumber(set.cueOrder, from) }) : t('use.editor.manualStart')
  }
  return { after, nextId, previousId, loops, ending, starting, seconds }
}

/** The line between two songs. It says what happens there and opens the choice. */
export function TransitionGap({ show, set, cueId, disabled, onPress }: { show: Document; set: Playlist; cueId: string; disabled: boolean; onPress: () => void }) {
  const { t } = useI18n(); const colors = useThemeColors(); const { focused, focusHandlers } = useFocusRing()
  const copy = useTransitionCopy(show, set)
  const transition = copy.after(cueId)
  if (!transition) return null
  const automatic = transition.kind !== 'wait' && !copy.loops(cueId)
  const text = copy.ending(cueId)
  const ink = automatic ? colors.accent : colors.textMuted
  return <Pressable testID={`transition-${cueId}`} accessibilityRole="button" accessibilityLabel={`${t('transition.title', { name: show.cues[cueId]?.name ?? cueId })}: ${text}`} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} {...focusHandlers} style={styles.gap}>{({ pressed }) =>
    <View style={[styles.gapLine, pressed && { backgroundColor: colors.surfacePressed }, focused && [uiStyles.focusRing, styles.innerRing], disabled && { opacity: opacity.disabled }]}>
      <View style={styles.rail}><View style={[styles.line, { backgroundColor: automatic ? colors.accent : colors.border }]} /></View>
      <AppText tone={automatic ? 'eyebrow' : 'caption'} style={{ color: ink, flexShrink: 1 }}>{text}</AppText><AppIcon name="chevron-down" small tint={ink} />
    </View>}</Pressable>
}

/** One answer of a few, with a line that says what it does. */
export function Choice({ label, body, selected, disabled, onPress }: { label: string; body: string; selected: boolean; disabled: boolean; onPress: () => void }) {
  const colors = useThemeColors(); const { focused, focusHandlers } = useFocusRing()
  return <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityHint={body} accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={() => { if (!selected) { onPress(); haptics.selection() } }} {...focusHandlers}
    style={({ pressed }) => [styles.choice, { backgroundColor: selected ? colors.accentSurface : colors.surfaceRaised }, pressed && { backgroundColor: colors.surfacePressed }, focused && uiStyles.focusRing, disabled && { opacity: opacity.disabled }]}>
    <View style={[styles.mark, { borderColor: selected ? colors.accent : colors.borderStrong }]}>{selected ? <View style={[styles.dot, { backgroundColor: colors.accent }]} /> : null}</View>
    <View style={[uiStyles.grow, styles.choiceCopy]}><AppText tone="label">{label}</AppText><AppText tone="caption" muted>{body}</AppText></View>
  </Pressable>
}

/** One choice for the pair. Saving it changes both songs together, so half a crossfade cannot exist. */
export function TransitionPicker({ show, set, cueId, disabled, onChange, duration }: { show: Document; set: Playlist; cueId: string; disabled: boolean; onChange: (transition: SongTransition) => void; duration?: ReactNode }) {
  const { t, isRTL } = useI18n(); const copy = useTransitionCopy(show, set)
  const transition = copy.after(cueId)
  if (!transition) return <AppText muted>{copy.nextId(cueId) ? t('live.endWaits') : t('live.endLast')}</AppText>
  const outgoing = show.cues[cueId]
  // Names only: performers often number their files, and "04 04 Drawing duplication" reads like a mistake.
  const label = (id: string) => isolateName(show.cues[id]?.name ?? id, isRTL)
  const names = { current: label(cueId), next: label(copy.nextId(cueId)) }
  const savedMs = outgoing?.type === 'audio' && outgoing.crossfadeMs ? outgoing.crossfadeMs : DEFAULT_CROSSFADE_MS
  const loops = copy.loops(cueId)
  return <View accessibilityRole="radiogroup" style={styles.choices}>
    {loops ? <AppText tone="caption" muted>{t('refine.loopCrossfade')}</AppText> : null}
    <Choice label={t('transition.wait')} body={t('transition.waitHelp', { next: names.next })} selected={transition.kind === 'wait'} disabled={disabled} onPress={() => onChange({ kind: 'wait' })} />
    {outgoing?.type === 'audio' ? <Choice label={t('transition.crossfade')} body={t('transition.crossfadeHelp', names)} selected={transition.kind === 'crossfade'} disabled={disabled} onPress={() => onChange({ kind: 'crossfade', ms: savedMs })} /> : null}
    {transition.kind === 'crossfade' ? duration ?? <ValueSlider label={t('editor.crossfadeDuration')} value={transition.ms / 1000} min={0.5} max={30} step={0.5} disabled={disabled} formatValue={(value) => `${copy.seconds.format(value)} s`} onChange={(value) => onChange({ kind: 'crossfade', ms: Math.round(value * 1000) })} /> : null}
    <Choice label={t('transition.follow')} body={t('transition.followHelp', names)} selected={transition.kind === 'follow'} disabled={disabled} onPress={() => onChange({ kind: 'follow' })} />
  </View>
}

const styles = StyleSheet.create({
  // A full 48-dp target in 32 dp of list: the list lays its top `md` over the padding of the song above, and stops it before that song's menu key.
  gap: { minHeight: size.control, paddingTop: space.md, marginEnd: size.control },
  gapLine: { flex: 1, minHeight: space.xl, flexDirection: 'row', alignItems: 'center', gap: space.xs, borderRadius: radius.sm },
  // The next song's own background starts right below, so the ring is drawn inside.
  innerRing: { outlineOffset: -space.xxs },
  // Same column as the song numbers: the rail visibly joins one number to the next.
  rail: { width: size.icon, alignSelf: 'stretch', alignItems: 'center', paddingVertical: space.xs }, line: { width: size.iconStroke, flex: 1, borderRadius: radius.round, backgroundColor: color.border },
  choices: { gap: space.xs }, choiceCopy: { gap: size.iconStroke },
  choice: { minHeight: size.controlLarge, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.lg, borderCurve: 'continuous' },
  mark: { width: size.icon, height: size.icon, borderRadius: radius.round, borderWidth: size.iconStroke, alignItems: 'center', justifyContent: 'center' }, dot: { width: space.sm, height: space.sm, borderRadius: radius.round },
})
