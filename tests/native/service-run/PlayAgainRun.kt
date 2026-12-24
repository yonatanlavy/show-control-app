package app.showcontrol.audio

/** A song played to its own end. "Play again" means that song, as after a fade-out, and never the next one that waits in silence. */
fun main(arguments: Array<String>) = onStage(arguments, "Play again after a song ended by itself") {
  for ((source, again) in listOf<Pair<String, Stage.() -> Unit>>("screen" to { press("REPLAY") }, "remote" to { remote("REPLAY") }))
    Stage(song("a", 6), song("b", 60)).run {
      press("GO").play(8.0); same(listOf(phase, ready, sound.keys), listOf("ready", "b", emptySet<String>()), "Song a is over and b waits")
      same(state["replayCueId"], "a", "The screen names the song that was heard"); again(); play(1.0)
      same(listOf(now, sound.keys), listOf("a", setOf("a")), "Play again from the $source"); same(faults.size, 0, "Nothing failed")
      // Its undo leads to the song that was waiting, and GO after it goes on in order.
      press("PREVIOUS").play(2.0); same(ready, "b", "Back undoes it"); press("GO").play(3.0); same(listOf(now, state["replayCueId"]), listOf("b", "b"), "Once b plays, it is the one to play again")
    }
  // Also after the last song, when nothing waits any more.
  Stage(song("a", 6)).run { press("GO").play(8.0); same(phase, "stopped", "The show is over"); press("REPLAY").play(1.0); same(listOf(now, sound.keys), listOf("a", setOf("a")), "The last song again") }
  // A next song that starts by itself is on stage, so it is the one that is meant.
  Stage(song("a", 6), song("b", 60, "autoPlay" to true)).run { press("GO").play(9.0); same(state["replayCueId"], "b", "The song that followed by itself"); press("REPLAY").play(1.0); same(now, "b", "starts again") }
}
