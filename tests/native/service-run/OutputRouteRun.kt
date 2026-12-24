package app.showcontrol.audio

import android.content.Context

/** The show says where the sound goes: from preparation on, after a change, and when only the routing moved. */
fun main(arguments: Array<String>) = onStage(arguments, "the output that carries the sound") {
  val audio = Context.audio; fun device(vararg types: Int) = types.map { android.media.AudioDeviceInfo(it) }
  for (version in listOf(30, 34)) {
    android.os.Build.VERSION.SDK_INT = version; audio.routed = null; audio.devices = device(1, 2, 18, 4)
    Stage(song("a"), song("b")).run {
      same(state["outputRoute"], "wired", "Android $version names the cable"); press("GO").play(6.0)
      audio.devices = device(1, 2, 18); audio.callback!!.onAudioDevicesRemoved(device(4).toTypedArray()); play(0.2)
      same(listOf(phase, kept, state["outputRoute"], sound.keys), listOf("interrupted", "a@6.0", "speaker", emptySet<String>()), "A pulled cable stops the show, and the phone names what is left")
      same(events.last { it["type"] == "RUN_STATE" }["outputRoute"], "speaker", "The screen hears about it")
      audio.devices = device(1, 2, 18, 4); audio.callback!!.onAudioDevicesAdded(device(4).toTypedArray()); play(0.2)
      same(listOf(phase, state["outputRoute"]), listOf("interrupted", "wired"), "The cable is back, the show still waits for the performer")
    }
  }
  audio.routed = device(8)
  Stage(song("a"), song("b")).run {
    same(state["outputRoute"], "bluetooth", "Android 13 and later says what media really uses"); press("GO").play(2.0); val before = events.size
    audio.routed = device(2); play(1.1); same(listOf(phase, state["outputRoute"]), listOf("playing", "speaker"), "The output switcher moved the sound without a word")
    check(events.drop(before).any { it["type"] == "RUN_STATE" && it["outputRoute"] == "speaker" }) { "The screen hears about it" }
    audio.routed = null; audio.devices = emptyList(); play(1.1); check("outputRoute" !in state) { "Unknown is left out" }
  }
  audio.devices = device(2)
}
