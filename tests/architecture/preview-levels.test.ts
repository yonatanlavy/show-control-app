import { between, source } from '../support/swift-policy'

const ios = source('modules/show-audio/ios/ShowAudioModule.swift')
const android = source('modules/show-audio/android/src/main/java/app/showcontrol/audio/ShowAudioService.kt')

/** Source checks only: Swift is not compiled here. */
describe('loudness and speed changed while an audition is heard', () => {
  it('reach the playing voice on iPhone without a new start, and never a prepared show', () => {
    const levels = between(ios, 'private func setPreviewLevels(', 'private func emitPreviewState(')
    expect(levels.indexOf('guard !prepared || previewMode else { throw error(20,')).toBeGreaterThan(0)
    expect(levels).toContain('guard previewMode, let voice = voices.values.first else { return false }')
    for (const change of ['voice.baseGainDb = ', 'voice.playbackRate = playbackRate', 'voice.slot.timePitch.rate = Float(playbackRate)']) expect(levels.indexOf(change)).toBeGreaterThan(levels.indexOf('freezeGainEnvelope(voice)'))
    // Pitch stays as it is, the voice is never scheduled again, and a paused audition stays paused.
    for (const other of ['timePitch.pitch', 'scheduleVoice(', 'player.stop()', 'player.play()', 'paused = ']) expect(levels).not.toContain(other)
    expect(levels.indexOf('resumeGainEnvelope(voice)')).toBeGreaterThan(levels.lastIndexOf('if !paused {'))
  })
  it('take the same path from the app on both phones', () => {
    expect(ios).toContain('AsyncFunction("setPreviewLevels") { (gainDb: Double, playbackRate: Double) -> Bool in')
    expect(source('modules/show-audio/android/src/main/java/app/showcontrol/audio/ShowAudioModule.kt')).toContain('AsyncFunction("setPreviewLevels") { gainDb: Double, playbackRate: Double, promise: Promise ->')
    expect(between(android, 'internal fun setPreviewLevels(', 'internal fun stopPreview(')).toContain('if (prepared != null && !previewMode)')
  })
})
