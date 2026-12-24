import { createContext, type RefObject, useContext, useEffect, useState, useSyncExternalStore } from 'react'
import { Animated, AppState, BackHandler, Easing, type GestureResponderEvent, PanResponder } from 'react-native'
import { motion, space } from '../design'
import { haptics } from './haptics'
import { dropTravel, edgeSpeed, placeFor, placeWhile, rowExtents, rowSlot, rowTops, shiftFor, travelLimits, type RowExtent } from './reorder'

/** A list cell as the list itself laid it out, and the way to ask the list to keep it. */
export interface ListCell { top: number; keep: () => void }
interface Section { readonly key: string; readonly ids: readonly string[] }
interface Shape { readonly sections: readonly Section[]; readonly movable: boolean; readonly onMove: (sectionKey: string, from: number, to: number) => boolean }
interface Carried { readonly section: string; readonly id: string; readonly ids: readonly string[]; readonly from: number; readonly to: number }

const keyOf = (section: string, id: string) => section + ':' + id
const sameOrder = (a: readonly string[] | undefined, b: readonly string[] | null) => Boolean(a && b && a.length === b.length && a.every((id, index) => id === b[index]))
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
/** A page that gets shorter later than this does so for another reason, and the list stays where the performer left it. */
const noticeMs = 1000
const settle = Easing.bezier(0.2, 0.8, 0.2, 1)

/**
 * Holds one row in the air. The finger belongs to the list, not to the row, and a copy of the row follows it above
 * the list: so the list may recycle rows and run by itself underneath without dropping what is being carried.
 * Nothing is saved until the finger lifts over another place.
 */
function createRowDrag() {
  const top = new Animated.Value(0); const lines = new Animated.Value(1)
  const shifts = new Map<string, { readonly value: Animated.Value; target: number }>()
  const measured = new Map<string, RowExtent>(); const listeners = new Set<() => void>()
  let shape: Shape = { sections: [], movable: false, onMove: () => false }
  let phase: 'idle' | 'carrying' | 'settling' = 'idle'; let carried: Carried | null = null; let landing: readonly string[] | null = null
  let reduced = false; let touches = 0; let frame = 0; let lastFrame = 0; let running = false; let ran = 0; let unwatch = () => undefined as void
  let scrollTo = (offset: number) => { void offset }
  let offset = 0; let viewport = 0; let content = 0
  let startOffset = 0; let startTop = 0; let startY = 0; let moved = 0; let at = 0; let landed: { readonly end: number; readonly time: number } | null = null

  const notify = () => listeners.forEach((listener) => listener())
  const extents = (row: Carried) => rowExtents(row.ids.map((id) => keyOf(row.section, id)), measured)
  const glide = (value: Animated.Value, toValue: number, done?: () => void) => {
    if (reduced) { value.stopAnimation(); value.setValue(toValue); done?.(); return }
    Animated.timing(value, { toValue, duration: motion.short, easing: settle, useNativeDriver: true }).start(({ finished }) => { if (finished) done?.() })
  }
  const stepAside = () => {
    if (!carried) return
    const { section, ids, from, to } = carried; const slot = rowSlot(extents(carried), from)
    ids.forEach((id, index) => {
      const row = shifts.get(keyOf(section, id)); const target = phase === 'carrying' ? shiftFor(index, from, to, slot) : 0
      if (row && row.target !== target) { row.target = target; glide(row.value, target) }
    })
  }
  const standStill = () => shifts.forEach((row) => { if (row.target !== 0) { row.target = 0; row.value.stopAnimation(); row.value.setValue(0) } })
  const letGo = () => { cancelAnimationFrame(frame); running = false; unwatch(); unwatch = () => undefined }
  const finish = () => { if (phase === 'idle') return; letGo(); top.stopAnimation(); phase = 'idle'; carried = null; landing = null; standStill(); glide(lines, 1); notify() }

  const follow = () => {
    if (phase !== 'carrying' || !carried) return
    const rows = extents(carried); const { from } = carried; const height = rows[from]!.height; const scrolled = offset - startOffset
    const limits = travelLimits(rows, from)
    // The whole row stays in sight, unless it was lifted while half hidden.
    at = clamp(startTop + clamp(moved + scrolled, limits.min, limits.max) - scrolled, Math.min(0, startTop), Math.max(viewport - height, startTop))
    top.setValue(at)
    const to = placeFor(rows, from, at - startTop + scrolled)
    if (to !== carried.to) { carried = { ...carried, to }; stepAside(); notify() }
  }
  const run = (time: number) => {
    if (phase !== 'carrying' || !carried) return
    const seconds = lastFrame ? Math.min(32, Math.max(0, time - lastFrame)) / 1000 : 0; lastFrame = time
    const rows = extents(carried); const speed = edgeSpeed(at, at + rows[carried.from]!.height, viewport, moved, ran)
    const tops = rowTops(rows); const sectionTop = startTop + startOffset - tops[carried.from]!; const sectionBottom = sectionTop + tops.at(-1)! + rows.at(-1)!.height
    // It stops where the section ends, so a song is never carried on to the Hits or the footer.
    const least = Math.min(offset, Math.max(0, sectionTop - space.xl)); const most = Math.max(offset, Math.min(content, sectionBottom + space.xl) - viewport)
    const next = clamp(offset + speed * seconds, least, most)
    running = speed !== 0 && next !== offset; ran = running ? ran + seconds : 0
    if (running) { offset = next; scrollTo(next); follow() }
    frame = requestAnimationFrame(run)
  }
  const putDown = (place: number) => {
    if (!carried) return
    letGo(); phase = 'settling'
    const rows = extents(carried); const height = rows[carried.from]!.height
    const target = startTop + dropTravel(rows, carried.from, place) - (offset - startOffset)
    if (landing) landed = { end: target + offset + height, time: Date.now() }; else stepAside()
    notify()
    if (target + height < 0 || target > viewport) finish(); else glide(top, target, finish)
  }
  const cancel = () => { if (phase === 'carrying' && carried) { landing = null; putDown(carried.from) } }
  const drop = () => {
    if (phase !== 'carrying' || !carried) return
    const { section, ids, from, to } = carried
    if (from !== to) {
      const next = [...ids]; next.splice(to, 0, next.splice(from, 1)[0]!); landing = next
      if (!shape.onMove(section, from, to)) landing = null
    }
    putDown(landing ? to : from)
  }
  const lift = (section: string, id: string, cellRef: RefObject<ListCell> | null, event: GestureResponderEvent) => {
    const cell = cellRef?.current
    const ids = shape.sections.find((candidate) => candidate.key === section)?.ids ?? []; const from = ids.indexOf(id)
    const y = event.nativeEvent.pageY
    if (phase !== 'idle' || !shape.movable || touches > 1 || ids.length < 2 || from < 0 || !cell || !Number.isFinite(cell.top) || !Number.isFinite(y)) return
    // The list keeps the cell that has its attention. Without that, a long carry would recycle the touched row and iOS would lose the finger.
    cell.keep()
    phase = 'carrying'; carried = { section, id, ids, from, to: from }; landing = null
    startOffset = offset; startTop = cell.top - offset; startY = y; moved = 0; at = startTop; lastFrame = 0; ran = 0
    landed = null; top.stopAnimation(); top.setValue(startTop); glide(lines, 0)
    const app = AppState.addEventListener('change', (state) => { if (state !== 'active') finish() })
    const back = BackHandler.addEventListener('hardwareBackPress', () => { cancel(); return true })
    unwatch = () => { app.remove(); back.remove() }
    frame = requestAnimationFrame(run); notify(); haptics.selection()
  }
  const responder = PanResponder.create({
    onMoveShouldSetPanResponderCapture: () => phase === 'carrying',
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (event, gesture) => { if (gesture.numberActiveTouches > 1) { cancel(); return }; const y = event.nativeEvent.pageY; if (Number.isFinite(y)) { moved = y - startY; follow() } },
    onPanResponderRelease: drop, onPanResponderTerminate: cancel,
  })
  const count = (event: GestureResponderEvent) => { touches = event.nativeEvent.touches?.length ?? 0 }
  return {
    top, lines, lift, cancel, finish,
    handlers: {
      ...responder.panHandlers,
      onTouchStart: (event: GestureResponderEvent) => { count(event); if (touches > 1) cancel() },
      // A finger that lifts without ever moving never became the list's own, so its end is heard here.
      onTouchEnd: (event: GestureResponderEvent) => { count(event); drop() },
      onTouchCancel: (event: GestureResponderEvent) => { count(event); cancel() },
    },
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    /** The row in the air, by section and id. It is the same text until another row is lifted. */
    held: () => carried ? keyOf(carried.section, carried.id) : null,
    carrying: () => phase !== 'idle',
    carriedPlace: () => carried ? carried.to : 0,
    placeOf: (section: string, index: number) => phase === 'carrying' && carried?.section === section ? placeWhile(index, carried.from, carried.to) : index,
    shiftOf: (section: string, id: string) => {
      const key = keyOf(section, id); let row = shifts.get(key)
      if (!row) {
        const index = phase === 'carrying' && carried?.section === section ? carried.ids.indexOf(id) : -1
        const target = index >= 0 && carried ? shiftFor(index, carried.from, carried.to, rowSlot(extents(carried), carried.from)) : 0
        row = { value: new Animated.Value(target), target }; shifts.set(key, row)
      }
      return row.value
    },
    measure: (section: string, id: string, part: Partial<RowExtent>) => { const key = keyOf(section, id); measured.set(key, { height: 0, gap: 0, ...measured.get(key), ...part }) },
    window: (height: number) => {
      const hidden = landed && Date.now() - landed.time < noticeMs && height < viewport ? landed.end - offset - height : 0; viewport = height
      // The notice about the move takes room at the bottom, exactly where a song was often just set down. Keep that song in sight.
      if (hidden > 0) { landed = null; finish(); offset += hidden; scrollTo(offset) }
    },
    length: (height: number) => { content = height },
    scrolled: (next: number) => { if (running) return; offset = next; follow() },
    configure: (nextScroll: (offset: number) => void, nextReduced: boolean) => { scrollTo = nextScroll; reduced = nextReduced },
    /** What the list shows after a render. Any order that is not the one just asked for puts the row back. */
    sync: (next: Shape) => {
      shape = next
      if (phase === 'idle' || !carried) return
      const ids = next.sections.find((candidate) => candidate.key === carried!.section)?.ids
      if (sameOrder(ids, landing)) standStill()
      else if (!sameOrder(ids, carried.ids)) finish()
      else if (phase === 'carrying' && !next.movable) cancel()
    },
  }
}
export type RowDrag = ReturnType<typeof createRowDrag>

/** One drag for one list. It ends with the list: whatever is in the air when the screen goes is not saved. */
export function useRowDrag(): RowDrag {
  const [drag] = useState(createRowDrag)
  useEffect(() => () => drag.finish(), [drag])
  return drag
}
export const RowDragContext = createContext<RowDrag | null>(null)
export const ListCellContext = createContext<RefObject<ListCell> | null>(null)
/** The row a `RowPlace` belongs to. The copy that follows the finger counts where it would land. */
export const RowContext = createContext<{ readonly section: string; readonly copy: boolean }>({ section: '', copy: false })

const never = () => () => undefined
/** A row's place in the count right now, starting at 0, also while another song is carried past it. */
export function useRowPlace(index: number): number {
  const drag = useContext(RowDragContext); const { section, copy } = useContext(RowContext)
  const read = () => !drag ? index : copy ? drag.carriedPlace() : drag.placeOf(section, index)
  return useSyncExternalStore(drag ? drag.subscribe : never, read, read)
}
export function useHeldRow(drag: RowDrag): string | null { return useSyncExternalStore(drag.subscribe, drag.held, drag.held) }
export const heldKey = keyOf
