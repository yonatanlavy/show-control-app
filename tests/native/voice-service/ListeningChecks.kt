package app.showcontrol.voice

import android.content.Context
import android.media.Microphones
import androidx.core.content.ContextCompat
import java.io.File
import org.json.JSONObject

private const val SNAPSHOT = """{"showId":"show","setId":"set","revisionId":"revision","voiceRules":[{"phrases":["stop"],"locale":"en","enabled":true,"action":{"type":"STOP_ALL"},"delayMs":0}]}"""
private val phone = Context()
private val model = File.createTempFile("speech", ".bin")
private fun told(key: String) = VoiceRuntime.status().getValue(key)
private fun expect(actual: Any?, expected: Any?) = check(actual == expected) { "Expected $expected but got $actual" }
private fun eventually(what: String, ready: () -> Boolean) { repeat(400) { if (ready()) return; Thread.sleep(5) }; error("Waited too long until $what") }
private fun listening() = Thread.getAllStackTraces().keys.any { it.name == "ShowVoiceCapture" && it.isAlive }
private fun arm() = VoiceRuntime.arm(phone, SNAPSHOT, "en", "file://${model.path}")
/** Calibrated, armed and listening, as after step 3 on the Voice page. */
private fun armed() { VoiceRuntime.calibrate(phone); arm(); eventually("voice listens") { told("detail") == "Local voice recognition armed" && Microphones.last?.routedDevice != null } }
private fun showIsReady() = VoiceRuntime.update(JSONObject("""{"type":"RUN_STATE","showId":"show","setId":"set","revisionId":"revision","generation":1,"selectedCueId":"opening","nativeCommandId":0}"""))

fun main() {
  val missed = listOf<Pair<String, () -> Unit>>(
    "disarming keeps its own reason" to {
      // The microphone is let go in the middle of a read. Whether that ends the last round depends on the moment, so it is tried more than once.
      for (reason in List(4) { "Voice is disarmed" } + "Voice disarmed after route or session interruption") {
        armed(); VoiceRuntime.stop(reason)
        eventually("the microphone is let go") { !listening() }
        expect(told("detail"), reason)
      }
    },
    "arming without the microphone it was calibrated with" to {
      VoiceRuntime.calibrate(phone); Microphones.plugged = listOf(Microphones.phone)
      val before = WhisperNative.created
      val refused = runCatching { arm() }.exceptionOrNull()
      eventually("nothing listens") { !listening() }
      check(refused != null) { "It said that voice was running" }
      expect(listOf(told("armed"), told("calibrated"), WhisperNative.created - before), listOf(false, false, 0))
    },
    "a microphone unplugged in the middle of the show" to {
      armed(); showIsReady(); Thread.sleep(200); Microphones.plugged = listOf(Microphones.phone)
      eventually("voice notices that it hears another microphone") { told("armed") == false }
      expect(told("calibrated"), false)
    },
    "the app swiped away with no show" to {
      armed(); val service = ContextCompat.started!!
      service.onTaskRemoved(null)
      expect(told("armed"), false); check(service.stopped) { "The microphone service still runs" }
      // A show that is ready keeps running without its screen, and so does its voice control.
      armed(); showIsReady(); ContextCompat.started!!.onTaskRemoved(null)
      expect(told("armed"), true)
    },
  ).mapNotNull { (name, check) ->
    Microphones.plugged = listOf(Microphones.headset, Microphones.phone)
    val failure = runCatching(check).exceptionOrNull()
    if (told("armed") == true) VoiceRuntime.stop("Next check"); eventually("the last check is over") { !listening() }
    println(if (failure == null) "PASS listening: $name" else "FAIL listening: $name: ${failure.message}"); failure
  }
  model.delete()
  kotlin.system.exitProcess(if (missed.isEmpty()) 0 else 1)
}
