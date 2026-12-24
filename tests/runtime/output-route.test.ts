import { outputRoutes, type AudioEngine, type EngineEvent, type NativeRunState } from '../../src/audio'
import type { RunSnapshot } from '../../src/domain'
import { ShowSession } from '../../src/runtime'
import { tenSongs } from '../support/ten-songs'

async function prepared(first?: string) {
  const listeners = new Set<(event: EngineEvent) => void>(); let native!: NativeRunState
  const engine: AudioEngine = {
    prepare: async (snapshot: RunSnapshot) => { native = { type: 'RUN_STATE', generation: 1, transportMode: 'oms', sessionPurpose: 'performance', showId: snapshot.showId, setId: snapshot.setId, revisionId: snapshot.revisionId, phase: 'ready',
      selectedCueId: 'song-1', currentCueId: '', nextCueId: 'song-2', currentCueIndex: -1, nextCueIndex: 1, activeVoiceCount: 0, mainSequenceVoiceCount: 0, countdownRemainingMs: 0, ...(first ? { outputRoute: first as 'usb' } : {}) } },
    dispatch: async () => undefined, shutdown: async () => undefined, getState: async () => native,
    subscribe: (listener) => { listeners.add(listener); return { remove: () => listeners.delete(listener) } },
  }
  const session = new ShowSession({ engine }); await session.prepareShow(tenSongs, 'set-ten')
  return { session, state: (changes: object) => { native = { ...native, ...changes }; listeners.forEach((listener) => listener(native)) } }
}

it('knows which output carries the sound from the moment the show is ready', async () => {
  expect((await prepared('usb')).session.getState().outputRoute).toBe('usb')
  expect((await prepared()).session.getState().outputRoute).toBe('')
})
it('follows the output, also while the show is stopped by a pulled cable, and never keeps an old name', async () => {
  const { session, state } = await prepared('wired')
  for (const outputRoute of outputRoutes) { state({ outputRoute }); expect(session.getState().outputRoute).toBe(outputRoute) }
  state({ phase: 'interrupted', outputRoute: 'speaker' }); expect(session.getState()).toMatchObject({ phase: 'interrupted', outputRoute: 'speaker' })
  state({ outputRoute: 'wired' }); expect(session.getState()).toMatchObject({ phase: 'interrupted', outputRoute: 'wired' })
  state({ outputRoute: undefined }); expect(session.getState().outputRoute).toBe('')
})
it('repeats only names it knows', async () => {
  const { session, state } = await prepared('speaker')
  for (const outputRoute of ['Speaker', 'toString', 'length', 7, null, {}, '']) { state({ outputRoute }); expect(session.getState().outputRoute).toBe('') }
  await session.shutdown(); expect(session.getState().outputRoute).toBe('')
})
