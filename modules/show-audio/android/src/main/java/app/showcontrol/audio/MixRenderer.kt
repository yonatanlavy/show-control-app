@file:androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)

package app.showcontrol.audio

import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.os.StatFs
import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.SonicAudioProcessor
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.OutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import org.json.JSONObject

/**
 * Makes one recording out of the parts of a combined song, before the show and never during one.
 *
 * Each part is decoded once and kept, so a moved join is only a new pass over sounds that are ready. The player of the
 * show knows nothing of this: what it gets is a finished file.
 */
internal object MixRenderer {
  private class Job(val total: Long) { val cancelled = AtomicBoolean(false); val done = AtomicLong(0) }
  private data class Sound(val file: File, val trimInMs: Long, val trimOutMs: Long, val rate: Double) {
    val key: String get() = "${file.path}|${file.length()}|${file.lastModified()}|$trimInMs|$trimOutMs|$rate"
  }
  private val jobs = ConcurrentHashMap<String, Job>()
  /** Asked to stop before it had begun. */
  private val stopped = ConcurrentHashMap.newKeySet<String>()

  fun progress(id: String): Double = jobs[id]?.let { min(1.0, it.done.get().toDouble() / max(1L, it.total)) } ?: 0.0
  fun cancel(id: String) { stopped += id; jobs[id]?.cancelled?.set(true) }
  fun cancelAll() { jobs.values.forEach { it.cancelled.set(true) } }
  private fun folder(context: Context) = File(context.cacheDir, "show-control-mix")
  /** The decoded sounds take 10 MB a minute. They are only needed while somebody is still changing the song. */
  fun release(context: Context) { if (jobs.isEmpty()) folder(context).deleteRecursively() }

  fun render(context: Context, json: String): Map<String, Any> {
    val request = JSONObject(json); val id = request.getString("jobId")
    val output = AudioFileTools.newFile(context, request.getString("outputUri"))
    val items = request.getJSONArray("parts").let { list -> (0 until list.length()).map(list::getJSONObject) }
    require(items.isNotEmpty()) { "A combined song needs at least one part." }
    val sounds = items.map { Sound(AudioFileTools.file(context, it.getString("uri")), it.getLong("trimInMs"), it.getLong("trimOutMs"), it.optDouble("playbackRate", 1.0)) }
    require(sounds.all { it.trimInMs >= 0 && it.trimOutMs > it.trimInMs && it.rate in 0.7..2.0 }) { "A part of the combined song has invalid cuts." }
    val formats = sounds.map { it.file }.distinct().associateWith(::formatOf)
    val sampleRate = formats.values.maxOf { outputRate(it.first) }; val channels = if (formats.values.any { it.second > 1 }) 2 else 1
    fun framesOf(milliseconds: Long) = milliseconds * sampleRate / 1_000
    val lengthMs = items.maxOf { it.getLong("startMs") + it.getLong("lengthMs") }
    val from = framesOf(request.optLong("fromMs", 0).coerceIn(0, lengthMs - 1)); val to = framesOf(request.optLong("toMs", lengthMs).coerceIn(0, lengthMs)).coerceAtLeast(from + 1)
    val cache = folder(context); cache.mkdirs()
    val decoded = sounds.distinct().associateWith { File(cache, "${digest("${it.key}|$sampleRate|$channels")}.pcm") }
    // Only what is heard between `from` and `to` has to be ready.
    val needed = sounds.filterIndexed { index, _ -> val start = framesOf(items[index].getLong("startMs")); start < to && start + framesOf(items[index].getLong("lengthMs")) > from }.toSet()
    val missing = needed.filterNot { decoded.getValue(it).isFile }
    fun soundingMs(sound: Sound) = ((sound.trimOutMs - sound.trimInMs) / sound.rate).toLong() + 1
    val bytesPerMs = sampleRate.toLong() * channels * 2 / 1_000 + 1
    val room = missing.sumOf { soundingMs(it) * bytesPerMs } + (to - from) * channels * 2 + SPARE_BYTES
    keepRoom(cache, decoded.values.toSet())
    if (min(StatFs(cache.path).availableBytes, StatFs(requireNotNull(output.parent)).availableBytes) < room) error("Not enough free storage to put the songs together.")
    val job = Job(missing.sumOf { framesOf(soundingMs(it)) } * DECODE_WEIGHT + (to - from)); jobs[id] = job
    try {
      if (stopped.remove(id)) throw MixCancelled()
      decodeAll(missing, decoded, sampleRate, channels, job)
      // A compressed file is often some hundredths of a second shorter than it says. Its fade ends where its sound does, and a song that follows it without a pause begins there.
      var earlier = 0L; var missingEnd = 0L
      val voices = items.mapIndexed { index, item ->
        if (item.optBoolean("follows")) earlier += missingEnd
        val planned = framesOf(item.getLong("startMs")); val length = framesOf(item.getLong("startMs") + item.getLong("lengthMs")) - planned; val start = max(0, planned - earlier); val pcm = decoded.getValue(sounds[index])
        missingEnd = if (pcm.isFile) (length - pcm.length() / (channels * 2)).takeIf { it in 1..sampleRate / 4L } ?: 0 else 0
        MixVoice(pcm, start, length - missingEnd, item.getDouble("gain").toFloat().coerceIn(0f, 1f),
          framesOf(item.optLong("fadeInMs", 0)), MixCurve.named(item.optString("fadeInCurve")), framesOf(item.optLong("fadeOutMs", 0)), MixCurve.named(item.optString("fadeOutCurve")))
      }
      val decodedShare = job.done.get(); val end = if (request.has("toMs")) to else max(from + 1, voices.maxOf { it.startFrame + it.frames })
      BufferedOutputStream(FileOutputStream(output), 256 * 1024).use { out ->
        PcmMixer.writeWav(voices, sampleRate, channels, from, end, out, { job.done.set(decodedShare + it) }, job.cancelled::get)
      }
      return mapOf("durationMs" to (end - from) * 1_000 / sampleRate, "bytes" to output.length(), "sampleRate" to sampleRate, "channels" to channels)
    } catch (error: Throwable) { output.delete(); throw error } finally { jobs.remove(id); stopped.remove(id) }
  }

  /** Three songs are decoded side by side, so three of them take hardly longer than the longest one. */
  private fun decodeAll(missing: List<Sound>, decoded: Map<Sound, File>, sampleRate: Int, channels: Int, job: Job) {
    if (missing.isEmpty()) return
    val lanes = Executors.newFixedThreadPool(missing.size.coerceAtMost((Runtime.getRuntime().availableProcessors() - 1).coerceIn(1, 3)))
    try {
      val running = missing.map { sound -> lanes.submit {
        val target = decoded.getValue(sound); val partial = File(target.path + ".part")
        try {
          BufferedOutputStream(FileOutputStream(partial), 256 * 1024).use { decode(sound, sampleRate, channels, it, job) }
          check(partial.renameTo(target)) { "The decoded sound could not be kept." }
        } catch (error: Throwable) { job.cancelled.set(true); partial.delete(); throw error }
      } }
      var failure: Throwable? = null
      running.forEach { work -> try { work.get() } catch (error: ExecutionException) { val cause = error.cause ?: error; if (failure == null || failure is MixCancelled) failure = cause } }
      failure?.let { throw it }
    } finally { lanes.shutdownNow() }
  }

  /** Older decoded sounds go first, and only when they take much of the phone. */
  private fun keepRoom(cache: File, wanted: Set<File>) {
    val others = cache.listFiles().orEmpty().filter { it !in wanted }.sortedBy(File::lastModified); var kept = others.sumOf(File::length)
    others.forEach { file -> if (kept > KEPT_BYTES || file.name.endsWith(".part") && jobs.isEmpty()) { kept -= file.length(); file.delete() } }
  }

  private fun formatOf(file: File): Pair<Int, Int> {
    val (extractor, format) = AudioFileTools.open(file)
    extractor.release()
    return format.getInteger(MediaFormat.KEY_SAMPLE_RATE) to format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
  }
  /** 44.1 and 48 kHz stay as they are. Half of either may be a file that really holds the double, and above 48 nothing is heard. */
  private fun outputRate(rate: Int): Int = when { rate == 44_100 || rate == 22_050 || rate == 11_025 -> 44_100; rate == 88_200 -> 44_100; else -> 48_000 }
  private fun digest(text: String) = MessageDigest.getInstance("SHA-256").digest(text.toByteArray()).joinToString("") { "%02x".format(it.toInt() and 255) }

  /** One sound between its cuts, at its speed, as 16-bit frames of the finished song. */
  private fun decode(sound: Sound, sampleRate: Int, channels: Int, out: OutputStream, job: Job) {
    val (extractor, format) = AudioFileTools.open(sound.file)
    val mime = requireNotNull(format.getString(MediaFormat.KEY_MIME))
    val decoder = try { MediaCodec.createDecoderByType(mime) } catch (error: Exception) { extractor.release(); throw error }
    try {
      // MP3 has no exact index: a jump lands somewhere near. Reading from the beginning is exact, and quick enough.
      val jumps = sound.trimInMs > PREROLL_MS && mime != MediaFormat.MIMETYPE_AUDIO_MPEG && mime != "audio/mpeg-L2" && mime != "audio/mpeg-L1"
      if (jumps) extractor.seekTo((sound.trimInMs - PREROLL_MS) * 1_000, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
      decoder.configure(format, null, null, 0); decoder.start()
      var writer: FrameWriter? = null; var frame = -1L; var inputEnded = false; var outputEnded = false; var emptyPolls = 0
      var rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE); var sourceChannels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT); var floats = false
      val info = MediaCodec.BufferInfo()
      while (!outputEnded) {
        if (job.cancelled.get()) throw MixCancelled()
        // The decoder is kept full, so it never waits for the next piece of the file.
        while (!inputEnded) {
          val index = decoder.dequeueInputBuffer(0)
          if (index < 0) break
          val size = extractor.readSampleData(requireNotNull(decoder.getInputBuffer(index)), 0)
          if (size < 0) { decoder.queueInputBuffer(index, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inputEnded = true }
          else { decoder.queueInputBuffer(index, 0, size, extractor.sampleTime, 0); extractor.advance() }
        }
        val index = decoder.dequeueOutputBuffer(info, if (inputEnded) 10_000 else 2_000)
        if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          val output = decoder.outputFormat
          sourceChannels = output.getInteger(MediaFormat.KEY_CHANNEL_COUNT); rate = output.getInteger(MediaFormat.KEY_SAMPLE_RATE)
          floats = output.containsKey(MediaFormat.KEY_PCM_ENCODING) && output.getInteger(MediaFormat.KEY_PCM_ENCODING) == android.media.AudioFormat.ENCODING_PCM_FLOAT
        } else if (index >= 0) {
          emptyPolls = 0
          val buffer = decoder.getOutputBuffer(index)?.order(ByteOrder.nativeOrder())
          if (buffer != null && info.size > 0) {
            buffer.position(info.offset); buffer.limit(info.offset + info.size)
            // After a jump the first buffer says where it landed; from then on frames are counted, never times.
            if (frame < 0) frame = if (jumps) info.presentationTimeUs * rate / 1_000_000 else 0
            val target = writer ?: FrameWriter(sound, rate, sampleRate, channels, out, job).also { writer = it }
            frame = target.take(buffer, frame, sourceChannels, floats)
            if (target.full) outputEnded = true
          }
          if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outputEnded = true
          decoder.releaseOutputBuffer(index, false)
        } else {
          emptyPolls += 1
          check(emptyPolls < 6_000) { "Audio decoding stopped responding." }
        }
      }
      requireNotNull(writer) { "Audio has no decoded samples." }.finish()
    } finally { runCatching { decoder.stop() }; decoder.release(); extractor.release() }
  }

  /** Takes decoded frames, keeps those between the cuts, and brings them to the channels, speed and rate of the finished song. */
  private class FrameWriter(sound: Sound, private val rate: Int, private val outputRate: Int, private val channels: Int, private val out: OutputStream, private val job: Job) {
    private val first = sound.trimInMs * rate / 1_000
    private val last = sound.trimOutMs * rate / 1_000
    var full = false; private set
    private val changer = if (rate == outputRate) null else RateChanger(rate, outputRate, channels)
    private val speed = if (sound.rate == 1.0) null else SonicAudioProcessor().apply {
      setSpeed(sound.rate.toFloat()); setPitch(1f)
      configure(AudioProcessor.AudioFormat(rate, this@FrameWriter.channels, C.ENCODING_PCM_16BIT)); flush(AudioProcessor.StreamMetadata.DEFAULT)
    }
    private var bytes = ByteBuffer.allocateDirect(0)

    fun take(source: ByteBuffer, start: Long, sourceChannels: Int, floats: Boolean): Long {
      val width = if (floats) 4 else 2; val frames = source.remaining() / (width * sourceChannels); val end = start + frames
      val from = max(first, start); val until = min(last, end)
      if (until > from) {
        val count = (until - from).toInt(); val samples = FloatArray(count * channels); val base = source.position()
        for (index in 0 until count) {
          val at = base + ((from - start).toInt() + index) * width * sourceChannels
          fun sample(channel: Int) = if (floats) source.getFloat(at + channel * 4) * 32768f else source.getShort(at + channel * 2).toFloat()
          if (channels == 1) samples[index] = sample(0)
          else {
            // The middle of a film's sound goes to both sides; its rooms at the back are left out.
            val middle = if (sourceChannels > 2) sample(2) * 0.707f else 0f; val left = sample(0) + middle; val right = (if (sourceChannels > 1) sample(1) else sample(0)) + middle
            val scale = if (sourceChannels > 2) 0.586f else 1f
            samples[index * 2] = left * scale; samples[index * 2 + 1] = right * scale
          }
        }
        stretch(samples, count)
      }
      if (end >= last) full = true
      return end
    }
    private fun stretch(samples: FloatArray, frames: Int) {
      val processor = speed ?: return resample(samples, frames, false)
      processor.queueInput(encode(samples, frames)); drain(processor)
    }
    private fun drain(processor: SonicAudioProcessor) {
      while (true) {
        val output = processor.output; if (!output.hasRemaining()) return
        output.order(ByteOrder.nativeOrder()); val frames = output.remaining() / (channels * 2)
        val samples = FloatArray(frames * channels) { output.short.toFloat() }
        resample(samples, frames, false)
      }
    }
    private fun resample(samples: FloatArray, frames: Int, last: Boolean) {
      if (changer == null) write(samples, frames) else changer.change(samples, frames, last).let { write(it, it.size / channels) }
    }
    private fun write(samples: FloatArray, frames: Int) {
      val encoded = encode(samples, frames, ByteOrder.LITTLE_ENDIAN); val array = ByteArray(encoded.remaining()); encoded.get(array)
      out.write(array); job.done.addAndGet(frames.toLong() * DECODE_WEIGHT)
    }
    private fun encode(samples: FloatArray, frames: Int, order: ByteOrder = ByteOrder.nativeOrder()): ByteBuffer {
      val size = frames * channels * 2
      if (bytes.capacity() < size) bytes = ByteBuffer.allocateDirect(size)
      bytes.clear(); bytes.order(order)
      for (index in 0 until frames * channels) bytes.putShort(samples[index].roundToInt().coerceIn(-32768, 32767).toShort())
      bytes.flip(); return bytes
    }
    fun finish() {
      speed?.let { it.queueEndOfStream(); drain(it); it.reset() }
      if (changer != null) resample(FloatArray(0), 0, true)
    }
  }

  private const val PREROLL_MS = 200L
  /** Decoding a second takes far longer than mixing one, and the number that is shown should say so. */
  private const val DECODE_WEIGHT = 8L
  private const val SPARE_BYTES = 32_000_000L
  private const val KEPT_BYTES = 500_000_000L
}
