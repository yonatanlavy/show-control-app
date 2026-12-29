import { StyleSheet, View } from 'react-native'
import { font, size, space, useThemeColors } from '../design'
import { useI18n } from '../i18n'
import { playbackReadout, type PlaybackReadout } from '../runtime/playback-readout'
import type { ShowSessionState } from '../runtime/show-session'
import { useApp } from './AppProvider'
import { CueTitle } from './CueTitle'
import { AppText, Progress, uiStyles } from './primitives'
import { StageCover } from './StageCover'
import { useInsideLine, useOutlookLine, useRunCopy } from './run-copy'
import { useSessionClock } from './use-session-clock'

/** Remaining time rounds up so a cue with 400 ms left never reads 00:00 and a fresh 3:00 cue reads 03:00. */
export function formatTime(milliseconds: number | null, rounding: 'floor' | 'ceil' = 'floor') { if (milliseconds === null || !Number.isFinite(milliseconds)) return null; const seconds = Math.max(0, Math[rounding](milliseconds / 1000)); return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}` }

export type ClockSize = 'clock' | 'clockSmall' | 'time'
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
export function stageClock({ height, width, figures, fontScale = 1, rest = deckRest }: { height: number; width: number; figures: number; fontScale?: number; /** The room that everything else on the deck takes. */ rest?: Record<ClockSize, number> }): ClockSize {
  const larger = (Math.min(Math.max(fontScale, 1), font.scale.stageMax) - 1) * font.lineHeight.caption * 4
  return (['clock', 'clockSmall'] as const).find((name) =>
    height >= rest[name] + larger + font.lineHeight[name] + font.lineHeight.caption &&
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
export function SongClock({ timing, loop, clock, ending = false, dim = false, bare = false, quiet = false }: { timing: PlaybackReadout; loop: boolean; clock: ClockSize; ending?: boolean; /** Blackout: the time left alone, at a low light. */ dim?: boolean; /** Simple mode: the time left and the line. The line already says how much was heard. */ bare?: boolean; /** Nothing plays, so the clock waits at half light. */ quiet?: boolean }) {
  const { t } = useI18n(); const colors = useThemeColors(); const line = clock === 'time'; const known = timing.kind !== 'unknown'
  const elapsed = formatTime(timing.elapsedMs) ?? t('common.notMeasured'); const remaining = formatTime(timing.remainingMs, 'ceil') ?? t('common.notMeasured')
  const whole = timing.elapsedMs === null || timing.remainingMs === null ? null : formatTime(timing.elapsedMs + timing.remainingMs, 'ceil')
  const elapsedLabel = t(loop ? 'run.loopPosition' : 'run.elapsed'); const remainingLabel = t(loop ? 'run.loopRemaining' : 'run.remaining')
  const elapsedClock = <View accessible accessibilityLabel={elapsedLabel} accessibilityValue={{ text: elapsed }} style={line && uiStyles.grow}><AppText tone="caption" {...small} muted style={uiStyles.figures}>{known ? elapsed : '—'}</AppText></View>
  // The whole length closes the line for the eye. Elapsed and remaining already say it to a screen reader.
  const wholeClock = <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={line && uiStyles.grow}><AppText tone="caption" {...small} muted style={[uiStyles.figures, styles.whole]}>{whole ?? '—'}</AppText></View>
  const progress = <Progress stage value={timing.fraction} accessibilityText={t('common.notMeasured')} direction="ltr" />
  const remainingClock = <View accessible accessibilityLabel={remainingLabel} accessibilityValue={{ text: remaining }} style={line || dim || bare ? undefined : styles.clockRoom}>
    <AppText tone="time" maxFontSizeMultiplier={font.scale.goMax} numberOfLines={1} style={[styles.clock, clockType[clock], ending && { color: colors.warning }, quiet && { color: colors.textMuted }, (dim || !known) && { color: colors.textSubtle }]}>{known ? line ? `−${remaining}` : remaining : '—'}</AppText>
    {line || dim ? null : <AppText tone="caption" {...small} muted style={styles.centered}>{remainingLabel}</AppText>}
  </View>
  if (dim) return remainingClock
  if (bare && !line) return <View style={styles.bareClock}>{remainingClock}{progress}</View>
  // Clocks follow the unmirrored progress line: elapsed sits at its origin in every language.
  return line ? <View style={styles.lineClocks}><View style={[uiStyles.row, styles.unmirrored]}>{elapsedClock}{remainingClock}{wholeClock}</View>{progress}</View>
    : <>{remainingClock}<View style={styles.lineClocks}>{progress}<View style={[uiStyles.row, styles.unmirrored, styles.ends]}>{elapsedClock}{wholeClock}</View></View></>
}

/** The clock of the song on stage. It and the countdown below are the only things that redraw while a song simply plays. */
export function RunningClock({ loop, clock, dim = false, bare = false, quiet = false }: { loop: boolean; clock: ClockSize; dim?: boolean; bare?: boolean; quiet?: boolean }) {
  const run = useSessionClock(); const timing = playbackReadout(run)
  return <SongClock timing={timing} loop={loop} clock={clock} dim={dim} bare={bare} quiet={quiet} ending={isEnding({ phase: run.phase, loop, elapsedMs: timing.elapsedMs, remainingMs: timing.remainingMs })} />
}

/** What the end of this song does, with its countdown when the next song starts by itself. */
export function Outlook() {
  const colors = useThemeColors(); const { text, automatic } = useOutlookLine(useSessionClock())
  return <AppText testID="run-outlook" tone="caption" {...small} adjustsFontSizeToFit style={[styles.captionLine, { color: automatic ? colors.accent : colors.textMuted }]}>{text}</AppText>
}

/** The song of a combined one that is on now, beside its place in the show. */
export function InsideLine() {
  const line = useInsideLine(useSessionClock())
  return line ? <AppText testID="run-inside" tone="caption" {...small} muted style={uiStyles.grow}>{line}</AppText> : null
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
  const loop = cue?.type === 'audio' && cue.endBehavior === 'loop'
  const copy = useRunCopy(session)
  // The end of the show is one line. The clock and the next song have nothing left to say.
  if (finished) return <View style={[styles.deck, styles.over]}><AppText tone="heading" accessibilityRole="header" maxFontSizeMultiplier={font.scale.stageMax} style={styles.centered}>{t('refine.finished')}</AppText>
    {feedback ? <AppText tone="caption" maxFontSizeMultiplier={font.scale.stageMax} accessibilityLiveRegion="polite" muted style={styles.centered}>{feedback}</AppText> : null}</View>
  // The number stands beside the name already, so the one a file carries is not said twice.
  const title = cue ? runShow ? copy.bareTitle(cue.id) : cue.name : t('common.ready')
  const nextName = names[nextCueId]?.name ?? t('common.complete'); const nextTitle = names[nextCueId] && runShow ? copy.titleOf(nextCueId) : nextName
  // Nothing is playing before the first GO or between songs, so the deck never claims NOW.
  const waiting = !currentCueId && isWaiting(session)
  const deckLabel = t(!waiting ? 'run.now' : ordinal === 1 && !session.resumePoint ? 'live.upFirst' : 'live.readyNow')
  const displayedOrdinal = ordinal || Math.max(cueIndex + 1, 0)
  const figures = whole ? whole.length - 1 : 4; const clock = stageClock({ height, width, fontScale, figures }); const line = clock === 'time'
  // A tall screen has room for a long name in full. The room is the same for a short one, so nothing moves between songs.
  const tall = clock === 'clock' && stageClock({ height: height - font.lineHeight.title, width, fontScale, figures }) === 'clock'
  return <View style={[styles.deck, { gap: clock === 'clock' ? space.sm : line ? space.xxs : space.xs }]}>
    <View style={[uiStyles.row, tall && styles.nowTall]}><StageCover id={cue?.id} nextId={nextCueId} cues={names} order={order} assets={runShow?.visualAssets ?? show?.visualAssets} title={title} small={line} /><View style={uiStyles.grow}>
      <View style={uiStyles.row}><AppText tone="eyebrow" {...small} style={{ color: !waiting ? colors.accent : colors.textMuted }}>{deckLabel}</AppText><AppText tone="caption" {...small} muted accessibilityLabel={`${displayedOrdinal} / ${order.length}`} style={uiStyles.figures}>{`\u2066${displayedOrdinal} / ${order.length}\u2069`}</AppText><InsideLine /></View>
      <CueTitle name={title} compact={!tall} style={tall ? styles.nowNameTall : styles.nowName} />
    </View></View>
    <RunningClock loop={loop} clock={clock} />
    <View style={[styles.next, { borderTopColor: colors.borderSubtle, paddingTop: line ? space.xs : space.sm }]}>
      {/* A hint takes the whole line: "NEXT" in front of it would read as part of the sentence. */}
      {feedback ? null : <AppText tone="eyebrow" {...small} muted>{t('run.next')}</AppText>}
      {feedback ? <AppText tone="caption" maxFontSizeMultiplier={font.scale.stageMax} numberOfLines={2} adjustsFontSizeToFit accessibilityLabel={`${t('run.next')}: ${nextName}. ${feedback}`} accessibilityLiveRegion="polite" style={[uiStyles.grow, line ? styles.nextLine : styles.next2, { color: colors.warning }]}>{feedback}</AppText>
        // The name and what the end of this song does. Both lines keep their height, so nothing moves when the text changes.
        : <View style={[uiStyles.grow, line ? styles.nextLine : styles.next2]}><AppText tone={line ? 'caption' : 'label'} {...small} adjustsFontSizeToFit accessibilityLabel={nextName} style={line ? styles.captionLine : styles.nextName}>{nextTitle}</AppText>
          <Outlook /></View>}
    </View>
  </View>
}

export const isWaiting = (session: ShowSessionState) => ['ready', 'stopped'].includes(session.phase) || session.phase === 'fading' && session.snapshot?.transportMode === 'oms'

const styles = StyleSheet.create({
  deck: { flex: 1, minHeight: 0, overflow: 'hidden' }, over: { justifyContent: 'center', gap: space.xs },
  nowName: { height: font.lineHeight.title }, nowNameTall: { minHeight: font.lineHeight.title, maxHeight: font.lineHeight.title * 2 }, nowTall: { height: font.lineHeight.title * 2 + font.lineHeight.caption },
  clockRoom: { flexGrow: 1, flexShrink: 1, minHeight: 0, justifyContent: 'center' },
  clock: { textAlign: 'center' },
  centered: { textAlign: 'center' },
  whole: { textAlign: 'right' },
  lineClocks: { gap: space.xs }, bareClock: { gap: space.md },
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
