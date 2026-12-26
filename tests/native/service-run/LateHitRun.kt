package app.showcontrol.audio

import androidx.media3.exoplayer.ExoPlayer

/** A Hit that does not wait open takes a moment. When Fade out all is pressed in that moment, the Hit must not begin after it. */
fun main(arguments: Array<String>) = onStage(arguments, "a Hit that was still opening when everything was faded out") {
  for ((name, fade) in listOf<Pair<String, Stage.() -> Unit>>("screen" to { press("PANIC_FADE") }, "remote" to { remote("PANIC_FADE") }, "voice" to { spoken("PANIC_FADE") })) {
    // The first four of the bank are open already, so these two are the ones after them.
    fun hits() = (1..4).map { song("early$it") } + listOf(song("hit"), song("other"))
    ExoPlayer.PREPARE_MS = 20
    Stage(song("a"), song("b"), others = hits()).run {
      press("GO").play(8.0).press("TRIGGER_HIT", "cueId" to "other").play(1.0); ExoPlayer.PREPARE_MS = 300; press("TRIGGER_HIT", "cueId" to "hit").play(0.1); fade()
      repeat(30) { play(0.1); check("hit" !in sound) { "The Hit began ${(it + 1) / 10.0} s after the fade-out from the $name: $sound" }; if (it == 9) check(sound.keys == setOf("a", "other") && sound.values.all { level -> level in 0.4f..0.6f }) { "What was already heard still fades: $sound" } }
      same(listOf(phase, ready, sound.keys, faults.size), listOf("ready", "b", emptySet<String>(), 0), "Then the show is ready")
    }
    // Nothing else sounds: the show is quiet and ready at once.
    Stage(song("a"), song("b"), others = hits()).run { press("TRIGGER_HIT", "cueId" to "hit").play(0.1); fade(); same(listOf(phase, state["fadingCueId"], state["activeVoiceCount"]), listOf("ready", "", 0), "Nothing to fade"); play(3.0); same(sound.keys, emptySet<String>(), "and nothing comes late"); press("GO").play(0.5); same(sound.keys, setOf("a"), "GO works") }
  }
  ExoPlayer.PREPARE_MS = 20
}
