// The parts of Android that the listening service touches. The runner writes each package to its own file.
package app.showcontrol.voice
object R { object string { const val showcontrol_voice_channel_name = 1; const val showcontrol_voice_armed_body = 2 } }
/** The speech model is native code and is not under test here. */
internal object WhisperNative {
  var created = 0
  fun create(path: String): Long { created++; return created.toLong() }
  fun transcribe(state: Long, samples: FloatArray, language: String): Array<String> = arrayOf("", "0.9")
  fun cancel(state: Long) = Unit
  fun destroy(state: Long) = Unit
}

package android
class Manifest { object permission { const val RECORD_AUDIO = "RECORD_AUDIO" } }

package android.app
import android.content.Context
import android.content.Intent
class Notification { open class Builder(context: Context, channel: String = "") {
  fun setSmallIcon(icon: Int) = this; fun setContentTitle(text: String) = this; fun setContentText(text: String) = this; fun setOngoing(on: Boolean) = this; fun build() = Notification() } }
class NotificationChannel(id: String, name: String, importance: Int)
class NotificationManager { fun createNotificationChannel(channel: NotificationChannel) = Unit; companion object { const val IMPORTANCE_LOW = 2 } }
open class Service : Context() {
  var foreground = false; var stopped = false
  open fun onCreate() = Unit
  open fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_STICKY
  open fun onBind(intent: Intent?): android.os.IBinder? = null
  open fun onTaskRemoved(rootIntent: Intent?) = Unit
  open fun onDestroy() = Unit
  fun startForeground(id: Int, notification: Notification, type: Int = 0) { foreground = true }
  fun stopForeground(how: Int) { foreground = false }
  fun stopSelf() { if (!stopped) { stopped = true; onDestroy() } }
  companion object { const val START_STICKY = 1; const val START_NOT_STICKY = 2; const val STOP_FOREGROUND_REMOVE = 1 }
}

package android.content
open class BroadcastReceiver { open fun onReceive(context: Context?, intent: Intent?) = Unit }
class IntentFilter(action: String)
open class Intent(val action: String = "") {
  constructor(context: Context, target: Class<*>) : this(target.name)
  private val extras = mutableMapOf<String, String>()
  fun setPackage(name: String) = this
  fun putExtra(key: String, value: String) = apply { extras[key] = value }
  fun getStringExtra(key: String) = extras[key]
}
open class Context {
  val packageName = "app.showcontrol"; val resources = android.content.res.Resources(); val filesDir = java.io.File(System.getProperty("java.io.tmpdir"))
  fun getSystemService(name: String): Any = if (name == AUDIO_SERVICE) android.media.AudioManager() else android.app.NotificationManager()
  fun createConfigurationContext(configuration: android.content.res.Configuration) = this
  fun getString(id: Int) = "text"
  fun sendBroadcast(intent: Intent) = Unit
  fun unregisterReceiver(receiver: BroadcastReceiver) = Unit
  companion object { const val AUDIO_SERVICE = "audio"; const val NOTIFICATION_SERVICE = "notification" }
}

package android.content.pm
object PackageManager { const val PERMISSION_GRANTED = 0 }
object ServiceInfo { const val FOREGROUND_SERVICE_TYPE_MICROPHONE = 128 }

package android.content.res
class Resources { val configuration = Configuration() }
class Configuration() { constructor(other: Configuration) : this(); fun setLocale(locale: java.util.Locale) = Unit }

package android.net
class Uri(val path: String?) { companion object { fun parse(text: String) = Uri(text.removePrefix("file://")) } }

package android.R
object drawable { const val ic_btn_speak_now = 1 }

package android.os
interface IBinder
class Looper { companion object { fun getMainLooper() = Looper() } }
class Handler(looper: Looper) { fun post(action: () -> Unit) = action() }
object SystemClock { fun elapsedRealtime() = System.nanoTime() / 1_000_000 }
object Build { object VERSION { const val SDK_INT = 34 } }

package android.media
/** What is plugged in, and where the running microphone really listens. */
object Microphones {
  val phone = AudioDeviceInfo(1, AudioDeviceInfo.TYPE_BUILTIN_MIC); val headset = AudioDeviceInfo(2, AudioDeviceInfo.TYPE_USB_HEADSET)
  @Volatile var plugged = listOf(headset, phone)
  @Volatile var last: AudioRecord? = null
}
class AudioDeviceInfo(val id: Int, val type: Int) { companion object { const val TYPE_BUILTIN_MIC = 15; const val TYPE_USB_DEVICE = 11; const val TYPE_USB_HEADSET = 22; const val TYPE_WIRED_HEADSET = 3; const val TYPE_BLUETOOTH_SCO = 7 } }
class AudioManager { fun getDevices(which: Int) = Microphones.plugged.toTypedArray(); companion object { const val GET_DEVICES_INPUTS = 1 } }
class AudioFormat {
  class Builder { fun setSampleRate(rate: Int) = this; fun setEncoding(encoding: Int) = this; fun setChannelMask(mask: Int) = this; fun build() = AudioFormat() }
  companion object { const val CHANNEL_IN_MONO = 16; const val ENCODING_PCM_16BIT = 2 }
}
class MediaRecorder { object AudioSource { const val VOICE_RECOGNITION = 6 } }
/** A silent microphone. As on a phone, a read that is waiting when the recorder stops comes back empty, and a lost device moves it to the phone's own. */
class AudioRecord {
  val state = STATE_INITIALIZED; val audioSessionId = 1
  @Volatile private var running = false
  private var chosen: AudioDeviceInfo? = null
  val routedDevice: AudioDeviceInfo? get() = if (!running) null else chosen?.takeIf { it in Microphones.plugged } ?: Microphones.phone
  val preferredDevice get() = chosen; fun setPreferredDevice(device: AudioDeviceInfo): Boolean { chosen = device; return true }
  fun startRecording() { running = true; Microphones.last = this }
  @Synchronized fun read(into: ShortArray, offset: Int, count: Int): Int { if (running) (this as Object).wait(60); return if (running) count else 0 }
  @Synchronized fun stop() { running = false; (this as Object).notifyAll() }
  fun release() = Unit
  class Builder { fun setAudioSource(source: Int) = this; fun setAudioFormat(format: AudioFormat) = this; fun setBufferSizeInBytes(bytes: Int) = this; fun build() = AudioRecord() }
  companion object { const val STATE_INITIALIZED = 1; fun getMinBufferSize(rate: Int, channel: Int, encoding: Int) = 1_280 }
}

package android.media.audiofx
class AcousticEchoCanceler { var enabled = false; fun release() = Unit; companion object { fun isAvailable() = false; fun create(session: Int): AcousticEchoCanceler? = null } }
class NoiseSuppressor { var enabled = false; fun release() = Unit; companion object { fun isAvailable() = false; fun create(session: Int): NoiseSuppressor? = null } }

package androidx.core.content
import android.content.*
object ContextCompat {
  const val RECEIVER_NOT_EXPORTED = 4
  var started: app.showcontrol.voice.ShowVoiceService? = null
  fun checkSelfPermission(context: Context, name: String) = 0
  fun registerReceiver(context: Context, receiver: BroadcastReceiver, filter: IntentFilter, flags: Int) = Unit
  fun startForegroundService(context: Context, intent: Intent) { started = app.showcontrol.voice.ShowVoiceService().also { it.onCreate(); it.onStartCommand(intent, 0, 1) } }
}

package expo.modules.kotlin.modules
class ModuleDefinition
class AppContext { val reactContext: android.content.Context? = null }
class DefinitionScope {
  fun Name(name: String) = Unit; fun Events(vararg names: String) = Unit; fun OnCreate(body: () -> Unit) = Unit; fun OnDestroy(body: () -> Unit) = Unit
  fun AsyncFunction(name: String, body: () -> Any?) = Unit
  fun AsyncFunction(name: String, body: (String, String, String) -> Any?) = Unit
}
fun ModuleDefinition(body: DefinitionScope.() -> Unit) = ModuleDefinition()
abstract class Module { val appContext = AppContext(); fun sendEvent(name: String, body: Map<String, Any>) = Unit; abstract fun definition(): ModuleDefinition }
