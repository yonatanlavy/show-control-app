import { createContext } from 'react'

/** False on a page that another one covers. What a page does by itself, without a press, waits until it is in sight again. */
export const InSightContext = createContext(true)
