import { between, source, swiftNumber, swiftPolicy, table } from '../support/swift-policy'

const places = 'modules/show-audio/ios/ResumePoint.swift'
const ios = source('modules/show-audio/ios/ShowAudioModule.swift')
const android = source('modules/show-audio/android/src/main/java/app/showcontrol/audio/ShowAudioService.kt')

/** The same table runs through the compiled Kotlin in tests/native. Here the iPhone's own text is held to it. */
describe('a song finished by Fade out all or Stop all', () => {
  it('leaves the same song ready on iPhone as on Android', () => {
    const heardSongMs = swiftNumber(places, 'heardSongMs')
    const decide = swiftPolicy(places, 'readyAfterStop', { songWasHeard: swiftPolicy(places, 'songWasHeard', { heardSongMs }) })
    const cases = table('stop-decision.cases'); const value = (text?: string) => text === '-' ? null : Number(text)
    expect(cases.length).toBeGreaterThan(20)
    for (const [selected, started, goingTo, crossfading, sounded, song, ready] of cases) {
      expect([selected, started, goingTo, crossfading, sounded, song, decide(value(selected), started === 'yes', value(goingTo), crossfading === 'yes', value(sounded), value(song))]).toEqual([selected, started, goingTo, crossfading, sounded, song, value(ready)])
    }
  })
  it('reads the place before the sound is released, on every path the performer has and no other', () => {
    const before = (text: string, start: string, end: string, release: string) => { const body = between(text, start, end); const read = body.indexOf('leaveSongOnStop()'); expect(read).toBeGreaterThan(0); expect(body.indexOf(release)).toBeGreaterThan(read) }
    // The screen, then remotes and speech, then the fade, and on iPhone the lock screen's own stop.
    before(ios, '    case "STOP_ALL":', '    case "FADE":', 'stopAll()')
    before(ios, 'if type == "STOP_ALL" { emitSafetyStop("stop")', 'if type == "PANIC_FADE" {', 'stopAll()')
    before(ios, 'private func panicFade(', 'private func fadeVoices(', 'invalidateRootTransport()')
    before(ios, 'private func finishUrgentStop(', 'private func clearUrgentMutes(', 'stopAll()')
    expect(ios.split('leaveSongOnStop()')).toHaveLength(1 + 1 + 4)
    before(android, '        "STOP_ALL" -> {', '        "FADE" -> fade(', 'safeStopInternal(')
    before(android, 'if (type == "STOP_ALL") { leaveSongOnStop()', 'if (recoveryRequired', 'safeStopInternal(')
    before(android, 'private fun panicFade()', 'private fun fade(', 'invalidateRootTransport()')
    expect(android.split('leaveSongOnStop()')).toHaveLength(1 + 1 + 3)
  })
  it('never applies to an older playlist, or once a call, a lost output or a fault has stopped the show', () => {
    expect(between(ios, 'private func leaveSongOnStop()', 'private func startSelectedOms(')).toContain('guard prepared, transportMode == "oms", safetyState == .normal, audioSessionGate.permitsPlayback else { return }')
    expect(between(android, 'private fun leaveSongOnStop()', 'private fun startSelectedOms(')).toContain('if (show.transportMode != "oms" || recoveryRequired || interruptionGate.isBlocked) return')
  })
  it('starts a new generation on both phones, so the song is not reported as played to its end', () => {
    expect(between(ios, 'private func leaveSongOnStop()', 'private func startSelectedOms(')).toContain('runGeneration += 1')
    expect(between(android, 'private fun safeStopInternal(', 'private fun forgetPanicFade(')).toContain('triggerGeneration = ShowAudioRuntime.nextGeneration()')
  })
  it('names the fading song only while it fades, and lets a later Hit play on alone', () => {
    for (const [text, set, forget, state] of [[ios, 'panicFadeVoiceIds = Set(voices.keys)', 'private func invalidateRootTransport()', '"fadingCueId": fading'], [android, 'panicFadeVoiceIds += voices.keys', 'private fun invalidateRootTransport()', '"fadingCueId" to panicFadeCueId.orEmpty()']] as const) {
      expect(text.split(set)).toHaveLength(2); expect(text).toContain(state)
      expect(text.slice(text.indexOf(forget), text.indexOf(forget) + 500)).toContain('forgetPanicFade()')
    }
  })
  it('ends the fading song when the performer pauses, and names the song that Play again starts', () => {
    expect(ios).toContain('let leaving = selectionFadeVoiceIds.union(panicFadeVoiceIds)'); expect(android).toContain('val leaving = selectionFadeVoiceIds + panicFadeVoiceIds')
    expect(ios).toContain('let replayIndex = leftIndex ?? selectedIndex'); expect(ios).toContain('"replayCueId": replaying'); expect(android).toContain('show?.cueOrder?.getOrNull(leftIndex ?: selectedIndex)')
  })
})
