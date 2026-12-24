package app.showcontrol.audio

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** GO near the end of a song: the old one ends before its fade-out would, and the next one must not wait for the rest of that fade. */
fun main(arguments: Array<String>) = onStage(arguments, "the next song after one that ended during its fade") {
  for ((name, go) in listOf<Pair<String, Stage.() -> Unit>>("screen" to { press("GO") }, "remote" to { remote("GO") }, "voice" to { spoken("GO") })) {
    // Two seconds are left of a song with an eight-second fade-out.
    Stage(song("a", 10, "fadeOutMs" to 8_000L), song("b")).run {
      press("GO").play(8.0); go(); play(1.5); same(sound.keys, setOf("a"), "GO from the $name lets the old song end"); play(0.7)
      same(listOf(now, phase, sound.keys), listOf("b", "playing", setOf("b")), "and the next song follows at once")
      check(Context.audio.focused) { "It owns the sound, so a call or another app can still stop it" }
      same(back, "a@8.0", "Back still knows the place"); play(8.0); same(listOf(now, sound.keys, faults.size), listOf("b", setOf("b"), 0), "Nothing comes late")
    }
  }
  // A whole fade is heard to its end, and a song without one makes room at once.
  Stage(song("a", 60, "fadeOutMs" to 3_000L), song("b")).run { press("GO").play(8.0).press("GO").play(2.8); same(sound.keys, setOf("a"), "The fade is not cut"); play(0.4); same(sound.keys, setOf("b"), "and then the next song"); check(Context.audio.focused) }
  Stage(song("a", 60, "fadeOutMs" to 0L), song("b"), song("c")).run { press("GO").play(8.0).press("GO").play(0.1); same(listOf(now, sound.keys), listOf("b", setOf("b")), "No fade"); same(state["hasPendingActions"], false, "and nothing is left waiting"); play(5.0).press("GO").play(1.1); same(now, "c", "and the change after it works as always") }
  // The parts of a group leave one by one: the last one decides.
  val mix = step("mix", "group", "children" to JSONArray().put(JSONObject().put("cueId", "x").put("offsetMs", 0L)).put(JSONObject().put("cueId", "y").put("offsetMs", 0L)))
  Stage(mix, song("b"), others = listOf(song("x", 60, "fadeOutMs" to 0L), song("y", 60, "fadeOutMs" to 2_000L))).run { press("GO").play(8.0).press("GO").play(1.0); same(sound.keys, setOf("y"), "One part still fades"); play(1.3); same(sound.keys, setOf("b"), "Then the next song") }
}
