import { between, source } from '../support/swift-policy'

/** The iPhone side of tests/native/service-run/StartInPauseRun.kt. Read only: Swift is not compiled here. */
it('ends an iPhone pause before a song that was started by name, also when a paused effect kept the pause', () => {
  const semantic = between(source('modules/show-audio/ios/ShowAudioModule.swift'), 'private func executeSemantic(', 'private func validateSemanticContext(')
  const start = between(semantic, 'if type == "REPLAY" || type == "START_SELECTED" {', 'default:')
  const resumed = start.indexOf('if transportMode == "oms", paused { resumeAll() }')
  expect(resumed).toBeGreaterThan(0); expect(start.indexOf('guard startSelectedOms(undo: undo) else { throw recoverableRefusal() }')).toBeGreaterThan(resumed)
  // The old song is gone before the pause ends, so it is never heard again for a moment.
  expect(semantic.indexOf('stopMainForSelection(fade:')).toBeLessThan(semantic.indexOf('if type == "REPLAY" || type == "START_SELECTED" {'))
})
