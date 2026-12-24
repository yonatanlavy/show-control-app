import { StyleSheet, View } from 'react-native'
import { font, size, space, useThemeColors } from '../design'
import { useI18n } from '../i18n'
import { playbackReadout, type PlaybackReadout } from '../runtime/playback-readout'
import type { ShowSessionState } from '../runtime/show-session'
import { useApp } from './AppProvider'
import { CueTitle } from './CueTitle'
import { AppText, CoverTile, Progress, uiStyles } from './primitives'
import { useOutlookLine } from './run-copy'
import { useSessionClock } from './use-session-clock'

/** Remaining time rounds up so a cue with 400 ms left never reads 00:00 and a fresh 3:00 cue reads 03:00. */
export function formatTime(milliseconds: number | null, rounding: 'floor' | 'ceil' = 'floor') { if (milliseconds === null || !Number.isFinite(milliseconds)) return null; const seconds = Math.max(0, Math[rounding](milliseconds / 1000)); return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}` }

type ClockSize = 'clock' | 'clockSmall' | 'time'
/** Semibold figures of one width and a narrow colon, as a share of the type size. */
const figureWidth = 0.66
const colonWidth = 0.32
/** Everything on the deck except the clock and its caption. */
const deckRest: Record<ClockSize, number> = {
  clock: size.coverRow + space.sm * 4 + size.trackStage + space.xs + font.lineHeight.caption + font.lineHeight.label + font.lineHeight.body,
  clockSmall: size.coverRow + space.xs * 4 + size.trackStage + space.xs + font.lineHeight.caption * 2 + font.lineHeight.label,
  time: 0,
}

/**
 * The biggest clock the free room can hold whole. The size comes from the room and the number of
 * figures alone, so a long name, a warning or another language never changes it mid-show.
 */
export function stageClock({ height, width, figures, fontScale = 1 }: { height: number; width: number; figures: number; fontScale?: number }): ClockSize {
  const larger = (Math.min(Math.max(fontScale, 1), font.scale.stageMax) - 1) * font.lineHeight.caption * 4
  return (['clock', 'clockSmall'] as const).find((name) =>
    height >= deckRest[name] + larger + font.lineHeight[name] + font.lineHeight.caption &&
    width >= font.size[name] * (figures * figureWidth + colonWidth)) ?? 'time'
}

/** The last seconds of a song that ends turn the clock amber, so the end is seen without reading. */
const endingMs = 10_000
export function isEnding({ phase, loop, elapsedMs, remainingMs }: { phase: ShowSessionState['phase']; loop: boolean; elapsedMs: number | null; remainingMs: number | null }) {
  // A short sound would be amber from its start, which says nothing.
  return phase === 'running' && !loop && elapsedMs !== null && remainingMs !== null && remainingMs <= endingMs && elapsedMs + remainingMs > endingMs * 2
}

const small = { maxFontSizeMultiplier: font.scale.stageMax, numberOfLines: 1 } as const

/** Time left as the one big number, and a line with elapsed and the whole length at its ends. */
export function SongClock({ timing, loop, clock, ending = false }: { timing: PlaybackReadout; loop: boolean; clock: ClockSize; ending?: boolean }) {
  const { t } = useI18n(); const colors = useThemeColors(); const line = clock === 'time'; const known = timing.kind !== 'unknown'
  const elapsed = formatTime(timing.elapsedMs) ?? t('common.notMeasured'); const remaining = formatTime(timing.remainingMs, 'ceil') ?? t('common.notMeasured')
  const whole = timing.elapsedMs === null || timing.remainingMs === null ? null : formatTime(timing.elapsedMs + timing.remainingMs, 'ceil')
  const elapsedLabel = t(loop ? 'run.loopPosition' : 'run.elapsed'); const remainingLabel = t(loop ? 'run.loopRemaining' : 'run.remaining')
  const elapsedClock = <View accessible accessibilityLabel={elapsedLabel} accessibilityValue={{ text: elapsed }} style={line && uiStyles.grow}><AppText tone="caption" {...small} muted style={uiStyles.figures}>{known ? elapsed : '—'}</AppText></View>
  // The whole length closes the line for the eye. Elapsed and remaining already say it to a screen reader.
  const wholeClock = <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={line && uiStyles.grow}><AppText tone="caption" {...small} muted style={[uiStyles.figures, styles.whole]}>{whole ?? '—'}</AppText></View>
  const progress = <Progress stage value={timing.fraction} accessibilityText={t('common.notMeasured')} direction="ltr" />
  const remainingClock = <View accessible accessibilityLabel={remainingLabel} accessibilityValue={{ text: remaining }} style={line ? undefined : styles.clockRoom}>
    <AppText tone="time" maxFontSizeMultiplier={font.scale.goMax} numberOfLines={1} style={[styles.clock, clockType[clock], ending && { color: colors.warning }, !known && { color: colors.textSubtle }]}>{known ? line ? `−${remaining}` : remaining : '—'}</AppText>
    {line ? null : <AppText tone="caption" {...small} muted style={styles.centered}>{remainingLabel}</AppText>}
  </View>
  // Clocks follow the unmirrored progress line: elapsed sits at its origin in every language.
  return line ? <View style={styles.lineClocks}><View style={[uiStyles.row, styles.unmirrored]}>{elapsedClock}{remainingClock}{wholeClock}</View>{progress}</View>
    : <>{remainingClock}<View style={styles.lineClocks}>{progress}<View style={[uiStyles.row, styles.unmirrored, styles.ends]}>{elapsedClock}{wholeClock}</View></View></>
}

/** The clock of the song on stage. It and the countdown below are the only things that redraw while a song simply plays. */
export function RunningClock({ loop, clock }: { loop: boolean; clock: ClockSize }) {
  const run = useSessionClock(); const timing = playbackReadout(run)
  return <SongClock timing={timing} loop={loop} clock={clock} ending={isEnding({ phase: run.phase, loop, elapsedMs: timing.elapsedMs, remainingMs: timing.remainingMs })} />
}

/** What the end of this song does, with its countdown when the next song starts by itself. */
function Outlook() {
  const colors = useThemeColors(); const { text, automatic } = useOutlookLine(useSessionClock())
  return <AppText testID="run-outlook" tone="caption" {...small} adjustsFontSizeToFit style={[styles.captionLine, { color: automatic ? colors.accent : colors.textMuted }]}>{text}</AppText>
}

/**
 * What is happening, how long is left and what comes next, straight on the dark room.
 * The song and the next line keep their heights, so nothing moves when their words change.
 */
export function CueDeck({ height, width, fontScale = 1, feedback, finished = false }: { height: number; width: number; fontScale?: number; feedback?: string | undefined; finished?: boolean }) {
  const { t } = useI18n(); const colors = useThemeColors(); const { show, set, cueIndex, currentCueId, nextCueId, session } = useApp()
  const runShow = session.snapshot; const names = runShow?.cues ?? show?.cues ?? {}
  const order = runShow?.cueOrder ?? set?.cueOrder ?? []; const ordinal = order.indexOf(currentCueId || session.selectedCueId || '') + 1
  const { elapsedMs, remainingMs } = playbackReadout(session)
  const cue = names[currentCueId] ?? names[session.selectedCueId]
  // The whole length, so the clock never changes its size as the song runs out.
  const whole = elapsedMs === null || remainingMs === null ? null : formatTime(elapsedMs + remainingMs, 'ceil')
  const artworkId = cue?.type === 'audio' ? cue.artworkAssetId : undefined
  const artwork = artworkId ? (runShow?.visualAssets ?? show?.visualAssets)?.[artworkId] : undefined
  const loop = cue?.type === 'audio' && cue.endBehavior === 'loop'
  const title = finished ? t('common.complete') : cue?.name ?? t('common.ready')
  const nextName = names[nextCueId]?.name ?? t('common.complete')
  // Nothing is playing before the first GO or between songs, so the deck never claims NOW.
  const waiting = !finished && !currentCueId && isWaiting(session)
  const live = !finished && !waiting
  const deckLabel = t(!waiting ? 'run.now' : ordinal === 1 && !session.resumePoint ? 'live.upFirst' : 'live.readyNow')
  const displayedOrdinal = finished ? order.length : ordinal || Math.max(cueIndex + 1, 0)
  const artworkUri = artwork?.kind === 'image' ? artwork.localUri : undefined
  const clock = stageClock({ height, width, fontScale, figures: whole ? whole.length - 1 : 4 }); const line = clock === 'time'
  return <View style={[styles.deck, { gap: clock === 'clock' ? space.sm : line ? space.xxs : space.xs }]}>
    <View style={uiStyles.row}><CoverTile title={title} uri={artworkUri} small={line} /><View style={uiStyles.grow}>
      <View style={uiStyles.row}><AppText tone="eyebrow" {...small} style={{ color: live ? colors.accent : colors.textMuted }}>{deckLabel}</AppText><AppText tone="caption" {...small} muted accessibilityLabel={`${displayedOrdinal} / ${order.length}`} style={uiStyles.figures}>{`\u2066${displayedOrdinal} / ${order.length}\u2069`}</AppText></View>
      <CueTitle name={title} compact style={styles.nowName} />
    </View></View>
    <RunningClock loop={loop} clock={clock} />
    <View style={[styles.next, { borderTopColor: colors.borderSubtle, paddingTop: line ? space.xs : space.sm }]}>
      <AppText tone="eyebrow" {...small} muted>{t('run.next')}</AppText>
      {feedback ? <AppText tone="caption" maxFontSizeMultiplier={font.scale.stageMax} numberOfLines={2} adjustsFontSizeToFit accessibilityLabel={`${t('run.next')}: ${nextName}. ${feedback}`} accessibilityLiveRegion="polite" style={[uiStyles.grow, line ? styles.nextLine : styles.next2, { color: colors.warning }]}>{feedback}</AppText>
        // The name and what the end of this song does. Both lines keep their height, so nothing moves when the text changes.
        : <View style={[uiStyles.grow, line ? styles.nextLine : styles.next2]}><AppText tone={line ? 'caption' : 'label'} {...small} adjustsFontSizeToFit accessibilityLabel={nextName} style={line ? styles.captionLine : styles.nextName}>{nextName}</AppText>
          <Outlook /></View>}
    </View>
  </View>
}

const isWaiting = (session: ShowSessionState) => ['ready', 'stopped'].includes(session.phase) || session.phase === 'fading' && session.snapshot?.transportMode === 'oms'

const styles = StyleSheet.create({
  deck: { flex: 1, minHeight: 0, overflow: 'hidden' },
  nowName: { height: font.lineHeight.title },
  clockRoom: { flexGrow: 1, flexShrink: 1, minHeight: 0, justifyContent: 'center' },
  clock: { textAlign: 'center' },
  centered: { textAlign: 'center' },
  whole: { textAlign: 'right' },
  lineClocks: { gap: space.xs },
  unmirrored: { direction: 'ltr' },
  ends: { justifyContent: 'space-between' },
  next: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  next2: { height: font.lineHeight.label + font.lineHeight.caption }, nextLine: { height: font.lineHeight.caption * 2 },
  nextName: { height: font.lineHeight.label }, captionLine: { height: font.lineHeight.caption },
})
const clockType = StyleSheet.create({
  clock: { fontSize: font.size.clock, lineHeight: font.lineHeight.clock, letterSpacing: font.tracking.clock },
  clockSmall: { fontSize: font.size.clockSmall, lineHeight: font.lineHeight.clockSmall, letterSpacing: font.tracking.clockSmall },
  time: {},
})
