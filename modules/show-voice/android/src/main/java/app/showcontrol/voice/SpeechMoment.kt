package app.showcontrol.voice

/** What the player was doing when a phrase ended. The words come out a little later, and the song can change meanwhile. */
internal data class SpeechMoment(val generation: Long, val song: String, val commands: Long)

/**
 * A phrase belongs to the song it was said in, so it does nothing once that song is over. A stop or fade-out
 * still counts when the song changed by itself: it is for whatever is sounding now. After another command it
 * does not, because a late stop must not silence a song that was just started on purpose.
 */
internal fun phraseStillCounts(heard: SpeechMoment, now: SpeechMoment, type: String, delayMs: Long): Boolean =
  heard.generation == now.generation && heard.song == now.song ||
    heard.commands == now.commands && delayMs == 0L && (type == "STOP_ALL" || type == "PANIC_FADE")
