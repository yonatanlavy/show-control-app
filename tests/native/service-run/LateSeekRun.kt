package app.showcontrol.audio

/** Two quick jumps near the end of a song in rehearsal: the first one ends the song, and the second one finds nothing to move. */
fun main(arguments: Array<String>) = onStage(arguments, "a jump in rehearsal after the song has ended") {
  fun Stage.jump(positionMs: Long) = press("SEEK_REHEARSAL", "cueId" to "a", "positionMs" to positionMs)
  Stage(song("a"), song("b"), purpose = "rehearsal").run {
    press("GO").play(8.0); jump(30_000).play(1.0); jump(59_999).play(0.1); same(listOf(now, ready), listOf("", "b"), "The jump to the end ended the song"); jump(59_999).play(1.0)
    same(faults, emptyList<Map<String, Any?>>(), "The second jump does not lock the rehearsal"); check(answers.last().startsWith("RECOVERABLE_REFUSAL")) { "It is refused quietly: ${answers.last()}" }
    same(listOf(phase, ready), listOf("ready", "b"), "The next song is ready"); press("GO").play(1.0); same(sound.keys, setOf("b"), "and GO plays it")
  }
  // GO has already moved on: the late jump belongs to the song before.
  Stage(song("a", 60, "fadeOutMs" to 0L), song("b"), purpose = "rehearsal").run { press("GO").play(8.0).press("GO").play(0.1); jump(30_000).play(1.0); same(listOf(now, phase, faults.size), listOf("b", "playing", 0), "It does not touch the new song") }
  // A show for an audience still refuses every jump, and an older playlist keeps its own rule.
  Stage(song("a"), song("b")).run { press("GO").play(2.0); jump(30_000); check(answers.last().startsWith("SEEK_REHEARSAL_ONLY")) { answers.last() } }
  Stage(song("a", 6), song("b"), mode = "legacyCueStack", purpose = "rehearsal").run { press("GO").play(7.0); jump(1_000); check(answers.last().startsWith("CUE_NOT_ACTIVE")) { "An older playlist is unchanged: ${answers.last()}" } }
}
