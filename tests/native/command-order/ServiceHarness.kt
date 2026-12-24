package app.showcontrol.audio

import org.json.JSONException
import org.json.JSONObject

/** A command looper that runs only when told to, so a test decides what is still waiting in the queue. */
internal class HeldQueue {
  private val waiting = ArrayDeque<Runnable>()
  fun post(work: Runnable): Boolean = waiting.add(work)
  fun postAtFrontOfQueue(work: Runnable): Boolean { waiting.addFirst(work); return true }
  fun run() { while (waiting.isNotEmpty()) waiting.removeFirst().run() }
}
internal object SystemClock { fun elapsedRealtime() = 0L }
internal open class NativeCommandException(val code: String, override val message: String) : IllegalStateException(message)
internal class OvertakenByStopException : NativeCommandException("RECOVERABLE_REFUSAL", "Overtaken")
internal class Player(private val log: MutableList<String>) { fun prepare() = Unit; fun play() { log += "SOUND" } }
internal class Voice(val id: String, val player: Player, val envelope: Any = Any(), val mayAutoFollowMainStack: Boolean = true, val rootEpoch: Long? = null)
internal class Gate { val epoch = 0L; fun admits(epoch: Long, explicit: Boolean) = true }
private const val VOICE_LIMIT = 8
internal data class PreparedShow(val transportMode: String, val cueOrder: List<String>, val sessionPurpose: String)

/** Engine doubles only record what reached them. The runner inserts the actual command methods of the service. */
internal class CommandOrderService(mode: String = "oms") {
  val commands = HeldQueue()
  val main = HeldQueue()
  val log = mutableListOf<String>()
  var prepared: PreparedShow? = PreparedShow(mode, listOf("song"), "performance")
  private var lastCommandId = -1L
  private var lastOrderedCommandId = -1L
  private var nativeSequence = 0L
  private var triggerGeneration = 1L
  private var recoveryRequired = false
  private var previewMode = false
  private var resumePoint: Any? = null
  private var goIndex = 0
  private var selectedIndex = 0
  private var mainCueId: String? = null
  private var mainVoiceId: String? = null
  private var mainRootEpoch = 0L
  private var enginePaused = false
  private var explicitRecoveryEpoch: Long? = null
  private val interruptionGate = Gate()
  private val voices = linkedMapOf<String, Voice>()
  private val onVoiceStarted = mutableMapOf<String, () -> Unit>()
  private val processors = mutableListOf<Any>()
  private val hasActiveVoices = java.util.concurrent.atomic.AtomicBoolean(false)
  private val seenSemanticEvents = linkedSetOf<String>()
  var refuseNext = false
  /** Runs while the next song is being prepared, like a button pressed at exactly that moment. */
  var whilePreparing: () -> Unit = {}
  /** False sends commands that were spoken during an earlier run. */
  var contextIsCurrent = true

  enum class TriggerOrigin { MAIN_STACK, HIT }
  private object ShowAudioRuntime { var generation = 1L; fun nextGeneration() = ++generation }
  private object PcmGainEnvelopeProcessor { object Curve { const val SMOOTH = 0 } }

  private fun requireTransportCommand(type: String) { check(type.isNotEmpty()) }
  private fun executeSemantic(command: JSONObject) {
    if (refuseNext) { refuseNext = false; throw NativeCommandException("RECOVERABLE_REFUSAL", "Refused") }
    log += command.optString("type")
  }
  private fun cancelPendingAutoWait() = Unit
  private fun trigger(cueId: String, generation: Long, origin: TriggerOrigin, fromStart: Boolean = false) {
    val epoch = NativeRemoteCoordinator.commandEpoch("VOICE_PREPARATION")
    whilePreparing().also { whilePreparing = {} }
    adoptVoice(Voice(cueId, Player(log)), generation, false, epoch)
  }
  private fun triggerHit(cueId: String) = trigger(cueId, triggerGeneration, TriggerOrigin.HIT)
  private fun requireSystemAudioAvailable() = Unit
  private fun updateTransportPlayback() = Unit
  private fun scheduleProgress() = Unit
  private fun scheduleDelayedAction(cue: Any?, delayMs: Long, generation: Long, reservationHeld: Boolean, runsInPause: Boolean = false, fire: () -> Unit) { log += "later $delayMs" }
  private fun emitSemanticReceipt(command: JSONObject, result: String) { log += "$result ${command.optString("type")}" }
  private fun syncGoIndex(cueId: String) { goIndex = 1 }
  private fun pauseAll() { log += "PAUSE" }
  private fun resumeAll() { log += "RESUME" }
  private fun leaveSongOnStop() = Unit
  private fun panicFade() { log += "PANIC_FADE" }
  private fun safeStopInternal(reason: String, emitInterruption: Boolean) { voices.clear(); log += "STOP_ALL" }
  private fun emergencyMuteAll() { log += "mute" }
  private fun parseSelector(value: JSONObject): Any = value
  private fun fade(selector: Any, durationMs: Long, curve: Int, stopAtEnd: Boolean) { log += "FADE" }
  private fun stopSelected(selector: Any) { log += "STOP" }
  private fun seekRehearsal(cueId: String, positionMs: Long) { log += "SEEK" }
  private fun emit(event: Map<String, Any?>) = Unit
  private fun emitRunState() = Unit
  private fun emitFault(code: String, message: String) { log += "FAULT $code" }

  fun send(id: Long, type: String, urgent: Boolean = isSafetyCommand(type)) {
    val json = "{\"id\":$id,\"type\":\"$type\",\"cueId\":\"song\",\"selector\":\"all\"}"
    val resolve = { log += "ok $id"; Unit }
    val reject = { code: String, _: String -> log += "$code $id"; Unit }
    if (urgent) dispatchUrgentCommand(json, resolve, reject) else dispatchCommand(json, resolve, reject)
  }
  /** A remote, the notification, the lock screen or a spoken command. Only the first three carry an epoch. */
  fun remote(type: String, epoch: Long? = NativeRemoteCoordinator.commandEpoch(type), delayMs: Long = 0) {
    val spokenFor = if (contextIsCurrent) "" else ",\"generation\":0"
    dispatchSemantic("{\"type\":\"$type\"" + (epoch?.let { ",\"controllerEpoch\":$it" } ?: "") + spokenFor + ",\"delayMs\":$delayMs}", {}, { _, _ -> })
  }
  /** Runs everything that is waiting and returns what happened since the last call. */
  fun settle(): List<String> { commands.run(); main.run(); return log.toList().also { log.clear() } }

  // ACTUAL_DISPATCH

  // ACTUAL_EXECUTE

  // ACTUAL_SEMANTIC

  // ACTUAL_CONTEXT

  // ACTUAL_ADOPT
}

private fun JSONObject.requireString(key: String): String = optString(key).ifEmpty { throw IllegalArgumentException(key) }
private fun JSONObject.requireObject(key: String): JSONObject = this
