import { between, source, swiftPolicy } from '../support/swift-policy'

const fades = 'modules/show-audio/ios/FadePolicy.swift'
const ios = source('modules/show-audio/ios/ShowAudioModule.swift')

/** Swift is not compiled here: the pure rules run from their own text, the rest is read. tests/native plays the Android side. */
describe('iPhone fades', () => {
  it('never make a running fade-out longer when it is pressed again', () => {
    const seconds = swiftPolicy(fades, 'fadeOutSeconds', { max: Math.max })
    expect(seconds(10, null)).toBe(10); expect(seconds(10, 4)).toBe(4); expect(seconds(0.5, 4)).toBe(0.5); expect(seconds(10, -0.1)).toBe(0)
    const fade = between(ios, 'private func fadeVoices(', 'private func scheduleGainEnvelope(')
    expect(fade).toContain('let left = voice.envelope.flatMap { $0.to < $0.from ? $0.startedAt + $0.duration - now : nil }')
    expect(fade).toMatch(/let seconds = fadeOutSeconds\(wanted: duration, left: left\)[\s\S]*if seconds == 0 \{[\s\S]*milliseconds: seconds \* 1_000,/)
  })
  it('go on from where a song is in its own fade-out, after a pause, a new loudness, or when it is faded out early', () => {
    const progress = swiftPolicy(fades, 'ownFadeProgress', { min: Math.min, max: Math.max }) as (left: number, fade: number) => number
    // Ten seconds of fade-out: six of them are over when four are left.
    expect(progress(60, 10)).toBe(0); expect(progress(10, 10)).toBe(0); expect(progress(4, 10)).toBeCloseTo(0.6); expect(progress(0, 10)).toBe(1); expect(progress(-1, 10)).toBe(1); expect(progress(5, 0)).toBe(0)
    // Everything that asks for the level now gets the real one, also for the fade that the engine only planned.
    expect(between(ios, 'private func currentEnvelopeGain(', 'private func cancelGainEnvelope(')).toContain('return min(ownFadeLevel(voice), min(1, max(0, pow(10, relativeDb / 20))))')
    expect(between(ios, 'private func ownFadeLevel(', 'private func currentEnvelopeGain(')).toMatch(/ownFadeProgress\(left: \(song - placeMs\(voice\) \/ 1_000\) \/ voice\.playbackRate, fade: min\(voice\.fadeOutMs \/ 1_000, song \/ voice\.playbackRate\)\)/)
    for (const [from, to] of [['private func fadeVoices(', 'private func scheduleGainEnvelope('], ['private func freezeGainEnvelope(', 'private func resumeGainEnvelope(']] as const) expect(between(ios, from, to)).toContain('currentEnvelopeGain(voice, at: ')
    const planned = between(ios, 'private func scheduleAutomaticFadeOutIfNeeded(', 'private func enqueueLoopSegment(')
    expect(planned).toContain('let startGain = voice.envelope == nil ? currentEnvelopeGain(voice, at: monotonicNow) : 1')
    expect(planned.indexOf('if startDelay == 0 { setGainImmediately(voice, linearGain: startGain) }')).toBeLessThan(planned.indexOf('from: startGain')); expect(planned).toContain('if startDelay == 0 { setGainImmediately(voice, linearGain: startGain) }')
  })
  it('go on when the place is moved in a rehearsal, as on Android', () => {
    expect(between(ios, 'private func isFadingOut(', '\n')).toContain('voice.envelope.map { $0.to < $0.from } ?? false')
    const seek = between(ios, 'private func seek(_ command:', '// MARK: - Scheduling and selection')
    expect(seek).toMatch(/let leaving = isFadingOut\(voice\)\s*if !leaving \{ cancelGainEnvelope\(voice, settingGainTo: 1\) \}/); expect(seek.split('cancelGainEnvelope(')).toHaveLength(2)
    // The jump plans the song's own fade again, but never on top of the one that is running.
    expect(between(ios, 'private func scheduleAutomaticFadeOutIfNeeded(', 'private func enqueueLoopSegment(')).toContain('if let active = voice.envelope, active.to < active.from { return }')
  })
  it('let a song come in again when the place is moved into its fade-in', () => {
    const fadeIn = between(ios, 'private func startFadeIn(', 'private func scheduleAutomaticFadeOutIfNeeded(')
    expect(fadeIn).toContain('let elapsedMs = min(voice.fadeInMs, position / voice.playbackRate)'); expect(fadeIn).toContain('from: Float(elapsedMs / voice.fadeInMs),')
    const seek = between(ios, 'private func seek(_ command:', '// MARK: - Scheduling and selection')
    const again = seek.indexOf('if !leaving, voice.endBehavior != "loop" { startFadeIn(voice, atMs: placeMs(voice)) }')
    // After the new place is known, and before the fade-out is planned, which begins after the fade-in.
    expect(again).toBeGreaterThan(seek.indexOf('scheduleVoice(voice, from:')); expect(seek.indexOf('scheduleAutomaticFadeOutIfNeeded(voice,')).toBeGreaterThan(again)
    // The start of a song and a kept place use the same rule as before.
    expect(between(ios, 'private func startAudio(', 'private func scheduleVoice(')).toMatch(/voice\.fadeInMs = rawFadeInMs\s*startFadeIn\(voice, atMs: startAt\)/)
  })
  it('follow a linear curve, not a drop in decibels', () => {
    const steps = swiftPolicy(fades, 'fadeSteps', { min: Math.min, max: Math.max, ceil: Math.ceil, Int: Math.trunc }) as (seconds: number) => number
    const decibels = (level: number) => level > 0.000_001 ? Math.max(-96, 20 * Math.log10(level)) : -96
    /** What is heard: the gain unit moves evenly in decibels from one step to the next. */
    const heard = (progress: number, pieces: number) => { const piece = Math.min(pieces - 1, Math.floor(progress * pieces)); const within = progress * pieces - piece; const from = decibels(1 - piece / pieces); return 10 ** ((from + (decibels(1 - (piece + 1) / pieces) - from) * within) / 20) }
    expect(heard(0.25, 1)).toBeLessThan(0.07); expect(heard(0.5, 1)).toBeLessThan(0.005)
    for (const seconds of [0.1, 1, 5, 30]) for (const progress of [0.1, 0.25, 0.5, 0.75]) expect(Math.abs(heard(progress, steps(seconds)) - (1 - progress))).toBeLessThan(0.02)
    expect(steps(0.05)).toBe(8); expect(steps(3_600)).toBe(64)
    const ramp = between(ios, 'private func scheduleRenderGainCurve(', 'private func gainDb(')
    expect(ramp).toContain('let curveSegments = fadeSteps(seconds: duration)'); expect(ramp).not.toContain('"linear"')
  })
  it('keep the name of the song when Fade out all is pressed again', () => {
    const panic = between(ios, 'private func panicFade(', 'private func fadeVoices(')
    // Read before the older fade is forgotten, set for the new one.
    const read = panic.indexOf('? mainCueId ?? panicFadeCueId : nil'); expect(read).toBeGreaterThan(0)
    expect(panic.indexOf('invalidateRootTransport()')).toBeGreaterThan(read); expect(panic.indexOf('panicFadeCueId = fading')).toBeGreaterThan(read)
  })
})
