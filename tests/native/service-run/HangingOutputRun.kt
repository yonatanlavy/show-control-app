package app.showcontrol.audio

import androidx.media3.exoplayer.ExoPlayer

/** The phone's sound output hangs in the middle of a fade. The show must not wait for it. */
fun main(arguments: Array<String>) = onStage(arguments, "the sound output hangs while a song fades out") {
  fun Stage.hang(seconds: Double) { ExoPlayer.hanging = true; play(seconds); ExoPlayer.hanging = false }
  // Fade out all: the song is gone, GO is open for the next one, and nothing comes back with the output.
  Stage(song("a"), song("b")).run {
    press("GO").play(20.0).press("PANIC_FADE").play(0.5); same(phase, "fading", "Fade out all"); hang(4.0)
    same(listOf(phase, ready), listOf<Any?>("ready", "b"), "Two seconds after its time the fade is over"); play(1.0); same(sound.keys, emptySet<String>(), "The song does not come back")
    press("GO").play(1.0); same(sound.keys, setOf("b"), "GO starts the next song"); same(faults.size, 0, "Nothing failed")
  }
  // GO: the next song starts although the old one never finished its fade.
  Stage(song("a", fields = arrayOf("fadeOutMs" to 3_000L)), song("b")).run { press("GO").play(20.0).press("GO").play(1.0); hang(5.0); play(1.0); same(sound.keys, setOf("b"), "GO goes on to the next song") }
  // A hang that ends in time changes nothing, and a pause is not a hang.
  Stage(song("a"), song("b")).run { press("GO").play(20.0).press("PANIC_FADE").play(0.5); hang(1.5); same(phase, "fading", "Still in time"); play(1.0); check(sound.getValue("a") in 0.01f..0.5f) { "The fade goes on: $sound" }; play(1.0); same(phase, "ready", "and ends by itself") }
  Stage(song("a", fields = arrayOf("fadeOutMs" to 3_000L)), song("b")).run { press("GO").play(20.0).press("GO").play(1.0).press("PAUSE").play(30.0).press("RESUME").play(1.0); check(sound.getValue("a") in 0.2f..0.5f) { "After a long pause the fade goes on: $sound" }; play(2.0); same(sound.keys, setOf("b"), "and the next song starts") }
  // Songs fade exactly as long as they are told, however many effects start beside them.
  Stage(song("a", fields = arrayOf("fadeOutMs" to 12_000L)), song("b"), others = (1..6).map { song("h$it", 1) }).run { press("GO").play(20.0).press("GO"); repeat(6) { press("TRIGGER_HIT", "cueId" to "h${it + 1}").play(1.5) }; check(sound.getValue("a") in 0.2f..0.3f) { "After 9 of 12 seconds: $sound" }; play(3.5); same(sound.keys, setOf("b"), "Then the next song") }
}
