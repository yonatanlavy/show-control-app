package app.showcontrol.audio

/** Pressing Fade out all again, or while GO still fades the old song, may end the sound sooner. It never keeps it longer. */
fun main(arguments: Array<String>) = onStage(arguments, "a second fade-out never makes the first one longer") {
  fun Stage.silentAfter(limit: Double): Double { var at = 0.0; while (sound.isNotEmpty() && at < limit) { play(0.05); at += 0.05 }; return at }
  for ((name, fade) in listOf<Pair<String, Stage.() -> Unit>>("screen" to { press("PANIC_FADE") }, "remote" to { remote("PANIC_FADE") }, "voice" to { spoken("PANIC_FADE") }))
    Stage(song("a"), song("b"), panicFadeMs = 10_000).run {
      press("GO").play(20.0); fade(); play(6.0); val before = sound.getValue("a"); fade(); play(0.05); check(sound.getValue("a") <= before) { "The $name's second press never makes it louder" }
      val more = silentAfter(12.0); check(more in 3.5..4.1) { "Ten seconds after the first press from the $name it must be silent, but the second press added ${more - 3.95} s" }
      play(0.5); same(listOf(phase, ready), listOf("ready", "b"), "and the show is ready")
    }
  // GO fades the old song within a second. A long fade-out pressed in the middle does not bring it back for ten.
  Stage(song("a"), song("b"), panicFadeMs = 10_000).run { press("GO").play(20.0).press("GO").play(0.5).press("PANIC_FADE"); val more = silentAfter(12.0); check(more <= 0.6) { "GO's fade had half a second left, but the song went on for $more s" }; play(0.5); same(phase, "ready", "Ready") }
  // A shorter second fade still wins, and speed counts in real seconds.
  Stage(song("a", 60, "playbackRate" to 2.0), song("b"), panicFadeMs = 8_000).run { press("GO").play(10.0).press("PANIC_FADE").play(2.0).press("PREVIOUS"); val more = silentAfter(12.0); check(more <= 0.6) { "Back is short: $more" } }
  Stage(song("a", 60, "playbackRate" to 2.0), song("b"), panicFadeMs = 8_000).run { press("GO").play(10.0).press("PANIC_FADE").play(4.0).press("PANIC_FADE"); val more = silentAfter(12.0); check(more in 3.7..4.1) { "At twice the speed the four seconds that were left stay four seconds: $more" } }
}
