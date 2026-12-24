package app.showcontrol.audio

/** While Fade out all is heard, the show can say which song it is, however often the key is pressed. */
fun main(arguments: Array<String>) = onStage(arguments, "the fading song keeps its name after a second press") {
  for ((name, fade) in listOf<Pair<String, Stage.() -> Unit>>("screen" to { press("PANIC_FADE") }, "remote" to { remote("PANIC_FADE") }, "voice" to { spoken("PANIC_FADE") }))
    Stage(song("a"), song("b"), others = listOf(song("hit")), panicFadeMs = 6_000).run {
      press("GO").play(20.0); fade(); play(1.0); same(state["fadingCueId"], "a", "The first press from the $name names the song"); fade(); play(1.0)
      same(listOf(phase, state["fadingCueId"], sound.keys), listOf("fading", "a", setOf("a")), "The second one does not forget it")
      fade(); press("TRIGGER_HIT", "cueId" to "hit").play(6.0); same(listOf(phase, state["fadingCueId"], ready), listOf("ready", "", "b"), "Once it is silent the name is gone, also when a Hit goes on")
    }
  // Nothing of the song is left, only a Hit: there is no song to name.
  Stage(song("a", 6), song("b"), others = listOf(song("hit")), panicFadeMs = 6_000).run { press("GO").play(7.0).press("TRIGGER_HIT", "cueId" to "hit").play(1.0).press("PANIC_FADE").play(1.0).press("PANIC_FADE").play(0.5); same(state["fadingCueId"], "", "A Hit is not the song") }
}
