package app.showcontrol.audio

import android.content.Context
import android.os.TestClock
import androidx.media3.exoplayer.ExoPlayer

/** Stop and at once Play is how one hears a song from its start again. The second press comes while the audition before is still closing. */
fun main(arguments: Array<String>) = onStage(arguments, "Listen pressed while the audition before is still closing") {
  val context = object : Context() {}; val answers = mutableListOf<String>()
  fun listen(id: String, at: Long = 0) = ShowAudioRuntime.preview(context, song(id, 30).toString(), at, false, {}, { answers += "$id plays" }, { code, message -> answers += "$id $code $message" })
  fun stop() = ShowAudioRuntime.stopPreview { answers += "stopped" }
  /** Everything named so far is pressed before the phone gets to any of it. */
  fun heard(): Set<String> { TestClock.settle(); TestClock.advance(500, ExoPlayer::advance); return ExoPlayer.audible().keys }
  ShowAudioRuntime.shutdown({}, { _, _ -> }); TestClock.settle()
  listen("a"); same(heard(), setOf("a"), "The first audition")
  stop(); listen("a", 5_000); same(heard(), setOf("a"), "Stop and Play again: $answers"); same(answers.sorted(), listOf("a plays", "a plays", "stopped"), "Nothing was refused")
  // The last press counts, and every press gets its answer, or the page would wait for ever.
  answers.clear(); stop(); listen("a"); listen("b"); same(heard(), setOf("b"), "The later song: $answers"); same(answers.map { it.substringBefore(' ', it).let { id -> if (it.contains("PREVIEW_CANCELLED")) "$id cancelled" else it } }.sorted(), listOf("a cancelled", "b plays", "stopped"), "Answers")
  answers.clear(); stop(); listen("a"); stop(); same(heard(), emptySet<String>(), "Stop is the last press: $answers"); same(answers.count { it == "stopped" } to answers.count { it.contains("PREVIEW_CANCELLED") }, 2 to 1, "Answers: $answers")
  listen("a"); same(heard(), setOf("a"), "The next one is an ordinary one")
  // Going live ends the audition first. A Listen from before never comes back into the show.
  stop(); listen("b"); stop(); TestClock.settle()
  Stage(song("a"), song("b")).run { same(this.answers.last(), "prepared", "The show"); play(1.0); same(sound.keys, emptySet<String>(), "waits in silence"); press("GO").play(1.0); same(sound.keys, setOf("a"), "and plays its own song") }
}
