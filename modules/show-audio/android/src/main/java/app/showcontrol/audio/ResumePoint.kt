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

/** Length of the fade when the performer steps back, or chooses another song, while one plays. */
internal const val SELECTION_FADE_MS = 500L

/** About the least audio Media3's default output holds ahead of what is heard. */
internal const val OUTPUT_BUFFER_MS = 250L

/** Where Back goes. No measured position means the cue starts from its own beginning. */
internal data class BackTarget(val index: Int, val place: ResumePoint? = null) {
  val hasPosition: Boolean get() = place?.positionMs != null
}

/** The place a GO is about to cut, kept so that one Back can undo it. A song in
 * its last moment has been heard, so going back means its beginning. */
internal fun cutPlace(cueId: String, positionMs: Long?, durationMs: Long?, loops: Boolean): ResumePoint? {
  if (positionMs == null || durationMs == null || positionMs <= 0 || durationMs <= 0 || positionMs >= durationMs) return null
  if (!loops && durationMs - positionMs <= RESUME_TAIL_MS) return null
  return ResumePoint(cueId, positionMs, durationMs)
}

/** Listening this long makes a started song a played one. Fading it out sooner takes the start back. */
internal const val HEARD_SONG_MS = 5_000L

/** [songMs] is the whole song in real time, null when that is unknown, as for a group. Half of a short sound is enough. */
internal fun songWasHeard(soundedMs: Long, songMs: Long?): Boolean =
  soundedMs > 0 && soundedMs >= (if (songMs != null && songMs < HEARD_SONG_MS * 2) songMs / 2 else HEARD_SONG_MS)

/** The place in the list that is ready after the performer faded out or stopped everything. Null leaves it as it is:
 * nothing was playing, a crossfade had just brought the next song in, or the song was hardly heard.
 * [goingTo] is where a GO or an automatic change that still fades the old song out was heading. */
internal fun readyAfterStop(selectedIndex: Int, mainStarted: Boolean, goingTo: Int?, crossfading: Boolean, soundedMs: Long, songMs: Long?): Int? = when {
  !mainStarted -> null
  goingTo != null -> goingTo
  crossfading -> null
  songWasHeard(soundedMs, songMs) -> selectedIndex + 1
  else -> null
}

/** Back restores what was ready or playing before the current cue started, then
 * walks back: a kept place first becomes the beginning of the same cue, and after
 * that the previous cue. It only selects; null means there is nothing further back.
 */
internal fun backTarget(selectedIndex: Int, mainActive: Boolean, undo: BackTarget?, placeArmed: Boolean): BackTarget? = when {
  mainActive -> undo ?: BackTarget((selectedIndex - 1).coerceAtLeast(0))
  // After Stop or a panic fade the last start can still be undone, unless that would change nothing.
  undo != null && !placeArmed && (undo.index != selectedIndex || undo.hasPosition) -> undo
  placeArmed -> BackTarget(selectedIndex)
  selectedIndex > 0 -> BackTarget(selectedIndex - 1)
  else -> null
}
