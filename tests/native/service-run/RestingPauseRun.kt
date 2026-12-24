package app.showcontrol.audio

/** A pause is for talking to the audience, sometimes for half an hour. The phone rests in it, and Resume finds everything as it was. */
fun main(arguments: Array<String>) = onStage(arguments, "a paused show does not keep the phone busy") {
  Stage(song("a", 300), song("b")).run {
    press("GO").play(10.0); events.clear(); play(10.0); same(events.size, 200, "While a song plays its place and the state are told ten times a second")
    press("PAUSE").play(1.0); events.clear(); play(60.0); check(events.size <= 120) { "A paused minute costs ${events.size} messages to the screen" }
    check(events.isNotEmpty() && events.all { it["type"] in listOf("PROGRESS", "RUN_STATE") }) { "A screen that opens in the pause still learns the state" }
    // After Resume the clock is awake at once, and only once.
    press("RESUME"); events.clear(); play(10.0); check(events.size in 199..202) { "After Resume: ${events.size}" }
    same(((events.last { it["type"] == "PROGRESS" }["positionMs"] as Long) + 50) / 100, 300L, "The song goes on from its place")
  }
  // A jump in a paused rehearsal is shown at once, not at the clock's next look.
  Stage(song("a", 300), purpose = "rehearsal").run { press("GO").play(10.0).press("PAUSE").play(2.25); events.clear(); press("SEEK_REHEARSAL", "cueId" to "a", "positionMs" to 120_000L); same(events.filter { it["type"] == "PROGRESS" }.map { it["positionMs"] }, listOf<Any?>(120_000L), "The place after a jump") }
  // The cue stack of older shows keeps its clock.
  Stage(song("a", 300), mode = "legacyCueStack").run { press("GO").play(10.0).press("PAUSE").play(1.0); events.clear(); play(10.0); same(events.size, 200, "An older show, paused") }
}
