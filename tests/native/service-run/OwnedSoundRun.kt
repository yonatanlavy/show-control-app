package app.showcontrol.audio

import android.content.Context
import android.media.AudioManager
import android.os.TestClock
import androidx.media3.exoplayer.ExoPlayer

/** The show owns the phone's sound from the first song to the last, also in the wait before a song that follows by itself. Only then can a call or another app stop it. */
fun main(arguments: Array<String>) = onStage(arguments, "the show owns the sound also after a wait between two songs") {
  val audio = Context.audio
  /** Android tells only the owner. */
  fun taken() { if (audio.focused) AudioManager.focusListener!!.onAudioFocusChange(AudioManager.AUDIOFOCUS_LOSS); TestClock.settle() }
  // A short song crosses over into one that waits five seconds before it plays: the old one is over long before.
  val pair = { arrayOf(song("a", 3, "crossfadeEnabled" to true, "crossfadeMs" to 500L), song("b", 60, "autoPlay" to true, "preWaitMs" to 5_000L), song("c")) }
  Stage(*pair()).run {
    press("GO").play(4.0); same(listOf(sound.keys, audio.focused), listOf(emptySet<String>(), true), "The wait is part of the show"); play(4.0)
    same(listOf(now, sound.keys, audio.focused), listOf("b", setOf("b"), true), "The next song plays and owns the sound"); play(6.0); taken()
    same(listOf(phase, sound.keys), listOf("interrupted", emptySet<String>()), "Another app that starts to play stops the show instead of playing over it")
  }
  Stage(*pair()).run { press("GO").play(4.0); taken(); play(6.0); same(listOf(phase, sound.keys), listOf("interrupted", emptySet<String>()), "Also during the wait") }
  // Silence that nothing follows belongs to nobody.
  Stage(*pair()).run { press("GO").play(4.0).press("STOP_ALL"); same(audio.focused, false, "After Stop all"); press("GO").play(4.0).press("PREVIOUS").play(1.0); same(audio.focused, false, "After Back") }
  Stage(song("a", 3), song("b")).run { press("GO").play(4.0); same(audio.focused, false, "After the end of a song") }
  ExoPlayer.PREPARE_MS = 20
  Stage(song("a", 3), song("b")).run {
    press("GO").play(2.0); ExoPlayer.PREPARE_MS = 9_000; press("GO").play(6.0); ExoPlayer.PREPARE_MS = 20
    same(listOf(sound.keys, audio.focused), listOf(emptySet<String>(), false), "After a next song that could not be opened")
  }
}
