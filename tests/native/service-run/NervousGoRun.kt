package app.showcontrol.audio

import androidx.media3.exoplayer.ExoPlayer
import org.json.JSONArray
import org.json.JSONObject

/** A second GO on a song that has only just begun is the same nervous press. It must not skip the song. */
fun main(arguments: Array<String>) = onStage(arguments, "a second GO on a song that has only just begun") {
  for ((name, go) in listOf<Pair<String, Stage.() -> Unit>>("screen" to { press("GO") }, "remote" to { remote("GO") }, "voice" to { spoken("GO") })) {
    Stage(song("a"), song("b")).run {
      press("GO"); go(); play(0.1); go(); play(0.2)
      same(listOf(now, phase, sound.keys), listOf("a", "playing", setOf("a")), "A second GO from the $name changes nothing")
      check(answers.none { "REFUSAL" in it || "FAULT" in it } && faults.isEmpty()) { "It is accepted quietly: $answers" }
      play(0.3); go(); same(phase, "fading", "A real GO from the $name still moves on"); play(1.2); same(now, "b", "to the next song")
      go(); same(listOf(now, phase), listOf("b", "playing"), "Every song is protected"); play(0.5); go(); play(1.2); same(ready, "", "The last GO ends the show")
    }
  }
  // The protection starts when the song is heard, however long the phone took to open it.
  ExoPlayer.PREPARE_MS = 1_500
  Stage(song("a"), song("b")).run { press("GO").play(1.6).press("GO"); same(phase, "playing", "A slow start does not eat the protection"); play(0.4).press("GO"); same(phase, "fading", "and it does not last longer") }
  ExoPlayer.PREPARE_MS = 20
  Stage(song("a"), song("b")).run {
    press("GO").play(5.0).press("PAUSE").play(3.0).press("GO").play(0.1).press("GO"); same(listOf(now, phase), listOf("a", "playing"), "GO that resumes, pressed twice, only resumes")
    play(0.4).press("GO"); same(phase, "fading", "and then works as always")
  }
  // A song that began by itself is the one the performer was reaching for.
  Stage(song("a", 3), song("b", 60, "autoPlay" to true), song("c")).run { press("GO").play(3.1); same(now, "b", "The next song follows by itself"); press("GO"); same(listOf(now, phase), listOf("b", "playing"), "and the GO meant for it does not skip it") }
  // A sound shorter than the protection leaves nothing to skip.
  Stage(song("a", 1, "trimOutMs" to 150L), song("b")).run { press("GO").play(0.25); same(listOf(now, ready), listOf("", "b"), "The short sound is over"); press("GO").play(0.1); same(now, "b", "GO starts the next song at once") }
  // Everything else works from the first moment.
  for (type in listOf("PREVIOUS", "SKIP", "PANIC_FADE", "STOP_ALL", "PAUSE")) Stage(song("a"), song("b")).run {
    press("GO").play(5.0).press("GO").play(1.1); same(now, "b", "Song b has just begun"); press(type).play(2.5)
    check(sound.isEmpty() && (type == "PAUSE") == (phase == "paused")) { "$type must not wait: $phase $sound" }
  }
  Stage(song("a"), song("b"), others = listOf(song("hit"))).run { press("GO").play(0.1).press("TRIGGER_HIT", "cueId" to "hit").play(0.1); same(sound.keys, setOf("a", "hit"), "Hits are free too") }
  // A group is one song: its later parts do not protect it again.
  Stage(step("mix", "group", "children" to JSONArray().put(JSONObject().put("cueId", "x").put("offsetMs", 0L)).put(JSONObject().put("cueId", "y").put("offsetMs", 2_000L))), song("b"), others = listOf(song("x"), song("y"))).run {
    press("GO").play(0.2).press("GO"); same(listOf(now, phase), listOf("mix", "playing"), "A group is protected"); play(1.95); same(sound.keys, setOf("x", "y"), "Its second part has just begun"); press("GO"); same(phase, "fading", "and GO works")
  }
  // The older playlists keep their own rule: every GO starts the next song.
  Stage(song("a"), song("b"), mode = "legacyCueStack").run { press("GO").play(0.1).press("GO").play(0.1); same(sound.keys, setOf("a", "b"), "An older playlist is unchanged") }
}
