package app.showcontrol.audio

/** Voice rules can wait up to an hour. A pause in that time must not turn "stop in three seconds" into a stop after Resume, or swallow "go on in two seconds". */
fun main(arguments: Array<String>) = onStage(arguments, "a spoken command whose delay meets a pause") {
  fun playing() = Stage(song("a"), song("b")).press("GO").play(20.0)
  for (type in listOf("STOP_ALL", "PANIC_FADE")) playing().run {
    spoken(type, 3_000).play(1.0).press("PAUSE").play(1.9); same(phase, "paused", "$type keeps its time"); play(0.2)
    same(listOf(phase, ready, back), listOf("ready", "b", "a@21.0"), "and comes in the pause, exactly when it was meant to"); press("RESUME").play(5.0); same(sound.keys, emptySet<String>(), "Resume finds nothing left over"); press("GO").play(5.0); same(listOf(now, phase), listOf("b", "playing"), "and nothing stops the next song")
  }
  for (type in listOf("RESUME", "GO")) {
    playing().run { press("PAUSE").play(60.0); spoken(type, 2_000).play(1.9); same(phase, "paused", "Said in the pause, $type waits for its delay"); play(0.2); same(listOf(phase, now, sound.keys), listOf("playing", "a", setOf("a")), "and then the same song goes on"); play(10.0); same(now, "a", "It stays there") }
    // The performer was quicker by hand.
    playing().run { press("PAUSE").play(5.0); spoken(type, 3_000).play(1.0).press("RESUME").play(6.0); same(listOf(phase, now), listOf("playing", "a"), "$type after a Resume by hand skips nothing") }
  }
  playing().run { spoken("PAUSE", 3_000).play(1.0).press("PAUSE").play(60.0).press("RESUME").play(10.0); same(phase, "playing", "A spoken Pause does not come back after Resume") }
  // GO said before the pause belongs to the song: it waits with it, and never sounds in the pause.
  playing().run { spoken("GO", 5_000).play(2.0).press("PAUSE").play(60.0); same(listOf(phase, sound.keys), listOf("paused", emptySet<String>()), "Silent in the pause"); press("RESUME").play(2.9); same(now, "a", "Three seconds were left"); play(1.3); same(now, "b", "and then it goes on") }
  // An older playlist keeps its own rule.
  Stage(song("a"), song("b"), mode = "legacyCueStack").run { press("GO").play(20.0); spoken("STOP_ALL", 3_000).play(1.0).press("PAUSE").play(10.0); same(phase, "paused", "An older playlist still waits"); press("RESUME").play(1.0); same(sound.keys, setOf("a"), "for Resume"); play(1.5); same(sound.keys, emptySet<String>(), "and then stops") }
}
