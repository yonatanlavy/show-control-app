import { StyleSheet, View } from 'react-native'
import type { Cue, VisualAsset } from '../domain'
import { CoverTile } from './primitives'

/**
 * The cover of the song on stage. The cover of the song after it lies behind, loaded and unseen, so at GO the phone
 * only has to show it. Every song keeps its own tile, in the order of the show: none is loaded a second time.
 */
export function StageCover({ id, nextId, cues, order, assets, title, extent, small = false }: {
  id: string | undefined; nextId: string | undefined; cues: Readonly<Record<string, Pick<Cue, 'name'> & { readonly type: string; readonly artworkAssetId?: string | undefined }>>; order: readonly string[]
  assets: Readonly<Record<string, VisualAsset>> | undefined; /** While there is no song. */ title: string; extent?: number; small?: boolean
}) {
  const tile = (cueId: string | undefined) => {
    const cue = cueId ? cues[cueId] : undefined; const artwork = cue?.artworkAssetId ? assets?.[cue.artworkAssetId] : undefined
    return <CoverTile title={cue?.name ?? title} uri={artwork?.kind === 'image' ? artwork.localUri : undefined} small={small} {...(extent === undefined ? {} : { extent })} />
  }
  if (!id || !cues[id]) return tile(undefined)
  const shown = nextId && nextId !== id && cues[nextId] ? [id, nextId].sort((a, b) => order.indexOf(a) - order.indexOf(b)) : [id]
  return <View>{shown.map((cueId) => <View key={cueId} testID={cueId === id ? 'cover-now' : 'cover-next'} pointerEvents="none" style={cueId === id ? undefined : styles.unseen}>{tile(cueId)}</View>)}</View>
}

const styles = StyleSheet.create({ unseen: { position: 'absolute', top: 0, start: 0, opacity: 0 } })
