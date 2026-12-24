import { Keyboard, type LayoutChangeEvent, View } from 'react-native'
import { useI18n } from '../i18n'
import { space } from '../design'
import { searchText } from '../library/names'
import { AppText, Field, IconButton, uiStyles } from './primitives'

/** A list asks for every song at every letter that is typed. What a name looks like to a search is worked out once. */
const prepared = new Map<string, string>(); const preparedLimit = 5000
function preparedText(value: string): string {
  let text = prepared.get(value)
  if (text === undefined) { text = searchText(value); if (prepared.size >= preparedLimit) prepared.clear(); prepared.set(value, text) }
  return text
}
export function collectionSearchMatches(query: string, ...values: (string | undefined)[]) {
  if (!query.trim()) return true
  const text = preparedText(values.join(' '))
  return preparedText(query).trim().split(/\s+/).every((word) => text.includes(word))
}

/** Shared preparation search; filtering never mutates the underlying collection. */
export function CollectionSearch({ value, onChange, label, resultCount, totalCount, onLayout, onClose, compact = false, maxLength = 256 }: {
  value: string; onChange: (value: string) => void; label: string
  resultCount: number; totalCount: number; onLayout?: (event: LayoutChangeEvent) => void; compact?: boolean; maxLength?: number
  /** The field was opened by a key and closes again: it starts with the keyboard, and its cross also puts it away. */
  onClose?: (() => void) | undefined
}) {
  const { t } = useI18n()
  return <View testID="collection-search" onLayout={onLayout} style={compact ? { gap: 0 } : { gap: space.xs }}>
    <View style={[uiStyles.row]}>
      <View style={uiStyles.grow}><Field label={label} value={value} onChange={onChange} maxLength={maxLength} disableFullscreenUI compact={compact} hideLabel icon="search" placeholder={label} returnKeyType="search" onSubmit={Keyboard.dismiss} autoFocus={onClose !== undefined} /></View>
      {value || onClose ? <IconButton label={t('use.library.clearSearch')} icon="close" onPress={onClose ?? (() => onChange(''))} /> : null}
    </View>
    {!compact && value.trim() ? <AppText tone="caption" muted accessibilityLiveRegion="polite">{t('use.library.results', { count: resultCount, total: totalCount })}</AppText> : null}
  </View>
}
