package app.showcontrol.audio

/** One effect too many. The app must say that eight sounds play already, not that the next song was refused and GO should be pressed again. */
fun main(arguments: Array<String>) = onStage(arguments, "one effect more than the phone can play") {
  val hits = (1..8).map { song("h$it") }
  fun Stage.said() = events.map { it["type"] }.filter { it in listOf("CAPACITY_REFUSAL", "TRANSITION_REFUSED", "FAULT") }
  for ((name, hit) in listOf<Pair<String, Stage.(String) -> Unit>>("screen" to { press("TRIGGER_HIT", "cueId" to it) }, "a rule" to { id -> ShowAudioRuntime.semantic("{\"type\":\"TRIGGER_HIT\",\"cueId\":\"$id\"}", {}, { code, _ -> answers += code }); android.os.TestClock.settle() }))
    Stage(song("a"), song("b"), others = hits).run {
      press("GO").play(8.0); for (index in 1..7) hit("h$index"); play(1.0); same(sound.size, 8, "Eight sounds play"); hit("h8"); play(1.0)
      same(said(), listOf<Any?>("CAPACITY_REFUSAL"), "The ninth, from the $name, says only that there are eight"); same(state["transitionRefusal"], null, "The next song was not refused"); same(sound.size, 8, "Everything plays on")
    }
  // While GO opens a song, its place is kept. An effect that would take it is refused in the same words, and the song comes.
  Stage(song("a", 60, "fadeOutMs" to 3_000L), song("b"), others = hits).run {
    for (index in 1..7) press("TRIGGER_HIT", "cueId" to "h$index"); play(1.0).press("GO").press("TRIGGER_HIT", "cueId" to "h8").play(1.0)
    same(said(), listOf<Any?>("CAPACITY_REFUSAL"), "The place of a song on its way is not given away"); check("a" in sound) { "$sound" }
  }
  // The next song itself, refused for the same reason, still says so.
  Stage(song("a", 5), song("b"), others = hits).run { for (index in 1..8) press("TRIGGER_HIT", "cueId" to "h$index"); play(1.0).press("GO").play(0.5); same(said(), listOf<Any?>("TRANSITION_REFUSED"), "GO with eight effects"); check(state["transitionRefusal"] != null) }
}
