import { useRouter } from 'expo-router'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { type NativeSyntheticEvent, Platform, Pressable, StyleSheet, type TextLayoutEventData, useWindowDimensions, View } from 'react-native'
import { font, opacity, radius, size, space, themeColors, useThemeColors } from '../design'
import { useI18n, type MessageKey } from '../i18n'
import { phoneLocale } from '../i18n/phone-locale'
import { useApp } from './AppProvider'
import { AppIcon } from './icons'
import { ScreenIdentity, SectionLabel, showArtwork, StudioMasthead, StudioWelcome, ToolGrid } from './studio-components'
import { compileRunSnapshot } from '../domain'
import { readRunCheckpoint } from '../storage/run-checkpoint'
import { listClock } from './timing'
import { armablePlace } from '../runtime/show-session'
import { BackupPanel } from './BackupPanel'
import { QuietModeControl } from './QuietModeControl'
import { BackgroundReliabilityPanel } from './BackgroundReliabilityPanel'
import { ControllerPreparationFallback, needsControllerPreparationFallback } from './ControllerPreparationFallback'
import { useMounted } from './navigation'
import { OperationStatus } from './library-screens'
import { ShowIdentityContext, useShowIdentities } from './ShowIdentityContext'
import { AppShell, AppText, Badge, Button, ChoiceChip, Disclosure, LeadIcon, SectionCard, SectionHeader, Segments, StatusBanner, Surface, TaskRow, uiStyles, useFocusRing, useWordBreakFallback, ValueSlider } from './primitives'
export { LibraryScreen, BuilderScreen } from './library-screens'
export { ControllersScreen } from './controller-screen'
export { formatTime } from './CueDeck'

interface NonLiveScreenProps { readonly promotion?: ReactNode }
interface SettingsScreenProps extends NonLiveScreenProps { readonly commerceControls?: ReactNode }

export { RehearsalScreen } from './rehearsal-screen'
const recommendedChecks = ['remote', 'output', 'battery', 'notifications', 'venue'] as const
const checkKey: Record<string, MessageKey> = { remote: 'preflight.remote', output: 'preflight.output', battery: 'preflight.battery', notifications: 'preflight.notifications', venue: 'preflight.venue' }
function CheckMark({ checked }: { checked: boolean }) {
  const colors = useThemeColors()
  return <View accessible={false} style={[styles.checkMark, checked ? { backgroundColor: colors.accent, borderColor: colors.accent } : { borderColor: colors.borderStrong }]}>{checked ? <AppIcon name="check" small tint={colors.canvas} /> : null}</View>
}
function CheckRow({ label, hint, checked, disabled, onPress }: { label: string; hint?: string; checked: boolean; disabled: boolean; onPress: () => void }) {
  const colors = useThemeColors(); const { focused, focusHandlers } = useFocusRing()
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ checked, disabled }} disabled={disabled} onPress={onPress} {...focusHandlers} style={({ pressed }) => [styles.checkRow, pressed && { backgroundColor: colors.surfacePressed }, disabled && { opacity: opacity.disabled }, focused && uiStyles.focusRing]}><CheckMark checked={checked} /><AppText style={uiStyles.grow}>{label}</AppText></Pressable>
}
export function PreflightScreen({ promotion }: NonLiveScreenProps = {}) {
  const identities = useShowIdentities(); const colors = useThemeColors()
  const router = useRouter(); const mounted = useMounted(); const { t } = useI18n(); const { show, set, libraryState, checks, toggleCheck, rehearsed, setRehearsed, session, armShow, prepareTouchSession, busy } = useApp()
  const [diagnostics, setDiagnostics] = useState(false)
  const canPrepare = !!show && !!set?.cueOrder.length && rehearsed && session.engineAvailable && session.phase !== 'preparing' && !busy
  const needsTouch = needsControllerPreparationFallback(show, set, libraryState.controllerProfiles)
  const canArm = canPrepare && !needsTouch
  // On a phone held sideways the question has to stay in view beside the key it opens.
  const short = useWindowDimensions().height < size.runReadout * 2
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
  return <AppShell current="/preflight" footer={promotion} actionBar={<><AppText tone="caption" muted accessibilityLiveRegion="polite" style={styles.centered}>{armHelp}</AppText>{savedPlace && session.phase !== 'fault' ? <Button label={savedPlaceLabel} disabled={!canPrepare} accessibilityHint={armHelp} onPress={() => { void armFromPlace() }} /> : null}<Button label={t('preflight.arm')} variant={short ? 'primary' : 'go'} disabled={!canArm} state={session.phase === 'preparing' ? 'loading' : 'idle'} accessibilityHint={armHelp} onPress={() => { void armShow().then((armed) => { if (armed && mounted.current) { router.dismissAll(); router.replace('/run') } }) }} /></>}>
    <SectionHeader title={t('preflight.title')} /><ScreenIdentity title={show?.name ?? t('common.empty')} subtitle={set?.name ?? t('preflight.resolve')} artworkUri={show ? showArtwork(show) : undefined}><ShowIdentityContext identity={show ? identities.get(show.id) : undefined} />{session.engineAvailable ? null : <Badge label={t('preflight.engineUnavailable')} tone="warning" />}</ScreenIdentity><OperationStatus />
    {session.phase === 'fault' ? <Surface><AppText>{t('common.errorHelp')}</AppText><Button label={t('common.diagnostics')} expanded={diagnostics} onPress={() => setDiagnostics(!diagnostics)} />{diagnostics ? <AppText selectable>{session.detail}</AppText> : null}</Surface> : null}
    {/* The choice sits beside Arm show, so answering the question never leaves only the start-over button in view. */}
    {savedPlace && session.phase !== 'fault' ? <StatusBanner tone="warning" title={t('checkpoint.title')} body={t('checkpoint.body')} /> : null}
    {automatic && !automatic.ok ? <StatusBanner tone="warning" title={t('edge.preflight.autoFail', { count: automatic.issues.length })}><Disclosure title={t('common.diagnostics')}><AppText selectable tone="caption">{automatic.issues.map((issue) => issue.message).join('\n')}</AppText></Disclosure></StatusBanner> : null}
    <ControllerPreparationFallback purpose="performance" disabled={!canPrepare} hint={armHelp} onPrepared={() => { if (mounted.current) { router.dismissAll(); router.replace('/run') } }} />
    {/* The one thing only the performer knows. Once it is answered, the question and its help step aside. */}
    <Surface>{rehearsed ? null : <View style={uiStyles.row}><LeadIcon icon="shield" /><View style={uiStyles.grow}><AppText tone="label" accessibilityRole="header">{t('ready.question')}</AppText><AppText tone="caption" muted>{t('ready.questionHelp')}</AppText></View></View>}
      <CheckRow label={t('ready.yes')} hint={t('ready.remembered')} checked={rehearsed} disabled={checksDisabled || !set?.cueOrder.length} onPress={() => setRehearsed(!rehearsed)} />
      {automatic?.ok ? <View accessible accessibilityRole="text" accessibilityLabel={t('edge.preflight.autoPass')} style={styles.passRow}><View accessible={false} style={styles.passMark}><AppIcon name="check" small tint={colors.success} /></View><AppText muted style={uiStyles.grow}>{t('edge.preflight.autoPass')}</AppText></View> : null}</Surface>
    <BackgroundReliabilityPanel compact />
    {/* Silent mode does not mute show music, so the volume reminder is never behind a tap. */}
    <SectionCard icon="music" title={t('use.audio.title')} caption={t('use.audio.media')}><QuietModeControl /></SectionCard>
    <Disclosure title={t('preflight.recommended')}><Surface>{recommendedChecks.map(renderCheck)}</Surface>
      <AppText tone="label">{t('quiet.limits')}</AppText><AppText tone="caption" muted>{t('use.audio.dnd')}</AppText>{Platform.OS === 'android' ? <AppText tone="caption" muted>{t('quiet.forceStop')}</AppText> : null}
      {session.engineAvailable && session.phase !== 'fault' && automatic?.ok !== false ? <Badge label={t('preflight.engine')} tone="success" /> : null}</Disclosure>
  </AppShell>
}

export { RunScreen } from './run-screen'
export { RecoveryScreen } from './songs-screen'

export const languageNames = { en: 'English', he: 'עברית', es: 'Español', fr: 'Français', de: 'Deutsch', it: 'Italiano', pt: 'Português', ru: 'Русский', ja: '日本語', ar: 'العربية' } as const
export function LanguagePicker() {
  const { library, libraryState, runTask, busy } = useApp()
  return <View style={uiStyles.wrap}>{(Object.keys(languageNames) as (keyof typeof languageNames)[]).map((locale) => <ChoiceChip key={locale} label={languageNames[locale]} accessibilityLanguage={locale} disabled={busy || libraryState.status !== 'ready'} selected={libraryState.settings.locale === locale} onPress={() => { void runTask(() => library.updateSettings({ locale })) }} />)}</View>
}
function ThemeTile({ theme, selected, stacked, unavailable, onPress, onTextLayout }: { theme: 'darkBlue' | 'purpleNight' | 'cobra'; selected: boolean; stacked: boolean; unavailable: boolean; onPress: () => void; onTextLayout: ((event: NativeSyntheticEvent<TextLayoutEventData>) => void) | undefined }) {
  const { t } = useI18n(); const palette = themeColors[theme]; const { focused, focusHandlers } = useFocusRing()
  return <Pressable accessibilityRole="button" accessibilityLabel={t(`theme.${theme}`)} accessibilityState={{ selected, disabled: unavailable }} disabled={unavailable} onPress={onPress} {...focusHandlers} style={({ pressed }) => [styles.themeOption, { flex: stacked ? undefined : 1, minWidth: size.control, backgroundColor: palette.canvas, borderColor: selected ? palette.accent : palette.border, opacity: unavailable ? opacity.disabled : 1 }, pressed && { backgroundColor: palette.surfaceRaised }, focused && uiStyles.focusRing]}><View accessible={false} style={{ height: size.controlLarge, backgroundColor: palette.surface, padding: space.xs, borderRadius: radius.sm, justifyContent: 'space-between' }}><View style={{ width: '70%', height: space.xxs, borderRadius: radius.round, backgroundColor: palette.textMuted }} /><View style={{ width: '45%', height: space.xxs, borderRadius: radius.round, backgroundColor: palette.border }} /><View style={{ height: space.sm, borderRadius: radius.sm, backgroundColor: palette.accent }} /></View><AppText tone="caption" onTextLayout={onTextLayout} style={{ color: selected ? palette.text : palette.textMuted, width: '100%', alignSelf: 'stretch', lineHeight: undefined }}>{t(`theme.${theme}`)}</AppText></Pressable>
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
  return <Disclosure title={t('command.PANIC_FADE')} leading={<LeadIcon icon="stop" />} summary={`${t('run.fade', { seconds: seconds(valueMs) })} · ${show.name}`}><Surface><ValueSlider label={t('editor.fadeOut')} value={valueMs / 1000} min={0} max={30} step={0.1} disabled={libraryState.status !== 'ready'} formatValue={(value) => `${seconds(value * 1000)} s`} onChange={(value) => setDraft(Math.round(value * 1000))} /></Surface></Disclosure>
}
export function SettingsScreen({ promotion, commerceControls }: SettingsScreenProps = {}) {
  const { t } = useI18n(); const router = useRouter(); const { libraryState, show, busy } = useApp()
  const [section, setSection] = useState<'appearance' | 'backup' | 'more'>('appearance')
  return <AppShell current="/more" navigationRoute="/settings" footer={promotion}><SectionHeader title={t('settings.title')} subtitle={t('settings.subtitle')} /><OperationStatus /><Segments options={[{ value: 'appearance', label: t('settings.appearance') }, { value: 'backup', label: t('settings.backup') }, { value: 'more', label: t('use.settings.tools') }]} selected={section} onChange={setSection} disabled={busy} />
    {section === 'appearance' ? <><SectionCard icon="contrast" title={t('settings.appearance')}><ThemePicker /></SectionCard><Disclosure title={t('settings.language')} summary={languageNames[libraryState.settings.locale]} leading={<LeadIcon icon="globe" />}><Surface><LanguagePicker /></Surface></Disclosure></> : null}
    <View style={section === 'backup' ? undefined : { display: 'none' }} accessibilityElementsHidden={section !== 'backup'} importantForAccessibility={section === 'backup' ? 'auto' : 'no-hide-descendants'}><BackupPanel /></View>
    {section === 'more' ? <><SectionCard icon="moon" title={t('use.audio.title')}><QuietModeControl /></SectionCard><BackgroundReliabilityPanel /></> : null}
    {section === 'more' ? <>{show ? <PanicFadeSetting key={show.id} show={show} /> : null}<SectionCard title={t('setup.optional')}><TaskRow icon="remote" label={t('controllers.title')} onPress={() => router.push('/controllers' as never)} /><TaskRow icon="key" label={t('ai.keys')} onPress={() => router.push('/provider-keys' as never)} /><TaskRow icon="display" label={t('visual.title')} onPress={() => router.push('/audience-display' as never)} /><TaskRow icon="help" label={t('help.title')} onPress={() => router.push('/help' as never)} /></SectionCard>{commerceControls}</> : null}
  </AppShell>
}
/** One press from here to an empty playlist. The show gets an ordinary name that can be changed later. */
export function OnboardingScreen() {
  const { t } = useI18n(); const router = useRouter(); const mounted = useMounted(); const { library, runTask, busy, libraryState } = useApp(); const entering = useRef(false)
  const unavailable = busy || libraryState.status !== 'ready'
  const enter = (withShow: boolean) => {
    if (entering.current) return
    entering.current = true
    void runTask(async () => {
      // Shows that are already here, or a first show made before a failed save, are never joined by an extra one.
      const first = withShow && !library.getSnapshot().shows.length
      if (first) await library.createShow(t('library.newShowName'), t('library.newPlaylistName'))
      await library.updateSettings({ onboardingCompleted: true })
      if (mounted.current) router.replace(first ? '/builder' : '/')
    }, { silent: true }).finally(() => { entering.current = false })
  }
  return <AppShell current="/" hideNavigation actionBar={<Button label={t('onboarding.finish')} variant="primary" disabled={unavailable} onPress={() => enter(true)} />}><StudioMasthead /><StudioWelcome title={t('onboarding.title')} body={t('onboarding.body')} /><OperationStatus /><View><Disclosure title={t('settings.language')} summary={languageNames[libraryState.settings.locale]} initiallyOpen={phoneLocale() === null} leading={<LeadIcon icon="globe" />}><LanguagePicker /></Disclosure>{libraryState.shows.length ? null : <TaskRow icon="folder" label={t('playlist.haveBackup')} disabled={unavailable} onPress={() => enter(false)} />}</View></AppShell>
}
export { HelpScreen } from './help-screen'
export function MoreScreen() {
  const router = useRouter(); const { t } = useI18n(); const colors = useThemeColors()
  return <AppShell current="/more"><SectionHeader title={t('refine.backstage')} subtitle={t('workflow.moreHelp')} />
    <SectionLabel title={t('more.showTools')} /><ToolGrid items={[
      { id: 'rehearsal', title: t('nav.rehearsal'), icon: 'rehearse', onPress: () => router.push('/rehearsal') },
      { id: 'controllers', title: t('more.controllers'), icon: 'remote', onPress: () => router.push('/controllers') },
      { id: 'visuals', title: t('visual.title'), icon: 'display', onPress: () => router.push('/audience-display' as never) },
      { id: 'voice', title: t('voice.title'), icon: 'mic', onPress: () => router.push('/voice' as never) },
    ]} />
    <SectionLabel title={t('more.music')} /><ToolGrid items={[
      { id: 'find', title: t('finder.title'), icon: 'music', onPress: () => router.push('/find-music' as never) },
      { id: 'downloads', title: t('download.history'), icon: 'download', onPress: () => router.push('/downloads' as never) },
      { id: 'assistant', title: t('ai.title'), icon: 'sparkle', onPress: () => router.push('/assistant' as never) },
      { id: 'music', title: t('music.title'), icon: 'waveform', onPress: () => router.push('/music' as never) },
    ]} />
    <View style={[styles.moreRows, { borderTopColor: colors.borderSubtle }]}><TaskRow icon="sliders" label={t('more.settings')} onPress={() => router.push('/settings' as never)} /><TaskRow icon="help" label={t('help.title')} onPress={() => router.push('/help' as never)} /></View>
  </AppShell>
}
const styles = StyleSheet.create({
  passRow: { minHeight: size.control, flexDirection: 'row', alignItems: 'center', gap: space.sm }, passMark: { width: size.icon, alignItems: 'center' },
  moreRows: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.xs },
  checkMark: { width: size.icon, height: size.icon, borderRadius: radius.round, borderWidth: size.iconStroke, alignItems: 'center', justifyContent: 'center' },
  centered: { textAlign: 'center' },
  themeOption: { minHeight: size.controlLarge, borderWidth: size.iconStroke, borderRadius: radius.lg, borderCurve: 'continuous', padding: space.sm, gap: space.sm },
  checkRow: { minHeight: size.controlLarge, borderRadius: radius.md, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: -space.xs, paddingHorizontal: space.xs, paddingVertical: space.xs },
})
