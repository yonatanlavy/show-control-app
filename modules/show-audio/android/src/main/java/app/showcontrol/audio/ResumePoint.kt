package app.showcontrol.audio

/** Where a stopped run can continue. Position is cue-relative media time;
 * null means the cue restarts from its own beginning (groups, idle selection). */
internal data class ResumePoint(val cueId: String, val positionMs: Long?, val durationMs: Long?)

/** A cue this close to its end has been heard; continuing means the next one. */
private const val RESUME_TAIL_MS = 500L

/** Captured once, before an unexpected stop releases the voices. This only
 * remembers a place in the immutable order: it never starts or schedules audio.
 */
internal fun interruptedResumePoint(
  mainCueId: String?,
  mainActive: Boolean,
  mainPositionMs: Long?,
  mainDurationMs: Long?,
  mainLoops: Boolean,
  nextCueId: String?,
  armed: ResumePoint?,
): ResumePoint? {
  if (!mainActive || mainCueId == null) {
    // A second interruption before the operator pressed GO keeps the first place.
    if (armed != null && armed.cueId == nextCueId) return armed
    return nextCueId?.let { ResumePoint(it, null, null) }
  }
  if (mainPositionMs == null || mainDurationMs == null || mainDurationMs <= 0) return ResumePoint(mainCueId, null, null)
  val position = mainPositionMs.coerceIn(0, mainDurationMs - 1)
  if (!mainLoops && nextCueId != null && mainDurationMs - position <= RESUME_TAIL_MS) return ResumePoint(nextCueId, null, null)
  return ResumePoint(mainCueId, position.takeIf { it > 0 }, mainDurationMs)
}

/** Validate an envelope request against this exact snapshot. An unknown cue is
 * an error; an unusable position degrades to the beginning of the same cue. */
internal fun requestedResumePoint(cueId: String, positionMs: Long?, durationMs: Long?, cueOrder: List<String>): ResumePoint {
  require(cueId in cueOrder) { "The resume cue is not part of this playlist." }
  val usable = positionMs != null && durationMs != null && positionMs > 0 && positionMs < durationMs
  return ResumePoint(cueId, if (usable) positionMs else null, durationMs)
}
