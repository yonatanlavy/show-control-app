// Doubles for the parts of Android itself that the player service touches. The runner splits this file at each
// package line. Every looper shares one clock that only the test moves, so a whole show runs in a moment and always the same way.
package android
class R { class drawable { companion object { const val ic_media_play = 1; const val ic_media_previous = 2; const val ic_media_pause = 3; const val ic_media_next = 4; const val ic_menu_close_clear_cancel = 5 } } }

package android.annotation
annotation class SuppressLint(vararg val value: String)

package android.net
class Uri private constructor(private val text: String) {
  val scheme: String? get() = text.substringBefore(":", "").ifEmpty { null }; val authority: String? get() = text.substringAfter("://", "").substringBefore("/"); val path: String? get() = text.substringAfter("://").let { it.substring(it.indexOf('/').coerceAtLeast(0)) }
  override fun toString() = text
  class Builder { private var text = ""; fun scheme(value: String?) = apply { text = "$value:" }; fun authority(value: String?) = apply { text += "//$value" }; fun appendPath(value: String?) = apply { text += "/$value" }; fun build() = Uri(text) }
  companion object { fun parse(value: String?) = Uri(value.orEmpty()); fun fromFile(file: java.io.File) = Uri("file://${file.path}") }
}

package android.os
interface IBinder
interface Parcelable
class Bundle
object Build { object VERSION { @JvmField var SDK_INT = 34 }; object VERSION_CODES { const val O = 26; const val P = 28; const val Q = 29; const val S = 31; const val TIRAMISU = 33 } }
object SystemClock { fun elapsedRealtime() = TestClock.nowMs }
/** One queue for all loopers, in order of time, then of posting. */
object TestClock {
  private class Work(val at: Long, val order: Long, val looper: Looper, val run: Runnable)
  private val waiting = mutableListOf<Work>(); private var order = 0L; private var front = 0L
  var nowMs = 1_000L; private set
  internal fun post(looper: Looper, run: Runnable, delayMs: Long) = waiting.add(Work(nowMs + delayMs.coerceAtLeast(0), ++order, looper, run))
  internal fun postFront(looper: Looper, run: Runnable) = waiting.add(Work(Long.MIN_VALUE, --front, looper, run))
  internal fun remove(looper: Looper, run: Runnable) { waiting.removeAll { it.looper === looper && it.run === run } }
  /** Runs what is due now. */
  fun settle() { var turns = 0; while (true) { check(++turns < 100_000) { "The service never comes to rest" }
    val next = waiting.filter { it.at <= nowMs }.minWithOrNull(compareBy({ it.at }, { it.order })) ?: return
    waiting -= next; val before = Looper.current; Looper.current = next.looper; try { next.run.run() } finally { Looper.current = before } } }
  /** Lets time pass in steps of 10 ms: first the sound, then everything the service had planned for that moment. */
  fun advance(ms: Long, sound: (Long) -> Unit) { settle(); var left = ms; while (left > 0) { val step = minOf(10, left); sound(step); nowMs += step; left -= step; settle() } }
}
class Looper internal constructor() { fun quitSafely() = Unit
  companion object { private val main = Looper(); internal var current: Looper? = main; internal var newest = main; fun getMainLooper() = main; fun myLooper(): Looper? = current } }
class Handler(private val looper: Looper) {
  fun post(run: Runnable) = TestClock.post(looper, run, 0); fun postDelayed(run: Runnable, delayMs: Long) = TestClock.post(looper, run, delayMs)
  fun postAtFrontOfQueue(run: Runnable) = TestClock.postFront(looper, run); fun removeCallbacks(run: Runnable) = TestClock.remove(looper, run)
}
open class HandlerThread(name: String) { val looper = Looper().also { Looper.newest = it }; val isAlive get() = false; protected open fun onLooperPrepared() = Unit; fun quitSafely() = true
  fun start() { val before = Looper.current; Looper.current = looper; onLooperPrepared(); Looper.current = before } }
class LocaleList(vararg locales: java.util.Locale)
class PowerManager { fun interface OnThermalStatusChangedListener { fun onThermalStatusChanged(status: Int) }
  fun addThermalStatusListener(executor: java.util.concurrent.Executor, listener: OnThermalStatusChangedListener) = Unit; fun removeThermalStatusListener(listener: OnThermalStatusChangedListener) = Unit
  companion object { const val ACTION_POWER_SAVE_MODE_CHANGED = "a"; const val ACTION_DEVICE_IDLE_MODE_CHANGED = "b" } }

package android.view
class KeyEvent : android.os.Parcelable { val action = 0; val repeatCount = 0; val keyCode = 0
  companion object { const val ACTION_DOWN = 0; const val KEYCODE_HEADSETHOOK = 79; const val KEYCODE_MEDIA_PLAY_PAUSE = 85; const val KEYCODE_MEDIA_STOP = 86; const val KEYCODE_MEDIA_NEXT = 87; const val KEYCODE_MEDIA_PREVIOUS = 88; const val KEYCODE_MEDIA_PLAY = 126; const val KEYCODE_MEDIA_PAUSE = 127 } }

package android.content.pm
class ServiceInfo { companion object { const val FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK = 2 } }
class PackageManager { fun getLaunchIntentForPackage(name: String): android.content.Intent? = null }

package android.content.res
class Resources { val configuration = Configuration() }
class Configuration() { constructor(other: Configuration) : this(); fun setLocales(value: android.os.LocaleList) = Unit }

package android.content
open class Intent(val action: String? = null) { private val extras = mutableMapOf<String, Any?>()
  constructor(context: Context, type: Class<*>) : this(type.name)
  fun setPackage(value: String?) = this; fun setData(value: android.net.Uri?) = this; fun addFlags(value: Int) = this
  fun putExtra(key: String, value: String?) = apply { extras[key] = value }; fun putExtra(key: String, value: Long) = apply { extras[key] = value }
  fun getStringExtra(key: String) = extras[key] as? String; fun getLongExtra(key: String, fallback: Long) = extras[key] as? Long ?: fallback
  fun <T> getParcelableExtra(key: String, type: Class<T>): T? = null; fun <T : android.os.Parcelable> getParcelableExtra(key: String): T? = null
  companion object { const val ACTION_USER_PRESENT = "1"; const val ACTION_BATTERY_CHANGED = "2"; const val ACTION_POWER_CONNECTED = "3"; const val ACTION_POWER_DISCONNECTED = "4"; const val EXTRA_KEY_EVENT = "5"; const val FLAG_ACTIVITY_SINGLE_TOP = 1; const val FLAG_ACTIVITY_CLEAR_TOP = 2 } }
class IntentFilter(action: String? = null) { fun addAction(value: String) = Unit; fun addDataScheme(value: String) = Unit }
abstract class BroadcastReceiver { abstract fun onReceive(context: Context?, intent: Intent?) }
open class Context {
  val packageName = "app.showcontrol"; val packageManager = android.content.pm.PackageManager(); val resources = android.content.res.Resources()
  val filesDir: java.io.File get() = files; val applicationContext: Context get() = this
  fun getSystemService(name: String): Any? = when (name) { AUDIO_SERVICE -> audio; NOTIFICATION_SERVICE -> notifications; else -> null }
  fun getString(id: Int) = "text $id"; fun createConfigurationContext(value: android.content.res.Configuration) = this
  fun registerReceiver(receiver: BroadcastReceiver?, filter: IntentFilter): Intent? = null; fun registerReceiver(receiver: BroadcastReceiver?, filter: IntentFilter, flags: Int): Intent? = null
  fun unregisterReceiver(receiver: BroadcastReceiver) = Unit; fun sendBroadcast(intent: Intent) { broadcasts++; broadcastBytes += (intent.getStringExtra("event") ?: "").length }
  open fun startService(intent: Intent): Any? { onStartService(); return null }
  companion object { const val AUDIO_SERVICE = "audio"; const val NOTIFICATION_SERVICE = "notification"; const val POWER_SERVICE = "power"; const val RECEIVER_NOT_EXPORTED = 4
    lateinit var files: java.io.File; var broadcasts = 0; var broadcastBytes = 0; val audio = android.media.AudioManager(); private val notifications = android.app.NotificationManager(); var onStartService: () -> Unit = {} } }

package android.app
import android.content.Context
import android.content.Intent
class Notification
class Activity
class PendingIntent { companion object { const val FLAG_UPDATE_CURRENT = 1; const val FLAG_IMMUTABLE = 2; fun getActivity(context: Context, code: Int, intent: Intent, flags: Int): PendingIntent = PendingIntent(); fun getBroadcast(context: Context, code: Int, intent: Intent, flags: Int): PendingIntent = PendingIntent() } }
class NotificationChannel(id: String, name: CharSequence, importance: Int) { fun setSound(sound: android.net.Uri?, attributes: android.media.AudioAttributes?) = Unit; fun enableVibration(value: Boolean) = Unit }
class NotificationManager { val currentInterruptionFilter = 1; fun createNotificationChannel(value: NotificationChannel) = Unit; fun cancel(id: Int) = Unit
  companion object { const val IMPORTANCE_LOW = 2; const val ACTION_NOTIFICATION_CHANNEL_BLOCK_STATE_CHANGED = "c"; const val ACTION_NOTIFICATION_CHANNEL_GROUP_BLOCK_STATE_CHANGED = "d" } }
abstract class Service : Context() {
  open fun onLowMemory() = Unit
  open fun onCreate() = Unit; open fun onDestroy() = Unit; open fun onStartCommand(intent: Intent?, flags: Int, startId: Int) = 0; open fun onTaskRemoved(rootIntent: Intent?) = Unit
  abstract fun onBind(intent: Intent?): android.os.IBinder?
  fun startForeground(id: Int, notification: Notification) = Unit; fun startForeground(id: Int, notification: Notification, type: Int) = Unit
  private var stopping = false
  // On its own command looper, so that teardown runs in place instead of waiting two real seconds for a thread that is not there.
  fun stopSelf() { if (!stopping) { stopping = true; android.os.Handler(android.os.Looper.getMainLooper()).post { android.os.Looper.current = android.os.Looper.newest; onDestroy() } } }
  companion object { const val START_NOT_STICKY = 2 } }

package android.media
class AudioAttributes private constructor() { class Builder { fun setUsage(value: Int) = this; fun setContentType(value: Int) = this; fun build() = AudioAttributes() }
  companion object { const val USAGE_MEDIA = 1; const val CONTENT_TYPE_MUSIC = 2 } }
class AudioDeviceInfo(val type: Int) { val isSink = true }
abstract class AudioDeviceCallback { open fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>) = Unit; open fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>) = Unit }
class AudioFocusRequest private constructor() { class Builder(gain: Int) { fun setAudioAttributes(value: AudioAttributes) = this; fun setWillPauseWhenDucked(value: Boolean) = this; fun setAcceptsDelayedFocusGain(value: Boolean) = this
  fun setOnAudioFocusChangeListener(listener: AudioManager.OnAudioFocusChangeListener, handler: android.os.Handler) = apply { AudioManager.focusListener = listener }; fun build() = AudioFocusRequest() } }
class AudioManager {
  fun interface OnAudioFocusChangeListener { fun onAudioFocusChange(focusChange: Int) }
  fun interface OnModeChangedListener { fun onModeChanged(mode: Int) }
  /** Everything that is connected, and what media really uses (Android 13 and later can say so). */
  var devices = listOf(AudioDeviceInfo(2)); var routed: List<AudioDeviceInfo>? = null
  var callback: AudioDeviceCallback? = null; var mode = 0; var muted = false
  fun getDevices(flags: Int): Array<AudioDeviceInfo> = devices.toTypedArray(); fun getAudioDevicesForAttributes(attributes: AudioAttributes): List<AudioDeviceInfo> = routed ?: throw IllegalStateException("Unavailable")
  fun registerAudioDeviceCallback(value: AudioDeviceCallback, handler: android.os.Handler?) { callback = value }; fun unregisterAudioDeviceCallback(value: AudioDeviceCallback) = Unit
  fun isStreamMute(stream: Int) = muted
  fun addOnModeChangedListener(executor: java.util.concurrent.Executor, listener: OnModeChangedListener) = Unit; fun removeOnModeChangedListener(listener: OnModeChangedListener) = Unit
  /** Whether this app is the one that owns the sound. Only an owner is told when a call or another app takes it. */
  var focused = false; private set
  fun requestAudioFocus(request: AudioFocusRequest): Int { focused = true; return 1 }; fun abandonAudioFocusRequest(request: AudioFocusRequest): Int { focused = false; return 1 }
  fun requestAudioFocus(listener: OnAudioFocusChangeListener, stream: Int, gain: Int): Int { focused = true; return 1 }; fun abandonAudioFocus(listener: OnAudioFocusChangeListener): Int { focused = false; return 1 }
  companion object { const val ACTION_AUDIO_BECOMING_NOISY = "noisy"; const val AUDIOFOCUS_GAIN = 1; const val AUDIOFOCUS_LOSS = -1; const val AUDIOFOCUS_LOSS_TRANSIENT = -2; const val AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK = -3; const val AUDIOFOCUS_REQUEST_GRANTED = 1; const val GET_DEVICES_OUTPUTS = 2; const val STREAM_MUSIC = 3
    var focusListener: OnAudioFocusChangeListener? = null } }

package app.showcontrol.audio
import android.content.Context
class R { class string { companion object { // RESOURCE_NAMES
} } }
internal object ShowQuietMode { fun activate(context: Context, wanted: Boolean) = Unit; fun deactivate(context: Context) = Unit; fun releaseAbandoned(context: Context) = Unit }
internal object BackgroundReliability { fun read(context: Context, serviceRunning: Boolean, foregroundServiceActive: Boolean?, preparedSessionActive: Boolean = false): Map<String, Any?> = emptyMap()
  fun openSettings(activity: android.app.Activity?, target: String): Map<String, Any?> = emptyMap() }

package org.json
class JSONException(message: String) : RuntimeException(message)
private class Reader(private val text: String) { private var at = 0
  private fun fail(): Nothing = throw JSONException("Bad JSON at $at"); private fun space() { while (at < text.length && text[at].isWhitespace()) at++ }
  private fun take(mark: Char): Boolean { space(); if (at < text.length && text[at] == mark) { at++; return true }; return false }
  fun value(): Any? { space(); return when (text.getOrNull(at)) { '{' -> { at++; JSONObject().also { out -> if (!take('}')) { do { space(); val key = string(); if (!take(':')) fail(); out.put(key, value()) } while (take(',')); if (!take('}')) fail() } } }
    '[' -> { at++; JSONArray().also { out -> if (!take(']')) { do { out.put(value()) } while (take(',')); if (!take(']')) fail() } } }
    '"' -> string()
    else -> { val from = at; while (at < text.length && text[at] !in ",]}" && !text[at].isWhitespace()) at++; when (val word = text.substring(from, at)) { "null" -> null; "true" -> true; "false" -> false; else -> word.toLongOrNull() ?: word.toDoubleOrNull() ?: fail() } } } }
  private fun string(): String { if (!take('"')) fail(); val out = StringBuilder(); while (true) { val next = text.getOrNull(at++) ?: fail(); if (next == '"') return out.toString(); if (next == '\\') out.append(text[at++]) else out.append(next) } } }
private fun quoted(value: Any?): String = when (value) { null -> "null"; is String -> "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\""; is Map<*, *> -> value.entries.joinToString(",", "{", "}") { quoted(it.key) + ":" + quoted(it.value) }; is Collection<*> -> value.joinToString(",", "[", "]") { quoted(it) }; else -> value.toString() }
class JSONArray { internal val values = mutableListOf<Any?>(); fun put(value: Any?) = apply { values += value }; fun length() = values.size
  fun getString(index: Int) = values[index] as? String ?: throw JSONException("No text at $index"); fun getJSONObject(index: Int) = values[index] as? JSONObject ?: throw JSONException("No object at $index"); override fun toString() = values.joinToString(",", "[", "]") { quoted(it) } }
class JSONObject() { private val values = linkedMapOf<String, Any?>()
  constructor(text: String) : this() { values.putAll((Reader(text).value() as? JSONObject ?: throw JSONException("Not an object")).values) }
  constructor(map: Map<*, *>) : this() { map.forEach { (key, value) -> values[key.toString()] = value } }
  fun put(key: String, value: Any?) = apply { values[key] = value }; fun has(key: String) = key in values; fun isNull(key: String) = values[key] == null; fun keys() = values.keys.iterator()
  fun optString(key: String, fallback: String = "") = values[key]?.toString() ?: fallback; fun optBoolean(key: String, fallback: Boolean = false) = values[key] as? Boolean ?: fallback
  fun optLong(key: String, fallback: Long = 0) = (values[key] as? Number)?.toLong() ?: fallback; fun optInt(key: String, fallback: Int = 0) = (values[key] as? Number)?.toInt() ?: fallback; fun optDouble(key: String, fallback: Double = Double.NaN) = (values[key] as? Number)?.toDouble() ?: fallback
  fun optJSONObject(key: String) = values[key] as? JSONObject; fun optJSONArray(key: String) = values[key] as? JSONArray
  fun getString(key: String) = values[key]?.toString() ?: throw JSONException("No value for $key"); fun getLong(key: String) = (values[key] as? Number)?.toLong() ?: throw JSONException("No value for $key")
  fun getJSONObject(key: String) = optJSONObject(key) ?: throw JSONException("No value for $key"); fun getJSONArray(key: String) = optJSONArray(key) ?: throw JSONException("No value for $key")
  override fun toString() = quoted(values) }
