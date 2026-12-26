import { useRouter } from 'expo-router'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Keyboard, StyleSheet, useWindowDimensions, View } from 'react-native'
import { font, size, space } from '../design'
import { useI18n, type MessageKey } from '../i18n'
import { useApp } from './AppProvider'
import { CollectionSearch, collectionSearchMatches } from './CollectionSearch'
import { CollectionViewport } from './CollectionViewport'
import { interruptionHint } from './feedback'
import { OperationStatus } from './library-screens'
import { useMounted } from './navigation'
import { AppShell, AppText, Badge, Button, Disclosure, SectionHeader, StatusBanner, Surface, uiStyles } from './primitives'
import { canGetReadyAgain, getReadyLabel, stoppedPlace } from './resume-place'
import { useRunCopy } from './run-copy'
import { searchFrom, useSimpleMode } from './simple-mode'
import { confirmMs, finishedRun, useBlockLiveBack } from './run-screen'
import { playableDuration } from './song-metadata'
import { listClock } from './timing'
import { VoiceCapacity } from './VoiceCapacity'
import { CollectionRow } from './workflow-components'

type Exit = 'silent' | 'exit'

/**
 * The songs of a running show, and after an interruption the way back to it.
 *
 * Opening it changes nothing. A tap marks a song; one key gets it ready and returns to the stage,
 * where GO starts it. Stop all and Fade all stay in reach below, and the rare tools are folded away.
 */
export function RecoveryScreen() {
  useBlockLiveBack()
  const router = useRouter(); const mounted = useMounted(); const { t } = useI18n(); const { replay, skip, selectCue, panic, stopAll, exitShow, session, voiceStatus, disarmVoice, runTask, recoverShow, error } = useApp()
  const { snapshot, phase } = session; const copy = useRunCopy(session); const simple = useSimpleMode()
  const viewport = useWindowDimensions(); const landscape = viewport.width > viewport.height
  const [typing, setTyping] = useState(() => Keyboard.isVisible() === true)
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setTyping(true))
    const hidden = Keyboard.addListener('keyboardDidHide', () => setTyping(false))
    return () => { shown.remove(); hidden.remove() }
  }, [])
  const keyboardOnly = typing && landscape
  const scope = snapshot ? `${snapshot.showId}:${snapshot.revisionId}:${snapshot.setId}:${session.sessionPurpose}` : 'unprepared'
  // A native selection invalidates old commands, not the operator's search.
  const commandScope = `${scope}:${session.nativeGeneration}`
  const [filter, setFilter] = useState({ scope, query: '' })
  const query = filter.scope === scope ? filter.query : ''
  const [mark, setMark] = useState({ scope, id: '' })
  const marked = mark.scope === scope && snapshot?.cues[mark.id] ? mark.id : ''
  const recoveryHeaderHeight = useRef(0)
  const [leaving, setLeaving] = useState(false); const leavingRef = useRef(false)
  const recoveryRequired = ['interrupted', 'fault', 'unavailable'].includes(phase)
  const pending = session.pendingCommandIds.length > 0
  const playbackDisabled = leaving || !snapshot || !['ready', 'running', 'paused', 'fading', 'stopped'].includes(phase)
  const intent = useRef({ scope: commandScope, snapshot, phase, disabled: playbackDisabled, pending })
  useLayoutEffect(() => { intent.current = { scope: commandScope, snapshot, phase, disabled: playbackDisabled, pending } }, [playbackDisabled, commandScope, phase, pending, snapshot])
  const currentIntent = () => mounted.current && !leavingRef.current && intent.current.scope === commandScope && intent.current.snapshot === snapshot && !intent.current.disabled
  const perform = (command: () => number | null) => { if (currentIntent() && !intent.current.pending) command() }
  const stage = session.sessionPurpose === 'rehearsal' ? '/rehearsal' : '/run'
  const toStage = () => { router.dismissAll(); router.replace(stage) }
  const leave = async (destination: '/' | '/help' | '/rehearsal' | '/preflight', stopFirst = false) => {
    if (!mounted.current || leavingRef.current || intent.current.scope !== commandScope || intent.current.snapshot !== snapshot) return null
    leavingRef.current = true; setLeaving(true)
    try {
      if (stopFirst) stopAll()
      if (!await exitShow()) throw new Error('PLAYBACK_FAULT: Silent shutdown could not be confirmed. Retry before preparing again.')
      const latest = intent.current
      const sameOwner = (latest.scope === commandScope && latest.snapshot === snapshot) || (latest.snapshot === null && ['idle', 'unavailable'].includes(latest.phase))
      if (mounted.current && sameOwner && latest.phase !== 'preparing') { router.dismissAll(); router.replace(destination) }
    } finally { leavingRef.current = false; if (mounted.current) setLeaving(false) }
  }
  const resumable = canGetReadyAgain(session)
  const [refused, setRefused] = useState(false)
  const getReady = async (fromBeginning = false) => {
    if (!mounted.current || leavingRef.current) return
    leavingRef.current = true; setLeaving(true); setRefused(false); Keyboard.dismiss()
    try {
      const ready = await recoverShow(fromBeginning)
      if (mounted.current) { if (ready) toStage(); else setRefused(true) }
    }
    finally { leavingRef.current = false; if (mounted.current) setLeaving(false) }
  }
  const recheck = () => leave(session.sessionPurpose === 'rehearsal' ? '/rehearsal' : '/preflight')

  // Ending a show asks twice, because a stray tap here would leave the audience in silence.
  const finished = finishedRun(session)
  const [asking, setAsking] = useState<Exit | null>(null)
  useEffect(() => { if (!asking) return undefined; const timer = setTimeout(() => setAsking(null), confirmMs); return () => clearTimeout(timer) }, [asking])
  const quiet = finished || recoveryRequired
  const exit = (kind: Exit) => {
    if (!quiet && asking !== kind) { setAsking(kind); return }
    setAsking(null); void runTask(() => kind === 'silent' ? leave('/help', true) : leave('/'), { silent: true })
  }

  const order = snapshot?.cueOrder ?? []
  const matches = useMemo(() => (snapshot?.cueOrder ?? []).map((id, index) => ({ id, index }))
    .filter(({ id }) => collectionSearchMatches(query, snapshot?.cues[id]?.name ?? id)), [query, snapshot])
  // Schema v1 replays by triggering the song again, which a paused engine refuses, and has no pointer to skip with.
  const legacy = snapshot?.schemaVersion !== 2
  const playing = session.currentCueId
  /** The song that Play again starts. The engine knows it; an older one names only the song on stage. */
  const again = session.replayCueId || playing || (session.backTarget ? '' : session.selectedCueId)
  const markedReady = () => {
    if (!marked || !currentIntent() || intent.current.pending) return
    Keyboard.dismiss()
    if (selectCue(marked) !== null) toStage()
  }
  const exitLabel = (kind: Exit) => asking === kind ? t('stage.confirmExit') : t(kind === 'silent' ? 'recovery.silent' : 'recovery.exit')
  const exitKey = <Button label={exitLabel('exit')} variant="danger" disabled={leaving} onPress={() => exit('exit')} />

  const header = <View style={uiStyles.gap} onLayout={(event) => { recoveryHeaderHeight.current = event.nativeEvent.layout.height }}><OperationStatus nativeRecoveryHandled={recoveryRequired} />
    {recoveryRequired ? <View style={uiStyles.gap}><AppText accessibilityLiveRegion="polite">{t(resumable ? 'interrupt.body' : 'use.audio.recovery')}</AppText>
      {resumable ? <>{refused ? <StatusBanner title={t(interruptionHint(error ?? ''))} tone="warning" /> : null}<Button label={getReadyLabel(session, t('interrupt.getReady'))} variant="primary" disabled={leaving} state={leaving ? 'loading' : 'idle'} onPress={() => { void getReady() }} />{stoppedPlace(session)?.clock ? <Button label={t('interrupt.fromStart')} disabled={leaving} onPress={() => { void getReady(true) }} /> : null}</> : null}
      <Button label={t('use.audio.recheck')} variant={resumable ? 'ghost' : 'primary'} disabled={leaving} state={leaving ? 'loading' : 'idle'} onPress={() => { void runTask(recheck, { silent: true }) }} /></View> : null}
    {finished ? <StatusBanner title={t('refine.finished')} body={t('use.run.finished')} tone="success">{exitKey}</StatusBanner> : null}
    {voiceStatus?.armed ? <Button label={t('voice.disarm')} icon="mic" variant="danger" onPress={() => { void runTask(disarmVoice, { silent: true }, true) }} /> : null}
  </View>
  const tools = <View style={styles.tools}><Disclosure title={t('stage.moreTools')}><Surface>
    <Button icon="rehearse" label={again ? t('stage.playAgain', { number: copy.number(again) }) : t('recovery.replay')} disabled={playbackDisabled || pending || !again && !session.backTarget || legacy && phase === 'paused'} onPress={() => perform(replay)} />
    <Button icon="next" label={t('recovery.skip')} disabled={playbackDisabled || pending || legacy} onPress={() => perform(skip)} />
    <Button label={exitLabel('silent')} disabled={leaving} onPress={() => exit('silent')} />{finished ? null : exitKey}
    {recoveryRequired ? <AppText selectable tone="caption" muted>{session.detail}</AppText> : null}{snapshot ? <VoiceCapacity active={session.activeVoiceCount} limit={snapshot.voiceLimit} /> : null}{!voiceStatus?.armed ? <Badge label={t('voice.off')} /> : null}
  </Surface></Disclosure></View>

  const title = t(recoveryRequired ? 'recovery.title' : 'practice.songs')
  const back = recoveryRequired ? null : <Button label={t('recovery.armed')} disabled={playbackDisabled} onPress={() => { if (currentIntent()) toStage() }} />
  // One key or one line, always of the same height, so the stop keys below never move.
  const dock = recoveryRequired ? null : <View style={[styles.dock, landscape && uiStyles.grow]}>{marked
    ? <Button variant="primary" stageSafe label={t('stage.getReady', { number: copy.number(marked) })} detail={playing ? t('stage.fadesFirst', { number: copy.number(playing) }) : copy.bareTitle(marked)} accessibilityLabel={[t('stage.getReady', { number: copy.number(marked) }), snapshot!.cues[marked]!.name].join(' · ')} accessibilityHint={t('practice.selectionHelp')} disabled={playbackDisabled || pending} onPress={markedReady} />
    : <AppText tone="caption" muted numberOfLines={2} adjustsFontSizeToFit maxFontSizeMultiplier={font.scale.stageMax} style={styles.help}>{t('stage.songsHelp')}</AppText>}</View>
  return <AppShell current="/more" scroll={false} hideNavigation allowCriticalKeyboard footer={<View style={[styles.footer, landscape && styles.footerRow, typing && { paddingVertical: 0 }]}>{dock}<View style={[styles.safety, landscape && uiStyles.grow]}><View style={uiStyles.grow}><Button stageSafe label={t('recovery.stop')} icon="stop" onPress={stopAll} /></View><View style={uiStyles.grow}><Button stageSafe label={t(simple ? 'simple.fade' : 'run.fade', { seconds: copy.duration(snapshot?.panicFadeMs ?? 2000) })} accessibilityLabel={t('run.fade', { seconds: copy.duration(snapshot?.panicFadeMs ?? 2000) })} variant="danger" onPress={panic} /></View></View></View>}>
    <View style={typing ? { gap: 0 } : uiStyles.gap}>{typing ? null : landscape ? <View style={uiStyles.row}><AppText tone="label" accessibilityRole="header" style={uiStyles.grow}>{title}</AppText><Badge label={t(`state.${phase}` as MessageKey)} tone={recoveryRequired ? 'warning' : 'neutral'} />{back}</View> : <SectionHeader title={title} action={back ?? <Badge label={t(`state.${phase}` as MessageKey)} tone="warning" />} />}{simple && order.length <= searchFrom && !query ? null : <CollectionSearch compact={typing || landscape} value={query} onChange={(value) => setFilter({ scope, query: value })} label={t('finder.search')} resultCount={matches.length} totalCount={order.length} />}</View>
    <View style={[uiStyles.grow, keyboardOnly && { display: 'none' }]} accessibilityElementsHidden={keyboardOnly} importantForAccessibility={keyboardOnly ? 'no-hide-descendants' : 'auto'}>
    <CollectionViewport sections={[{ key: 'recovery', data: matches, heading: !matches.length && query.trim() ? <View style={uiStyles.gap}><AppText muted>{t('use.library.noCues')}</AppText><AppText tone="caption" muted>{t('use.library.searchHelp')}</AppText></View> : null }]} resetKey={`${query}:${typing}`} scopeKey={scope} getResetOffset={() => query.trim() ? recoveryHeaderHeight.current : 0} header={header} footer={tools}
      startAt={recoveryRequired || finished ? undefined : playing || session.selectedCueId || undefined}
      keyExtractor={(row) => row.id} renderItem={(row, index) => {
        const cue = snapshot?.cues[row.id]; const name = cue?.name ?? row.id; const number = copy.number(row.id)
        const state = row.id === playing ? t('stage.playing') : !playing && row.id === session.selectedCueId ? t('state.ready') : ''
        const length = cue?.type === 'audio' ? listClock(playableDuration(cue, cue.mediaAsset)) : ''
        return <CollectionRow slim indicator="none" title={copy.bareTitle(row.id)} label={`${number} · ${name}${state ? ` · ${state}` : ''}`} subtitle={[state, length].filter(Boolean).join(' · ')} hint={t('stage.markHint')} selected={marked === row.id} disabled={playbackDisabled} last={index === matches.length - 1}
          leading={<AppText tone="caption" muted style={styles.number}>{number}</AppText>} onPress={() => { if (currentIntent()) { Keyboard.dismiss(); setMark({ scope, id: marked === row.id ? '' : row.id }) } }} />
      }} /></View>
  </AppShell>
}

const styles = StyleSheet.create({
  number: { minWidth: size.icon, fontVariant: ['tabular-nums'] },
  tools: { paddingTop: space.md, paddingBottom: space.sm },
  footer: { gap: space.xs, paddingHorizontal: space.gutter, paddingVertical: space.sm, width: '100%', maxWidth: size.contentMax, alignSelf: 'center' },
  // Sideways the songs need the height, so the three keys share one row.
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  dock: { minHeight: size.controlLarge, justifyContent: 'center' }, help: { textAlign: 'center' },
  safety: { flexDirection: 'row', direction: 'ltr', gap: space.sm },
})
