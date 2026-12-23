import { useEffect, useState } from 'react'
import { PanResponder, StyleSheet, useWindowDimensions, View } from 'react-native'
import { opacity, radius, size, space, useThemeColors } from '../design'
import { useI18n } from '../i18n'
import { AppText, IconButton } from './primitives'
import { useSessionStopwatch } from './SessionStopwatch'

function createDragController(initial: { x: number; y: number }, onMove: (position: { x: number; y: number }) => void) {
  let current = initial; let origin = current; let maxX = 0; let maxY = 0; let notify = onMove
  const move = (x: number, y: number) => { current = { x: Math.min(maxX, Math.max(0, x)), y: Math.min(maxY, Math.max(0, y)) }; notify(current) }
  return {
    responder: PanResponder.create({ onStartShouldSetPanResponder: () => true, onPanResponderGrant: () => { origin = current }, onPanResponderMove: (_, gesture) => move(origin.x + gesture.dx, origin.y + gesture.dy) }),
    // A docked panel only learns its limits; a floating one is brought back inside them.
    setBounds: (x: number, y: number, keepInside: boolean) => { maxX = Math.max(0, x); maxY = Math.max(0, y); if (keepInside) move(current.x, current.y) },
    sync: (position: { x: number; y: number }, nextNotify: typeof onMove) => { current = position; notify = nextNotify },
    moveBy: (x: number, y: number) => move(current.x + x, current.y + y),
  }
}

const stopwatchHeight = (compact: boolean) => compact ? size.control : size.control + space.xs * 2
/** The room its row takes on the deck. On a short screen it sits closer to the status, so the time left stays the biggest thing. */
export const stopwatchRoom = (compact: boolean) => stopwatchHeight(compact) - (compact ? space.xxs : 0)
const panelWidth = size.control * 3 + size.controlLarge * 2 + space.xs * 4

/**
 * UI-only stopwatch. Its clock never affects audio or scheduled commands.
 * One slim row: `dockTop` puts it in the place the deck keeps free for it, so it covers neither
 * the song nor its clock. Dragged by its time, it floats wherever it is left.
 */
export function FloatingStopwatch({ onHide, visible = true, availableWidth, availableHeight = size.runReadout + size.controlLarge, dockTop, dimmed = false, compact = false }: { onHide: () => void; visible?: boolean; availableWidth?: number; availableHeight?: number; dockTop?: number; dimmed?: boolean; compact?: boolean }) {
  const { t } = useI18n(); const colors = useThemeColors()
  const stopwatch = useSessionStopwatch(); const { running, elapsedMs, setVisible } = stopwatch
  const viewport = useWindowDimensions(); const room = availableWidth ?? Math.min(viewport.width, size.contentMax); const width = Math.min(panelWidth, room - space.md)
  const height = stopwatchHeight(compact); const docked = stopwatch.docked && dockTop !== undefined
  const x = docked ? (room - width) / 2 : stopwatch.position.x; const y = docked ? dockTop : stopwatch.position.y
  const [drag] = useState(() => createDragController({ x, y }, stopwatch.setPosition))
  useEffect(() => { drag.sync({ x, y }, stopwatch.setPosition) }, [drag, x, y, stopwatch.setPosition])
  useEffect(() => { drag.setBounds(room - width, availableHeight - height, !docked) }, [drag, room, width, availableHeight, height, docked])
  useEffect(() => setVisible(visible), [setVisible, visible])
  const seconds = Math.floor(elapsedMs / 1000); const clock = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
  return <View testID="stopwatch" style={[styles.timer, { width, height, left: x, top: y, backgroundColor: colors.surfaceRaised }, dimmed && styles.dimmed]}>
    <View {...drag.responder.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel={t('timer.title')} accessibilityValue={{ text: clock }} accessibilityHint={t('timer.drag')} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={(event) => drag.moveBy(0, event.nativeEvent.actionName === 'increment' ? space.lg : -space.lg)} style={styles.handle}><AppText tone="time" maxFontSizeMultiplier={1} numberOfLines={1} adjustsFontSizeToFit>{clock}</AppText></View>
    <IconButton icon={running ? 'pause' : 'play'} emphasis label={running ? t('timer.pause') : t('timer.start')} onPress={running ? stopwatch.pause : stopwatch.start} />
    <IconButton icon="rehearse" label={t('timer.reset')} onPress={stopwatch.reset} />
    <IconButton icon="close" label={t('timer.hide')} onPress={() => { stopwatch.setVisible(false); onHide() }} />
  </View>
}
const styles = StyleSheet.create({
  timer: { position: 'absolute', zIndex: 1, borderRadius: radius.round, borderCurve: 'continuous', paddingHorizontal: space.xs, flexDirection: 'row', direction: 'ltr', alignItems: 'center' },
  // In a blackout the stopwatch steps back like the other routine tools.
  dimmed: { opacity: opacity.muted },
  handle: { flex: 1, minWidth: 0, height: size.control, alignItems: 'center', justifyContent: 'center' },
})
