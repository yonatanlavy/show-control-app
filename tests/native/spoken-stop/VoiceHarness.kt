package app.showcontrol.voice

import java.text.Normalizer
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import org.json.JSONObject

internal class Intent(val action: String) {
  var command = ""
  fun setPackage(name: String) = this
  fun putExtra(key: String, value: String): Intent { command = value; return this }
}
internal class Context(private val sent: MutableList<JSONObject>) {
  val packageName = "app.showcontrol"
  fun sendBroadcast(intent: Intent) { sent += JSONObject(intent.command) }
}
internal object SystemClock { var now = 10_000L; fun elapsedRealtime() = now }
/** Speech recognition that takes as long as the test wants: the show goes on while it works out the words. */
internal object WhisperNative {
  val spoken = mutableListOf<String>(); var meanwhile: () -> Unit = {}
  fun transcribe(state: Long, samples: FloatArray, language: String): Array<String> { val during = meanwhile; meanwhile = {}; during(); return arrayOf(spoken[samples[0].toInt()], "0.9") }
}
/** One thread: what comes while it works waits its turn. */
private object Worker {
  private val queue = ArrayDeque<() -> Unit>(); private var working = false
  fun execute(work: () -> Unit) { queue += work; if (working) return; working = true; try { while (queue.isNotEmpty()) queue.removeFirst()() } finally { working = false } }
}

/** The microphone and the player are doubles. The runner inserts the actual listening methods of the app. */
internal class VoiceHarness(private val rules: List<JSONObject>, private val locale: String = "en") {
  private val sent = mutableListOf<JSONObject>()
  private val owner = Context(sent)
  private val worker = Worker
  private val waiting = AtomicReference<Triple<FloatArray, SpeechMoment, Long>?>(null)
  // How a phrase took its turn before any could wait: with it, the checks also run against that older code and fail for the right reason.
  private val busy = AtomicBoolean(false)
  private val speech = ArrayList<Float>()
  private var silenceFrames = 0
  private val armed = AtomicBoolean(true)
  private val model = 1L
  private var calibrated = true
  private var detail = ""
  private var epoch = 1L
  private var runGeneration = -1L
  private var selectedCue = ""
  private var acceptedCommands = -1L
  private val boundSnapshot = Triple("show", "set", "revision")
  private var lastActionMs = Long.MIN_VALUE / 2
  private var utterance = 0L
  private val awaitingReceipts = mutableMapOf<String, String>()

  private fun emit(extra: Map<String, Any> = emptyMap()) = Unit
  private fun stop(reason: String) { armed.set(false); epoch++; detail = reason }

  fun player(song: String, commands: Long, generation: Long = 1, revision: String = "revision") =
    update(JSONObject(mapOf("type" to "RUN_STATE", "showId" to "show", "setId" to "set", "revisionId" to revision, "generation" to generation, "selectedCueId" to song, "nativeCommandId" to commands)))
  fun safetyStop() = update(JSONObject(mapOf("type" to "SAFETY_STOP", "reason" to "stop")))

  /** Says something, lets [meanwhile] happen before the words are known, and returns the commands that were sent. */
  fun say(words: String, after: Long = 5_000, meanwhile: VoiceHarness.() -> Unit = {}): List<String> {
    WhisperNative.meanwhile = { meanwhile() }
    SystemClock.now += after
    hear(words)
    return sent.map { it.getString("type") }.also { sent.clear() }
  }
  /** The end of a phrase, also while the one before it is still being worked out. */
  fun hear(words: String) { WhisperNative.spoken += words; speech += (WhisperNative.spoken.size - 1).toFloat(); phraseEnded(epoch) }
  private fun phraseEnded(capturedEpoch: Long) {
    // ACTUAL_PHRASE
  }

  // ACTUAL_UPDATE

  // ACTUAL_RECOGNIZED
}
