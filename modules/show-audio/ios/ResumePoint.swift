import Foundation

/// Where a stopped run can continue. Position is cue-relative media time; nil
/// means the cue restarts from its own beginning (groups, idle selection).
struct ResumePoint: Equatable {
  let cueId: String
  let positionMs: Double?
  let durationMs: Double?
}

/// Frames of the file that have been played. The player counts in the rate of the output graph, which is built before any song
/// is known: taken as the file's own, a 48 kHz song on a 44.1 kHz graph would seem to run eight percent slow.
func framesPlayed(sampleTime: Double, clockRate: Double, fileRate: Double) -> Double {
  if clockRate <= 0 { return max(0, sampleTime) }
  return max(0, sampleTime * fileRate / clockRate)
}

/// A cue this close to its end has been heard; continuing means the next one.
private let resumeTailMs = 500.0

/// Captured once, before an unexpected stop releases the voices. This only
/// remembers a place in the immutable order: it never starts or schedules audio.
func interruptedResumePoint(mainCueId: String?, mainActive: Bool, mainPositionMs: Double?, mainDurationMs: Double?,
                            mainLoops: Bool, nextCueId: String?, armed: ResumePoint?) -> ResumePoint? {
  guard mainActive, let mainCueId else {
    // A second interruption before the operator pressed GO keeps the first place.
    if let armed, armed.cueId == nextCueId { return armed }
    return nextCueId.map { ResumePoint(cueId: $0, positionMs: nil, durationMs: nil) }
  }
  guard let mainPositionMs, let mainDurationMs, mainPositionMs.isFinite, mainDurationMs.isFinite, mainDurationMs > 0 else {
    return ResumePoint(cueId: mainCueId, positionMs: nil, durationMs: nil)
  }
  let position = min(max(0, mainPositionMs), max(0, mainDurationMs - 1))
  if !mainLoops, let nextCueId, mainDurationMs - position <= resumeTailMs { return ResumePoint(cueId: nextCueId, positionMs: nil, durationMs: nil) }
  return ResumePoint(cueId: mainCueId, positionMs: position > 0 ? position : nil, durationMs: mainDurationMs)
}

/// Validate an envelope request against this exact snapshot. An unknown cue is
/// refused (nil); an unusable position degrades to the beginning of the cue.
func requestedResumePoint(cueId: String, positionMs: Double?, durationMs: Double?, cueOrder: [String]) -> ResumePoint? {
  guard cueOrder.contains(cueId) else { return nil }
  guard let positionMs, let durationMs, positionMs.isFinite, durationMs.isFinite, positionMs > 0, positionMs < durationMs else {
    return ResumePoint(cueId: cueId, positionMs: nil, durationMs: durationMs)
  }
  return ResumePoint(cueId: cueId, positionMs: positionMs, durationMs: durationMs)
}

/// Length of the fade when the performer steps back, or chooses another song, while one plays.
let selectionFadeMs = 500.0

/// Where Back goes. No measured position means the cue starts from its own beginning.
struct BackTarget: Equatable {
  let index: Int
  var place: ResumePoint? = nil
  var hasPosition: Bool { place?.positionMs != nil }
}

/// The place a GO is about to cut, kept so that one Back can undo it. A song in
/// its last moment has been heard, so going back means its beginning.
func cutPlace(cueId: String, positionMs: Double?, durationMs: Double?, loops: Bool) -> ResumePoint? {
  guard let positionMs, let durationMs, positionMs.isFinite, durationMs.isFinite, positionMs > 0, durationMs > 0, positionMs < durationMs else { return nil }
  if !loops, durationMs - positionMs <= resumeTailMs { return nil }
  return ResumePoint(cueId: cueId, positionMs: positionMs, durationMs: durationMs)
}

/// Listening this long makes a started song a played one. Fading it out sooner takes the start back.
let heardSongMs: Double = 5_000

/// `songMs` is the whole song in real time, nil when that is unknown, as for a group. Half of a short sound is enough.
func songWasHeard(soundedMs: Double, songMs: Double?) -> Bool {
  if let songMs, songMs < heardSongMs * 2 { return soundedMs > 0 && soundedMs >= songMs / 2 }
  return soundedMs >= heardSongMs
}

/// The place in the list that is ready after the performer faded out or stopped everything. Nil leaves it as it is:
/// nothing was playing, a crossfade had just brought the next song in, or the song was hardly heard.
/// `goingTo` is where a GO or an automatic change that still fades the old song out was heading.
func readyAfterStop(selectedIndex: Int, mainStarted: Bool, goingTo: Int?, crossfading: Bool, soundedMs: Double, songMs: Double?) -> Int? {
  if !mainStarted { return nil }
  if let goingTo { return goingTo }
  if crossfading { return nil }
  if songWasHeard(soundedMs: soundedMs, songMs: songMs) { return selectedIndex + 1 }
  return nil
}

/// Back restores what was ready or playing before the current cue started, then
/// walks back: a kept place first becomes the beginning of the same cue, and after
/// that the previous cue. It only selects; nil means there is nothing further back.
func backTarget(selectedIndex: Int, mainActive: Bool, undo: BackTarget?, placeArmed: Bool) -> BackTarget? {
  if mainActive { return undo ?? BackTarget(index: max(0, selectedIndex - 1)) }
  // After Stop or a panic fade the last start can still be undone, unless that would change nothing.
  if let undo, !placeArmed, undo.index != selectedIndex || undo.hasPosition { return undo }
  if placeArmed { return BackTarget(index: selectedIndex) }
  return selectedIndex > 0 ? BackTarget(index: selectedIndex - 1) : nil
}

/// The clock looks at a song 40 times a second to catch its end, but tells the screen, the pictures and the voice control ten times, as Android
/// does. The 5 ms are what a timer may come early or late; without them every telling would wait for one look more.
func clockIsDue(last: Double, now: Double) -> Bool {
  return now - last >= 0.095
}

/// The screen and the pictures follow the song. Nobody asks where an effect is, and a looping one would say it ten times a second all evening.
func placeIsShown(mainTransport: Bool, previewing: Bool, contextual: Bool) -> Bool {
  return mainTransport || previewing || !contextual
}
