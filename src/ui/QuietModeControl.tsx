import { useCallback, useEffect, useRef, useState } from 'react'
import { useFocusEffect } from 'expo-router'
import { AppState, Platform } from 'react-native'
import { useI18n, type MessageKey } from '../i18n'
import { BackgroundReliability } from '../platform/background-reliability'
import { readQuietMode, type QuietModeStatus } from '../platform/quiet-mode'
import { useApp } from './AppProvider'
import { AppText, Button, StatusBanner, SwitchRow } from './primitives'

/** Automatic Do Not Disturb for the performance. Android only; iOS gets honest setup help. */
export function QuietModeControl() {
  const { t } = useI18n()
  const { library, libraryState, runTask, busy, liveSession } = useApp()
  const [status, setStatus] = useState<QuietModeStatus | null>(null)
  const [checked, setChecked] = useState(false)
  const [openFailed, setOpenFailed] = useState(false)
  const mounted = useRef(true)
  const reading = useRef(0)
  const refresh = useCallback(async () => {
    const request = ++reading.current
    const next = await readQuietMode()
    if (mounted.current && reading.current === request) { setStatus(next); setChecked(true) }
  }, [])
  useEffect(() => {
    mounted.current = true
    // Opening a settings page proves nothing. Read again whenever the performer comes back.
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') void refresh() })
    return () => { mounted.current = false; subscription.remove() }
  }, [refresh])
  useFocusEffect(useCallback(() => { void refresh() }, [refresh]))
  const openSettings = async () => {
    setOpenFailed(false)
    const opened = await BackgroundReliability.openSettings('quietMode').then((result) => result.opened, () => false)
    if (mounted.current && !opened) setOpenFailed(true)
  }

  if (Platform.OS !== 'android') return <AppText tone="caption" muted>{t('quiet.ios')}</AppText>
  if (status && !status.supported) return <AppText tone="caption" muted>{t('quiet.unsupported')}</AppText>
  const enabled = libraryState.settings.quietMode
  const repair: MessageKey | null = !enabled || !status ? null : !status.accessGranted ? 'quiet.access' : status.ruleEnabled === false ? 'quiet.disabled' : null
  return <>
    <SwitchRow title={t('quiet.title')} body={t(enabled ? 'quiet.body' : 'quiet.off')} value={enabled} disabled={busy || liveSession || libraryState.status !== 'ready'} onValueChange={(quietMode) => { void runTask(() => library.updateSettings({ quietMode }), { silent: true }) }} />
    {repair ? <StatusBanner title={t(repair)} tone="warning"><Button label={t(repair === 'quiet.access' ? 'quiet.allow' : 'quiet.open')} disabled={liveSession} onPress={() => { void openSettings() }} /></StatusBanner>
      : enabled && checked ? <AppText tone="caption" muted={status !== null} accessibilityLiveRegion="polite">{t(status ? 'quiet.ready' : 'quiet.unknown')}</AppText> : null}
    {openFailed ? <AppText tone="caption" accessibilityLiveRegion="polite">{t('background.actionFailed')}</AppText> : null}
  </>
}
