import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { BackHandler, FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { color, opacity, radius, size, space, useThemeColors } from '../design'
import { useI18n, type MessageKey } from '../i18n'
import { canPauseResumeSession, type ShowSessionState } from '../runtime/show-session'
import { useApp } from './AppProvider'
import { CueDeck, RunningClock } from './CueDeck'
import { interruptionHint, operationErrorKey } from './feedback'
import { FloatingStopwatch, stopwatchRoom } from './FloatingStopwatch'
import { haptics } from './haptics'
import { AppText, Badge, Button, Surface, uiStyles, useFocusRing } from './primitives'
import { canGetReadyAgain, goContinuesAt } from './resume-place'
import { useRunCopy } from './run-copy'
import { useSessionStopwatch } from './SessionStopwatch'
import { StageKeys, stageKeysHeight, stageKeysHeightCompact, stageStatusHeight, useSettled, useStageLayout } from './stage-keys'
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
function DarkDeck({ name, loop, compact }: { name: string; loop: boolean; compact: boolean }) {
  return <View style={styles.darkDeck}><AppText tone="label" numberOfLines={2} accessibilityLabel={name} style={styles.darkInk}>{name}</AppText><RunningClock dim loop={loop} clock={compact ? 'time' : 'clockSmall'} /></View>
}

export function RunScreen() {
  useBlockLiveBack()
  const router = useRouter(); const { t, isRTL } = useI18n(); const colors = useThemeColors(); const viewport = useWindowDimensions()
  const { landscape, compact, contentWidth, contentHeight, paneWidth, landscapePane, wraps } = useStageLayout()
  // The keys keep their fixed heights at the bottom. The deck takes the rest, and picks its clock from it.
  const deckHeight = contentHeight - stageStatusHeight - (landscape ? 0 : compact ? space.xs + stageKeysHeightCompact : space.sm + stageKeysHeight)
  // Hits and the stopwatch float over the deck, and stop where the keys begin.
  const overlayHeight = Math.max((compact ? space.xs : space.md) + stageStatusHeight + deckHeight - space.lg, compact ? size.runReadoutCompact + size.control : size.runReadout + size.controlLarge)
  const deckWidth = landscape ? paneWidth : contentWidth - (compact ? space.xs : space.gutter) * 2
  const { session, error, touchGuard, blackout, setTouchGuard, setBlackout, go, panic, previous, pauseResume, voiceStatus, disarmVoice, runTask, triggerHit, recoverShow, busy } = useApp(); const { visible: timer, docked, setVisible: setTimer } = useSessionStopwatch(); const [hitsOpen, setHitsOpen] = useState(false)
  const copy = useRunCopy(session)
  const { snapshot, phase } = session; const oms = snapshot?.transportMode === 'oms'
  // Hits and Voice appear only when this prepared show uses them. The count is fixed for the whole run.
  const hasHits = Boolean(snapshot?.hitCueIds.length); const hasVoice = Boolean(snapshot?.voiceRules?.length) || voiceStatus?.armed === true
  const wrapped = wraps(3 + Number(hasHits) + Number(hasVoice))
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
  const pressGo = () => { if (resumable) void recoverShow(); else go(); haptics.stage() }
  const onStage = session.currentCueId || session.selectedCueId; const stageCue = snapshot?.cues[onStage]
  const leaveBlackout = () => { setBlackout(false); setTouchGuard(false) }
  return <SafeAreaView style={[styles.shell, { backgroundColor: blackout ? color.blackout : colors.canvas, direction: isRTL ? 'rtl' : 'ltr' }]}><View style={[styles.content, { width: contentWidth }, compact && styles.compactContent, landscape && styles.landscape]}>
    <View accessibilityElementsHidden={hitsOpen} importantForAccessibility={hitsOpen ? 'no-hide-descendants' : 'auto'} style={[styles.statusPane, { direction: isRTL ? 'rtl' : 'ltr' }, landscapePane]}><View style={[styles.status, dim && styles.statusDimmed]}><View style={styles.statusChip}><Badge label={finished ? t('common.complete') : t(`state.${phase}` as MessageKey)} tone={finished || canGo ? 'success' : 'warning'} /></View>
      {hasRemote ? <BadgeButton label={t('run.remoteUnverified')} tone="warning" hint={t('live.remoteHelp')} onPress={() => explain('remote')} /> : null}
      <BadgeButton label={session.outputRoute ? t(`stage.output.${session.outputRoute}`) : t('run.outputUnverified')} tone={outputUnsure ? 'warning' : 'neutral'} hint={badgeHelp} onPress={() => explain('output')} /></View>
      {dim ? <DarkDeck name={finished ? t('common.complete') : stageCue ? copy.titleOf(onStage) : t('common.ready')} loop={stageCue?.type === 'audio' && stageCue.endBehavior === 'loop'} compact={compact} />
        : <>{timer && docked ? <View style={{ height: stopwatchRoom(compact) }} /> : null}<CueDeck height={deckHeight - (timer && docked ? stopwatchRoom(compact) + space.xs : 0)} width={deckWidth} fontScale={viewport.fontScale} feedback={compact && !session.fadingCueId ? urgentHint ?? undefined : undefined} finished={finished} /></>}
    </View>
    <StageKeys copy={copy} fadeMs={snapshot?.panicFadeMs ?? 2000} compact={compact} wrapped={wrapped} dimmed={dim} locked={touchGuard} hint={actionHint} style={landscapePane}
      // Fading out never leaves the stage: the next song waits on GO, and Back returns to the one that faded.
      onBack={previous} onFade={panic}
      go={<Button label={copy.goLabel({ ...goWords, song: copy.titleOf })} accessibilityLabel={copy.goLabel({ ...goWords, song: nameOf })} compact={compact} variant="go" dimmed={dim} disabled={resumable ? busy : touchGuard || !canGo || (!goTarget && !['running', 'paused'].includes(phase))} onPress={pressGo}
        // GO starts as the finger lands. Getting ready after a call is not a moment on the beat, so it waits for the release.
        onTouchDown={resumable ? undefined : () => { if (!settled()) return false; pressGo(); return true }} />}
      pair={[
        <Button key="guard" label={t('run.guard')} accessibilityLabel={t(touchGuard ? 'run.guardOn' : 'run.guard')} compact={compact} stageSafe variant="tool" icon="lock" dimmed={dim} accessibilityHint={touchGuard ? t('run.unlock') : undefined} onPress={() => { if (!touchGuard) setTouchGuard(true) }} onLongPress={() => setTouchGuard(!touchGuard)} onAccessibilityActivate={() => setTouchGuard(!touchGuard)} state={touchGuard ? 'confirmed' : 'idle'} />,
        // One tap makes the room dark. Leaving takes a hold, so a pocket or a sleeve cannot light it up or open the keys.
        // The hold is always listened to: a key that stops listening halfway takes the release for a new tap and goes dark again.
        <Button key="blackout" label={t(blackout ? 'stage.leaveBlackout' : 'run.blackout')} accessibilityLabel={blackout ? `${t('run.blackoutOn')} · ${t('stage.leaveBlackout')}` : t('run.blackout')} compact={compact} stageSafe variant="tool" icon="moon" dimmed={dim} disabled={touchGuard && !blackout} onPress={() => { if (!blackout) setBlackout(true) }} onLongPress={() => { if (blackout) leaveBlackout(); else setBlackout(true) }} {...(blackout ? { onAccessibilityActivate: leaveBlackout } : {})} />,
      ]}
      tools={[
        hasHits ? <Button key="hits" label={t('polish.hits')} accessibilityLabel={t('run.hits')} compact={compact} stageSafe stacked icon="bolt" dimmed={dim} disabled={touchGuard} variant="tool" expanded={hitsOpen} onPress={() => { setHitsOpen(!hitsOpen); setTimer(false) }} /> : null,
        <Button key="pause" label={phase === 'paused' ? t('run.resume') : t('run.pause')} compact={compact} stageSafe stacked icon={phase === 'paused' ? 'play' : 'pause'} dimmed={dim} disabled={touchGuard || !canPauseResumeSession(session)} variant="tool" onPress={pauseResume} />,
        <Button key="timer" label={t('edge.timer.short')} accessibilityLabel={t('timer.title')} compact={compact} stageSafe stacked icon="clock" dimmed={dim} disabled={touchGuard} variant="tool" expanded={timer} onPress={() => { setTimer(!timer); setHitsOpen(false) }} />,
        hasVoice ? <Button key="voice" label={voiceStatus?.armed ? t('edge.voice.disarmShort') : t('voice.off')} accessibilityLabel={voiceStatus?.armed ? t('voice.disarm') : t('voice.off')} compact={compact} stageSafe stacked icon="mic" dimmed={dim} disabled={!voiceStatus?.armed} variant={voiceStatus?.armed ? 'danger' : 'tool'} onPress={() => { void runTask(disarmVoice, { silent: true }, true) }} /> : null,
        // Opening the songs changes nothing by itself: the sound goes on until the performer chooses there.
        <Button key="songs" label={t(recoveryRequired ? 'run.recovery' : 'practice.songs')} compact={compact} stageSafe stacked icon="list" dimmed={dim} disabled={touchGuard && !recoveryRequired} variant={recoveryRequired ? 'secondary' : 'tool'} onPress={() => { router.push('/recovery') }} />,
      ]} />
    {hitsOpen ? <View style={[styles.overlay, { height: overlayHeight }, landscape && { width: '48%' }]}><Surface raised style={uiStyles.grow}><View style={uiStyles.row}><AppText tone="label" style={uiStyles.grow}>{t('run.hits')}</AppText>{snapshot ? <VoiceCapacity active={session.activeVoiceCount} limit={snapshot.voiceLimit} stageSafe /> : null}</View>
      {/* Sound-producing Hits keep complete labels and are spaced apart against accidental neighbours. */}
      <FlatList testID="run-hit-list" style={styles.hitViewport} contentContainerStyle={styles.hitList} data={snapshot?.hitCueIds ?? []} keyExtractor={(id) => id}
        initialNumToRender={8} maxToRenderPerBatch={8} windowSize={7} removeClippedSubviews={false}
        renderItem={({ item: id }) => <Button label={nameOf(id)} disabled={touchGuard || recoveryRequired || phase === 'paused'} accessibilityHint={phase === 'paused' ? t('use.run.resume') : undefined} onPress={() => triggerHit(id)} />} />
      <Button label={t('common.cancel')} onPress={() => setHitsOpen(false)} /></Surface></View> : null}
    <View pointerEvents={timer ? 'box-none' : 'none'} style={[styles.overlay, { height: overlayHeight }, landscape && { width: '48%' }, !timer && styles.hidden]}><FloatingStopwatch visible={timer} compact={compact} dimmed={dim} availableWidth={contentWidth * (landscape ? 0.48 : 1)} availableHeight={overlayHeight} dockTop={(compact ? space.xs - space.xxs : space.md) + stageStatusHeight - space.lg} onHide={() => setTimer(false)} /></View>
  </View></SafeAreaView>
}

const styles = StyleSheet.create({
  shell: { flex: 1 }, content: { width: '100%', maxWidth: size.contentMax, alignSelf: 'center', flex: 1, paddingHorizontal: space.gutter, paddingVertical: space.md, gap: space.sm },
  compactContent: { paddingHorizontal: space.xs, paddingVertical: space.xs, gap: space.xs }, landscape: { flexDirection: 'row', direction: 'ltr', gap: space.md },
  statusPane: { flex: 1, minHeight: 0, gap: space.xs }, status: { height: space.xl, flexDirection: 'row', alignItems: 'center', gap: space.md }, statusDimmed: { opacity: opacity.muted },
  statusChip: { flexShrink: 1 }, badgeButton: { minWidth: space.xl, minHeight: space.xl, justifyContent: 'center', borderRadius: radius.round },
  darkDeck: { flex: 1, minHeight: 0, justifyContent: 'center', gap: space.xs }, darkInk: { color: color.textSubtle, textAlign: 'center' },
  hitViewport: { flex: 1, minHeight: 0 }, hitList: { gap: space.xs, paddingVertical: space.xxs },
  overlay: { position: 'absolute', top: space.lg, start: 0, end: 0, height: size.runReadout + size.controlLarge, overflow: 'hidden' }, hidden: { display: 'none' },
})
