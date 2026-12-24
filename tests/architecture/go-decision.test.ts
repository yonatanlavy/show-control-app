import { between, source, swiftNumber, swiftPolicy, table } from '../support/swift-policy'

const policy = 'modules/show-audio/ios/RootTransportPolicy.swift'
const ios = source('modules/show-audio/ios/ShowAudioModule.swift')
const android = source('modules/show-audio/android/src/main/java/app/showcontrol/audio/ShowAudioService.kt')

/** The same table runs through the compiled Kotlin in tests/native. Here the iPhone's own text is held to it. */
describe('one GO in a contextual playlist', () => {
  it('never skips a song that has only just begun on iPhone', () => {
    const decide = swiftPolicy(policy, 'rootGoAction', { goSettleMs: swiftNumber(policy, 'goSettleMs') })
    const cases = table('go-decision.cases')
    expect(cases.length).toBeGreaterThan(10)
    for (const [paused, transitioning, started, audio, sounding, action] of cases) {
      expect([paused, transitioning, started, audio, sounding, decide(paused === 'yes', transitioning === 'yes', started === 'yes', audio === 'yes', sounding === '-' ? null : Number(sounding))]).toEqual([paused, transitioning, started, audio, sounding, action])
    }
  })
  it('is decided in one place for the screen, remotes, the lock screen and speech', () => {
    for (const [text, clock] of [[ios, 'unbrokenMs: mainSound.unbrokenMs(at: monotonicNow * 1_000)'], [android, 'mainSound.unbrokenMs(SystemClock.elapsedRealtime())']] as const) {
      expect(text.split('rootGoAction(')).toHaveLength(2)
      expect(text.slice(text.indexOf('rootGoAction('), text.indexOf('rootGoAction(') + 400)).toContain(clock)
    }
    // An ignored GO is an accepted command: no fault, and the screen hears back.
    expect(between(ios, 'rootGoAction(', 'case .start:')).toContain('case .ignore: return')
    expect(android).toContain('RootGoAction.IGNORE -> Unit')
  })
  it('counts from the first sound on both phones, not from the press', () => {
    // The start callback comes from the first rendered audio. Nothing else may start the count.
    expect(ios.split('mainSound.begin(')).toHaveLength(2)
    expect(between(ios, 'private func commitRootAdmission(', 'private func executeRootControl(')).toMatch(/onStarted: \{[\s\S]*mainRootEpoch == epoch[\s\S]*mainSound\.begin\(at: self\.monotonicNow \* 1_000\)/)
    expect(android.split('mainSound.begin(')).toHaveLength(2)
    expect(between(android, 'private fun commitRootAdmission(', 'private fun executeRootControl(')).toMatch(/if \(rootEpoch != mainRootEpoch\) return@adoptVoice[\s\S]*mainSound\.begin\(SystemClock\.elapsedRealtime\(\)\)/)
    for (const [text, pause, resume] of [[ios, 'private func pauseAll(', 'private func resumeAll('], [android, 'private fun pauseAll(', 'private fun resumeAll(']] as const) {
      expect(text.slice(text.indexOf(pause), text.indexOf(pause) + 1800)).toContain('mainSound.pause(')
      expect(text.slice(text.indexOf(resume), text.indexOf(resume) + 2600)).toContain('mainSound.resume(')
    }
  })
})
