import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8').replaceAll('\r\n', '\n')
const between = (source: string, start: string, end: string) => {
  const from = source.indexOf(start); const to = source.indexOf(end, from + 1)
  if (from < 0 || to < 0) throw new Error(`Native boundary changed: ${start}`)
  return source.slice(from, to)
}
type Moment = { generation: number; song: string; commands: number }
type Rule = (heard: Moment, now: Moment, type: string, delayMs: number) => boolean

/** Both rules are plain comparisons, so the text of each one also runs here. Listening itself needs a phone. */
const swiftRule = () => {
  const body = between(read('modules/show-voice/ios/SpeechMoment.swift'), 'func phraseStillCounts(', '\n}').split('-> Bool {')[1]!
  return new Function('heard', 'now', 'type', 'delayMs', body.replace(/if (.+) \{ return true \}/, 'if ($1) return true;')) as Rule
}
const kotlinRule = () => {
  const body = read('modules/show-voice/android/src/main/java/app/showcontrol/voice/SpeechMoment.kt').split('): Boolean =')[1]!
  return new Function('heard', 'now', 'type', 'delayMs', `return (${body.replace('0L', '0')})`) as Rule
}

describe('a stop said just as the song changes', () => {
  const heard: Moment = { generation: 4, song: 'opening', commands: 7 }
  const next: Moment = { ...heard, song: 'finale' }

  it.each([['iPhone', swiftRule], ['Android', kotlinRule]])('still counts on %s, and nothing else does', (_, rule) => {
    const counts = rule()
    for (const type of ['GO', 'PLAY', 'PAUSE', 'RESUME', 'STOP_ALL', 'PANIC_FADE']) {
      const stops = type === 'STOP_ALL' || type === 'PANIC_FADE'
      expect(counts(heard, heard, type, 0)).toBe(true)
      expect(counts(heard, heard, type, 5000)).toBe(true)
      // The song changed by itself.
      expect(counts(heard, next, type, 0)).toBe(stops)
      expect(counts(heard, next, type, 5000)).toBe(false)
      // A press after the words chose what plays now.
      expect(counts(heard, { ...next, commands: 8 }, type, 0)).toBe(false)
      expect(counts(heard, { ...heard, generation: 5, commands: 8 }, type, 0)).toBe(false)
    }
  })

  const voice = read('modules/show-voice/ios/ShowVoiceModule.swift')
  const audio = read('modules/show-audio/ios/ShowAudioModule.swift')

  it('reaches that rule on iPhone, with the words matched to the song they were said in', () => {
    const phrase = between(voice, 'private func capture(', 'private func normalize(')
    expect(phrase.indexOf('let heard = self.moment()')).toBeLessThan(phrase.indexOf('bridge.transcribeSamples('))
    expect(phrase).toContain('guard self.armed, self.epoch == capturedEpoch else {return}')
    const recognized = between(voice, 'private func recognized(', 'private func runState(')
    expect(recognized).toContain('scope == heard.song')
    expect(recognized.indexOf('guard phraseStillCounts(heard: heard, now: moment()')).toBeGreaterThan(0)
    expect(recognized.indexOf('guard phraseStillCounts(')).toBeLessThan(recognized.indexOf('NotificationCenter.default.post('))
  })
  it('counts every iPhone press that can start another song, as Android does', () => {
    expect(between(voice, 'private func runState(', 'private func removeTap(')).toContain('if let commands = value["nativeCommandId"] as? Int { acceptedCommands = commands }')
    // The screen, remotes and speech, and the two lock-screen buttons.
    expect(between(audio, 'private func dispatchInternal(', 'private func admitSemantic(')).toMatch(/nativeSequence \+= 1\n\s+emit\(\[\n\s+"type": "ACK"/)
    expect(between(audio, 'private func admitSemanticInternal(', 'private func executeSemantic(')).toContain('nativeSequence += 1')
    for (const button of ['nextTrackCommand', 'previousTrackCommand']) expect(between(audio, `remote.${button}.addTarget`, 'remote.stopCommand.addTarget')).toMatch(/self\.nativeSequence \+= 1; self\.emitRunState\(\)/)
  })
  it('is never refused by the Android player', () => {
    const context = between(read('modules/show-audio/android/src/main/java/app/showcontrol/audio/ShowAudioService.kt'), 'private fun validateSemanticContext(', 'private fun currentBackTarget(')
    const always = context.indexOf('if (command.optString("type") in listOf("STOP_ALL", "PANIC_FADE") && command.optLong("delayMs", 0) == 0L) return')
    expect(always).toBeGreaterThan(0); expect(context.indexOf('isSemanticContextCurrent(')).toBeGreaterThan(always)
  })
})
