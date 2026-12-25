package app.showcontrol.audio

/** Cue IDs describe content; only the admitted primary voice can move the GO stack. */
internal fun isPrimaryMainVoice(voiceId: String, mainVoiceId: String?, mainTransport: Boolean): Boolean =
  mainTransport && voiceId == mainVoiceId

/** Autoplay controls automatic progression; an explicit GO starts the following song. */
internal fun shouldStartIncomingAfterAdvance(manualAdvance: Boolean, incomingAutoPlay: Boolean): Boolean =
  manualAdvance || incomingAutoPlay

/** Main selection cancels main audio and scheduled transport commands, preserving independent audio. */
internal fun survivesMainSelection(mainTransport: Boolean): Boolean = !mainTransport

/** Panic and stops go to the front of the command queue, ahead of anything pressed before them. */
internal fun isSafetyCommand(type: String): Boolean = type == "PANIC_FADE" || type == "STOP_ALL" || type == "STOP"

/** Whether the delay of a spoken command runs on during a pause. One that was said in the pause is about the pause, and a stop
 * that came minutes late, after Resume, would silence a song nobody wanted to stop. A GO said before the pause waits with its song. */
internal fun delayRunsInPause(paused: Boolean, type: String): Boolean =
  paused || type == "STOP_ALL" || type == "PANIC_FADE" || type == "PAUSE"

/**
 * Command IDs follow the order of the presses, so an ordinary command never runs behind a later one.
 * Two quick safety commands do arrive newest first. The older one still runs: silencing twice is
 * harmless, and it may be the full stop behind a gentler fade.
 */
internal fun isStaleCommand(id: Long, safety: Boolean, lastId: Long, lastOrderedId: Long): Boolean =
  if (safety) id == lastId || id < lastOrderedId else id <= lastId

internal fun isSemanticContextCurrent(
  commandGeneration: Long?,
  runGeneration: Long,
  capturedCueId: String?,
  selectedCueId: String,
): Boolean = (commandGeneration == null || commandGeneration == runGeneration) &&
  (capturedCueId == null || capturedCueId == selectedCueId)

/** Registration reports existing outputs asynchronously; an unchanged added
 * report is not a route change. Removal/noisy signals still fail silent even
 * before AudioManager's output list catches up, including a prepared silent run.
 */
internal fun shouldInvalidateAudioRoute(
  reason: String,
  previous: String,
  current: String,
  activePlayback: Boolean,
  preparedSession: Boolean,
): Boolean = (activePlayback || preparedSession) && (reason != "output_added" || previous != current)
