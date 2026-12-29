package app.showcontrol.audio

import java.io.File
import java.io.OutputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/*
 * Puts the parts of a combined song together. Only arithmetic on 16-bit samples: no Android, no clock, no player.
 * PcmMixer.swift does the same on iPhone, and tests/native/mix holds both to the same numbers.
 */

internal enum class MixCurve {
  LINEAR, SMOOTH, EQUAL_POWER;

  /** The shape of the player's own fades, so a part sounds as it did in the playlist. */
  fun rising(progress: Float): Float = when (this) {
    LINEAR -> progress
    SMOOTH -> progress * progress * (3f - 2f * progress)
    EQUAL_POWER -> sin(progress * PI.toFloat() / 2f)
  }
  fun falling(progress: Float): Float = when (this) {
    LINEAR, SMOOTH -> 1f - rising(progress)
    EQUAL_POWER -> cos(progress * PI.toFloat() / 2f)
  }

  companion object {
    fun named(name: String): MixCurve = when (name) { "linear" -> LINEAR; "equalPower" -> EQUAL_POWER; else -> SMOOTH }
  }
}

/** One decoded sound: 16-bit little-endian frames in [pcm], at the rate and channel count of the finished song. */
internal class MixVoice(
  val pcm: File,
  val startFrame: Long,
  val frames: Long,
  val gain: Float,
  val fadeInFrames: Long,
  val fadeInCurve: MixCurve,
  val fadeOutFrames: Long,
  val fadeOutCurve: MixCurve,
) {
  val endFrame = startFrame + frames

  fun levelAt(frame: Long): Float {
    var level = 1f
    if (frame < fadeInFrames) level = fadeInCurve.rising(frame.toFloat() / fadeInFrames)
    val left = frames - frame
    if (left <= fadeOutFrames) level = min(level, fadeOutCurve.falling(((fadeOutFrames - left).toFloat() / fadeOutFrames).coerceIn(0f, 1f)))
    return level * gain
  }
}

internal object PcmMixer {
  /** The loudness is decided once per block, and slides from one block to the next. */
  const val BLOCK = 256
  private const val WAV_HEADER = 44
  /** How fast the level comes back after two loud songs met, per block. */
  private const val RELEASE = 0.03f

  /**
   * Writes the frames [from] until [to] of the combined song as a WAV file.
   *
   * One sound alone passes through unchanged, bit for bit. Where several meet and would be louder than a file can hold,
   * the level steps back just ahead of the peak instead of being cut off.
   */
  fun writeWav(voices: List<MixVoice>, sampleRate: Int, channels: Int, from: Long, to: Long, out: OutputStream, onFrames: (Long) -> Unit, isCancelled: () -> Boolean) {
    require(channels in 1..2 && sampleRate > 0 && to > from) { "The combined song has no length." }
    val bytes = (to - from) * channels * 2
    require(bytes <= Int.MAX_VALUE.toLong() - WAV_HEADER) { "The combined song is too long." }
    out.write(wavHeader(sampleRate, channels, bytes.toInt()))
    val sources = voices.filter { it.endFrame > from && it.startFrame < to }.map { Source(it, channels) }
    try {
      var held: FloatArray? = null; var heldFrames = 0; var heldNeed = 1f; var level = 1f; var frame = from
      val encoded = ByteBuffer.allocate(BLOCK * channels * 2).order(ByteOrder.LITTLE_ENDIAN)
      var spare = FloatArray(BLOCK * channels)
      fun finish(samples: FloatArray, frames: Int, fromLevel: Float, toLevel: Float) {
        encoded.clear()
        for (index in 0 until frames) {
          val now = if (fromLevel == 1f && toLevel == 1f) 1f else fromLevel + (toLevel - fromLevel) * index / frames
          repeat(channels) { channel -> encoded.putShort((samples[index * channels + channel] * now).roundToInt().coerceIn(-32768, 32767).toShort()) }
        }
        out.write(encoded.array(), 0, encoded.position())
      }
      while (frame < to) {
        if ((frame - from) % (BLOCK * 64L) == 0L) { if (isCancelled()) throw MixCancelled(); onFrames(frame - from) }
        val frames = min(BLOCK.toLong(), to - frame).toInt(); val samples = spare; samples.fill(0f)
        sources.forEach { it.addTo(samples, frame, frames) }
        var peak = 0f
        for (index in 0 until frames * channels) peak = max(peak, abs(samples[index]))
        val need = if (peak > 32768f) 32767f / peak else 1f
        val waiting = held
        if (waiting == null) { level = need; spare = FloatArray(BLOCK * channels) }
        else {
          // Never louder than either block allows, and coming back only slowly.
          val next = minOf(heldNeed, need, level + RELEASE)
          finish(waiting, heldFrames, level, next); level = next; spare = waiting
        }
        held = samples; heldFrames = frames; heldNeed = need; frame += frames
      }
      held?.let { finish(it, heldFrames, level, min(level + RELEASE, heldNeed)) }
      onFrames(to - from)
    } finally { sources.forEach(Source::close) }
  }

  fun wavHeader(sampleRate: Int, channels: Int, bytes: Int): ByteArray = ByteBuffer.allocate(WAV_HEADER).order(ByteOrder.LITTLE_ENDIAN).apply {
    put("RIFF".toByteArray()); putInt(36 + bytes); put("WAVEfmt ".toByteArray()); putInt(16); putShort(1); putShort(channels.toShort())
    putInt(sampleRate); putInt(sampleRate * channels * 2); putShort((channels * 2).toShort()); putShort(16); put("data".toByteArray()); putInt(bytes)
  }.array()

  /** Reads one decoded sound in order, a quarter of a second at a time. */
  private class Source(private val voice: MixVoice, private val channels: Int) {
    private val file = RandomAccessFile(voice.pcm, "r")
    private val available = min(voice.frames, file.length() / (channels * 2))
    private val bytes = ByteArray(12_288 * channels * 2)
    private val buffer = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
    private var first = 0L
    private var last = 0L

    fun addTo(samples: FloatArray, frame: Long, frames: Int) {
      val begin = max(frame, voice.startFrame); val end = min(frame + frames, voice.startFrame + available)
      var at = begin
      while (at < end) {
        val inside = at - voice.startFrame
        if (inside < first || inside >= last) load(inside)
        if (last <= first) return
        val source = ((inside - first) * channels * 2).toInt(); val target = ((at - frame) * channels).toInt(); val level = voice.levelAt(inside)
        repeat(channels) { channel -> samples[target + channel] += buffer.getShort(source + channel * 2) * level }
        at += 1
      }
    }
    private fun load(inside: Long) {
      file.seek(inside * channels * 2)
      var read = 0; val wanted = min(bytes.size.toLong(), (available - inside) * channels * 2).toInt()
      while (read < wanted) { val count = file.read(bytes, read, wanted - read); if (count < 0) break; read += count }
      first = inside; last = inside + read / (channels * 2)
    }
    fun close() { runCatching { file.close() } }
  }
}

internal class MixCancelled : IllegalStateException("MIX_CANCELLED")

/**
 * From one sample rate to another, for the rare combined song made from files that differ. A windowed sinc with
 * [HALF] samples to each side, cut a little below the lower of the two limits, so nothing folds back into what is heard.
 */
internal class RateChanger(from: Int, to: Int, private val channels: Int) {
  private val divisor = gcd(from, to)
  private val up = to / divisor
  private val down = from / divisor
  private val table: FloatArray
  private var history = FloatArray(HALF * channels)
  private var historyFrames = HALF - 1
  /** The next output sample, in steps of one input sample divided by [up], counted from the first frame in [history]. */
  private var position = (HALF - 1).toLong() * up

  init {
    val cutoff = min(1.0, to.toDouble() / from) * 0.95
    table = FloatArray(up * HALF * 2)
    for (phase in 0 until up) {
      var sum = 0.0; val row = DoubleArray(HALF * 2)
      for (tap in 0 until HALF * 2) {
        val distance = tap - (HALF - 1) - phase.toDouble() / up; val angle = PI * distance * cutoff
        val sinc = if (abs(angle) < 1e-9) 1.0 else sin(angle) / angle
        val edge = (distance / HALF).coerceIn(-1.0, 1.0)
        row[tap] = sinc * (0.42 + 0.5 * cos(PI * edge) + 0.08 * cos(2 * PI * edge)); sum += row[tap]
      }
      for (tap in row.indices) table[phase * HALF * 2 + tap] = (row[tap] / sum).toFloat()
    }
  }

  /** Whatever of the new sound is finished. With [last], the tail as well. */
  fun change(samples: FloatArray, frames: Int, last: Boolean): FloatArray {
    val tail = if (last) HALF else 0
    val input = FloatArray((historyFrames + frames + tail) * channels)
    System.arraycopy(history, 0, input, 0, historyFrames * channels)
    System.arraycopy(samples, 0, input, historyFrames * channels, frames * channels)
    val total = historyFrames + frames + tail
    val ready = max(0L, ((total - HALF).toLong() * up - position + down - 1) / down).toInt()
    val output = FloatArray(ready * channels)
    for (index in 0 until ready) {
      val whole = (position / up).toInt(); val row = (position % up).toInt() * HALF * 2; val firstFrame = whole - (HALF - 1)
      repeat(channels) { channel ->
        var value = 0f
        for (tap in 0 until HALF * 2) value += input[(firstFrame + tap) * channels + channel] * table[row + tap]
        output[index * channels + channel] = value
      }
      position += down
    }
    val keep = min(total, total - min(total.toLong(), max(0L, position / up - (HALF - 1))).toInt()); val dropped = total - keep
    history = input.copyOfRange(dropped * channels, total * channels); historyFrames = keep; position -= dropped.toLong() * up
    return output
  }

  private companion object {
    const val HALF = 24
    fun gcd(a: Int, b: Int): Int = if (b == 0) a else gcd(b, a % b)
  }
}
