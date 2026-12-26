package app.showcontrol.audio

/** Two fingers, or the screen and a remote: Pause, and a Hit in the same moment. The Hit is dropped and the show goes on. */
fun main(arguments: Array<String>) = onStage(arguments, "a Hit pressed in the same moment as Pause") {
  for ((name, pause) in listOf<Pair<String, Stage.() -> Unit>>("screen" to { press("PAUSE") }, "remote" to { remote("PAUSE") }, "voice" to { spoken("PAUSE") }))
    Stage(song("a"), song("b"), others = listOf(song("hit"))).run {
      press("GO").play(8.0); pause(); press("TRIGGER_HIT", "cueId" to "hit").play(1.0)
      same(faults, emptyList<Map<String, Any?>>(), "Nothing locks the show after Pause from the $name"); check(answers.last().startsWith("RECOVERABLE_REFUSAL")) { "Only the Hit is refused: ${answers.last()}" }
      same(listOf(phase, sound.keys), listOf("paused", emptySet<String>()), "It stays paused"); press("RESUME").play(1.0); same(sound.keys, setOf("a"), "Resume brings the song back, without a late Hit")
      press("TRIGGER_HIT", "cueId" to "hit").play(1.0); same(sound.keys, setOf("a", "hit"), "and the Hit works again"); press("GO").play(2.0); same(now, "b", "GO too")
    }
  // An older playlist keeps its own rule.
  Stage(song("a"), song("b"), others = listOf(song("hit")), mode = "legacyCueStack").run { press("GO").play(2.0).press("PAUSE").press("TRIGGER_HIT", "cueId" to "hit"); check(answers.last().startsWith("ENGINE_PAUSED")) { "An older playlist is unchanged: ${answers.last()}" } }
}
