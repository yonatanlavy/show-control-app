import { between, source } from '../support/swift-policy'

const ios = source('modules/show-audio/ios/ShowAudioModule.swift')

/**
 * Swift is not compiled here: pure rules run from their own text, the rest is read.
 * Apple's player gives no time while it is paused, so the place has to be remembered.
 */
describe('the place of a song on iPhone', () => {
  it('is remembered while the song is paused, for its fade-out after Resume and for the clock in the editor', () => {
    const place = 'playbackPositionMs(voice) ?? voice.lastPositionMs ?? 0'
    expect(between(ios, 'private func placeMs(', '\n')).toContain(place)
    // Remembered before the player stops telling the time, and at every new start or jump.
    const pause = between(ios, 'private func pauseAll(', 'private func resumeAll(')
    expect(pause.indexOf('voice.lastPositionMs = placeMs(voice)')).toBeGreaterThan(0); expect(pause.indexOf('voice.player.pause()')).toBeGreaterThan(pause.indexOf('voice.lastPositionMs = placeMs(voice)'))
    expect(between(ios, 'private func scheduleVoice(', 'private func scheduleAutomaticFadeOutIfNeeded(')).toContain('voice.lastPositionMs = Double(startFrame - voice.trimStartFrame)')
    expect(between(ios, 'private func resumeAll(', 'private func seek(')).toContain('let position = placeMs(voice)')
    expect(between(ios, 'private func emitPreviewState(', 'private func emitSafetyStop(')).toContain('trimIn + (voice.map { placeMs($0) } ?? 0)')
    // Where playback once began is never taken for where it is.
    expect(ios).not.toMatch(/Double\(\S*playbackStartFrame - \S*trimStartFrame\)/)
  })
  it('is shown at once after a jump in a paused rehearsal', () => {
    // The running clock stays silent in a pause, so the jump itself has to say where it went.
    expect(between(ios, 'private func tickProgressClock(', 'private func emitProgress(')).toContain('guard !paused else { return }')
    const seek = between(ios, 'private func seek(_ command:', '// MARK: - Scheduling and selection')
    const shown = seek.indexOf('else if !previewMode { emitProgress(voice, position: placeMs(voice), at: monotonicNow) }')
    expect(shown).toBeGreaterThan(seek.indexOf('scheduleVoice(voice, from:')); expect(seek.slice(0, shown)).toMatch(/if !paused \{ voice\.player\.play\(\) \}\s*\/\/[^\n]*\n\s*$/)
    expect(between(ios, 'private func emitProgress(', 'private func shapedProgress(')).toContain('"type": "PROGRESS"')
  })
})
