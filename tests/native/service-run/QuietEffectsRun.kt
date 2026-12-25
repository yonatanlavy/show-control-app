package app.showcontrol.audio

import android.content.Context
import android.os.TestClock
import androidx.media3.exoplayer.ExoPlayer

/** Rain, wind and a heartbeat go round under a whole evening. The phone has nothing to tell about them until they start or end. */
fun main(arguments: Array<String>) = onStage(arguments, "looping effects under a song tell nothing the screen does not show") {
  val effects = listOf("rain", "wind", "heart"); fun effect(id: String) = song(id, 20, "endBehavior" to "loop")
  fun Stage.places() = events.filter { it["type"] == "PROGRESS" }.groupingBy { it["cueId"] }.eachCount()
  Stage(song("a", 300), song("b"), others = effects.map(::effect)).run {
    press("GO"); effects.forEach { press("TRIGGER_HIT", "cueId" to it) }; play(1.0); same(effects.filter { id -> events.any { it["type"] == "VOICE_START" && it["cueId"] == id } }, effects, "The start of every effect is told")
    events.clear(); play(60.0); same(sound.keys, setOf("a") + effects, "All of them sound")
    same(events.size, 1_200, "Messages in a minute: the song's place and the state, ten times a second"); same(places(), mapOf<Any?, Int>("a" to 600), "Places")
    press("STOP_ALL"); same(effects.filter { id -> events.any { it["type"] == "VOICE_END" && it["cueId"] == id } }, effects, "The end of every effect is told")
  }
  Stage(song("a", 300), others = listOf(effect("rain")), mode = "legacyCueStack").run { press("GO").press("TRIGGER_HIT", "cueId" to "rain").play(1.0); events.clear(); play(10.0); same(places().keys, setOf<Any?>("a", "rain"), "The cue stack of an older show tells what it told") }
  // The clock of an audition in the editor runs on.
  val told = mutableListOf<Map<String, Any?>>(); ShowAudioRuntime.shutdown({}, { _, _ -> }); TestClock.settle()
  ShowAudioRuntime.preview(object : Context() {}, song("a").toString(), 0, false, told::add, {}, { code, _ -> error(code) }); TestClock.settle(); told.clear(); TestClock.advance(10_000, ExoPlayer::advance); check(told.count { it["type"] == "PREVIEW_STATE" } in 100..102) { "An audition: ${told.size}" }
}
