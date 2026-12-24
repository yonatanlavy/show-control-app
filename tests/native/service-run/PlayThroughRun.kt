package app.showcontrol.audio

/** One GO after another, and one Back. */
fun main(arguments: Array<String>) = onStage(arguments, "GO, its fade, the next song and Back to the exact place") {
  Stage(song("a"), song("b"), song("c")).run {
    same(answers, listOf("prepared"), "The show prepares"); same(phase, "ready", "It waits silently"); same(ready, "a", "The first song is ready")
    press("GO").play(8.0); same(sound.keys, setOf("a"), "GO plays the song"); same(phase, "playing", "It says so")
    press("GO").play(0.5); same(phase, "fading", "GO fades the old song"); check(sound.getValue("a") in 0.3f..0.7f) { "Half way through its fade: $sound" }
    play(1.0); same(sound.keys, setOf("b"), "The next song takes over"); same(back, "a@8.0", "Back keeps the exact place")
    press("PREVIOUS").play(1.0); same(sound.keys, emptySet<String>(), "Back is silent"); same(kept, "a@8.0", "and ready where the song was cut"); same(faults.size, 0, "Nothing failed")
  }
}
