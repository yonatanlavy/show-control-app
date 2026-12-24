import { between, source, swiftPolicy } from '../support/swift-policy'

const ios = source('modules/show-audio/ios/ShowAudioModule.swift')

/** The iPhone side of tests/native/service-run/DelayedVoiceRun.kt. The rule runs from its own text; where it is used is read. */
describe('a spoken command with a delay on iPhone', () => {
  it('keeps its time through a pause when it was said there or only makes things quieter', () => {
    const runs = swiftPolicy('modules/show-audio/ios/RootTransportPolicy.swift', 'delayRunsInPause')
    for (const type of ['STOP_ALL', 'PANIC_FADE', 'PAUSE']) expect([runs(false, type), runs(true, type)]).toEqual([true, true])
    for (const type of ['GO', 'PLAY', 'RESUME']) expect([runs(false, type), runs(true, type)]).toEqual([false, true])
    const admission = between(ios, 'private func admitSemanticInternal(', 'private func executeSemantic(')
    expect(admission).toContain('if contextual, paused, type == "GO" { spoken["type"] = "RESUME" }')
    expect(admission).toContain('runsInPause: contextual && delayRunsInPause(paused: paused, type: type)'); expect(admission).toContain('try self.executeSemantic(said)')
    const scheduling = between(ios, 'private func schedule(after delay:', 'private func resumeScheduledActions(')
    expect(scheduling).toContain('if paused, !runsInPause { pauseScheduledActions(); return }')
    expect(scheduling).toContain('for action in Array(pendingActions.values) where !action.runsInPause {'); expect(scheduling).not.toContain('pendingActions.removeAll()')
  })
})
