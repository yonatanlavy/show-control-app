import { randomUUID } from 'expo-crypto'
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, AppState, Pressable, StyleSheet, View } from 'react-native'
import { font, opacity, radius, size, space, useThemeColors } from '../design'
import { arranged, DEFAULT_CROSSFADE_MS, inARow, LONGEST_JOIN_MS, MAX_MIX_PARTS, mixMs, onTimeline, partMs, soundingJoins, suggestedJoin, type AudioCue, type MixJoin, type MixPart, type MixSong, type Show, type ShowSet, type SongMix } from '../domain'
import { useI18n } from '../i18n'
import type { MixExcerpt } from '../library'
import { plainSong, recipe, rootOf, sounding, type Sounding } from '../library/mixing'
import { numberedFiles, songTitle } from '../library/names'
import { useApp } from './AppProvider'
import { isolateName } from './CueTitle'
import { operationErrorKey } from './feedback'
import { haptics } from './haptics'
import { AppIcon } from './icons'
import { copiesOf } from './mix-lanes'
import { MixTimeline } from './MixTimeline'
import { useMounted } from './navigation'
import { AppText, Button, CoverTile, Disclosure, IconButton, Progress, Segments, type SliderScale, StatusBanner, Surface, TaskRow, uiStyles, useFocusRing, ValueSlider } from './primitives'
import { Choice } from './SongTransition'
import { listClock, tenthClock, typedClock } from './timing'
import { CollectionRow, WorkflowDialog } from './workflow-components'

/** Several presses in a row are one change, and one new recording. */
const SETTLE_MS = 700
/** Enough of the song before to hear where the next one comes in. */
const LEAD_MS = 4000
const TAIL_MS = 5000

/** What the page around it has to know: whether the finished song is behind what is on the page, and the way to wait for it. */
export interface MixSaves { finished: () => Promise<boolean> | null }
/** One recording on its way. */
interface Job { readonly target: SongMix; readonly stop: AbortController; readonly done: Promise<boolean> }
type Run = (work: () => Promise<unknown>) => Promise<boolean>
const seconds = (value: number) => Math.round(value * 1000)

/** Which songs of the playlist are chosen, in the order of the taps. */
export function PickMark({ place }: { place: number }) {
  const colors = useThemeColors(); const chosen = place >= 0
  return <View style={[styles.mark, { borderColor: chosen ? colors.accent : colors.borderStrong, backgroundColor: chosen ? colors.accent : colors.transparent }]}>{chosen ? <AppText tone="label" maxFontSizeMultiplier={font.scale.goMax} style={[uiStyles.figures, { color: colors.accentInk }]}>{String(place + 1)}</AppText> : null}</View>
}

/** Making the recording takes a few seconds for long songs. It says how far it is, and never covers the page. */
export function MixProgress({ label, share, onCancel }: { label: string; share: number; onCancel?: () => void }) {
  const { t } = useI18n()
  return <View style={styles.progress} accessibilityLiveRegion="polite"><View style={[uiStyles.row, styles.progressWords]}><AppText tone="label" style={uiStyles.grow}>{label}</AppText>{onCancel ? <Button compact variant="ghost" label={t('common.cancel')} onPress={onCancel} /> : null}</View><Progress value={share} /></View>
}

/** The songs inside a combined one: how each hands over to the next, or where each lies on a timeline. */
export function MixEditor({ cue, show, set, disabled, level, run, savesRef, onApart, onBecame }: { cue: AudioCue; show: Show; set: ShowSet; disabled: boolean; /** The same loudness control as on any song. */ level: { scale: SliderScale; format: (value: number) => string; min: number; max: number }; run: Run; savesRef: RefObject<MixSaves | null>; onApart: () => void; /** One song was left, and it goes by its own name again. */ onBecame: (cueId: string) => void }) {
  const { t, locale, isRTL } = useI18n(); const { library, clearError, previewState, stopPreview, preview } = useApp(); const mounted = useMounted(); const { media } = show
  const saved = useMemo(() => recipe(cue, media), [cue, media]); const [draft, setDraft] = useState<SongMix | null>(null); const mix = draft ?? saved
  const [share, setShare] = useState<number | null>(null); const [failure, setFailure] = useState<string | null>(null)
  const [joinAt, setJoinAt] = useState<number | null>(null); const [selected, setSelected] = useState<string | null>(null); const [adding, setAdding] = useState(false)
  const amounts = useMemo(() => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }), [locale]); const time = (ms: number) => t('song.seconds', { value: amounts.format(ms / 1000) })

  // What is on the page and not in the show yet. A newer change calls the recording for an older one off.
  const wanted = useRef<SongMix | null>(null); const timer = useRef<ReturnType<typeof setTimeout> | null>(null); const job = useRef<Job | null>(null)
  /** How the whole song sounded when the recipe on the page was read, so a volume that is changed beside it is kept too. */
  const from = useRef<Sounding | null>(null)
  const save = useCallback((leaving = false): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current); timer.current = null
    const target = wanted.current; if (!target || job.current?.target === target) return job.current?.done ?? Promise.resolve(true)
    job.current?.stop.abort(); const stop = new AbortController(); let kept = false; let reason = ''
    if (!leaving) { setFailure(null); setShare(0) }
    const mine: Job = { target, stop, done: run(async () => {
      try { const saved = await library.saveMix(show.id, set.id, cue.id, target, { signal: stop.signal, ...(from.current ? { from: from.current } : {}), onProgress: (value) => { if (mounted.current && job.current?.stop === stop) setShare(value) } }); kept = true; from.current = sounding(target, media); if (!saved.cues[cue.id]) onBecame(rootOf(target.parts[0]!)); return undefined }
      catch (error) { if (stop.signal.aborted) return null; reason = error instanceof Error ? error.message : String(error); if (!mounted.current) throw error; clearError(); return null }
    }).then((): boolean | Promise<boolean> => {
      // Something newer is on its way: whoever waits for this one waits for that one too.
      if (job.current !== mine) return job.current?.done ?? kept
      job.current = null; if (kept && wanted.current === target) wanted.current = null
      if (mounted.current) { setShare(null); if (kept && !wanted.current) setDraft(null); if (reason) setFailure(reason) }
      return kept
    }) }
    job.current = mine; return mine.done
  }, [clearError, cue.id, library, media, mounted, onBecame, run, set.id, show.id])
  const latestSave = useRef(save); useEffect(() => { latestSave.current = save })
  useEffect(() => {
    savesRef.current = { finished: () => wanted.current || job.current ? latestSave.current() : null }
    const lifecycle = AppState.addEventListener('change', (state) => { if (state !== 'active' && timer.current) void latestSave.current() })
    // Leaving the page keeps what was changed on it, also what could not be saved before: a second failure is said on the next page, with Retry. It is saved behind the playlist, and the sounds that were ready for the next change can go.
    return () => { lifecycle.remove(); savesRef.current = null; const last = latestSave.current(true); void last.finally(() => library.doneMixing()) }
  }, [library, savesRef])
  const change = (next: SongMix) => {
    if (!wanted.current && !job.current) from.current = sounding(saved, media)
    const tidy = arranged(next, media); wanted.current = tidy; setDraft(tidy); setFailure(null)
    if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => { void latestSave.current() }, SETTLE_MS)
  }
  const part = (id: string | null) => mix.parts.find((one) => one.song.id === id); const at = mix.parts.findIndex((one) => one.song.id === selected)
  // A fade that is chosen here is the song's own from now on.
  const tune = (id: string, changes: Partial<MixSong>) => change({ ...mix, parts: mix.parts.map(({ own, ...one }) => one.song.id !== id ? { ...one, ...(own ? { own } : {}) } : { ...one, song: { ...one.song, ...changes }, ...(own && changes.fadeInMs === undefined && changes.fadeOutMs === undefined ? { own } : {}) }) })
  const takeOut = (ids: readonly string[]) => { setSelected(null); change({ ...mix, parts: mix.parts.filter((one) => !ids.includes(one.song.id)) }) }

  /** A few seconds around one place, made for listening only. */
  const [hearing, setHearing] = useState<string | null>(null); const [making, setMaking] = useState<number | null>(null); const excerpt = useRef<MixExcerpt | null>(null); const asked = useRef<AbortController | null>(null)
  const endHearing = useCallback(() => { asked.current?.abort(); asked.current = null; excerpt.current?.release(); excerpt.current = null }, [])
  useEffect(() => endHearing, [endHearing])
  const heard = hearing !== null && previewState?.cueId === hearing && previewState.phase !== 'stopped'; const wasHeard = useRef(false)
  useEffect(() => { if (wasHeard.current && !heard) { endHearing(); setHearing(null) } wasHeard.current = heard }, [heard, endHearing])
  const hear = (key: string, fromMs: number, toMs: number) => {
    const id = `${cue.id}:${key}`; endHearing(); if (hearing === id) { setHearing(null); setMaking(null); void run(stopPreview); return }
    const stop = new AbortController(); asked.current = stop; setHearing(id); setMaking(null); wasHeard.current = false
    void run(async () => {
      try {
        const made = await library.excerpt(show.id, mix, { fromMs: Math.max(0, fromMs), toMs: Math.min(mixMs(mix, media), toMs) }, { signal: stop.signal, onProgress: (value) => { if (mounted.current && asked.current === stop) setMaking(value) } })
        if (mounted.current && asked.current === stop) setMaking(null)
        if (stop.signal.aborted || !mounted.current) { made.release(); return null }
        excerpt.current = made
        await preview({ ...plainSong(cue), id, ...sounding(mix, media), mediaAssetId: made.asset.id, trimInMs: 0, fadeInMs: 150, fadeOutMs: 400, playbackRate: 1 }, 0, made.asset); return undefined
      } catch (error) { if (stop.signal.aborted) return null; endHearing(); if (mounted.current) { setHearing(null); setMaking(null) } throw error }
    })
  }
  const hearJoin = (index: number) => { const next = mix.parts[index + 1]!; const join = joins[index]!; const middle = next.startMs + (join.kind === 'crossfade' ? join.ms : 0); hear(`join-${index}`, next.startMs - LEAD_MS - (join.kind === 'fade' ? join.ms : 0), middle + TAIL_MS) }

  const joins = mix.layout === 'row' ? soundingJoins(mix, media) : []
  const joinText = (join: MixJoin) => join.kind === 'cut' ? t('mix.cut') : t(join.kind === 'crossfade' ? 'mix.isCrossfade' : 'mix.isFade', { seconds: amounts.format(join.ms / 1000) })
  const setJoin = (index: number, join: MixJoin) => change({ ...mix, parts: mix.parts.map((one, place) => place === index ? { ...one, join } : one) })
  const relayout = (layout: SongMix['layout']) => {
    if (layout === mix.layout) return
    setSelected(null)
    if (layout === 'timeline') { change(onTimeline(mix, media)); return }
    const row = inARow(mix, media); const same = row.parts.length === mix.parts.length && row.parts.every((one, index) => Math.abs(one.startMs - mix.parts[index]!.startMs) < 60)
    if (same) change(row); else Alert.alert(t('mix.toRow'), t('mix.toRowHelp'), [{ text: t('common.cancel'), style: 'cancel' }, { text: t('mix.row'), onPress: () => change(row) }])
  }
  const names = set.cueOrder.map((id) => show.cues[id]?.name); const numbered = numberedFiles([...names, ...mix.parts.map((one) => one.song.name)])
  const title = (song: MixSong) => songTitle(song.name, 0, numbered)
  const add = (songs: readonly MixSong[]) => {
    const end = mixMs(mix, media); let from = end
    const added = songs.map((song): MixPart => { const startMs = from; from += partMs(song, media); return { song, startMs } })
    const last = mix.parts.at(-1)!; const joinsLast = mix.layout === 'row' && added[0] ? [...mix.parts.slice(0, -1), { ...last, join: suggestedJoin(last.song, added[0].song, media) }] : mix.parts
    change({ ...mix, parts: [...joinsLast, ...added] })
  }

  const open = part(selected); const join = joinAt === null ? undefined : joins[joinAt]
  const controls = open ? <PartControls key={open.song.id} part={open} name={isolateName(title(open.song), isRTL)} mix={mix} media={media} disabled={disabled} level={level} time={time} onTune={(changes) => tune(open.song.id, changes)} onChange={change} onTakeOut={takeOut}
    hearKey={<HearKey active={hearing === `${cue.id}:part-${open.song.id}`} label={`${t('common.preview')} · ${open.song.name}`} disabled={disabled} onPress={() => hear(`part-${open.song.id}`, open.startMs, open.startMs + TAIL_MS * 2)} />}
    order={mix.layout === 'row' ? { first: at === 0, last: at === mix.parts.length - 1, move: (step) => { const parts = [...mix.parts]; const [moved] = parts.splice(at, 1); parts.splice(at + step, 0, moved!); change({ layout: 'row', parts }) } } : null} /> : null
  const listening = previewState?.cueId === cue.id && previewState.phase !== 'stopped'
  return <View style={styles.section}>
    <MixHeading title={t('mix.inside')} working={share !== null ? t('mix.saving') : making !== null ? t('song.reading') : null} share={share ?? making ?? 0} />
    <Segments options={(['row', 'timeline'] as const).map((value) => ({ value, label: t(`mix.${value}`) }))} selected={mix.layout} disabled={disabled} onChange={relayout} />
    <MixTimeline key={mix.layout} mix={mix} show={show} selected={selected} listening={listening} disabled={disabled} title={title} onSelect={(id) => setSelected((known) => known === id && mix.layout === 'timeline' ? null : id)} {...(mix.layout === 'timeline' ? { onMove: (id: string, startMs: number) => change({ ...mix, parts: mix.parts.map((one) => one.song.id === id ? { ...one, startMs } : one) }) } : {})} />
    {failure ? <StatusBanner title={t('studio.notSaved')} body={t(operationErrorKey(failure))} tone="warning"><Button label={t('common.retry')} disabled={disabled} onPress={() => { void save() }} /><Button label={t('workflow.discard')} variant="ghost" disabled={disabled} onPress={() => { wanted.current = null; setDraft(null); setFailure(null) }} /></StatusBanner> : null}
    {mix.layout === 'row' ? <View>{mix.parts.map((one, index) => { const following = joins[index]
      return <View key={one.song.id}><CollectionRow slim numbered title={title(one.song)} subtitle={listClock(partMs(one.song, media))} leading={<View style={[uiStyles.row, styles.leading]}><AppText tone="caption" muted maxFontSizeMultiplier={font.scale.stageMax} style={[uiStyles.figures, styles.number]}>{amounts.format(index + 1)}</AppText><CoverTile title={one.song.name} small uri={one.song.artworkAssetId ? show.visualAssets?.[one.song.artworkAssetId]?.localUri : undefined} /></View>} label={`${t('editor.open')} · ${one.song.name}`} last disabled={disabled} onPress={() => setSelected(one.song.id)} />
        {following ? <View style={[uiStyles.row, styles.join]}><JoinLine text={joinText(following)} label={`${t('mix.joinTitle', { current: one.song.name, next: mix.parts[index + 1]!.song.name })}: ${joinText(following)}`} soft={following.kind !== 'cut'} disabled={disabled} onPress={() => setJoinAt(index)} /><HearKey active={hearing === `${cue.id}:join-${index}`} label={`${t('mix.hear')} · ${one.song.name}`} disabled={disabled} onPress={() => hearJoin(index)} /></View> : null}</View> })}</View>
      : open ? <Surface>{controls}</Surface> : <AppText tone="caption" muted style={styles.hint}>{t('mix.timelineHint')}</AppText>}
    <TaskRow icon="plus" glyph="" label={t('mix.add')} disabled={disabled || mix.parts.length >= MAX_MIX_PARTS} onPress={() => setAdding(true)} />
    <TaskRow icon="list" glyph="" label={t('mix.apart')} body={t('mix.apartHelp')} disabled={disabled} onPress={() => Alert.alert(t('mix.apart'), t('mix.apartHelp'), [{ text: t('common.cancel'), style: 'cancel' }, { text: t('mix.apart'), onPress: () => { wanted.current = null; if (timer.current) clearTimeout(timer.current); timer.current = null; job.current?.stop.abort(); onApart() } }])} />
    {mix.layout === 'row' && open ? <WorkflowDialog title={title(open.song)} onDismiss={() => setSelected(null)}>{controls}</WorkflowDialog> : null}
    {join && joinAt !== null ? <JoinSheet join={join} names={{ current: isolateName(title(mix.parts[joinAt]!.song), isRTL), next: isolateName(title(mix.parts[joinAt + 1]!.song), isRTL) }} longest={Math.min(LONGEST_JOIN_MS, partMs(mix.parts[joinAt]!.song, media), partMs(mix.parts[joinAt + 1]!.song, media))} disabled={disabled} time={time} hearing={hearing === `${cue.id}:join-${joinAt}`} onHear={() => hearJoin(joinAt)} onChange={(next) => setJoin(joinAt, next)} onDismiss={() => setJoinAt(null)} /> : null}
    {adding ? <AddSongs show={show} set={set} pieceId={cue.id} mix={mix} disabled={disabled} run={run} title={title} onAdd={add} onDismiss={() => setAdding(false)} /> : null}
  </View>
}

/** The same room whether a new recording is being made or not, so nothing on the page moves when one begins or ends. */
function MixHeading({ title, working, share }: { title: string; working: string | null; share: number }) {
  return <View style={styles.heading}><AppText tone="label" accessibilityRole="header" numberOfLines={1} muted={working !== null}>{working ?? title}</AppText><View style={working === null && styles.unseen}><Progress value={share} /></View></View>
}

function HearKey({ active, label, disabled, onPress }: { active: boolean; label: string; disabled: boolean; onPress: () => void }) {
  const { t } = useI18n(); return <IconButton label={active ? t('playlist.stopListening') : label} icon={active ? 'stop' : 'play'} disabled={disabled} onPress={onPress} />
}

/** What happens between two songs, on the line that joins them. */
function JoinLine({ text, label, soft, disabled, onPress }: { text: string; label: string; soft: boolean; disabled: boolean; onPress: () => void }) {
  const colors = useThemeColors(); const { focused, focusHandlers } = useFocusRing(); const ink = soft ? colors.accent : colors.textMuted
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} {...focusHandlers} style={({ pressed }) => [styles.joinLine, pressed && { backgroundColor: colors.surfacePressed }, focused && uiStyles.focusRing, disabled && { opacity: opacity.disabled }]}>
    <View style={styles.rail}><View style={[styles.line, { backgroundColor: soft ? colors.accent : colors.border }]} /></View><AppText tone={soft ? 'eyebrow' : 'caption'} style={{ color: ink, flexShrink: 1 }}>{text}</AppText><AppIcon name="chevron-down" small tint={ink} />
  </Pressable>
}

function JoinSheet({ join, names, longest, disabled, time, hearing, onHear, onChange, onDismiss }: { join: MixJoin; names: { current: string; next: string }; longest: number; disabled: boolean; time: (ms: number) => string; hearing: boolean; onHear: () => void; onChange: (join: MixJoin) => void; onDismiss: () => void }) {
  const { t } = useI18n(); const kept = useRef(join.kind === 'cut' ? Math.min(DEFAULT_CROSSFADE_MS, longest) : join.ms); useEffect(() => { if (join.kind !== 'cut') kept.current = join.ms })
  return <WorkflowDialog title={t('mix.joinTitle', names)} onDismiss={onDismiss}>
    <View accessibilityRole="radiogroup" style={styles.choices}>
      <Choice label={t('transition.crossfade')} body={t('mix.crossfadeHelp', names)} selected={join.kind === 'crossfade'} disabled={disabled} onPress={() => onChange({ kind: 'crossfade', ms: kept.current })} />
      <Choice label={t('mix.fade')} body={t('mix.fadeHelp', names)} selected={join.kind === 'fade'} disabled={disabled} onPress={() => onChange({ kind: 'fade', ms: kept.current })} />
      <Choice label={t('mix.cut')} body={t('mix.cutHelp', names)} selected={join.kind === 'cut'} disabled={disabled} onPress={() => onChange({ kind: 'cut' })} />
    </View>
    {join.kind === 'cut' ? null : <ValueSlider label={t(join.kind === 'crossfade' ? 'editor.crossfadeDuration' : 'mix.fadeLength')} value={join.ms / 1000} min={0.1} max={Math.max(0.2, Math.min(15, longest / 1000), join.ms / 1000)} step={0.1} adjustmentStep={0.5} disabled={disabled} formatValue={(value) => time(value * 1000)} onChange={(value) => onChange({ kind: join.kind, ms: seconds(value) })} />}
    <Button label={t(hearing ? 'playlist.stopListening' : 'mix.hear')} icon={hearing ? 'stop' : 'play'} variant="primary" disabled={disabled} onPress={onHear} />
  </WorkflowDialog>
}

/** Everything about one sound inside the piece. */
function PartControls({ part, name, mix, media, disabled, level, time, hearKey, order, onTune, onChange, onTakeOut }: { part: MixPart; name: string; mix: SongMix; media: Show['media']; disabled: boolean; level: { scale: SliderScale; format: (value: number) => string; min: number; max: number }; time: (ms: number) => string; hearKey: React.ReactNode; order: { first: boolean; last: boolean; move: (step: number) => void } | null; onTune: (changes: Partial<MixSong>) => void; onChange: (mix: SongMix) => void; onTakeOut: (ids: readonly string[]) => void }) {
  const { t, locale } = useI18n(); const { song } = part; const whole = media[song.mediaAssetId]?.durationMs ?? 0; const end = song.trimOutMs ?? whole; const length = partMs(song, media); const counts = useMemo(() => new Intl.NumberFormat(locale), [locale])
  const free = order === null; const copies = copiesOf(mix, song.id); const ids = new Set(copies.map((one) => one.song.id)); const every = copies.length > 1 ? copies.at(-1)!.startMs - copies.at(-2)!.startMs : length
  const spread = (count: number, gap: number) => {
    const first = copies[0]!; const set = Array.from({ length: count }, (_, index): MixPart => ({ ...copies[index] ?? { ...first, copyOf: rootOf(first), song: { ...first.song, id: randomUUID() } }, startMs: first.startMs + index * gap }))
    // Copies that somebody put elsewhere stay there while only another one is added or taken away.
    const even = gap !== every; onChange({ layout: 'timeline', parts: [...mix.parts.filter((one) => !ids.has(one.song.id)), ...set.map((one, index) => !even && copies[index] ? copies[index] : !even ? { ...one, startMs: copies.at(-1)!.startMs + (index - copies.length + 1) * gap } : one)] })
  }
  const total = mixMs(mix, media)
  return <View style={uiStyles.gap}>
    <View style={uiStyles.row}><View style={uiStyles.grow}>{free ? <AppText tone="label" numberOfLines={1}>{name}</AppText> : null}<AppText muted tone="caption">{listClock(length)}</AppText></View>{hearKey}</View>
    {free ? <>
      <ValueSlider label={t('mix.begins')} value={part.startMs / 1000} min={0} max={Math.max(total, part.startMs + 10_000) / 1000} step={0.01} adjustmentStep={0.1} disabled={disabled} formatValue={(value) => typedClock(seconds(value))} onChange={(value) => onChange({ ...mix, parts: mix.parts.map((one) => one.song.id === song.id ? { ...one, startMs: seconds(value) } : one) })} />
      <View style={uiStyles.row} accessible={false}><AppText tone="label" style={uiStyles.grow}>{t('mix.times')}</AppText><View style={[uiStyles.row, styles.count]}><IconButton label={`${t('common.decrease')} · ${t('mix.times')}`} icon="minus" disabled={disabled || copies.length < 2} onPress={() => spread(copies.length - 1, every)} /><AppText tone="label" accessibilityLiveRegion="polite" style={[uiStyles.figures, styles.times]}>{counts.format(copies.length)}</AppText><IconButton label={`${t('common.increase')} · ${t('mix.times')}`} icon="plus" disabled={disabled || mix.parts.length >= MAX_MIX_PARTS} onPress={() => { spread(copies.length + 1, every); haptics.selection() }} /></View></View>
      {copies.length > 1 ? <ValueSlider label={t('mix.every')} value={Math.max(100, every) / 1000} min={0.1} max={Math.max(10, length / 500, every / 1000)} step={0.05} adjustmentStep={0.1} disabled={disabled} formatValue={(value) => time(value * 1000)} onChange={(value) => spread(copies.length, seconds(value))} /> : null}
    </> : null}
    <ValueSlider label={t('editor.volume')} value={song.gainDb} min={level.min} max={Math.max(level.max, song.gainDb)} step={0.5} scale={level.scale} formatValue={level.format} disabled={disabled} onChange={(gainDb) => free && copies.length > 1 ? onChange({ ...mix, parts: mix.parts.map((one) => ids.has(one.song.id) ? { ...one, song: { ...one.song, gainDb } } : one) }) : onTune({ gainDb })} />
    <Disclosure title={t(free ? 'mix.cutsFades' : 'simple.startEnd')} summary={song.trimInMs > 0 || end < whole ? `${typedClock(song.trimInMs)} – ${typedClock(end)}` : ''}>
      <ValueSlider label={t('editor.trimStart')} value={song.trimInMs / 1000} min={0} max={Math.max(0.001, (end - 100) / 1000)} step={0.01} adjustmentStep={0.1} disabled={disabled} formatValue={(value) => tenthClock(value * 1000)} onChange={(value) => onTune({ trimInMs: seconds(value) })} />
      <ValueSlider label={t('editor.trimEnd')} value={end / 1000} min={(song.trimInMs + 100) / 1000} max={whole / 1000} step={0.01} adjustmentStep={0.1} disabled={disabled} formatValue={(value) => tenthClock(value * 1000)} onChange={(value) => onTune({ trimOutMs: Math.min(whole, seconds(value)) })} />
      {free ? (['fadeInMs', 'fadeOutMs'] as const).map((key) => <ValueSlider key={key} label={t(key === 'fadeInMs' ? 'editor.fadeIn' : 'editor.fadeOut')} value={song[key] / 1000} min={0} max={Math.max(song[key], Math.min(LONGEST_JOIN_MS, length)) / 1000} step={0.05} adjustmentStep={0.1} disabled={disabled} formatValue={(value) => time(value * 1000)} onChange={(value) => onTune({ [key]: seconds(value) })} />) : null}
    </Disclosure>
    {order ? <><TaskRow glyph="" icon="up" label={t('mix.earlier')} disabled={disabled || order.first} onPress={() => order.move(-1)} /><TaskRow glyph="" icon="down" label={t('mix.later')} disabled={disabled || order.last} onPress={() => order.move(1)} /></> : null}
    <TaskRow glyph="" icon="close" label={t('mix.takeOut')} {...(copies.length > 1 && free ? {} : { body: t('mix.takeOutHelp') })} disabled={disabled || mix.parts.length < 2} onPress={() => onTakeOut([song.id])} />
  </View>
}

/** Songs of the playlist, its Hits, and files of the phone. Several at once, in the order of the taps. */
function AddSongs({ show, set, pieceId, mix, disabled, run, title, onAdd, onDismiss }: { show: Show; set: ShowSet; pieceId: string; mix: SongMix; disabled: boolean; run: Run; title: (song: MixSong) => string; onAdd: (songs: readonly MixSong[]) => void; onDismiss: () => void }) {
  const { t } = useI18n(); const { library } = useApp(); const mounted = useMounted(); const [picked, setPicked] = useState<readonly string[]>([])
  const inside = new Set(mix.parts.map((one) => one.song.id)); const songs = (ids: readonly string[]) => ids.flatMap((id) => { const cue = show.cues[id]; return cue?.type === 'audio' && id !== pieceId && !inside.has(id) && !cue.mix ? [cue] : [] })
  const order = songs(set.cueOrder); const hits = songs(set.hitCueIds.filter((id) => !set.cueOrder.includes(id)))
  // A Hit stays on its key and another one goes in. A song of the playlist moves in, also when it is a Hit as well.
  const taken = (ids: readonly string[], from: Show) => ids.flatMap((id) => { const cue = from.cues[id]; return cue?.type === 'audio' ? [{ ...plainSong(cue), id: from.sets.find((one) => one.id === set.id)?.cueOrder.includes(id) ? id : randomUUID() }] : [] })
  const phone = () => { void run(async () => {
    const before = new Set(show.sets.find((one) => one.id === set.id)?.cueOrder); const result = await library.importSongs(show.id, set.id); if (!result) return null
    const now = library.getSnapshot().shows.find((one) => one.id === show.id); const fresh = now?.sets.find((one) => one.id === set.id)?.cueOrder.filter((id) => !before.has(id)) ?? []
    if (now && fresh.length && mounted.current) { onAdd([...taken(picked, now), ...taken(fresh, now)]); onDismiss() }
    if (result.failures.length) throw new Error(result.failures[0]!.reason)
    return undefined
  }) }
  const row = (cue: AudioCue, last: boolean) => { const place = picked.indexOf(cue.id); return <CollectionRow key={cue.id} slim indicator="none" selected={place >= 0} title={title(cue)} subtitle={listClock(partMs(plainSong(cue), show.media))} leading={<PickMark place={place} />} label={cue.name} last={last} disabled={disabled} onPress={() => { haptics.selection(); setPicked((known) => known.includes(cue.id) ? known.filter((id) => id !== cue.id) : [...known, cue.id]) }} /> }
  return <WorkflowDialog title={t('mix.add')} onDismiss={onDismiss}>
    <TaskRow icon="folder" label={t('mix.fromPhone')} disabled={disabled} onPress={phone} />
    {order.length ? <><AppText tone="caption" muted>{t('mix.addHelp')}</AppText><View>{order.map((cue, index) => row(cue, index === order.length - 1))}</View></> : null}
    {hits.length ? <><AppText tone="label" accessibilityRole="header">{t('run.hits')}</AppText><View>{hits.map((cue, index) => row(cue, index === hits.length - 1))}</View></> : null}
    {picked.length ? <Button label={t('mix.addGo', { count: picked.length })} variant="primary" disabled={disabled} onPress={() => { onAdd(taken(picked, show)); onDismiss() }} /> : null}
  </WorkflowDialog>
}

const styles = StyleSheet.create({
  section: { gap: space.sm }, heading: { gap: space.xs }, unseen: { opacity: 0 }, hint: { textAlign: 'center', paddingVertical: space.xs }, choices: { gap: space.xs },
  mark: { width: size.iconTile, height: size.iconTile, borderRadius: radius.round, borderWidth: size.iconStroke, alignItems: 'center', justifyContent: 'center' },
  progress: { gap: space.xs }, progressWords: { minHeight: size.icon },
  leading: { gap: space.xs }, number: { width: size.icon, textAlign: 'center' },
  join: { gap: 0 }, joinLine: { flex: 1, minHeight: size.control, flexDirection: 'row', alignItems: 'center', gap: space.xs, borderRadius: radius.sm },
  // The same column as the numbers, so the line visibly joins one song to the next.
  rail: { width: size.icon, alignSelf: 'stretch', alignItems: 'center' }, line: { width: size.iconStroke, flex: 1, borderRadius: radius.round },
  count: { gap: space.xxs }, times: { minWidth: size.icon, textAlign: 'center' },
})
