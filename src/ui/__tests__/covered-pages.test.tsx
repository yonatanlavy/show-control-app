import { act, render } from '@testing-library/react-native'
import { useContext, useEffect } from 'react'
import { sampleShow } from '../../domain'
import { I18nProvider } from '../../i18n'
import { DEFAULT_LIBRARY_SETTINGS, type LibrarySnapshot } from '../../library/types'
import { AppProvider, StillWhileHidden, useApp } from '../AppProvider'
import { useTaskFeedback } from '../feedback'
import { InSightContext } from '../in-sight'

let mockInSight = true; let mockSnapshot: LibrarySnapshot; const mockListeners = new Set<() => void>()
jest.mock('expo-router', () => ({ useIsFocused: () => mockInSight }))
jest.mock('../../library', () => ({ createLibraryStore: () => ({ getSnapshot: () => mockSnapshot, subscribe: (listener: () => void) => { mockListeners.add(listener); return () => { mockListeners.delete(listener) } }, initialize: async () => undefined, clearError: () => undefined }) }))
jest.mock('../../audio', () => ({ ...jest.requireActual('../../audio'), resolveNativeAudioEngine: () => ({ available: false, reason: 'No native audio in this test' }) }))
jest.mock('../../../modules/show-audio', () => ({ __esModule: true, default: { availability: () => ({ available: false }) } }))
jest.mock('../../../modules/show-controller', () => ({ __esModule: true, default: { isAvailable: () => false } }))
jest.mock('../../../modules/show-voice', () => ({ VoiceNative: { getStatus: async () => ({ available: false }), subscribe: () => ({ remove: () => undefined }), disarm: async () => undefined } }))
jest.mock('../../music/downloads', () => ({ MusicDownloads: { recover: async () => undefined } }))

let drawn = 0; let told: boolean; let app: ReturnType<typeof useApp>; let live: ReturnType<typeof useApp>; let notice: ReturnType<typeof useTaskFeedback>
function Page() { const value = useApp(); const task = useTaskFeedback(); const inSight = useContext(InSightContext); useEffect(() => { drawn += 1; app = value; notice = task; told = inSight }); return null }
function Stage() { const value = useApp(); useEffect(() => { live = value }); return null }
const tree = () => <I18nProvider><AppProvider><StillWhileHidden><Page /></StillWhileHidden><Stage /></AppProvider></I18nProvider>
const save = (name: string) => act(() => { mockSnapshot = { ...mockSnapshot, shows: [{ ...sampleShow, name, revisionId: name }] }; mockListeners.forEach((listener) => listener()) })
beforeEach(() => { mockInSight = true; mockListeners.clear(); mockSnapshot = { status: 'ready', saving: false, shows: [sampleShow], selectedShowId: sampleShow.id, selectedSetId: sampleShow.sets[0]!.id, controllerProfiles: [], settings: DEFAULT_LIBRARY_SETTINGS } })

it('draws a page that another one covers only once it is in sight again, and then with everything that happened', async () => {
  const screen = render(tree()); await act(async () => undefined); save('First'); expect(app.show?.name).toBe('First')
  mockInSight = false; screen.rerender(tree()); expect(told).toBe(false); drawn = 0; save('Second'); save('Third')
  expect(drawn).toBe(0); expect(live.show?.name).toBe('Third'); expect(app.show?.name).toBe('First')
  mockInSight = true; screen.rerender(tree()); expect(app.show?.name).toBe('Third'); expect(app).toBe(live); expect(told).toBe(true)
})
it('hands every page the same notice while nothing in it changes, and its keys still act on the present', async () => {
  render(tree()); await act(async () => undefined); const first = notice; save('Other'); expect(notice).toBe(first)
  let tries = 0; const work = async () => { tries += 1; if (tries < 2) throw new Error('SOMETHING_FAILED') }
  await act(async () => { await app.runTask(work) }); expect(notice.failure?.detail).toBe('SOMETHING_FAILED')
  await act(async () => { notice.failure!.retry(); await Promise.resolve() }); expect(tries).toBe(2); expect(notice.failure).toBeNull()
  await act(async () => { tries = 0; await app.runTask(work) }); act(() => notice.failure!.dismiss!()); expect(notice.failure).toBeNull()
})
