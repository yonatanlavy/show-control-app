import { useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Alert, AppState, BackHandler, Keyboard, ScrollView, useWindowDimensions, View } from 'react-native'
import { font, size, space, useThemeColors } from '../design'
import { canonicalColor, type AudioCue, type Show, type ShowSet, type SongTransition } from '../domain'
import { useI18n, type MessageKey } from '../i18n'
import type { LibraryStore } from '../library'
import { categoryPreset, categoryTags, SONG_DEFAULTS, songCategories } from '../music/categories'
import { useApp } from './AppProvider'
import { haptics } from './haptics'
import { CategoryPicker } from './music-components'
import { MixEditor, type MixSaves } from './mix-editor'
import { useMounted } from './navigation'
import { TransitionPicker, useTransitionCopy } from './SongTransition'
import { useSimpleMode } from './simple-mode'
import { tagInk } from './song-metadata'
import { parseSeconds, tenthClock, typedClock } from './timing'
import { numberedFiles, songTitle } from '../library/names'
import { ActionPair, AppText, Badge, Button, ChoiceChip, CoverTile, Disclosure, Field, IconButton, Segments, type SliderScale, StatusBanner, SwitchRow, TaskRow, uiStyles, ValueSlider } from './primitives'

export { sourceClock } from './timing'

export function auditionPosition(cue: AudioCue, duration: number, ending = false) {
  const end = cue.trimOutMs ?? duration
  // Fade clocks use real time; convert the audition lead-in to source time.
  return ending ? Math.max(cue.trimInMs, end - Math.max(1500, cue.fadeOutMs + 750) * (cue.playbackRate ?? 1)) : cue.trimInMs
}

/** The lowest gain the engine takes. Nothing is heard there, so it is called Silent, not a number. */
const SILENT_DB = -96
/** Under this a song is lost in the room, so the track gives it one small step and spends its length on what is heard. */
const QUIETEST_DB = -40
const SILENT_SHARE = 0.06; const TAPER = 1.35
/** A mixer's fader: even steps are finer near the top, and the far end is silence. A lower saved level keeps its place until it is changed. */
export function levelScale(max: number): SliderScale {
  const span = max - QUIETEST_DB
  return {
    toShare: (value) => value >= QUIETEST_DB ? 1 - (1 - SILENT_SHARE) * Math.pow(Math.max(0, max - value) / span, 1 / TAPER) : SILENT_SHARE * Math.max(0, value - SILENT_DB) / (QUIETEST_DB - SILENT_DB),
    toValue: (share) => share < SILENT_SHARE / 2 ? SILENT_DB : max - span * Math.pow(Math.min(1, (1 - share) / (1 - SILENT_SHARE)), TAPER),
    nudge: (value, direction) => value < QUIETEST_DB || value === QUIETEST_DB && direction < 0 ? direction < 0 ? SILENT_DB : QUIETEST_DB : value + direction * 0.5,
  }
}

type TimingKey = 'trimInMs' | 'trimOutMs' | 'fadeInMs' | 'fadeOutMs' | 'preWaitMs' | 'crossfadeMs'
type TimingDrafts = Partial<Record<TimingKey, string>>
type Changes = Partial<AudioCue>
/** A write that did not happen. Settings show their saved value again; typed words stay where they were typed. */
type Failure = { settings: Changes; typed: boolean; reason: string; next: (() => void) | null }
export type EditorSection = 'audio' | 'playback' | 'details'
const TRIMS = ['trimInMs', 'trimOutMs'] as const
const noPeaks: readonly number[] = []
/** Ten presses of plus, or a slider pushed back and forth, are one change to the song and one step in its history. */
const SETTLE_MS = 400
/** Stepping past a song must not make the phone decode all of it. */
const WAVEFORM_WAIT_MS = 200
// Imported media never changes under its address, so a picture once read serves every later visit in this session.
const waveforms = new WeakMap<Pick<LibraryStore, 'waveform'>, Map<string, readonly number[]>>()
const drawn = (library: Pick<LibraryStore, 'waveform'>) => { const known = waveforms.get(library) ?? new Map<string, readonly number[]>(); waveforms.set(library, known); return known }

function timingMs(cue: AudioCue, key: TimingKey, duration: number) { return cue[key] ?? (key === 'trimOutMs' ? duration : key === 'crossfadeMs' ? 2000 : 0) }
const timingText = (key: TimingKey, milliseconds: number) => key === 'trimInMs' || key === 'trimOutMs' ? typedClock(milliseconds) : String(milliseconds / 1000)
// A crossfade of no length would be "play straight after", which is its own choice.
const timingLimit = (key: TimingKey, duration: number) => key === 'trimInMs' || key === 'trimOutMs' ? { min: 0, max: duration } : { min: key === 'crossfadeMs' ? 100 : 0, max: key === 'preWaitMs' ? 60000 : 30000 }
/** What the typed times would change, or null while one of them does not fit. */
function timingChanges(cue: AudioCue, duration: number, drafts: TimingDrafts): Partial<Record<TimingKey, number>> | null {
  const changes: Partial<Record<TimingKey, number>> = {}
  for (const key of Object.keys(drafts) as TimingKey[]) {
    const value = parseSeconds(drafts[key]!); const saved = timingMs(cue, key, duration); const { min, max } = timingLimit(key, duration)
    if (value === null || value !== saved && (value < min || value > max)) return null
    if (value !== saved) changes[key] = value
  }
  if (TRIMS.some((key) => key in changes) && (changes.trimOutMs ?? cue.trimOutMs ?? duration) <= (changes.trimInMs ?? cue.trimInMs)) return null
  return changes
}
const omit = <T extends object>(value: T, keys: readonly PropertyKey[]) => Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key))) as T

/**
 * The song as a picture, where it is now, and the two cuts. It draws itself ten times a second while the song plays,
 * so it is on its own: the sliders below it stay quick under a finger.
 */
function SongPicture({ cutting = true, draft, duration, resting, previewing, playing, disabled, peaks, reading, failed, onRetry, onSeek, onMark }: { /** With the two cut keys, and the fine steps that find their place. */ cutting?: boolean; draft: AudioCue; duration: number; /** Where Play would start. */ resting: number; previewing: boolean; playing: boolean; disabled: boolean; peaks: readonly number[]; reading: boolean; failed: boolean; onRetry: () => void; onSeek: (positionMs: number) => Promise<unknown> | null; onMark: (key: typeof TRIMS[number], positionMs: number) => void }) {
  const { t } = useI18n(); const { previewPosition } = useApp(); const mounted = useMounted()
  const heard = useSyncExternalStore(previewPosition.subscribe, previewPosition.get)
  const [target, setTarget] = useState<number | null>(null); const turn = useRef(0)
  const start = draft.trimInMs; const end = draft.trimOutMs ?? duration; const last = Math.max(start, end - 1)
  const at = Math.max(start, Math.min(last, target ?? (previewing ? heard : null) ?? resting)); const place = Math.round(at)
  const seek = (seconds: number) => {
    const next = Math.max(start, Math.min(last, Math.round(seconds * 1000))); const moving = onSeek(next); if (!moving) return
    // The head stays where the finger left it until the engine is there too.
    const mine = ++turn.current; setTarget(next); void moving.finally(() => { if (mine === turn.current && mounted.current) setTarget(null) })
  }
  return <View style={{ gap: space.xs }}>
    <ValueSlider hideLabel coarse={!cutting} label={t('editor.waveform')} value={at / 1000} min={0} max={duration / 1000} interactionRange={{ min: start / 1000, max: last / 1000 }} disabled={disabled} formatValue={(value) => tenthClock(value * 1000)} step={0.001} adjustmentStep={1} continuous={playing} peaks={peaks} waveformRange={{ start: start / 1000, end: end / 1000 }} status={reading ? t('song.reading') : undefined} onChange={seek} />
    {failed ? <StatusBanner title={t('studio.waveformError')} tone="warning"><Button label={t('common.retry')} disabled={disabled} onPress={onRetry} /></StatusBanner> : null}
    {/* The keys follow the picture above them, which starts on the left in every language. */}
    {cutting ? <View style={{ direction: 'ltr' }}><ActionPair><Button fit label={t('studio.markStart')} disabled={disabled || place <= start || place >= end - 1} onPress={() => onMark('trimInMs', place)} /><Button fit label={t('studio.markEnd')} disabled={disabled || place <= start || place >= end} onPress={() => onMark('trimOutMs', place)} /></ActionPair></View> : null}
  </View>
}
/** The playlist owns the open tab, so moving to the next song keeps it. */
export function SongEditor({ cue, show, set, section, onSection, onOpenSong, onManage, onCombine, onBecame, onClose }: { cue: AudioCue; show: Show; set: ShowSet; section: EditorSection; onSection: (section: EditorSection) => void; onOpenSong: (cueId: string) => void; /** Its place in the list, a copy, or its removal: the playlist owns those. */ onManage?: () => void; /** Choose what it should be combined with, in the playlist. */ onCombine?: () => void; /** This song is another one now, because a combined song was left with one. */ onBecame?: (cueId: string) => void; onClose: () => void }) {
  const { t, locale } = useI18n(); const router = useRouter(); const colors = useThemeColors(); const transitions = useTransitionCopy(show, set); const viewport = useWindowDimensions(); const simple = useSimpleMode()
  const { library, libraryState, runTask, clearError, busy, preview, previewState, pausePreview, resumePreview, scrub: scrubPreview, stopPreview, setPreviewLevels } = useApp()
  const mounted = useMounted()
  const [draft, setDraft] = useState(cue); const [timingDrafts, setTimingDrafts] = useState<TimingDrafts>({})
  const scroll = useRef<ScrollView>(null)
  const [keyboardVisible, setKeyboardVisible] = useState(() => Keyboard.isVisible() === true)
  const [position, setPosition] = useState(cue.trimInMs)
  /** The next Play is for the ending that was just cut. */
  const [endingCued, setEndingCued] = useState(false); const starting = useRef(false)
  const asset = show.media[cue.mediaAssetId]; const duration = asset?.durationMs ?? 0; const mediaUri = asset?.localUri
  const [waveform, setWaveform] = useState<{ peaks: readonly number[]; failed: boolean } | null>(null); const [waveformVersion, setWaveformVersion] = useState(0)

  /** Simple mode: the row about the start and the end is open, so its keys are under the picture. */
  const [cutting, setCutting] = useState(false); const pictureTop = useRef(0)
  const [failure, setFailure] = useState<Failure | null>(null); const [saving, setSaving] = useState(false); const [working, setWorking] = useState(0); const leaving = useRef(false)
  const pending = useRef(0); const changeVersion = useRef(0); const fieldVersions = useRef<Record<string, number>>({}); const trimVersion = useRef(0)
  /** Handed to the library and not confirmed yet. */
  const inFlight = useRef<Changes>({})
  /** On the page, waiting for the finger to finish. */
  const unsettled = useRef<Changes>({}); const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** What was pressed while a save was running. It happens right after, and `always` even if the save fails. */
  const queued = useRef<{ run: () => void; always: boolean } | null>(null)
  const previousCue = useRef(cue)
  /** A combined song makes a new recording after a change inside it. Play waits for that one. */
  const latestBecame = useRef(onBecame); useEffect(() => { latestBecame.current = onBecame }); const became = useCallback((cueId: string) => latestBecame.current?.(cueId), [])
  const mixSaves = useRef<MixSaves | null>(null); const [readying, setReadying] = useState(false)

  const trimEnd = draft.trimOutMs ?? duration; const playable = Boolean(mediaUri && duration > draft.trimInMs && trimEnd > draft.trimInMs)
  const legacy = set.transportMode !== 'oms'
  const orderedSong = set.cueOrder.includes(cue.id); const contextual = !legacy && orderedSong
  const previewing = previewState?.cueId === cue.id && previewState.phase !== 'stopped'
  const playing = previewing && previewState?.phase === 'playing'
  const canonical = library.getSnapshot().shows.find((candidate) => candidate.id === show.id)?.cues[cue.id] ?? cue
  const savedCue = canonical.type === 'audio' ? canonical : cue
  const nameFits = Boolean(draft.name.trim())
  const nameDirty = draft.name !== savedCue.name && draft.name.trim() !== savedCue.name; const notesDirty = (draft.notes ?? '') !== (savedCue.notes ?? '')
  const typedTiming = timingChanges(savedCue, duration, timingDrafts)
  const dirty = nameDirty || notesDirty || typedTiming === null || Object.keys(typedTiming).length > 0
  const stuck = typedTiming === null || !nameFits
  // Each typed time on its own, so the row that holds the wrong one can say so. Two cuts can also be wrong only together.
  const misfits = typedTiming === null ? (Object.keys(timingDrafts) as TimingKey[]).filter((key) => timingChanges(savedCue, duration, { [key]: timingDrafts[key]! }) === null) : []
  const wrong = (...keys: TimingKey[]) => typedTiming === null && (misfits.length ? keys.some((key) => misfits.includes(key)) : keys.includes('trimOutMs'))
  const stuckSection: EditorSection = !nameFits ? 'details' : wrong('trimInMs', 'trimOutMs') ? 'audio' : 'playback'
  const editable = (orderedSong ? set.cueOrder : set.hitCueIds).filter((id) => show.cues[id]?.type === 'audio')
  const neighbour = (step: number) => editable[editable.indexOf(cue.id) + step]
  // Listening, saving and leaving here never grey the page out. Someone else's work does.
  const blocked = busy && working === 0
  const numbers = useMemo(() => new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }), [locale]); const levels = useMemo(() => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }), [locale])
  const time = (milliseconds: number) => t('song.seconds', { value: numbers.format(milliseconds / 1000) })
  const clock = (milliseconds: number) => typedClock(Math.round(milliseconds / 100) * 100)
  const artwork = draft.artworkAssetId ? show.visualAssets?.[draft.artworkAssetId] : undefined
  const visual = draft.visualAssetId ? show.visualAssets?.[draft.visualAssetId] : undefined
  const rules = (show.voiceRules ?? []).filter((rule) => rule.cueId !== undefined && (rule.cueId === cue.id || cue.mix?.parts.some((part) => part.song.id === rule.cueId)))

  const own = useCallback((work: () => Promise<unknown>) => { setWorking((count) => count + 1); return runTask(work, { silent: true }).finally(() => setWorking((count) => count - 1)) }, [runTask])
  const save = useCallback((requested: Changes) => {
    // A trim that has not been written yet travels with the newer one, so quick presses on both ends keep both.
    const earlier = TRIMS.some((key) => key in requested) ? Object.fromEntries(TRIMS.filter((key) => key in inFlight.current).map((key) => [key, inFlight.current[key]])) : {}
    const changes: Changes = { ...earlier, ...requested }
    const keys = Object.keys(changes); const version = ++changeVersion.current
    const trims = TRIMS.filter((key) => key in changes); const trimGeneration = trims.length ? ++trimVersion.current : trimVersion.current
    keys.forEach((key) => { fieldVersions.current[key] = version })
    inFlight.current = { ...inFlight.current, ...changes }; pending.current += 1; setSaving(true)
    setDraft((current) => ({ ...current, ...changes }))
    // A mark or a slider replaces the older time that was typed for the same place. The others stay.
    setTimingDrafts((current) => Object.fromEntries(Object.entries(current).filter(([key, text]) => !(key in changes) || parseSeconds(text) === changes[key as TimingKey])))
    setFailure((current) => { if (!current) return null; const settings = omit(current.settings, keys); const typed = current.typed && !keys.some((key) => key === 'name' || key === 'notes'); return Object.keys(settings).length || typed ? { ...current, settings, typed } : null })
    let persisted = false; let superseded = false; let reason = ''
    void own(async () => {
      try {
        if (trims.length) {
          await stopPreview()
          // A stopped audition must be confirmed before changing its bounds. Leaving the editor ends this write;
          // a newer trim carries it along.
          if (!mounted.current || trimGeneration !== trimVersion.current) { superseded = true; return null }
        }
        await library.updateCue(show.id, cue.id, changes); persisted = true
        return undefined
      } catch (error) {
        // This editor owns its retry and draft reconciliation. A global retry
        // of the raw write would bypass both and could leave stale feedback.
        if (!mounted.current) throw error
        reason = error instanceof Error ? error.message : String(error); clearError()
        return null
      }
    }).then(() => {
      pending.current -= 1; if (!mounted.current) return
      const done = pending.current === 0; if (done) { inFlight.current = {}; setSaving(settleTimer.current !== null) }
      if (persisted) setTimingDrafts((current) => Object.fromEntries(Object.entries(current).filter(([key, text]) => !(key in changes) || parseSeconds(text) !== changes[key as TimingKey])))
      else if (!superseded && keys.some((key) => fieldVersions.current[key] === version)) {
        const latest = library.getSnapshot().shows.find((candidate) => candidate.id === show.id)?.cues[cue.id] ?? cue
        const mine = keys.filter((key) => fieldVersions.current[key] === version)
        inFlight.current = omit(inFlight.current, mine)
        // A trim that failed also stays as a typed time, so leaving still protects it after the saved value is back.
        setTimingDrafts((current) => ({ ...Object.fromEntries(trims.filter((key) => mine.includes(key) && typeof changes[key] === 'number').map((key) => [key, timingText(key, changes[key]!)])), ...current }))
        const settings = mine.filter((key) => key !== 'name' && key !== 'notes')
        if (latest.type === 'audio') setDraft((current) => ({ ...current, ...Object.fromEntries(settings.map((key) => [key, latest[key as keyof AudioCue]])) }))
        const waiting = queued.current; if (!waiting?.always) queued.current = null
        setFailure((current) => ({ settings: { ...current?.settings, ...Object.fromEntries(settings.map((key) => [key, changes[key as keyof AudioCue]])) }, typed: current?.typed || settings.length < mine.length, reason, next: waiting && !waiting.always ? waiting.run : current?.next ?? null }))
      }
      if (done) { const next = queued.current; queued.current = null; next?.run() }
    })
  }, [clearError, cue, library, mounted, own, show.id, stopPreview])

  /** Writes what sliders and plus/minus changed. Trims go alone: they have to stop the audition first. */
  const settleNow = useCallback((leavingPage = false) => {
    if (settleTimer.current) clearTimeout(settleTimer.current); settleTimer.current = null
    const saved = library.getSnapshot().shows.find((candidate) => candidate.id === show.id)?.cues[cue.id]; const known = { ...saved, ...inFlight.current }
    // A slider that came back to where it was is not a change.
    const changes = Object.fromEntries(Object.entries(unsettled.current).filter(([key, value]) => known[key as keyof typeof known] !== value)) as Changes; unsettled.current = {}
    const others = omit(changes, TRIMS); const trims = omit(changes, Object.keys(others))
    if (Object.keys(others).length) save(others)
    if (Object.keys(trims).length && !leavingPage) save(trims)
    if (pending.current === 0) setSaving(false)
  }, [cue.id, library, save, show.id])
  const settle = (changes: Changes) => {
    unsettled.current = { ...unsettled.current, ...changes }; setDraft((current) => ({ ...current, ...changes })); setSaving(true)
    setTimingDrafts((current) => omit(current, Object.keys(changes)))
    if (settleTimer.current) clearTimeout(settleTimer.current); settleTimer.current = setTimeout(settleNow, SETTLE_MS)
  }
  /** Everything on the page that can be kept is kept, in one write: typing is finished, or something else was pressed. */
  const commit = (pressed: Changes = {}) => {
    settleNow()
    const known = { ...savedCue, ...inFlight.current, ...pressed }; const name = draft.name.trim()
    const changes: Changes = {
      ...(name && draft.name !== known.name && name !== known.name ? { name } : {}), ...((draft.notes ?? '') !== (known.notes ?? '') ? { notes: draft.notes ?? '' } : {}),
      ...timingChanges(known, duration, omit(timingDrafts, Object.keys(pressed))), ...pressed }
    if (Object.keys(changes).length) save(changes)
  }
  const afterSaves = (run: () => void, always = false) => { if (pending.current > 0) queued.current = { run, always }; else run() }
  const latestCommit = useRef<() => void>(commit); const latestSettle = useRef(settleNow)
  useEffect(() => { latestCommit.current = commit; latestSettle.current = settleNow })

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true))
    // Android closes the keyboard and leaves the field focused, so closing it counts as done typing too.
    const hidden = Keyboard.addListener('keyboardDidHide', () => { setKeyboardVisible(false); latestCommit.current() })
    return () => { shown.remove(); hidden.remove() }
  }, [])
  useEffect(() => {
    if (!mediaUri) return undefined
    const known = drawn(library).get(mediaUri)
    if (known) { setWaveform({ peaks: known, failed: false }); return undefined }
    let active = true; setWaveform(null)
    const timer = setTimeout(() => { void library.waveform(mediaUri).then((peaks) => { drawn(library).set(mediaUri, peaks); if (active) setWaveform({ peaks, failed: false }) }).catch(() => { if (active) setWaveform({ peaks: [], failed: true }) }) }, waveformVersion ? 0 : WAVEFORM_WAIT_MS)
    return () => { active = false; clearTimeout(timer) }
  }, [mediaUri, library, waveformVersion])
  useEffect(() => {
    const lifecycle = AppState.addEventListener('change', (state) => { if (state !== 'active') { latestCommit.current(); void stopPreview().catch(() => undefined) } })
    return () => { lifecycle.remove(); void stopPreview().catch(() => undefined) }
  }, [stopPreview])
  // A new recording ends what plays the old one, and leaves a join that is being listened to alone.
  const auditioned = useRef(previewing); useEffect(() => { auditioned.current = previewing })
  useEffect(() => () => { if (auditioned.current) void stopPreview().catch(() => undefined) }, [stopPreview, mediaUri])
  useEffect(() => () => { latestSettle.current(true) }, [])
  // Reconcile external cover/rule changes without losing an identity draft.
  useEffect(() => {
    const previous = previousCue.current; previousCue.current = cue
    if (!pending.current) setDraft((value) => {
      const notes = value.notes === previous.notes ? cue.notes : value.notes
      return { ...cue, ...unsettled.current, name: value.name === previous.name ? cue.name : value.name, ...(notes !== undefined ? { notes } : {}) }
    })
  }, [cue])
  // What is being listened to follows the page: a press of plus, a preset, or the saved value coming back after a failed save.
  const { gainDb } = draft; const rate = draft.playbackRate ?? 1
  useEffect(() => { setPreviewLevels(cue.id, { gainDb, playbackRate: rate }) }, [cue.id, gainDb, rate, setPreviewLevels])

  const leave = useCallback((action: () => void) => {
    if (leaving.current) return
    leaving.current = true
    void own(stopPreview).then((ok) => { leaving.current = false; if (ok && mounted.current) action() })
  }, [own, stopPreview, mounted])
  const discard = () => { const saved = library.getSnapshot().shows.find((candidate) => candidate.id === show.id)?.cues[cue.id] ?? cue; setDraft((current) => ({ ...current, name: saved.name, notes: saved.notes ?? '' })); setTimingDrafts({}); setFailure(null) }
  /** Names, notes and times save themselves on the way out. Only what cannot be saved asks. */
  const requestLeave = (action: () => void) => {
    if (blocked) return
    if (stuck || !dirty || !failure) commit()
    if (!dirty || !stuck && !failure) { afterSaves(() => leave(action)); return }
    Alert.alert(t('song.stuckTitle'), t(typedTiming === null ? 'song.stuckTime' : nameFits ? 'song.stuckSave' : 'song.nameNeeded'), [
      { text: t('song.keepEditing'), style: 'cancel' },
      ...(stuck ? [] : [{ text: t('common.retry'), onPress: () => { commit(); afterSaves(() => leave(action)) } }]),
      { text: t('workflow.discard'), style: 'destructive' as const, onPress: () => { discard(); afterSaves(() => leave(action)) } },
    ])
  }
  const latestBack = useRef(() => requestLeave(onClose))
  useEffect(() => { latestBack.current = () => requestLeave(onClose) })
  useEffect(() => { const handler = BackHandler.addEventListener('hardwareBackPress', () => { latestBack.current(); return true }); return () => handler.remove() }, [])
  const retry = () => {
    if (blocked || !failure) return
    const { settings, typed, next } = failure; const inFields = Object.keys(timingDrafts); const rest = omit(settings, inFields)
    setFailure(null)
    // A time that came back as typed is written from its field, with whatever it says now. An unrelated draft is left alone.
    if (typed || inFields.some((key) => key in settings)) commit(rest); else if (Object.keys(rest).length) save(rest)
    if (next) afterSaves(next)
  }

  const audition = (ending = false, from?: number) => {
    if (starting.current) return
    const making = mixSaves.current?.finished()
    if (making) { starting.current = true; setReadying(true); void making.then((ok) => { starting.current = false; if (!mounted.current) return; setReadying(false); if (ok) audition(ending, from) }); return }
    commit()
    // What was just cut or set is written first, so the audition plays exactly what the show would.
    afterSaves(() => {
      const now = library.getSnapshot().shows.find((candidate) => candidate.id === show.id); const saved = now?.cues[cue.id]; const source = saved?.type === 'audio' ? saved : cue; const whole = now?.media[source.mediaAssetId]?.durationMs ?? duration
      const target = Math.round(Math.max(source.trimInMs, Math.min((source.trimOutMs ?? whole) - 1, from ?? auditionPosition(source, whole, ending))))
      starting.current = true; setPosition(target)
      void own(() => preview(source, target)).finally(() => { starting.current = false })
    }, true)
  }
  const stop = () => { starting.current = false; if (queued.current?.always) queued.current = null; setEndingCued(false); setPosition(draft.trimInMs); void own(stopPreview) }
  const seek = (target: number) => { setEndingCued(false); setPosition(target); return previewing ? own(() => scrubPreview(draft, target, false)) : null }
  /** Leaves the head where the next Play is worth hearing: at the new start, or just before the new end. */
  const headAfterTrim = (changes: Changes) => { const next = { ...draft, ...changes }; const ending = 'trimOutMs' in changes; setEndingCued(ending); setPosition(auditionPosition(next, duration, ending)) }
  const mark = (key: typeof TRIMS[number], at: number) => { const changes = { [key]: at }; headAfterTrim(changes); commit(changes); haptics.selection() }

  const timing = (key: TimingKey, label: MessageKey) => {
    const ms = timingMs(draft, key, duration); const trim = key === 'trimInMs' || key === 'trimOutMs'
    const min = key === 'trimOutMs' ? draft.trimInMs + 1 : timingLimit(key, duration).min; const max = Math.max(min, key === 'trimInMs' ? trimEnd - 1 : timingLimit(key, duration).max)
    const text = timingDrafts[key]; const typed = text === undefined ? ms : parseSeconds(text); const fits = typed !== null && (typed === ms || typed >= min && typed <= max)
    const locked = blocked || !playable || key === 'crossfadeMs' && !contextual
    const isolated = key !== 'preWaitMs' && key !== 'crossfadeMs'; const shown = trim ? clock : time
    return <View style={{ gap: space.xs }}><ValueSlider label={t(label)} value={ms / 1000} min={min / 1000} max={max / 1000} disabled={locked} step={0.001} adjustmentStep={0.1} formatValue={(value) => shown(value * 1000)}
      onChange={(value) => { const changes = { [key]: Math.round(value * 1000) }; if (trim) headAfterTrim(changes); settle(changes) }} {...(isolated ? { onPreview: () => { setEndingCued(false); audition(key === 'fadeOutMs' || key === 'trimOutMs') } } : {})}
      entry={<View style={[uiStyles.row, { gap: space.xs }]}><View style={{ width: size.coverLarge * Math.min(viewport.fontScale, font.scale.stageMax) }}><Field label={t('workflow.exactTiming', { name: t(label) })} hideLabel compact numeric returnKeyType="done" disabled={locked} invalid={!fits} value={text ?? timingText(key, ms)} onChange={(value) => setTimingDrafts((current) => ({ ...current, [key]: value }))} onSubmit={() => commit()} onBlur={() => commit()} /></View>{trim ? null : <AppText accessible={false} tone="caption" muted>{t('song.secondsUnit')}</AppText>}</View>} />
      {fits ? null : <AppText tone="caption" accessibilityLiveRegion="polite" style={{ color: colors.danger }}>{t('common.range', { min: shown(min), max: shown(max) })}</AppText>}
    </View>
  }
  // Both songs of a pair change together, and the saved show is what the picker reads back, so a failed
  // write needs no draft here: the ordinary error and Retry repeat the same choice.
  const saveTransition = (fromCueId: string, transition: SongTransition) => { if (!blocked) void own(() => library.setTransition(show.id, set.id, fromCueId, transition)) }
  const previousSongId = contextual ? transitions.previousId(cue.id) : ''
  const attach = (key: 'artworkAssetId' | 'visualAssetId') => {
    void runTask(async () => {
      await stopPreview()
      const imported = await library.importVisual(show.id, undefined, undefined, key === 'artworkAssetId')
      if (imported) { await library.updateCue(show.id, cue.id, { [key]: imported.id }); if (mounted.current) setDraft((current) => ({ ...current, [key]: imported.id })) }
    })
  }
  const remove = (key: 'artworkAssetId' | 'visualAssetId') => Alert.alert(t(key === 'artworkAssetId' ? 'editor.clearArtwork' : 'editor.clearVisual'), t('studio.detachHelp'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('common.delete'), style: 'destructive', onPress: () => { afterSaves(() => { void runTask(async () => {
      const latest = library.getSnapshot().shows.find((candidate) => candidate.id === show.id); const current = latest?.cues[cue.id]
      if (!latest || current?.type !== 'audio') throw new Error('Song no longer exists')
      const { [key]: removed, ...without } = current; void removed
      await library.saveShow({ ...latest, cues: { ...latest.cues, [cue.id]: without } })
      if (mounted.current) setDraft((value) => { const { [key]: old, ...rest } = value; void old; return rest })
    }) }) } },
  ])
  const setHitMembership = (value: boolean) => {
    const change = () => { void runTask(async () => {
      const latest = library.getSnapshot().shows.find((candidate) => candidate.id === show.id)
      if (!latest) throw new Error('Show no longer exists')
      await library.saveShow({ ...latest, sets: latest.sets.map((candidate) => candidate.id === set.id ? { ...candidate, hitCueIds: value ? [...new Set([...candidate.hitCueIds, cue.id])] : candidate.hitCueIds.filter((id) => id !== cue.id) } : candidate) })
    }) }
    // Removing a Hit-only song closes this editor when its last set reference
    // disappears. Protect drafts and stop audition through the same exit gate.
    if (!value && !orderedSong) requestLeave(change)
    else { commit(); afterSaves(change) }
  }

  const order = orderedSong ? set.cueOrder : set.hitCueIds
  const trimmed = playable && (draft.trimInMs > 0 || trimEnd < duration)
  const levelNote = (value: number) => {
    if (value <= SILENT_DB) return t('song.silentNote')
    const difference = Math.round((value - SONG_DEFAULTS.gainDb) * 10) / 10
    return difference === 0 ? t('song.levelNew') : t(difference > 0 ? 'song.levelLouder' : 'song.levelQuieter', { amount: levels.format(Math.abs(difference)) })
  }
  /** Simple mode compares with a new song in words, in steps that can be heard. The number is on the full page. */
  const loudness = (value: number) => {
    if (value <= SILENT_DB) return t('song.silent')
    const apart = value - SONG_DEFAULTS.gainDb; const far = Math.abs(apart) < 0.25 ? 0 : Math.abs(apart) <= 4 ? 1 : Math.abs(apart) <= 10 ? 2 : 3
    return t(far === 0 ? 'simple.volume.normal' : `simple.volume.${apart > 0 ? 'louder' : 'quieter'}${far}`)
  }
  const cutHere = (open: boolean) => { setCutting(open); if (open) scroll.current?.scrollTo({ y: Math.max(0, pictureTop.current - size.controlLarge), animated: false }) }
  const topLevel = Math.max(6, cue.gainDb); const scale = useMemo(() => levelScale(topLevel), [topLevel])
  const broad = useMemo<SliderScale>(() => ({ ...scale, nudge: (value, direction) => value <= QUIETEST_DB ? scale.nudge(value, direction) : Math.max(QUIETEST_DB, value + direction * 2) }), [scale])
  const startsWith = [...(contextual ? [transitions.starting(cue.id)] : draft.preWaitMs ? [] : [t('song.startsAtOnce')]), ...(draft.preWaitMs ? [t('song.waitsFirst', { seconds: time(draft.preWaitMs) })] : [])].join(' · ')
  const fades = t('song.fadesSummary', { in: time(draft.fadeInMs), out: time(draft.fadeOutMs) })
  /** The song's own number is above its name, so the file's number would only contradict it after a move. */
  const shownName = simple && draft.name.trim() ? songTitle(draft.name, order.indexOf(cue.id) + 1, orderedSong ? numberedFiles(set.cueOrder.map((id) => show.cues[id]?.name)) : undefined) : draft.name || cue.name
  const color = canonicalColor(draft.colorToken); const categories = songCategories(draft)

  /* The parts of a song's page. The full page sorts them into three tabs; simple mode keeps what every song needs in front. */
  const sound = <ValueSlider label={t('editor.volume')} value={draft.gainDb} min={Math.min(SILENT_DB, cue.gainDb)} max={topLevel} step={0.5} {...(simple ? { scale: broad, formatValue: loudness } : { scale, note: levelNote, formatValue: (value: number) => value <= SILENT_DB ? t('song.silent') : `${levels.format(value)} dB` })} disabled={blocked || !playable} onSlide={(value) => setPreviewLevels(cue.id, { gainDb: value, playbackRate: rate })} onChange={(value) => settle({ gainDb: value })} />
  const cuts = <>
    {timing('trimInMs', 'editor.trimStart')}{timing('trimOutMs', 'editor.trimEnd')}
    {trimmed ? <Button label={t('song.wholeSong')} disabled={blocked} onPress={() => { headAfterTrim({ trimInMs: 0 }); commit({ trimInMs: 0, trimOutMs: duration }) }} /> : null}
  </>
  const speed = <ValueSlider label={t('editor.speed')} value={rate} min={0.7} max={2} step={0.05} formatValue={(value) => `${numbers.format(value)}×`} note={() => t('song.pitch')} disabled={blocked || !playable} onSlide={(value) => setPreviewLevels(cue.id, { gainDb, playbackRate: value })} onChange={(value) => settle({ playbackRate: value })} />
  const picker = <TransitionPicker show={show} set={set} cueId={cue.id} disabled={blocked} onChange={(transition) => saveTransition(cue.id, transition)} duration={timing('crossfadeMs', 'editor.crossfadeDuration')} />
  const repeats = <>
    <SwitchRow title={t('builder.loop')} body={t(orderedSong ? 'studio.loopHelp' : 'use.editor.hitLoopEnd')} disabled={blocked} value={draft.endBehavior === 'loop'} onValueChange={(value) => save({ endBehavior: value ? 'loop' : 'stopAndReadyNext' })} />
    {legacy && orderedSong ? <SwitchRow title={t('editor.autoplay')} disabled={blocked} value={draft.endBehavior === 'autoFollow'} onValueChange={(value) => save({ endBehavior: value ? 'autoFollow' : 'stopAndReadyNext' })} /> : null}
  </>
  const beginning = <Disclosure title={t('transition.previous')} summary={wrong('preWaitMs') ? t('song.stuckTime') : startsWith}>
      {previousSongId ? <><AppText tone="label">{t('transition.title', { name: show.cues[previousSongId]!.name })}</AppText><TransitionPicker show={show} set={set} cueId={previousSongId} disabled={blocked} onChange={(transition) => saveTransition(previousSongId, transition)} /></> : null}
      {timing('preWaitMs', 'editor.delay')}
    </Disclosure>
  const fading = <Disclosure title={t('studio.fades')} summary={wrong('fadeInMs', 'fadeOutMs') ? t('song.stuckTime') : fades}>
      {timing('fadeInMs', 'editor.fadeIn')}{timing('fadeOutMs', 'editor.fadeOut')}
      <AppText tone="label">{t('editor.curve')}</AppText><View style={uiStyles.wrap}>{(['smooth', 'linear', 'equalPower'] as const).map((curve) => <ChoiceChip key={curve} disabled={blocked} label={t(`editor.${curve}`)} selected={draft.fadeCurve === curve} onPress={() => save({ fadeCurve: curve })} />)}</View>
    </Disclosure>
  const mixed = cue.mix ? <MixEditor onBecame={became} cue={cue} show={show} set={set} disabled={blocked} run={own} savesRef={mixSaves} level={{ scale: simple ? broad : scale, format: simple ? loudness : (value) => value <= SILENT_DB ? t('song.silent') : `${levels.format(value)} dB`, min: SILENT_DB, max: topLevel }}
    onApart={() => { void runTask(async () => { await stopPreview(); await library.takeApart(show.id, cue.id); if (mounted.current) onClose() }, { message: 'mix.apartDone', undo: () => library.restoreRevision(show.id, show.revisionId) }) }} /> : null
  /** The songs inside have cuts of their own. Only one that was cut as a whole, by the assistant, still shows that here. */
  const whole = cue.mix !== undefined && !trimmed
  const inOrder = <TaskRow icon="rehearse" label={t('nav.rehearsal')} body={t('studio.rehearseHelp')} disabled={blocked} onPress={() => requestLeave(() => router.push('/rehearsal'))} />
  const nameField = <Field label={t('common.name')} value={draft.name} maxLength={256} returnKeyType="done" disabled={blocked} invalid={!nameFits} {...(nameFits ? {} : { helper: t('song.nameNeeded') })} onChange={(value) => setDraft((current) => ({ ...current, name: value }))} onSubmit={() => commit()} onBlur={() => commit()} />
  const notesField = <Field label={t('editor.notes')} value={draft.notes ?? ''} multiline maxLength={8192} disabled={blocked} onChange={(value) => setDraft((current) => ({ ...current, notes: value }))} onBlur={() => commit()} />
  const hit = <SwitchRow title={t('editor.hit')} body={t('studio.hitHelp')} disabled={blocked} value={set.hitCueIds.includes(cue.id)} onValueChange={setHitMembership} />
  const coverKeys = <>
    <View style={uiStyles.wrap}><Button label={t('editor.artwork')} disabled={blocked} onPress={() => attach('artworkAssetId')} />{draft.artworkAssetId ? <Button label={t('editor.clearArtwork')} variant="ghost" disabled={blocked} onPress={() => remove('artworkAssetId')} /> : null}</View>
    <TaskRow icon="sparkle" label={t('ai.generateCover')} body={t('studio.coverHelp')} disabled={blocked} onPress={() => requestLeave(() => router.push({ pathname: '/assistant' as never, params: { cueId: cue.id } }))} />
  </>
  const audience = <Disclosure title={t('song.audience')} summary={visual ? t(visual.kind === 'image' ? 'studio.image' : 'studio.video') : t('studio.noVisual')}>
      <AppText tone="caption" muted>{t('studio.visualHelp')}</AppText>
      {visual ? <View style={uiStyles.row}><CoverTile title={t('song.audience')} uri={visual.kind === 'image' ? visual.localUri : undefined} /><AppText tone="caption" muted style={uiStyles.grow}>{`${t(visual.kind === 'image' ? 'studio.image' : 'studio.video')} · ${visual.width} × ${visual.height}`}</AppText></View> : null}
      <View style={uiStyles.wrap}><Button label={t('editor.visual')} disabled={blocked} onPress={() => attach('visualAssetId')} />{draft.visualAssetId ? <Button label={t('editor.clearVisual')} variant="ghost" disabled={blocked} onPress={() => remove('visualAssetId')} /> : null}</View>
    </Disclosure>
  const marking = <Disclosure title={t('song.tags')} summary={[t(`tag.${color}` as MessageKey), ...categories.map((category) => t(('category.' + category) as MessageKey))].join(' · ')}>
      <View style={uiStyles.wrap}>{(['red', 'yellow', 'green', 'blue', 'purple', 'orange', 'none'] as const).map((name) => <ChoiceChip key={name} disabled={blocked} label={t(`tag.${name}`)} {...(name === 'none' ? {} : { swatch: tagInk[name] })} selected={color === name} onPress={() => save({ colorToken: name })} />)}</View>
      <AppText tone="caption" muted>{t('finder.categoryHelp')}</AppText><CategoryPicker selected={categories} disabled={blocked} onChange={(next) => save({ tags: categoryTags(draft.tags, next) })} />
      {categories.length ? <><Button label={t('finder.preset')} disabled={blocked} onPress={() => Alert.alert(t('finder.preset'), t('finder.presetHelp'), [{ text: t('common.cancel'), style: 'cancel' }, { text: t('common.save'), onPress: () => save(categoryPreset(categories[0]!)) }])} /></> : null}
    </Disclosure>
  const spoken = <Disclosure title={t('editor.voice')} summary={rules.length ? rules.map((rule) => rule.phrases[0]).join(' · ') : t('studio.noRules')}>
      {rules.map((rule) => <View key={rule.id} style={uiStyles.row}><View style={uiStyles.grow}><AppText>{rule.phrases.join(' / ')}</AppText><AppText tone="caption" muted>{t(`command.${rule.action.type}` as MessageKey)} · {time(rule.delayMs)}</AppText></View><Badge label={t(rule.enabled ? 'voice.enabled' : 'studio.disabled')} tone={rule.enabled ? 'accent' : 'neutral'} /></View>)}
      <TaskRow icon="mic" label={t('editor.voice')} disabled={blocked} onPress={() => requestLeave(() => router.push({ pathname: '/voice' as never, params: { cueId: cue.id } }))} />
    </Disclosure>
  const format = asset ? <AppText tone="caption" muted>{`${asset.codec.toUpperCase()} · ${numbers.format(asset.sampleRate / 1000)} kHz`}</AppText> : null
  const picture = <SongPicture cutting={!whole && (!simple || cutting)} draft={draft} duration={duration} resting={position} previewing={previewing} playing={playing} disabled={!playable || blocked} peaks={waveform?.peaks ?? noPeaks} reading={playable && !waveform} failed={waveform?.failed === true} onRetry={() => setWaveformVersion((value) => value + 1)} onSeek={seek} onMark={mark} />
  const trimNote = playable ? t('song.trimSummary', { start: clock(draft.trimInMs), end: clock(trimEnd), length: clock((trimEnd - draft.trimInMs) / rate) }) : ''

  // Large text stacks the tabs. They scroll away then, so the song keeps the screen.
  const bigText = viewport.fontScale > font.scale.stageMax
  const tabs = keyboardVisible || simple ? null : <Segments keepInline={viewport.width > viewport.height} options={(['audio', 'playback', 'details'] as const).map((value) => ({ value, label: t(`use.editor.${value}`) }))} selected={section} onChange={(value) => { commit(); onSection(value); scroll.current?.scrollTo({ y: 0, animated: false }) }} />

  return <ScrollView ref={scroll} testID="song-editor-scroll" style={uiStyles.grow} contentContainerStyle={[uiStyles.gap, { paddingBottom: space.xl }]} stickyHeaderIndices={[0]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
    <View style={{ gap: space.xs, backgroundColor: colors.canvas, paddingBottom: space.xxs }}>
      <View style={[uiStyles.row, { gap: space.xxs }]}><View style={{ marginStart: -space.sm }}><IconButton label={t('workflow.backPlaylist')} icon="back" disabled={blocked} onPress={() => requestLeave(onClose)} /></View>
        <View style={uiStyles.grow}><AppText tone="label" numberOfLines={1} maxFontSizeMultiplier={font.scale.stageMax}>{t(orderedSong ? 'song.place' : 'song.hitPlace', { number: numbers.format(order.indexOf(cue.id) + 1), count: numbers.format(order.length) })}</AppText>{simple && !failure && (!dirty || saving) ? null : <Badge label={t(failure || dirty && !saving ? 'studio.notSaved' : saving || libraryState.saving ? 'studio.saving' : 'studio.saved')} tone={failure || dirty && !saving ? 'warning' : saving || libraryState.saving ? 'neutral' : 'success'} />}</View>
        {editable.length > 1 ? <View style={{ flexDirection: 'row', direction: 'ltr' }}>{([['previous', -1], ['next', 1]] as const).map(([direction, step]) => { const id = neighbour(step); return <IconButton key={direction} label={t(direction === 'next' ? 'editor.nextSong' : 'editor.previousSong') + (id ? ` · ${show.cues[id]!.name}` : '')} icon={direction} disabled={!id || blocked} onPress={() => { if (id) requestLeave(() => onOpenSong(id)) }} /> })}</View> : null}</View>
      {bigText ? null : tabs}
    </View>
    {bigText ? tabs : null}
    <View style={[uiStyles.row, { gap: space.md }]}><CoverTile title={savedCue.name} uri={artwork?.localUri} /><AppText accessibilityRole="header" accessibilityLabel={draft.name || cue.name} tone="heading" numberOfLines={2} maxFontSizeMultiplier={font.scale.stageMax} style={uiStyles.grow}>{shownName}</AppText></View>
    {failure ? <StatusBanner title={t('studio.notSaved')} body={t('editor.savedError')} tone="warning"><Button label={t('common.retry')} disabled={blocked} onPress={retry} />{failure.reason ? <Disclosure title={t('common.diagnostics')}><AppText selectable tone="caption">{failure.reason}</AppText></Disclosure> : null}</StatusBanner> : null}
    {/* On its own tab the field, or the row it is folded into, says what is wrong. A notice above it would push it away. */}
    {!simple && stuck && stuckSection !== section ? <StatusBanner title={t(typedTiming === null ? 'song.stuckTime' : 'song.nameNeeded')} tone="warning"><Button label={t('workflow.discard')} disabled={blocked} onPress={discard} /></StatusBanner> : null}
    {playable ? null : <StatusBanner title={t('studio.missingAudio')} body={t('song.missingHelp')} tone="warning" />}
    <View style={uiStyles.row}><View style={uiStyles.grow}><Button label={t(playing ? 'song.pause' : endingCued && !previewing ? 'song.playEnding' : 'song.play')} icon={playing ? 'pause' : 'play'} variant="primary" state={readying ? 'loading' : 'idle'} disabled={!playable || blocked} onPress={() => { if (playing) void own(pausePreview); else if (previewing) void own(resumePreview); else audition(false, position) }} /></View><IconButton label={t('song.stop')} icon="stop" onPress={stop} /></View>
    {simple ? <>
      <View onLayout={(event) => { pictureTop.current = event.nativeEvent.layout.y }}>{picture}</View>{mixed}{sound}
      <View>
        {orderedSong ? <Disclosure title={t('transition.next')} summary={wrong('crossfadeMs') ? t('song.stuckTime') : contextual && transitions.nextId(cue.id) && transitions.after(cue.id)?.kind === 'wait' && !transitions.loops(cue.id) ? t('simple.endsHint') : transitions.ending(cue.id)}>{legacy ? <AppText tone="caption" muted>{t('studio.legacy')}</AppText> : picker}{repeats}</Disclosure> : null}
        {whole ? null : <Disclosure title={t('simple.startEnd')} onToggle={cutHere} summary={wrong('trimInMs', 'trimOutMs') ? t('song.stuckTime') : !playable ? '' : trimmed ? trimNote : t('simple.wholeSong', { length: clock(duration / rate) })}><AppText tone="caption" muted>{t('simple.cutHint')}</AppText>{cuts}</Disclosure>}
        <Disclosure title={t('simple.nameCover')} summary={nameFits ? '' : t('song.nameNeeded')}>{nameField}{notesField}{coverKeys}</Disclosure>
        <Disclosure title={t('simple.songMore')} summary={t(wrong('preWaitMs', 'fadeInMs', 'fadeOutMs') ? 'song.stuckTime' : 'simple.songMoreHelp')}>
          {speed}{orderedSong ? null : <><AppText tone="caption" muted>{t('use.editor.hitPlaybackHelp')}</AppText>{repeats}</>}{hit}{beginning}{fading}{audience}{marking}{spoken}{inOrder}
          {format}
        </Disclosure>
        {onCombine ? <TaskRow label={t('mix.combineThis')} disabled={blocked} onPress={() => requestLeave(onCombine)} /> : null}
        {onManage ? <TaskRow label={t('simple.manage')} disabled={blocked} onPress={() => requestLeave(onManage)} /> : null}
      </View>
    </> : null}
    {!simple && section === 'audio' ? <>
      {picture}{mixed}{sound}
      {whole ? null : <Disclosure title={t('song.trim')} summary={wrong('trimInMs', 'trimOutMs') ? t('song.stuckTime') : playable ? trimNote : ''}>{cuts}</Disclosure>}
      {speed}
    </> : null}
    {!simple && section === 'playback' ? <>
      {legacy ? <AppText tone="caption" muted>{t('studio.legacy')}</AppText> : null}
      {!orderedSong ? <AppText tone="caption" muted>{t('use.editor.hitPlaybackHelp')}</AppText> : null}
      {contextual ? <View style={{ gap: space.sm }}><AppText tone="label" accessibilityRole="header">{t('transition.next')}</AppText>{picker}</View> : null}
      {repeats}{beginning}{fading}{inOrder}
    </> : null}
    {!simple && section === 'details' ? <>
      {nameField}{notesField}{hit}
      <Disclosure title={t('song.cover')} summary={t(artwork ? 'song.coverOwn' : 'song.coverDrawn')}>{coverKeys}</Disclosure>
      {audience}{marking}{spoken}{format}
    </> : null}
  </ScrollView>
}
