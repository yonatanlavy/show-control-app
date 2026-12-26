package app.showcontrol.audio

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.TestClock
import androidx.media3.exoplayer.ExoPlayer
import java.io.File

/** What comes next is open before it is asked for: never an old version of it, never one too many, and nothing of it is heard. */
fun main(arguments: Array<String>) = onStage(arguments, "the next song and the first effects are open before they are asked for") {
  fun Stage.wait(id: String): Int { var ms = 0; while (id !in sound && ms < 3_000) { play(0.01); ms += 10 }; return ms }
  /** What the show before left is closed while this one is made ready, so counting begins after that. */
  fun Stage.fresh(run: Stage.() -> Unit) { ExoPlayer.log.clear(); run() }
  fun opened(id: String) = ExoPlayer.log.count { it.startsWith("prepare $id ") }
  fun closed(id: String) = ExoPlayer.log.count { it.startsWith("release $id ") }
  fun open() = ExoPlayer.log.count { it.startsWith("prepare ") } - ExoPlayer.log.count { it.startsWith("release ") }
  ExoPlayer.PREPARE_MS = 400
  Stage(song("a"), song("b", 60, "autoPlay" to true), song("c")).fresh {
    play(1.0); same(sound.size, 0, "an open song is silent"); press("GO"); check(wait("a") <= 20) { "First GO" }; play(5.0).press("GO"); play(1.0); check(wait("b") <= 40) { "NEXT after its fade" }
    play(5.0).press("PREVIOUS").play(2.0).press("GO"); check(wait("a") <= 20) { "Back" }; same(faults.size, 0, "no fault")
  }
  // The file changed under the open player: the new one is read.
  Stage(song("x"), song("y")).fresh { play(1.0); File(Context.files, "x-60000.mp3").apply { writeText("another recording") }; press("GO"); check(wait("x") >= 300) { "opened again" }; same(opened("x"), 2, "read twice") }
  // GO before the song is open waits as before; a stop or a call closes what waits.
  Stage(song("p"), song("q")).fresh { press("GO"); check(wait("p") in 300..450) { "GO at once" }; play(2.0).press("STOP_ALL").play(2.0); same(sound.size, 0, "silent"); AudioManager.focusListener!!.onAudioFocusChange(-2); TestClock.settle(); play(1.0); same(phase, "interrupted", "call"); same(open(), 0, "nothing stays open") }
  // A crossfade enters with its own fade, so the song waits with that one. Pressed early, it is the plain song again.
  Stage(song("m", 10, "fadeOutMs" to 0L, "crossfadeEnabled" to true, "crossfadeMs" to 500L), song("n", 60, "autoPlay" to true, "fadeInMs" to 0L)).fresh {
    press("GO"); wait("m"); var last = 1f; while ("m" in sound) { last = sound["m"]!!; play(0.01) }; check(last < 0.15f && "n" in sound) { "The old song faded to its end, at $last" }
  }
  // An effect answers at once, also the same one again and again.
  Stage(song("a"), song("b"), others = (1..6).map { song("hit$it", 3) }).fresh {
    press("GO"); wait("a"); play(4.0); same((1..6).filter { opened("hit$it") == 1 }, listOf(1, 2, 3, 4), "the first four wait"); same(sound.keys, setOf("a"), "in silence")
    repeat(3) { press("TRIGGER_HIT", "cueId" to "hit2"); check(wait("hit2") <= 20) { "Hit ${it + 1}" }; play(4.0) }
    press("TRIGGER_HIT", "cueId" to "hit6"); check(wait("hit6") >= 300) { "one that does not wait opens on the press, as before" }; play(6.0)
    same(open(), 6, "the song, the next one and four effects"); same(faults.size, 0, "no fault")
  }
  // The phone runs out of memory: the effects make room, the show goes on.
  Stage(song("a"), song("b"), others = listOf(song("hit", 3))).fresh {
    press("GO"); wait("a"); play(3.0); same(open(), 3, "two songs and one effect"); service!!.onLowMemory(); TestClock.settle(); play(3.0); same(open(), 2, "two songs"); same(sound.keys, setOf("a"), "still playing")
    press("TRIGGER_HIT", "cueId" to "hit"); check(wait("hit") >= 300) { "opened on the press" }
  }
  // The phone sends its sound somewhere else: what waited for the old output opens again for the new one, unheard, and the song goes on.
  Stage(song("a"), song("b"), others = listOf(song("hit", 3))).fresh {
    press("GO"); wait("a"); play(3.0); same(listOf(opened("b"), opened("hit")), listOf(1, 1), "waiting")
    Context.audio.routed = listOf(AudioDeviceInfo(8)); play(4.0)
    same(listOf(opened("b"), opened("hit")), listOf(2, 2), "opened for the new output"); same(sound.keys, setOf("a"), "one song sounds"); same(open(), 3, "nothing is left of the old ones")
    press("GO"); play(1.0); check(wait("b") <= 40) { "NEXT on the new output" }; Context.audio.routed = null; same(faults.size, 0, "no fault")
  }
  // A stop is silent at once and closes everything a moment later.
  Stage(song("a"), song("b"), others = (1..4).map { song("hit$it", 3) }).fresh {
    press("GO"); wait("a"); play(4.0); press("STOP_ALL"); same(sound.size, 0, "silent"); play(3.0); val left = open(); press("GO"); check(wait("a") <= 400) { "GO after a stop" }; check(left <= 6) { "$left open while it waits" }
  }
  // A sound that cannot be opened says nothing until it is asked for, and is not tried over and over.
  Stage(song("a"), song("gone"), others = listOf(song("lost", 3))).fresh {
    File(Context.files, "gone-60000.mp3").delete(); File(Context.files, "lost-3000.mp3").delete(); press("GO"); wait("a"); play(5.0); same(listOf(opened("gone"), opened("lost")), listOf(0, 0), "not opened"); same(events.count { it["type"] == "TRANSITION_REFUSED" }, 0, "nothing said")
    press("GO").play(1.0); same(events.count { it["type"] == "TRANSITION_REFUSED" }, 1, "GO says it"); same(now, "a", "the song goes on")
  }
  // Sixty songs by themselves: never more than a few open, none left.
  ExoPlayer.PREPARE_MS = 20
  Stage(*(1..60).map { song("s$it", 3, "fadeOutMs" to 0L, "autoPlay" to true) }.toTypedArray()).fresh {
    press("GO"); var most = 0
    repeat(2100) { play(0.1); most = maxOf(most, open()) }
    check(most <= 3) { "$most players open" }; same((1..60).sumOf { opened("s$it") }, 60, "each opened once"); same((1..60).sumOf { closed("s$it") }, 60, "each closed")
  }
}
