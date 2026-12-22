import type { AudioEngine, EngineCommand, EngineEvent, NativeRunState, PreparedNativeSession } from '../../src/audio'
import { compileRunSnapshot, sampleControllerProfiles, sampleShow, type Show } from '../../src/domain'
import { ShowSession } from '../../src/runtime'

const opening = sampleShow.cues.opening
if (opening?.type !== 'audio') throw new Error('Fixture')
const twoDays = 2 * 86_400_000
const show: Show = { ...sampleShow, schemaVersion: 2, cues: { ...sampleShow.cues, opening: { ...opening, preWaitMs: twoDays } },
  sets: sampleShow.sets.map((set) => ({ ...set, transportMode: 'oms' as const })) }

describe('reattaching to a run counting down a long pre-wait', () => {
  it('adopts the run instead of shutting it down', async () => {
    const compiled = compileRunSnapshot(show, 'set-main', sampleControllerProfiles)
    if (!compiled.ok) throw new Error('A pre-wait longer than a day compiles')
    const run = compiled.snapshot
    const state: NativeRunState = { type: 'RUN_STATE', showId: run.showId, setId: run.setId, revisionId: run.revisionId, sessionPurpose: 'performance',
      generation: 4, transportMode: 'oms', phase: 'fading', selectedCueId: 'opening', currentCueId: 'opening', nextCueId: 'crossfade', currentCueIndex: 0, nextCueIndex: 1,
      activeVoiceCount: 0, hasPendingActions: true, mainSequenceVoiceCount: 0, countdownRemainingMs: twoDays - 60_000 }
    const existing: PreparedNativeSession = { snapshotJson: JSON.stringify({ ...run, sessionPurpose: 'performance' }), state, commandIdWatermark: 3 }
    const shutdown = jest.fn(async () => undefined)
    const engine: AudioEngine = { prepare: async () => undefined, dispatch: async (_command: EngineCommand) => undefined, shutdown,
      subscribe: (_listener: (event: EngineEvent) => void) => ({ remove() {} }), getPreparedSession: async () => existing, getState: async () => state }
    const session = new ShowSession({ engine })
    await expect(session.attachPreparedSession()).resolves.toBe(true)
    expect(shutdown).not.toHaveBeenCalled()
    expect(session.getState()).toMatchObject({ phase: 'fading', countdownRemainingMs: twoDays - 60_000 })
  })
})
