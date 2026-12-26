package app.showcontrol.audio

import android.os.TestClock
import androidx.media3.exoplayer.ExoPlayer
import org.json.JSONArray
import org.json.JSONObject

/** Fade out all and Stop all finish a song that was really heard. The next one waits, and Back returns to the exact place. */
fun main(arguments: Array<String>) = onStage(arguments, "a song finished by a fade or stop") {
  val presses = listOf<Triple<String, String, Stage.() -> Unit>>(
    Triple("screen", "PANIC_FADE") { press("PANIC_FADE") }, Triple("remote", "PANIC_FADE") { remote("PANIC_FADE") }, Triple("voice", "PANIC_FADE") { spoken("PANIC_FADE") }, Triple("late voice", "PANIC_FADE") { spoken("PANIC_FADE", 500).play(0.5) },
    Triple("screen", "STOP_ALL") { press("STOP_ALL") }, Triple("remote", "STOP_ALL") { remote("STOP_ALL") }, Triple("voice", "STOP_ALL") { spoken("STOP_ALL") }, Triple("late voice", "STOP_ALL") { spoken("STOP_ALL", 500).play(0.5) })
  for ((source, type, stop) in presses) {
    val name = "$type from the $source"; val fades = type == "PANIC_FADE"; val late = if (source == "late voice") 0.5 else 0.0
    // Even a next song that follows by itself stays silent.
    Stage(song("a"), song("b", 60, "autoPlay" to true), song("c")).run {
      press("GO").play(12.0); stop()
      same(listOf(now, ready, state["nextCueId"], state["currentCueIndex"], state["nextCueIndex"]), listOf("", "b", "c", -1, 2), "$name makes the next song ready at once")
      same(listOf(back, kept), listOf("a@${12.0 + late}", "none"), "$name keeps the exact place for Back")
      same(listOf(phase, state["fadingCueId"], sound.keys), if (fades) listOf("fading", "a", setOf("a")) else listOf("ready", "", emptySet<String>()), "$name says what is still heard")
      stop(); same(ready, "b", "A second press does not skip a song"); play(0.5); press("STOP_ALL").play(4.0)
      same(listOf(phase, ready, state["fadingCueId"], sound.keys), listOf("ready", "b", "", emptySet<String>()), "Silence, and nothing starts by itself")
      press("PREVIOUS"); same(listOf(ready, kept), listOf("a", "a@${12.0 + late}"), "Back returns to the cut"); press("GO").play(2.0)
      same(sound.keys, setOf("a"), "GO continues it"); check(((state["resumePoint"]) == null) && back == "a@${12.0 + late}") { "The place was used: $back" }
      // Two seconds after continuing at 0:12 is a mistake, however late in the song that is.
      stop(); same(listOf(ready, back), listOf("a", "a@${12.0 + late}"), "A short second try keeps the song and its first place")
      same(faults.size, 0, "Nothing failed: $faults")
    }
    // Hardly heard: the start was the mistake, and its undo stays.
    Stage(song("a"), song("b"), song("c")).run {
      press("GO").play(8.0).press("GO").play(3.0); same(now, "b", "Song b has played for two seconds"); stop(); play(4.0)
      same(listOf(phase, ready, back), listOf("ready", "b", "a@8.0"), "$name keeps a song that was hardly heard, and Back still undoes its start")
    }
    // The last song: the show is complete, as after its natural end.
    Stage(song("a")).run {
      press("GO").play(6.0); stop(); play(4.0); same(listOf(phase, ready, back), listOf("stopped", "", "a@${6.0 + late}"), "$name after the last song ends the show")
      press("GO"); remote("GO"); spoken("GO"); play(1.0); same(listOf(phase, sound.keys, faults.size), listOf("stopped", emptySet<String>(), 0), "GO after the end does nothing and locks nothing")
      press("PREVIOUS").press("GO").play(1.0); same(sound.keys, setOf("a"), "and Back brings the last song back")
    }
    // Nothing playing, or only a Hit: neither the song nor its kept place moves.
    Stage(song("a"), song("b"), others = listOf(song("hit"))).run {
      press("GO").play(9.0).press("GO").play(2.0).press("PREVIOUS").play(1.0); val place = kept; same(place, "a@9.0", "Back armed the cut place")
      press("TRIGGER_HIT", "cueId" to "hit").play(8.0); stop(); same(state["fadingCueId"], "", "A Hit is not the song"); play(4.0); stop()
      same(listOf(phase, ready, kept, sound.keys), listOf("ready", "a", place, emptySet<String>()), "$name on a Hit leaves the list alone")
    }
    // A song and a Hit stop together, and the song decides.
    Stage(song("a"), song("b"), others = listOf(song("hit"))).run { press("GO").play(3.0).press("TRIGGER_HIT", "cueId" to "hit").play(4.0); stop(); play(4.0); same(listOf(ready, sound.keys), listOf("b", emptySet<String>()), "$name stops both and moves on") }
    // Paused songs keep the place they were paused at, and the pause itself is not listening. DelayedVoiceRun.kt plays the delay of a voice rule through a pause.
    if (late == 0.0) Stage(song("a"), song("b")).run { press("GO").play(7.0).press("PAUSE").play(30.0); stop(); play(1.0); same(listOf(phase, ready, back), listOf("ready", "b", "a@7.0"), "$name while paused") }
    if (late == 0.0) Stage(song("a"), song("b")).run { press("GO").play(4.0).press("PAUSE").play(30.0); stop(); play(1.0); same(listOf(phase, ready), listOf("ready", "a"), "Time on pause does not count") }
    // Replay means the song that has just gone.
    Stage(song("a"), song("b")).run { press("GO").play(9.0); stop(); play(4.0); press("REPLAY").play(1.0); same(listOf(now, sound.keys), listOf("a", setOf("a")), "Replay after $name"); check((((events.last { it["type"] == "PROGRESS" })["positionMs"]) as Long) < 2_000) { "It starts again from its beginning" } }
    Stage(song("a"), song("b")).run { press("GO").play(9.0); stop(); play(4.0); press("GO").play(6.0).press("REPLAY").play(1.0); same(now, "b", "and once another song has played, Replay means that one") }
  }
  for (type in listOf("PANIC_FADE", "STOP_ALL")) {
    // While GO still fades the old song out, the song it was heading to becomes ready, however short the old one was.
    for (heard in listOf(2.0, 20.0)) Stage(song("a"), song("b"), song("c")).run { press("GO").play(heard).press("GO").play(0.4).press(type).play(4.0); same(listOf(phase, ready, back), listOf("ready", "b", "a@$heard"), "$type during GO's fade"); press(type).play(3.0); same(ready, "b", "stays there") }
    Stage(song("a"), song("b")).run { press("GO").play(9.0).press("GO").play(3.0).press("GO").play(0.4).press(type).play(4.0); same(listOf(phase, ready, back), listOf("stopped", "", "b@2.0"), "$type during the last GO") }
    // A song that is still being opened, or counting down, has not been left.
    Stage(song("a", 60, "preWaitMs" to 3_000L), song("b")).run { press("GO").play(1.0).press(type).play(5.0); same(listOf(phase, ready, sound.keys), listOf("ready", "a", emptySet<String>()), "$type in the countdown keeps that song") }
    Stage(song("a"), song("b", 60, "preWaitMs" to 3_000L)).run { press("GO").play(9.0).press("GO").play(2.5).press(type).play(5.0); same(listOf(phase, ready, back), listOf("ready", "b", "a@9.0"), "$type in the next song's countdown") }
    // Automatic crossfade: before the incoming song sounds, while both do, and after it has taken over.
    val pair = { arrayOf(song("a", 12, "crossfadeEnabled" to true, "crossfadeMs" to 6_000L), song("b", 60, "autoPlay" to true), song("c")) }
    Stage(*pair()).run { press("GO").play(6.5); same(sound.keys, setOf("a", "b"), "Both songs overlap"); press(type).play(4.0); same(listOf(ready, back), listOf("b", "a@start"), "$type in a crossfade keeps the incoming song") }
    Stage(*pair()).run { press("GO").play(11.5); same(sound.keys, setOf("a", "b"), "A long overlap"); press(type).play(4.0); same(ready, "b", "$type never skips it, however long the crossfade") }
    Stage(*pair()).run { press("GO").play(14.0).press(type).play(4.0); same(listOf(ready, back), listOf("c", "b@8.0"), "$type after the crossfade finishes the new song") }
    // Loops, short sounds and faster songs count what was heard.
    Stage(song("a", 2, "endBehavior" to "loop"), song("b")).run { press("GO").play(11.0).press(type).play(4.0); same(listOf(ready, back), listOf("b", "a@1.0"), "$type finishes a loop") }
    Stage(song("a", 4), song("b")).run { press("GO").play(2.1).press(type).play(4.0); same(ready, "b", "Half of a short sound is enough") }
    Stage(song("a", 4), song("b")).run { press("GO").play(1.5).press(type).play(4.0); same(ready, "a", "Less than half is not") }
    Stage(song("a", 60, "playbackRate" to 2.0), song("b")).run { press("GO").play(3.0).press(type).play(4.0); same(ready, "a", "Six seconds of a song in three seconds is still a slip") }
    // A group has no single position, so Back means its beginning.
    val mix = { step("mix", "group", "children" to JSONArray().put(JSONObject().put("cueId", "x").put("offsetMs", 0L)).put(JSONObject().put("cueId", "y").put("offsetMs", 2_000L))) }
    Stage(song("a"), mix(), song("b"), others = listOf(song("x"), song("y"))).run { press("GO").play(9.0).press("GO").play(7.5).press(type).play(4.0); same(listOf(phase, ready, back), listOf("ready", "b", "mix@start"), "$type finishes a group") }
    Stage(song("a"), mix(), song("b"), others = listOf(song("x"), song("y"))).run { press("GO").play(9.0).press("GO").play(4.0).press(type).play(4.0); same(listOf(ready, back), listOf("mix", "a@9.0"), "unless it was hardly heard") }
    // The last half second of a song has been heard, so Back means its beginning.
    Stage(song("a", 12), song("b")).run { press("GO").play(11.7).press(type).play(4.0); same(listOf(ready, back), listOf("b", "a@start"), "$type in the last moment") }
    // A place armed for GO survives.
    Stage(song("a"), song("b")).run { press("GO").play(9.0).press(type).play(4.0).press("PREVIOUS"); val place = kept; press(type).play(1.0); same(listOf(ready, kept), listOf("a", place), "$type leaves an armed place alone") }
    // An older playlist keeps its own rule: the song stays current and GO goes on from its own pointer.
    Stage(song("a"), song("b"), song("c"), mode = "legacyCueStack").run { press("GO").play(9.0).press(type).play(4.0); same(listOf(state["nextCueId"], state["selectedCueId"]), listOf("b", "a"), "An older playlist is unchanged"); press("GO").play(1.0); same(sound.keys, setOf("b"), "and goes on") }
    Stage(song("a", 6), song("b"), others = listOf(song("hit")), mode = "legacyCueStack").run { press("GO").play(7.0).press("TRIGGER_HIT", "cueId" to "hit").play(1.0).press("PANIC_FADE").play(0.5); same(state["fadingCueId"], "", "and never claims that its ended song is fading") }
  }
  // Pause during the fade means silence now. The song was already left, so GO starts the next one and never its last moment.
  Stage(song("a"), song("b"), song("c")).run {
    press("GO").play(20.0).press("PANIC_FADE").play(0.5).press("PAUSE").play(5.0)
    same(listOf(phase, ready, back, sound.keys, state["fadingCueId"]), listOf("ready", "b", "a@20.0", emptySet<String>(), ""), "Pause ends the fade")
    press("GO").play(1.0); same(listOf(now, sound.keys), listOf("b", setOf("b")), "and GO starts the song that waits")
  }
  Stage(song("a"), song("b"), mode = "legacyCueStack").run { press("GO").play(9.0).press("PANIC_FADE").play(0.5).press("PAUSE").play(1.0); same(phase, "paused", "An older playlist still pauses inside its fade") }
  // Play again names what it starts: the song on stage, the one a fade or stop has finished, or the one that was hardly heard.
  Stage(song("a"), song("b"), song("c")).run {
    fun replays(cue: String, why: String) = same(state["replayCueId"], cue, "Play again means $why")
    replays("a", "the song that is ready"); press("GO").play(20.0); replays("a", "the song on stage"); press("PANIC_FADE").play(0.5); replays("a", "the song that fades out"); play(3.0); replays("a", "the song that has just gone")
    press("GO").play(3.0).press("STOP_ALL").play(1.0); replays("b", "a song that was hardly heard"); press("REPLAY").play(1.0); same(now, "b", "and starts exactly that one")
  }
  // Back, Skip and a chosen song work while the fade is still heard.
  Stage(song("a"), song("b"), song("c")).run { press("GO").play(9.0).press("PANIC_FADE").play(0.5).press("PREVIOUS"); same(listOf(ready, kept, state["fadingCueId"]), listOf("a", "a@9.0", ""), "Back during the fade"); play(1.0); same(listOf(phase, sound.keys), listOf("ready", emptySet<String>()), "is silent soon") }
  Stage(song("a"), song("b"), song("c")).run { press("GO").play(9.0).press("PANIC_FADE").play(0.5).press("START_SELECTED", "cueId" to "c").play(0.2); same(listOf(now, sound.keys, state["fadingCueId"]), listOf("c", setOf("c"), ""), "A song started by name ends the fade") }
  // A Hit started during the fade plays on, and the show is ready as soon as the song is gone.
  Stage(song("a"), song("b"), others = listOf(song("hit"))).run { press("GO").play(9.0).press("PANIC_FADE").play(0.5).press("TRIGGER_HIT", "cueId" to "hit").play(3.0); same(listOf(phase, ready, state["fadingCueId"], sound.keys), listOf("ready", "b", "", setOf("hit")), "The fade ends with its song"); press("GO").play(0.2); same(now, "b", "and GO is open") }
  // A stop or fade cue, a call, a lost output and a broken file are not the performer's own stop.
  Stage(song("a"), song("b"), others = listOf(step("cut", "stop", "selector" to all()))).run { press("GO").play(9.0).press("TRIGGER_HIT", "cueId" to "cut").play(1.0); same(listOf(phase, ready), listOf("ready", "a"), "A stop cue leaves the song ready") }
  Stage(song("a"), song("b")).run {
    press("GO").play(9.0); android.media.AudioManager.focusListener!!.onAudioFocusChange(-1); TestClock.settle()
    same(listOf(phase, kept), listOf("interrupted", "a@9.0"), "A call keeps the place"); press("STOP_ALL"); same(kept, "a@9.0", "also when the performer presses Stop during it")
  }
  Stage(song("a"), song("b"), song("c")).run {
    press("GO").play(9.0).press("PANIC_FADE").play(0.5); android.media.AudioManager.focusListener!!.onAudioFocusChange(-1); TestClock.settle()
    same(listOf(phase, kept), listOf("interrupted", "b@start"), "A call during the fade waits at the song that is ready, not one further")
  }
  Stage(song("a"), song("b")).run { press("GO").play(9.0); ExoPlayer.fail("a"); TestClock.settle(); same(listOf(phase, kept), listOf("interrupted", "a@9.0"), "A broken file keeps the place") }
}
