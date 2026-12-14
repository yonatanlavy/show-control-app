package app.showcontrol.audio

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import java.nio.ByteBuffer
import java.nio.ByteOrder

@Suppress("DEPRECATION")
private fun nextSample(processor: PcmGainEnvelopeProcessor, frames: Int = 1): Int {
  val input = ByteBuffer.allocateDirect(frames * 2).order(ByteOrder.nativeOrder())
  repeat(frames) { input.putShort(10000) }; input.flip()
  processor.queueInput(input)
  val output = processor.output.order(ByteOrder.nativeOrder())
  var last = 0
  while (output.hasRemaining()) last = output.short.toInt()
  return last
}

/** Production place-keeping rules plus the real PCM timeline at a late start. */
@Suppress("DEPRECATION")
fun main() {
  fun stop(main: String?, active: Boolean, at: Long?, duration: Long?, next: String?, armed: ResumePoint? = null, loops: Boolean = false) =
    interruptedResumePoint(main, active, at, duration, loops, next, armed)

  check(stop("song", true, 83_250, 200_000, "next") == ResumePoint("song", 83_250, 200_000)) { "A call mid-song must keep the exact place" }
  check(stop("song", true, 0, 200_000, "next") == ResumePoint("song", null, 200_000))
  check(stop("song", true, 199_800, 200_000, "next") == ResumePoint("next", null, null)) { "A finished song must not replay its last moment" }
  check(stop("song", true, 199_800, 200_000, null) == ResumePoint("song", 199_800, 200_000)) { "The final song has no next cue" }
  check(stop("loop", true, 9_900, 10_000, "next", loops = true) == ResumePoint("loop", 9_900, 10_000)) { "A loop has no tail" }
  check(stop("song", true, 250_000, 200_000, null) == ResumePoint("song", 199_999, 200_000))
  check(stop("group", true, null, null, "next") == ResumePoint("group", null, null)) { "A group or pre-wait restarts as one cue" }
  check(stop("done", false, 10, 20, "next") == ResumePoint("next", null, null)) { "Between songs the next cue is kept" }
  check(stop(null, false, null, null, null) == null) { "A finished playlist has no place to continue" }

  // A second call while Ready-to-continue must not lose the first place.
  val armed = ResumePoint("song", 83_250, 200_000)
  check(stop(null, false, null, null, "song", armed) === armed)
  check(stop(null, false, null, null, "other", armed) == ResumePoint("other", null, null)) { "A newer deliberate selection wins" }
  check(stop("song", true, 90_000, 200_000, "next", armed) == ResumePoint("song", 90_000, 200_000))

  val order = listOf("one", "song")
  check(requestedResumePoint("song", 83_250, 200_000, order) == armed)
  for (bad in listOf(null, 0L, -5L, 200_000L, 900_000L)) check(requestedResumePoint("song", bad, 200_000, order) == ResumePoint("song", null, 200_000))
  check(requestedResumePoint("song", 10, null, order).positionMs == null)
  check(runCatching { requestedResumePoint("missing", 10, 100, order) }.isFailure) { "A cue outside this playlist must be refused" }

  // 44.1 kHz audio, fade-out from 60 s to 70 s, continued at 59 s. The start is
  // set before the decoder reports its rate, exactly as on the real path.
  val processor = PcmGainEnvelopeProcessor()
  processor.configureCue(1f, 5_000, 60_000, 10_000, PcmGainEnvelopeProcessor.Curve.LINEAR)
  processor.seekCueTimeline(59_000)
  processor.configure(AudioProcessor.AudioFormat(44_100, 1, C.ENCODING_PCM_16BIT)); processor.flush()
  check(nextSample(processor) == 10000) { "A continued song must not repeat its fade-in or start its fade-out early" }
  check(nextSample(processor, 44_099) == 10000)
  check(nextSample(processor, 44_100 * 5) in 4_990..5_010) { "The automatic fade-out moved after a late start" }
  processor.seekCueTimeline(10_000)
  check(nextSample(processor) == 10000) { "A configured processor must apply a seek immediately" }
  processor.configureCue(1f, 5_000, null, 0, PcmGainEnvelopeProcessor.Curve.LINEAR)
  check(nextSample(processor) == 0) { "A new cue must not inherit an old start position" }
  println("PASS resume point: exact place, finished/looped/grouped/idle cues, repeated interruption, envelope validation and 44.1 kHz fade timing")
}
