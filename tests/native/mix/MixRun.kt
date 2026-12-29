package app.showcontrol.audio

import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.roundToInt
import kotlin.math.sin

/** Plays every case of cases.txt into a WAV file, and changes a tone from one rate to another. What comes out is judged elsewhere. */
fun main(arguments: Array<String>) {
  val folder = File(arguments[0]); val cases = File(arguments[1]).readLines().filter { it.isNotBlank() && !it.startsWith("#") }
  var index = 0; var sound = 0
  while (index < cases.size) {
    val (_, name, rate, channels, from, to) = cases[index].split(" ").let { it + List(6 - it.size) { "" } }.let { Case(it) }; index += 1
    val voices = mutableListOf<MixVoice>()
    while (index < cases.size && cases[index].startsWith("voice")) {
      val part = cases[index].split(" "); index += 1
      val frames = part[5].toLong(); val file = File(folder, "sound-${sound++}.pcm"); val bytes = ByteBuffer.allocate(frames.toInt() * channels * 2).order(ByteOrder.LITTLE_ENDIAN)
      for (frame in 0 until frames.toInt()) {
        val value = when (part[1]) { "sine" -> sin(2 * PI * part[2].toDouble() * frame / rate) * part[3].toDouble(); "ramp" -> (frame % 65_536) - 32_768.0; else -> part[3].toDouble() }.roundToInt().coerceIn(-32768, 32767)
        repeat(channels) { bytes.putShort((if (it == 0) value else -value).coerceIn(-32768, 32767).toShort()) }
      }
      file.writeBytes(bytes.array())
      voices += MixVoice(file, part[4].toLong(), frames, part[6].toFloat(), part[7].toLong(), MixCurve.named(part[8]), part[9].toLong(), MixCurve.named(part[10]))
    }
    var told = 0L
    File(folder, "$name.wav").outputStream().buffered().use { PcmMixer.writeWav(voices, rate, channels, from, to, it, { done -> check(done >= told); told = done }, { false }) }
    check(told == to - from)
  }
  // 44.1 to 48 kHz and back, in uneven pieces, as a decoder hands them over.
  for ((from, to) in listOf(44_100 to 48_000, 48_000 to 44_100, 22_050 to 44_100)) {
    val changer = RateChanger(from, to, 2); val output = ArrayList<Float>(); val total = from * 2; var at = 0; var step = 700
    while (at < total) {
      val count = minOf(step, total - at); step = step * 7 % 4099 + 1
      val piece = FloatArray(count * 2) { val frame = at + it / 2; (sin(2 * PI * (if (it % 2 == 0) 1_000 else 5_000) * frame / from) * 20_000).toFloat() }
      at += count; changer.change(piece, count, false).forEach { output += it }
    }
    changer.change(FloatArray(0), 0, true).forEach { output += it }
    val bytes = ByteBuffer.allocate(output.size * 2).order(ByteOrder.LITTLE_ENDIAN); output.forEach { bytes.putShort(it.roundToInt().coerceIn(-32768, 32767).toShort()) }
    File(folder, "rate-$from-$to.wav").writeBytes(PcmMixer.wavHeader(to, 2, bytes.capacity()) + bytes.array())
  }
  // Asked to stop: nothing more is written, and it says so.
  val stopped = runCatching { PcmMixer.writeWav(listOf(MixVoice(File(folder, "sound-0.pcm"), 0, 44_100, 1f, 0, MixCurve.SMOOTH, 0, MixCurve.SMOOTH)), 44_100, 2, 0, 44_100, File(folder, "stopped.wav").outputStream(), {}, { true }) }
  check(stopped.exceptionOrNull() is MixCancelled)
}

private data class Case(val word: String, val name: String, val rate: Int, val channels: Int, val from: Long, val to: Long) {
  constructor(parts: List<String>) : this(parts[0], parts[1], parts[2].toInt(), parts[3].toInt(), parts[4].toLong(), parts[5].toLong())
}
