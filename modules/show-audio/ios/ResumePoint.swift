import Foundation

/// Where a stopped run can continue. Position is cue-relative media time; nil
/// means the cue restarts from its own beginning (groups, idle selection).
struct ResumePoint: Equatable {
  let cueId: String
  let positionMs: Double?
  let durationMs: Double?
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
