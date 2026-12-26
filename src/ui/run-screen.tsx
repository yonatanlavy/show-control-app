import { useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { BackHandler, FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { color, font, opacity, radius, size, space, useThemeColors } from '../design'
import { useI18n, type MessageKey } from '../i18n'
import { canPauseResumeSession, type ShowSessionState } from '../runtime/show-session'
import { useApp } from './AppProvider'
import { CueDeck, RunningClock } from './CueDeck'
import { interruptionHint, operationErrorKey } from './feedback'
import { FloatingStopwatch, stopwatchRoom } from './FloatingStopwatch'
import { haptics } from './haptics'
import { useMounted } from './navigation'
import { AppText, Badge, Button, Surface, uiStyles, useFocusRing } from './primitives'
import { canGetReadyAgain, goContinuesAt } from './resume-place'
import { useRunCopy } from './run-copy'
import { useSessionStopwatch } from './SessionStopwatch'
import { SimpleDeck } from './simple-deck'
import { useSimpleMode } from './simple-mode'
import { simpleKeysHeight, simpleKeysHeightCompact, StageKeys, stageKeysHeight, stageKeysHeightCompact, stageStatusHeight, useSettled, useStageLayout } from './stage-keys'
import { VoiceCapacity } from './VoiceCapacity'


export function useBlockLiveBack() { useEffect(() => { const subscription = BackHandler.addEventListener('hardwareBackPress', () => true); return () => subscription.remove() }, []) }

export function finishedRun(session: ShowSessionState): boolean {
  const snapshot = session.snapshot
  if (!snapshot?.cueOrder.length || session.nativeSessionPending || session.countdownRemainingMs > 0 || session.pendingCommandIds.length || session.nextCueId) return false
  // Empty selection alone can mean startup or recovery. The native exhausted
  // cursor distinguishes completion from Stop, which retains the OMS selection.
  return snapshot.transportMode === 'oms'
    ? session.phase === 'stopped' && !session.currentCueId && !session.selectedCueId && session.nextCueIndex === snapshot.cueOrder.length + 1
    : ['ready', 'stopped'].includes(session.phase) && session.activeVoiceCount === 0 && session.nextCueIndex === snapshot.cueOrder.length
}

/** A status badge that answers "what does this mean?" with one line. The hit area is a full 48 dp. */
function BadgeButton({ label, hint, tone, onPress }: { label: string; hint: string; tone: 'neutral' | 'warning'; onPress: () => void }) {
  const colors = useThemeColors(); const { focused, focusHandlers } = useFocusRing()
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} hitSlop={space.xs} onPress={onPress} {...focusHandlers} style={({ pressed }) => [styles.statusChip, styles.badgeButton, pressed && { backgroundColor: colors.surfacePressed }, focused && uiStyles.focusRing]}><Badge label={label} tone={tone} /></Pressable>
}

/** In a blackout the stage keeps two things, at a low light: which song, and how long it still has. */
function DarkDeck({ name, loop, compact, hint }: { name: string; loop: boolean; compact: boolean; /** The way back to the light, where one key alone has it. */ hint?: string | undefined }) {
  return <View style={styles.darkDeck}><AppText tone="label" numberOfLines={2} accessibilityLabel={name} style={styles.darkInk}>{name}</AppText><RunningClock dim loop={loop} clock={compact ? 'time' : 'clockSmall'} />{hint ? <AppText tone="caption" numberOfLines={2} style={styles.darkInk}>{hint}</AppText> : null}</View>
}

/** A second tap within this time ends the show. Later the key asks again. */
export const confirmMs = 4000
/** Long enough for a tap that is made again because nothing was heard. */
const arrivalMs = 1200

/** Leaves the stage in silence. The page owns it, not the key that asked: the key goes away with the show it ends. */
function useEndShow() {
  const router = useRouter(); const mounted = useMounted(); const { exitShow, runTask } = useApp()
  const [leaving, setLeaving] = useState(false); const leavingRef = useRef(false)
  const end = () => {
    if (leavingRef.current) return
    leavingRef.current = true; setLeaving(true)
    void runTask(async () => {
      if (!await exitShow()) throw new Error('PLAYBACK_FAULT: Silent shutdown could not be confirmed. Retry before preparing again.')
      if (mounted.current) { router.dismissAll(); router.replace('/') }
    }, { silent: true }).finally(() => { leavingRef.current = false; if (mounted.current) setLeaving(false) })
  }
  return { end, leaving }
}

/** What has to be asked in place of the keys that led to it. It takes itself back after a while. */
function useQuestion() {
  const [asking, setAsking] = useState(false)
  useEffect(() => { if (!asking) return undefined; const timer = setTimeout(() => setAsking(false), confirmMs); return () => clearTimeout(timer) }, [asking])
  return [asking, setAsking] as const
}
/**
 * Leaving in the middle leaves the audience in silence, so it asks. The way on stands where the first tap was,
 * and the way out on the other side: a hurried second tap keeps the show.
 */
function EndQuestion({ compact, leaving, onEnd, onKeep }: { compact: boolean; leaving: boolean; onEnd: () => void; onKeep: () => void }) {
  const { t } = useI18n()
  return <View style={[uiStyles.row, styles.trayRow]}><View style={uiStyles.grow}><Button stageSafe compact={compact} variant="danger" label={t('simple.endYes')} accessibilityLabel={t('recovery.exit')} state={leaving ? 'loading' : 'idle'} onPress={onEnd} /></View>
    <View style={uiStyles.grow}><Button stageSafe compact={compact} label={t('simple.endNo')} onPress={onKeep} /></View></View>
}
/** What a simple show may want once. It lies over the cover, far from GO and from Fade out. */
function StageTray({ compact, finished, timer, leaving, onGuard, onBlackout, onTimer, onEnd }: { compact: boolean; finished: boolean; timer: boolean; leaving: boolean; onGuard: () => void; onBlackout: () => void; onTimer: () => void; onEnd: () => void }) {
  const { t } = useI18n(); const [asking, setAsking] = useQuestion()
  const key = (icon: 'lock' | 'moon' | 'clock' | 'stop', label: string, act: () => void, more: Partial<Parameters<typeof Button>[0]> = {}) => <View style={uiStyles.grow}><Button stageSafe compact={compact} icon={icon} label={label} onPress={act} {...more} /></View>
  if (asking) return <EndQuestion compact={compact} leaving={leaving} onEnd={onEnd} onKeep={() => setAsking(false)} />
  return <View style={styles.trayRows}><View style={[uiStyles.row, styles.trayRow]}>{key('lock', t('run.guard'), onGuard, { accessibilityHint: t('guide.guard') })}{key('moon', t('run.blackout'), onBlackout)}</View>
    <View style={[uiStyles.row, styles.trayRow]}>{key('clock', t('edge.timer.short'), onTimer, { accessibilityLabel: t('timer.title'), expanded: timer })}{finished ? null : key('stop', t('live.endShow'), () => setAsking(true), { accessibilityLabel: t('recovery.exit') })}</View></View>
}
/** The playlist is over. One light key is left, unless a Hit still sounds: then it asks as in the middle of the show. */
function LeaveShow({ sounding, compact, leaving, onEnd }: { sounding: boolean; compact: boolean; leaving: boolean; onEnd: () => void }) {
  const { t } = useI18n(); const [asking, setAsking] = useQuestion()
  if (asking) return <EndQuestion compact={compact} leaving={leaving} onEnd={onEnd} onKeep={() => setAsking(false)} />
  return <Button stageSafe compact={compact} variant="primary" label={t('simple.leave')} accessibilityLabel={t('recovery.exit')} state={leaving ? 'loading' : 'idle'} onPress={() => { if (sounding) setAsking(true); else onEnd() }} />
}
/** True once something has lasted. A wait that nobody notices needs no words. */
function useLasting(happening: boolean, waitMs = 600) {
  const [lasting, setLasting] = useState(false)
  useEffect(() => { if (!happening) return undefined; const timer = setTimeout(() => setLasting(true), waitMs); return () => { clearTimeout(timer); setLasting(false) } }, [happening, waitMs])
  return happening && lasting
}

export function RunScreen() {
  useBlockLiveBack()
  const simple = useSimpleMode()
  const router = useRouter(); const { t, isRTL } = useI18n(); const colors = useThemeColors(); const viewport = useWindowDimensions()
  const { landscape, compact, contentWidth, contentHeight, paneWidth, landscapePane, wraps } = useStageLayout()
  // The keys keep their fixed heights at the bottom. The deck takes the rest, and picks its clock from it.
  const deckHeight = contentHeight - stageStatusHeight - (landscape ? 0 : compact ? space.xs + (simple ? simpleKeysHeightCompact : stageKeysHeightCompact) : space.sm + (simple ? simpleKeysHeight : stageKeysHeight))
  // Hits and the stopwatch float over the deck, and stop where the keys begin.
  const overlayHeight = Math.max((compact ? space.xs : space.md) + stageStatusHeight + deckHeight - space.lg, compact ? size.runReadoutCompact + size.control : size.runReadout + size.controlLarge)
  const deckWidth = landscape ? paneWidth : contentWidth - (compact ? space.xs : space.gutter) * 2
  const { session, error, touchGuard, blackout, setTouchGuard, setBlackout, go, panic, previous, pauseResume, voiceStatus, disarmVoice, runTask, triggerHit, recoverShow, busy } = useApp(); const { visible: timer, docked, setVisible: setTimer } = useSessionStopwatch(); const [hitsOpen, setHitsOpen] = useState(false); const [moreOpen, setMoreOpen] = useState(false); const { end: endShow, leaving } = useEndShow()
  const copy = useRunCopy(session)
  const { snapshot, phase } = session; const oms = snapshot?.transportMode === 'oms'
  // Hits and Voice appear only when this prepared show uses them. The count is fixed for the whole run.
  const hasHits = Boolean(snapshot?.hitCueIds.length); const hasVoice = Boolean(snapshot?.voiceRules?.length) || voiceStatus?.armed === true
  const tools = 3 + Number(hasHits) + Number(hasVoice)
  const wrapped = (!simple || tools > 3) && wraps(tools)
  const hasRemote = Boolean(snapshot?.controllerProfile?.bindings.length)
  // One line about a tapped status badge. Any change on stage takes the line back.
  const explainScope = `${phase}:${session.currentCueId}:${session.selectedCueId}`
  const [explained, setExplained] = useState<{ badge: 'remote' | 'output'; scope: string } | null>(null)
  const explaining = explained?.scope === explainScope ? explained.badge : null
  const explain = (badge: 'remote' | 'output') => setExplained(explaining === badge ? null : { badge, scope: explainScope })
  const recoveryRequired = ['interrupted', 'fault', 'unavailable'].includes(phase)
  const resumable = canGetReadyAgain(session)
  const finished = finishedRun(session)
  const canGo = !finished && ['ready', 'running', 'paused', 'fading', 'stopped'].includes(phase) && session.pendingCommandIds.length === 0 && (!oms || phase === 'paused' || (phase !== 'fading' && !session.countdownRemainingMs))
  const nameOf = (cueId: string) => snapshot?.cues[cueId]?.name ?? cueId
  const goTarget = phase === 'paused' ? session.currentCueId || session.selectedCueId : oms && (!session.currentCueId || ['ready', 'stopped'].includes(phase)) ? session.selectedCueId : session.nextCueId
  const waitSeconds = Math.ceil(session.countdownRemainingMs / 1000)
  const continuesAt = goContinuesAt(session, goTarget)
  const goWords = { target: goTarget, finished, resumable, counting: true }
  const outputUnsure = !session.outputRoute || session.outputRoute === 'speaker'
  const badgeHelp = explaining === 'remote' ? t('live.remoteHelp') : t(!session.outputRoute ? 'live.outputHelp' : session.outputRoute === 'speaker' ? 'stage.speakerHelp' : 'stage.outputHelp')
  const urgentHint = resumable ? t(error ? interruptionHint(error) : 'interrupt.hint') : recoveryRequired ? t('run.playbackWarning') : touchGuard ? t('run.unlock') : error ? t(operationErrorKey(error))
    : waitSeconds > 0 ? t(phase === 'paused' ? 'use.run.pausedDelay' : 'run.countdown', { seconds: waitSeconds }) : session.pendingCommandIds.length || phase === 'fading' ? t('use.run.wait') : finished ? t('stage.finishedHint') : explaining ? badgeHelp : null
  const actionHint = urgentHint ?? (phase === 'paused' ? t('use.run.resume') : phase === 'running' ? copy.nextHint : continuesAt ? t('interrupt.continues', { time: continuesAt }) : copy.endedHint ?? t('use.run.ready'))
  // Blackout is a low-light stage, not just a darker canvas: every key steps back in its place. Recovery breaks blackout visibly.
  const dim = blackout && !recoveryRequired
  const settled = useSettled(resumable ? 'ready' : phase === 'paused' ? 'resume' : 'go', phase === 'paused')
  // The key that led here stands where GO is now. Until something has played, a second tap on it is not a GO.
  const arrived = useSettled('stage', false, simple ? arrivalMs : 0)
  const pressGo = () => { if (phase === 'ready' && !session.backTarget && !arrived()) return
    setMoreOpen(false); if (resumable) void recoverShow(); else go(); haptics.stage() }
  const onStage = session.currentCueId || session.selectedCueId; const stageCue = snapshot?.cues[onStage]
  const leaveBlackout = () => { setBlackout(false); setTouchGuard(false) }
  // Simple mode says the state of the show in the song itself. The status line is left for what needs a look.
  const troubled = !['ready', 'running', 'paused', 'fading', 'stopped'].includes(phase)
  // Its one line says only what no key says: GO tells of a fade at work, and the lock key tells how to open.
  const failure = error ? t(operationErrorKey(error)) : undefined; const calm = !resumable && !recoveryRequired
  const slow = useLasting(session.pendingCommandIds.length > 0 && phase !== 'fading')
  const simpleHint = calm && (finished || touchGuard) ? failure ?? (explaining ? badgeHelp : touchGuard ? t('run.unlock') : undefined) : urgentHint === t('use.run.wait') && !slow ? undefined : urgentHint ?? undefined
  const locked = touchGuard || blackout; const trayOpen = simple && moreOpen && !locked
  // The timer gets a place of its own on the deck, so it covers neither the song nor its clock.
  const taken = timer && docked ? stopwatchRoom(compact) + space.xs : 0
  const pickMore = (act: () => void) => { setMoreOpen(false); act() }
  const unlock = () => { if (blackout) leaveBlackout(); else setTouchGuard(false) }
  const toggleMore = () => { setMoreOpen(!moreOpen); setHitsOpen(false) }
  return <SafeAreaView style={[styles.shell, { backgroundColor: blackout ? color.blackout : colors.canvas, direction: isRTL ? 'rtl' : 'ltr' }]}><View style={[styles.content, { width: contentWidth }, compact && styles.compactContent, landscape && styles.landscape]}>
    <View accessibilityElementsHidden={hitsOpen} importantForAccessibility={hitsOpen ? 'no-hide-descendants' : 'auto'} style={[styles.statusPane, { direction: isRTL ? 'rtl' : 'ltr' }, landscapePane]}><View style={[styles.status, dim && styles.statusDimmed]}>{simple && !troubled ? null : <View style={styles.statusChip}><Badge label={finished ? t('common.complete') : t(`state.${phase}` as MessageKey)} tone={finished || canGo ? 'success' : 'warning'} /></View>}
      {hasRemote ? <BadgeButton label={t('run.remoteUnverified')} tone="warning" hint={t('live.remoteHelp')} onPress={() => explain('remote')} /> : null}
      {simple && !outputUnsure ? null : <BadgeButton label={session.outputRoute ? t(`stage.output.${session.outputRoute}`) : t('run.outputUnverified')} tone={outputUnsure ? 'warning' : 'neutral'} hint={badgeHelp} onPress={() => explain('output')} />}</View>
      {dim ? <DarkDeck name={finished ? t('common.complete') : stageCue ? copy.titleOf(onStage) : t('common.ready')} loop={stageCue?.type === 'audio' && stageCue.endBehavior === 'loop'} compact={compact} hint={simple ? t('simple.darkHint') : undefined} />
        : <>{timer && docked ? <View style={{ height: stopwatchRoom(compact) }} /> : null}{simple ? <SimpleDeck height={deckHeight - taken} width={deckWidth} fontScale={viewport.fontScale} feedback={simpleHint} calm={calm && !failure} finished={finished} tray={trayOpen ? <StageTray compact={compact} finished={finished} timer={timer} leaving={leaving} onGuard={() => pickMore(() => setTouchGuard(true))} onBlackout={() => pickMore(() => setBlackout(true))} onTimer={() => pickMore(() => setTimer(!timer))} onEnd={endShow} /> : null}><LeaveShow sounding={session.activeVoiceCount > 0} compact={compact} leaving={leaving} onEnd={endShow} /></SimpleDeck> : <CueDeck height={deckHeight - taken} width={deckWidth} fontScale={viewport.fontScale} feedback={compact && !session.fadingCueId ? urgentHint ?? undefined : undefined} finished={finished} />}</>}
    </View>
    <StageKeys copy={copy} fadeMs={snapshot?.panicFadeMs ?? 2000} compact={compact} wrapped={wrapped} dimmed={dim} locked={touchGuard} style={landscapePane}
      // Fading out never leaves the stage: the next song waits on GO, and Back returns to the one that faded.
      onBack={previous} onFade={panic}
      go={<Button label={copy.goLabel({ ...goWords, song: copy.titleOf })} accessibilityLabel={copy.goLabel({ ...goWords, song: nameOf })} compact={compact} tall={simple} variant="go" dimmed={dim} disabled={resumable ? busy : touchGuard || !canGo || (!goTarget && !['running', 'paused'].includes(phase))} onPress={pressGo}
        // GO starts as the finger lands. Getting ready after a call is not a moment on the beat, so it waits for the release.
        onTouchDown={resumable ? undefined : () => { if (!settled()) return false; pressGo(); return true }} />}
      {...(simple ? {} : { hint: actionHint, pair: [
        <Button key="guard" label={t('run.guard')} accessibilityLabel={t(touchGuard ? 'run.guardOn' : 'run.guard')} compact={compact} stageSafe variant="tool" icon="lock" dimmed={dim} accessibilityHint={touchGuard ? t('run.unlock') : undefined} onPress={() => { if (!touchGuard) setTouchGuard(true) }} onLongPress={() => setTouchGuard(!touchGuard)} onAccessibilityActivate={() => setTouchGuard(!touchGuard)} state={touchGuard ? 'confirmed' : 'idle'} />,
        // One tap makes the room dark. Leaving takes a hold, so a pocket or a sleeve cannot light it up or open the keys.
        // The hold is always listened to: a key that stops listening halfway takes the release for a new tap and goes dark again.
        <Button key="blackout" label={t(blackout ? 'stage.leaveBlackout' : 'run.blackout')} accessibilityLabel={blackout ? `${t('run.blackoutOn')} · ${t('stage.leaveBlackout')}` : t('run.blackout')} compact={compact} stageSafe variant="tool" icon="moon" dimmed={dim} disabled={touchGuard && !blackout} onPress={() => { if (!blackout) setBlackout(true) }} onLongPress={() => { if (blackout) leaveBlackout(); else setBlackout(true) }} {...(blackout ? { onAccessibilityActivate: leaveBlackout } : {})} />,
      ] as const })}
      tools={[
        hasHits ? <Button key="hits" label={t('polish.hits')} accessibilityLabel={t('run.hits')} compact={compact} stageSafe stacked icon="bolt" dimmed={dim} disabled={touchGuard} variant="tool" expanded={hitsOpen} onPress={() => { setHitsOpen(!hitsOpen); setMoreOpen(false); setTimer(false) }} /> : null,
        <Button key="pause" label={phase === 'paused' ? t('run.resume') : t('run.pause')} compact={compact} stageSafe stacked icon={phase === 'paused' ? 'play' : 'pause'} dimmed={dim} disabled={touchGuard || !canPauseResumeSession(session)} variant="tool" onPress={pauseResume} />,
        simple ? null : <Button key="timer" label={t('edge.timer.short')} accessibilityLabel={t('timer.title')} compact={compact} stageSafe stacked icon="clock" dimmed={dim} disabled={touchGuard} variant="tool" expanded={timer} onPress={() => { setTimer(!timer); setHitsOpen(false) }} />,
        hasVoice ? <Button key="voice" label={voiceStatus?.armed ? t('edge.voice.disarmShort') : t('voice.off')} accessibilityLabel={voiceStatus?.armed ? t('voice.disarm') : t('voice.off')} compact={compact} stageSafe stacked icon="mic" dimmed={dim} disabled={!voiceStatus?.armed} variant={voiceStatus?.armed ? 'danger' : 'tool'} onPress={() => { void runTask(disarmVoice, { silent: true }, true) }} /> : null,
        // Opening the songs changes nothing by itself: the sound goes on until the performer chooses there.
        <Button key="songs" label={t(recoveryRequired ? 'run.recovery' : 'practice.songs')} compact={compact} stageSafe stacked icon="list" dimmed={dim} disabled={touchGuard && !recoveryRequired} variant={recoveryRequired ? 'secondary' : 'tool'} onPress={() => { router.push('/recovery') }} />,
        // One key for everything a simple show may want once. Locked or dark it becomes the way out, which takes a hold,
        // and it always listens for one: see the blackout key above.
        simple ? <Button key="more" label={t(blackout ? 'simple.light' : touchGuard ? 'simple.unlock' : 'nav.more')} accessibilityLabel={blackout ? `${t('run.blackoutOn')} · ${t('stage.leaveBlackout')}` : touchGuard ? `${t('run.guardOn')} · ${t('run.unlock')}` : t('nav.more')} compact={compact} stageSafe stacked icon={blackout ? 'moon' : touchGuard ? 'lock' : 'more'} dimmed={dim} variant={moreOpen || locked ? 'secondary' : 'tool'} {...(locked ? {} : { expanded: moreOpen })}
          onPress={() => { if (!locked) toggleMore() }} onLongPress={() => { if (locked) unlock(); else toggleMore() }} onAccessibilityActivate={() => { if (locked) unlock(); else toggleMore() }} /> : null,
      ]} />
    {hitsOpen ? <View style={[styles.overlay, { height: overlayHeight }, landscape && { width: '48%' }]}><Surface raised style={uiStyles.grow}><View style={uiStyles.row}><AppText tone="label" style={uiStyles.grow}>{t('run.hits')}</AppText>{snapshot ? <VoiceCapacity active={session.activeVoiceCount} limit={snapshot.voiceLimit} stageSafe /> : null}</View>
      {/* The panel covers the deck, so a warning comes to where the performer is looking. */}
      {simple && simpleHint ? <AppText tone="caption" maxFontSizeMultiplier={font.scale.stageMax} accessibilityLiveRegion="polite" style={{ color: calm && !failure ? colors.textMuted : colors.warning }}>{simpleHint}</AppText> : null}
      {/* Sound-producing Hits keep complete labels and are spaced apart against accidental neighbours. */}
      <FlatList testID="run-hit-list" style={styles.hitViewport} contentContainerStyle={styles.hitList} data={snapshot?.hitCueIds ?? []} keyExtractor={(id) => id}
        initialNumToRender={8} maxToRenderPerBatch={8} windowSize={7} removeClippedSubviews={false}
        renderItem={({ item: id }) => <Button label={nameOf(id)} disabled={touchGuard || recoveryRequired || phase === 'paused'} accessibilityHint={phase === 'paused' ? t('use.run.resume') : undefined} onPress={() => triggerHit(id)} />} />
      <Button label={t('common.cancel')} onPress={() => setHitsOpen(false)} /></Surface></View> : null}
    <View pointerEvents={timer && !trayOpen ? 'box-none' : 'none'} style={[styles.overlay, { height: overlayHeight }, landscape && { width: '48%' }, (!timer || trayOpen) && styles.hidden]}><FloatingStopwatch visible={timer && !trayOpen} compact={compact} dimmed={dim} availableWidth={contentWidth * (landscape ? 0.48 : 1)} availableHeight={overlayHeight} dockTop={(compact ? space.xs - space.xxs : space.md) + stageStatusHeight - space.lg} onHide={() => setTimer(false)} /></View>
  </View></SafeAreaView>
}

const styles = StyleSheet.create({
  shell: { flex: 1 }, content: { width: '100%', maxWidth: size.contentMax, alignSelf: 'center', flex: 1, paddingHorizontal: space.gutter, paddingVertical: space.md, gap: space.sm },
  compactContent: { paddingHorizontal: space.xs, paddingVertical: space.xs, gap: space.xs }, landscape: { flexDirection: 'row', direction: 'ltr', gap: space.md },
  statusPane: { flex: 1, minHeight: 0, gap: space.xs }, status: { height: space.xl, flexDirection: 'row', alignItems: 'center', gap: space.md }, statusDimmed: { opacity: opacity.muted },
  statusChip: { flexShrink: 1 }, badgeButton: { minWidth: space.xl, minHeight: space.xl, justifyContent: 'center', borderRadius: radius.round },
  darkDeck: { flex: 1, minHeight: 0, justifyContent: 'center', gap: space.xs }, darkInk: { color: color.textSubtle, textAlign: 'center' },
  trayRows: { gap: space.xs }, trayRow: { gap: space.xs, direction: 'ltr' },
  hitViewport: { flex: 1, minHeight: 0 }, hitList: { gap: space.xs, paddingVertical: space.xxs },
  overlay: { position: 'absolute', top: space.lg, start: 0, end: 0, height: size.runReadout + size.controlLarge, overflow: 'hidden' }, hidden: { display: 'none' },
})
