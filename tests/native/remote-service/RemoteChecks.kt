package app.showcontrol.controller

import android.app.Activity
import android.app.Phone
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import android.view.KeyEvent
import android.view.View
import android.view.Window
import app.showcontrol.audio.NativeRemoteCoordinator
import io.flic.flic2libandroid.Flic2Button
import io.flic.flic2libandroid.Flic2Manager

private const val EVERYTHING = """{"bindings":[{"adapterId":"flic2","deviceId":"AA:BB","inputKey":"primary","command":{"type":"GO"}},{"adapterId":"generic-native","deviceId":"keyboard","inputKey":"KEYCODE_SPACE","command":{"type":"GO"}},{"adapterId":"generic-native","deviceId":"keyboard","inputKey":"KEYCODE_B","command":{"type":"PANIC_FADE"}}]}"""
private fun expect(actual: Any?, expected: Any?) = check(actual == expected) { "Expected $expected but got $actual" }

/** The remote module as the app calls it, on a phone with a keyboard and a paired Flic. */
private class Remote {
  val activity = Activity(); var typed = 0; val module = ShowControllerModule(); private val offers: expo.modules.kotlin.modules.ModuleDefinition
  init {
    activity.window.callback = object : Window.Callback { override fun dispatchKeyEvent(event: KeyEvent): Boolean { typed++; return false } }
    module.appContext.currentActivity = activity; offers = module.definition(); offers.moments.getValue("create")()
  }
  fun call(name: String, vararg values: Any?) = offers.calls.getValue(name)(values.toList())
  /** The order the app uses before a show. */
  fun arm(profile: String = EVERYTHING) { call("stop"); call("configure", 15_000.0, true); call("configureProfile", profile); NativeRemoteCoordinator.setArmed(true); call("start") }
  /** Presses and lets go; the answer says whether the app took the key. */
  fun press(code: Int, scan: Int = 0): Boolean { SystemClock.now += 1_000; val window = activity.window.callback!!; val taken = window.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code, scan)); window.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code, scan)); return taken }
  fun commands() = Phone.sent.filter { it.action == "app.showcontrol.SEMANTIC_COMMAND" }.map { org.json.JSONObject(it.getStringExtra("command")!!).getString("type") }.also { Phone.sent.clear() }
  fun lastKey() = module.events.last { it.first == "onControllerInput" }.second.getValue("inputKey") as String
  fun close() { NativeRemoteCoordinator.setArmed(false); call("stop"); offers.moments.getValue("destroy")() }
}

fun main() {
  val flic = Flic2Manager.paired
  val missed = listOf<Pair<String, Remote.() -> Unit>>(
    "the notification speaks the language of the app" to {
      arm(EVERYTHING.replaceFirst("{", """{"locale":"he",""")); expect(Phone.channelName, "he 1"); expect(Phone.notificationText, "he 2")
      close(); arm(); expect(Phone.channelName, "en 1"); expect(Phone.notificationText, "en 2")
    },
    "a phone that closed the app does not bring the remote service back alone" to {
      arm(); expect(Phone.startResult, Service.START_NOT_STICKY)
    },
    "a paired Flic reconnects without location access on older phones" to {
      Build.VERSION.SDK_INT = 30; Phone.allowed = emptySet()
      arm(); expect(flic.connectionState, Flic2Button.CONNECTION_STATE_CONNECTED_READY)
      Phone.sent.clear(); flic.listener!!.onButtonUpOrDown(flic, false, false, 0, false, true); expect(commands(), listOf("GO"))
      @Suppress("UNCHECKED_CAST") val health = call("health") as Map<String, Any>
      expect(health["bluetoothState"], "powered_on")
      // A show without a Flic has nothing to connect, and gets no extra notification.
      close(); arm("""{"bindings":[]}"""); check(Phone.service == null)
      // Newer phones ask for Bluetooth itself, and without it nothing may connect.
      close(); Build.VERSION.SDK_INT = 34; arm(); expect(flic.connectionState, Flic2Button.CONNECTION_STATE_DISCONNECTED)
    },
    "the panic key can be typed while no show is armed" to {
      call("configureProfile", EVERYTHING); call("start"); activity.currentFocus = View(true); typed = 0
      expect(press(KeyEvent.KEYCODE_B), false); expect(typed, 2)
      // During a show it is panic, also in the middle of typing.
      arm(); Phone.sent.clear(); typed = 0
      expect(press(KeyEvent.KEYCODE_B), true); expect(typed, 0); expect(commands(), listOf("PANIC_FADE"))
      expect(press(KeyEvent.KEYCODE_SPACE), false); expect(commands(), emptyList<String>())
      activity.currentFocus = null; expect(press(KeyEvent.KEYCODE_SPACE), true); expect(commands(), listOf("GO"))
    },
    "two buttons that Android has no name for" to {
      call("start"); call("setDiagnosticMode", "learn")
      press(KeyEvent.KEYCODE_UNKNOWN, scan = 183); val first = lastKey(); press(KeyEvent.KEYCODE_UNKNOWN, scan = 184); val second = lastKey()
      check(first != second) { "Both are called $first" }
      call("setDiagnosticMode", "off"); arm("""{"bindings":[{"adapterId":"generic-native","deviceId":"keyboard","inputKey":"$first","command":{"type":"GO"}},{"adapterId":"generic-native","deviceId":"keyboard","inputKey":"$second","command":{"type":"PANIC_FADE"}}]}"""); Phone.sent.clear()
      press(KeyEvent.KEYCODE_UNKNOWN, scan = 184); press(KeyEvent.KEYCODE_UNKNOWN, scan = 183); expect(commands(), listOf("PANIC_FADE", "GO"))
      // A button saved before they were told apart still works, also in the silent test.
      NativeRemoteCoordinator.setArmed(false); arm("""{"bindings":[{"adapterId":"generic-native","deviceId":"keyboard","inputKey":"KEYCODE_UNKNOWN","command":{"type":"GO"}}]}"""); Phone.sent.clear()
      press(KeyEvent.KEYCODE_UNKNOWN, scan = 183); expect(commands(), listOf("GO"))
      NativeRemoteCoordinator.setArmed(false); call("setDiagnosticMode", "test"); press(KeyEvent.KEYCODE_UNKNOWN, scan = 183); expect(lastKey(), "KEYCODE_UNKNOWN")
    },
  ).mapNotNull { (name, check) ->
    Build.VERSION.SDK_INT = 34; Phone.allowed = setOf("SCAN", "CONNECT"); Phone.sent.clear(); flic.disconnectOrAbortPendingConnection()
    val remote = Remote(); val failure = runCatching { remote.check() }.exceptionOrNull(); remote.close()
    println(if (failure == null) "PASS remote: $name" else "FAIL remote: $name: ${failure.message ?: failure}"); failure
  }
  kotlin.system.exitProcess(if (missed.isEmpty()) 0 else 1)
}
