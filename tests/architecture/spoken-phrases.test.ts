import { between, source } from '../support/swift-policy'

/** Android's matching runs in tests/native/spoken-stop. Swift is not compiled here, so this only holds the iPhone text to the same steps. */
const voice = source('modules/show-voice/ios/ShowVoiceModule.swift')
const normalize = between(voice, 'private func normalize(', 'private func moment(')

describe('phrases on iPhone', () => {
  it('lose the invisible direction marks a pasted phrase can carry', () => {
    expect(normalize).toContain('value.unicodeScalars.filter { $0.properties.generalCategory != .format }')
  })
  it('are one run of letters in Japanese, which is written without spaces', () => {
    expect(normalize).toContain('.joined(separator: locale == "ja" ? "" : " ")')
  })
})
