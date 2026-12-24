import { useState } from 'react'
import { type GestureResponderEvent, useWindowDimensions } from 'react-native'
import { space } from '../design'

/** A finger that lands this close to a side edge may be starting the phone's own back swipe, so it acts when it lifts. */
const edge = space.xl
const finger = (event?: GestureResponderEvent) => String(event?.nativeEvent?.identifier ?? 0)

/**
 * One touch, one act, at the moment the finger lands.
 *
 * The release of that touch then does nothing, and neither does sliding off the key and back.
 * A press without a touch (a screen reader, a keyboard, a switch) arrives as a plain press and acts as always.
 */
export function createTouchDown() {
  let spent: string | null = null; let ending: ReturnType<typeof setTimeout> | null = null
  const settle = () => { if (ending) clearTimeout(ending); ending = null }
  return {
    /** A new finger. A second one beside the finger that already acted adds nothing. */
    start: (id: string, alone: boolean) => { settle(); if (alone || spent === id) spent = null },
    land: (id: string, act: () => void) => { if (spent === id) return; settle(); spent = id; act() },
    lift: (act: () => void) => { settle(); if (spent !== null) { spent = null; return } act() },
    /** The release itself is told right after this, so the touch is only forgotten a moment later. */
    end: (id: string) => { if (spent !== id) return; settle(); ending = setTimeout(() => { spent = null; ending = null }, 0) },
  }
}

/** Press handlers for a key that acts on touch-down, or plain ones when `onTouchDown` is not given. */
export function useTouchDown(onPress: (() => void) | undefined, onTouchDown: (() => void) | undefined) {
  const [touch] = useState(createTouchDown); const { width } = useWindowDimensions()
  if (!onTouchDown || !onPress) return { onPress }
  return {
    onTouchStart: (event: GestureResponderEvent) => touch.start(finger(event), (event?.nativeEvent?.touches?.length ?? 1) <= 1),
    onPressIn: (event: GestureResponderEvent) => {
      const x = event?.nativeEvent?.pageX
      if (typeof x === 'number' && (x < edge || x > width - edge)) return
      touch.land(finger(event), onTouchDown)
    },
    onPress: () => touch.lift(onPress),
    onTouchEnd: (event: GestureResponderEvent) => touch.end(finger(event)),
    onTouchCancel: (event: GestureResponderEvent) => touch.end(finger(event)),
  }
}
