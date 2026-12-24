package app.showcontrol.audio

import android.content.Context
import android.os.TestClock
import androidx.media3.exoplayer.ExoPlayer

/** A sound that is shorter than its own fade-out, or cut down to that by its start and end points, fades to silence and is never cut off. */
fun main(arguments: Array<String>) = onStage(arguments, "a sound shorter than its fade-out") {
  fun lastLevel(seconds: Double, play: (Double) -> Map<String, Float>): Float { var last = 0f; repeat((seconds * 100).toInt()) { play(0.01)["a"]?.let { last = it } }; return last }
  for (rate in listOf(0.7, 1.0, 2.0)) for ((what, sound) in listOf("a two-second sound" to song("a", 2, "fadeOutMs" to 5_000L, "playbackRate" to rate), "two seconds cut out of a song" to song("a", 60, "trimInMs" to 10_000L, "trimOutMs" to 12_000L, "fadeOutMs" to 30_000L, "playbackRate" to rate)))
    Stage(sound, song("b")).run {
      press("GO"); val last = lastLevel(3.0) { play(it).sound }
      check(last < 0.03f) { "$what at ${rate}x must fade out, but its last moment still had the level $last" }; same(listOf(now, ready), listOf("", "b"), "and it is over")
    }
  // A fade-out that fits is heard as before: full until it begins.
  Stage(song("a", 10, "fadeOutMs" to 4_000L), song("b")).run { press("GO").play(5.9); check(sound.getValue("a") > 0.99f); play(2.1); check(sound.getValue("a") in 0.45f..0.55f) { "Half way: $sound" } }
  // The editor hears the same, also after a new speed was set while it plays.
  val context = object : Context() {}
  ShowAudioRuntime.shutdown({}, { _, _ -> }); TestClock.settle()
  ShowAudioRuntime.preview(context, song("a", 2, "fadeOutMs" to 5_000L).toString(), 0, false, {}, {}, { code, message -> error("$code $message") }); TestClock.advance(500, ExoPlayer::advance)
  ShowAudioRuntime.setPreviewLevels(0.0, 1.5, {}, { code, message -> error("$code $message") }); TestClock.settle()
  val last = lastLevel(2.0) { TestClock.advance((it * 1000).toLong(), ExoPlayer::advance); ExoPlayer.audible() }; check(last < 0.03f) { "In the editor its last moment still had the level $last" }
}
