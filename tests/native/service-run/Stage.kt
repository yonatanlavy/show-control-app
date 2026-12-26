package app.showcontrol.audio

import android.content.Context
import android.os.TestClock
import androidx.media3.exoplayer.ExoPlayer
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

/** A recording of [seconds] with the settings a performer can change. */
internal fun song(id: String, seconds: Int = 60, vararg fields: Pair<String, Any?>): JSONObject {
  val file = File(Context.files, "$id-${seconds * 1000}.mp3").apply { writeText("audio") }
  return JSONObject(mapOf("id" to id, "type" to "audio", "tags" to JSONArray(), "trimInMs" to 0L, "trimOutMs" to null, "fadeOutMs" to 1000L, "fadeCurve" to "linear",
    "mediaAsset" to JSONObject(mapOf("localUri" to "file://${file.path}", "durationMs" to seconds * 1000L))) + fields)
}
internal fun step(id: String, type: String, vararg fields: Pair<String, Any?>) = JSONObject(mapOf("id" to id, "type" to type) + fields)
internal fun all() = JSONObject().put("kind", "all")

/** One prepared show, pressed and listened to. Time passes only in [play]. */
internal class Stage(vararg order: JSONObject, others: List<JSONObject> = emptyList(), panicFadeMs: Long = 2_000, mode: String = "oms", purpose: String = "performance") {
  private val context = object : Context() {}
  val events = mutableListOf<Map<String, Any?>>()
  val answers = mutableListOf<String>()
  private var id = 0L
  val snapshot: JSONObject = JSONObject(mapOf("schemaVersion" to 2, "voiceLimit" to 8, "transportMode" to mode, "sessionPurpose" to purpose, "showId" to "show", "setId" to "set", "revisionId" to "one", "panicFadeMs" to panicFadeMs,
    "cueOrder" to JSONArray().also { list -> order.forEach { list.put(it.getString("id")) } }, "hitCueIds" to JSONArray().also { list -> others.filter { it.getString("type") == "audio" }.forEach { list.put(it.getString("id")) } }, "cues" to JSONObject().also { cues -> (order.toList() + others).forEach { cues.put(it.getString("id"), it) } }))
  init { ShowAudioRuntime.shutdown({}, { _, _ -> }); TestClock.settle(); prepare() }
  fun prepare(json: JSONObject = snapshot): Stage { ShowAudioRuntime.prepare(context, json.toString(), events::add, { answers += "prepared" }, { code, message -> answers += "$code $message" }); TestClock.settle(); return this }
  fun play(seconds: Double): Stage { TestClock.advance((seconds * 1000).toLong(), ExoPlayer::advance); return this }
  /** A press on the screen. */
  fun press(type: String, vararg fields: Pair<String, Any?>): Stage {
    val json = JSONObject(mapOf("id" to ++id, "type" to type) + fields).toString(); val resolve = { answers += "ok $type"; Unit }; val reject = { code: String, message: String -> answers += "$code $message"; Unit }
    if (isSafetyCommand(type)) ShowAudioRuntime.dispatchUrgent(json, resolve, reject) else ShowAudioRuntime.dispatch(json, resolve, reject)
    TestClock.settle(); return this
  }
  /** A remote, the lock screen or the notification. */
  fun remote(type: String): Stage { ShowAudioRuntime.semantic(JSONObject(mapOf("type" to type, "controllerEpoch" to NativeRemoteCoordinator.commandEpoch(type))).toString(), {}, { code, _ -> answers += code }); TestClock.settle(); return this }
  /** A phrase the performer said. */
  fun spoken(type: String, delayMs: Long = 0): Stage { ShowAudioRuntime.semantic(JSONObject(mapOf("type" to type, "delayMs" to delayMs)).toString(), {}, { code, _ -> answers += code }); TestClock.settle(); return this }
  val state: Map<String, Any?> get() { lateinit var found: Map<String, Any?>; ShowAudioRuntime.getState { found = it }; TestClock.settle(); return found }
  private fun place(key: String): String = (state[key] as? Map<*, *>)?.let { "${it["cueId"]}@${(it["positionMs"] as? Long)?.let { at -> (at + 50) / 100 / 10.0 } ?: "start"}" } ?: "none"
  val phase get() = state["phase"]
  val now get() = state["currentCueId"]
  val ready get() = state["selectedCueId"]
  /** Where Back leads and where the next GO begins, in seconds. */
  val back get() = place("backTarget")
  val kept get() = place("resumePoint")
  val sound get() = ExoPlayer.audible()
  val faults get() = events.filter { it["type"] == "FAULT" || it["type"] == "INTERRUPTION" }
}
internal fun <T> same(actual: T, expected: T, why: String) = check(actual == expected) { "$why: expected $expected, got $actual" }

/** The service that plays now, for what the phone tells it and no press does. */
internal var service: ShowAudioService? = null
/** Every run in this folder starts here, with an empty folder for its recordings. */
internal fun onStage(arguments: Array<String>, title: String, run: () -> Unit) {
  Context.files = File(arguments[0]).canonicalFile.apply { mkdirs() }
  Context.onStartService = { ShowAudioService().also { service = it }.onCreate() }
  run()
  println("PASS service run: $title")
}
