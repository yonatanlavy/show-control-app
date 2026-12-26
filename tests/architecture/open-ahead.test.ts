import { source } from '../support/swift-policy'

const swift = source('modules/show-audio/ios/ShowAudioModule.swift')
const kotlin = source('modules/show-audio/android/src/main/java/app/showcontrol/audio/ShowAudioService.kt')
const body = (name: string) => { const start = swift.indexOf(`private func ${name}(`); expect(start).toBeGreaterThan(0); return swift.slice(start, swift.indexOf('\n  }\n', start)) }

/** Android's side is played on a simulated phone (tests/native/service-run/ReadySongRun.kt). The iPhone's is only read here. */
describe('the next song and the first effects, open before they are asked for on iPhone', () => {
  it('opens them where no press waits', () => {
    expect(swift).toMatch(/private let aheadQueue = DispatchQueue\(label: "app\.showcontrol\.audio\.ahead", qos: \.utility\)/)
    expect(body('keepOpenedAhead')).toContain('aheadQueue.async {'); expect(swift.match(/aheadQueue\.async/g)).toHaveLength(1)
    // Never while a song changes, in a listen from the editor, or after the show lost its sound.
    for (const condition of ['prepared', 'transportMode == "oms"', '!previewMode', 'safetyState == .normal', 'rootAdmission == nil', '!transitioning']) expect(body('keepOpenedAhead')).toContain(condition)
  })
  it('uses one only for the same part of the same file, and only once', () => {
    const take = body('takeOpenedAhead'); expect(take).toContain('openedAhead.removeValue(forKey: cueId)'); expect(take).toContain('opened.stamp == recordingStamp(recording)')
    expect(swift).toMatch(/struct CueRecording: Hashable \{\s+let uri: String\s+let trimInMs: Double\s+let trimOutMs: Double\?/); expect(swift).toMatch(/struct RecordingStamp: Hashable \{\s+let recording: CueRecording\s+let bytes: Int64\s+let modified: TimeInterval/)
    // A file that changes while it is read is not kept either.
    expect(body('openAhead')).toContain('recordingStamp(recording) == stamp ?')
  })
  it('forgets them all when a show is made ready, and holds as many effects as Android', () => {
    expect(body('prepareInternal')).toContain('forgetOpenedAhead()'); const count = Number(/private let hitsOpenAhead = (\d+)/.exec(swift)?.[1]); expect(count).toBe(Number(/const val HITS_OPEN = (\d+)/.exec(kotlin)?.[1])); expect(count).toBeLessThan(8)
  })
  it('does not read a recording again that passed the last time, but still checks what the cue asks for', () => {
    const validate = body('validateSnapshotAudioMedia'); expect(validate).toContain('passedRecordings.contains(stamp) { try validateCueLevels('); expect(validate).toContain('passedRecordings = passed')
  })
})
