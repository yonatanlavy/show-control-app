import { useState } from 'react'
import { type GestureResponderEvent, useWindowDimensions } from 'react-native'
import { space } from '../design'

/** A finger that lands this close to a side edge may be starting the phone's own back swipe, so it acts when it lifts. */
const edge = space.xl
const finger = (event?: GestureResponderEvent) => String(event?.nativeEvent?.identifier ?? 0)

/** What a landing finger does. `false` means not yet: the same finger is asked once more when it lifts. */
export type TouchDownAct = () => boolean | void

/**
 * One touch, one act, at the moment the finger lands.
 *
 * The release of a touch that acted does nothing, and neither does sliding off the key and back.
 * A press without a touch (a screen reader, a keyboard, a switch) arrives as a plain press and acts as always.
 */
export function createTouchDown() {
  let touch: { id: string; event: unknown; acted: boolean } | null = null; let ending: ReturnType<typeof setTimeout> | null = null
  /** A pointer that is not a finger tells no touches, so there is no end to wait for either: each of its presses is a new one. */
  let fingers = false
  const settle = () => { if (ending) clearTimeout(ending); ending = null }
  return {
    /**
     * A new finger. A second one beside the finger that already acted adds nothing.
     * React Native tells the press before the touch it came from, the web tells the touch first. So the
     * touch that has just landed is known by its event, and is never taken for a new one.
     */
    start: (id: string, event: unknown, alone: boolean) => { fingers = true; if (event !== undefined && touch?.event === event) return; settle(); if (alone || touch?.id === id) touch = null },
    /** Without `act` the finger is only remembered, and acts when it lifts. */
    land: (id: string, event: unknown, act?: TouchDownAct) => { if (fingers && touch?.id === id) return; settle(); touch = { id, event, acted: false }; if (act) touch.acted = act() !== false },
    lift: (press: () => void, act: TouchDownAct) => { settle(); const landed = touch; touch = null; if (!landed) press(); else if (!landed.acted) act() },
    /** The release itself may be told right after this, so the touch is only forgotten a moment later. */
    end: (id: string) => { if (touch?.id !== id) return; settle(); ending = setTimeout(() => { touch = null; ending = null }, 0) },
  }
}

/** Press handlers for a key that acts on touch-down, or plain ones when `onTouchDown` is not given. */
export function useTouchDown(onPress: (() => void) | undefined, onTouchDown: TouchDownAct | undefined) {
  const [touch] = useState(createTouchDown); const { width } = useWindowDimensions()
  if (!onTouchDown || !onPress) return { onPress }
  return {
    onTouchStart: (event: GestureResponderEvent) => touch.start(finger(event), event?.nativeEvent, (event?.nativeEvent?.touches?.length ?? 1) <= 1),
    onPressIn: (event: GestureResponderEvent) => {
      const x = event?.nativeEvent?.pageX
      touch.land(finger(event), event?.nativeEvent, typeof x === 'number' && (x < edge || x > width - edge) ? undefined : onTouchDown)
    },
    onPress: () => touch.lift(onPress, onTouchDown),
    onTouchEnd: (event: GestureResponderEvent) => touch.end(finger(event)),
    onTouchCancel: (event: GestureResponderEvent) => touch.end(finger(event)),
  }
}
