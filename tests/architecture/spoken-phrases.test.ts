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
  it('are not started by sounds that are only described, as Android decides', () => {
    const kotlin = source('modules/show-voice/android/src/main/java/app/showcontrol/voice/ShowVoiceModule.kt')
    const described = /namedSounds = Regex\("(.+)"\)/.exec(kotlin)?.[1]?.replaceAll('\\\\', '\\')
    expect(described).toBeTruthy()
    expect(voice).toContain('namedSounds = #"' + described + '"#')
    expect(between(voice, 'private func recognized(', 'private func runState(')).toContain('normalize(text.replacingOccurrences(of: namedSounds, with: " ", options: .regularExpression))')
    for (const heard of ['[Music]', '(audience applause)', '（音楽）', '【拍手】', '♪ la la ♪', '*music*']) expect(heard.replace(new RegExp(described!, 'g'), '')).toBe('')
    expect('stop now'.replace(new RegExp(described!, 'g'), '')).toBe('stop now')
    // Words over a song can stand between notes. A stop said there still counts, on both phones.
    expect(kotlin).toContain('text.replace("♪", " ").replace(namedSounds, " ")'); expect(kotlin).toContain('(if (stopsAtOnce(rule)) overMusic else utteranceText).contains(whole(it))')
    expect(voice).toContain('text.replacingOccurrences(of: "♪", with: " ").replacingOccurrences(of: namedSounds'); expect(voice).toContain('(stopsAtOnce(rule) ? overMusic : phrase).contains(whole($0))')
  })
  it('go to the longest phrase that was said, not to a refusal', () => {
    const recognized = between(voice, 'private func recognized(', 'private func runState(')
    expect(recognized).toContain('!matching.contains {$0.words.count > one.words.count && whole($0.words).contains(whole(one.words))}')
  })
  it('of two rules that want the same thing are no riddle', () => {
    const recognized = between(voice, 'private func recognized(', 'private func runState(')
    for (const part of ['action?["type"]', 'action?["cueId"]', 'rule["delayMs"]']) expect(between(recognized, 'let wishes = Set(matches.map', '\n')).toContain(part)
    expect(recognized).toContain('guard wishes.count == 1 else')
  })
  it('that stop at once never wait for the pause between two commands', () => {
    expect(between(voice, 'private func recognized(', 'private func runState(')).toContain('guard now - lastAction >= 2000 || delayMs == 0 && (type == "STOP_ALL" || type == "PANIC_FADE") else {return}')
  })
  it('wait for their turn while the sentence before is still being worked out', () => {
    const understand = between(voice, 'private func understand(', 'private func normalize(')
    expect(understand).toContain('guard !pending else {waiting = (window: window, heard: heard); return}')
    expect(understand.indexOf('let next = self.waiting; self.waiting = nil')).toBeGreaterThan(understand.indexOf('bridge.transcribeSamples('))
    expect(understand).toContain('if let next {self.understand(next.window, heard: next.heard, capturedEpoch: capturedEpoch, bridge: bridge)}')
  })
  it('match without accents, points and hamza, except in Japanese, where they make another word', () => {
    expect(normalize).toContain('locale == "ja" ? spoken.precomposedStringWithCompatibilityMapping : String(String.UnicodeScalarView(spoken.decomposedStringWithCompatibilityMapping.unicodeScalars.filter { $0.properties.generalCategory != .nonspacingMark }))')
    expect(normalize).not.toContain('diacriticInsensitive')
  })
})
