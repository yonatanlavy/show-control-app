import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { font, opacity, radius, size, space, useThemeColors } from '../design'
import type { MixSong, Show, SongMix } from '../domain'
import { useI18n } from '../i18n'
import { useApp } from './AppProvider'
import { isolateName } from './CueTitle'
import { haptics } from './haptics'
import { blocksOf, rulerStep, settled, type Block } from './mix-lanes'
import { AppText, CoverTile, IconButton, uiStyles, useFocusRing } from './primitives'
import { listClock, tenthClock } from './timing'

const LANE = size.controlLarge; const GAP = space.xxs
/** As close as a finger can place something. */
const CLOSEST = 0.12
const BAR = space.xxs

/** The waves of these files, one after another, so the page never waits for them. */
function useWaves(uris: readonly string[]): ReadonlyMap<string, readonly number[]> {
  const { library } = useApp(); const [waves, setWaves] = useState<ReadonlyMap<string, readonly number[]>>(() => new Map()); const list = uris.join('\n')
  useEffect(() => {
    let active = true
    void (async () => {
      for (const uri of new Set(list.split('\n').filter(Boolean))) {
        const peaks = await library.waveform(uri).catch(() => null); if (!active) return
        if (peaks) setWaves((known) => known.get(uri) === peaks ? known : new Map(known).set(uri, peaks))
      }
    })()
    return () => { active = false }
  }, [library, list])
  return waves
}

const Wave = memo(function Wave({ peaks, from, to, width, tint }: { peaks: readonly number[]; from: number; to: number; width: number; tint: string }) {
  const count = Math.max(1, Math.min(160, Math.floor(width / BAR)))
  return <View pointerEvents="none" style={styles.wave}>{Array.from({ length: count }, (_, index) => {
    const first = Math.floor((from + (to - from) * index / count) * peaks.length); const last = Math.max(first + 1, Math.floor((from + (to - from) * (index + 1) / count) * peaks.length))
    let peak = 0; for (let at = first; at < last; at += 1) peak = Math.max(peak, peaks[at] ?? 0)
    return <View key={index} style={[styles.bar, { height: `${Math.max(4, Math.min(1, peak) * 100)}%`, backgroundColor: tint }]} />
  })}</View>
})

interface Drawn { readonly block: Block; readonly name: string; /** The drawn cover comes from the whole name. */ readonly art: string; readonly uri: string | undefined; readonly cover: string | undefined; readonly from: number; readonly to: number; readonly fadeInMs: number; readonly fadeOutMs: number }

/** One sound. The chosen one follows the finger; the others leave a swipe to the page. */
function Piece({ drawn, scale, selected, movable, disabled, wave, others, onPress, onMove, onHold }: { drawn: Drawn; scale: number; selected: boolean; movable: boolean; disabled: boolean; wave: readonly number[] | undefined; others: readonly Block[]; onPress: () => void; onMove: (startMs: number) => void; onHold: (held: boolean) => void }) {
  const { t, isRTL } = useI18n(); const colors = useThemeColors(); const { focused, focusHandlers } = useFocusRing()
  const [place, setPlace] = useState<number | null>(null); const { block } = drawn; const length = block.endMs - block.startMs
  const target = (dx: number) => settled(block.startMs + dx / scale, length, others, space.xs / scale)
  const slid = useRef(false); const latest = useRef({ target, onMove, onHold, onPress, start: block.startMs }); useEffect(() => { latest.current = { target, onMove, onHold, onPress, start: block.startMs } })
  const pan = useMemo(() => {
    const end = (dx: number | null) => { latest.current.onHold(false); setPlace(null); if (!dx) return; const next = latest.current.target(dx); if (next !== latest.current.start) { latest.current.onMove(next); haptics.selection() } }
    // eslint-disable-next-line react-hooks/refs -- read when a finger moves, never while drawing.
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_event, { dx, dy }) => Math.abs(dx) > space.xxs && Math.abs(dx) > Math.abs(dy), onMoveShouldSetPanResponderCapture: (_event, { dx, dy }) => Math.abs(dx) > space.xxs && Math.abs(dx) > Math.abs(dy),
      onPanResponderGrant: () => { slid.current = true; latest.current.onHold(true) },
      onPanResponderMove: (_event, { dx }) => setPlace(latest.current.target(dx)),
      onPanResponderTerminationRequest: () => false, onShouldBlockNativeResponder: () => true,
      onPanResponderRelease: (_event, { dx }) => end(dx), onPanResponderTerminate: () => end(null),
    })
  }, [])
  const startMs = place ?? block.startMs; const width = Math.max(space.sm, length * scale)
  const slides = selected && movable && !disabled; const cover = Math.min(LANE - space.md, width - space.md)
  const nudge = (step: number) => onMove(Math.max(0, block.startMs + step))
  const edge = (ms: number) => Math.min(width / 2, ms * scale)
  return <View {...(slides ? pan.panHandlers : {})} style={[styles.piece, { left: startMs * scale, top: block.lane * (LANE + GAP), width, zIndex: selected ? 1 : 0 }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${drawn.name}, ${t('mix.begins')} ${tenthClock(startMs)}, ${tenthClock(length)}`} accessibilityState={{ selected, disabled }} disabled={disabled} onPressIn={() => { slid.current = false }} onPress={() => { if (!slid.current) onPress() }} hitSlop={{ left: Math.max(0, (size.control - width) / 2), right: Math.max(0, (size.control - width) / 2) }} {...focusHandlers}
      {...(movable ? { accessibilityActions: [{ name: 'earlier', label: t('mix.earlier') }, { name: 'later', label: t('mix.later') }], onAccessibilityAction: (event) => nudge(event.nativeEvent.actionName === 'later' ? 100 : -100) } : {})}
      style={({ pressed }) => [styles.face, { backgroundColor: selected ? colors.accentSurface : colors.control, borderColor: selected ? colors.accent : colors.border }, pressed && { opacity: opacity.pressed }, focused && uiStyles.focusRing]}>
      {wave ? <Wave peaks={wave} from={drawn.from} to={drawn.to} width={width} tint={selected ? colors.accent : colors.borderStrong} /> : null}
      {drawn.fadeInMs > 0 ? <View pointerEvents="none" style={[styles.fade, { left: 0, width: edge(drawn.fadeInMs), backgroundColor: colors.canvas }]} /> : null}
      {drawn.fadeOutMs > 0 ? <View pointerEvents="none" style={[styles.fade, { right: 0, width: edge(drawn.fadeOutMs), backgroundColor: colors.canvas }]} /> : null}
      <View pointerEvents="none" style={styles.words}>{cover >= space.md ? <CoverTile title={drawn.art} uri={drawn.cover} extent={cover} /> : null}{width - cover >= size.coverRow + space.sm ? <View style={[styles.name, { backgroundColor: selected ? colors.accentSurface : colors.control }]}><AppText tone="caption" numberOfLines={1} maxFontSizeMultiplier={font.scale.goMax}>{place === null ? isolateName(drawn.name, isRTL) : tenthClock(place)}</AppText></View> : null}</View>
    </Pressable>
  </View>
}

/** Where the song that is being listened to is now. On its own, so that only this line moves. */
function Playhead({ scale, height, shown }: { scale: number; height: number; shown: boolean }) {
  const { previewPosition } = useApp(); const colors = useThemeColors(); const at = useSyncExternalStore(previewPosition.subscribe, previewPosition.get)
  return shown && at !== null ? <View pointerEvents="none" style={[styles.head, { left: at * scale, height, backgroundColor: colors.go }]} /> : null
}

/**
 * All sounds of a combined song to scale: longer is wider, and what is heard together lies under each other. Time runs from
 * left to right in every language, like on any player. `onMove` makes it a timeline whose sounds can be put anywhere.
 */
export function MixTimeline({ mix, show, selected, listening, disabled, title, onSelect, onMove }: { mix: SongMix; show: Pick<Show, 'media' | 'visualAssets'>; selected: string | null; /** The finished song is playing, so its place can be shown. */ listening: boolean; disabled: boolean; /** The name as it reads in the playlist. */ title: (song: MixSong) => string; onSelect: (id: string) => void; onMove?: (id: string, startMs: number) => void }) {
  const { t } = useI18n(); const colors = useThemeColors(); const [room, setRoom] = useState(0); const [zoom, setZoom] = useState(1); const [held, setHeld] = useState(false)
  const blocks = useMemo(() => blocksOf(mix, show.media), [mix, show.media]); const total = Math.max(1, ...blocks.map((block) => block.endMs)); const lanes = Math.max(...blocks.map((block) => block.lane)) + 1
  const drawn = mix.parts.map(({ song }, index): Drawn => {
    const asset = show.media[song.mediaAssetId]; const whole = Math.max(1, asset?.durationMs ?? 1); const join = mix.layout === 'row' ? mix.parts[index]!.join : undefined; const before = mix.layout === 'row' ? mix.parts[index - 1]?.join : undefined
    return { block: blocks[index]!, name: title(song), art: song.name, uri: asset?.localUri, cover: song.artworkAssetId ? show.visualAssets?.[song.artworkAssetId]?.localUri : undefined, from: song.trimInMs / whole, to: (song.trimOutMs ?? whole) / whole,
      fadeInMs: mix.layout === 'timeline' ? song.fadeInMs : before?.kind === 'crossfade' ? before.ms : before ? 0 : song.fadeInMs, fadeOutMs: mix.layout === 'timeline' ? song.fadeOutMs : join && join.kind !== 'cut' ? join.ms : join ? 0 : song.fadeOutMs }
  })
  const waves = useWaves(drawn.flatMap(({ uri }) => uri ?? []))
  // A little room behind the last sound, so there is somewhere to put the next one.
  const fit = room / (total * (onMove ? 1.12 : 1)); const scale = Math.min(Math.max(fit, CLOSEST), fit * zoom); const width = Math.max(room, total * scale * (onMove ? 1.12 : 1)); const step = rulerStep(scale, size.controlLarge)
  const height = lanes * (LANE + GAP)
  const picture = <View style={{ width }}>
    <View style={{ height }}>{room > 0 ? drawn.map((one) => <Piece key={one.block.id} drawn={one} scale={scale} selected={selected === one.block.id} movable={onMove !== undefined} disabled={disabled} wave={one.uri ? waves.get(one.uri) : undefined} others={blocks.filter((block) => block.id !== one.block.id)}
      onPress={() => onSelect(one.block.id)} onMove={(startMs) => onMove?.(one.block.id, startMs)} onHold={setHeld} />) : null}<Playhead scale={scale} height={height} shown={listening} /></View>
    <View style={styles.ruler} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{Array.from({ length: Math.min(400, Math.floor(width / scale / step) + 1) }, (_, index) => index * step * scale + size.control <= width + 1 || index === 0 ? <View key={index} style={[styles.tick, { left: index * step * scale, borderColor: colors.border }]}><AppText tone="caption" muted maxFontSizeMultiplier={font.scale.goMax} style={uiStyles.figures}>{step < 1000 ? tenthClock(index * step) : listClock(index * step)}</AppText></View> : null)}</View>
  </View>
  return <View style={styles.whole}>
    <View testID="mix-picture" onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>{onMove ? <ScrollView testID="mix-timeline" horizontal scrollEnabled={!held} showsHorizontalScrollIndicator={zoom > 1} keyboardShouldPersistTaps="handled">{picture}</ScrollView> : picture}</View>
    {onMove ? <View style={[uiStyles.row, styles.keys]}><IconButton label={t('mix.wider')} icon="minus" disabled={zoom <= 1} onPress={() => setZoom((value) => Math.max(1, value / 2))} /><IconButton label={t('mix.closer')} icon="plus" disabled={scale >= CLOSEST} onPress={() => setZoom((value) => value * 2)} /></View> : null}
  </View>
}

const styles = StyleSheet.create({
  // A picture of time, so it is never mirrored.
  whole: { direction: 'ltr', gap: space.xxs },
  piece: { position: 'absolute', height: LANE }, face: { flex: 1, borderRadius: radius.sm, borderCurve: 'continuous', borderWidth: size.iconStroke, overflow: 'hidden' },
  wave: { ...StyleSheet.absoluteFill, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xxs, opacity: opacity.muted }, bar: { width: size.iconStroke, borderRadius: radius.round },
  fade: { position: 'absolute', top: 0, bottom: 0, opacity: opacity.disabled },
  words: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.xs }, name: { flexShrink: 1, borderRadius: radius.sm, paddingHorizontal: space.xxs },
  head: { position: 'absolute', top: 0, width: size.iconStroke, zIndex: 2 },
  ruler: { height: font.lineHeight.caption, overflow: 'hidden' }, tick: { position: 'absolute', top: 0, bottom: 0, borderLeftWidth: StyleSheet.hairlineWidth, paddingLeft: space.xxs },
  keys: { justifyContent: 'flex-end', marginTop: -space.xxs },
})
