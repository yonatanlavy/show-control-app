import { act, renderHook } from '@testing-library/react-native'
import type { PropsWithChildren } from 'react'
import { InSightContext } from '../in-sight'
import { useWavesAhead } from '../waves-ahead'

const mockKept = new Set<string>(); let mockRoom = true; let mockCritical = false; const mockEnds: (() => void)[] = []
const mockWaveform = jest.fn((uri: string) => new Promise<readonly number[]>((resolve, reject) => { mockEnds.push(() => { if (uri.includes('broken')) reject(new Error('unreadable')); else { mockKept.add(uri); resolve([]) } }) }))
const mockApp = { library: { waveform: mockWaveform, waveKept: (uri: string) => mockKept.has(uri), roomForWaves: () => mockRoom }, busy: false, liveSession: false, previewState: null as object | null }
jest.mock('../AppProvider', () => ({ useApp: () => ({ ...mockApp }) }))
jest.mock('../../runtime/critical-session-gate', () => ({ isCriticalSessionActive: () => mockCritical }))
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms) }); const finish = () => act(async () => { mockEnds.shift()!(); await Promise.resolve() })
const asked = () => mockWaveform.mock.calls.map(([uri]) => uri)
beforeEach(() => { jest.useFakeTimers(); mockKept.clear(); mockEnds.length = 0; mockWaveform.mockClear(); mockRoom = true; mockCritical = false; Object.assign(mockApp, { busy: false, liveSession: false, previewState: null }) })
afterEach(() => jest.useRealTimers())

it('draws the waves of the page one at a time, only those that are missing, once nothing else happens', async () => {
  mockKept.add('b'); renderHook(() => useWavesAhead(['a', 'b', 'broken-1', 'c'])); await pass(1000); expect(asked()).toEqual([])
  await pass(600); expect(asked()).toEqual(['a']); await pass(5000); expect(asked()).toEqual(['a'])
  await finish(); await pass(400); expect(asked()).toEqual(['a', 'broken-1']); await finish(); await pass(400); expect(asked()).toEqual(['a', 'broken-1', 'c'])
  await finish(); await pass(60_000); expect(mockWaveform).toHaveBeenCalledTimes(3)
})
it.each(['busy', 'liveSession', 'previewState'] as const)('stops at once for %s, and goes on afterwards without asking for an unreadable file again', async (reason) => {
  const hook = renderHook(() => useWavesAhead(['broken-' + reason, 'a', 'b'])); await pass(1600); await finish(); await pass(100)
  Object.assign(mockApp, { [reason]: reason === 'previewState' ? {} : true }); hook.rerender({}); await pass(10_000); expect(asked()).toEqual(['broken-' + reason])
  Object.assign(mockApp, { [reason]: reason === 'previewState' ? null : false }); hook.rerender({}); await pass(1600); expect(asked()).toEqual(['broken-' + reason, 'a'])
})
it('waits while another page covers this one, which may play a song itself', async () => {
  let inSight = false; const wrapper = ({ children }: PropsWithChildren) => <InSightContext.Provider value={inSight}>{children}</InSightContext.Provider>
  const page = renderHook(() => useWavesAhead(['a']), { wrapper }); await pass(10_000); expect(asked()).toEqual([])
  inSight = true; page.rerender({}); await pass(1600); expect(asked()).toEqual(['a'])
})
it('leaves the phone alone during a show, without room, and once the page is closed', async () => {
  mockCritical = true; const show = renderHook(() => useWavesAhead(['a'])); await pass(5000); show.unmount(); mockCritical = false
  mockRoom = false; const full = renderHook(() => useWavesAhead(['a'])); await pass(5000); full.unmount(); mockRoom = true
  const closed = renderHook(() => useWavesAhead(['a', 'b'])); await pass(1600); closed.unmount(); await finish(); await pass(5000); expect(asked()).toEqual(['a'])
})
