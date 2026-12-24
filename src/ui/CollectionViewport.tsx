import { memo, type ReactElement, type ReactNode, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Animated, type CellRendererProps, type GestureResponderEvent, Keyboard, KeyboardAvoidingView, Platform, SectionList, StyleSheet, View } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { radius, space, useThemeColors } from '../design'
import { KeyboardAvoidanceContext } from './keyboard-avoidance'
import { useReducedMotion } from './motion'
import { heldKey, type ListCell, ListCellContext, RowContext, type RowDrag, RowDragContext, useHeldRow, useRowDrag, useRowPlace } from './row-drag'

export interface CollectionSection<Item> {
  readonly key: string
  readonly data: readonly Item[]
  readonly heading?: ReactNode
  /** The heading follows the page title directly, so it needs no room of its own above it. */
  readonly compact?: boolean
}

/** Starts carrying this row. Undefined while it has to stay where it is. */
export type HoldRow = ((event: GestureResponderEvent) => void) | undefined
type RenderRow<Item> = (item: Item, index: number, sectionKey: string, hold: HoldRow) => ReactElement | null
type RenderBelow<Item> = (item: Item, index: number, sectionKey: string) => ReactElement | null

/** A row this close to the top is in sight already. */
const openingRows = 5
/** Enough for a long show in one go, and still a quick first page for a playlist of a thousand. */
const openingLimit = 80

/** The number of a row, true at every moment, also while another row is carried past it. */
export function RowPlace({ index, children }: { index: number; children: (index: number) => ReactElement }) { return children(useRowPlace(index)) }

/**
 * Read-only and preparation lists. Rows are windowed; native transport stays elsewhere.
 * `onMove` lets a held row be carried to another place in its own section. It is asked once, when the finger lifts
 * over a new place, and answers whether the list takes that order over at once; anything else puts the row back.
 */
export function CollectionViewport<Item>({ sections, renderItem: drawItem, renderBelow: drawBelow, drawnFrom, onMove, movable = true, keyExtractor, header, footer, resetKey, scopeKey, getResetOffset, startAt, stickyHeaders = false, compactHeadings = false }: {
  sections: readonly CollectionSection<Item>[]
  renderItem: RenderRow<Item>
  /** The line between this row and the next. It reaches up into the row's own padding, so it stays a full target in little room. */
  renderBelow?: RenderBelow<Item>
  /** All that the rows are drawn from. While none of it changes, a row stays as it is, whatever else happens on the page. */
  drawnFrom?: readonly unknown[]
  onMove?: (sectionKey: string, from: number, to: number) => boolean
  movable?: boolean
  keyExtractor: (item: Item, index: number) => string
  header: ReactElement
  footer: ReactElement
  resetKey: string
  scopeKey: string
  getResetOffset?: () => number
  /** The key of the row of the first section that the list opens on, with the rows before it in sight. */
  startAt?: string | undefined
  stickyHeaders?: boolean
  compactHeadings?: boolean
}) {
  const list = useRef<SectionList<Item, CollectionSection<Item>>>(null)
  const previousReset = useRef({ resetKey, scopeKey })
  const viewportHeight = useRef<number | null>(null)
  const insets = useContext(SafeAreaInsetsContext)
  const keyboardManagedByShell = useContext(KeyboardAvoidanceContext)
  const colors = useThemeColors()
  const drag = useRowDrag(); const reducedMotion = useReducedMotion(); const held = useHeldRow(drag)
  const carries = onMove !== undefined
  const [kept, setKept] = useState({ drawnFrom, renderItem: drawItem, renderBelow: drawBelow })
  const same = drawnFrom !== undefined && kept.drawnFrom?.length === drawnFrom.length && drawnFrom.every((part, index) => Object.is(part, kept.drawnFrom![index]))
  if (drawnFrom && !same) setKept({ drawnFrom, renderItem: drawItem, renderBelow: drawBelow })
  const { renderItem, renderBelow } = same ? kept : { renderItem: drawItem, renderBelow: drawBelow }
  // Decided once: a list that is already open never jumps because another row became the current one.
  const [opening] = useState(() => startAt === undefined ? -1 : sections[0]?.data.findIndex((item, index) => keyExtractor(item, index) === startAt) ?? -1)
  const opened = useRef(opening < openingRows)
  const open = () => {
    if (opened.current) return
    opened.current = true
    // The heading takes the first place of the section, so a row stands one further.
    list.current?.scrollToLocation({ sectionIndex: 0, itemIndex: opening + 1, viewPosition: 0.35, animated: false })
  }
  const scroll = useCallback((requested: number) => {
    const y = Number.isFinite(requested) ? Math.max(0, requested) : 0
    list.current?.getScrollResponder()?.scrollTo({ x: 0, y, animated: false })
  }, [])
  useEffect(() => {
    if (previousReset.current.resetKey === resetKey && previousReset.current.scopeKey === scopeKey) return
    const scopeChanged = previousReset.current.scopeKey !== scopeKey
    previousReset.current = { resetKey, scopeKey }
    // Query edits keep the search field/results above the keyboard. Changing
    // the show/playlist starts at its heading instead. Native offsets use dp.
    const requested = scopeChanged ? 0 : getResetOffset?.() ?? 0
    scroll(requested)
  }, [getResetOffset, resetKey, scopeKey, scroll])
  useEffect(() => { drag.configure(scroll, reducedMotion) }, [drag, scroll, reducedMotion])
  // Before the new rows are painted, so a row that was set down never shows in two places.
  useLayoutEffect(() => { if (onMove) drag.sync({ sections: sections.map((section) => ({ key: section.key, ids: section.data.map(keyExtractor) })), movable, onMove }) })
  const carried = held === null ? null : sections.flatMap((section) => section.data.map((item, index) => ({ section: section.key, item, index }))).find(({ section, item, index }) => heldKey(section, keyExtractor(item, index)) === held) ?? null
  const listed = <SectionList<Item, CollectionSection<Item>> ref={list} testID="collection-viewport" style={[styles.viewport, styles.bleed]}
    onLayout={(event) => {
      const height = event.nativeEvent.layout.height
      const previous = viewportHeight.current; viewportHeight.current = height; drag.window(height)
      // A fast first query can precede Android's keyboard resize. Retry only
      // after that smaller viewport exists, not after ordinary feedback changes.
      if (height > 0 && previous !== null && height < previous && Keyboard.isVisible() && resetKey.trim() && getResetOffset) scroll(getResetOffset())
    }}
    sections={sections} keyExtractor={keyExtractor} stickySectionHeadersEnabled={stickyHeaders}
    initialNumToRender={Math.max(8, Math.min(opening + openingRows, openingLimit))} maxToRenderPerBatch={8} windowSize={7} removeClippedSubviews={false}
    keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
    // Far down a very long playlist the rows are not measured yet: go near first, then exactly there.
    onScrollToIndexFailed={({ index, averageItemLength }) => { scroll(index * averageItemLength); setTimeout(() => { list.current?.scrollToLocation({ sectionIndex: 0, itemIndex: index, viewPosition: 0.35, animated: false }) }, 50) }}
    {...(carries ? {} : { onContentSizeChange: open })}
    {...(carries ? { CellRendererComponent: ListCellView, scrollEnabled: held === null, onScroll: (event) => drag.scrolled(event.nativeEvent.contentOffset.y), onContentSizeChange: (_width, height) => { drag.length(height); open() } } : {})}
    contentContainerStyle={styles.content} ListHeaderComponent={header} ListFooterComponent={footer}
    renderSectionHeader={({ section }) => section.heading ? <View style={[styles.heading, (compactHeadings || section.compact) && styles.compactHeading, stickyHeaders && { backgroundColor: colors.canvas }]}>{section.heading}</View> : null}
    renderItem={({ item, index, section }) => carries
      ? <MovableRow item={item} index={index} section={section.key} id={keyExtractor(item, index)} hidden={held === heldKey(section.key, keyExtractor(item, index))} movable={movable && section.data.length > 1} renderItem={renderItem as RenderRow<unknown>} renderBelow={renderBelow as RenderBelow<unknown> | undefined} />
      : <View style={{ backgroundColor: colors.canvas }}>{renderItem(item, index, section.key, undefined)}</View>}
  />
  return <KeyboardAvoidingView enabled={!keyboardManagedByShell} style={styles.viewport} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={insets?.top ?? 0} {...(carries ? drag.handlers : {})}>
    {carries ? <RowDragContext.Provider value={drag}>{listed}{carried ? <CarriedRow drag={drag} section={carried.section}>{renderItem(carried.item, carried.index, carried.section, undefined)}</CarriedRow> : null}</RowDragContext.Provider> : listed}
  </KeyboardAvoidingView>
}

/** The cell knows where it lies in the list, and the list keeps the cell that has its focus. A carried row needs both. */
function ListCellView({ children, item: _item, cellKey: _cellKey, index: _index, onLayout, onFocusCapture, ...props }: CellRendererProps<unknown>) {
  const cell = useRef<ListCell>({ top: Number.NaN, keep: () => undefined })
  useEffect(() => { cell.current.keep = () => onFocusCapture?.({} as Parameters<NonNullable<typeof onFocusCapture>>[0]) }, [onFocusCapture])
  return <ListCellContext.Provider value={cell}><View {...props} {...(onFocusCapture ? { onFocusCapture } : {})} onLayout={(event) => { cell.current.top = event.nativeEvent.layout.y; onLayout?.(event) }}>{children}</View></ListCellContext.Provider>
}

/** Memoised: while one row is carried, the others only move. */
const MovableRow = memo(function MovableRow({ item, index, section, id, hidden, movable, renderItem, renderBelow }: { item: unknown; index: number; section: string; id: string; hidden: boolean; movable: boolean; renderItem: RenderRow<unknown>; renderBelow: RenderBelow<unknown> | undefined }) {
  const colors = useThemeColors(); const drag = useContext(RowDragContext)!; const cell = useContext(ListCellContext)
  const hold = useCallback((event: GestureResponderEvent) => drag.lift(section, id, cell, event), [cell, drag, id, section])
  const row = useMemo(() => ({ section, copy: false }), [section])
  const below = renderBelow?.(item, index, section) ?? null
  return <RowContext.Provider value={row}><Animated.View testID={'row-' + heldKey(section, id)} style={[{ backgroundColor: colors.canvas, transform: [{ translateY: drag.shiftOf(section, id) }] }, hidden && styles.hidden]}>
    <View onLayout={(event) => drag.measure(section, id, { height: event.nativeEvent.layout.height, ...(below ? {} : { gap: 0 }) })}>{renderItem(item, index, section, movable ? hold : undefined)}</View>
    {below ? <Animated.View onLayout={(event) => drag.measure(section, id, { gap: event.nativeEvent.layout.height - space.md })} style={[styles.below, { opacity: drag.lines }]}>{below}</Animated.View> : null}
  </Animated.View></RowContext.Provider>
})

/** The row in the air: the same row, filled like a pressed one, above the list and out of reach for touch and speech. */
function CarriedRow({ drag, section, children }: { drag: RowDrag; section: string; children: ReactNode }) {
  const colors = useThemeColors(); const row = useMemo(() => ({ section, copy: true }), [section])
  return <Animated.View testID="carried-row" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.carried, { backgroundColor: colors.surfacePressed, transform: [{ translateY: drag.top }] }]}><RowContext.Provider value={row}>{children}</RowContext.Provider></Animated.View>
}

const styles = StyleSheet.create({
  viewport: { flex: 1, minHeight: 0 },
  // The list itself reaches the screen edges, so a pressed row's fill is never cut off at the page margin.
  bleed: { marginHorizontal: -space.gutter },
  content: { paddingBottom: space.xl, paddingHorizontal: space.gutter },
  heading: { paddingTop: space.xl, paddingBottom: space.xs },
  compactHeading: { paddingTop: space.xs },
  hidden: { opacity: 0 },
  below: { marginTop: -space.md },
  // As wide as a pressed row, so lifting it only changes who it belongs to.
  carried: { position: 'absolute', top: 0, start: -space.xs, end: -space.xs, paddingHorizontal: space.xs, borderRadius: radius.md, borderCurve: 'continuous' },
})
