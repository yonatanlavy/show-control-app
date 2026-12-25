package app.showcontrol.audio

/** A song and an effect are paused together. "Play again" and a song started by name begin at once, exactly as without the effect. */
fun main(arguments: Array<String>) = onStage(arguments, "a song started by name while a song and an effect are paused") {
  for ((name, start) in listOf<Triple<String, String, Stage.() -> Unit>>(
    Triple("Play again", "a") { press("REPLAY") }, Triple("a song started by name", "c") { press("START_SELECTED", "cueId" to "c") }, Triple("a spoken song", "c") { ShowAudioRuntime.semantic("{\"type\":\"PLAY\",\"cueId\":\"c\"}", {}, { code, _ -> answers += code }); android.os.TestClock.settle() }).map { it.first to (it.second to it.third) })
    for (effect in listOf(true, false)) Stage(song("a"), song("b"), song("c"), others = listOf(song("hit"))).run {
      val (wanted, press) = start; press("GO").play(8.0); if (effect) press("TRIGGER_HIT", "cueId" to "hit"); play(1.0).press("PAUSE").play(30.0); same(sound.keys, emptySet<String>(), "Paused"); press(); play(1.0)
      same(listOf(phase, now, sound.keys), listOf("playing", wanted, if (effect) setOf(wanted, "hit") else setOf(wanted)), "$name ends the pause${if (effect) ", and the paused effect goes on with it" else ""}"); same(faults.size, 0, "Nothing failed")
    }
  // Choosing without starting, and Back, stay silent and keep the pause for the effect.
  for (type in listOf("SELECT", "PREVIOUS")) Stage(song("a"), song("b"), others = listOf(song("hit"))).run { press("GO").play(8.0).press("TRIGGER_HIT", "cueId" to "hit").play(1.0).press("PAUSE").play(1.0); if (type == "SELECT") press("SELECT", "cueId" to "b") else press("PREVIOUS"); play(2.0); same(listOf(phase, sound.keys), listOf("paused", emptySet<String>()), "$type never starts a sound") }
}
