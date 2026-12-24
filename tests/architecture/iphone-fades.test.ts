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
})
