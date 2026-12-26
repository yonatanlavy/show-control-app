import { source } from '../support/swift-policy'

const kotlin = source('modules/show-audio/android/src/main/java/app/showcontrol/audio/ShowAudioModule.kt')
const swift = source('modules/show-audio/ios/ShowAudioModule.swift')
/** What each function that the screen calls does, from its name to the next one. */
const functions = (text: string) => Object.fromEntries(text.split(/\n {4}AsyncFunction\("/).slice(1).map((part) => [part.slice(0, part.indexOf('"')), part]))
const expo = (file: string) => source(`node_modules/expo-modules-core/${file}`)

/** With its seek tools open, a rehearsal draws the wave of every song that starts, and arming the voice checks a big file, while the show can be pressed. */
describe('reading a whole recording', () => {
  it('would hold up every press, because Expo runs all functions one after another', () => {
    expect(expo('android/src/main/java/expo/modules/kotlin/AppContext.kt')).toContain('HandlerThread("expo.modules.AsyncFunctionQueue")')
    expect(expo('ios/Core/Functions/AsyncFunctionDefinition.swift')).toMatch(/defaultQueue = DispatchQueue\(label: "expo\.modules\.AsyncFunctionQueue", qos: \.\w+\)/)
  })
  it('never keeps a press waiting on Android', () => {
    const all = functions(kotlin); const slow = Object.keys(all).filter((name) => all[name]!.includes('AudioFileTools.'))
    expect(slow).toEqual(['probeMedia', 'sha256File', 'waveform'])
    // The words of a failure name the function, as Expo's own do; the app tells an unreadable file by them.
    for (const name of slow) expect(all[name]).toMatch(new RegExp(`promise: Promise -> readFile\\("${name}", promise${name === 'waveform' ? ', waves' : ''}\\) \\{ AudioFileTools\\.`))
    expect(kotlin).toMatch(/fun readFile\(.*lane: Executor = files,.*\) = lane\.execute \{/); expect(kotlin).toContain('"Call to function \'ShowAudio.$name\' has been rejected.')
    for (const name of ['dispatch', 'dispatchUrgent', 'previewCue', 'stopPreview']) expect(all[name]).not.toMatch(/files|waves/)
  })
  it('never keeps a press waiting on iPhone', () => {
    const all = functions(swift); const slow = Object.keys(all).filter((name) => /try self\.(probeMedia|hashFile|waveform)\(/.test(all[name]!))
    expect(slow).toEqual(['probeMedia', 'sha256File', 'waveform'])
    for (const name of slow) expect(all[name]).toContain(`}.runOnQueue(self.${name === 'waveform' ? 'waveQueue' : 'fileQueue'})`)
    for (const name of ['dispatch', 'dispatchUrgent', 'previewCue', 'stopPreview']) expect(all[name]).not.toMatch(/fileQueue|waveQueue/)
    expect(swift).toMatch(/private let fileQueue = DispatchQueue\(label: "app\.showcontrol\.audio\.files", qos: \.userInitiated\)/)
  })
})
