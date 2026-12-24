package app.showcontrol.audio

/** A loop shorter than its fade-in comes in over the whole fade, across its repeats, and then stays at its level. */
fun main(arguments: Array<String>) = onStage(arguments, "a loop shorter than its fade-in") {
  for (rate in listOf(1.0, 2.0)) Stage(song("a", 2, "endBehavior" to "loop", "fadeInMs" to 6_000L, "playbackRate" to rate), song("b")).run {
    press("GO"); var before = 0f
    repeat(59) { play(0.1); val level = sound.getValue("a"); check(level - before in 0f..0.05f) { "It must come in evenly, but after ${(it + 1) / 10.0} s it went from $before to $level" }; before = level }
    play(0.3); repeat(60) { play(0.1); same(sound, mapOf("a" to 1f), "Once in, every repeat keeps the level") }
  }
  // A pause and a kept place in the middle of the fade-in change nothing about it.
  Stage(song("a", 2, "endBehavior" to "loop", "fadeInMs" to 6_000L), song("b")).run {
    press("GO").play(3.0).press("PAUSE").play(9.0).press("RESUME").play(0.1); check(sound.getValue("a") in 0.45f..0.55f) { "After a pause it goes on: $sound" }
  }
  // Moving the place before the first repeat still moves the fade-in with it.
  Stage(song("a", 8, "endBehavior" to "loop", "fadeInMs" to 4_000L), song("b"), purpose = "rehearsal").run {
    press("GO").play(3.0).press("SEEK_REHEARSAL", "cueId" to "a", "positionMs" to 1_000L).play(0.1); check(sound.getValue("a") in 0.23f..0.3f) { "Back to its first second: $sound" }
  }
}
