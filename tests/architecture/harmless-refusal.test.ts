import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8').replaceAll('\r\n', '\n')
const between = (source: string, start: string, end: string) => {
  const from = source.indexOf(start); const to = source.indexOf(end, from + 1)
  if (from < 0 || to < 0) throw new Error(`Native boundary changed: ${start}`)
  return source.slice(from, to)
}

/** Source checks only: Swift is not compiled here. A fault locks the show until it is prepared again. */
describe('a press with nothing to do', () => {
  const ios = read('modules/show-audio/ios/ShowAudioModule.swift')
  const android = read('modules/show-audio/android/src/main/java/app/showcontrol/audio/ShowAudioService.kt')

  it('is a harmless refusal for GO and Play after the last song on iPhone', () => {
    const semantic = between(ios, 'private func executeSemantic(', 'private func validateSemanticContext(')
    expect(between(ios, 'private func startSelectedOms(', 'private func advanceOms(')).toContain('guard selectedIndex < cueOrder.count else { return false }')
    expect(semantic).toContain('case .start: if !startSelectedOms() { throw recoverableRefusal() }')
    expect(semantic).toContain('else if mainCueId == nil, !startSelectedOms() { throw recoverableRefusal() }')
  })
  it('never locks an iPhone show, whichever button, remote or voice sent it', () => {
    const catches = ios.split('\n').filter((line) => /(?:admitSemantic|executeSemantic)\(/.test(line) || /^\s*catch \{.*fault\(/.test(line)).filter((line) => line.includes('fault('))
    // Remotes and speech, the screen, a song chosen by name, and two kinds of delayed command.
    expect(catches).toHaveLength(5)
    for (const line of catches) expect(line).toMatch(/if !(?:self\.)?isRecoverableRefusal\(error\) \{ (?:self\.)?fault\(/)
  })
  it('never locks an iPhone show when a spoken command arrives just as the song changes', () => {
    const context = between(ios, 'private func validateSemanticContext(', 'private func currentBackTarget(')
    const thrown = [...context.matchAll(/throw error\((\d+),/g)].map(([, code]) => Number(code))
    const harmless = /native\.domain == "ShowAudio" && \[([\d, ]+)\]\.contains\(native\.code\)/.exec(between(ios, 'private func isRecoverableRefusal(', 'private func stageOmsRoot('))?.[1]?.split(',').map(Number) ?? []
    // A replaced run and a replaced song.
    expect(thrown).toHaveLength(2)
    for (const code of thrown) expect(harmless).toContain(code)
    // The same code anywhere else would hide a real failure.
    for (const code of harmless.filter((value) => value !== 73)) expect(ios.split(`error(${code},`)).toHaveLength(1 + thrown.filter((value) => value === code).length)
  })
  it('does not count a spoken iPhone stop or fade-out as nothing to do', () => {
    const context = between(ios, 'private func validateSemanticContext(', 'private func currentBackTarget(')
    const always = context.indexOf('if isImmediateStop(type: command["type"] as? String ?? "", delayMs: number(command, "delayMs").doubleValue) { return }')
    expect(always).toBeGreaterThan(0)
    expect(context.indexOf('throw error(')).toBeGreaterThan(always)
  })
  it('is a dropped Hit on iPhone when Pause was pressed just before it, from the screen or a remote', () => {
    const screen = between(ios, 'case "TRIGGER_CUE", "TRIGGER_GROUP", "TRIGGER_HIT":', 'case "PAUSE":')
    const dropped = screen.indexOf('if type == "TRIGGER_HIT", transportMode == "oms", safetyState == .normal, paused { return }')
    expect(dropped).toBeGreaterThan(0); expect(screen.indexOf('fault(')).toBeGreaterThan(dropped)
    const remote = between(between(ios, 'private func executeSemantic(', 'private func validateSemanticContext('), 'case "TRIGGER_HIT":', 'case "PAUSE":')
    const refused = remote.indexOf('if transportMode == "oms", paused { throw recoverableRefusal() }')
    expect(refused).toBeGreaterThan(0); expect(remote.indexOf('trigger(id,')).toBeGreaterThan(refused)
  })
  it('is a jump in an iPhone rehearsal after the song has ended', () => {
    const seek = between(ios, 'private func seek(_ command:', '// MARK: - Scheduling and selection')
    expect(seek).toContain('if transportMode != "oms" { fault("SEEK_TARGET_INACTIVE", "The requested rehearsal cue is not active.") }')
    expect(seek.split('SEEK_TARGET_INACTIVE')).toHaveLength(2)
  })
  it('is one effect too many on iPhone, which never says that the next song was refused', () => {
    const refusal = between(ios, 'private func capacityRefusal(', '// MARK: - Gain, progress, pause, and seek')
    expect(refusal).toContain('"type": "CAPACITY_REFUSAL"')
    expect(refusal).toContain('if transportMode != "oms" { emitRootRefusal("CAPACITY_REFUSAL"'); expect(refusal.split('emitRootRefusal(')).toHaveLength(2)
  })
  it('is an effect whose file cannot be opened on iPhone, while its song plays on', () => {
    const start = between(ios, 'private func startAudio(', 'private func scheduleVoice(')
    expect(start).toContain('if transportMode == "oms", !previewMode, !(mainSequence ?? mainTransport) { emit(["type": "TRANSITION_REFUSED", "code": "DECODE_FAILED", "message": validationError.localizedDescription, "cueId": cueId, "mainTransport": false]) }')
    // The refused start is not acknowledged, and a remote gets a refusal instead of a fault.
    expect(between(between(ios, 'private func executeSemantic(', 'private func validateSemanticContext('), 'case "TRIGGER_HIT":', 'case "PAUSE":')).toContain('trigger(id, allowGroup: true, suppressAutoFollow: true, mainTransport: false) else { throw recoverableRefusal() }')
  })
  it('never locks an Android show from a remote, speech or the screen', () => {
    expect(between(android, 'private fun startSelectedOms(', 'private fun advanceOms(')).toContain('val id = show.cueOrder.getOrNull(selectedIndex) ?: return')
    expect(between(android, 'internal fun dispatchSemantic(', 'private fun executeSemantic(')).not.toContain('emitFault')
    expect(between(android, 'private fun executeCommand(', 'internal fun getRunState(')).toContain('if (code != "RECOVERABLE_REFUSAL") emitFault(code, message)')
  })
})
