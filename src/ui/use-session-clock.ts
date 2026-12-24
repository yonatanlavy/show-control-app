import { useSyncExternalStore } from 'react'
import type { ShowSessionState } from '../runtime'
import { useApp } from './AppProvider'

const still = () => () => undefined

/** The run with its moving place. Only for the small parts that draw a clock: everything else reads `session`. */
export function useSessionClock(): ShowSessionState {
  const { session, sessionClock } = useApp()
  return useSyncExternalStore(sessionClock?.subscribe ?? still, sessionClock?.get ?? (() => session))
}
