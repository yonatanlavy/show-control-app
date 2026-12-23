import { useRouter } from 'expo-router'
import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { canonicalColor, type Show, type ShowSet } from '../domain'
import { font, radius, size, space } from '../design'
import { useI18n } from '../i18n'
import { useApp } from './AppProvider'
import { controllerReviewRoute, isControllerRepairError, operationErrorKey, taskRetryKey, useTaskFeedback } from './feedback'
import { useMounted } from './navigation'
import { SongEditor, type EditorSection } from './song-editor'
import { SongImportStatus, useSongImport } from './SongImport'
import { TransitionGap, TransitionPicker } from './SongTransition'
import { PlaylistSummary, SongMetadata, playableDuration, playlistOverview, tagInk } from './song-metadata'
import { listClock } from './timing'
import { BackupPanel } from './BackupPanel'
import { IncludedMusicPanel } from './IncludedMusicPanel'
import { BackgroundReliabilityPanel } from './BackgroundReliabilityPanel'
import { HistoryPanel } from './HistoryPanel'
import { ActionPair, AppShell, AppText, Button, CoverTile, Disclosure, Field, IconButton, LeadIcon, QuietProgress, SectionCard, SectionHeader, StatusBanner, Surface, TaskRow, uiStyles } from './primitives'
import { CollectionRow, TextEntryForm, WorkflowDialog } from './workflow-components'
import { CollectionViewport, type CollectionSection } from './CollectionViewport'
import { CollectionSearch, collectionSearchMatches as searchMatches } from './CollectionSearch'
import { EmptyState, PrimaryAction, SectionLabel, ShowHero, StudioWelcome, showArtwork } from './studio-components'
import { isCriticalSessionActive } from '../runtime/critical-session-gate'
import { checkedName, copiedLibraryName, validLibraryName } from '../library/names'
import { cuesRemovedWith } from '../library/operations'
import { ShowIdentityContext, useShowIdentities } from './ShowIdentityContext'
import { buildShowIdentities } from './show-identity'

export { operationErrorKey } from './feedback'
export { HistoryPanel } from './HistoryPanel'
export function OperationStatus({ suppressLoading = false, nativeRecoveryHandled = false }: { suppressLoading?: boolean; nativeRecoveryHandled?: boolean } = {}) {
  const { t } = useI18n(); const router = useRouter(); const { libraryState, busy, error, clearError, retryLastTask } = useApp()
  const { failure: hostedFailure } = useTaskFeedback()
  const [diagnostics, setDiagnostics] = useState(false); const candidate = !isCriticalSessionActive() && hostedFailure ? null : libraryState.status === 'error' ? libraryState.error ?? error : error ?? libraryState.error
  const failure = nativeRecoveryHandled && candidate && ['run.playbackWarning', 'use.audio.interrupted'].includes(operationErrorKey(candidate)) ? null : candidate
return <>{!suppressLoading && (libraryState.status === 'loading' || busy || libraryState.saving) ? <QuietProgress label={t('common.loading')} patient /> : null}{failure ? <StatusBanner title={t('common.error')} body={t(operationErrorKey(failure))} tone="warning"><View style={uiStyles.wrap}><Button label={t(taskRetryKey(failure))} disabled={busy} onPress={() => { if (isControllerRepairError(failure)) { clearError(); router.push(controllerReviewRoute); return }; if (/STALE_REVISION/.test(failure)) { clearError(); router.push('/builder'); return }; void retryLastTask() }} /><Button label={t('common.diagnostics')} variant="ghost" onPress={() => setDiagnostics(!diagnostics)} />{libraryState.status !== 'error' ? <Button label={t('common.dismiss')} variant="ghost" onPress={clearError} /> : null}</View>{diagnostics ? <AppText selectable tone="caption">{failure}</AppText> : null}</StatusBanner> : null}</>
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
function SongColor({ token }: { token?: string | undefined }) {
  const { t } = useI18n(); const value = canonicalColor(token)
  return value === 'none' ? null : <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xxs, alignSelf: 'flex-start' }}><View style={{ width: space.xs, height: space.xs, borderRadius: radius.round, backgroundColor: tagInk[value] }} /><AppText tone="caption" muted>{t(`tag.${value}`)}</AppText></View>
}
export function LibraryScreen({ promotion }: { promotion?: ReactNode } = {}) {
  const router = useRouter(); const mounted = useMounted(); const { t, locale } = useI18n(); const { library, libraryState, runTask, busy } = useApp()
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
  useEffect(() => { let active = true; if (libraryState.status === 'ready') void library.trash().then((shows) => { if (active) setDeletedShows(shows) }).catch(() => undefined); return () => { active = false } }, [library, libraryState.shows, libraryState.status])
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
    void runTask(async () => { await library.select(id, id === current?.id ? currentSet?.id : undefined); if (mounted.current) router.push(route) }, { silent: true }).finally(() => { opening.current = false })
  }
  const countLabel = (count: number) => t(count === 1 ? 'common.cueCountOne' : 'common.cueCount', { count })
  const header = <View style={styles.page}>
    <SectionHeader title={t('library.title')} action={ready && !libraryState.shows.length ? undefined : <IconButton label={t('library.create')} icon="plus" emphasis disabled={unavailable} onPress={() => setDialog({ kind: 'create' })} />} />
    <OperationStatus suppressLoading={ready} />
    {ready && !libraryState.shows.length ? <StudioWelcome title={t('library.emptyTitle')} body={t('library.emptyBody')} action={<PrimaryAction label={t('library.create')} icon="plus" disabled={unavailable} onPress={() => setDialog({ kind: 'create' })} />} /> : null}
    {ready && (libraryState.shows.length > 1 || search) ? <CollectionSearch value={search} onChange={setSearch} label={t('use.library.findShow')} maxLength={searchLimit} resultCount={others.length} totalCount={libraryState.shows.length} onLayout={(event) => { searchOffset.current = event.nativeEvent.layout.y }} /> : null}
    {current && !filtering ? <ShowHero title={current.name} eyebrow={t('refine.currentShow')} subtitle={currentSet ? [...(current.sets.length > 1 ? [t('use.library.activePlaylist', { name: currentSet.name })] : []), countLabel(currentSet.cueOrder.length)] : [countLabel(Object.keys(current.cues).length)]} artworkUri={showArtwork(current)}
      accessory={<IconButton label={t('common.manage') + ' · ' + (identities.get(current.id)?.actionName ?? current.name)} icon="more" disabled={unavailable} onPress={() => setDialog({ kind: 'manage', showId: current.id })} />}
      action={<View style={styles.heroActions}><PrimaryAction label={t('library.open')} accessibilityLabel={t('library.open') + ' · ' + (identities.get(current.id)?.actionName ?? current.name)} icon="list" disabled={unavailable} onPress={() => openShow(current.id)} /><ActionPair><Button label={t('nav.rehearsal')} fit icon="rehearse" disabled={unavailable || !currentSet?.cueOrder.length} onPress={() => openShow(current.id, '/rehearsal')} /><Button label={t('nav.run')} fit icon="play" disabled={unavailable || !currentSet?.cueOrder.length} onPress={() => openShow(current.id, '/preflight')} /></ActionPair>{!currentSet?.cueOrder.length ? <AppText tone="caption" muted>{t(currentSet ? 'edge.playlistEmpty' : 'edge.noPlaylists')}</AppText> : null}</View>}><ShowIdentityContext identity={identities.get(current.id)} /></ShowHero> : null}
    {filtering && !others.length ? <StatusBanner title={t('use.library.noShows')} body={t('use.library.searchHelp')}><Button label={t('use.library.clearSearch')} onPress={() => setSearch('')} /></StatusBanner> : null}
  </View>
  const footer = <View style={[uiStyles.gap, { paddingTop: space.lg }]}>
    {ready ? <BackgroundReliabilityPanel compact /> : null}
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
    {renaming ? <><Field label={t('common.name')} value={name} onChange={(value) => { setName(value); onDraftName?.(value) }} invalid={!validName} helper={t('use.library.nameLimit')} maxLength={Math.max(1000, set.name.length)} /><Button label={t('common.save')} disabled={busy || !validName} onPress={() => { void runTask(async () => { await library.renameSet(show.id, set.id, checkedName(name)); setRenaming(false); onDraftName?.(undefined) }) }} /></> : null}
    {actionsOpen && !deleting ? <View style={uiStyles.wrap}><Button label={t('common.rename')} accessibilityLabel={named('common.rename')} disabled={busy} onPress={() => setRenaming(!renaming)} /><Button label={t('common.duplicate')} accessibilityLabel={named('common.duplicate')} disabled={busy} onPress={() => { void mutate(() => library.duplicateSet(show.id, set.id)) }} /><Button label={t('common.moveUp')} accessibilityLabel={named('common.moveUp')} disabled={busy || index === 0} onPress={() => { void runTask(() => library.reorderSets(show.id, moved(show.sets.map((candidate) => candidate.id), set.id, -1))) }} /><Button label={t('common.moveDown')} accessibilityLabel={named('common.moveDown')} disabled={busy || index === show.sets.length - 1} onPress={() => { void runTask(() => library.reorderSets(show.id, moved(show.sets.map((candidate) => candidate.id), set.id, 1))) }} /><Button label={t('common.delete')} accessibilityLabel={named('common.delete')} disabled={busy} variant="danger" onPress={() => setDeleting(true)} /></View> : null}{deleting ? <StatusBanner title={t('common.delete')} body={t('common.confirmDelete')} tone="warning"><Button label={t('common.delete')} accessibilityLabel={named('common.delete')} disabled={busy} variant="danger" onPress={() => { void mutate(() => library.removeSet(show.id, set.id), { message: 'live.deleted', values: { name: set.name }, undo: () => library.restoreRevision(show.id, show.revisionId) }) }} /><Button label={t('common.cancel')} disabled={busy} onPress={() => setDeleting(false)} /></StatusBanner> : null}
  </View>
}
function CueCount({ count }: { count: number }) { const { t } = useI18n(); return <AppText muted>{count === 1 ? t('common.cueCountOne') : t('common.cueCount', { count })}</AppText> }
export function BuilderScreen({ promotion }: { promotion?: ReactNode } = {}) {
  const { show, set } = useApp()
  return show ? <BuilderContent key={JSON.stringify([show.id, set?.id ?? null])} {...(promotion ? { promotion } : {})} /> : <EmptySelection />
}
function BuilderContent({ promotion }: { promotion?: ReactNode }) {
  const identities = useShowIdentities()
  const { t, locale } = useI18n(); const router = useRouter(); const { show, set, library, busy, runTask } = useApp()
  // Slider steps can store binary float noise (1.1500000000000001); rows show at most two decimals.
  const rate = useMemo(() => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }), [locale])
  const [playlistName, setPlaylistName] = useState(''); const [editingCueId, setEditingCueId] = useState<string | null>(null); const [playlistsOpen, setPlaylistsOpen] = useState(false); const [manageTarget, setManageTarget] = useState<{ id: string; asHit: boolean } | null>(null); const [deletingId, setDeletingId] = useState<string | null>(null); const [search, setSearch] = useState('')
  const [playlistDrafts, setPlaylistDrafts] = useState<Record<string, string>>({})
  const searchOffset = useRef(0)
  const [transitionFrom, setTransitionFrom] = useState<string | null>(null)
  // The editor opens on the tab that was used last, so stepping through ten songs stays on one tab.
  const [editorSection, setEditorSection] = useState<EditorSection>('audio')
  const mutate = useOneMutation(runTask)
  const importing = useSongImport(show && set ? { showId: show.id, setId: set.id } : null)
  if (!show) return <EmptySelection />
  const editing = editingCueId ? show.cues[editingCueId] : undefined
  if (set && editing?.type === 'audio' && [...set.cueOrder, ...set.hitCueIds].includes(editing.id)) return <AppShell key={'editor-' + editing.id} current="/builder" scroll={false} hideNavigation><OperationStatus suppressLoading /><SongEditor key={editing.id} cue={editing} show={show} set={set} section={editorSection} onSection={setEditorSection} onOpenSong={setEditingCueId} onClose={() => { setEditingCueId(null); setEditorSection('audio') }} /></AppShell>
  const managed = manageTarget ? show.cues[manageTarget.id] : undefined; const managedOrder = (manageTarget?.asHit ? set?.hitCueIds : set?.cueOrder) ?? []; const managedIndex = managed ? managedOrder.indexOf(managed.id) : -1
  const duplicateLabel = t(manageTarget?.asHit && managed && set?.cueOrder.includes(managed.id) ? 'use.library.duplicateInOrder' : 'common.duplicate')
  const filtering = Boolean(search.trim())
  const validPlaylistName = !playlistName.trim() || validLibraryName(playlistName)
  const visibleCues = (set?.cueOrder ?? []).map((id, index) => ({ id, index })).filter(({ id }) => { const cue = show.cues[id]; return cue && searchMatches(search, cue.name, cue.notes) })
  const visibleHits = (set?.hitCueIds ?? []).map((id, index) => ({ id, index })).filter(({ id }) => { const cue = show.cues[id]; return cue && searchMatches(search, cue.name, cue.notes) })
  const cueRow = ({ id, index }: { id: string; index: number }, visibleIndex: number, count: number, asHit: boolean) => {
    const cue = show.cues[id]; if (!cue || !set) return null
    const artwork = cue.type === 'audio' && cue.artworkAssetId ? show.visualAssets?.[cue.artworkAssetId] : null
    const manage = () => { setDeletingId(null); setManageTarget({ id, asHit }) }
    const speed = cue.type === 'audio' ? rate.format(cue.playbackRate ?? 1) : ''
    const details = cue.type === 'audio' ? [listClock(playableDuration(cue, show.media[cue.mediaAssetId])), ...(speed === rate.format(1) ? [] : [speed + '×'])].join(' · ') : undefined
    const tag = canonicalColor(cue.colorToken) === 'none' ? undefined : <SongColor token={cue.colorToken} />
    // Between two songs, in playlist order only: a search result's neighbours are not each other's.
    const gap = !asHit && !filtering && index < set.cueOrder.length - 1 ? <TransitionGap show={show} set={set} cueId={id} disabled={busy} onPress={() => setTransitionFrom(id)} /> : null
    return <Fragment key={id}><CollectionRow numbered title={cue.name} subtitle={details} leading={<View style={styles.rowLeading}><AppText tone="caption" muted maxFontSizeMultiplier={font.scale.stageMax} style={styles.rowNumber}>{String(index + 1).padStart(2, '0')}</AppText><CoverTile title={cue.name} uri={artwork?.localUri} /></View>} label={t(asHit ? 'use.library.editHit' : cue.type === 'audio' ? 'editor.open' : 'common.manage') + ' · ' + cue.name} last={visibleIndex === count - 1 || gap !== null} disabled={busy} onPress={() => cue.type === 'audio' ? setEditingCueId(id) : manage()} action={<IconButton label={t(asHit ? 'use.library.manageHit' : 'common.manage') + ' · ' + cue.name} icon="more" disabled={busy} onPress={manage} />}>{cue.type === 'audio' ? <SongMetadata cue={cue} asset={show.media[cue.mediaAssetId]} transportMode={set.transportMode} leading={tag} /> : tag}</CollectionRow>{gap}</Fragment>
  }
  const sections: CollectionSection<{ id: string; index: number }>[] = []
  if (set && visibleCues.length) sections.push({ key: 'songs', data: visibleCues, heading: <View style={uiStyles.gap}><SectionLabel title={t('refine.songs')} trailing={filtering ? <CueCount count={visibleCues.length} /> : undefined} /></View> })
  if (set && visibleHits.length) sections.push({ key: 'hits', data: visibleHits, heading: <View style={uiStyles.gap}><SectionLabel title={t('run.hits')} trailing={<AppText muted>{String(visibleHits.length)}</AppText>} /><AppText tone="caption" muted>{t('use.library.hitsHelp')}</AppText></View> })
  // Computed only while the delete confirmation is open, after the early returns above.
  const alsoRemoved = managed && deletingId === managed.id ? cuesRemovedWith(show, managed.id) : []
  const overview = set ? playlistOverview(show, set) : null
  // An empty playlist asks for one thing: songs. Rehearsing, running and searching wait until there are some.
  const empty = !set?.cueOrder.length && !set?.hitCueIds.length
  const header = <View style={styles.page}>
    <View style={[uiStyles.row, styles.wrapRow]}><View style={styles.headerName}><AppText tone="eyebrow" muted numberOfLines={2} accessibilityLabel={show.name}>{show.name}</AppText><ShowIdentityContext identity={identities.get(show.id)} /></View><View style={styles.headerAction}><Button label={t('library.playlists')} icon="library" variant="ghost" onPress={() => setPlaylistsOpen(true)} disabled={busy} /></View></View>
    {set ? <View style={uiStyles.gap}><View style={[uiStyles.row, styles.album]}><CoverTile title={set.name} uri={showArtwork(show)} large /><View style={[uiStyles.grow, styles.albumCopy]}><AppText tone="title" accessibilityRole="header" accessibilityLabel={set.name} numberOfLines={2}>{set.name}</AppText><View style={styles.facts}><CueCount count={set.cueOrder.length} />{overview?.audioMs ? <><AppText accessible={false} importantForAccessibility="no" muted>·</AppText><AppText muted style={uiStyles.figures} accessibilityLabel={`${t('refine.audioPass')}: ${listClock(overview.audioMs)}`}>{listClock(overview.audioMs)}</AppText></> : null}</View></View></View>{set.cueOrder.length ? <ActionPair><Button label={t('nav.rehearsal')} fit icon="rehearse" disabled={busy} onPress={() => router.push('/rehearsal')} /><Button label={t('nav.run')} fit icon="play" variant="primary" disabled={busy} onPress={() => router.push('/preflight')} /></ActionPair> : null}</View> : <EmptyState title={t('edge.noPlaylists')}><Button label={t('library.newPlaylist')} variant="primary" disabled={busy} onPress={() => setPlaylistsOpen(true)} /></EmptyState>}
    <OperationStatus suppressLoading={importing.progress !== null && importing.progress.total > 1} /><SongImportStatus task={importing} />
    {set && empty ? <EmptyState title={t('common.empty')} /> : null}
    {set ? <>
      {set.cueOrder.length || set.hitCueIds.length ? <CollectionSearch value={search} onChange={setSearch} label={t('use.library.findCue')} resultCount={visibleCues.length + visibleHits.length} totalCount={set.cueOrder.length + set.hitCueIds.length} onLayout={(event) => { searchOffset.current = event.nativeEvent.layout.y }} /> : null}
      {filtering && !visibleCues.length && !visibleHits.length ? <StatusBanner title={t('use.library.noCues')} body={t('use.library.searchHelp')}><Button label={t('use.library.clearSearch')} onPress={() => setSearch('')} /></StatusBanner> : null}
    </> : null}
  </View>
  const footer = <View style={[uiStyles.gap, { paddingTop: space.lg }]}>
    {set && !empty ? <Disclosure title={t('refine.overview')} leading={<LeadIcon icon="info" />}><PlaylistSummary show={show} set={set} /></Disclosure> : null}
    <Disclosure title={t('library.history')} leading={<LeadIcon icon="history" />}><HistoryPanel hosted /></Disclosure>
  </View>
  return <AppShell key={'playlist-' + set?.id} current="/builder" scroll={false} footer={promotion} hideActionBarWithKeyboard actionBar={set ? <ActionPair><Button label={t('polish.import')} accessibilityLabel={t('builder.import')} fit icon="plus" variant={empty ? 'primary' : 'secondary'} disabled={busy} onPress={() => importing.start()} /><Button label={t('polish.find')} accessibilityLabel={t('finder.title')} fit icon="search" disabled={busy} onPress={() => router.push({ pathname: '/find-music' as never, params: { showId: show.id, setId: set.id } })} /></ActionPair> : undefined}>
    <CollectionViewport sections={sections} header={header} footer={footer} resetKey={search} scopeKey={show.id + ':' + (set?.id ?? '')} getResetOffset={() => searchOffset.current} keyExtractor={(item) => item.id}
      renderItem={(item, index, sectionKey) => cueRow(item, index, sectionKey === 'hits' ? visibleHits.length : visibleCues.length, sectionKey === 'hits')} />
    {playlistsOpen ? <WorkflowDialog title={t('library.playlists')} dismissDisabled={busy} onDismiss={() => { setPlaylistsOpen(false); setPlaylistDrafts({}) }}><ControllerRepairNotice expectedShow={show} onReview={() => setPlaylistsOpen(false)} />{show.sets.map((candidate) => <PlaylistCard key={candidate.id} show={show} set={candidate} selected={candidate.id === set?.id} draftName={playlistDrafts[candidate.id]} onDraftName={(value) => setPlaylistDrafts((current) => { const { [candidate.id]: discarded, ...rest } = current; void discarded; return value === undefined ? rest : { ...rest, [candidate.id]: value } })} onSelected={() => setPlaylistsOpen(false)} />)}<View style={[uiStyles.gap, styles.newPlaylist]}><AppText tone="label" accessibilityRole="header">{t('library.newPlaylist')}</AppText><Field label={t('common.name')} placeholder={t('library.newPlaylistName')} value={playlistName} onChange={setPlaylistName} invalid={!validPlaylistName} helper={t('use.library.nameLimit')} maxLength={1000} /><Button label={t('library.newPlaylist')} variant="primary" disabled={busy || !validPlaylistName} onPress={() => { void mutate(() => library.createSet(show.id, checkedName(playlistName.trim() || t('library.newPlaylistName')))).then((ok) => { if (ok) { setPlaylistName(''); setPlaylistsOpen(false) } }) }} /></View></WorkflowDialog> : null}
    {transitionFrom && set && show.cues[transitionFrom] ? <WorkflowDialog title={t('transition.title', { name: show.cues[transitionFrom]!.name })} dismissDisabled={busy} onDismiss={() => setTransitionFrom(null)}><TransitionPicker show={show} set={set} cueId={transitionFrom} disabled={busy} onChange={(transition) => { void runTask(() => library.setTransition(show.id, set.id, transitionFrom, transition), { silent: true }) }} /></WorkflowDialog> : null}
    {managed && set ? <WorkflowDialog title={managed.name} dismissDisabled={busy} onDismiss={() => setManageTarget(null)}><ControllerRepairNotice expectedShow={show} onReview={() => setManageTarget(null)} />{deletingId === managed.id ? <><AppText>{t('common.confirmDelete')}</AppText><AppText muted>{t('use.library.deleteCueHelp')}</AppText>{alsoRemoved.length ? <AppText>{t('polish.deleteAlsoRemoves', { names: nameList(alsoRemoved.map((cue) => cue.name), locale) })}</AppText> : null}<Button label={t('common.delete')} icon="trash" variant="danger" disabled={busy} onPress={() => { void mutate(() => library.removeCue(show.id, managed.id), { message: 'live.deleted', values: { name: managed.name }, undo: () => library.restoreRevision(show.id, show.revisionId) }).then((ok) => { if (ok) setManageTarget(null) }) }} /><Button label={t('common.cancel')} disabled={busy} onPress={() => setDeletingId(null)} /></> : <><TaskRow glyph="" icon="copy" label={duplicateLabel} disabled={busy} onPress={() => { void mutate(() => library.duplicateCue(show.id, set.id, managed.id)).then((ok) => { if (ok) setManageTarget(null) }) }} /><TaskRow glyph="" icon="up" label={t('common.moveUp')} disabled={busy || managedIndex <= 0} onPress={() => { void runTask(() => library.reorderCues(show.id, set.id, moved(managedOrder, managed.id, -1), Boolean(manageTarget?.asHit))) }} /><TaskRow glyph="" icon="down" label={t('common.moveDown')} disabled={busy || managedIndex < 0 || managedIndex === managedOrder.length - 1} onPress={() => { void runTask(() => library.reorderCues(show.id, set.id, moved(managedOrder, managed.id, 1), Boolean(manageTarget?.asHit))) }} /><Button label={t('common.delete')} icon="trash" variant="danger" disabled={busy} onPress={() => setDeletingId(managed.id)} /></>}</WorkflowDialog> : null}
  </AppShell>
}

/** Join cue names the way the app language lists things ("A, B and C"). */
export function nameList(names: readonly string[], locale: string): string {
  try { return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(names) } catch { return names.join(', ') }
}

const styles = StyleSheet.create({
  page: { gap: space.md }, playlist: { gap: space.sm }, newPlaylist: { paddingTop: space.md }, heroActions: { gap: space.sm },
  album: { gap: space.md }, albumCopy: { gap: space.xxs }, facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xxs },
  rowLeading: { flexDirection: 'row', alignItems: 'center', gap: space.xs }, rowNumber: { width: size.icon, fontVariant: ['tabular-nums'], textAlign: 'center' },
  // Ghost padding is optical, not structural: its label ends on the page margin.
  headerAction: { marginEnd: -space.md }, wrapRow: { flexWrap: 'wrap' },
  // Keeps a readable name column; the Playlists button drops below it at large text.
  headerName: { flexGrow: 1, flexShrink: 1, flexBasis: size.coverLarge, minWidth: 0 },
})
