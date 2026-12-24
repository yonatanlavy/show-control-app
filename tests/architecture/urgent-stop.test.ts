import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8').replaceAll('\r\n', '\n')
const between = (source: string, start: string, end: string) => {
  const from = source.indexOf(start); const to = source.indexOf(end, from + 1)
  if (from < 0 || to < 0) throw new Error(`Native boundary changed: ${start}`)
  return source.slice(from, to)
}

/** Source checks only. They keep the shape of the fix; hearing it needs a phone. */
describe('native stop admission', () => {
  const ios = read('modules/show-audio/ios/ShowAudioModule.swift')
  const android = read('modules/show-audio/android/src/main/java/app/showcontrol/audio/ShowAudioService.kt')

  it('lifts the iPhone lock-screen mute only after its stop has run', () => {
    const stop = between(ios, 'remote.stopCommand.addTarget', 'private func removeRemoteCommands()')
    // An unowned mute would stay on: nothing after it knows that it has to be lifted.
    expect(stop).not.toContain('emergencyMuteNow()')
    expect(stop).toMatch(/armUrgentMute\(commandId: urgentId, type: "STOP_ALL"\)[\s\S]*finishUrgentStop\(hardMuted: self\.consumeUrgentMute\(commandId: urgentId\)\)/)
    expect(between(ios, 'private func finishUrgentStop(', 'private func clearUrgentMutes(')).toMatch(/stopAll\(\)[\s\S]*if hardMuted \{ restoreEmergencyOutputIfSafe\(\) \}\s*emitRunState\(\)/)
  })
  it('never lifts an iPhone mute over a song that a newer stop has not reached yet', () => {
    const observer = between(ios, 'self.semanticObserver = NotificationCenter.default.addObserver', '// MARK: - Prepare and command routing')
    expect(observer).toContain('if hardMuted || urgent && type == "STOP_ALL" && !current { self.finishUrgentStop(hardMuted: hardMuted); return }')
    expect(observer).not.toContain('restoreEmergencyOutputIfSafe')
  })
  it('lets a voice rule wait for its delay before an iPhone stop or fade-out', () => {
    // The rule is one plain comparison, so its own text also runs here.
    const rule = between(read('modules/show-audio/ios/RootTransportPolicy.swift'), 'func isImmediateStop(', '\n}').split('-> Bool {')[1]!
    const immediate = new Function('type', 'delayMs', `return (${rule.trim()})`) as (type: string, delayMs: number) => boolean
    for (const type of ['STOP_ALL', 'PANIC_FADE']) { expect(immediate(type, 0)).toBe(true); expect(immediate(type, 1)).toBe(false); expect(immediate(type, 5000)).toBe(false) }
    for (const type of ['GO', 'PLAY', 'PAUSE', 'RESUME']) expect(immediate(type, 0)).toBe(false)
    const observer = between(ios, 'self.semanticObserver = NotificationCenter.default.addObserver', '// MARK: - Prepare and command routing')
    // Only a stop for right now mutes the output or skips the queue's own checks. The rest is scheduled below.
    expect(observer).toContain('let urgent = isImmediateStop(type: type, delayMs: self.number(command, "delayMs").doubleValue)')
    expect(observer).toContain('if urgent { self.armUrgentMute(commandId: urgentId, type: type) }')
    expect(observer).toContain('let hardMuted = urgent && self.consumeUrgentMute(commandId: urgentId)')
    const admission = between(ios, 'private func admitSemanticInternal(', 'private func executeSemantic(')
    expect(admission).toMatch(/if delay > 0, command\["type"\] as\? String != "SCHEDULE" \{[\s\S]*schedule\(after: delay \/ 1000[\s\S]*\} else \{ try executeSemantic\(command\) \}/)
  })
  it('mutes the iPhone output before a finished stop could release it', () => {
    expect(between(ios, 'private func armUrgentMute(', 'private func consumeUrgentMute(')).toMatch(/emergencyMuteNow\(\)\s*self\.emergencyLock\.unlock\(\)/)
    expect(ios).toContain('emergencyLock = NSRecursiveLock()')
  })
  it('drops an Android command that a stop overtook before it can be called stale', () => {
    const execute = between(android, 'private fun executeCommand(', 'internal fun getRunState(')
    const dropped = execute.indexOf('!NativeRemoteCoordinator.isCurrentCommand(epoch)'); const stale = execute.indexOf('isStaleCommand(')
    expect(dropped).toBeGreaterThan(0); expect(stale).toBeGreaterThan(dropped)
    expect(execute.slice(dropped, stale)).toContain('OvertakenByStopException()')
    expect(android).toMatch(/class OvertakenByStopException : NativeCommandException\(\s*"RECOVERABLE_REFUSAL"/)
    expect(execute.slice(dropped, stale)).not.toContain('emitFault')
  })
})
