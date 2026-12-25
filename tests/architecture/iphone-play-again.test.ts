import { between, source } from '../support/swift-policy'

/** The iPhone side of tests/native/service-run/PlayAgainRun.kt. Read only: Swift is not compiled here. */
it('remembers on iPhone which song ended by itself, before the next one can start and take its place', () => {
  const finish = between(source('modules/show-audio/ios/ShowAudioModule.swift'), 'private func finishOmsMainNaturally(', 'private func emitRootRefusal(')
  const kept = finish.indexOf('if advance { leftIndex = finishedIndex; selectedIndex += 1 }')
  expect(kept).toBeGreaterThan(0); expect(finish.indexOf('startSelectedOms(')).toBeGreaterThan(kept)
})
