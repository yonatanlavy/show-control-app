import { useRouter } from 'expo-router'
import { memo, type PropsWithChildren, type ReactNode, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { AppState, BackHandler, Pressable, StyleSheet, View } from 'react-native'
import { canonicalColor, keepNeighbourTransitions, type Show, type ShowSet } from '../domain'
import { font, radius, size, space, useThemeColors } from '../design'
import { useI18n } from '../i18n'
import { useApp } from './AppProvider'
import { haptics } from './haptics'
import { controllerReviewRoute, isControllerRepairError, operationErrorKey, taskRetryKey, useTaskFeedback } from './feedback'
import { useMounted } from './navigation'
import { useWavesAhead } from './waves-ahead'
import { MixProgress, PickMark } from './mix-editor'
import { SongEditor, type EditorSection } from './song-editor'
import { SongImportStatus, takeSongsAsk, useSongImport } from './SongImport'
import { TransitionGap, TransitionPicker, useTransitionCopy } from './SongTransition'
import { searchFrom, useSimpleMode } from './simple-mode'
import { SimpleNotice } from './SimpleNotice'
import { PlaylistSummary, SongMetadata, playableDuration, playlistOverview, tagInk } from './song-metadata'
import { listClock } from './timing'
import { BackupPanel } from './BackupPanel'
import { IncludedMusicPanel } from './IncludedMusicPanel'
import { BackgroundReliabilityPanel } from './BackgroundReliabilityPanel'
import { HistoryPanel } from './HistoryPanel'
import { ActionPair, AppShell, AppText, Button, CoverTile, Disclosure, Field, IconButton, LeadIcon, QuietProgress, SectionCard, SectionHeader, StatusBanner, Surface, TaskRow, uiStyles } from './primitives'
import { CollectionRow, TextEntryForm, WorkflowDialog } from './workflow-components'
import { CollectionViewport, type CollectionSection, type HoldRow, RowPlace } from './CollectionViewport'
import { isolateName } from './CueTitle'
import { CollectionSearch, collectionSearchMatches as searchMatches } from './CollectionSearch'
import { EmptyState, PrimaryAction, SectionLabel, ShowHero, StudioWelcome, showArtwork } from './studio-components'
import { isCriticalSessionActive } from '../runtime/critical-session-gate'
import { checkedName, copiedLibraryName, numberedFiles, songTitle, validLibraryName } from '../library/names'
import { cuesRemovedWith } from '../library/operations'
import { needsControllerPreparationFallback } from './ControllerPreparationFallback'
import { ShowIdentityContext, useShowIdentities } from './ShowIdentityContext'
import { buildShowIdentities } from './show-identity'

export { operationErrorKey } from './feedback'
export { HistoryPanel } from './HistoryPanel'
export function OperationStatus({ suppressLoading = false, nativeRecoveryHandled = false }: { suppressLoading?: boolean; nativeRecoveryHandled?: boolean } = {}) {
  const { t } = useI18n(); const router = useRouter(); const { libraryState, busy, error, clearError, retryLastTask } = useApp()
  const { failure: hostedFailure } = useTaskFeedback()
  const [diagnostics, setDiagnostics] = useState(false); const candidate = !isCriticalSessionActive() && hostedFailure ? null : libraryState.status === 'error' ? libraryState.error ?? error : error ?? libraryState.error
  const failure = nativeRecoveryHandled && candidate && ['run.playbackWarning', 'use.audio.interrupted'].includes(operationErrorKey(candidate)) ? null : candidate
return <>{!suppressLoading && (libraryState.status === 'loading' || busy || libraryState.saving) ? <QuietProgress label={t(libraryState.mixing ? 'mix.saving' : 'common.loading')} patient /> : null}{failure ? <StatusBanner title={t('common.error')} body={t(operationErrorKey(failure))} tone="warning"><View style={uiStyles.wrap}><Button label={t(taskRetryKey(failure))} disabled={busy} onPress={() => { if (isControllerRepairError(failure)) { clearError(); router.push(controllerReviewRoute); return }; if (/STALE_REVISION/.test(failure)) { clearError(); router.push('/builder'); return }; void retryLastTask() }} /><Button label={t('common.diagnostics')} variant="ghost" onPress={() => setDiagnostics(!diagnostics)} />{libraryState.status !== 'error' ? <Button label={t('common.dismiss')} variant="ghost" onPress={clearError} /> : null}</View>{diagnostics ? <AppText selectable tone="caption">{failure}</AppText> : null}</StatusBanner> : null}</>
}
function ControllerRepairNotice({ expectedShow, onReview }: { expectedShow: Show | null | undefined; onReview: () => void }) {
  const { t } = useI18n(); const router = useRouter(); const mounted = useMounted()
  const { library, libraryState, error, busy, liveSession, clearError, runTask } = useApp()
  const pending = useRef(false); const [reviewing, setReviewing] = useState(false); const [reviewFailed, setReviewFailed] = useState(false)
  const failure = error ?? libraryState.error ?? ''
  if (!expectedShow || !isControllerRepairError(failure) && !reviewing && !reviewFailed) return null
  const selectedAtRender = libraryState.selectedShowId
  const review = async () => {
    if (pending.current || busy || liveSession || isCriticalSessionActive()) return
    const fresh = library.getSnapshot()
    if (fresh.status !== 'ready' || fresh.selectedShowId !== selectedAtRender || !fresh.shows.some((show) => show.id === expectedShow.id && show.revisionId === expectedShow.revisionId)) return
    pending.current = true; setReviewing(true); setReviewFailed(false)
    try {
      const selected = fresh.selectedShowId === expectedShow.id || await runTask(() => library.select(expectedShow.id), { silent: true })
      if (!selected || !mounted.current) { if (mounted.current) setReviewFailed(true); return }
      const latest = library.getSnapshot()
      if (latest.status !== 'ready' || latest.selectedShowId !== expectedShow.id || !latest.shows.some((show) => show.id === expectedShow.id && show.revisionId === expectedShow.revisionId) || isCriticalSessionActive()) return
      clearError(); onReview(); router.push(controllerReviewRoute)
    } finally { pending.current = false; if (mounted.current) setReviewing(false) }
  }
  return <StatusBanner title={t('common.error')} body={t(reviewFailed ? operationErrorKey(failure) : 'error.controllerRepair')} tone="warning"><Button label={t('remote.reviewButtons')} disabled={busy || liveSession || reviewing} state={reviewing ? 'loading' : 'idle'} onPress={() => { void review() }} /></StatusBanner>
}
/** `current` must be the route actually showing it, or NavBar treats the highlighted tab as a no-op. */
export function EmptySelection({ current = '/builder', navigationRoute = current, title }: { current?: string; navigationRoute?: string; title?: string } = {}) {
  const { t } = useI18n(); const router = useRouter(); const { libraryState } = useApp()
  return <AppShell current={current} navigationRoute={navigationRoute}><SectionHeader title={title ?? t('library.title')} /><OperationStatus />{libraryState.status === 'ready' ? <SectionCard title={t('library.emptyTitle')} caption={t('library.emptyBody')}><Button label={t('nav.library')} variant="primary" onPress={() => router.replace('/')} /></SectionCard> : null}</AppShell>
}
type RunTask = ReturnType<typeof useApp>['runTask']
/** `busy` only disables buttons after a rerender; a second tap before it must not create, copy or delete twice. */
function useOneMutation(runTask: RunTask) {
  const mutating = useRef(false)
  return (work: () => Promise<unknown>, options?: Parameters<RunTask>[1]) => {
    if (mutating.current) return Promise.resolve(false)
    mutating.current = true
    return runTask(work, options).finally(() => { mutating.current = false })
  }
}
function moved(order: readonly string[], id: string, direction: number) { const next = [...order]; const from = next.indexOf(id); const to = from + direction; if (from < 0 || to < 0 || to >= next.length) return next; [next[from], next[to]] = [next[to]!, next[from]!]; return next }
/** The show as it will be saved with these songs in this order, so the list can take it over before the save is done. */
function reordered(show: Show, setId: string, order: readonly string[], asHits: boolean): Show {
  return keepNeighbourTransitions(show, { ...show, sets: show.sets.map((set) => set.id !== setId ? set : asHits ? { ...set, hitCueIds: order } : { ...set, cueOrder: order }) }, setId)
}
function SongColor({ token }: { token?: string | undefined }) {
  const { t } = useI18n(); const value = canonicalColor(token)
  return value === 'none' ? null : <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xxs, alignSelf: 'flex-start' }}><View style={{ width: space.xs, height: space.xs, borderRadius: radius.round, backgroundColor: tagInk[value] }} /><AppText tone="caption" muted>{t(`tag.${value}`)}</AppText></View>
}
/** Rehearse gets the playlist ready at once and opens on GO. The page before it is for what has to be settled first. */
function useRehearse() {
  const router = useRouter(); const mounted = useMounted(); const { show, set, libraryState, beginRehearsal } = useApp()
  return () => {
    if (needsControllerPreparationFallback(show, set, libraryState.controllerProfiles)) { router.push('/rehearsal'); return }
    void beginRehearsal().then((ready) => { if (!ready && mounted.current) router.push('/rehearsal') })
  }
}

export function LibraryScreen({ promotion }: { promotion?: ReactNode } = {}) {
  const router = useRouter(); const mounted = useMounted(); const { t, locale } = useI18n(); const { library, libraryState, runTask, busy } = useApp(); const rehearse = useRehearse(); const simple = useSimpleMode()
  const identities = useShowIdentities()
  const opening = useRef(false)
  const mutate = useOneMutation(runTask)
  const searchOffset = useRef(0)
  const [dialog, setDialog] = useState<{ kind: 'create' | 'rename' | 'manage' | 'delete'; showId?: string } | null>(null); const [deletedShows, setDeletedShows] = useState<readonly Show[]>([]); const [search, setSearch] = useState('')
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({})
  const deletedIdentities = useMemo(() => {
    const all = buildShowIdentities([...(libraryState.shows ?? []), ...deletedShows], locale, t, { fullReferences: true })
    return new Map(deletedShows.map((show) => [show.id, all.get(show.id)]))
  }, [deletedShows, libraryState.shows, locale, t])
  // Every deleted show is read whole, and this page stays alive under the playlist. So look again when a show comes or goes, not at every change to a song.
  const onHand = useMemo(() => (libraryState.shows ?? []).map((show) => show.id).sort().join('\n'), [libraryState.shows])
  useEffect(() => { let active = true; if (libraryState.status === 'ready') void library.trash().then((shows) => { if (active) setDeletedShows(shows) }).catch(() => undefined); return () => { active = false } }, [library, onHand, libraryState.status])
  const selectionScope = JSON.stringify([libraryState.selectedShowId ?? null, libraryState.selectedSetId ?? null])
  const [searchScope, setSearchScope] = useState(selectionScope)
  if (searchScope !== selectionScope) { setSearchScope(selectionScope); setSearch('') }
  const ready = libraryState.status === 'ready'; const unavailable = busy || !ready
  const target = dialog?.showId ? libraryState.shows.find((show) => show.id === dialog.showId) : undefined
  const formKey = `${dialog?.kind ?? ''}:${target?.id ?? 'new'}`
  const forgetNameDraft = () => setNameDrafts((current) => { const { [formKey]: discarded, ...rest } = current; void discarded; return rest })
  const current = ready ? libraryState.shows.find((show) => show.id === libraryState.selectedShowId) ?? libraryState.shows[0] : undefined
  const filtering = Boolean(search.trim())
  const others = ready ? libraryState.shows.filter((show) => filtering ? searchMatches(search, show.name, identities.get(show.id)?.reference) : show.id !== current?.id) : []
  const currentSet = current?.sets.find((candidate) => candidate.id === libraryState.selectedSetId) ?? current?.sets[0]
  const searchLimit = useMemo(() => {
    let limit = 256
    for (const identity of identities.values()) limit = Math.max(limit, identity.reference.length)
    return limit
  }, [identities])
  const openShow = (id: string, route: '/builder' | '/rehearsal' | '/preflight' = '/builder') => {
    if (unavailable || opening.current) return
    opening.current = true
    void runTask(async () => { await library.select(id, id === current?.id ? currentSet?.id : undefined); if (mounted.current && route !== '/rehearsal') router.push(route) }, { silent: true })
      .then((selected) => { if (selected && mounted.current && route === '/rehearsal') rehearse() }).finally(() => { opening.current = false })
  }
  const openLabel = current ? t('library.open') + ' · ' + (identities.get(current.id)?.actionName ?? current.name) : ''
  const countLabel = (count: number) => t(count === 1 ? 'common.cueCountOne' : 'common.cueCount', { count })
  const header = <View style={styles.page}>
    <SectionHeader title={t('library.title')} action={ready && !libraryState.shows.length ? undefined : <IconButton label={t('library.create')} icon="plus" emphasis disabled={unavailable} onPress={() => setDialog({ kind: 'create' })} />} />
    <OperationStatus suppressLoading={ready} /><SimpleNotice />
    {ready && !libraryState.shows.length ? <StudioWelcome title={t('library.emptyTitle')} body={t('library.emptyBody')} action={<PrimaryAction label={t('library.create')} icon="plus" disabled={unavailable} onPress={() => setDialog({ kind: 'create' })} />} /> : null}
    {ready && (libraryState.shows.length > 1 || search) ? <CollectionSearch value={search} onChange={setSearch} label={t('use.library.findShow')} maxLength={searchLimit} resultCount={others.length} totalCount={libraryState.shows.length} onLayout={(event) => { searchOffset.current = event.nativeEvent.layout.y }} /> : null}
    {current && !filtering ? <ShowHero title={current.name} eyebrow={t('refine.currentShow')} subtitle={currentSet ? [...(current.sets.length > 1 ? [t('use.library.activePlaylist', { name: currentSet.name })] : []), countLabel(currentSet.cueOrder.length)] : [countLabel(Object.keys(current.cues).length)]} artworkUri={showArtwork(current)}
      accessory={<IconButton label={t('common.manage') + ' · ' + (identities.get(current.id)?.actionName ?? current.name)} icon="more" disabled={unavailable} onPress={() => setDialog({ kind: 'manage', showId: current.id })} />}
      action={<View style={styles.heroActions}>{simple && currentSet?.cueOrder.length ? <ActionPair><Button label={t('library.open')} accessibilityLabel={openLabel} fit icon="list" disabled={unavailable} onPress={() => openShow(current.id)} /><Button label={t('simple.run')} fit icon="play" variant="primary" disabled={unavailable} onPress={() => openShow(current.id, '/preflight')} /></ActionPair>
        : <PrimaryAction label={t('library.open')} accessibilityLabel={openLabel} icon="list" disabled={unavailable} onPress={() => openShow(current.id)} />}{simple ? null : <ActionPair><Button label={t('nav.rehearsal')} fit icon="rehearse" disabled={unavailable || !currentSet?.cueOrder.length} onPress={() => openShow(current.id, '/rehearsal')} /><Button label={t('nav.run')} fit icon="play" disabled={unavailable || !currentSet?.cueOrder.length} onPress={() => openShow(current.id, '/preflight')} /></ActionPair>}{!currentSet?.cueOrder.length ? <AppText tone="caption" muted>{t(currentSet ? 'edge.playlistEmpty' : 'edge.noPlaylists')}</AppText> : null}</View>}><ShowIdentityContext identity={identities.get(current.id)} /></ShowHero> : null}
    {filtering && !others.length ? <StatusBanner title={t('use.library.noShows')} body={t('use.library.searchHelp')}><Button label={t('use.library.clearSearch')} onPress={() => setSearch('')} /></StatusBanner> : null}
  </View>
  const footer = <View style={[uiStyles.gap, { paddingTop: space.lg }]}>
    {ready && libraryState.shows.length && !simple ? <BackgroundReliabilityPanel compact /> : null}
    <IncludedMusicPanel />
    <Disclosure title={t('settings.backup')} leading={<LeadIcon icon="folder" />}><BackupPanel hosted /></Disclosure>
    {deletedShows.length ? <Disclosure title={t('library.deletedShows')} leading={<LeadIcon icon="trash" />}><Surface>{deletedShows.map((deleted, index) => <CollectionRow key={deleted.id} title={deleted.name} subtitle={t('library.restoreShow')} label={t('library.restoreShow') + ' · ' + (deletedIdentities.get(deleted.id)?.actionName ?? deleted.name)} disabled={unavailable} last={index === deletedShows.length - 1} onPress={() => { void mutate(() => library.restoreDeletedShow(deleted.id)) }}><ShowIdentityContext identity={deletedIdentities.get(deleted.id)} /></CollectionRow>)}</Surface></Disclosure> : null}
  </View>
  return <AppShell current="/" scroll={false} footer={promotion}>
    <CollectionViewport<Show> sections={others.length ? [{ key: 'shows', data: others, heading: <SectionLabel title={t('refine.collection')} trailing={<AppText muted>{String(others.length)}</AppText>} /> }] : []}
      header={header} footer={footer} resetKey={search} scopeKey={selectionScope} getResetOffset={() => searchOffset.current} keyExtractor={(item) => item.id}
      renderItem={(show, index) => <CollectionRow key={show.id} title={show.name} subtitle={t(Object.keys(show.cues).length === 1 ? 'common.cueCountOne' : 'common.cueCount', { count: Object.keys(show.cues).length })} leading={<CoverTile title={show.name} uri={showArtwork(show)} />} selected={filtering && show.id === current?.id} last={index === others.length - 1} label={t('library.open') + ' · ' + (identities.get(show.id)?.actionName ?? show.name)} disabled={unavailable} onPress={() => openShow(show.id)} action={<IconButton label={t('common.manage') + ' · ' + (identities.get(show.id)?.actionName ?? show.name)} icon="more" disabled={unavailable} onPress={() => setDialog({ kind: 'manage', showId: show.id })} />}><ShowIdentityContext identity={identities.get(show.id)} /></CollectionRow>} />
    {dialog && (dialog.kind === 'create' || target) ? <WorkflowDialog title={dialog.kind === 'create' ? t('library.create') : dialog.kind === 'rename' ? t('common.rename') : target!.name} dismissDisabled={busy} onDismiss={() => { forgetNameDraft(); setDialog(null) }}><ShowIdentityContext identity={target ? identities.get(target.id) : undefined} /><ControllerRepairNotice expectedShow={target ?? current} onReview={() => setDialog(null)} />{dialog.kind === 'manage' && target ? <><TaskRow icon="edit" label={t('common.rename')} disabled={unavailable} onPress={() => setDialog({ kind: 'rename', showId: target.id })} /><TaskRow glyph="" icon="copy" label={t('common.duplicate')} disabled={unavailable} onPress={() => { void mutate(() => library.duplicateShow(target.id, copiedLibraryName(target.name, ` · ${t('common.duplicate')}`))).then((ok) => { if (ok && mounted.current) setDialog(null) }) }} /><Button label={t('common.delete')} icon="trash" variant="danger" disabled={unavailable} onPress={() => setDialog({ kind: 'delete', showId: target.id })} /></> : dialog.kind === 'delete' && target ? <><AppText>{t('common.confirmDelete')}</AppText><Button label={t('common.delete')} icon="trash" variant="danger" disabled={unavailable} onPress={() => { void mutate(() => library.removeShow(target.id), { message: 'live.deleted', values: { name: target.name }, undo: () => library.restoreDeletedShow(target.id) }).then((ok) => { if (ok && mounted.current) setDialog(null) }) }} /><Button label={t('common.cancel')} disabled={busy} onPress={() => setDialog({ kind: 'manage', showId: target.id })} /></> : <TextEntryForm libraryName key={dialog.kind + (target?.id ?? '')} initialValue={nameDrafts[formKey] ?? target?.name ?? t('library.newShowName')} onValueChange={(value) => setNameDrafts((current) => ({ ...current, [formKey]: value }))} label={t('common.name')} confirmLabel={dialog.kind === 'create' ? t('library.create') : t('common.save')} onCancel={() => { forgetNameDraft(); setDialog(null) }} onConfirm={async (value) => { const ok = await runTask(() => dialog.kind === 'create' ? library.createShow(value, t('library.newPlaylistName')) : library.renameShow(target!.id, value)); if (ok && mounted.current) { forgetNameDraft(); setDialog(null); if (dialog.kind === 'create') router.push('/builder') }; return ok }} />}</WorkflowDialog> : null}
  </AppShell>
}
function PlaylistCard({ show, set, selected, onSelected, draftName, onDraftName }: { show: Show; set: ShowSet; selected: boolean; onSelected: () => void; draftName?: string | undefined; onDraftName?: (value: string | undefined) => void }) {
  const { t } = useI18n(); const { library, runTask, busy } = useApp(); const [actionsOpen, setActionsOpen] = useState(false); const [deleting, setDeleting] = useState(false); const [renaming, setRenaming] = useState(false); const [name, setName] = useState(draftName ?? set.name)
  const index = show.sets.findIndex((candidate) => candidate.id === set.id)
  const validName = validLibraryName(name)
  const mutate = useOneMutation(runTask)
  // Every playlist card repeats these actions, so screen readers need the playlist name too.
  const named = (key: 'common.rename' | 'common.duplicate' | 'common.moveUp' | 'common.moveDown' | 'common.delete') => t(key) + ' · ' + set.name
  return <View style={styles.playlist}><CollectionRow title={set.name} leading={<CoverTile title={set.name} />} subtitle={t(set.cueOrder.length === 1 ? 'common.cueCountOne' : 'common.cueCount', { count: set.cueOrder.length })} selected={selected} last disabled={busy} onPress={() => { if (selected) onSelected(); else void runTask(() => library.select(show.id, set.id), { silent: true }).then((ok) => { if (ok) onSelected() }) }} action={<IconButton label={t('common.manage') + ' · ' + set.name} icon="more" disabled={busy} selected={actionsOpen} onPress={() => setActionsOpen(!actionsOpen)} />} />
    {renaming ? <><Field label={t('common.name')} value={name} onChange={(value) => { setName(value); onDraftName?.(value) }} invalid={!validName} {...(validName ? {} : { helper: t('use.library.nameLimit') })} maxLength={Math.max(1000, set.name.length)} /><Button label={t('common.save')} disabled={busy || !validName} onPress={() => { void runTask(async () => { await library.renameSet(show.id, set.id, checkedName(name)); setRenaming(false); onDraftName?.(undefined) }) }} /></> : null}
    {actionsOpen && !deleting ? <View style={uiStyles.wrap}><Button label={t('common.rename')} accessibilityLabel={named('common.rename')} disabled={busy} onPress={() => setRenaming(!renaming)} /><Button label={t('common.duplicate')} accessibilityLabel={named('common.duplicate')} disabled={busy} onPress={() => { void mutate(() => library.duplicateSet(show.id, set.id)) }} /><Button label={t('common.moveUp')} accessibilityLabel={named('common.moveUp')} disabled={busy || index === 0} onPress={() => { void runTask(() => library.reorderSets(show.id, moved(show.sets.map((candidate) => candidate.id), set.id, -1))) }} /><Button label={t('common.moveDown')} accessibilityLabel={named('common.moveDown')} disabled={busy || index === show.sets.length - 1} onPress={() => { void runTask(() => library.reorderSets(show.id, moved(show.sets.map((candidate) => candidate.id), set.id, 1))) }} /><Button label={t('common.delete')} accessibilityLabel={named('common.delete')} disabled={busy} variant="danger" onPress={() => setDeleting(true)} /></View> : null}{deleting ? <StatusBanner title={t('common.delete')} body={t('common.confirmDelete')} tone="warning"><Button label={t('common.delete')} accessibilityLabel={named('common.delete')} disabled={busy} variant="danger" onPress={() => { void mutate(() => library.removeSet(show.id, set.id), { message: 'live.deleted', values: { name: set.name }, undo: () => library.restoreRevision(show.id, show.revisionId) }) }} /><Button label={t('common.cancel')} disabled={busy} onPress={() => setDeleting(false)} /></StatusBanner> : null}
  </View>
}
/** Which playlist this is, in one line of its own. Its name opens the others, as a name with an arrow does everywhere. */
function PlaylistTitle({ show, set, audioMs, plain = false, disabled, onOpen, children }: { show: Show; set: ShowSet; audioMs: number | null; /** A show with one playlist is known by its own name, and there is nothing to choose. */ plain?: boolean; disabled: boolean; onOpen: () => void; children?: ReactNode }) {
  const { t, isRTL } = useI18n(); const colors = useThemeColors(); const identities = useShowIdentities()
  // The key beside the name is what assistive technology meets; the name itself only makes the same target bigger.
  return <View style={uiStyles.row}><Pressable accessible={false} focusable={false} disabled={disabled || plain} onPress={onOpen} style={({ pressed }) => [uiStyles.row, uiStyles.grow, styles.title, pressed && { backgroundColor: colors.surfacePressed }]}><CoverTile title={plain ? show.name : set.name} uri={showArtwork(show)} /><View style={uiStyles.grow}>
    {plain ? null : <AppText tone="eyebrow" muted numberOfLines={1} accessibilityLabel={show.name}>{isolateName(show.name, isRTL)}</AppText>}<ShowIdentityContext identity={identities.get(show.id)} />
    <View style={styles.titleName}><AppText tone="heading" accessibilityRole="header" accessibilityLabel={plain ? show.name : set.name} numberOfLines={2} style={styles.titleWords}>{isolateName(plain ? show.name : set.name, isRTL)}</AppText>{plain ? null : <View style={styles.titleKey}><IconButton label={t('library.playlists')} icon="chevron-down" disabled={disabled} onPress={onOpen} /></View>}</View>
    {/* An empty playlist says so below, in the words of what to do about it. */}
    {set.cueOrder.length ? <View style={styles.facts}><AppText tone="caption" muted>{t(set.cueOrder.length === 1 ? 'common.cueCountOne' : 'common.cueCount', { count: set.cueOrder.length })}</AppText>{audioMs ? <><AppText tone="caption" accessible={false} importantForAccessibility="no" muted>·</AppText><AppText tone="caption" muted style={uiStyles.figures} accessibilityLabel={`${t('refine.audioPass')}: ${listClock(audioMs)}`}>{listClock(audioMs)}</AppText></> : null}</View> : null}
  </View></Pressable>{children}</View>
}
/** Sound only ever starts here, behind a named row and never from a cover: a connected PA plays it too. It ends with the sheet. */
function ListenRow({ showId, cueId, disabled }: { showId: string; cueId: string; disabled: boolean }) {
  const { t } = useI18n(); const { runTask, previewLibrarySong, previewState, stopPreview } = useApp(); const started = useRef(false)
  const playing = previewState?.cueId === cueId && previewState.phase !== 'stopped'
  useEffect(() => {
    const stop = () => { if (started.current) { started.current = false; void stopPreview().catch(() => undefined) } }
    const lifecycle = AppState.addEventListener('change', (state) => { if (state !== 'active') stop() })
    return () => { lifecycle.remove(); stop() }
  }, [stopPreview])
  return <TaskRow glyph="" icon={playing ? 'stop' : 'play'} label={t(playing ? 'playlist.stopListening' : 'playlist.listen')} disabled={disabled} onPress={() => { if (playing) { started.current = false; void runTask(stopPreview, { silent: true }) } else { started.current = true; void runTask(() => previewLibrarySong(showId, cueId), { silent: true }) } }} />
}
export function BuilderScreen({ promotion }: { promotion?: ReactNode } = {}) {
  const { show, set } = useApp()
  return show ? <BuilderContent key={JSON.stringify([show.id, set?.id ?? null])} {...(promotion ? { promotion } : {})} /> : <EmptySelection />
}
function BuilderContent({ promotion }: { promotion?: ReactNode }) {
  const { t, locale } = useI18n(); const router = useRouter(); const { show: saved, set: savedSet, library, busy: working, liveSession, runTask } = useApp(); const rehearse = useRehearse(); const simple = useSimpleMode()
  // A song that was just set down stays there while it is saved. The saved show takes over as soon as there is one, or puts it back.
  const [planned, setPlanned] = useState<Show | null>(null)
  const moving = planned !== null && planned.revisionId === saved?.revisionId
  const show = moving ? planned : saved; const set = moving ? planned.sets.find((candidate) => candidate.id === savedSet?.id) ?? savedSet : savedSet
  // Saving a move is not something to wait for: keys that dim and light up again under the finger would look like a fault.
  const busy = working && !moving
  // Slider steps can store binary float noise (1.1500000000000001); rows show at most two decimals.
  const rate = useMemo(() => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }), [locale])
  const [playlistName, setPlaylistName] = useState(''); const [editingCueId, setEditingCueId] = useState<string | null>(null); const [editingHit, setEditingHit] = useState(false); /** The song that Next or Previous on the song's page last went to. */ const [stepped, setStepped] = useState<string>(); /** One sheet for the whole playlist: in simple mode it first says what else there is. */ const [sheet, setSheet] = useState<'more' | 'playlists' | null>(null); const [manageTarget, setManageTarget] = useState<{ id: string; asHit: boolean } | null>(null); const [deletingId, setDeletingId] = useState<string | null>(null); const [search, setSearch] = useState(''); const [searching, setSearching] = useState(false)
  const [playlistDrafts, setPlaylistDrafts] = useState<Record<string, string>>({})
  const searchOffset = useRef(0)
  const [transitionFrom, setTransitionFrom] = useState<string | null>(null)
  /** Songs that will become one, in the order in which they were tapped. Null while the list is only a list. */
  const [choosing, setChoosing] = useState<readonly string[] | null>(null); const [combined, setCombined] = useState<number | null>(null); const combining = useRef<AbortController | null>(null); const mounted = useMounted()
  const stopChoosing = useRef(() => { if (combining.current) combining.current.abort(); else setChoosing(null) }); const isChoosing = choosing !== null
  useEffect(() => { if (!isChoosing) return undefined; const handler = BackHandler.addEventListener('hardwareBackPress', () => { stopChoosing.current(); return true }); return () => handler.remove() }, [isChoosing])
  // The editor opens on the tab that was used last, so stepping through ten songs stays on one tab.
  const [editorSection, setEditorSection] = useState<EditorSection>('audio')
  const mutate = useOneMutation(runTask)
  const importing = useSongImport(show && set ? { showId: show.id, setId: set.id } : null)
  // "Add songs" on the welcome page means the phone's files, not another page that asks for the same.
  const importSongs = useRef(importing.start); useEffect(() => { importSongs.current = importing.start })
  const firstSongs = Boolean(set) && !set?.cueOrder.length; useEffect(() => { if (firstSongs && takeSongsAsk()) importSongs.current() }, [firstSongs])
  const transitions = useTransitionCopy(show ?? nothing, set ?? nothing)
  const numbered = useMemo(() => numberedFiles((set?.cueOrder ?? []).map((id) => show?.cues[id]?.name)), [show, set])
  const places = useMemo(() => { const placed = (ids: readonly string[] = []) => ids.map((id, index) => ({ id, index })); return { songs: placed(set?.cueOrder), hits: placed(set?.hitCueIds) } }, [set])
  // With a song open, the next and the previous one are one press away, so theirs come first.
  const waves = useMemo(() => {
    const ids = [...set?.cueOrder ?? [], ...set?.hitCueIds ?? []]; const open = Math.max(0, editingCueId ? ids.indexOf(editingCueId) : 0)
    const files = ids.map((id, index) => { const cue = show?.cues[id]; return { away: Math.abs(index - open), uri: cue?.type === 'audio' ? show?.media[cue.mediaAssetId]?.localUri : undefined } })
    return files.sort((a, b) => a.away - b.away).flatMap(({ uri }) => uri ?? [])
  }, [show, set, editingCueId])
  useWavesAhead(waves)
  // The letters appear as they are typed; the list follows as soon as there is a moment for it.
  const sought = useDeferredValue(search)
  const move = (asHit: boolean, from: number, to: number) => {
    const order = [...(asHit ? set?.hitCueIds : set?.cueOrder) ?? []]; const id = order[from]
    if (!show || !set || working || moving || id === undefined || to < 0 || to >= order.length || from === to) return false
    order.splice(from, 1); order.splice(to, 0, id)
    setPlanned(reordered(show, set.id, order, asHit))
    void mutate(() => library.reorderCues(show.id, set.id, order, asHit), { message: 'playlist.moved', undo: () => library.restoreRevision(show.id, show.revisionId) }).finally(() => setPlanned(null))
    return true
  }
  // A row is drawn again only when something in it changed, so its keys always ask for the order of this moment.
  const latest = useRef(move); const covered = useRef(false); useEffect(() => { latest.current = move; covered.current = editingCueId !== null })
  if (!show) return <EmptySelection />
  const editing = editingCueId ? show.cues[editingCueId] : undefined
  const editor = set && editing?.type === 'audio' && [...set.cueOrder, ...set.hitCueIds].includes(editing.id) ? <AppShell key={'editor-' + editing.id} current="/builder" scroll={false} hideNavigation><OperationStatus suppressLoading /><SongEditor key={editing.id} cue={editing} show={show} set={set} section={editorSection} onSection={setEditorSection} onOpenSong={(id) => { setEditingCueId(id); setStepped(id) }} onBecame={(id) => setEditingCueId((known) => known === editing.id ? id : known)} {...(set.cueOrder.includes(editing.id) && set.cueOrder.filter((id) => show.cues[id]?.type === 'audio').length > 1 ? { onCombine: () => { setEditingCueId(null); setSearch(''); setSearching(false); setChoosing([editing.id]) } } : {})} onManage={() => { setEditingCueId(null); setDeletingId(null); setManageTarget({ id: editing.id, asHit: editingHit || !set.cueOrder.includes(editing.id) }) }} onClose={() => { setEditingCueId(null); setEditorSection('audio') }} /></AppShell> : null
  const managed = manageTarget ? show.cues[manageTarget.id] : undefined; const managedOrder = (manageTarget?.asHit ? set?.hitCueIds : set?.cueOrder) ?? []; const managedIndex = managed ? managedOrder.indexOf(managed.id) : -1
  const duplicateLabel = t(manageTarget?.asHit && managed && set?.cueOrder.includes(managed.id) ? 'use.library.duplicateInOrder' : 'common.duplicate')
  const filtering = Boolean(sought.trim())
  const validPlaylistName = !playlistName.trim() || validLibraryName(playlistName)
  const visibleCues = places.songs.filter(({ id }) => { const cue = show.cues[id]; return cue && searchMatches(sought, cue.name, cue.notes) })
  const visibleHits = places.hits.filter(({ id }) => { const cue = show.cues[id]; return cue && searchMatches(sought, cue.name, cue.notes) })
  // Every song waits for GO, so simple mode only says where one does not. The choice itself is on the song's own page.
  const joinable = (set?.cueOrder ?? []).filter((id) => show.cues[id]?.type === 'audio').length > 1
  const byItself = (id: string) => transitions.loops(id) || !['wait', undefined].includes(transitions.after(id)?.kind)
  const gapBelow = ({ id, index }: { id: string; index: number }, asHit: boolean) => !asHit && !filtering && !choosing && index < (set?.cueOrder.length ?? 0) - 1 && (!simple || byItself(id))
  const cueRow = ({ id, index }: { id: string; index: number }, visibleIndex: number, count: number, asHit: boolean, hold: HoldRow) => {
    const cue = show.cues[id]; if (!cue || !set) return null
    const artwork = cue.type === 'audio' && cue.artworkAssetId ? show.visualAssets?.[cue.artworkAssetId] : null
    const manage = () => { setDeletingId(null); setManageTarget({ id, asHit }) }
    const speed = cue.type === 'audio' ? rate.format(cue.playbackRate ?? 1) : ''; const parts = cue.type === 'audio' ? cue.mix?.parts ?? [] : []; const sounds = new Set(parts.map((part) => part.song.mediaAssetId)).size; const inside = sounds > 1 ? sounds : parts.length
    const details = cue.type === 'audio' ? [listClock(playableDuration(cue, show.media[cue.mediaAssetId])), ...(inside > 1 ? [t('mix.count', { count: inside })] : []), ...(speed === rate.format(1) ? [] : [speed + '×'])].join(' · ') : undefined
    const tag = canonicalColor(cue.colorToken) === 'none' ? undefined : <SongColor token={cue.colorToken} />
    if (choosing) return <CollectionRow numbered indicator="none" selected={choosing.includes(id)} title={songTitle(cue.name, index + 1, numbered)} subtitle={details} leading={<View style={styles.rowLeading}><PickMark place={choosing.indexOf(id)} /><CoverTile title={cue.name} uri={artwork?.localUri} /></View>} label={cue.name + (choosing.includes(id) ? ` · ${choosing.indexOf(id) + 1}` : '')} last={visibleIndex === count - 1} disabled={cue.type !== 'audio' || combined !== null}
      onPress={() => { haptics.selection(); setChoosing((known) => known?.includes(id) ? known.filter((one) => one !== id) : [...known ?? [], id]) }} />
    const length = (asHit ? set.hitCueIds : set.cueOrder).length; const orderable = !filtering && !busy
    return <CollectionRow numbered title={songTitle(cue.name, index + 1, asHit ? undefined : numbered)} subtitle={details} leading={<View style={styles.rowLeading}><RowPlace index={index}>{(place) => <AppText tone="caption" muted maxFontSizeMultiplier={font.scale.stageMax} numberOfLines={1} style={styles.rowNumber}>{String(place + 1).padStart(2, '0')}</AppText>}</RowPlace><CoverTile title={cue.name} uri={artwork?.localUri} /></View>} label={t(asHit ? 'use.library.editHit' : cue.type === 'audio' ? 'editor.open' : 'common.manage') + ' · ' + cue.name} last={visibleIndex === count - 1 || gapBelow({ id, index }, asHit)} disabled={busy} onHold={hold}
      onMoveUp={orderable && index > 0 ? () => { latest.current(asHit, index, index - 1) } : undefined} onMoveDown={orderable && index < length - 1 ? () => { latest.current(asHit, index, index + 1) } : undefined}
      onPress={() => { if (moving) return; if (cue.type === 'audio') { setEditingHit(asHit); setEditingCueId(id); setStepped(undefined) } else manage() }} action={simple ? undefined : <IconButton label={t(asHit ? 'use.library.manageHit' : 'common.manage') + ' · ' + cue.name} icon="more" disabled={busy} onPress={manage} />}>{cue.type === 'audio' ? <SongMetadata cue={cue} asset={show.media[cue.mediaAssetId]} transportMode={set.transportMode} leading={tag} /> : tag}</CollectionRow>
  }
  const rowParts = ({ id, index }: { id: string; index: number }, visibleIndex: number, asHit: boolean) => {
    const cue = show.cues[id]; const audio = cue?.type === 'audio' ? cue : null; const gap = gapBelow({ id, index }, asHit)
    return [cue, audio && show.media[audio.mediaAssetId], audio?.artworkAssetId ? show.visualAssets?.[audio.artworkAssetId] : null, cue && songTitle(cue.name, index + 1, asHit ? undefined : numbered), set?.transportMode, index,
      visibleIndex === (asHit ? visibleHits : visibleCues).length - 1, index === ((asHit ? set?.hitCueIds : set?.cueOrder)?.length ?? 0) - 1, gap, gap && transitions.after(id)?.kind, gap && transitions.ending(id), busy, moving, filtering, simple, t, rate, choosing?.indexOf(id), combined !== null]
  }
  const sections: CollectionSection<{ id: string; index: number }>[] = []
  // The page already says that this is a list of songs. Only a second list, the Hits, makes the first one need a name.
  if (set && visibleCues.length) sections.push({ key: 'songs', data: visibleCues, ...(set.hitCueIds.length ? { compact: true, heading: <SectionLabel title={t('refine.songs')} /> } : {}) })
  if (set && visibleHits.length && !choosing) sections.push({ key: 'hits', data: visibleHits, heading: <View style={uiStyles.gap}><SectionLabel title={t('run.hits')} trailing={<AppText muted>{String(visibleHits.length)}</AppText>} /><AppText tone="caption" muted>{t('use.library.hitsHelp')}</AppText></View> })
  // Computed only while the delete confirmation is open, after the early returns above.
  const alsoRemoved = managed && deletingId === managed.id ? cuesRemovedWith(show, managed.id) : []
  const overview = set ? playlistOverview(show, set) : null
  // An empty playlist asks for one thing: songs. Rehearsing, running and searching wait until there are some.
  const empty = !set?.cueOrder.length && !set?.hitCueIds.length
  const songs = (set?.cueOrder.length ?? 0) + (set?.hitCueIds.length ?? 0); const openPlaylists = () => setSheet('playlists')
  const findMusic = () => router.push({ pathname: '/find-music' as never, params: { showId: show.id, setId: set?.id } })
  const runnable = Boolean(set?.cueOrder.length); const runKeys = <ActionPair><Button label={t(simple ? 'simple.rehearse' : 'nav.rehearsal')} fit icon="rehearse" disabled={busy} onPress={rehearse} /><Button label={t(simple ? 'simple.run' : 'nav.run')} fit icon="play" variant="primary" disabled={busy} onPress={() => router.push('/preflight')} /></ActionPair>
  const addKeys = <ActionPair><Button label={t(simple ? 'simple.add' : 'polish.import')} accessibilityLabel={t(simple ? 'simple.add' : 'builder.import')} fit icon="plus" variant={empty ? 'primary' : 'secondary'} disabled={busy} onPress={() => importing.start()} /><Button label={t('polish.find')} accessibilityLabel={t('finder.title')} fit icon="search" disabled={busy} onPress={findMusic} /></ActionPair>
  const combine = () => {
    if (!set || !choosing || choosing.length < 2 || combining.current) return
    // Inside one recording nothing repeats by itself, and the audience sees one picture. Better said here than found out on stage.
    const songs = choosing.flatMap((one) => { const cue = show.cues[one]; return cue?.type === 'audio' ? [cue] : [] }); const looping = songs.find((cue) => cue.endBehavior === 'loop')
    const notice = looping ? { message: 'mix.loopsOnce' as const, values: { name: looping.name } } : new Set(songs.flatMap((cue) => cue.visualAssetId ?? [])).size > 1 ? { message: 'mix.onePicture' as const } : { silent: true }
    void mutate(async () => {
      // The stored Retry runs this same work again, so it owns a new way to call it off each time.
      const stop = new AbortController(); combining.current = stop; if (mounted.current) setCombined(0)
      try {
        const id = await library.combineSongs(show.id, set.id, choosing, { signal: stop.signal, onProgress: (share) => { if (mounted.current && combining.current === stop) setCombined(share) } })
        if (mounted.current) { setChoosing(null); setEditingHit(false); setStepped(undefined); setEditorSection('audio'); setEditingCueId(id) }
      } finally { if (combining.current === stop) combining.current = null; if (mounted.current) setCombined(null) }
    }, notice)
  }
  const chooseKeys = combined === null ? <ActionPair><Button label={t('common.cancel')} fit disabled={busy} onPress={() => setChoosing(null)} /><Button label={choosing && choosing.length > 1 ? `${t('mix.go')} (${choosing.length})` : t('mix.go')} fit variant="primary" disabled={busy || !choosing || choosing.length < 2} onPress={combine} /></ActionPair>
    : <MixProgress label={t('mix.working')} share={combined} onCancel={() => combining.current?.abort()} />
  const combineKey = joinable && !filtering ? <Button label={t('mix.combine')} icon="waveform" disabled={busy} onPress={() => setChoosing([])} /> : null
  const header = choosing ? <View style={styles.page}><AppText tone="heading" accessibilityRole="header">{t('mix.choose')}</AppText><AppText muted>{t('mix.chooseHelp')}</AppText><OperationStatus suppressLoading /></View> : <View style={styles.page}>
    {set ? <View style={styles.top}>
      <View style={styles.topHalf}>{searching || filtering ? <CollectionSearch value={search} onChange={setSearch} onClose={() => { setSearch(''); setSearching(false) }} label={t('use.library.findCue')} resultCount={visibleCues.length + visibleHits.length} totalCount={songs} onLayout={(event) => { searchOffset.current = event.nativeEvent.layout.y }} />
        : <PlaylistTitle show={show} set={set} audioMs={overview?.audioMs ?? null} plain={simple && show.sets.length === 1} disabled={busy} onOpen={openPlaylists}>{songs > (simple ? searchFrom : 1) ? <IconButton label={t('use.library.findCue')} icon="search" onPress={() => setSearching(true)} /> : null}{simple ? <View style={uiStyles.row}>{empty ? null : <IconButton label={t('simple.add')} icon="plus" emphasis disabled={busy} onPress={() => importing.start()} />}<IconButton label={t('simple.playlistMore')} icon="more" disabled={busy} onPress={() => setSheet('more')} /></View> : null}</PlaylistTitle>}</View>
      {runnable && !simple ? <View style={styles.topHalf}>{runKeys}</View> : null}
    </View> : <><AppText tone="heading" accessibilityRole="header" accessibilityLabel={show.name} numberOfLines={2}>{show.name}</AppText><EmptyState title={t('edge.noPlaylists')}><Button label={t('library.newPlaylist')} variant="primary" disabled={busy} onPress={openPlaylists} /></EmptyState></>}
    <OperationStatus suppressLoading={moving || importing.progress !== null && importing.progress.total > 1} /><SongImportStatus task={importing} /><SimpleNotice />
    {set && empty ? <EmptyState title={t('playlist.empty')} body={t('playlist.emptyHelp', { import: t(simple ? 'simple.add' : 'polish.import') })} /> : null}
    {filtering && !visibleCues.length && !visibleHits.length ? <StatusBanner title={t('use.library.noCues')} body={t('use.library.searchHelp')}><Button label={t('use.library.clearSearch')} onPress={() => setSearch('')} /></StatusBanner> : null}
  </View>
  const facts = <>
    {set && !empty ? <Disclosure title={t('refine.overview')} leading={<LeadIcon icon="info" />}><PlaylistSummary show={show} set={set} /></Disclosure> : null}
    <Disclosure title={t('library.history')} leading={<LeadIcon icon="history" />}><HistoryPanel hosted {...(simple ? { inSheet: true, onRestored: () => setSheet(null) } : {})} /></Disclosure>
  </>
  const footer = choosing ? <View /> : simple && set ? empty || filtering ? <View /> : <View style={styles.listEnd}><AppText tone="caption" muted style={styles.listHint}>{t('simple.listHint')}</AppText>{combineKey}</View> : <View style={[uiStyles.gap, { paddingTop: space.lg }]}>{combineKey}{facts}</View>
  // The list stays where it is below the song's page, so Back shows it at once, at the same place.
  return <View style={styles.pages}><Covered covered={editor !== null} at={stepped}><AppShell key={'playlist-' + set?.id} current="/builder" scroll={false} footer={promotion} hideActionBarWithKeyboard actionBar={!set ? undefined : choosing ? chooseKeys : simple && runnable ? runKeys : addKeys}>
    <CollectionViewport sections={sections} header={header} footer={footer} follow={stepped} resetKey={sought} scopeKey={show.id + ':' + (set?.id ?? '')} getResetOffset={() => covered.current ? null : searchOffset.current} keyExtractor={(item) => item.id}
      movable={!filtering && !choosing && !working && !moving && !liveSession} onMove={(sectionKey, from, to) => move(sectionKey === 'hits', from, to)} drawnFrom={(item, index, sectionKey) => rowParts(item, index, sectionKey === 'hits')}
      renderItem={(item, index, sectionKey, hold) => cueRow(item, index, sectionKey === 'hits' ? visibleHits.length : visibleCues.length, sectionKey === 'hits', hold)}
      renderBelow={(item, _index, sectionKey) => set && gapBelow(item, sectionKey === 'hits') ? <TransitionGap show={show} set={set} cueId={item.id} disabled={busy} onPress={() => setTransitionFrom(item.id)} /> : null} />
    {sheet ? <WorkflowDialog title={t(sheet === 'more' ? 'simple.playlistMore' : 'library.playlists')} dismissDisabled={busy} onDismiss={() => { setSheet(null); setPlaylistDrafts({}) }}>{sheet === 'more' ? <>
      <TaskRow icon="music" label={t('finder.title')} disabled={busy} onPress={() => { setSheet(null); findMusic() }} />
      {songs > 1 ? <TaskRow icon="search" label={t('use.library.findCue')} onPress={() => { setSheet(null); setSearching(true) }} /> : null}
      {joinable ? <TaskRow icon="waveform" label={t('mix.combine')} disabled={busy} onPress={() => { setSheet(null); setSearch(''); setSearching(false); setChoosing([]) }} /> : null}
      <TaskRow icon="list" label={t('library.playlists')} disabled={busy} onPress={openPlaylists} />{facts}</> : <><ControllerRepairNotice expectedShow={show} onReview={() => setSheet(null)} />{show.sets.map((candidate) => <PlaylistCard key={candidate.id} show={show} set={candidate} selected={candidate.id === set?.id} draftName={playlistDrafts[candidate.id]} onDraftName={(value) => setPlaylistDrafts((current) => { const { [candidate.id]: discarded, ...rest } = current; void discarded; return value === undefined ? rest : { ...rest, [candidate.id]: value } })} onSelected={() => setSheet(null)} />)}<View style={[uiStyles.gap, styles.newPlaylist]}><AppText tone="label" accessibilityRole="header">{t('library.newPlaylist')}</AppText><Field label={t('common.name')} placeholder={t('library.newPlaylistName')} value={playlistName} onChange={setPlaylistName} invalid={!validPlaylistName} {...(validPlaylistName ? {} : { helper: t('use.library.nameLimit') })} maxLength={1000} /><Button label={t('library.newPlaylist')} variant="primary" disabled={busy || !validPlaylistName} onPress={() => { void mutate(() => library.createSet(show.id, checkedName(playlistName.trim() || t('library.newPlaylistName')))).then((ok) => { if (ok) { setPlaylistName(''); setSheet(null) } }) }} /></View></>}</WorkflowDialog> : null}
    {transitionFrom && set && show.cues[transitionFrom] ? <WorkflowDialog title={t('transition.title', { name: show.cues[transitionFrom]!.name })} dismissDisabled={busy} onDismiss={() => setTransitionFrom(null)}><TransitionPicker show={show} set={set} cueId={transitionFrom} disabled={busy} onChange={(transition) => { void runTask(() => library.setTransition(show.id, set.id, transitionFrom, transition), { silent: true }) }} /></WorkflowDialog> : null}
    {managed && set ? <WorkflowDialog title={managed.name} dismissDisabled={busy} onDismiss={() => setManageTarget(null)}><ControllerRepairNotice expectedShow={show} onReview={() => setManageTarget(null)} />{deletingId === managed.id ? <><AppText>{t('common.confirmDelete')}</AppText><AppText muted>{t('use.library.deleteCueHelp')}</AppText>{alsoRemoved.length ? <AppText>{t('polish.deleteAlsoRemoves', { names: nameList(alsoRemoved.map((cue) => cue.name), locale) })}</AppText> : null}<Button label={t('common.delete')} icon="trash" variant="danger" disabled={busy} onPress={() => { void mutate(() => library.removeCue(show.id, managed.id), { message: 'live.deleted', values: { name: managed.name }, undo: () => library.restoreRevision(show.id, show.revisionId) }).then((ok) => { if (ok) setManageTarget(null) }) }} /><Button label={t('common.cancel')} disabled={busy} onPress={() => setDeletingId(null)} /></> : <>{managed.type === 'audio' ? <ListenRow key={managed.id} showId={show.id} cueId={managed.id} disabled={busy} /> : null}{joinable && managed.type === 'audio' && !manageTarget?.asHit ? <TaskRow glyph="" icon="waveform" label={t('mix.combineThis')} disabled={busy} onPress={() => { setManageTarget(null); setSearch(''); setSearching(false); setChoosing([managed.id]) }} /> : null}<TaskRow glyph="" icon="copy" label={duplicateLabel} disabled={busy} onPress={() => { void mutate(() => library.duplicateCue(show.id, set.id, managed.id)).then((ok) => { if (ok) setManageTarget(null) }) }} /><TaskRow glyph="" icon="up" label={t('common.moveUp')} disabled={busy || managedIndex <= 0} onPress={() => { void runTask(() => library.reorderCues(show.id, set.id, moved(managedOrder, managed.id, -1), Boolean(manageTarget?.asHit))) }} /><TaskRow glyph="" icon="down" label={t('common.moveDown')} disabled={busy || managedIndex < 0 || managedIndex === managedOrder.length - 1} onPress={() => { void runTask(() => library.reorderCues(show.id, set.id, moved(managedOrder, managed.id, 1), Boolean(manageTarget?.asHit))) }} />{managedOrder.length > 1 ? <AppText tone="caption" muted>{t('playlist.holdHint')}</AppText> : null}<Button label={t('common.delete')} icon="trash" variant="danger" disabled={busy} onPress={() => setDeletingId(managed.id)} /></>}</WorkflowDialog> : null}
  </AppShell></Covered>{editor ? <View style={StyleSheet.absoluteFill}>{editor}</View> : null}</View>
}

/** Not drawn again until it is in sight or `at` names another song. Opening a song changes nothing on it either. */
const Still = memo(function Still({ children }: PropsWithChildren<{ covered: boolean; at: string | undefined }>) { return children }, (before, after) => after.covered && before.at === after.at)
/** The playlist below the song that is open: still there, and out of reach. */
function Covered({ covered, at, children }: PropsWithChildren<{ covered: boolean; at: string | undefined }>) {
  return <View style={styles.pages} pointerEvents={covered ? 'none' : 'auto'} accessibilityElementsHidden={covered} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}><Still covered={covered} at={at}>{children}</Still></View>
}

const nothing = { cues: {}, cueOrder: [] } as const

/** Join cue names the way the app language lists things ("A, B and C"). */
export function nameList(names: readonly string[], locale: string): string {
  try { return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(names) } catch { return names.join(', ') }
}

const styles = StyleSheet.create({
  pages: { flex: 1 }, page: { gap: space.md, paddingBottom: space.xs }, playlist: { gap: space.sm }, newPlaylist: { paddingTop: space.md }, heroActions: { gap: space.sm },
  // Side by side where the screen is wide or lies on its side: the height belongs to the songs.
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }, topHalf: { flexGrow: 1, flexShrink: 1, flexBasis: size.coverLarge * 2, minWidth: 0 },
  title: { marginStart: -space.xs, paddingStart: space.xs, borderRadius: radius.md, borderCurve: 'continuous' }, titleName: { flexDirection: 'row', alignItems: 'center' }, titleWords: { flexShrink: 1 },
  // A full target around the arrow, without making the line of the name any higher.
  titleKey: { marginVertical: (font.lineHeight.heading - size.control) / 2, marginStart: -space.xs },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xxs }, listEnd: { paddingTop: space.lg, gap: space.md }, listHint: { textAlign: 'center' },
  rowLeading: { flexDirection: 'row', alignItems: 'center', gap: space.xs }, 
  // The column stays 24 dp wide; three digits only borrow a little of the space around it.
  rowNumber: { width: size.segment, marginHorizontal: (size.icon - size.segment) / 2, fontVariant: ['tabular-nums'], textAlign: 'center' },
})
