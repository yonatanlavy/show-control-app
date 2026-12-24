package app.showcontrol.audio

import android.content.Context
import android.os.TestClock
import androidx.media3.exoplayer.ExoPlayer

/** The editor changes loudness and speed while the audition plays. It never starts again, and never touches a prepared show. */
fun main(arguments: Array<String>) = onStage(arguments, "loudness and speed changed while an audition is heard") {
  val context = object : Context() {}; val events = mutableListOf<Map<String, Any?>>(); val answers = mutableListOf<Any?>()
  fun levels(gainDb: Double, rate: Double): Any? { ShowAudioRuntime.setPreviewLevels(gainDb, rate, { answers += it }, { code, _ -> answers += code }); TestClock.settle(); return answers.last() }
  fun audition(at: Long, paused: Boolean) { ShowAudioRuntime.preview(context, song("a", 30, "gainDb" to -6.0206).toString(), at, paused, events::add, { answers += "audition" }, { code, message -> answers += "$code $message" }); TestClock.settle() }
  fun play(seconds: Double) = TestClock.advance((seconds * 1000).toLong(), ExoPlayer::advance)
  fun position() = events.last { it["type"] == "PREVIEW_STATE" }["positionMs"] as Long
  ShowAudioRuntime.shutdown({}, { _, _ -> }); TestClock.settle()
  same(levels(0.0, 1.0), false, "Without an audition there is nothing to change")
  audition(5_000, false); play(1.0); same(answers.last(), "audition", "It plays"); check(ExoPlayer.audible().getValue("a") in 0.49f..0.51f && position() in 5_900L..6_000L)
  val generation = events.last()["generation"]
  same(levels(0.0, 1.0), true, "Louder"); play(0.1); check(ExoPlayer.audible().getValue("a") > 0.99f) { "is heard at once: ${ExoPlayer.audible()}" }
  same(levels(0.0, 2.0), true, "Faster"); val before = position(); play(1.0); check(position() - before in 1_900L..2_100L) { "goes on from the same place: $before to ${position()}" }
  same(levels(-20.0, 0.7), true, "Quieter and slower"); play(0.1); check(ExoPlayer.audible().getValue("a") in 0.09f..0.11f)
  same(events.last()["generation"], generation, "It is still the same audition")
  same(listOf(levels(0.0, 5.0), levels(Double.NaN, 1.0)), listOf<Any?>("PREVIEW_FAILED", "PREVIEW_FAILED"), "An impossible value is refused"); play(0.1); check(ExoPlayer.audible().getValue("a") in 0.09f..0.11f) { "and changes nothing" }
  ShowAudioRuntime.setPreviewPaused(true, {}, { _, _ -> }); TestClock.settle(); same(levels(0.0, 1.0), true, "While paused"); play(1.0); same(ExoPlayer.audible().size, 0, "it stays silent")
  ShowAudioRuntime.setPreviewPaused(false, {}, { _, _ -> }); play(0.1); check(ExoPlayer.audible().getValue("a") > 0.99f) { "and Play has the new level" }
  play(30.0); same(levels(0.0, 1.0), false, "An audition that has ended is left alone")
  audition(29_500, false); same(levels(-6.0206, 1.0), true, "In the song's own fade-out"); play(0.25); check(ExoPlayer.audible().getValue("a") in 0.1f..0.16f) { "the fade goes on: ${ExoPlayer.audible()}" }
  ShowAudioRuntime.stopPreview {}; TestClock.settle(); same(levels(0.0, 1.0), false, "Stopped")
  Stage(song("a"), song("b")).run { press("GO").play(2.0); val heard = sound; same(levels(-40.0, 1.0), "PREVIEW_FAILED", "A prepared show refuses the editor"); play(0.2); same(listOf(phase, sound), listOf("playing", heard), "and plays on unchanged") }
}
