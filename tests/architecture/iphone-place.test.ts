import { between, source, swiftPolicy } from '../support/swift-policy'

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
  it('is right for a song recorded at another rate than the phone plays', () => {
    const played = swiftPolicy('modules/show-audio/ios/ResumePoint.swift', 'framesPlayed', { max: Math.max }) as (...values: number[]) => number
    // Five minutes on the player's clock are five minutes of the file, whatever the two rates are.
    for (const clock of [44_100, 48_000]) for (const file of [8_000, 22_050, 44_100, 48_000, 96_000]) expect(played(300 * clock, clock, file) / file).toBeCloseTo(300, 6)
    expect(played(-512, 48_000, 44_100)).toBe(0); expect(played(1_000, 0, 44_100)).toBe(1_000)
    const position = between(ios, 'private func playbackPositionMs(', 'private func placeMs(')
    expect(position).toContain('framesPlayed(sampleTime: Double(playerTime.sampleTime), clockRate: playerTime.sampleRate, fileRate: voice.file.processingFormat.sampleRate)')
    // The graph really has one rate for every song.
    expect(ios).toContain('engine.connect(slot.player, to: slot.timePitch, format: nil)')
  })
  it('is told ten times a second, however often the clock looks', () => {
    const due = swiftPolicy('modules/show-audio/ios/ResumePoint.swift', 'clockIsDue') as (last: number, now: number) => boolean
    const told = (late: (tick: number) => number) => { let last = 0; let count = 0; for (let tick = 1; tick <= 400; tick += 1) { const now = 100 + tick * 0.025 + late(tick); if (due(last, now)) { last = now; count += 1 } } return count }
    expect(told(() => 0)).toBe(100); expect(told((tick) => tick % 3 === 0 ? 0.004 : 0)).toBe(100)
    const tick = between(ios, 'private func tickProgressClock(', 'private func emitProgress(')
    expect(ios).toContain('repeating: .milliseconds(25)'); expect(tick).toContain('if clockIsDue(last: lastTickStateAt, now: now) { lastTickStateAt = now; emitRunState() }')
    // Apart from that only the last look, when nothing plays any more.
    expect(tick.match(/emitRunState\(\)/g)).toHaveLength(2); expect(tick).toMatch(/stopProgressTimer\(\)\n\s*emitRunState\(\)\n\s*emitStateAfterVoiceChange\(\)/)
  })
  it('is told for the song, not for every effect beside it', () => {
    const shown = swiftPolicy('modules/show-audio/ios/ResumePoint.swift', 'placeIsShown') as (...values: boolean[]) => boolean
    expect([shown(true, false, true), shown(false, false, true)]).toEqual([true, false])
    // An audition is told like an effect but has a clock on screen, and the cue stack of older shows keeps what it had.
    expect([shown(false, true, true), shown(false, true, false), shown(false, false, false), shown(true, false, false)]).toEqual([true, true, true, true])
    expect(between(ios, 'private func tickProgressClock(', 'private func emitProgress(')).toContain('if placeIsShown(mainTransport: voice.mainTransport, previewing: previewMode, contextual: transportMode == "oms"), clockIsDue(last: voice.lastProgressEventAt, now: now) { emitProgress(')
  })
  it('is not looked for in a pause, and again from Resume on', () => {
    const tick = between(ios, 'private func tickProgressClock(', 'private func emitProgress(')
    expect(tick).toMatch(/guard !paused else \{\s*stopProgressTimer\(\)\s*return\s*\}/); expect(tick.indexOf('guard !paused')).toBeLessThan(tick.indexOf('playbackPositionMs('))
    // A waiting countdown without a song needs the clock as well, so nothing decides here whether it runs. It must see that the pause is over.
    const resume = between(ios, 'private func resumeAll(', 'private func seek(')
    expect(resume).toMatch(/\n {4}startProgressTimerIfNeeded\(\)\n/); expect(resume.indexOf('paused = false')).toBeLessThan(resume.indexOf('startProgressTimerIfNeeded()'))
    expect(resume).not.toContain('{ startProgressTimerIfNeeded() }')
  })
  it('is shown at once after a jump in a paused rehearsal', () => {
    // The running clock stays silent in a pause, so the jump itself has to say where it went.
    expect(between(ios, 'private func tickProgressClock(', 'private func emitProgress(')).toMatch(/guard !paused else \{\s*stopProgressTimer\(\)\s*return\s*\}/)
    const seek = between(ios, 'private func seek(_ command:', '// MARK: - Scheduling and selection')
    const shown = seek.indexOf('else if !previewMode { emitProgress(voice, position: placeMs(voice), at: monotonicNow) }')
    expect(shown).toBeGreaterThan(seek.indexOf('scheduleVoice(voice, from:')); expect(seek.slice(0, shown)).toMatch(/if !paused \{ voice\.player\.play\(\) \}\s*\/\/[^\n]*\n\s*$/)
    expect(between(ios, 'private func emitProgress(', 'private func shapedProgress(')).toContain('"type": "PROGRESS"')
  })
})
