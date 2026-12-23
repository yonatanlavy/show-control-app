import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { color, space } from '../design'
import type { AudioCue, MediaAsset, Show, ShowSet, TransportMode } from '../domain'
import { useI18n, type MessageKey } from '../i18n'
import { AppText, Badge, uiStyles } from './primitives'
import { MetricGrid } from './MetricGrid'
import { sourceClock } from './timing'

/** A song's own colour tag. It names a fixed hue, so it never follows the theme accent. */
export const tagInk = { red: color.danger, yellow: color.warning, green: color.success, blue: color.accent, purple: color.purpleAccent, orange: color.tagOrange } as const

export function playableDuration(cue: AudioCue, asset?: MediaAsset) {
  return Math.max(0, (cue.trimOutMs ?? asset?.durationMs ?? 0) - cue.trimInMs) / (cue.playbackRate ?? 1)
}
export function playlistOverview(show: Show, set: ShowSet) {
  const cues = set.cueOrder.map((id) => show.cues[id])
  const measurable = cues.every((cue) => cue?.type === 'audio' && show.media[cue.mediaAssetId])
  return { cues: cues.length, hits: set.hitCueIds.length, audioMs: measurable ? cues.reduce((total, cue) => total + (cue?.type === 'audio' ? playableDuration(cue, show.media[cue.mediaAssetId]) : 0), 0) : null, loops: cues.some((cue) => cue?.type === 'audio' && cue.endBehavior === 'loop') }
}
export function PlaylistSummary({ show, set }: { show: Show; set: ShowSet }) {
  const { t, locale } = useI18n(); const overview = playlistOverview(show, set)
  return <View style={uiStyles.gap}><MetricGrid items={[
    { label: t('practice.songs'), value: overview.cues.toLocaleString(locale) },
    { label: t('refine.audioPass'), value: overview.audioMs === null ? t('common.notMeasured') : sourceClock(overview.audioMs), neutral: overview.audioMs !== null },
    { label: t('run.hits'), value: overview.hits.toLocaleString(locale) },
  ]} />{overview.loops ? <AppText tone="caption" muted>{t('refine.loopTiming')}</AppText> : null}</View>
}
/** `transition` names what the end of the song does, where no line between songs already says it. */
export function SongMetadata({ cue, asset, transportMode, leading, transition }: { leading?: ReactNode; cue: AudioCue; asset?: MediaAsset | undefined; transportMode?: TransportMode | undefined; transition?: string | undefined }) {
  const { t } = useI18n()
  const flags: MessageKey[] = []
  if (cue.endBehavior === 'loop') flags.push('builder.loop')
  if (transportMode !== 'oms' && cue.endBehavior === 'autoFollow') flags.push('use.editor.legacyAutoEnd')
  if (cue.trimInMs > 0 || (cue.trimOutMs !== undefined && cue.trimOutMs < (asset?.durationMs ?? cue.trimOutMs))) flags.push('refine.trim')
  if (cue.preWaitMs > 0) flags.push('refine.delay')
  if (cue.visualAssetId) flags.push('refine.visual')
  return flags.length || leading || transition ? <View style={styles.flags}>{leading}{transition ? <Badge label={transition} tone="accent" /> : null}{flags.map((key) => <Badge key={key} label={t(key)} />)}</View> : null
}
const styles = StyleSheet.create({ flags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.xs, paddingTop: space.xxs } })
