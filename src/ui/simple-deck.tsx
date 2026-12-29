import { type ReactNode, useContext } from 'react'
import { StyleSheet, View } from 'react-native'
import { font, opacity, size, space, useThemeColors } from '../design'
import { useI18n } from '../i18n'
import { playbackReadout } from '../runtime/playback-readout'
import { useApp } from './AppProvider'
import { type ClockSize, formatTime, isWaiting, RunningClock, stageClock } from './CueDeck'
import { CoverChoiceContext, drawingOf } from './cover-choice'
import { CueTitle } from './CueTitle'
import { AppText, CoverTile, uiStyles } from './primitives'
import { useInsideLine, useOutlookLine, useRunCopy } from './run-copy'
import { StageCover } from './StageCover'
import { showArtwork } from './studio-components'
import { useSessionClock } from './use-session-clock'

const small = { maxFontSizeMultiplier: font.scale.stageMax, numberOfLines: 1 } as const
/** One line for what happens by itself and one for a warning, or two for a warning alone. The place is kept, so nothing moves when they come. */
const note = font.lineHeight.caption * 2
/** Everything but the clock and its caption, with the song beside a small cover. */
const besideRest: Record<ClockSize, number> = {
  clock: size.coverRow + space.sm * 2 + space.md + size.trackStage + note,
  clockSmall: size.coverRow + space.xs * 2 + space.md + size.trackStage + note,
  time: 0,
}
/** The same with the song under its cover, before the cover itself. */
const underRest = font.lineHeight.caption + font.lineHeight.title * 2 + font.lineHeight.clock + font.lineHeight.caption + size.trackStage + note + space.md * 4 + space.xs

/** The cover takes what the words and the clock leave, or steps beside the name when that is too little. The size comes from the room alone. */
export function stageCover({ height, width, figures, fontScale = 1 }: { height: number; width: number; figures: number; fontScale?: number }): number | null {
  const larger = (Math.min(Math.max(fontScale, 1), font.scale.stageMax) - 1) * font.lineHeight.title * 4
  if (stageClock({ height: Number.POSITIVE_INFINITY, width, figures, fontScale }) !== 'clock') return null
  const room = height - underRest - larger
  return room >= size.coverLarge ? Math.min(size.coverHero, Math.floor(room)) : null
}

/** Only what will happen by itself stays beside a warning. "Waits for GO" is what GO is for. */
function StageNote({ feedback, calm = false }: { feedback?: string | undefined; calm?: boolean }) {
  const colors = useThemeColors(); const run = useSessionClock(); const { text, automatic, loops } = useOutlookLine(run); const inside = useInsideLine(run)
  const outlook = automatic || loops && !feedback
  // A screen reader hears the warning when it comes, not the seconds that count down above it.
  return <View style={styles.note}>
    {outlook ? <AppText testID="run-outlook" tone="eyebrow" {...small} adjustsFontSizeToFit style={[styles.centered, { color: automatic ? colors.accent : colors.textMuted }]}>{text}</AppText> : null}
    {inside && !feedback ? <AppText testID="run-inside" tone="caption" {...small} muted style={styles.centered}>{inside}</AppText> : null}
    <View testID="stage-note" accessibilityLiveRegion="polite">{feedback ? <AppText tone="caption" maxFontSizeMultiplier={font.scale.stageMax} numberOfLines={outlook ? 1 : 2} adjustsFontSizeToFit minimumFontScale={0.72} style={[styles.centered, { color: calm ? colors.textMuted : colors.warning }]}>{feedback}</AppText> : null}</View>
  </View>
}

/** The end of the show: three of its own covers under one light, as on the first page of the app. */
function CurtainCall({ extent }: { extent: number }) {
  const { show, session } = useApp(); const { snapshot } = session
  const chosen = useContext(CoverChoiceContext)
  const cues = (snapshot?.cueOrder ?? []).map((id) => snapshot!.cues[id]!); const front = cues.at(-1); const others = cues.slice(0, -1)
  // The last song in front, and beside it two that look different, so the end never shows the same drawing three times.
  const look = (cue: typeof cues[number]) => cue.type === 'audio' && cue.artworkAssetId || drawingOf(cue.name, chosen); const seen = new Set(front ? [look(front)] : [])
  const different = others.filter((cue) => { const drawn = look(cue); if (seen.has(drawn)) return false; seen.add(drawn); return true })
  const sides = [...different, ...others.filter((cue) => !different.includes(cue))].slice(0, 2)
  const tile = (cue: typeof cues[number] | undefined, tileSize: number) => { const artwork = cue?.type === 'audio' && cue.artworkAssetId ? snapshot?.visualAssets?.[cue.artworkAssetId] : undefined; return <CoverTile title={cue?.name ?? show?.name ?? ''} uri={artwork?.kind === 'image' ? artwork.localUri : undefined} extent={tileSize} /> }
  const back = Math.round(extent * 0.66)
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.fan, { height: extent }]}>
    {sides.length === 2 ? <><View style={[styles.behind, { transform: [{ translateX: -back * 0.92 }, { rotate: '-8deg' }] }]}>{tile(sides[0], back)}</View><View style={[styles.behind, { transform: [{ translateX: back * 0.92 }, { rotate: '8deg' }] }]}>{tile(sides[1], back)}</View></> : null}
    {front ? tile(front, extent) : <CoverTile title={show?.name ?? ''} uri={show ? showArtwork(show) : undefined} extent={extent} />}
  </View>
}

/**
 * The stage in simple mode: which song, how long it still has, and nothing that GO already says.
 * The house lights tell whether something plays: until GO, and in a pause, the cover and the clock wait at half light.
 * What More opens (`tray`) lies over the cover, so the name, the clock and every key stay where they are.
 */
export function SimpleDeck({ height, width, fontScale = 1, feedback, calm = false, finished = false, tray, children }: { height: number; width: number; fontScale?: number; feedback?: string | undefined; /** The words are help, not a warning. */ calm?: boolean; finished?: boolean; tray?: ReactNode; /** What to do once the show is over. */ children?: ReactNode }) {
  const { t, locale } = useI18n(); const colors = useThemeColors(); const { show, set, cueIndex, currentCueId, nextCueId, session } = useApp()
  const { snapshot } = session; const names = snapshot?.cues ?? show?.cues ?? {}; const order = snapshot?.cueOrder ?? set?.cueOrder ?? []
  const copy = useRunCopy(session)
  const cue = names[currentCueId] ?? names[session.selectedCueId]
  const { elapsedMs, remainingMs } = playbackReadout(session)
  const whole = elapsedMs === null || remainingMs === null ? null : formatTime(elapsedMs + remainingMs, 'ceil'); const figures = whole ? whole.length - 1 : 4
  if (finished) {
    const art = Math.min(size.coverHero * 0.8, height - size.go * 2)
    return <View style={[styles.deck, styles.over]}>{tray ? <View style={styles.trayAlone}>{tray}</View> : art >= size.coverMedium ? <CurtainCall extent={art} /> : null}
      <AppText tone="title" accessibilityRole="header" maxFontSizeMultiplier={font.scale.stageMax} style={styles.centered}>{t('refine.finished')}</AppText>{feedback ? <StageNote feedback={feedback} /> : null}{children}</View>
  }
  const loop = cue?.type === 'audio' && cue.endBehavior === 'loop'
  const title = cue ? snapshot ? copy.bareTitle(cue.id) : cue.name : t('common.ready')
  const waiting = !currentCueId && isWaiting(session); const paused = session.phase === 'paused'
  const lit = session.phase === 'running' || session.phase === 'fading' && !waiting
  const ordinal = order.indexOf(currentCueId || session.selectedCueId || '') + 1 || Math.max(cueIndex + 1, 0)
  const word = lit ? t('run.now') : paused ? t('state.paused').toLocaleUpperCase(locale) : waiting ? t(ordinal === 1 && !session.resumePoint ? 'live.upFirst' : 'live.readyNow') : null
  const place = <View style={[uiStyles.row, styles.place]}>{word ? <AppText tone="eyebrow" {...small} style={{ color: lit ? colors.accent : colors.textMuted }}>{word}</AppText> : null}<AppText tone="caption" {...small} muted accessibilityLabel={`${ordinal} / ${order.length}`} style={uiStyles.figures}>{`\u2066${ordinal} / ${order.length}\u2069`}</AppText></View>
  const art = { id: cue?.id, nextId: nextCueId, cues: names, order, assets: snapshot?.visualAssets ?? show?.visualAssets, title }
  const light = lit && !tray ? undefined : styles.halfLight
  const cover = stageCover({ height, width, figures, fontScale })
  if (cover !== null) return <View style={[styles.deck, styles.under, tray ? styles.open : undefined]}>
    <View style={[styles.wide, styles.under, { height: cover }]}><View testID="stage-cover" style={light}><StageCover {...art} extent={cover} /></View>{tray ? <View style={styles.tray}>{tray}</View> : null}</View>
    <View style={styles.words}>{place}<View style={styles.name}><CueTitle name={title} maxFontSizeMultiplier={font.scale.stageMax} style={styles.centered} /></View></View>
    <View style={styles.wide}><RunningClock bare quiet={!lit} loop={loop} clock="clock" /></View><StageNote feedback={feedback} calm={calm} /></View>
  const clock = stageClock({ height, width, fontScale, figures, rest: besideRest }); const slim = clock === 'time'
  return <View style={[styles.deck, styles.beside, { gap: clock === 'clock' ? space.sm : slim ? space.xxs : space.xs }, tray ? styles.open : undefined]}>
    <View style={{ minHeight: slim ? size.coverStage : size.coverRow, justifyContent: 'center' }}>{tray ? <View style={styles.tray}>{tray}</View> : <View style={uiStyles.row}><View testID="stage-cover" style={light}><StageCover {...art} small={slim} /></View><View style={uiStyles.grow}><View style={{ alignSelf: 'flex-start' }}>{place}</View><CueTitle name={title} compact maxFontSizeMultiplier={1} style={styles.oneLine} /></View></View>}</View>
    <RunningClock bare quiet={!lit} loop={loop} clock={clock} /><StageNote feedback={feedback} calm={calm} /></View>
}

const styles = StyleSheet.create({
  deck: { flex: 1, minHeight: 0, overflow: 'hidden' }, over: { justifyContent: 'center', gap: space.lg, paddingHorizontal: space.md },
  under: { alignItems: 'center', justifyContent: 'center', gap: space.md }, beside: { justifyContent: 'center' }, wide: { alignSelf: 'stretch' },
  words: { alignSelf: 'stretch', alignItems: 'center', gap: space.xs }, place: { justifyContent: 'center' },
  // Two lines for every song, so a long name never pushes the clock. A short one stays with its place in the show.
  name: { height: font.lineHeight.title * 2, alignSelf: 'stretch' }, oneLine: { height: font.lineHeight.title },
  centered: { textAlign: 'center' }, note: { height: note, justifyContent: 'center', alignSelf: 'stretch' },
  halfLight: { opacity: opacity.disabled },
  // Open upwards from where the cover ends: on a short screen the keys may use the empty room above the song.
  tray: { position: 'absolute', start: 0, end: 0, bottom: 0 }, trayAlone: { alignSelf: 'stretch' }, open: { overflow: 'visible', zIndex: 1 },
  fan: { alignItems: 'center', justifyContent: 'center', direction: 'ltr' }, behind: { position: 'absolute', opacity: opacity.muted },
})
