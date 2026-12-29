import { useRouter } from 'expo-router'
import { type ComponentProps, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { BackHandler, Keyboard, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { font, size, space, useThemeColors } from '../design'
import type { ResolvedCue } from '../domain'
import { type MessageKey, useI18n } from '../i18n'
import { useApp } from './AppProvider'
import { EmptySelection, OperationStatus } from './library-screens'
import { ShowIdentityContext, useShowIdentities } from './ShowIdentityContext'
import { useMounted } from './navigation'
import { AppShell, AppText, BackLink, Badge, Button, CoverTile, Disclosure, SectionHeader, Segments, StatusBanner, Surface, uiStyles } from './primitives'
import { PlaylistSummary, SongMetadata, playableDuration } from './song-metadata'
import { listClock } from './timing'
import { InsideLine, Outlook, RunningClock } from './CueDeck'
import { CollectionRow } from './workflow-components'
import { CollectionSearch, collectionSearchMatches } from './CollectionSearch'
import { CollectionViewport, type CollectionSection } from './CollectionViewport'
import { haptics } from './haptics'
import { ScreenIdentity, SectionLabel, showArtwork } from './studio-components'
import { playbackReadout } from '../runtime/playback-readout'
import { canPauseResumeSession, type ShowSessionState } from '../runtime/show-session'
import { useSessionClock } from './use-session-clock'
import { VoiceCapacity } from './VoiceCapacity'
import { CueTitle } from './CueTitle'
import { interruptionHint, operationErrorKey } from './feedback'
import { canGetReadyAgain } from './resume-place'
import { useRunCopy } from './run-copy'
import { SimpleDeck } from './simple-deck'
import { useSimpleMode } from './simple-mode'
import { simpleKeysHeight, simpleKeysHeightCompact, StageKeys, useSettled, useStageLayout } from './stage-keys'
import { RehearsalWaveform } from './RehearsalWaveform'
import { useTransitionCopy } from './SongTransition'
import { ControllerPreparationFallback, needsControllerPreparationFallback } from './ControllerPreparationFallback'

/** `tools` is the tray of simple mode; the full stage has the same keys on the page. */
type RehearsalPane = 'playback' | 'songs' | 'hits' | 'tools'
interface RehearsalRow { readonly id: string; readonly index: number; readonly kind: 'songs' | 'hits' }
const emptyDocument = { cues: {}, cueOrder: [] } as const
const cueRows = (ids: readonly string[], kind: RehearsalRow['kind']): RehearsalRow[] => ids.map((id, index) => ({ id, index, kind }))

type SongCue = Extract<ResolvedCue, { type: 'audio' }>
const sourcePlace = (audio: SongCue, run: ShowSessionState) => audio.trimInMs + (playbackReadout(run).positionMs ?? 0)
/** The waveform follows the song by itself, so the page around it stays still. */
function RunningWaveform(props: Omit<ComponentProps<typeof RehearsalWaveform>, 'sourcePositionMs'>) {
  return <RehearsalWaveform {...props} sourcePositionMs={sourcePlace(props.audio, useSessionClock())} />
}

export function RehearsalScreen({ promotion }: { promotion?: ReactNode } = {}) {
  const identities = useShowIdentities()
  const router = useRouter(); const mounted = useMounted(); const { t, isRTL, locale } = useI18n(); const colors = useThemeColors()
  const viewport = useWindowDimensions()
  const { show, set, library, libraryState, session, sessionClock, busy, liveSession, error, beginRehearsal, go, panic, stopAll, pauseResume, previous, replay, selectCue, seek, triggerHit, exitShow, recoverShow, rehearsed, setRehearsed } = useApp()
  const simple = useSimpleMode(); const [deckRoom, setDeckRoom] = useState<number | null>(null)
  const [exiting, setExiting] = useState(false); const exitingRef = useRef(false)
  const prepared = Boolean(session.snapshot && session.sessionPurpose === 'rehearsal')
  const snapshot = prepared ? session.snapshot : null
  const scope = JSON.stringify(snapshot
    ? ['prepared', snapshot.showId, snapshot.setId, snapshot.revisionId, session.nativeGeneration]
    : ['preparation', show?.id ?? null, set?.id ?? null])
  const [workspace, setWorkspace] = useState({ scope, query: '', pane: 'playback' as RehearsalPane })
  if (workspace.scope !== scope) setWorkspace({ scope, query: '', pane: 'playback' })
  const query = workspace.scope === scope ? workspace.query : ''
  const pane = workspace.scope === scope ? workspace.pane : 'playback'
  const searchOffset = useRef(0)
  const preparationRows = useMemo(() => {
    if (prepared || !show || !set) return []
    return [...cueRows(set.cueOrder, 'songs'), ...cueRows(set.hitCueIds, 'hits')].filter(({ id }) => {
      const cue = show.cues[id]
      return cue && collectionSearchMatches(query, cue.name, cue.notes)
    })
  }, [prepared, query, set, show])
  const preparedRows = useMemo(() => ({ songs: cueRows(snapshot?.cueOrder ?? [], 'songs'), hits: cueRows(snapshot?.hitCueIds ?? [], 'hits') }), [snapshot])
  const current = snapshot?.cues[session.currentCueId || session.selectedCueId || '']
  const audio = current?.type === 'audio' ? current : null
  const loop = audio?.endBehavior === 'loop'
  const asset = audio?.mediaAsset
  const timing = playbackReadout(session)
  /** Where the song is at the moment of the press, not at the last redraw. */
  const seekBy = (milliseconds: number) => { if (audio) seek(audio.id, Math.min(trimEnd - 1, Math.max(audio.trimInMs, sourcePlace(audio, sessionClock?.now() ?? session) + milliseconds))) }
  const trimEnd = audio?.trimOutMs ?? asset?.durationMs ?? 0
  const canSeek = Boolean(!exiting && audio && timing.kind === 'measured' && session.currentCueId === audio.id && session.countdownRemainingMs === 0 && ['running', 'paused', 'fading'].includes(session.phase))
  useEffect(() => {
    if (!prepared) return undefined
    Keyboard.dismiss()
    const listener = BackHandler.addEventListener('hardwareBackPress', () => true)
    return () => listener.remove()
  }, [prepared])
  const leave = async (to: '/builder' | '/preflight' = '/builder') => {
    if (exitingRef.current) return
    exitingRef.current = true; setExiting(true)
    try { if (await exitShow() && mounted.current) router.replace(to) }
    finally { exitingRef.current = false; if (mounted.current) setExiting(false) }
  }
  const copy = useRunCopy(session); const { landscape, compact, contentWidth, contentHeight, paneWidth, landscapePane, wraps } = useStageLayout()
  const preparationCopy = useTransitionCopy(show ?? emptyDocument, set ?? emptyDocument)
  const recoveryRequired = ['fault', 'interrupted'].includes(session.phase)
  const resumable = canGetReadyAgain(session)
  const settled = useSettled(`${prepared}:${resumable ? 'ready' : session.phase === 'paused' ? 'resume' : 'go'}`, session.phase === 'paused')
  const ordinaryUnavailable = exiting || busy || recoveryRequired || session.phase === 'unavailable'
  const perform = (work: () => unknown) => { if (!exitingRef.current && !ordinaryUnavailable) work() }
  if (!prepared && (!show || !set)) return <EmptySelection current="/builder" navigationRoute="/rehearsal" title={t('rehearsal.title')} />
  if (!prepared && show && set) {
    const searching = Boolean(query.trim())
    const updateQuery = (value: string) => setWorkspace({ scope, query: value, pane: 'playback' })
    const sections: CollectionSection<RehearsalRow>[] = (['songs', 'hits'] as const).flatMap((kind) => {
      const data = preparationRows.filter((row) => row.kind === kind)
      return data.length ? [{ key: kind, data, heading: <SectionLabel title={t(kind === 'hits' ? 'run.hits' : 'practice.songs')} trailing={<AppText muted>{data.length.toLocaleString(locale)}</AppText>} /> }] : []
    })
    return <AppShell current="/builder" navigationRoute="/rehearsal" scroll={false} footer={promotion} actionBar={<><AppText tone="caption" muted style={styles.centered}>{t('practice.silentPrepare')}</AppText><Button label={t('practice.prepare')} icon="rehearse" variant="primary" disabled={busy || liveSession || !set.cueOrder.length || needsControllerPreparationFallback(show, set, libraryState.controllerProfiles)} state={session.phase === 'preparing' ? 'loading' : 'idle'} onPress={() => { Keyboard.dismiss(); void beginRehearsal() }} /></>}>
      <CollectionViewport<RehearsalRow> sections={sections} resetKey={query} scopeKey={scope} getResetOffset={() => searchOffset.current} keyExtractor={(row) => `${row.kind}:${row.id}`}
        header={<View style={uiStyles.largeGap}>
          <BackLink label={t('workflow.backPlaylist')} disabled={busy || liveSession} onPress={() => router.dismissTo('/builder')} /><SectionHeader title={t('rehearsal.title')} subtitle={t('practice.intro')} /><OperationStatus />
          <ScreenIdentity title={set.name} subtitle={show.name} artworkUri={showArtwork(show)}><ShowIdentityContext identity={identities.get(show.id)} /></ScreenIdentity>
          <ControllerPreparationFallback purpose="rehearsal" disabled={busy || liveSession || !set.cueOrder.length} />
          <CollectionSearch value={query} onChange={updateQuery} label={t('use.library.findCue')} resultCount={preparationRows.length} totalCount={set.cueOrder.length + set.hitCueIds.length} onLayout={(event) => { searchOffset.current = event.nativeEvent.layout.y }} />
          {searching && !preparationRows.length ? <StatusBanner title={t('use.library.noCues')} body={t('use.library.searchHelp')}><Button label={t('use.library.clearSearch')} onPress={() => updateQuery('')} /></StatusBanner> : null}
          {!searching && !set.cueOrder.length ? <StatusBanner title={t('edge.playlistEmpty')} /> : null}
        </View>}
        footer={<View style={styles.listFooter}><Disclosure title={t('refine.overview')}><PlaylistSummary show={show} set={set} /></Disclosure><Button label={t('rehearsal.preflight')} icon="shield" disabled={busy || liveSession} onPress={() => router.push('/preflight')} /></View>}
        renderItem={(row, index, sectionKey) => {
          const cue = show.cues[row.id]; if (!cue) return null
          const media = cue.type === 'audio' ? show.media[cue.mediaAssetId] : undefined
          const last = index === sections.find((section) => section.key === sectionKey)!.data.length - 1
          return <View style={[styles.previewRow, { borderColor: colors.borderSubtle }, last && styles.lastPreview]}>
            <View style={uiStyles.row}><AppText tone="caption" muted style={styles.ordinal}>{String(row.index + 1).padStart(2, '0')}</AppText><AppText tone="label" style={uiStyles.grow}>{cue.name}</AppText>{cue.type === 'audio' ? <AppText tone="caption" muted style={styles.ordinal}>{listClock(playableDuration(cue, media))}</AppText> : null}</View>
            {cue.type === 'audio' ? <SongMetadata cue={cue} asset={media} transportMode={set.transportMode} transition={row.kind === 'songs' && !preparationCopy.loops(row.id) && ['crossfade', 'follow'].includes(preparationCopy.after(row.id)?.kind ?? '') ? preparationCopy.ending(row.id) : undefined} /> : null}
          </View>
        }} />
    </AppShell>
  }
  const names = snapshot!.cues
  const selected = session.selectedCueId
  const oms = snapshot!.transportMode === 'oms'
  const finished = oms ? session.phase === 'stopped' && !selected && !session.currentCueId : !session.nextCueId && session.activeVoiceCount === 0 && session.countdownRemainingMs === 0 && ['ready', 'stopped'].includes(session.phase)
  const target = session.phase === 'paused' ? session.currentCueId || selected : oms && (!session.currentCueId || ['ready', 'stopped'].includes(session.phase)) ? selected : session.nextCueId
  const canGo = !finished && !exiting && !busy && (session.phase === 'paused' || oms && session.phase === 'running' || Boolean(target)) && (['ready', 'running', 'paused', 'stopped'].includes(session.phase) || !oms && session.phase === 'fading') && session.pendingCommandIds.length === 0 && (!oms || session.phase === 'paused' || session.countdownRemainingMs === 0)
  const goWords = { target, finished: finished && !resumable, resumable, counting: oms }
  // A problem and the end of the playlist have their own notice above, so this line never says them twice.
  const goHint = finished && !resumable ? '' : resumable ? t('interrupt.hint') : session.phase === 'fading' ? t('use.run.wait') : session.phase === 'paused' ? t('use.run.resume') : session.phase === 'running' ? copy.nextHint : copy.endedHint ?? t('use.run.ready')
  const pressGo = () => { if (resumable) void recoverShow(); else perform(go); haptics.stage() }
  const trouble = error || recoveryRequired ? <StatusBanner title={t('common.error')} body={t(resumable ? error ? interruptionHint(error) : 'interrupt.body' : recoveryRequired ? 'practice.recover' : operationErrorKey(error!))} tone="warning" /> : null
  const openPane = (next: RehearsalPane) => setWorkspace({ scope, query: '', pane: pane === next ? 'playback' : next })
  const tabs = <Segments<RehearsalPane> selected={pane} onChange={(next) => setWorkspace({ scope, query: '', pane: next })} options={[
    { value: 'playback', label: t('use.editor.playback') }, { value: 'songs', label: t('practice.songs') },
    ...(snapshot!.hitCueIds.length ? [{ value: 'hits' as const, label: t('run.hits') }] : []),
  ]} />
  const paneRows = pane === 'playback' || pane === 'tools' ? [] : preparedRows[pane]
  const paneHeading = <View style={uiStyles.gap}>{simple ? null : tabs}
    {simple ? null : pane !== 'playback' || !audio && !finished ? <VoiceCapacity active={session.activeVoiceCount} limit={snapshot!.voiceLimit} /> : null}
    {trouble}
    {pane === 'songs' ? <AppText tone="caption" muted>{t('practice.selectionHelp')}</AppText> : pane === 'hits' ? <AppText tone="caption" muted>{t('practice.hitsHelp')}</AppText> : null}
  </View>
  const pageHead = <View style={styles.header}>
  <View style={styles.headerActions}><View style={[uiStyles.row, styles.badges]}><Badge label={t('rehearsal.label')} tone="warning" />{simple && !recoveryRequired ? null : <Badge label={t(`state.${session.phase}` as MessageKey)} tone={canGo ? 'success' : 'warning'} />}</View><View style={styles.exitAction}><Button label={t('practice.exit')} disabled={exiting} state={exiting ? 'loading' : 'idle'} onPress={() => { void leave() }} /></View></View>
  {simple ? null : <View style={uiStyles.row}><AppText tone="label" accessibilityRole="header" accessibilityLabel={snapshot!.setName} accessibilityHint={t('practice.locked')} numberOfLines={1} style={uiStyles.grow}>{snapshot!.setName}</AppText></View>}
  </View>
  const seekKeys = [
    <Button key="back" stageSafe compact={compact} variant={simple ? 'secondary' : 'tool'} label={t('edge.seekBack')} accessibilityLabel={t('rehearsal.back')} disabled={!canSeek || busy} onPress={() => perform(() => seekBy(-10_000))} />,
    <Button key="forward" stageSafe compact={compact} variant={simple ? 'secondary' : 'tool'} label={t('edge.seekForward')} accessibilityLabel={t('rehearsal.forward')} disabled={!canSeek || busy} onPress={() => perform(() => seekBy(10_000))} />,
  ] as const
  const stopKey = <Button key="stop" stageSafe stacked={!simple} compact={compact} variant={simple ? 'secondary' : 'tool'} icon="stop" label={t('recovery.stop')} onPress={stopAll} />
  const replayKey = <Button {...(simple ? { stageSafe: true, compact } : {})} icon="rehearse" label={t('recovery.replay')} disabled={ordinaryUnavailable} onPress={() => perform(replay)} />
  const wave = audio ? <RunningWaveform plain={simple} audio={audio} library={library} disabled={!canSeek || busy} retryDisabled={exiting || busy} onSeek={(positionMs) => perform(() => seek(audio.id, positionMs))} /> : null
  // In simple mode the good rehearsal leads on to the show: the answer is given, so the page before it only has to start.
  const markKey = rehearsed ? null : <Button label={t('stage.markRehearsed')} variant="primary" icon="check" disabled={simple && exiting} onPress={() => { setRehearsed(true); if (simple) void leave('/preflight') }} />
  /** Simple mode draws the song as Run does. Its lists stay the lists of the full stage. */
  const simpleStage = simple && (pane === 'playback' || pane === 'tools')
  // A short screen keeps the next song in sight: its clock is one line, as on Run.
  const compactClock = compact && (landscape ? viewport.height < size.control * 11 : true) || viewport.fontScale > font.scale.stageMax
  return <SafeAreaView style={[styles.shell, { backgroundColor: colors.canvas, direction: isRTL ? 'rtl' : 'ltr' }]}><View style={[styles.stage, { width: contentWidth }, compact && styles.stageCompact, landscape && styles.stageLandscape]}>
    <View style={[styles.workspace, { direction: isRTL ? 'rtl' : 'ltr' }, landscapePane]}>
      {simpleStage ? <View style={[uiStyles.grow, styles.simplePage]}>{pageHead}
        {/* Large text and a warning can need more than the screen has. The song keeps its least room, and the rest is a scroll away. */}
        <ScrollView style={uiStyles.grow} contentContainerStyle={styles.simpleScroll} keyboardShouldPersistTaps="handled">{trouble}
          <View style={styles.simpleDeck} onLayout={(event) => setDeckRoom(event.nativeEvent.layout.height)}><SimpleDeck height={deckRoom ?? contentHeight - size.control - (landscape ? 0 : compact ? simpleKeysHeightCompact : simpleKeysHeight)} width={landscape ? paneWidth : contentWidth - (compact ? space.xs : space.gutter) * 2} fontScale={viewport.fontScale} finished={finished}>{markKey}</SimpleDeck></View>
          {pane === 'tools' ? <View style={styles.simpleTools}>
            {[seekKeys, [replayKey, stopKey]].map((pair, index) => <View key={index} style={[uiStyles.row, styles.unmirrored]}><View style={uiStyles.grow}>{pair[0]}</View><View style={uiStyles.grow}>{pair[1]}</View></View>)}{wave}</View> : null}
        </ScrollView>
      </View> : <CollectionViewport<RehearsalRow> sections={[{ key: pane, data: paneRows, heading: paneHeading }]} resetKey={pane} scopeKey={scope} keyExtractor={(row) => `${row.kind}:${row.id}`} compactHeadings stickyHeaders={viewport.height > size.control * 12 && viewport.fontScale <= font.scale.stageMax}
        header={pageHead}
        renderItem={(row, index) => {
          const cue = names[row.id]; const media = cue?.type === 'audio' ? cue.mediaAsset : undefined
          const duration = cue?.type === 'audio' ? listClock(playableDuration(cue, media)) : undefined
          const ordinal = String(row.index + 1).padStart(2, '0')
          return <CollectionRow slim title={row.kind === 'songs' ? copy.bareTitle(row.id) : cue?.name ?? row.id} label={`${ordinal} · ${cue?.name ?? row.id}${duration ? ` · ${duration}` : ''}`} subtitle={duration} hint={t(row.kind === 'hits' ? session.phase === 'paused' ? 'use.run.resume' : 'practice.hitsHelp' : 'practice.selectionHelp')} indicator={row.kind === 'hits' ? 'play' : 'chevron'} leading={<AppText tone="caption" muted style={styles.ordinal}>{ordinal}</AppText>} selected={row.kind === 'songs' && selected === row.id} last={index === paneRows.length - 1} disabled={ordinaryUnavailable || row.kind === 'hits' && session.phase === 'paused'} onPress={() => perform(() => { if (row.kind === 'hits') { triggerHit(row.id); return }; selectCue(row.id); if (simple) openPane('playback') })} />
        }}
        footer={pane !== 'playback' ? <View style={styles.listFooter} /> : finished ? <View style={styles.playback}>
          {/* At the end one thing is left to say, so it takes the place of the song instead of waiting below it. */}
          <StatusBanner title={t('refine.finished')} body={t('refine.restart')} tone="success">{markKey}</StatusBanner>
        </View> : <View style={[styles.playback, compactClock && { gap: space.xs, paddingTop: 0 }]}>
          <View style={[styles.now, compactClock && { gap: space.sm }]}>
            <View style={uiStyles.row}><CoverTile title={current?.name ?? t('common.ready')} uri={audio?.artworkAssetId ? snapshot!.visualAssets?.[audio.artworkAssetId]?.localUri : undefined} /><View style={uiStyles.grow}>
              <View style={uiStyles.row}><AppText tone="eyebrow" style={{ color: ['running', 'fading'].includes(session.phase) ? colors.accent : colors.textMuted }}>{t(['running', 'fading', 'paused'].includes(session.phase) ? 'run.now' : 'live.readyNow')}</AppText>{current ? <AppText tone="caption" muted style={uiStyles.figures}>{`\u2066${snapshot!.cueOrder.indexOf(current.id) + 1} / ${snapshot!.cueOrder.length}\u2069`}</AppText> : null}<InsideLine /></View>
              <CueTitle name={current ? copy.bareTitle(current.id) : t('common.ready')} /></View></View>
            {audio ?
              <View style={styles.songClock}><RunningClock loop={loop} clock={compactClock ? 'time' : 'clockSmall'} /></View>
              : <Button stageSafe compact label={t('recovery.replay')} disabled={ordinaryUnavailable} onPress={() => perform(replay)} />}
          </View>
          <View accessible accessibilityRole="text" accessibilityLabel={`${t('run.next')}: ${names[session.nextCueId]?.name ?? t('common.complete')}`} style={[styles.next, compactClock && { paddingTop: space.xs }, { borderTopColor: colors.borderSubtle }]}><AppText tone="eyebrow" muted>{t('run.next')}</AppText><View style={uiStyles.grow}><CueTitle name={names[session.nextCueId] ? copy.titleOf(session.nextCueId) : t('common.complete')} tone="label" /><Outlook /></View></View>
          {audio ? <Disclosure key={scope} title={t('practice.seekTools')}><Surface>
              {wave}
              {canSeek ? null : <AppText tone="caption" muted>{t('edge.seekUnavailable')}</AppText>}
              {replayKey}
          </Surface></Disclosure> : null}
        </View>} />}
    </View>
    {/* The keys of the show, in the places they have in the show, so a rehearsal teaches the hand as well as the ear. */}
    <StageKeys copy={copy} fadeMs={snapshot!.panicFadeMs} compact={compact} wrapped={!simple && wraps(2)} locked={ordinaryUnavailable} style={landscapePane} onBack={() => perform(previous)} onFade={panic}
      go={<Button label={copy.goLabel({ ...goWords, song: copy.titleOf })} accessibilityLabel={copy.goLabel({ ...goWords, song: (id) => names[id]?.name ?? id })} compact={compact} tall={simple} variant="go" disabled={resumable ? exiting || busy : !canGo} onPress={pressGo} onTouchDown={resumable ? undefined : () => { if (!settled()) return false; pressGo(); return true }} />}
      {...(simple ? {} : { pair: seekKeys, hint: goHint })}
      tools={[
        simple && snapshot!.hitCueIds.length ? <Button key="hits" stageSafe stacked compact={compact} variant={pane === 'hits' ? 'secondary' : 'tool'} icon="bolt" label={t('polish.hits')} accessibilityLabel={t('run.hits')} expanded={pane === 'hits'} onPress={() => openPane('hits')} /> : null,
        <Button key="pause" stageSafe stacked compact={compact} variant="tool" icon={session.phase === 'paused' ? 'play' : 'pause'} label={session.phase === 'paused' ? t('run.resume') : t('run.pause')} disabled={exiting || busy || !canPauseResumeSession(session)} onPress={() => perform(pauseResume)} />,
        simple ? <Button key="songs" stageSafe stacked compact={compact} variant={pane === 'songs' ? 'secondary' : 'tool'} icon="list" label={t('practice.songs')} expanded={pane === 'songs'} onPress={() => openPane('songs')} /> : stopKey,
        simple ? <Button key="more" stageSafe stacked compact={compact} variant={pane === 'tools' ? 'secondary' : 'tool'} icon="more" label={t('nav.more')} expanded={pane === 'tools'} onPress={() => openPane('tools')} /> : null,
      ]} />
  </View>  </SafeAreaView>
}
const styles = StyleSheet.create({
  header: { gap: space.xs }, centered: { textAlign: 'center' }, ordinal: { fontVariant: ['tabular-nums'], minWidth: size.icon }, songClock: { gap: space.lg },
  badges: { gap: space.md, flexShrink: 1 },
  headerActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.xs },
  exitAction: { flexShrink: 1, maxWidth: '100%' },
  // The same frame as Run, so the keys below land in the same places.
  shell: { flex: 1 }, stage: { flex: 1, maxWidth: size.contentMax, alignSelf: 'center', paddingHorizontal: space.gutter, paddingVertical: space.md, gap: space.sm }, stageCompact: { paddingHorizontal: space.xs, paddingVertical: space.xs, gap: space.xs }, stageLandscape: { flexDirection: 'row', direction: 'ltr', gap: space.md },
  workspace: { flex: 1, minHeight: 0 }, simplePage: { gap: space.xs, minHeight: 0 }, simpleScroll: { flexGrow: 1, gap: space.xs }, simpleTools: { gap: space.xs },
  // Its small cover, the clock on one line, its progress and the two lines under it.
  simpleDeck: { flexGrow: 1, flexShrink: 0, flexBasis: size.coverRow + font.lineHeight.time + size.trackStage + font.lineHeight.caption * 2 + space.xs }, unmirrored: { direction: 'ltr' },
  playback: { gap: space.md, paddingTop: space.xs }, now: { gap: space.lg }, next: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.md }, listFooter: { gap: space.sm, paddingTop: space.md, paddingBottom: space.sm },
  previewRow: { paddingVertical: space.sm, gap: space.xs, borderBottomWidth: StyleSheet.hairlineWidth }, lastPreview: { borderBottomWidth: 0 },
})
