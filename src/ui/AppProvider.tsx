import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { AppState, PermissionsAndroid, Platform } from 'react-native'
import { useIsFocused } from 'expo-router'
import ShowAudio from '../../modules/show-audio'
import ShowVisual from '../../modules/show-visual'
import { VoiceNative, type VoiceStatus } from '../../modules/show-voice'
import ShowController, { type ControllerDiagnosticMode, type ControllerHealth, type ControllerScanEvent, type NativeControllerInput } from '../../modules/show-controller'
import { resolveNativeAudioEngine } from '../audio'
import type { NativePreviewState, ResumePoint, SessionPurpose } from '../audio/contracts'
import { bindInput, eligibleDiagnosticInput, normalizeInput, samePhysicalInput } from '../controllers'
import { ThemeProvider } from '../design'
import { compileRunSnapshot, controllerPreparationIssues, type AudioCue, type ControllerBinding, type ControllerCommand, type MediaAsset, type ResolvedCue, type RunSnapshot, type Show, type ShowSet } from '../domain'
import { useI18n } from '../i18n'
import { createLibraryStore, type LibrarySnapshot, type LibraryStore } from '../library'
import { createSessionClock, isCriticalSessionActive, isCriticalShowSession, type SessionClock, setCriticalSessionActive, ShowSession, type ShowSessionState } from '../runtime'
import { clearRunCheckpoint, trackRunCheckpoint } from '../storage/run-checkpoint'
import { createRehearsalRecord } from '../storage/rehearsed-shows'
import { isDeviceSettingsActionPending, subscribeDeviceSettingsActions } from '../runtime/device-settings-action'
import { FeedbackContext, type FeedbackOptions, type TaskFeedback } from './feedback'
import { MusicDownloads } from '../music/downloads'
import { SessionStopwatchProvider } from './SessionStopwatch'
import { CoverChoiceContext, neighbourCovers } from './cover-choice'
import { SimpleModeContext, useScreenMode } from './simple-mode'
import { InSightContext } from './in-sight'
import { useCriticalScreenAwake } from './use-critical-screen-awake'

interface AppValue {
  library: LibraryStore; libraryState: LibrarySnapshot; show: Show | null; set: ShowSet | null
  cueIndex: number; currentCueId: string; nextCueId: string; touchGuard: boolean; blackout: boolean; checks: Readonly<Record<string, boolean>>
  /** The run without its moving place: it changes when something happens, not while a song simply plays on. Clocks read `useSessionClock`. */
  session: ShowSessionState; sessionClock: SessionClock; liveSession: boolean; busy: boolean; error: string | null
  controllerHealth: ControllerHealth | null; lastInput: NativeControllerInput | null; receiptCount: number
  controllerInputs: readonly NativeControllerInput[]; controllerScan: ControllerScanEvent | null
  voiceStatus: VoiceStatus | null; disarmVoice: () => Promise<void>
  setTouchGuard: (value: boolean) => void; setBlackout: (value: boolean) => void; toggleCheck: (key: string) => void
  /** The performer's own answer for this playlist on this phone. It holds until the songs, their order or what starts by itself change. */
  rehearsed: boolean; setRehearsed: (value: boolean) => void
  /** keepCurrentNotice leaves an existing warning (for example a route change) in place instead of clearing it. */
  runTask: (work: () => Promise<unknown>, feedback?: FeedbackOptions, keepCurrentNotice?: boolean) => Promise<boolean>; clearError: () => void; retryLastTask: () => Promise<boolean>
  /** A place is passed only when the performer chose to arm a killed show where it stopped. */
  armShow: (place?: ResumePoint) => Promise<boolean>; beginRehearsal: () => Promise<boolean>; go: () => number | null; panic: () => number | null; stopAll: () => number | null
  /** Makes the interrupted run ready at its place again. Silent; GO is still a separate press. */
  recoverShow: (fromBeginning?: boolean) => Promise<boolean>
  prepareTouchSession: (purpose: SessionPurpose, expected: Pick<RunSnapshot, 'showId' | 'setId' | 'revisionId'>, place?: ResumePoint) => Promise<boolean>
  replay: () => number | null; previous: () => number | null; skip: () => number | null
  startCue: (id: string) => number | null; selectCue: (id: string) => number | null
  seek: (id: string, sourcePositionMs: number) => number | null; triggerHit: (id: string) => number | null
  pauseResume: () => number | null; exitShow: () => Promise<boolean>
  /** `file` is a recording that belongs to no show yet, like a few seconds of a combined song that is still being changed. */
  preview: (cue: AudioCue, sourcePositionMs?: number, file?: MediaAsset) => Promise<void>; scrub: (cue: AudioCue, sourcePositionMs: number, audible?: boolean) => Promise<void>; stopPreview: () => Promise<void>
  /** What is being listened to follows the slider. Does nothing when this song is not being auditioned. */
  setPreviewLevels: (cueId: string, levels: PreviewLevels) => void
  previewLibrarySong: (showId: string, cueId: string) => Promise<void>
  /** Changes when the audition starts, pauses, stops or changes song. Its running place is `previewPosition`. */
  previewState: NativePreviewState | null; previewPosition: PreviewPosition; pausePreview: () => Promise<void>; resumePreview: () => Promise<void>
  pairController: () => Promise<void>; cancelControllerPairing: () => void; refreshControllers: () => Promise<void>
  beginControllerDiagnostics: (mode: Exclude<ControllerDiagnosticMode, 'off'>) => Promise<ControllerHealth>; endControllerDiagnostics: () => Promise<void>
  assignControllerInput: (command: ControllerCommand, input: NativeControllerInput, showId: string) => Promise<void>
  removeControllerBinding: (binding: ControllerBinding, showId: string) => Promise<void>
}
const AppContext = createContext<AppValue | null>(null)
let latestSessionInterface: ShowSession | null = null
const emptyChecks: Record<string, boolean> = { remote: false, output: false, battery: false, notifications: false, venue: false }
function createShowSession(): ShowSession {
  const resolution = resolveNativeAudioEngine()
  const session = resolution.available ? new ShowSession({ engine: resolution.engine }) : new ShowSession({ engine: null, unavailableReason: resolution.reason })
  latestSessionInterface = session
  if (session.getState().nativeSessionPending) setCriticalSessionActive(true)
  return session
}
function readableLibrary(library: LibraryStore): LibrarySnapshot {
  const fresh = library.getSnapshot()
  if (fresh.status !== 'ready') throw new Error(fresh.error ?? 'The library is not ready.')
  return fresh
}
/** Ten times a second, for the one part of a page that draws it. Everything else that reads the app stays still. */
export type PreviewPosition = { subscribe: (listener: () => void) => () => void; get: () => number | null }
export type PreviewLevels = { gainDb: number; playbackRate: number }
/** Older native builds cannot change a playing audition, so it is restarted in place, never more often than this. */
const RESTART_GAP_MS = 250
/** Only what can be heard: a new name or colour must not restart the song under the performer's ear. */
const soundOf = (cue: ResolvedCue) => cue.type !== 'audio' ? cue.id : JSON.stringify([cue.id, cue.mediaAsset?.localUri, cue.gainDb, cue.playbackRate ?? 1, cue.trimInMs, cue.trimOutMs ?? null, cue.fadeInMs, cue.fadeOutMs, cue.fadeCurve])
function createPreviewController(change: (update: (shown: NativePreviewState | null) => NativePreviewState | null) => void) {
  const watching = new Set<() => void>()
  const publish = (next: NativePreviewState | null) => {
    change((shown) => shown && next && shown.generation === next.generation && shown.cueId === next.cueId && shown.phase === next.phase && shown.trimInMs === next.trimInMs && shown.trimOutMs === next.trimOutMs ? shown : next)
    watching.forEach((listener) => listener())
  }
  let signature = ''; let generation = 0; let preparing: Promise<void> = Promise.resolve()
  let nativeGeneration = -1; let minimumNativeGeneration = -1; let state: NativePreviewState | null = null
  let pausedIntent = false
  let last: { cue: ResolvedCue; position: number; initialPaused: boolean } | null = null; let failure: Error | null = null
  let wanted: PreviewLevels | null = null; let following: Promise<void> | null = null; let restartedAt = -Infinity
  /** `inPlace` keeps the position and the Pause key on screen while the same audition starts again with new levels. */
  const play = (cue: ResolvedCue, position: number, initialPaused = false, inPlace = false) => {
    last = { cue, position, initialPaused }; pausedIntent = initialPaused; signature = soundOf(cue); const captured = ++generation; failure = null; minimumNativeGeneration = nativeGeneration + 1; if (!inPlace) { state = null; publish(null) }
    preparing = ShowAudio.previewCue(cue, position, initialPaused).then(() => { if (captured === generation && failure) throw failure }).catch((error: unknown) => { if (captured !== generation) return; signature = ''; if (inPlace) { state = null; publish(null) }; throw error })
    return preparing
  }
  const follow = async () => {
    while (wanted && last && signature) {
      const levels = wanted; const cue = { ...last.cue, ...levels }; const captured = generation; wanted = null
      const current = () => captured === generation && last !== null && signature !== ''
      if (soundOf(cue) === signature) continue
      await preparing.catch(() => undefined); if (!current()) continue
      const native = ShowAudio as { setPreviewLevels?: (levels: PreviewLevels) => Promise<boolean> }
      const followed = typeof native.setPreviewLevels === 'function' && await native.setPreviewLevels(levels).catch(() => false)
      if (!current()) continue
      if (followed) { last = { ...last, cue }; signature = soundOf(cue); continue }
      const wait = RESTART_GAP_MS - (performance.now() - restartedAt)
      if (wait > 0) await new Promise((resolve) => { setTimeout(resolve, wait) })
      // A newer level arrived meanwhile: only the last one is worth a restart.
      if (wanted || !current()) continue
      restartedAt = performance.now(); await play(cue, state?.positionMs ?? last.position, pausedIntent, true).catch(() => undefined)
    }
  }
  return {
    play,
    position: { subscribe: (listener: () => void) => { watching.add(listener); return () => { watching.delete(listener) } }, get: () => state?.positionMs ?? null } satisfies PreviewPosition,
    scrub: async (cue: ResolvedCue, position: number, audible = true) => {
      const key = soundOf(cue)
      if (signature !== key) return play(cue, position, !audible && pausedIntent)
      last = { cue, position, initialPaused: !audible && pausedIntent }
      const captured = generation; await preparing
      if (generation === captured) { await ShowAudio.seekPreview(position); if (audible && state?.phase === 'paused') await ShowAudio.resumePreview() }
    },
    levels: (cueId: string, levels: PreviewLevels) => {
      if (last?.cue.id !== cueId || !signature) return
      wanted = levels; following ??= follow().finally(() => { following = null })
    },
    accept: (next: NativePreviewState) => {
      if (!last || next.cueId !== last.cue.id || next.generation < Math.max(nativeGeneration, minimumNativeGeneration)) return
      nativeGeneration = next.generation; state = next; pausedIntent = next.phase === 'paused'
      if (next.phase === 'stopped') signature = ''
      publish(next)
    },
    // A press can land while the audition is still starting, or starting again; it counts once there is something to pause.
    pause: async () => { await preparing.catch(() => undefined); if (!last) return; pausedIntent = true; await ShowAudio.pausePreview(); if (last) last.initialPaused = true },
    resume: async () => { await preparing.catch(() => undefined); if (!last) return; await ShowAudio.resumePreview(); pausedIntent = false; if (last) last.initialPaused = false },
    fail: (message: string, eventGeneration?: number, cueId?: string) => { if (!last || (cueId && cueId !== last.cue.id) || (eventGeneration !== undefined && eventGeneration < Math.max(nativeGeneration, minimumNativeGeneration))) return false; failure = new Error(`PREVIEW_FAILED: ${message}`); signature = ''; state = null; publish(null); return true },
    retry: () => last ? play(last.cue, last.position, last.initialPaused) : Promise.resolve(),
    stop: async () => { generation += 1; signature = ''; last = null; failure = null; state = null; publish(null); if (ShowAudio.availability().available) await ShowAudio.stopPreview() },
  }
}
/** The remote belongs to the show. Held on to, it keeps its radio link and its notification for the rest of the night. */
function releaseRemote(): void { if (ShowController.isAvailable()) void ShowController.stop().catch(() => undefined) }

/** Which drawn cover each song of the playlist wears. Keyed on the names alone: saving a volume must not draw every cover again. */
function ShowCovers({ names, children }: PropsWithChildren<{ names: string }>) {
  const covers = useMemo(() => neighbourCovers(JSON.parse(names) as (string | null)[]), [names])
  return <CoverChoiceContext.Provider value={covers}>{children}</CoverChoiceContext.Provider>
}

export function AppProvider({ children }: PropsWithChildren) {
  const [library] = useState(createLibraryStore); const [libraryState, setLibraryState] = useState(() => library.getSnapshot())
  const [showSession] = useState(createShowSession); const [session, setSession] = useState<ShowSessionState>(() => showSession.getState())
  const [sessionClock] = useState(() => createSessionClock(showSession.getState()))
  const [previewState, setPreviewState] = useState<NativePreviewState | null>(null)
  const [previewController] = useState(() => createPreviewController(setPreviewState))
  const stopPreview = useCallback(() => previewController.stop(), [previewController])
  const setPreviewLevels = useCallback((cueId: string, levels: PreviewLevels) => { if (!isCriticalSessionActive()) previewController.levels(cueId, levels) }, [previewController])
  const [touchGuard, setTouchGuard] = useState(false); const [blackout, setBlackoutState] = useState(false)
  const [checkState, setChecks] = useState<{ identity: string; values: Record<string, boolean> }>({ identity: '', values: emptyChecks })
  const checkStateRef = useRef(checkState)
  const [rehearsals] = useState(() => createRehearsalRecord()); const [rehearsalVersion, setRehearsalVersion] = useState(0)
  const deviceSettingsPending = useSyncExternalStore(subscribeDeviceSettingsActions, isDeviceSettingsActionPending, () => false)
  const [pendingTaskCount, setPendingTaskCount] = useState(0); const [backgroundTaskCount, setBackgroundTaskCount] = useState(0)
  const busy = pendingTaskCount > 0 || backgroundTaskCount > 0 && libraryState.saving || session.nativeSessionPending === true || deviceSettingsPending; const [error, setErrorState] = useState<string | null>(null)
  const errorRef = useRef<string | null>(null)
  const setError = useCallback((next: string | null) => { errorRef.current = next; setErrorState(next) }, [])
  const pendingWorkRef = useRef(0); const armingRef = useRef(false); const criticalPreparationRef = useRef(false); const failedTaskRef = useRef<{ work: () => Promise<unknown>; background?: boolean } | null>(null)
  const [feedback, setFeedback] = useState<TaskFeedback | null>(null); const feedbackId = useRef(0)
  const mountedRef = useRef(true)
  const dismissFeedback = useCallback(() => setFeedback(null), [])
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false } }, [])
  const [controllerHealth, setControllerHealth] = useState<ControllerHealth | null>(null); const [lastInput, setLastInput] = useState<NativeControllerInput | null>(null); const [receiptCount, setReceiptCount] = useState(0)
  const [controllerInputs, setControllerInputs] = useState<readonly NativeControllerInput[]>([]); const [controllerScan, setControllerScan] = useState<ControllerScanEvent | null>(null)
  const controllerPairGeneration = useRef(0)
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus | null>(null)
  const { setLocale } = useI18n()
  const show = libraryState.status === 'ready' ? libraryState.shows.find((candidate) => candidate.id === libraryState.selectedShowId) ?? null : null
  const set = show?.sets.find((candidate) => candidate.id === libraryState.selectedSetId) ?? show?.sets[0] ?? null
  const liveSession = isCriticalShowSession(session)
  useCriticalScreenAwake(liveSession && session.phase !== 'preparing')
  const simpleMode = useScreenMode(libraryState.status === 'ready' ? libraryState.settings.simpleMode === true : null, liveSession)
  const coverNames = JSON.stringify((set?.cueOrder ?? []).map((id) => { const cue = show?.cues[id]; return !cue || cue.type === 'audio' && cue.artworkAssetId ? null : cue.name }))
  const currentIdentity = JSON.stringify([show?.id ?? null, show?.revisionId ?? null, set?.id ?? null])
  const checks = checkState.identity === currentIdentity ? checkState.values : emptyChecks
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the version changes when the answer does
  const rehearsed = useMemo(() => rehearsals.isRehearsed(show, set?.id), [rehearsals, rehearsalVersion, show, set?.id])
  useEffect(() => { const unsubscribe = library.subscribe(() => setLibraryState(library.getSnapshot())); void library.initialize().catch((failure: unknown) => setError(failure instanceof Error ? failure.message : String(failure))); return unsubscribe }, [library, setError])
  useEffect(() => { if (libraryState.status === 'ready') setLocale(libraryState.settings.locale) }, [libraryState.settings.locale, libraryState.status, setLocale])
  useEffect(() => {
    if (!ShowAudio.availability().available) return undefined
    const subscription = ShowAudio.addListener((event) => {
      if (event.type === 'PREVIEW_STATE') { if (!isCriticalSessionActive()) previewController.accept(event); return }
      if (event.type !== 'PREVIEW_ERROR' || isCriticalSessionActive()) return
      const detail = `${event.code}: ${event.message}`
      if (!previewController.fail(detail, event.generation, event.cueId)) return
      setFeedback(null); setError(`PREVIEW_FAILED: ${detail}`)
      failedTaskRef.current = { work: () => { if (isCriticalSessionActive()) return Promise.reject(new Error('editor.previewSafety')); return previewController.retry() } }
    })
    return () => subscription.remove()
  }, [previewController, setError])
  useEffect(() => {
    setCriticalSessionActive(criticalPreparationRef.current || isCriticalShowSession(showSession.getState()))
    let previousNativeCue = showSession.getState().currentCueId
    let previousNativeSelection = showSession.getState().selectedCueId
    let previousRefusal = ''; let previousEvent = showSession.getState().lastEvent
    const subscription = showSession.subscribe((next) => {
      setCriticalSessionActive(criticalPreparationRef.current || isCriticalShowSession(next)); if (sessionClock.accept(next)) setSession(next)
      // The state keeps its last event through changes that no event caused, such as getting ready again. An old one is not news.
      const event = next.lastEvent === previousEvent ? null : next.lastEvent
      // However a show ends, its dark and locked stage ends with it.
      if (!next.snapshot) { setTouchGuard(false); setBlackoutState(false) }
      previousEvent = next.lastEvent
      const rootChanged = event?.type === 'RUN_STATE' && event.currentCueId !== previousNativeCue
      const selectionChanged = rootChanged || event?.type === 'RUN_STATE' && event.selectedCueId !== previousNativeSelection
      if (event?.type === 'RUN_STATE') { previousNativeCue = event.currentCueId; previousNativeSelection = event.selectedCueId }
      // Native repeats its last refusal with every report until a song starts. Only a new one opens a notice the performer has closed.
      const refusal = event?.type === 'RUN_STATE' ? event.phase !== 'interrupted' && event.transitionRefusal ? `${event.transitionRefusal.code}: ${event.transitionRefusal.message}` : '' : previousRefusal
      const refusedAnew = refusal !== '' && refusal !== previousRefusal
      previousRefusal = refusal
      if (event?.type === 'CAPACITY_REFUSAL') setError('CAPACITY_REFUSAL')
      // An effect that cannot be read must not send the performer to GO: the next song is fine.
      else if (event?.type === 'TRANSITION_REFUSED') setError(event.mainTransport === false ? `HIT_DECODE: ${event.code}` : 'TRANSITION_REFUSED')
      else if (refusedAnew) setError('TRANSITION_REFUSED')
      else if (event?.type === 'RUN_STATE' && selectionChanged) {
        if (/^(TRANSITION_REFUSED$|CAPACITY_REFUSAL$|HIT_DECODE:)/.test(errorRef.current ?? '')) setError(null)
      }
      else if (event?.type === 'ROUTE_CHANGE') setError('ROUTE_CHANGE')
      else if (event?.type === 'INTERRUPTION' || event?.type === 'FAULT') setError(`PLAYBACK_FAULT: ${next.detail}`)
    })
    const checkpoint = trackRunCheckpoint(showSession)
    const lifecycle = AppState.addEventListener('change', (state) => { if (state === 'active') void showSession.reconcile().catch(() => undefined) })
    if (showSession.canAttachPreparedSession()) void showSession.attachPreparedSession()
    return () => {
      subscription.remove(); checkpoint.remove(); lifecycle.remove()
      if (criticalPreparationRef.current || isCriticalShowSession(showSession.getState())) { showSession.detach(); return }
      if (latestSessionInterface === showSession) setCriticalSessionActive(false)
      void showSession.shutdown(); void previewController.stop().catch(() => undefined)
      if (ShowController.isAvailable()) void ShowController.stop().catch(() => undefined)
    }
  }, [showSession, sessionClock, previewController, setError])
  useEffect(() => {
    let active = true; let observedStatus = false
    const readStatus = async () => {
      try { const value = await VoiceNative.getStatus(); if (active && !observedStatus) setVoiceStatus(value) }
      catch { if (active && !observedStatus) setVoiceStatus({ available: false, armed: false, modelReady: false, calibrated: false, detail: '' }) }
    }
    void readStatus()
    // Every sentence that is heard comes as a report too. The stage only needs to know whether voice is on; its own page reads the words.
    const subscription = VoiceNative.subscribe((value) => { if (active) { observedStatus = true; setVoiceStatus((shown) => shown && shown.available === value.available && shown.armed === value.armed && shown.modelReady === value.modelReady && shown.calibrated === value.calibrated ? shown : value) } })
    return () => {
      active = false; subscription.remove()
      if (!criticalPreparationRef.current && !isCriticalShowSession(showSession.getState())) {
        // The optional backend may be unavailable during teardown. There is no
        // mounted interface to update, and failure must not announce disarm success.
        try { void VoiceNative.disarm().catch(() => undefined) } catch { /* Native lookup can also fail synchronously. */ }
      }
    }
  }, [showSession])
  useEffect(() => {
    if (!ShowController.isAvailable()) return undefined
    const inputs = ShowController.addInputListener((event) => {
      if (event.phase === 'down' && !event.isRepeat && !event.wasQueued && event.ageMs === 0) {
        setLastInput(event); setReceiptCount((count) => count + 1)
        setControllerInputs((previous) => previous.some((value) => value.eventId === event.eventId) ? previous : event.diagnosticMode && event.diagnosticMode !== 'off' ? previous.length >= 128 ? previous : [...previous, event] : [...previous.slice(-31), event])
      }
      if (!liveSession || event.handledNatively) return
      const prepared = showSession.getState().snapshot
      const profile = prepared ? prepared.controllerProfile : libraryState.controllerProfiles.find((candidate) => candidate.id === show?.controllerProfileId)
      if (!profile) return
      const normalized = normalizeInput(event, profile)
      if (normalized) showSession.dispatchController(normalized.command, `native:${event.eventId}`)
    })
    const health = ShowController.addHealthListener((next) => setControllerHealth((previous) => previous ? { ...previous, ...next } : next))
    const scan = ShowController.addScanListener(setControllerScan)
    return () => { inputs.remove(); health.remove(); scan.remove() }
  }, [libraryState.controllerProfiles, liveSession, show?.controllerProfileId, showSession])
  const runTask = useCallback(async (work: () => Promise<unknown>, options?: FeedbackOptions, preserveFeedback = false): Promise<boolean> => {
    const background = options?.background === true; const count = background ? setBackgroundTaskCount : setPendingTaskCount
    if (!background) pendingWorkRef.current += 1
    count((value) => value + 1)
    if (!preserveFeedback) { setError(null); setFeedback(null) }
    // Foreground download recovery may finish after a picker/import fails.
    // Only the failed operation itself can clear its stored retry callback.
    try { const result = await work(); if (!mountedRef.current) return false; if (failedTaskRef.current?.work === work) failedTaskRef.current = null; const notice = options?.silent || result === null ? null : options?.describe?.(result) ?? (options?.message ? { message: options.message, values: options.values } : null); if (!preserveFeedback && notice) setFeedback({ id: ++feedbackId.current, at: performance.now(), ...notice, ...(options?.undo ? { undo: options.undo } : {}) }); return true }
    catch (failure) { if (mountedRef.current) { const cancelled = failure instanceof Error && failure.name === 'AbortError' || background && isCriticalSessionActive(); if (!cancelled && (!preserveFeedback || (!failedTaskRef.current && errorRef.current === null))) { failedTaskRef.current = { work, background }; setError(failure instanceof Error ? failure.message : String(failure)) } else if (cancelled && failedTaskRef.current?.work === work) failedTaskRef.current = null }; return false }
    finally { if (!background) pendingWorkRef.current -= 1; if (mountedRef.current) count((value) => Math.max(0, value - 1)) }
  }, [setError])
  const refreshControllers = useCallback(async () => {
    if (isCriticalSessionActive()) throw new Error('REMOTE_SETUP_ARMED')
    const fresh = library.getSnapshot(); const selected = fresh.shows.find((candidate) => candidate.id === fresh.selectedShowId)
    const profile = fresh.controllerProfiles.find((candidate) => candidate.id === (selected?.controllerProfileId ?? `profile-${selected?.id ?? ''}`))
    await ShowController.configure({ background: false })
    await ShowController.configureProfile(profile ?? { id: 'unassigned', name: '', bindings: [] })
    if (isCriticalSessionActive()) throw new Error('REMOTE_SETUP_ARMED')
    await ShowController.start(); if (mountedRef.current) setControllerHealth(await ShowController.health())
  }, [library])
  const endControllerDiagnostics = useCallback(async () => {
    if (!ShowController.isAvailable()) return
    const health = await ShowController.setDiagnosticMode('off')
    if (mountedRef.current) setControllerHealth(health)
  }, [])
  const cancelControllerPairing = useCallback(() => { controllerPairGeneration.current += 1; ShowController.cancelScan(); setControllerScan(null) }, [])
  const beginControllerDiagnostics = useCallback(async (mode: 'learn' | 'test') => {
    if (isCriticalSessionActive()) throw new Error('REMOTE_SETUP_ARMED')
    await previewController.stop(); await refreshControllers()
    if (isCriticalSessionActive()) throw new Error('REMOTE_SETUP_ARMED')
    // Clear before switching: a press can arrive while native confirms the mode, and it belongs to this session.
    setLastInput(null); setControllerInputs([])
    const health = await ShowController.setDiagnosticMode(mode)
    if (mountedRef.current) setControllerHealth(health)
    else await ShowController.setDiagnosticMode('off')
    return health
  }, [previewController, refreshControllers])
  useEffect(() => {
    if (libraryState.status !== 'ready') return
    const recover = () => { if (!isCriticalSessionActive()) void runTask(() => MusicDownloads.recover(library), { silent: true, background: true }, true) }
    recover()
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') recover() })
    return () => subscription.remove()
  }, [library, libraryState.status, liveSession, runTask])
  const prepareSession = useCallback(async (purpose: SessionPurpose, touchIdentity?: Pick<RunSnapshot, 'showId' | 'setId' | 'revisionId'>, place?: ResumePoint) => {
    const expectedTouch = touchIdentity ? { ...touchIdentity } : null
    const context = (ownsTask: boolean) => {
      const fresh = library.getSnapshot()
      const selectedShow = fresh.shows.find((candidate) => candidate.id === fresh.selectedShowId)
      const selectedSet = selectedShow?.sets.find((candidate) => candidate.id === fresh.selectedSetId) ?? selectedShow?.sets[0]
      const identity = JSON.stringify([selectedShow?.id ?? null, selectedShow?.revisionId ?? null, selectedSet?.id ?? null])
      if (AppState.currentState !== 'active' || isCriticalSessionActive() || isDeviceSettingsActionPending() || armingRef.current || !selectedShow || !selectedSet?.cueOrder.length || isCriticalShowSession(showSession.getState()) || pendingWorkRef.current > (ownsTask ? 1 : 0) || fresh.status !== 'ready' || fresh.saving || (purpose === 'performance' && !rehearsals.isRehearsed(selectedShow, selectedSet.id))) return null
      return { fresh, selectedShow, selectedSet, identity }
    }
    const initial = context(false)
    if (!initial) return false
    // Global Retry invokes this same work again. It must acquire fresh admission
    // for the captured selection rather than reusing a released preparation lease.
    return runTask(async () => {
      const current = context(true)
      if (!current) throw new DOMException('Cancelled', 'AbortError')
      const { fresh, selectedShow, selectedSet, identity } = current
      if (identity !== initial.identity || expectedTouch && (expectedTouch.showId !== selectedShow.id || expectedTouch.setId !== selectedSet.id || expectedTouch.revisionId !== selectedShow.revisionId)) throw new Error('STALE_REVISION')
      const assignedProfile = fresh.controllerProfiles.find((candidate) => candidate.id === selectedShow.controllerProfileId)
      if (expectedTouch && (!selectedShow.controllerProfileId || controllerPreparationIssues(selectedShow, selectedSet, fresh.controllerProfiles).length === 0)) throw new Error('STALE_REVISION')
      const { controllerProfileId: _savedProfile, ...touchShow } = selectedShow
      const runtimeShow = expectedTouch ? touchShow : selectedShow
      armingRef.current = true; criticalPreparationRef.current = true; setCriticalSessionActive(true)
      let nativePreparationStarted = false
      try {
        const ensureMounted = () => { if (!mountedRef.current) throw new DOMException('Cancelled', 'AbortError') }
        const ensureTouchCurrent = () => {
          ensureMounted()
          if (!expectedTouch) return
          const latest = library.getSnapshot(); const source = latest.shows.find((candidate) => candidate.id === latest.selectedShowId)
          const target = source?.sets.find((candidate) => candidate.id === latest.selectedSetId) ?? source?.sets[0]
          if (latest.status !== 'ready' || latest.saving || source?.id !== expectedTouch.showId || source.revisionId !== expectedTouch.revisionId || target?.id !== expectedTouch.setId) throw new Error('STALE_REVISION')
          if (AppState.currentState !== 'active' || isDeviceSettingsActionPending()) throw new DOMException('Cancelled', 'AbortError')
        }
        const compiled = compileRunSnapshot(runtimeShow, selectedSet.id, fresh.controllerProfiles)
        if (!compiled.ok) throw new Error(compiled.issues.map((issue) => `${issue.code}: ${issue.message}`).join('\n'))
        await previewController.stop(); ensureTouchCurrent()
        let controllerConfigured = false
        if (ShowController.isAvailable()) {
          if (expectedTouch) {
            // Clearing is mandatory when the adapter exists. Old native or JS
            // mappings must not replace the intentionally profile-free snapshot.
            await ShowController.stop(); ensureTouchCurrent()
            await ShowController.configureProfile({ id: 'unassigned', name: '', bindings: [] }); ensureTouchCurrent()
          } else {
            try { await ShowController.stop(); ensureMounted(); if (assignedProfile) { await ShowController.configure({ background: true }); ensureMounted(); await ShowController.configureProfile(assignedProfile, fresh.settings.locale); ensureMounted(); controllerConfigured = true } }
            catch (failure) { ensureMounted(); setError(`CONTROLLER_SETUP_FAILED: ${failure instanceof Error ? failure.message : String(failure)}`) }
          }
        }
        try { await ShowVisual.configure({ enabled: fresh.settings.externalDisplayEnabled }); ensureTouchCurrent(); if (fresh.settings.externalDisplayEnabled) await ShowVisual.prepare(compiled.snapshot) }
        catch (failure) { if (expectedTouch && failure instanceof Error && (failure.name === 'AbortError' || failure.message === 'STALE_REVISION')) throw failure; setError(failure instanceof Error ? failure.message : String(failure)) }
        ensureTouchCurrent()
        nativePreparationStarted = true
        ShowAudio.configurePresentationLocale?.(fresh.settings.locale)
        ShowAudio.configureQuietMode?.(fresh.settings.quietMode)
        const result = await showSession.prepareShow(runtimeShow, selectedSet.id, fresh.controllerProfiles, purpose, ...(place ? [place] as const : []))
        if (!mountedRef.current) { showSession.detach(); ensureMounted() }
        if (!result.ok && result.replaced) throw new DOMException('Cancelled', 'AbortError')
        if (!result.ok || !result.nativePrepared) throw new Error(result.ok ? showSession.getState().detail : result.detail)
        if (controllerConfigured) {
          try { await ShowController.start(); ensureMounted(); const health = await ShowController.health(); ensureMounted(); setControllerHealth(health) }
          catch (failure) { if (!mountedRef.current) { showSession.detach(); ensureMounted() }; setError(`CONTROLLER_SETUP_FAILED: ${failure instanceof Error ? failure.message : String(failure)}`) }
        }
      } finally {
        armingRef.current = false; criticalPreparationRef.current = false
        if (latestSessionInterface === showSession && (mountedRef.current || !nativePreparationStarted)) setCriticalSessionActive(isCriticalShowSession(showSession.getState()))
      }
    }, { silent: true })
  }, [library, previewController, rehearsals, runTask, showSession, setError])
  const recoverShow = useCallback(async (fromBeginning = false) => {
    if (armingRef.current || !showSession.canRecover()) return false
    // Retry repeats this same silent preparation. It never carries a GO.
    return runTask(async () => {
      if (armingRef.current || !showSession.canRecover()) throw new DOMException('Cancelled', 'AbortError')
      armingRef.current = true; criticalPreparationRef.current = true; setCriticalSessionActive(true)
      try {
        const result = await showSession.recoverShow(fromBeginning)
        if (!mountedRef.current) { showSession.detach(); throw new DOMException('Cancelled', 'AbortError') }
        if (!result.ok && result.replaced) throw new DOMException('Cancelled', 'AbortError')
        if (!result.ok || !result.nativePrepared) throw new Error(result.ok ? showSession.getState().detail : result.detail)
      } finally {
        armingRef.current = false; criticalPreparationRef.current = false
        // Fade out all can end the show while it is still getting ready again.
        if (!showSession.getState().snapshot) releaseRemote()
        if (latestSessionInterface === showSession && mountedRef.current) setCriticalSessionActive(isCriticalShowSession(showSession.getState()))
      }
    }, { silent: true })
  }, [runTask, showSession])
  const value = useMemo<AppValue>(() => ({
    library, libraryState, show, set, cueIndex: session.currentCueIndex, currentCueId: session.currentCueId,
    nextCueId: session.snapshot ? session.nextCueId : (set?.cueOrder[0] ?? ''), touchGuard, blackout, checks, rehearsed, session, sessionClock, liveSession, busy, error,
    controllerHealth, controllerInputs, controllerScan, lastInput, receiptCount, voiceStatus, disarmVoice: async () => { setVoiceStatus(await VoiceNative.disarm()) }, runTask, retryLastTask: () => {
      if (library.getSnapshot().status === 'error') {
        // A failed mutation may already have committed. Reopening owns recovery;
        // its obsolete callback must never be replayed after the library returns.
        failedTaskRef.current = null
        return runTask(() => library.initialize())
      }
      const retry = failedTaskRef.current
      if (!retry) return Promise.resolve(false)
      // A cancelled picker returns before the store starts another transaction.
      // Acknowledge its previous durable error before the deliberate retry.
      library.clearError()
      // A download that is tried again is still only a download.
      return runTask(retry.work, retry.background ? { silent: true, background: true } : undefined)
    }, clearError: () => { failedTaskRef.current = null; setError(null); library.clearError() }, setTouchGuard,
    setBlackout: (next) => { setBlackoutState(next); if (next) setTouchGuard(true) },
    toggleCheck: (key) => {
      const previous = checkStateRef.current
      const values = previous.identity === currentIdentity ? previous.values : emptyChecks
      const next = { identity: currentIdentity, values: { ...values, [key]: !values[key] } }
      checkStateRef.current = next; setChecks(next)
    },
    setRehearsed: (value) => {
      // Answer for what is saved now, not for the render the press came from.
      const fresh = library.getSnapshot(); const latest = fresh.shows.find((candidate) => candidate.id === show?.id)
      if (!latest || !set) return
      rehearsals.setRehearsed(latest, set.id, value); setRehearsalVersion((current) => current + 1)
    },
    armShow: (place) => prepareSession('performance', undefined, place),
    beginRehearsal: () => prepareSession('rehearsal'),
    recoverShow,
    prepareTouchSession: (purpose, expected, place) => prepareSession(purpose, expected, place),
    go: () => showSession.go('touch:go'), panic: () => showSession.panic('touch:panic'), stopAll: () => showSession.stopAll('touch:stop'),
    replay: () => showSession.replay('touch:replay'), previous: () => showSession.previous('touch:previous'), skip: () => showSession.skip('touch:skip'),
    startCue: (id) => showSession.startCue(id, `touch:start:${id}`), selectCue: (id) => showSession.select(id, `touch:select:${id}`),
    seek: (id, position) => showSession.seekRehearsal(id, position, `touch:seek:${id}:${position}`), triggerHit: (id) => showSession.triggerHit(id, `touch:hit:${id}`),
    pauseResume: () => showSession.pauseResume('touch:pause'), exitShow: async () => {
      const { snapshot, sessionPurpose } = showSession.getState(); const exited = await showSession.exitRun()
      if (!exited) return false
      if (snapshot && sessionPurpose === 'performance') clearRunCheckpoint()
      setTouchGuard(false); setBlackoutState(false); setError(null)
      releaseRemote()
      return true
    },
    previewLibrarySong: async (showId, cueId) => {
      if (isCriticalSessionActive() || liveSession || session.snapshot) throw new Error('editor.previewSafety')
      const fresh = readableLibrary(library)
      const source = fresh.shows.find((value) => value.id === showId); const cue = source?.cues[cueId]
      if (!source || cue?.type !== 'audio' || !source.media[cue.mediaAssetId]) throw new Error('MISSING_MEDIA')
      await previewController.play({ ...cue, mediaAsset: source.media[cue.mediaAssetId]! }, cue.trimInMs)
    },
    preview: async (cue, position = cue.trimInMs, file) => { if (isCriticalSessionActive() || liveSession || session.snapshot) throw new Error('editor.previewSafety'); const mediaAsset = file ?? readableLibrary(library).shows.find((candidate) => candidate.id === show?.id)?.media[cue.mediaAssetId]; if (!mediaAsset) throw new Error('MISSING_MEDIA'); await previewController.play({ ...cue, mediaAsset }, position) },
    scrub: async (cue, position, audible = true) => { if (isCriticalSessionActive() || liveSession || session.snapshot) throw new Error('editor.previewSafety'); const mediaAsset = readableLibrary(library).shows.find((candidate) => candidate.id === show?.id)?.media[cue.mediaAssetId]; if (!mediaAsset) throw new Error('MISSING_MEDIA'); await previewController.scrub({ ...cue, mediaAsset }, position, audible) },
    stopPreview, setPreviewLevels,
    previewState, previewPosition: previewController.position,
    pausePreview: () => { if (isCriticalSessionActive()) return Promise.reject(new Error('editor.previewSafety')); return previewController.pause() },
    resumePreview: () => { if (isCriticalSessionActive()) return Promise.reject(new Error('editor.previewSafety')); try { readableLibrary(library) } catch (failure) { return Promise.reject(failure) }; return previewController.resume() },
    refreshControllers, beginControllerDiagnostics, endControllerDiagnostics,
    cancelControllerPairing,
    pairController: async () => {
      if (isCriticalSessionActive()) throw new Error('REMOTE_SETUP_ARMED')
      const generation = ++controllerPairGeneration.current
      if (Platform.OS === 'android') {
        const permissions = Number(Platform.Version) >= 31 ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT] : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION]
        const result = await PermissionsAndroid.requestMultiple(permissions)
        if (controllerPairGeneration.current !== generation || !mountedRef.current) throw new DOMException('Cancelled', 'AbortError')
        if (permissions.some((permission) => result[permission] !== PermissionsAndroid.RESULTS.GRANTED)) throw new Error('REMOTE_PERMISSION_DENIED')
      }
      if (isCriticalSessionActive()) throw new Error('REMOTE_SETUP_ARMED')
      if (controllerPairGeneration.current !== generation || !mountedRef.current) throw new DOMException('Cancelled', 'AbortError')
      await ShowController.configure({ background: false })
      if (controllerPairGeneration.current !== generation || !mountedRef.current) throw new DOMException('Cancelled', 'AbortError')
      await ShowController.scanAndPair(); await refreshControllers()
    },
    assignControllerInput: async (command, input, showId) => {
      if (isCriticalSessionActive()) throw new Error('REMOTE_SETUP_ARMED')
      const native = await ShowController.health()
      if (native.diagnosticMode !== 'learn' || !eligibleDiagnosticInput(input, native.diagnosticSessionId ?? '')) throw new Error('REMOTE_INPUT_EXPIRED')
      const fresh = library.getSnapshot(); const latest = fresh.shows.find((candidate) => candidate.id === showId); if (!latest || fresh.selectedShowId !== showId) throw new Error('STALE_REVISION')
      const profileId = latest.controllerProfileId ?? `profile-${latest.id}`
      const previous = fresh.controllerProfiles.find((candidate) => candidate.id === profileId)
      const profile = bindInput(previous ?? { id: profileId, name: latest.name, bindings: [] }, input, command)
      await library.saveControllerProfile(profile, showId)
      await ShowController.configureProfile(profile); await endControllerDiagnostics()
    },
    removeControllerBinding: async (binding, showId) => {
      if (isCriticalSessionActive()) throw new Error('REMOTE_SETUP_ARMED')
      const fresh = library.getSnapshot(); if (fresh.selectedShowId !== showId) throw new Error('STALE_REVISION')
      const latest = fresh.shows.find((candidate) => candidate.id === showId); const previous = fresh.controllerProfiles.find((candidate) => candidate.id === (latest?.controllerProfileId ?? `profile-${showId}`))
      if (!previous) throw new Error('STALE_REVISION')
      const exact = (candidate: ControllerBinding) => samePhysicalInput(candidate, binding) && candidate.command.type === binding.command.type &&
        (!('cueId' in binding.command) || 'cueId' in candidate.command && candidate.command.cueId === binding.command.cueId)
      if (!previous.bindings.some(exact)) throw new Error('STALE_REVISION')
      // Identical imported rows represent the same action. Remove only those
      // exact semantics; a newer safety action or another target must survive.
      const profile = { ...previous, bindings: previous.bindings.filter((candidate) => !exact(candidate)) }
      await library.saveControllerProfile(profile, showId, previous)
      if (ShowController.isAvailable()) {
        try { await ShowController.configureProfile(profile) }
        catch (failure) {
          // The local removal already committed. Never register deletion as a
          // failed task that Retry could replay; the hub owns native repair.
          setError(`CONTROLLER_SETUP_FAILED: ${failure instanceof Error ? failure.message : String(failure)}`)
        }
      }
    },
  }), [library, libraryState, show, set, session, sessionClock, showSession, prepareSession, recoverShow, previewController, previewState, stopPreview, setPreviewLevels, liveSession, touchGuard, blackout, checks, rehearsed, rehearsals, currentIdentity, busy, error, controllerHealth, controllerInputs, controllerScan, lastInput, receiptCount, voiceStatus, runTask, refreshControllers, beginControllerDiagnostics, endControllerDiagnostics, cancelControllerPairing, setError])
  const failure = libraryState.status === 'error' ? libraryState.error ?? error : error ?? libraryState.error
  // The same object while nothing in it changes: every page listens to it, and GO alone changes the session several times.
  const { retryLastTask, clearError } = value; const actions = useRef({ retryLastTask, clearError })
  useEffect(() => { actions.current = { retryLastTask, clearError } }, [retryLastTask, clearError])
  const libraryFailed = libraryState.status === 'error'
  const notice = useMemo(() => ({ feedback, dismiss: dismissFeedback, undo: () => { const action = feedback?.undo; setFeedback(null); if (action) void runTask(action) },
    failure: failure ? { detail: failure, busy, retry: () => { void actions.current.retryLastTask() }, dismiss: libraryFailed ? undefined : () => actions.current.clearError() } : null }), [feedback, dismissFeedback, runTask, failure, busy, libraryFailed])
return <AppContext.Provider value={value}><FeedbackContext.Provider value={notice}><ThemeProvider theme={libraryState.settings.theme}><SimpleModeContext.Provider value={simpleMode}><ShowCovers names={coverNames}><SessionStopwatchProvider sessionId={session.snapshot ? `${session.snapshot.showId}:${session.snapshot.setId}:${session.snapshot.revisionId}:${session.sessionPurpose}` : 'idle'}>{children}</SessionStopwatchProvider></ShowCovers></SimpleModeContext.Provider></ThemeProvider></FeedbackContext.Provider></AppContext.Provider>
}
/**
 * A page that another one covers stays mounted, so that Back finds it as it was. Nobody sees it, so it also keeps what
 * it last knew: with a long show, drawing the covered playlist again at every GO took longer than the stage itself.
 * It catches up in the same moment it comes back into sight.
 */
export function StillWhileHidden({ children }: PropsWithChildren) {
  const app = useContext(AppContext); const task = useContext(FeedbackContext); const inSight = useIsFocused()
  const [known, setKnown] = useState({ app, task })
  if (inSight && (known.app !== app || known.task !== task)) setKnown({ app, task })
  return <InSightContext.Provider value={inSight}><AppContext.Provider value={inSight ? app : known.app}><FeedbackContext.Provider value={inSight ? task : known.task}>{children}</FeedbackContext.Provider></AppContext.Provider></InSightContext.Provider>
}
export function useApp() { const value = useContext(AppContext); if (!value) throw new Error('useApp must be used inside AppProvider'); return value }
