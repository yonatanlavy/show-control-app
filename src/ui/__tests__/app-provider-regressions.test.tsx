import { act, render } from '@testing-library/react-native'
import { useEffect } from 'react'
import { AppState, type AppStateStatus } from 'react-native'
import { sampleShow } from '../../domain'
import { I18nProvider } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS, type LibrarySnapshot } from '../../library/types'
import { AppProvider, useApp } from '../AppProvider'
import { useTaskFeedback } from '../feedback'

const mockRecover = jest.fn().mockResolvedValue(undefined)
let mockSnapshot: LibrarySnapshot
const mockLibraryListeners = new Set<() => void>()
const mockInitialize = jest.fn().mockResolvedValue(undefined)
const mockClearError = jest.fn(() => { if (mockSnapshot.status === 'ready' && mockSnapshot.error) { const { error: removed, ...snapshot } = mockSnapshot; void removed; mockSnapshot = snapshot; mockLibraryListeners.forEach((listener) => listener()) } })
jest.mock('../../library', () => ({ createLibraryStore: () => ({ getSnapshot: () => mockSnapshot, subscribe: (listener: () => void) => { mockLibraryListeners.add(listener); return () => { mockLibraryListeners.delete(listener) } }, initialize: () => mockInitialize(), clearError: () => mockClearError() }) }))
jest.mock('../../audio', () => ({ ...jest.requireActual('../../audio'), resolveNativeAudioEngine: () => ({ available: false, reason: 'No native audio in this test' }) }))
jest.mock('../../../modules/show-audio', () => ({ __esModule: true, default: { availability: () => ({ available: false }) } }))
jest.mock('../../../modules/show-controller', () => ({ __esModule: true, default: { isAvailable: () => false } }))
jest.mock('../../../modules/show-voice', () => ({ VoiceNative: { getStatus: async () => ({ available: false }), subscribe: () => ({ remove: () => undefined }), disarm: async () => undefined } }))
jest.mock('../../music/downloads', () => ({ MusicDownloads: { recover: (...args: unknown[]) => mockRecover(...args) } }))

let app: ReturnType<typeof useApp>
let feedback: ReturnType<typeof useTaskFeedback>
const listeners = new Set<(state: AppStateStatus) => void>()
function Probe() { const value = useApp(); const notices = useTaskFeedback(); useEffect(() => { app = value; feedback = notices }, [value, notices]); return null }
async function mount() { const screen = render(<I18nProvider><AppProvider><Probe /></AppProvider></I18nProvider>); await act(async () => undefined); mockRecover.mockClear(); mockInitialize.mockClear(); return screen }
function foreground() { listeners.forEach((listener) => listener('active')) }
beforeEach(() => {
  jest.clearAllMocks(); mockRecover.mockReset().mockResolvedValue(undefined); mockInitialize.mockReset().mockResolvedValue(undefined); listeners.clear()
  mockLibraryListeners.clear(); mockSnapshot = { status: 'ready', saving: false, shows: [sampleShow], selectedShowId: sampleShow.id, selectedSetId: sampleShow.sets[0]!.id, controllerProfiles: [], settings: DEFAULT_LIBRARY_SETTINGS }
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => { listeners.add(listener); return { remove: () => { listeners.delete(listener) } } })
})
afterEach(() => jest.restoreAllMocks())


it('shows a later background failure after the operator dismissed an earlier error', async () => {
  await mount()
  await act(async () => { expect(await app.runTask(async () => { throw new Error('IMPORT_FAILED: first') })).toBe(false) })
  expect(feedback.failure?.detail).toBe('IMPORT_FAILED: first')
  await act(async () => { feedback.failure!.dismiss!() })
  expect(feedback.failure).toBeNull()
  mockRecover.mockRejectedValueOnce(new Error('Download recovery unavailable'))
  await act(async () => foreground())
  expect(feedback.failure?.detail).toBe('Download recovery unavailable')
})

it('does not replay a dismissed failed task through Retry', async () => {
  await mount()
  const work = jest.fn(async () => { throw new Error('IMPORT_FAILED: first') })
  await act(async () => { await app.runTask(work) })
  await act(async () => { feedback.failure!.dismiss!() })
  await act(async () => { expect(await app.retryLastTask()).toBe(false) })
  expect(work).toHaveBeenCalledTimes(1)
})

it('keeps a live warning in place while a task asks to keep the current notice', async () => {
  await mount()
  await act(async () => { await app.runTask(async () => { throw new Error('ROUTE_CHANGE') }) })
  expect(feedback.failure?.detail).toBe('ROUTE_CHANGE')
  await act(async () => { expect(await app.runTask(async () => undefined, { silent: true }, true)).toBe(true) })
  expect(app.error).toBe('ROUTE_CHANGE')
})
