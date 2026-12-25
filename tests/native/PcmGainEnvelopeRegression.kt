package app.showcontrol.audio

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.roundToInt

/** Standalone JVM regression against the production Media3 PCM processor. */
@Suppress("DEPRECATION") // Compatibility harness uses the no-metadata flush entry point.
private fun processor(rate: Double = 1.0, fadeInMs: Long = 0): PcmGainEnvelopeProcessor =
  PcmGainEnvelopeProcessor().also {
    it.configureCue(1f, fadeInMs, null, 0, PcmGainEnvelopeProcessor.Curve.SMOOTH, rate)
    it.configure(AudioProcessor.AudioFormat(1000, 1, C.ENCODING_PCM_16BIT))
    it.flush()
  }

private fun samples(processor: PcmGainEnvelopeProcessor, frames: Int): List<Int> {
  val input = ByteBuffer.allocateDirect(frames * 2).order(ByteOrder.nativeOrder())
  repeat(frames) { input.putShort(10000) }
  input.flip()
  processor.queueInput(input)
  val result = mutableListOf<Int>()
  val output = processor.output.order(ByteOrder.nativeOrder())
  while (output.hasRemaining()) result += output.short.toInt()
  return result
}

fun main() {
  for (rate in listOf(0.7, 1.0, 2.0)) {
    val audio = processor(rate)
    var completions = 0
    audio.scheduleFadeToSilence(2000, PcmGainEnvelopeProcessor.Curve.SMOOTH) { completions += 1 }
    val halfway = (1000 * rate).roundToInt()
    samples(audio, halfway)
    val beforeLoop = samples(audio, 1).single()
    audio.restartCueTimeline()
    val afterLoop = samples(audio, 1).single()
    check(abs(beforeLoop - afterLoop) < 40) { "Loop reset must preserve the active fade at ${rate}x" }
    check(afterLoop in 4900..5100) { "A two-second real-time fade must be half complete after one second at ${rate}x" }
    val remaining = (2000 * rate).roundToInt() - halfway
    samples(audio, remaining + 2)
    check(completions == 1) { "A fade crossing a loop boundary must complete exactly once" }
    audio.restartCueTimeline()
    check(samples(audio, 20).all { it == 0 }) { "A completed safety fade must not restart audible audio on repeat" }
  }

  val rapidLoops = processor()
  var panicCompletions = 0
  rapidLoops.scheduleFadeToSilence(2000, PcmGainEnvelopeProcessor.Curve.SMOOTH) { panicCompletions += 1 }
  repeat(8) { samples(rapidLoops, 300); rapidLoops.restartCueTimeline() }
  check(panicCompletions == 1 && samples(rapidLoops, 1).single() == 0) { "A short loop must not outlive panic" }

  val muted = processor()
  samples(muted, 50)
  muted.emergencyMute()
  repeat(3) { muted.restartCueTimeline(); check(samples(muted, 50).all { it == 0 }) }
  muted.seekCueTimeline(1000)
  check(samples(muted, 50).all { it == 0 }) { "Looping and seeking must preserve emergency mute" }

  val seeking = processor()
  var seekCompletions = 0
  seeking.scheduleFadeToSilence(1000, PcmGainEnvelopeProcessor.Curve.SMOOTH) { seekCompletions += 1 }
  samples(seeking, 500)
  seeking.seekCueTimeline(0)
  check(samples(seeking, 1).single() in 4900..5100) { "Seek must not reset an active safety fade" }
  samples(seeking, 501)
  check(seekCompletions == 1) { "Seek must not lose fade completion" }

  val fadeIn = processor(fadeInMs = 1000)
  check(samples(fadeIn, 1).single() == 0)
  samples(fadeIn, 500)
  fadeIn.restartCueTimeline()
  check(samples(fadeIn, 1).single() in 4900..5100) { "A loop shorter than its fade-in goes on fading in: no jump to full level, no new start" }
  samples(fadeIn, 500); fadeIn.restartCueTimeline()
  check(samples(fadeIn, 1).single() == 10000) { "and then repeats at its set level" }

  val replaced = processor()
  var staleCompletions = 0
  var currentCompletions = 0
  replaced.scheduleFadeToSilence(1000, PcmGainEnvelopeProcessor.Curve.SMOOTH) { staleCompletions += 1 }
  samples(replaced, 500)
  replaced.scheduleFadeToSilence(1000, PcmGainEnvelopeProcessor.Curve.SMOOTH) { currentCompletions += 1 }
  replaced.restartCueTimeline()
  samples(replaced, 1001)
  check(staleCompletions == 0 && currentCompletions == 1) { "Replacing a fade must retain only its current completion" }

  // The editor turns a song down while it is heard.
  val levels = processor(); val curve = PcmGainEnvelopeProcessor.Curve.SMOOTH
  samples(levels, 700)
  levels.changeCueLevels(0.5f, 0, null, 0, 1.0)
  val slide = samples(levels, 40)
  check(slide.first() in 9_700..10_000 && slide.zipWithNext().all { (before, after) -> before - after in 0..300 }) { "A new level must slide in, not click: $slide" }
  check(slide.last() == 5_000 && samples(levels, 10).all { it == 5_000 }) { "and then stay" }
  // Turned up again in the middle of a slide: from where it is, never from an old level.
  levels.changeCueLevels(1f, 0, null, 0, 1.0); val middle = samples(levels, 10).last(); levels.changeCueLevels(0.25f, 0, null, 0, 1.0)
  check(kotlin.math.abs(samples(levels, 1).single() - middle) < 400) { "A slider moved quickly must not jump" }
  samples(levels, 30); check(samples(levels, 1).single() == 2_500)
  // The place and a running fade go on. A faster song reaches its automatic fade-out in source time.
  val ending = PcmGainEnvelopeProcessor().also { it.configureCue(1f, 0, 1_000, 1_000, PcmGainEnvelopeProcessor.Curve.LINEAR); it.configure(AudioProcessor.AudioFormat(1000, 1, C.ENCODING_PCM_16BIT)); it.flush() }
  samples(ending, 500); ending.changeCueLevels(1f, 0, 0, 1_000, 2.0)
  check(samples(ending, 1).single() in 7_450..7_550) { "At twice the speed a one-second fade-out covers two seconds of the song, counted from the same place" }
  val safety = processor(); var done = 0; safety.scheduleFadeToSilence(1000, curve) { done += 1 }; samples(safety, 500)
  safety.changeCueLevels(1f, 0, null, 0, 1.0); check(samples(safety, 1).single() in 4_900..5_100); samples(safety, 501); check(done == 1) { "A safety fade ends on time" }
  val silent = processor(); samples(silent, 10); silent.emergencyMute(); silent.changeCueLevels(4f, 0, null, 0, 1.0); check(samples(silent, 50).all { it == 0 }) { "A new level never lifts a mute" }
  check(listOf(0.69, 2.01, Double.NaN).all { rate -> runCatching { levels.changeCueLevels(1f, 0, null, 0, rate) }.isFailure } && samples(levels, 1).single() == 2_500) { "A refused speed changes nothing" }
  println("PASS production PCM: rate, repeated loops, panic completion, seek, emergency mute and a level changed while it is heard")
}
