package app.showcontrol.audio

import android.content.Context
import android.os.TestClock
import androidx.media3.exoplayer.ExoPlayer
import java.io.File

/** One effect with a damaged or lost file. It stays silent and says so; the song, GO and every other effect work on. */
fun main(arguments: Array<String>) = onStage(arguments, "a Hit that cannot be played") {
  fun Stage.goesOn(code: String, why: String) {
    same(faults, emptyList<Map<String, Any?>>(), "$why does not lock the show"); same(sound.keys, setOf("a"), "The song plays on")
    same(events.last { it["type"] == "TRANSITION_REFUSED" }.let { listOf(it["code"], it["cueId"], it["mainTransport"]) }, listOf<Any?>(code, "bad", false), "The screen hears which sound failed"); same(state["transitionRefusal"], null, "and not that the next song was refused")
    press("TRIGGER_HIT", "cueId" to "good").play(1.0); same(sound.keys, setOf("a", "good"), "Another effect works"); press("GO").play(2.0); same(listOf(now, phase), listOf("b", "playing"), "and so does GO")
  }
  for (wait in listOf(0L, 2_000L)) {
    fun hits() = listOf(song("bad", 60, "preWaitMs" to wait), song("good"))
    // The file opens, but its sound is damaged.
    Stage(song("a"), song("b"), others = hits()).run { press("GO").play(8.0).press("TRIGGER_HIT", "cueId" to "bad").play(wait / 1000.0 + 0.5); ExoPlayer.fail("bad"); TestClock.settle(); play(0.5); goesOn("DECODE_FAILED", "A damaged file") }
    // The file is gone since the show was prepared, or goes during the effect's own wait.
    for (press in listOf<Stage.() -> Unit>({ press("TRIGGER_HIT", "cueId" to "bad") }, { remote("STOP_ALL"); press("PREVIOUS").press("GO").play(1.0); ShowAudioRuntime.semantic("{\"type\":\"TRIGGER_HIT\",\"cueId\":\"bad\"}", {}, { code, _ -> answers += code }); TestClock.settle() }))
      Stage(song("a"), song("b"), others = hits()).run { press("GO").play(8.0); if (wait == 0L) File(Context.files, "bad-60000.mp3").delete(); press(); File(Context.files, "bad-60000.mp3").delete(); play(wait / 1000.0 + 0.5); goesOn("MEDIA_NOT_LOCAL", "A lost file") }
  }
  // The song itself is another matter: without it the show cannot go on by itself.
  Stage(song("a"), song("b")).run { press("GO").play(9.0); ExoPlayer.fail("a"); TestClock.settle(); same(listOf(phase, faults.isNotEmpty()), listOf("interrupted", true), "A damaged song still stops the show") }
  // An older playlist keeps its own rule.
  Stage(song("a"), song("b"), others = listOf(song("bad")), mode = "legacyCueStack").run { press("GO").play(2.0).press("TRIGGER_HIT", "cueId" to "bad").play(0.5); ExoPlayer.fail("bad"); TestClock.settle(); same(faults.map { it["code"] }, listOf<Any?>("DECODE_FAILED"), "An older playlist is unchanged") }
}
