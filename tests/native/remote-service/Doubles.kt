// The parts of Android, Flic and Expo that the remote module touches. The runner writes each package to its own file.
package app.showcontrol.controller
object R { object string { const val show_controller_channel = 1; const val show_controller_active = 2 } }

package app.showcontrol.audio
object ShowAudioRuntime { fun setDiagnosticTransport(context: android.content.Context, active: Boolean) = Unit }

package android
class Manifest { object permission { const val BLUETOOTH_SCAN = "SCAN"; const val BLUETOOTH_CONNECT = "CONNECT"; const val ACCESS_FINE_LOCATION = "LOCATION" } }

package android.app
import android.content.Context
import android.content.Intent
class Activity : Context() {
  val window = android.view.Window(); var currentFocus: android.view.View? = null
  fun runOnUiThread(action: () -> Unit) = action()
}
class Notification { companion object { const val CATEGORY_SERVICE = "service" }
  class Builder(context: Context, channel: String = "") { fun setSmallIcon(icon: Int) = this; fun setContentTitle(text: String) = this; fun setContentText(text: String) = apply { Phone.notificationText = text }; fun setOngoing(on: Boolean) = this; fun setCategory(name: String) = this; fun build() = Notification() } }
class NotificationChannel(id: String, val name: String, importance: Int)
class NotificationManager { fun createNotificationChannel(channel: NotificationChannel) { Phone.channelName = channel.name }; companion object { const val IMPORTANCE_LOW = 2 } }
open class Service : Context() {
  open fun onCreate() = Unit
  open fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_STICKY
  open fun onBind(intent: Intent?): android.os.IBinder? = null
  open fun onDestroy() = Unit
  fun startForeground(id: Int, notification: Notification) = Unit
  fun stopSelf() { Phone.stopService(this) }
  companion object { const val START_STICKY = 1; const val START_NOT_STICKY = 2 }
}
/** What a phone keeps for the app: its one remote service, its stored flags, who listens, and what the person allowed. */
object Phone {
  var service: Service? = null; var startResult = 0; var channelName = ""; var notificationText = ""
  val flags = mutableMapOf<String, Any>(); val receivers = mutableListOf<Pair<String, android.content.BroadcastReceiver>>(); val sent = mutableListOf<Intent>()
  var allowed = setOf<String>()
  fun startService(intent: Intent) { val running = service ?: app.showcontrol.controller.ShowControllerService().also { service = it; it.onCreate() }; startResult = running.onStartCommand(intent, 0, 1) }
  fun stopService(which: Service? = service) { if (which != null && service === which) { service = null; which.onDestroy() } }
  fun broadcast(intent: Intent) { sent += intent; receivers.filter { it.first == intent.action }.forEach { it.second.onReceive(Context(), intent) } }
}

package android.bluetooth
class BluetoothAdapter { val isEnabled = true; companion object { fun getDefaultAdapter(): BluetoothAdapter? = BluetoothAdapter() } }

package android.content
import android.app.Phone
open class BroadcastReceiver { open fun onReceive(context: Context?, intent: Intent?) = Unit }
class IntentFilter(val action: String)
class Intent(var action: String? = null) {
  constructor(context: Context, target: Class<*>) : this(target.name)
  private val extras = mutableMapOf<String, Any>()
  fun setAction(name: String) = apply { action = name }; fun setPackage(name: String) = this
  fun putExtra(key: String, value: Any) = apply { extras[key] = value }
  fun getStringExtra(key: String) = extras[key] as String?; fun getLongExtra(key: String, fallback: Long) = extras[key] as Long? ?: fallback
}
class SharedPreferences {
  fun edit() = this; fun putBoolean(key: String, value: Boolean) = apply { Phone.flags[key] = value }; fun putLong(key: String, value: Long) = apply { Phone.flags[key] = value }; fun apply() = Unit
  fun getBoolean(key: String, fallback: Boolean) = Phone.flags[key] as Boolean? ?: fallback; fun getLong(key: String, fallback: Long) = Phone.flags[key] as Long? ?: fallback
}
open class Context {
  /** The words of a phone set to English; a text answers with its language and its number. */
  val resources = android.content.res.Resources(); private var language = resources.configuration.tag
  fun createConfigurationContext(next: android.content.res.Configuration) = Context().also { it.language = next.tag }
  fun getString(id: Int) = "$language $id"
  val applicationContext: Context get() = this; val packageName = "app.showcontrol"; val applicationInfo = android.content.pm.ApplicationInfo()
  fun getSharedPreferences(name: String, mode: Int) = SharedPreferences()
  open fun getSystemService(name: String): Any = android.hardware.input.InputManager()
  @Suppress("UNCHECKED_CAST") fun <T> getSystemService(type: Class<T>): T = android.app.NotificationManager() as T
  fun startForegroundService(intent: Intent) = Phone.startService(intent); fun startService(intent: Intent) = Phone.startService(intent)
  fun stopService(intent: Intent) = Phone.stopService()
  fun checkSelfPermission(name: String) = if (name in Phone.allowed) 0 else -1
  fun sendBroadcast(intent: Intent) = Phone.broadcast(intent)
  fun unregisterReceiver(receiver: BroadcastReceiver) { Phone.receivers.removeAll { it.second === receiver } }
  companion object { const val MODE_PRIVATE = 0; const val INPUT_SERVICE = "input" }
}

package android.content.res
class Configuration(var tag: String = "en") { constructor(other: Configuration) : this(other.tag); fun setLocale(locale: java.util.Locale) { tag = locale.toLanguageTag() } }
class Resources { val configuration = Configuration() }

package android.content.pm
object PackageManager { const val PERMISSION_GRANTED = 0 }
class ApplicationInfo { val icon = 1 }

package androidx.core.content
import android.content.*
object ContextCompat { const val RECEIVER_NOT_EXPORTED = 4; fun registerReceiver(context: Context, receiver: BroadcastReceiver, filter: IntentFilter, flags: Int) { android.app.Phone.receivers += filter.action to receiver } }

package android.R
object drawable { const val stat_notify_sync = 1 }

package android.os
interface IBinder
class Looper { companion object { fun getMainLooper() = Looper() } }
class Handler(looper: Looper) { fun post(action: () -> Unit) = action(); fun postDelayed(action: () -> Unit, delay: Long) = Unit }
object SystemClock { var now = 10_000L; fun elapsedRealtime() = now }
object Build { object VERSION { var SDK_INT = 34 }; object VERSION_CODES { const val O = 26; const val Q = 29 } }

package android.hardware.input
import android.os.Handler
class InputManager { interface InputDeviceListener { fun onInputDeviceAdded(deviceId: Int); fun onInputDeviceChanged(deviceId: Int); fun onInputDeviceRemoved(deviceId: Int) }
  fun registerInputDeviceListener(next: InputDeviceListener, handler: Handler) = Unit; fun unregisterInputDeviceListener(old: InputDeviceListener) = Unit }

package android.view
open class View(private val editor: Boolean = false) { val viewTreeObserver = ViewTreeObserver(); open fun onCheckIsTextEditor() = editor }
class ViewTreeObserver { fun interface OnGlobalFocusChangeListener { fun onGlobalFocusChanged(old: View?, next: View?) }
  val isAlive = true; fun addOnGlobalFocusChangeListener(next: OnGlobalFocusChangeListener) = Unit; fun removeOnGlobalFocusChangeListener(old: OnGlobalFocusChangeListener) = Unit }
class Window { interface Callback { fun dispatchKeyEvent(event: KeyEvent): Boolean }; var callback: Callback? = null; val decorView = View() }
class InputDevice(val descriptor: String = "keyboard", val isExternal: Boolean = true) { fun supportsSource(source: Int) = true
  companion object { const val SOURCE_KEYBOARD = 257; const val SOURCE_DPAD = 513; fun getDeviceIds() = intArrayOf(1); fun getDevice(id: Int): InputDevice? = InputDevice() } }
class KeyEvent(val action: Int, val keyCode: Int, val scanCode: Int = 0, val repeatCount: Int = 0, val device: InputDevice? = InputDevice()) {
  companion object {
    const val ACTION_DOWN = 0; const val ACTION_UP = 1; const val KEYCODE_UNKNOWN = 0; const val KEYCODE_B = 30; const val KEYCODE_SPACE = 62
    const val KEYCODE_VOLUME_UP = 24; const val KEYCODE_VOLUME_DOWN = 25; const val KEYCODE_VOLUME_MUTE = 164; const val KEYCODE_MUTE = 91
    const val KEYCODE_MEDIA_PLAY_PAUSE = 85; const val KEYCODE_MEDIA_PLAY = 126; const val KEYCODE_MEDIA_PAUSE = 127; const val KEYCODE_MEDIA_NEXT = 87; const val KEYCODE_MEDIA_PREVIOUS = 88; const val KEYCODE_MEDIA_STOP = 86
    const val KEYCODE_MEDIA_FAST_FORWARD = 90; const val KEYCODE_MEDIA_REWIND = 89; const val KEYCODE_HEADSETHOOK = 79
    fun keyCodeToString(key: Int) = when (key) { KEYCODE_UNKNOWN -> "KEYCODE_UNKNOWN"; KEYCODE_B -> "KEYCODE_B"; KEYCODE_SPACE -> "KEYCODE_SPACE"; else -> "KEYCODE_$key" }
  }
}

package io.flic.flic2libandroid
/** One Flic that was paired earlier. */
class Flic2Button { val bdAddr = "AA:BB"; val name: String? = "Flic"; val readyTimestamp = 0L; var connectionState = CONNECTION_STATE_DISCONNECTED; var listener: Flic2ButtonListener? = null
  fun connect() { connectionState = CONNECTION_STATE_CONNECTED_READY }; fun disconnectOrAbortPendingConnection() { connectionState = CONNECTION_STATE_DISCONNECTED }
  fun addListener(next: Flic2ButtonListener) { listener = next }; fun removeListener(old: Flic2ButtonListener) { if (listener === old) listener = null }
  companion object { const val CONNECTION_STATE_DISCONNECTED = 0; const val CONNECTION_STATE_CONNECTING = 1; const val CONNECTION_STATE_CONNECTED_STARTING = 2; const val CONNECTION_STATE_CONNECTED_READY = 3 } }
open class Flic2ButtonListener { open fun onReady(button: Flic2Button, timestamp: Long) = Unit; open fun onDisconnect(button: Flic2Button) = Unit; open fun onUnpaired(button: Flic2Button) = Unit
  open fun onFailure(button: Flic2Button, errorCode: Int, subCode: Int) = Unit
  open fun onButtonUpOrDown(button: Flic2Button, wasQueued: Boolean, lastQueued: Boolean, timestamp: Long, isUp: Boolean, isDown: Boolean) = Unit }
interface Flic2ScanCallback { fun onDiscoveredAlreadyPairedButton(button: Flic2Button); fun onDiscovered(bdAddr: String); fun onConnected(); fun onAskToAcceptPairRequest(); fun onComplete(result: Int, subCode: Int, button: Flic2Button?)
  companion object { const val RESULT_SUCCESS = 0 } }
class Flic2Manager { val buttons = listOf(paired); fun startScan(callback: Flic2ScanCallback) = Unit; fun stopScan() = Unit
  companion object { val paired = Flic2Button(); fun initAndGetInstance(context: android.content.Context, handler: android.os.Handler) = Flic2Manager(); fun errorCodeToString(code: Int) = "$code" } }

package expo.modules.kotlin
interface Promise { fun resolve(value: Any?); fun reject(code: String, message: String?, cause: Throwable?) }

package expo.modules.kotlin.modules
class AppContext { var reactContext: android.content.Context? = android.content.Context(); var currentActivity: android.app.Activity? = null }
/** Keeps what the module offers to the app by name, so a check can call it as the app does. */
class ModuleDefinition { val calls = mutableMapOf<String, (List<Any?>) -> Any?>(); val moments = mutableMapOf<String, () -> Unit>()
  fun Name(name: String) = Unit; fun Events(vararg names: String) = Unit
  fun OnCreate(body: () -> Unit) { moments["create"] = body }; fun OnDestroy(body: () -> Unit) { moments["destroy"] = body }
  fun OnActivityEntersForeground(body: () -> Unit) { moments["foreground"] = body }; fun OnActivityEntersBackground(body: () -> Unit) { moments["background"] = body }
  fun AsyncFunction(name: String, body: () -> Any?) { calls[name] = { body() } }
  @Suppress("UNCHECKED_CAST") fun <A> AsyncFunction(name: String, body: (A) -> Any?) { calls[name] = { body(it[0] as A) } }
  @Suppress("UNCHECKED_CAST") fun <A, B> AsyncFunction(name: String, body: (A, B) -> Any?) { calls[name] = { body(it[0] as A, it[1] as B) } }
  fun Function(name: String, body: () -> Any?) { calls[name] = { body() } }
  @Suppress("UNCHECKED_CAST") fun <A, B, C, D> Function(name: String, body: (A, B, C, D) -> Any?) { calls[name] = { body(it[0] as A, it[1] as B, it[2] as C, it[3] as D) } } }
fun ModuleDefinition(body: ModuleDefinition.() -> Unit) = ModuleDefinition().apply(body)
abstract class Module { val appContext = AppContext(); val events = mutableListOf<Pair<String, Map<String, Any>>>(); fun sendEvent(name: String, body: Map<String, Any>) { events += name to body }; abstract fun definition(): ModuleDefinition }
