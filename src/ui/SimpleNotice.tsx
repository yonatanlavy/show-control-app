import { View } from 'react-native'
import { useI18n } from '../i18n'
import { useApp } from './AppProvider'
import { Button, StatusBanner, uiStyles } from './primitives'
import { useSimpleMode } from './simple-mode'

/** Said once to someone who knew the app before it was simple, in front of what changed, with the way back beside it. */
export function SimpleNotice() {
  const { t } = useI18n(); const { library, libraryState, runTask, busy } = useApp(); const simple = useSimpleMode()
  if (!simple || libraryState.status !== 'ready' || libraryState.settings.simpleModeSeen) return null
  const answer = (simpleMode: boolean) => { void runTask(() => library.updateSettings({ simpleMode, simpleModeSeen: true }), { silent: true }) }
  return <StatusBanner title={t('simple.introTitle')} body={t('simple.introBody')}><View style={uiStyles.gap}>
    <Button label={t('simple.gotIt')} disabled={busy} onPress={() => answer(true)} /><Button label={t('simple.keepAll')} variant="ghost" disabled={busy} onPress={() => answer(false)} />
  </View></StatusBanner>
}
