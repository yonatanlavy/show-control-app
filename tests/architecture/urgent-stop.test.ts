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
    expect(observer).toContain('if hardMuted || type == "STOP_ALL" && !current { self.finishUrgentStop(hardMuted: hardMuted); return }')
    expect(observer).not.toContain('restoreEmergencyOutputIfSafe')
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
