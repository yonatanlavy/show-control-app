import { useRouter } from 'expo-router'
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BackHandler, FlatList, Keyboard, type NativeSyntheticEvent, Platform, Pressable, StyleSheet, type TextLayoutEventData, useWindowDimensions, View } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { color, font, opacity, radius, size, space, themeColors, useThemeColors } from '../design'
import { useI18n, type MessageKey } from '../i18n'
import { useApp } from './AppProvider'
import { FloatingStopwatch } from './FloatingStopwatch'
import { haptics } from './haptics'
import { AppIcon } from './icons'
import { SectionLabel, showArtwork, StudioMasthead, StudioWelcome, ToolGrid } from './studio-components'
import { useSessionStopwatch } from './SessionStopwatch'
import { compileRunSnapshot } from '../domain'
import { readRunCheckpoint } from '../storage/run-checkpoint'
import { listClock } from './timing'
import { playbackReadout } from '../runtime/playback-readout'
import { armablePlace, canPauseResumeSession, hasOnlyIndependentVoices, type ShowSessionState } from '../runtime/show-session'
import { BackupPanel } from './BackupPanel'
import { QuietModeControl } from './QuietModeControl'
import { canGetReadyAgain, getReadyLabel, goContinuesAt, stoppedPlace } from './resume-place'
import { useRunCopy } from './run-copy'
import { interruptionHint } from './feedback'
import { BackgroundReliabilityPanel } from './BackgroundReliabilityPanel'
import { VoiceCapacity } from './VoiceCapacity'
import { CueTitle } from './CueTitle'
import { ControllerPreparationFallback, needsControllerPreparationFallback } from './ControllerPreparationFallback'
import { CollectionViewport } from './CollectionViewport'
import { CollectionRow } from './workflow-components'
import { CollectionSearch, collectionSearchMatches } from './CollectionSearch'
import { useMounted } from './navigation'
import { operationErrorKey, OperationStatus } from './library-screens'
import { ShowIdentityContext, useShowIdentities } from './ShowIdentityContext'
import { AppShell, AppText, Badge, Button, ChoiceChip, CoverTile, Disclosure, IconButton, IconTile, Progress, SectionCard, SectionHeader, Segments, StatusBanner, Surface, TaskRow, uiStyles, useFocusRing, useWordBreakFallback, ValueSlider, WorkflowStep } from './primitives'
export { LibraryScreen, BuilderScreen } from './library-screens'
export { ControllersScreen } from './controller-screen'

/** Remaining time rounds up so a cue with 400 ms left never reads 00:00 and a fresh 3:00 cue reads 03:00. */
export function formatTime(milliseconds: number | null, rounding: 'floor' | 'ceil' = 'floor') { if (milliseconds === null || !Number.isFinite(milliseconds)) return null; const seconds = Math.max(0, Math[rounding](milliseconds / 1000)); return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}` }
function useBlockLiveBack() { useEffect(() => { const subscription = BackHandler.addEventListener('hardwareBackPress', () => true); return () => subscription.remove() }, []) }
interface NonLiveScreenProps { readonly promotion?: ReactNode }
interface SettingsScreenProps extends NonLiveScreenProps { readonly commerceControls?: ReactNode }

function finishedRun(session: ShowSessionState): boolean {
  const snapshot = session.snapshot
  if (!snapshot?.cueOrder.length || session.nativeSessionPending || session.countdownRemainingMs > 0 || session.pendingCommandIds.length || session.nextCueId) return false
  // Empty selection alone can mean startup or recovery. The native exhausted
  // cursor distinguishes completion from Stop, which retains the OMS selection.
  return snapshot.transportMode === 'oms'
    ? session.phase === 'stopped' && !session.currentCueId && !session.selectedCueId && session.nextCueIndex === snapshot.cueOrder.length + 1
    : ['ready', 'stopped'].includes(session.phase) && session.activeVoiceCount === 0 && session.nextCueIndex === snapshot.cueOrder.length
}

function CueDeck({ compact = false, roomy = false, feedback, finished = false, outlook = '' }: { compact?: boolean; roomy?: boolean; feedback?: string | undefined; finished?: boolean; outlook?: string }) {
  const { t } = useI18n(); const colors = useThemeColors(); const { show, set, cueIndex, currentCueId, nextCueId, session } = useApp()
  const runShow = session.snapshot; const names = runShow?.cues ?? show?.cues ?? {}
  const order = runShow?.cueOrder ?? set?.cueOrder ?? []; const ordinal = order.indexOf(currentCueId || session.selectedCueId || '') + 1
  const timing = playbackReadout(session); const known = timing.kind !== 'unknown'
  const position = timing.positionMs; const duration = timing.durationMs
  const cue = names[currentCueId] ?? names[session.selectedCueId]
  const elapsed = formatTime(timing.elapsedMs) ?? t('common.notMeasured'); const remaining = formatTime(timing.remainingMs, 'ceil') ?? t('common.notMeasured')
  const loop = cue?.type === 'audio' && cue.endBehavior === 'loop'
  const elapsedLabel = t(loop ? 'run.loopPosition' : 'run.elapsed'); const remainingLabel = t(loop ? 'run.loopRemaining' : 'run.remaining')
  const artworkId = cue?.type === 'audio' ? cue.artworkAssetId : undefined
  const artwork = artworkId ? (runShow?.visualAssets ?? show?.visualAssets)?.[artworkId] : undefined
  const title = finished ? t('common.complete') : cue?.name ?? t('common.ready')
  const nextName = names[nextCueId]?.name ?? t('common.complete')
  // Nothing is playing before the first GO or between songs, so the panel never claims NOW.
  const waiting = !finished && !currentCueId && (['ready', 'stopped'].includes(session.phase) || session.phase === 'fading' && runShow?.transportMode === 'oms')
  const panelLabel = t(!waiting ? 'run.now' : ordinal === 1 && !session.resumePoint ? 'live.upFirst' : 'live.readyNow')
  const displayedOrdinal = finished ? order.length : ordinal || Math.max(cueIndex + 1, 0)
  const artworkUri = artwork?.kind === 'image' ? artwork.localUri : undefined
  const clock = (kind: 'elapsed' | 'remaining', hero = false) => {
    const label = kind === 'elapsed' ? elapsedLabel : remainingLabel; const value = kind === 'elapsed' ? elapsed : remaining
    return <View accessible accessibilityLabel={label} accessibilityValue={{ text: value }} style={uiStyles.grow}>{compact ? null : <AppText tone="caption" maxFontSizeMultiplier={font.scale.stageMax} numberOfLines={1} adjustsFontSizeToFit muted style={styles.clockCaption}>{label}</AppText>}<AppText tone="time" maxFontSizeMultiplier={hero ? font.scale.goMax : font.scale.stageMax} numberOfLines={1} adjustsFontSizeToFit style={[compact && styles.compactClock, hero && styles.heroClock]}>{known ? compact && kind === 'remaining' ? `−${value}` : value : '—'}</AppText></View>
  }
  const progress = <Progress value={position !== null && duration !== null ? position / duration : null} accessibilityText={t('common.notMeasured')} direction="ltr" />
  return <View style={[styles.readout, compact && styles.readoutCompact, roomy && styles.readoutRoomy]}>
    <Surface raised style={{ ...styles.compactSurface, padding: compact ? space.xs : roomy ? space.md : space.sm, gap: compact ? space.xxs : space.xs, flex: 1, minHeight: 0, justifyContent: 'space-between', ...(compact ? { borderRadius: radius.lg } : {}) }}><View style={uiStyles.row}><CoverTile title={title} uri={artworkUri} small={!roomy} /><View style={uiStyles.grow}><View style={uiStyles.row}><AppText tone="eyebrow" maxFontSizeMultiplier={font.scale.stageMax} style={{ color: colors.accent }}>{panelLabel}</AppText><AppText tone="caption" maxFontSizeMultiplier={font.scale.stageMax} muted numberOfLines={1} accessibilityLabel={`${displayedOrdinal} / ${order.length}`} style={styles.runOrdinal}>{`\u2066${displayedOrdinal} / ${order.length}\u2069`}</AppText></View><CueTitle name={title} compact style={styles.nowName} /></View></View>
      {/* Clocks follow the unmirrored progress bar: elapsed sits at its origin in every language. Compact
          clocks drop their captions, so they keep tabular mono digits and remaining carries a minus sign.
          With room to spare, remaining becomes the one number readable from arm's length. */}
      {roomy ? <><View style={styles.heroTimeRow}>{clock('remaining', true)}</View><View style={styles.heroProgress}>{progress}<View accessible accessibilityLabel={elapsedLabel} accessibilityValue={{ text: elapsed }} style={styles.elapsedRow}><AppText tone="caption" maxFontSizeMultiplier={font.scale.stageMax} muted style={styles.elapsedClock}>{known ? elapsed : '—'}</AppText><AppText tone="caption" maxFontSizeMultiplier={font.scale.stageMax} muted numberOfLines={1}>{elapsedLabel}</AppText></View></View></>
        : <><View style={styles.timeRow}>{clock('elapsed')}{clock('remaining')}</View>{progress}</>}
    </Surface><Surface style={styles.compactSurface}><View style={[uiStyles.row, compact && { alignItems: 'flex-start' }]}><AppText tone="eyebrow" maxFontSizeMultiplier={font.scale.stageMax} muted>{t('run.next')}</AppText>{feedback ? <AppText tone="caption" maxFontSizeMultiplier={font.scale.stageMax} numberOfLines={compact ? 2 : 1} adjustsFontSizeToFit accessibilityLabel={`${t('run.next')}: ${nextName}. ${feedback}`} accessibilityLiveRegion="polite" style={[styles.nextName, compact && styles.compactNextName, uiStyles.grow, { color: colors.warning }]}>{feedback}</AppText>
      // The name and what the end of this song does. Both lines keep their height, so nothing moves when the text changes.
      : <View style={[uiStyles.grow, compact && styles.compactNextName]}><AppText tone={compact ? 'caption' : 'label'} maxFontSizeMultiplier={font.scale.stageMax} numberOfLines={1} adjustsFontSizeToFit accessibilityLabel={nextName} style={compact ? styles.compactLine : styles.nextName}>{nextName}</AppText><AppText testID="run-outlook" tone="caption" maxFontSizeMultiplier={font.scale.stageMax} muted numberOfLines={1} adjustsFontSizeToFit style={styles.compactLine}>{outlook}</AppText></View>}</View></Surface>
  </View>
}

export { RehearsalScreen } from './rehearsal-screen'
const recommendedChecks = ['remote', 'output', 'battery', 'notifications', 'venue'] as const
const checkKey: Record<string, MessageKey> = { remote: 'preflight.remote', output: 'preflight.output', battery: 'preflight.battery', notifications: 'preflight.notifications', venue: 'preflight.venue' }
function CheckMark({ checked }: { checked: boolean }) {
  const colors = useThemeColors()
  return <View accessible={false} style={[styles.checkMark, checked ? { backgroundColor: colors.success, borderColor: colors.success } : { borderColor: colors.borderStrong }]}>{checked ? <AppIcon name="check" small tint={colors.canvas} /> : null}</View>
}
function CheckRow({ label, checked, disabled, onPress }: { label: string; checked: boolean; disabled: boolean; onPress: () => void }) {
  const { focused, focusHandlers } = useFocusRing()
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked, disabled }} disabled={disabled} onPress={onPress} {...focusHandlers} style={({ pressed }) => [styles.checkRow, pressed && styles.press, disabled && { opacity: opacity.disabled }, focused && uiStyles.focusRing]}><CheckMark checked={checked} /><AppText style={uiStyles.grow}>{label}</AppText></Pressable>
}
export function PreflightScreen({ promotion }: NonLiveScreenProps = {}) {
  const identities = useShowIdentities()
  const router = useRouter(); const mounted = useMounted(); const { t } = useI18n(); const { show, set, libraryState, checks, toggleCheck, rehearsed, setRehearsed, session, armShow, prepareTouchSession, busy } = useApp()
  const [diagnostics, setDiagnostics] = useState(false)
  const canPrepare = !!show && !!set?.cueOrder.length && rehearsed && session.engineAvailable && session.phase !== 'preparing' && !busy
  const needsTouch = needsControllerPreparationFallback(show, set, libraryState.controllerProfiles)
  const canArm = canPrepare && !needsTouch
  const checksDisabled = busy || session.phase === 'preparing'
  // An observed result shown beside the performer's own answer. It never gates Arm by
  // itself: arming compiles again and refuses on failure, so this only reports what Arm will find.
  const automatic = useMemo(() => {
    if (!show || !set?.cueOrder.length) return null
    // Mirror what preparation compiles: the touch fallback prepares without the saved remote
    // profile (AppProvider's touchShow), so its controller issues are not reported as refusals.
    const { controllerProfileId: _savedProfile, ...touchShow } = show
    try { return compileRunSnapshot(needsTouch ? touchShow : show, set.id, libraryState.controllerProfiles) } catch { return null }
  }, [libraryState.controllerProfiles, needsTouch, set, show])
  const armHelp = !set?.cueOrder.length ? t('edge.playlistEmpty') : !session.engineAvailable ? t('preflight.engineUnavailable') : !rehearsed ? t('ready.answerFirst') : needsTouch ? t('remote.touchTitle') : canArm ? t('use.preflight.ready') : t('common.loading')
  // Only after the app itself was closed mid-show. A separate choice: Arm always starts from the beginning.
  const setId = set?.id
  // The offer expires while Preflight may stay open, so look again every minute and just before arming.
  const [checkedAt, setCheckedAt] = useState(() => Date.now())
  useEffect(() => { const timer = setInterval(() => setCheckedAt(Date.now()), 60_000); return () => clearInterval(timer) }, [])
  const savedPlace = useMemo(() => readRunCheckpoint(show, setId, checkedAt), [checkedAt, setId, show])
  // Name the song arming will really start: a place in a song's last moment belongs to the next one.
  const shownPlace = savedPlace && show && set ? armablePlace(savedPlace, { cues: show.cues, cueOrder: set.cueOrder }) : savedPlace
  const savedCue = shownPlace ? show?.cues[shownPlace.cueId] : undefined
  const savedClock = shownPlace?.positionMs ? listClock(shownPlace.positionMs / (savedCue?.type === 'audio' ? savedCue.playbackRate ?? 1 : 1)) : null
  const savedPlaceLabel = savedPlace ? [t('checkpoint.arm'), ...(savedClock ? [savedClock] : []), savedCue?.name ?? shownPlace?.cueId].join(' · ') : ''
  const armFromPlace = async () => {
    if (!show || !set) return
    const place = readRunCheckpoint(show, set.id)
    if (!place) { setCheckedAt(Date.now()); return }
    const armed = needsTouch ? await prepareTouchSession('performance', { showId: show.id, setId: set.id, revisionId: show.revisionId }, place) : await armShow(place)
    if (armed && mounted.current) { router.dismissAll(); router.replace('/run') }
  }
  const renderCheck = (key: string) => <CheckRow key={key} label={t(checkKey[key]!)} checked={Boolean(checks[key])} disabled={checksDisabled} onPress={() => toggleCheck(key)} />
  return <AppShell current="/preflight" footer={promotion} actionBar={<><AppText tone="caption" muted accessibilityLiveRegion="polite" style={styles.centered}>{armHelp}</AppText>{savedPlace && session.phase !== 'fault' ? <Button label={savedPlaceLabel} disabled={!canPrepare} accessibilityHint={armHelp} onPress={() => { void armFromPlace() }} /> : null}<Button label={t('preflight.arm')} variant="go" disabled={!canArm} state={session.phase === 'preparing' ? 'loading' : 'idle'} accessibilityHint={armHelp} onPress={() => { void armShow().then((armed) => { if (armed && mounted.current) { router.dismissAll(); router.replace('/run') } }) }} /></>}>
    <SectionHeader title={t('preflight.title')} subtitle={t('preflight.demo')} /><Surface><View style={uiStyles.row}>{show ? <CoverTile title={show.name} uri={showArtwork(show)} /> : null}<View style={uiStyles.grow}><AppText tone="label">{show?.name ?? t('common.empty')}</AppText><ShowIdentityContext identity={show ? identities.get(show.id) : undefined} /><AppText tone="caption" muted>{set?.name ?? t('preflight.resolve')}</AppText></View></View>{session.engineAvailable ? null : <Badge label={t('preflight.engineUnavailable')} tone="warning" />}</Surface><OperationStatus />
    {session.phase === 'fault' ? <Surface><AppText>{t('common.errorHelp')}</AppText><Button label={t('common.diagnostics')} expanded={diagnostics} onPress={() => setDiagnostics(!diagnostics)} />{diagnostics ? <AppText selectable>{session.detail}</AppText> : null}</Surface> : null}
    {/* The choice sits beside Arm show, so answering the question never leaves only the start-over button in view. */}
    {savedPlace && session.phase !== 'fault' ? <StatusBanner tone="warning" title={t('checkpoint.title')} body={t('checkpoint.body')} /> : null}
    {automatic ? <StatusBanner tone={automatic.ok ? 'success' : 'warning'} title={automatic.ok ? t('edge.preflight.autoPass') : t('edge.preflight.autoFail', { count: automatic.issues.length })}>{automatic.ok ? null : <Disclosure title={t('common.diagnostics')}><AppText selectable tone="caption">{automatic.issues.map((issue) => issue.message).join('\n')}</AppText></Disclosure>}</StatusBanner> : null}
    <SectionCard icon="shield" title={t('ready.question')} caption={t('ready.questionHelp')}><CheckRow label={t('ready.yes')} checked={rehearsed} disabled={checksDisabled || !set?.cueOrder.length} onPress={() => setRehearsed(!rehearsed)} />{rehearsed ? <AppText tone="caption" muted>{t('ready.remembered')}</AppText> : null}</SectionCard>
    <ControllerPreparationFallback purpose="performance" disabled={!canPrepare} hint={armHelp} onPrepared={() => { if (mounted.current) { router.dismissAll(); router.replace('/run') } }} />
    {/* Silent mode does not mute show music, so the volume reminder is never behind a tap. */}
    <SectionCard icon="music" title={t('use.audio.title')} caption={t('use.audio.media')}><QuietModeControl /><Disclosure title={t('quiet.limits')}><AppText tone="caption" muted>{t('use.audio.dnd')}</AppText>{Platform.OS === 'android' ? <AppText tone="caption" muted>{t('quiet.forceStop')}</AppText> : null}</Disclosure></SectionCard>
    <BackgroundReliabilityPanel />
    <Disclosure title={t('preflight.recommended')} summary={t('preflight.resolve')}><Surface>{recommendedChecks.map(renderCheck)}</Surface></Disclosure>
    {session.engineAvailable && session.phase !== 'fault' && automatic?.ok !== false ? <Disclosure title={t('common.diagnostics')}><Badge label={t('preflight.engine')} tone="success" /></Disclosure> : null}
  </AppShell>
}

/** Status row, readout, control stage and tools at their full sizes. A shorter safe area uses the compact map instead of clipping. */
const runControlStage = size.go + size.controlLarge * 2 + font.lineHeight.body + space.sm * 3
const runRegularHeight = space.md * 2 + space.xl + space.xs + size.runReadout + space.sm + runControlStage + space.xs + size.controlLarge

/** A status badge that answers "what does this mean?" with one line. The hit area is a full 48 dp. */
function BadgeButton({ label, hint, onPress }: { label: string; hint: string; onPress: () => void }) {
  const { focused, focusHandlers } = useFocusRing()
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} hitSlop={space.xs} onPress={onPress} {...focusHandlers} style={({ pressed }) => [styles.statusChip, styles.badgeButton, pressed && styles.press, focused && uiStyles.focusRing]}><Badge label={label} tone="warning" /></Pressable>
}

export function RunScreen() {
  useBlockLiveBack()
  const router = useRouter(); const { t, isRTL } = useI18n(); const colors = useThemeColors(); const viewport = useWindowDimensions(); const insets = useSafeAreaInsets()
  const landscape = viewport.width > viewport.height
  const compact = landscape || viewport.height < size.contentMax + size.control || viewport.height - insets.top - insets.bottom < runRegularHeight
  const contentWidth = Math.min(viewport.width - insets.left - insets.right, size.contentMax)
  const contentHeight = viewport.height - insets.top - insets.bottom - (compact ? space.xs : space.md) * 2
  const roomy = !compact && contentHeight >= size.runRoomy
  const paneWidth = (contentWidth - space.xs * 3) / 2
  const landscapePane = landscape ? { flex: 0, flexBasis: 'auto' as const, width: paneWidth, minWidth: paneWidth, maxWidth: paneWidth } : undefined
  const { session, error, touchGuard, blackout, setTouchGuard, setBlackout, go, panic, previous, pauseResume, voiceStatus, disarmVoice, runTask, triggerHit, recoverShow, busy } = useApp(); const { visible: timer, setVisible: setTimer } = useSessionStopwatch(); const [hitsOpen, setHitsOpen] = useState(false)
  const copy = useRunCopy(session)
  // Hits and Voice appear only when this prepared show uses them. The count is fixed for the whole run.
  const hasHits = Boolean(session.snapshot?.hitCueIds.length); const hasVoice = Boolean(session.snapshot?.voiceRules?.length) || voiceStatus?.armed === true
  const toolRows = Math.ceil((3 + Number(hasHits) + Number(hasVoice)) / 2)
  const wrappedFooter = landscape && contentHeight >= size.goCompact + (size.control + space.xs) * (2 + toolRows)
  const footerSlot = [uiStyles.grow, wrappedFooter ? styles.footerSlot : styles.footerSlotUnwrapped]
  const hasRemote = Boolean(session.snapshot?.controllerProfile?.bindings.length)
  // One line about a tapped status badge. Any change on stage takes the line back.
  const explainScope = `${session.phase}:${session.currentCueId}:${session.selectedCueId}`
  const [explained, setExplained] = useState<{ badge: 'remote' | 'output'; scope: string } | null>(null)
  const explaining = explained?.scope === explainScope ? explained.badge : null
  const explain = (badge: 'remote' | 'output') => setExplained(explaining === badge ? null : { badge, scope: explainScope })
  const recoveryRequired = ['interrupted', 'fault', 'unavailable'].includes(session.phase)
  const resumable = canGetReadyAgain(session)
  const finished = finishedRun(session)
  const canGo = !finished && ['ready', 'running', 'paused', 'fading', 'stopped'].includes(session.phase) && session.pendingCommandIds.length === 0 && (session.snapshot?.transportMode !== 'oms' || session.phase === 'paused' || (session.phase !== 'fading' && !session.countdownRemainingMs))
  const names = session.snapshot?.cues ?? {}
  const goTarget = session.phase === 'paused' ? session.currentCueId || session.selectedCueId : session.snapshot?.transportMode === 'oms' && (!session.currentCueId || ['ready', 'stopped'].includes(session.phase)) ? session.selectedCueId : session.nextCueId
  const actionLabel = session.phase === 'paused' ? t('run.resume') : session.phase === 'running' ? t('run.next') : t('run.go')
  const pausedCountdown = session.phase === 'paused' && session.countdownRemainingMs > 0
  const pausedWork = session.phase === 'paused' && session.activeVoiceCount === 0 && session.hasPendingActions === true
  const pausedHits = session.phase === 'paused' && hasOnlyIndependentVoices(session)
  const resumeDetail = pausedCountdown ? t('use.run.pausedDelay', { seconds: Math.ceil(session.countdownRemainingMs / 1000) }) : pausedWork ? t('run.scheduledActions') : pausedHits ? t('run.hits') : goTarget ? names[goTarget]?.name ?? goTarget : ''
  const continuesAt = goContinuesAt(session, goTarget)
  // On the last song GO fades it out and ends the show; a bare NEXT would not say so.
  const endsShow = session.phase === 'running' && session.snapshot?.transportMode === 'oms' && !session.nextCueId && session.currentCueId !== ''
  // After a call the same slot first makes the run ready, silently. GO stays a second, separate press.
  const goLabel = resumable ? getReadyLabel(session, t('interrupt.getReady')) : finished ? t('common.complete') : continuesAt ? `${t('run.go')} · ${continuesAt} · ${names[goTarget]?.name ?? goTarget}` : session.phase === 'paused' ? `${actionLabel}${resumeDetail ? ` · ${resumeDetail}` : ''}` : session.countdownRemainingMs > 0 ? t('run.countdown', { seconds: Math.ceil(session.countdownRemainingMs / 1000) }) : `${endsShow ? t('live.endShow') : actionLabel}${endsShow ? ` · ${t('live.fadesOut', { name: names[session.currentCueId]?.name ?? session.currentCueId })}` : goTarget ? ` · ${names[goTarget]?.name ?? goTarget}` : ''}`
  const actionHint = resumable ? t(error ? interruptionHint(error) : 'interrupt.hint') : recoveryRequired ? t('run.playbackWarning') : touchGuard ? t('run.unlock') : error ? t(operationErrorKey(error)) : session.countdownRemainingMs > 0 ? t(session.phase === 'paused' ? 'use.run.pausedDelay' : 'run.countdown', { seconds: Math.ceil(session.countdownRemainingMs / 1000) }) : session.pendingCommandIds.length || session.phase === 'fading' ? t('use.run.wait') : session.phase === 'paused' ? t('use.run.resume') : finished ? t('use.run.finished') : explaining ? t(explaining === 'remote' ? 'live.remoteHelp' : 'live.outputHelp') : session.phase === 'running' ? copy.nextHint : continuesAt ? t('interrupt.continues', { time: continuesAt }) : copy.endedHint ?? t('use.run.ready')
  // Blackout is a low-light stage, not just a darker canvas: GO and routine tools dim in place.
  // Panic, Guard and the blackout exit keep their normal treatment; recovery breaks blackout visibly.
  const dim = blackout && !recoveryRequired
  const compactFeedback = compact && (recoveryRequired || touchGuard || error || session.countdownRemainingMs > 0 || session.pendingCommandIds.length || session.phase === 'fading' || finished || explaining) ? actionHint : undefined
  return <SafeAreaView style={[styles.runShell, { backgroundColor: blackout ? color.blackout : colors.canvas, direction: isRTL ? 'rtl' : 'ltr' }]}><View style={[styles.runContent, { width: contentWidth }, compact && styles.compactRunContent, landscape && styles.landscapeRun]}>
    <View accessibilityElementsHidden={hitsOpen} importantForAccessibility={hitsOpen ? 'no-hide-descendants' : 'auto'} style={[styles.statusPane, roomy && styles.statusPaneRoomy, { direction: isRTL ? 'rtl' : 'ltr' }, landscapePane]}><View style={styles.stageStatus}><View style={styles.statusChip}><Badge label={finished ? t('common.complete') : t(`state.${session.phase}` as MessageKey)} tone={finished || canGo ? 'success' : 'warning'} /></View>{hasRemote ? <BadgeButton label={t('run.remoteUnverified')} hint={t('live.remoteHelp')} onPress={() => explain('remote')} /> : null}<BadgeButton label={t('run.outputUnverified')} hint={t('live.outputHelp')} onPress={() => explain('output')} /></View>
      {blackout && !recoveryRequired ? <Surface style={{ ...styles.blackoutPanel, ...(roomy ? { flex: 1, height: undefined } : { height: compact ? size.runReadoutCompact : size.runReadout }) }}><Badge label={t('run.blackoutOn')} tone="warning" /><AppText tone="title" numberOfLines={1} adjustsFontSizeToFit style={styles.blackoutTitle}>{names[session.currentCueId]?.name ?? t('common.ready')}</AppText></Surface> : <CueDeck compact={compact} roomy={roomy} feedback={compactFeedback} finished={finished} outlook={copy.outlookLine} />}
    </View>
    <View style={[styles.controlsPane, roomy && styles.controlsPaneRoomy, landscapePane]}><View style={[styles.controlStage, compact && styles.controlStageCompact]}><View style={styles.buttonRow}><View style={uiStyles.grow}><Button label={copy.back.label} detail={copy.back.detail} accessibilityLabel={copy.back.accessibilityLabel} accessibilityHint={copy.back.hint} compact={compact} stageSafe icon="previous" dimmed={dim} disabled={touchGuard || !copy.back.available} onPress={() => { previous(); haptics.stage() }} /></View><View style={uiStyles.grow}><Button label={t('run.fade', { seconds: copy.duration(session.snapshot?.panicFadeMs ?? 2000) })} compact={compact} stageSafe variant="danger" onPress={() => { panic(); router.push('/recovery'); haptics.stage() }} /></View></View>
      <Button label={goLabel} compact={compact} variant="go" dimmed={dim} disabled={resumable ? busy : touchGuard || !canGo || (!goTarget && !['running', 'paused'].includes(session.phase))} onPress={() => { if (resumable) void recoverShow(); else go(); haptics.stage() }} />
      <View style={styles.buttonRow}><View style={uiStyles.grow}><Button label={touchGuard ? t('run.guardOn') : t('run.guard')} compact={compact} stageSafe variant="tool" icon="lock" accessibilityHint={touchGuard ? t('run.unlock') : undefined} onPress={() => { if (!touchGuard) setTouchGuard(true) }} onLongPress={() => { if (touchGuard) setTouchGuard(false) }} onAccessibilityActivate={() => setTouchGuard(!touchGuard)} state={touchGuard ? 'confirmed' : 'idle'} /></View><View style={uiStyles.grow}><Button label={blackout ? t('run.blackoutOn') : t('run.blackout')} compact={compact} stageSafe variant="tool" icon="moon" disabled={touchGuard && !blackout} onPress={() => { if (blackout) { setBlackout(false); setTouchGuard(false) } else setBlackout(true) }} state={blackout ? 'confirmed' : 'idle'} /></View></View>{compact ? null : <View style={styles.guardMessage}><AppText tone="caption" muted numberOfLines={1} adjustsFontSizeToFit accessibilityLiveRegion="polite">{actionHint}</AppText></View>}</View>
      <View key={wrappedFooter ? 'wrapped-tools' : 'single-row-tools'} style={[styles.statusFoot, wrappedFooter && styles.wrappedFooter]}>
        {hasHits ? <View style={footerSlot}><Button label={t('polish.hits')} accessibilityLabel={t('run.hits')} compact={compact} stageSafe stacked icon="bolt" dimmed={dim} disabled={touchGuard} variant="tool" expanded={hitsOpen} onPress={() => { setHitsOpen(!hitsOpen); setTimer(false) }} /></View> : null}
        <View style={footerSlot}><Button label={session.phase === 'paused' ? t('run.resume') : t('run.pause')} compact={compact} stageSafe stacked icon={session.phase === 'paused' ? 'play' : 'pause'} dimmed={dim} disabled={touchGuard || !canPauseResumeSession(session)} variant="tool" onPress={pauseResume} /></View>
        <View style={footerSlot}><Button label={t('edge.timer.short')} accessibilityLabel={t('timer.title')} compact={compact} stageSafe stacked icon="clock" dimmed={dim} disabled={touchGuard} variant="tool" expanded={timer} onPress={() => { setTimer(!timer); setHitsOpen(false) }} /></View>
        {hasVoice ? <View style={footerSlot}><Button label={voiceStatus?.armed ? t('edge.voice.disarmShort') : t('voice.off')} accessibilityLabel={voiceStatus?.armed ? t('voice.disarm') : t('voice.off')} compact={compact} stageSafe stacked icon="mic" dimmed={dim && !voiceStatus?.armed} disabled={!voiceStatus?.armed} variant={voiceStatus?.armed ? 'danger' : 'tool'} onPress={() => { void runTask(disarmVoice, { silent: true }, true) }} /></View> : null}
        {/* Opening Recovery changes nothing by itself: the sound goes on until the performer chooses there. */}
        <View style={footerSlot}><Button label={t('run.recovery')} compact={compact} stageSafe stacked icon="list" dimmed={dim} disabled={touchGuard && !recoveryRequired} variant={recoveryRequired ? 'secondary' : 'tool'} onPress={() => { router.push('/recovery') }} /></View>
      </View>
    </View>{hitsOpen ? <View style={[styles.timerSafeArea, { height: compact ? size.runReadoutCompact + size.control : size.runReadout + size.controlLarge }, landscape && { width: '48%' }]}><Surface raised style={uiStyles.grow}><View style={uiStyles.row}><AppText tone="label" style={uiStyles.grow}>{t('run.hits')}</AppText>{session.snapshot ? <VoiceCapacity active={session.activeVoiceCount} limit={session.snapshot.voiceLimit} stageSafe /> : null}</View>
      {/* Sound-producing Hits keep complete labels and are spaced apart against accidental neighbours. */}
      <FlatList testID="run-hit-list" style={styles.hitViewport} contentContainerStyle={styles.hitList} data={session.snapshot?.hitCueIds ?? []} keyExtractor={(id) => id}
        initialNumToRender={8} maxToRenderPerBatch={8} windowSize={7} removeClippedSubviews={false}
        renderItem={({ item: id }) => <Button label={names[id]?.name ?? id} disabled={touchGuard || recoveryRequired || session.phase === 'paused'} accessibilityHint={session.phase === 'paused' ? t('use.run.resume') : undefined} onPress={() => triggerHit(id)} />} />
      <Button label={t('common.cancel')} onPress={() => setHitsOpen(false)} /></Surface></View> : null}<View pointerEvents={timer ? 'box-none' : 'none'} style={[styles.timerSafeArea, { height: compact ? size.runReadoutCompact + size.control : size.runReadout + size.controlLarge }, landscape && { width: '48%' }, !timer && styles.hiddenTimer]}><FloatingStopwatch visible={timer} availableWidth={contentWidth * (landscape ? 0.48 : 1)} availableHeight={compact ? size.runReadoutCompact + size.control : size.runReadout + size.controlLarge} onHide={() => setTimer(false)} /></View>
  </View></SafeAreaView>
}

export function RecoveryScreen() {
  useBlockLiveBack()
  const router = useRouter(); const mounted = useMounted(); const { t } = useI18n(); const { replay, previous, skip, selectCue, startCue, panic, stopAll, exitShow, session, voiceStatus, disarmVoice, runTask, recoverShow, error } = useApp()
  const selectedId = session.selectedCueId
  const viewport = useWindowDimensions()
  const [typing, setTyping] = useState(() => Keyboard.isVisible() === true)
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setTyping(true))
    const hidden = Keyboard.addListener('keyboardDidHide', () => setTyping(false))
    return () => { shown.remove(); hidden.remove() }
  }, [])
  const landscape = viewport.width > viewport.height
  const keyboardOnly = typing && landscape
  const scope = session.snapshot ? `${session.snapshot.showId}:${session.snapshot.revisionId}:${session.snapshot.setId}:${session.sessionPurpose}` : 'unprepared'
  // A native selection invalidates old commands, not the operator's search.
  const commandScope = `${scope}:${session.nativeGeneration}`
  const [filter, setFilter] = useState({ scope, query: '' })
  const query = filter.scope === scope ? filter.query : ''
  const recoveryHeaderHeight = useRef(0)
  const [leaving, setLeaving] = useState(false)
  const leavingRef = useRef(false)
  const recoveryRequired = ['interrupted', 'fault', 'unavailable'].includes(session.phase)
  const playbackDisabled = leaving || !session.snapshot || !['ready', 'running', 'paused', 'fading', 'stopped'].includes(session.phase)
  const intent = useRef({ scope: commandScope, snapshot: session.snapshot, selectedId, phase: session.phase, disabled: playbackDisabled, pending: session.pendingCommandIds.length > 0 })
  useLayoutEffect(() => {
    intent.current = { scope: commandScope, snapshot: session.snapshot, selectedId, phase: session.phase, disabled: playbackDisabled, pending: session.pendingCommandIds.length > 0 }
  }, [playbackDisabled, commandScope, selectedId, session.phase, session.pendingCommandIds.length, session.snapshot])
  const currentIntent = () => mounted.current && !leavingRef.current && intent.current.scope === commandScope && intent.current.snapshot === session.snapshot && !intent.current.disabled
  const perform = (command: () => number | null) => { if (currentIntent() && !intent.current.pending) command() }
  const leave = async (destination: '/' | '/help' | '/rehearsal' | '/preflight', stopFirst = false) => {
    if (!mounted.current || leavingRef.current || intent.current.scope !== commandScope || intent.current.snapshot !== session.snapshot) return null
    leavingRef.current = true; setLeaving(true)
    try {
      if (stopFirst) stopAll()
      if (!await exitShow()) throw new Error('PLAYBACK_FAULT: Silent shutdown could not be confirmed. Retry before preparing again.')
      const latest = intent.current
      const sameOwner = (latest.scope === commandScope && latest.snapshot === session.snapshot) || (latest.snapshot === null && ['idle', 'unavailable'].includes(latest.phase))
      if (mounted.current && sameOwner && latest.phase !== 'preparing') { router.dismissAll(); router.replace(destination) }
    } finally { leavingRef.current = false; if (mounted.current) setLeaving(false) }
  }
  const resumable = canGetReadyAgain(session)
  const [refused, setRefused] = useState(false)
  const getReady = async (fromBeginning = false) => {
    if (!mounted.current || leavingRef.current) return
    leavingRef.current = true; setLeaving(true); setRefused(false); Keyboard.dismiss()
    const destination = session.sessionPurpose === 'rehearsal' ? '/rehearsal' : '/run'
    try {
      const ready = await recoverShow(fromBeginning)
      if (mounted.current) { if (ready) { router.dismissAll(); router.replace(destination) } else setRefused(true) }
    }
    finally { leavingRef.current = false; if (mounted.current) setLeaving(false) }
  }
  const recheck = () => leave(session.sessionPurpose === 'rehearsal' ? '/rehearsal' : '/preflight')
  const matches = useMemo(() => (session.snapshot?.cueOrder ?? []).map((id, index) => ({ id, index }))
    .filter(({ id }) => collectionSearchMatches(query, session.snapshot?.cues[id]?.name ?? id)), [query, session.snapshot])
  const selectedCue = session.snapshot?.cues[selectedId]
  // Schema v1 replays by triggering the song again, which a paused engine refuses (ShowSession returns null).
  const legacyTransport = session.snapshot?.schemaVersion !== 2
  // Previous and Skip are OMS pointer commands; ShowSession drops them on a schema v1 run.
  const pointerDisabled = playbackDisabled || session.pendingCommandIds.length > 0 || legacyTransport
  const replayDisabled = playbackDisabled || session.pendingCommandIds.length > 0 || !(session.selectedCueId || session.currentCueId) || (legacyTransport && session.phase === 'paused')
  const startDisabled = playbackDisabled || !selectedCue || session.pendingCommandIds.length > 0
  const startSelected = () => { if (currentIntent() && !startDisabled && !intent.current.pending && intent.current.selectedId === selectedId) { Keyboard.dismiss(); startCue(selectedId) } }
  const header = <View style={uiStyles.gap} onLayout={(event) => { recoveryHeaderHeight.current = event.nativeEvent.layout.height }}><OperationStatus nativeRecoveryHandled={recoveryRequired} />
    <Surface raised><View style={uiStyles.row}>{session.snapshot?.showName ? <AppText tone="label" numberOfLines={2} style={uiStyles.grow}>{session.snapshot.showName}</AppText> : null}<Badge label={t(`state.${session.phase}` as MessageKey)} tone="warning" /></View>{resumable ? <><AppText accessibilityLiveRegion="polite">{t('interrupt.body')}</AppText>{refused ? <StatusBanner title={t(interruptionHint(error ?? ''))} tone="warning" /> : null}<Button label={getReadyLabel(session, t('interrupt.getReady'))} variant="primary" disabled={leaving} state={leaving ? 'loading' : 'idle'} onPress={() => { void getReady() }} />{stoppedPlace(session)?.clock ? <Button label={t('interrupt.fromStart')} disabled={leaving} onPress={() => { void getReady(true) }} /> : null}</> : null}{recoveryRequired ? <>{resumable ? null : <AppText accessibilityLiveRegion="polite">{t('use.audio.recovery')}</AppText>}<Button label={t('use.audio.recheck')} variant={resumable ? 'ghost' : 'primary'} disabled={leaving} state={leaving ? 'loading' : 'idle'} onPress={() => { void runTask(recheck, { silent: true }) }} /></> : null}{voiceStatus?.armed ? <Button label={t('voice.disarm')} icon="mic" variant="danger" onPress={() => { void runTask(disarmVoice, { silent: true }, true) }} /> : null}{resumable ? null : <Button label={t('recovery.armed')} disabled={playbackDisabled} onPress={() => { if (currentIntent()) { router.dismissAll(); router.replace(session.sessionPurpose === 'rehearsal' ? '/rehearsal' : '/run') } }} />}</Surface>
    <SectionCard icon="list" title={t('command.SELECT')}>{/* With nothing selected mid-show, the silent-selection help below is the instruction; never an import prompt. */}{selectedCue ? <CueTitle tone="label" name={selectedCue.name} /> : <AppText tone="label" muted>{t('edge.noSelection')}</AppText>}<View style={styles.recoveryTransport}><View style={styles.transportSlot}><Button label={t('command.PREVIOUS')} stacked fit icon="previous" disabled={pointerDisabled} onPress={() => perform(previous)} /></View><View style={styles.transportSlot}><Button label={t('recovery.replay')} stacked fit icon="rehearse" disabled={replayDisabled} onPress={() => perform(replay)} /></View><View style={styles.transportSlot}><Button label={t('recovery.skip')} stacked fit icon="next" disabled={pointerDisabled} onPress={() => perform(skip)} /></View></View><Button label={t('recovery.select')} icon="play" variant="primary" disabled={startDisabled} onPress={startSelected} /><AppText tone="caption" muted>{t('practice.selectionHelp')}</AppText></SectionCard>
    <Surface><Button label={t('recovery.silent')} disabled={leaving} onPress={() => { void runTask(() => leave('/help', true), { silent: true }) }} /><Button label={t('recovery.exit')} variant="danger" disabled={leaving} onPress={() => { void runTask(() => leave('/'), { silent: true }) }} /></Surface>
    <Disclosure title={t('common.diagnostics')}><Surface><AppText selectable muted>{session.detail}</AppText>{session.snapshot ? <VoiceCapacity active={session.activeVoiceCount} limit={session.snapshot.voiceLimit} /> : null}{!voiceStatus?.armed ? <Badge label={t('voice.off')} /> : null}</Surface></Disclosure>
  </View>
  return <AppShell current="/more" scroll={false} hideNavigation allowCriticalKeyboard footer={<View style={[styles.recoverySafety, typing && { paddingVertical: 0 }]}><View style={uiStyles.grow}><Button stageSafe label={t('recovery.stop')} variant="danger" onPress={stopAll} /></View><View style={uiStyles.grow}><Button stageSafe label={t('recovery.fade')} variant="danger" onPress={panic} /></View></View>}>
    <View style={typing ? { gap: 0 } : uiStyles.gap}>{typing ? null : landscape ? <View style={uiStyles.row}><AppText tone="label" accessibilityRole="header">{t('recovery.title')}</AppText><Badge label={t('use.library.results', { count: matches.length, total: session.snapshot?.cueOrder.length ?? 0 })} /></View> : <SectionHeader title={t('recovery.title')} subtitle={t('recovery.subtitle')} />}<CollectionSearch compact={typing || landscape} value={query} onChange={(value) => setFilter({ scope, query: value })} label={t('finder.search')} resultCount={matches.length} totalCount={session.snapshot?.cueOrder.length ?? 0} /></View>
    <View style={[uiStyles.grow, keyboardOnly && { display: 'none' }]} accessibilityElementsHidden={keyboardOnly} importantForAccessibility={keyboardOnly ? 'no-hide-descendants' : 'auto'}>
    <CollectionViewport sections={[{ key: 'recovery', data: matches, heading: !matches.length && query.trim() ? <View style={uiStyles.gap}><AppText muted>{t('use.library.noCues')}</AppText><AppText tone="caption" muted>{t('use.library.searchHelp')}</AppText></View> : null }]} resetKey={`${query}:${typing}`} scopeKey={scope} getResetOffset={() => query.trim() ? recoveryHeaderHeight.current : 0} header={header} footer={<View />}
      keyExtractor={(row) => row.id} renderItem={(row, index) => {
        const cue = session.snapshot?.cues[row.id]
        const name = cue?.name ?? row.id
        const selected = selectedId === row.id
        return <CollectionRow title={name} label={`${String(row.index + 1).padStart(2, '0')} · ${name}`} hint={t('practice.selectionHelp')} selected={selected} disabled={playbackDisabled} last={index === matches.length - 1}
          leading={<AppText tone="caption" muted>{String(row.index + 1).padStart(2, '0')}</AppText>} onPress={() => { if (currentIntent() && !intent.current.pending) { Keyboard.dismiss(); selectCue(row.id) } }}
          action={selected ? <IconButton label={`${t('recovery.select')} · ${name}`} icon="play" emphasis disabled={startDisabled} onPress={startSelected} /> : null} />
      }} /></View>
  </AppShell>
}

export const languageNames = { en: 'English', he: 'עברית', es: 'Español', fr: 'Français', de: 'Deutsch', it: 'Italiano', pt: 'Português', ru: 'Русский', ja: '日本語', ar: 'العربية' } as const
export function LanguagePicker() {
  const { library, libraryState, runTask, busy } = useApp()
  return <View style={uiStyles.wrap}>{(Object.keys(languageNames) as (keyof typeof languageNames)[]).map((locale) => <ChoiceChip key={locale} label={languageNames[locale]} accessibilityLanguage={locale} disabled={busy || libraryState.status !== 'ready'} selected={libraryState.settings.locale === locale} onPress={() => { void runTask(() => library.updateSettings({ locale })) }} />)}</View>
}
function ThemeTile({ theme, selected, stacked, unavailable, onPress, onTextLayout }: { theme: 'darkBlue' | 'purpleNight' | 'cobra'; selected: boolean; stacked: boolean; unavailable: boolean; onPress: () => void; onTextLayout: ((event: NativeSyntheticEvent<TextLayoutEventData>) => void) | undefined }) {
  const { t } = useI18n(); const palette = themeColors[theme]; const { focused, focusHandlers } = useFocusRing()
  return <Pressable accessibilityRole="button" accessibilityLabel={t(`theme.${theme}`)} accessibilityState={{ selected, disabled: unavailable }} disabled={unavailable} onPress={onPress} {...focusHandlers} style={({ pressed }) => [styles.themeOption, { flex: stacked ? undefined : 1, minWidth: size.control, gap: space.xs, backgroundColor: palette.canvas, borderColor: selected ? palette.accent : palette.borderSubtle, opacity: unavailable ? opacity.disabled : 1 }, pressed && { backgroundColor: palette.surfaceRaised }, focused && uiStyles.focusRing]}><View accessible={false} style={{ height: size.controlLarge, backgroundColor: palette.surface, padding: space.xs, borderRadius: radius.sm, justifyContent: 'space-between' }}><View style={{ width: '70%', height: space.xxs, borderRadius: radius.round, backgroundColor: palette.textMuted }} /><View style={{ width: '45%', height: space.xxs, borderRadius: radius.round, backgroundColor: palette.border }} /><View style={{ height: space.sm, borderRadius: radius.sm, backgroundColor: palette.accent }} /></View><AppText tone="caption" onTextLayout={onTextLayout} style={{ color: selected ? palette.accent : palette.textMuted, width: '100%', alignSelf: 'stretch', lineHeight: undefined }}>{selected ? '✓ ' : ''}{t(`theme.${theme}`)}</AppText></Pressable>
}
function ThemePicker() {
  const { t } = useI18n(); const { library, libraryState, runTask, busy } = useApp(); const viewport = useWindowDimensions()
  const themes = ['darkBlue', 'purpleNight', 'cobra'] as const
  // Three previews share a phone row only while every name fits whole ("Dunkelblau", "Фиолетовая" can't at ~60 dp).
  const fallback = useWordBreakFallback(themes.map((theme) => t(`theme.${theme}`)).join('\u0000'))
  const unavailable = busy || libraryState.status !== 'ready'; const stacked = viewport.fontScale > font.scale.stageMax || viewport.width < size.control * 7 || fallback.broken
  return <View onLayout={fallback.onLayout} style={stacked ? uiStyles.gap : [uiStyles.row, { alignItems: 'stretch' }]}>{themes.map((theme) => (
    <ThemeTile key={theme} theme={theme} selected={libraryState.settings.theme === theme} stacked={stacked} unavailable={unavailable} onTextLayout={stacked ? undefined : fallback.onTextLayout} onPress={() => { void runTask(() => library.updateSettings({ theme })) }} />
  ))}</View>
}
/**
 * Panic fade length. Every step used to start a save that set `busy`, so quick
 * taps were silently dropped. The slider now shows the operator's latest value
 * immediately and saves only the newest value once the previous save settles.
 */
function PanicFadeSetting({ show }: { show: NonNullable<ReturnType<typeof useApp>['show']> }) {
  const { t, locale } = useI18n(); const { library, libraryState, runTask, busy } = useApp(); const mounted = useMounted()
  const [draft, setDraft] = useState<number | null>(null); const [settled, setSettled] = useState(0)
  const saving = useRef(false)
  const decimal = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), [locale])
  // Saves wait for every other task (including import/restore) and for their own predecessor; only the newest draft is written.
  // Each distinct value is written at most once; a draft clears when the save it started settles (success or failure).
  useEffect(() => {
    if (draft === null || busy || saving.current) return
    const target = draft; saving.current = true
    void runTask(async () => { const latest = library.getSnapshot().shows.find((candidate) => candidate.id === show.id); if (latest && latest.panicFadeMs !== target) await library.saveShow({ ...latest, panicFadeMs: target }) })
      .finally(() => { saving.current = false; if (mounted.current) { setDraft((current) => current === target ? null : current); setSettled((count) => count + 1) } })
  }, [busy, draft, library, mounted, runTask, settled, show.id])
  const valueMs = draft ?? show.panicFadeMs
  const seconds = (milliseconds: number) => decimal.format(milliseconds / 1000)
  return <Disclosure title={t('command.PANIC_FADE')} leading={<IconTile icon="stop" tone="warm" />} summary={`${t('run.fade', { seconds: seconds(valueMs) })} · ${show.name}`}><Surface><ValueSlider label={t('editor.fadeOut')} value={valueMs / 1000} min={0} max={30} step={0.1} disabled={libraryState.status !== 'ready'} formatValue={(value) => `${seconds(value * 1000)} s`} onChange={(value) => setDraft(Math.round(value * 1000))} /></Surface></Disclosure>
}
export function SettingsScreen({ promotion, commerceControls }: SettingsScreenProps = {}) {
  const { t } = useI18n(); const router = useRouter(); const { libraryState, show, busy } = useApp()
  const [section, setSection] = useState<'appearance' | 'backup' | 'more'>('appearance')
  return <AppShell current="/more" navigationRoute="/settings" footer={promotion}><SectionHeader title={t('settings.title')} subtitle={t('settings.subtitle')} /><OperationStatus /><Segments options={[{ value: 'appearance', label: t('settings.appearance') }, { value: 'backup', label: t('settings.backup') }, { value: 'more', label: t('use.settings.tools') }]} selected={section} onChange={setSection} disabled={busy} />
    {section === 'appearance' ? <><SectionCard icon="contrast" title={t('settings.appearance')}><ThemePicker /></SectionCard><Disclosure title={t('settings.language')} summary={languageNames[libraryState.settings.locale]} leading={<IconTile icon="globe" />}><Surface><LanguagePicker /></Surface></Disclosure></> : null}
    <View style={section === 'backup' ? undefined : { display: 'none' }} accessibilityElementsHidden={section !== 'backup'} importantForAccessibility={section === 'backup' ? 'auto' : 'no-hide-descendants'}><BackupPanel /></View>
    {section === 'more' ? <><SectionCard icon="moon" title={t('use.audio.title')}><QuietModeControl /></SectionCard><BackgroundReliabilityPanel /></> : null}
    {section === 'more' ? <>{show ? <PanicFadeSetting key={show.id} show={show} /> : null}<SectionCard title={t('setup.optional')}><TaskRow icon="remote" label={t('controllers.title')} onPress={() => router.push('/controllers' as never)} /><TaskRow icon="key" label={t('ai.keys')} onPress={() => router.push('/provider-keys' as never)} /><TaskRow icon="display" label={t('visual.title')} onPress={() => router.push('/audience-display' as never)} /><TaskRow icon="help" label={t('help.title')} onPress={() => router.push('/help' as never)} /></SectionCard>{commerceControls}</> : null}
  </AppShell>
}
export function OnboardingScreen() {
  const { t } = useI18n(); const router = useRouter(); const mounted = useMounted(); const { library, runTask, busy, libraryState } = useApp()
  return <AppShell current="/" hideNavigation actionBar={<Button label={t('onboarding.finish')} variant="primary" disabled={busy || libraryState.status !== 'ready'} onPress={() => { void runTask(async () => { await library.updateSettings({ onboardingCompleted: true }); if (mounted.current) router.replace('/') }) }} />}><StudioMasthead /><StudioWelcome title={t('onboarding.title')} body={t('onboarding.body')} /><OperationStatus /><SectionCard icon="globe" title={t('settings.language')}><LanguagePicker /></SectionCard><SectionCard icon="play" title={t('nav.run')}><WorkflowStep number={1} title={t('nav.library')} detail={t('builder.import')} /><WorkflowStep number={2} title={t('nav.rehearsal')} detail={t('rehearsal.subtitle')} /><WorkflowStep number={3} title={t('preflight.arm')} detail={t('preflight.resolve')} /></SectionCard></AppShell>
}
export { HelpScreen } from './help-screen'
export function MoreScreen() {
  const router = useRouter(); const { t } = useI18n()
  return <AppShell current="/more"><SectionHeader title={t('refine.backstage')} subtitle={t('workflow.moreHelp')} />
    <SectionLabel title={t('more.showTools')} /><ToolGrid items={[
      { id: 'rehearsal', title: t('nav.rehearsal'), icon: 'rehearse', tone: 'green', onPress: () => router.push('/rehearsal') },
      { id: 'controllers', title: t('more.controllers'), icon: 'remote', tone: 'purple', onPress: () => router.push('/controllers') },
      { id: 'visuals', title: t('visual.title'), icon: 'display', onPress: () => router.push('/audience-display' as never) },
      { id: 'voice', title: t('voice.title'), icon: 'mic', tone: 'green', onPress: () => router.push('/voice' as never) },
    ]} />
    <SectionLabel title={t('more.music')} /><ToolGrid items={[
      { id: 'find', title: t('finder.title'), icon: 'music', tone: 'warm', onPress: () => router.push('/find-music' as never) },
      { id: 'downloads', title: t('download.history'), icon: 'download', onPress: () => router.push('/downloads' as never) },
      { id: 'assistant', title: t('ai.title'), icon: 'sparkle', tone: 'purple', onPress: () => router.push('/assistant' as never) },
      { id: 'music', title: t('music.title'), icon: 'waveform', tone: 'warm', onPress: () => router.push('/music' as never) },
    ]} />
    <Surface><TaskRow icon="sliders" label={t('more.settings')} onPress={() => router.push('/settings' as never)} /><TaskRow icon="help" label={t('help.title')} onPress={() => router.push('/help' as never)} /></Surface>
  </AppShell>
}
const styles = StyleSheet.create({
  readoutRoomy: { flex: 1, height: undefined, minHeight: 0, gap: space.sm }, statusPaneRoomy: { flex: 1, minHeight: 0 }, controlsPaneRoomy: { flex: 0, flexBasis: 'auto' }, statusChip: { flexShrink: 1 }, badgeButton: { minWidth: space.xl, minHeight: space.xl, justifyContent: 'center', borderRadius: radius.round },
  heroTimeRow: { flexDirection: 'row', direction: 'ltr' }, heroClock: { fontSize: font.size.clock }, heroProgress: { gap: space.xs }, elapsedRow: { flexDirection: 'row', direction: 'ltr', alignItems: 'baseline', gap: space.xs }, elapsedClock: { fontFamily: font.family.mono, textAlign: 'left', writingDirection: 'ltr' },
  checkMark: { width: size.icon, height: size.icon, borderRadius: radius.round, borderWidth: size.iconStroke, alignItems: 'center', justifyContent: 'center' }, centered: { textAlign: 'center' },
  recoveryTransport: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, direction: 'ltr' }, transportSlot: { flexGrow: 1, flexShrink: 1, flexBasis: size.controlLarge + space.lg },
  hitViewport: { flex: 1, minHeight: 0 }, hitList: { gap: space.xs, paddingVertical: space.xxs },
  themeOption: { minHeight: size.controlLarge, borderWidth: size.iconStroke, borderRadius: radius.lg, padding: space.md }, themeSwatch: { width: size.control, height: size.control, borderRadius: radius.md },
  compactRunContent: { padding: space.xs, gap: space.xs }, landscapeRun: { flexDirection: 'row', direction: 'ltr' }, statusPane: { gap: space.xs }, stageStatus: { height: space.xl, flexDirection: 'row', alignItems: 'center', gap: space.xs }, controlsPane: { flex: 1, flexBasis: 0, minWidth: 0, direction: 'ltr', justifyContent: 'flex-end', gap: space.xs }, compactSurface: { padding: space.sm, gap: space.xs }, readoutCompact: { height: size.runReadoutCompact, gap: space.xs }, controlStageCompact: { height: size.goCompact + size.control * 2 + space.xs * 2, gap: space.xs },
  wrappedFooter: { flexWrap: 'wrap', gap: space.xs }, footerSlot: { flex: 0, flexBasis: 'auto', width: '48%', minWidth: 0 }, footerSlotUnwrapped: { flex: 1, flexBasis: 0, width: 'auto', minWidth: 0 }, runOrdinal: { writingDirection: 'ltr' }, compactNextName: { height: font.lineHeight.caption * 2 }, compactLine: { height: font.lineHeight.caption },
  hiddenTimer: { display: 'none' }, recoverySafety: { flexDirection: 'row', direction: 'ltr', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, width: '100%', maxWidth: size.contentMax, alignSelf: 'center' },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }, timeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: space.xs, direction: 'ltr' }, clockCaption: { textAlign: 'left' }, compactClock: { fontSize: font.size.caption, lineHeight: font.lineHeight.caption }, checkRow: { minHeight: size.control, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.xs }, press: { opacity: opacity.muted },
runShell: { flex: 1 }, runContent: { width: '100%', maxWidth: size.contentMax, alignSelf: 'center', flex: 1, padding: space.md, gap: space.sm }, readout: { height: size.runReadout, gap: space.xs }, nowName: { height: font.lineHeight.title }, nextName: { height: font.lineHeight.label }, blackoutPanel: { height: size.runReadout, backgroundColor: color.blackout, justifyContent: 'center' }, blackoutTitle: { color: color.textSubtle }, controlStage: { height: runControlStage, gap: space.sm }, guardMessage: { height: font.lineHeight.body, justifyContent: 'center' }, statusFoot: { flexDirection: 'row', flexWrap: 'nowrap', justifyContent: 'space-between', gap: space.xs }, timerSafeArea: { position: 'absolute', top: space.lg, start: 0, end: 0, height: size.runReadout + size.controlLarge, overflow: 'hidden' },
})
