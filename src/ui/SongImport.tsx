import { useRef, useState } from 'react'
import { View } from 'react-native'
import type { PickedMedia } from '../storage/contracts'
import type { SongImportFailure, SongImportOptions, SongImportResult } from '../library/types'
import { useI18n } from '../i18n'
import { useApp } from './AppProvider'
import { operationErrorKey, type TaskMessage } from './feedback'
import { useMounted } from './navigation'
import { AppText, Button, StatusBanner, uiStyles } from './primitives'
import { useSimpleMode } from './simple-mode'

/** The key on the welcome page says "Add songs", so the playlist it leads to opens the phone's files by itself, once. */
let asked = false
export const askForSongs = () => { asked = true }
export const takeSongsAsk = () => { const was = asked; asked = false; return was }

export interface SongImportProgress { readonly done: number; readonly total: number }

/**
 * "Added 01 Walk-in music" for one song, "Added 10 songs" for several, nothing when none was added.
 * In simple mode the rows have no keys of their own, so the first list says once what a tap and a hold do.
 */
export function importNotice(result: unknown, simple = false): TaskMessage | null {
  const added = (result as SongImportResult | null)?.added ?? []
  return added.length === 1 ? { message: 'import.added', values: { name: added[0]! } } : added.length ? { message: simple ? 'simple.added' : 'import.addedCount', values: { count: added.length } } : null
}

/** One import for one playlist: its progress line, the files that failed, and a retry of only those files. */
export function useSongImport(target: { readonly showId: string; readonly setId: string } | null, song?: SongImportOptions) {
  const { library, runTask } = useApp(); const mounted = useMounted(); const simple = useSimpleMode()
  const [progress, setProgress] = useState<SongImportProgress | null>(null); const [failures, setFailures] = useState<readonly SongImportFailure[]>([])
  const operation = useRef<AbortController | null>(null)
  const start = (picked?: readonly PickedMedia[]) => {
    if (!target || operation.current) return
    const { showId, setId } = target
    // The stored Retry runs this same work again, so it must own a new cancellable operation each time.
    void runTask(async () => {
      if (operation.current) return null
      const controller = new AbortController(); operation.current = controller
      if (mounted.current) setFailures([])
      try {
        const result = await library.importSongs(showId, setId, { signal: controller.signal, ...(picked ? { picked } : {}), ...(song ? { song } : {}), onProgress: (value) => { if (mounted.current) setProgress(value) } })
        if (result && mounted.current) setFailures(result.failures)
        return result
      } finally { operation.current = null; if (mounted.current) setProgress(null) }
    }, { describe: (result) => importNotice(result, simple) })
  }
  return { start, cancel: () => operation.current?.abort(), progress, failures, retry: () => start(failures.map(({ file }) => file)), dismiss: () => setFailures([]) }
}

/** Progress for several songs, then every file that could not be added. */
export function SongImportStatus({ task }: { task: ReturnType<typeof useSongImport> }) {
  const { t } = useI18n(); const { busy } = useApp()
  if (task.progress && task.progress.total > 1) return <StatusBanner title={t('import.progress', { done: task.progress.done, total: task.progress.total })} loading><Button label={t('common.cancel')} onPress={task.cancel} /></StatusBanner>
  return <SongImportFailures failures={task.failures} disabled={busy} onRetry={task.retry} onDismiss={task.dismiss} />
}

export function SongImportFailures({ failures, disabled, onRetry, onDismiss }: { failures: readonly SongImportFailure[]; disabled: boolean; onRetry: () => void; onDismiss: () => void }) {
  const { t } = useI18n()
  if (!failures.length) return null
  return <StatusBanner title={t('import.failed', { count: failures.length })} tone="warning">
    <View style={uiStyles.gap}>{failures.map(({ file, reason }) => <View key={file.sourceUri}><AppText tone="label">{file.displayName}</AppText><AppText tone="caption" muted>{t(operationErrorKey(reason))}</AppText></View>)}</View>
    <View style={uiStyles.wrap}><Button label={t('common.retry')} disabled={disabled} onPress={onRetry} /><Button label={t('common.dismiss')} variant="ghost" onPress={onDismiss} /></View>
  </StatusBanner>
}
