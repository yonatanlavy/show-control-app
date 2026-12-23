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
  it('never locks an Android show from a remote, speech or the screen', () => {
    expect(between(android, 'private fun startSelectedOms(', 'private fun advanceOms(')).toContain('val id = show.cueOrder.getOrNull(selectedIndex) ?: return')
    expect(between(android, 'internal fun dispatchSemantic(', 'private fun executeSemantic(')).not.toContain('emitFault')
    expect(between(android, 'private fun executeCommand(', 'internal fun getRunState(')).toContain('if (code != "RECOVERABLE_REFUSAL") emitFault(code, message)')
  })
})
