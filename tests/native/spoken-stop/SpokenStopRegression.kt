package app.showcontrol.voice

import org.json.JSONObject

internal fun expect(actual: List<String>, vararg expected: String) = check(actual == expected.toList()) { "Expected ${expected.toList()} but got $actual" }
internal fun rule(words: String, type: String, song: String? = null, delayMs: Long = 0) = JSONObject(
  mapOf("phrases" to listOf(words), "action" to mapOf("type" to type), "delayMs" to delayMs) + (song?.let { mapOf("cueId" to it) } ?: emptyMap()))

fun main() {
  val rules = listOf(rule("stop now", "STOP_ALL"), rule("fade it", "PANIC_FADE"), rule("next one", "GO"), rule("stop soon", "STOP_ALL", delayMs = 5_000),
    rule("quiet", "PANIC_FADE", song = "opening"), rule("quiet", "GO", song = "finale"))
  fun during(song: String) = VoiceHarness(rules).apply { player(song, commands = 1) }

  // The same song all along: every rule works.
  for ((words, type) in listOf("stop now" to "STOP_ALL", "fade it" to "PANIC_FADE", "next one" to "GO", "stop soon" to "STOP_ALL")) expect(during("opening").say(words), type)

  // The reported miss: the song changes by itself while the words are being worked out.
  during("opening").run {
    expect(say("stop now") { player("finale", commands = 1) }, "STOP_ALL")
    player("opening", commands = 1); expect(say("fade it") { player("finale", commands = 1) }, "PANIC_FADE")
    // Anything else was meant for the song before, and so was a stop that should come later.
    player("opening", commands = 1); expect(say("next one") { player("finale", commands = 1) })
    player("opening", commands = 1); expect(say("stop soon") { player("finale", commands = 1) })
  }
  // The words keep the meaning they had in the song where they were said.
  expect(during("opening").say("quiet") { player("finale", commands = 1) }, "PANIC_FADE")
  expect(during("finale").say("quiet") { player("opening", commands = 1) })
  expect(during("finale").say("quiet"), "GO")

  // "Fade it", then GO because it seemed too slow: the late fade-out must not silence the new song.
  expect(during("opening").say("fade it") { player("finale", commands = 2) })
  // Back or a chosen song also starts a new run of the same playlist.
  expect(during("opening").say("stop now") { player("opening", commands = 2, generation = 2) })
  // GO first, then "stop now" while the old song is still fading out: the press was not after the words.
  during("opening").run { player("opening", commands = 2); expect(say("stop now") { player("finale", commands = 2) }, "STOP_ALL") }

  // A stop that already ran, or another playlist, ends listening. Nothing comes late.
  expect(during("opening").say("stop now") { safetyStop() })
  expect(during("opening").say("stop now") { player("finale", commands = 1, revision = "edited") })
  phraseChecks()
  println("PASS spoken stop: automatic song changes, pressed GO, song rules, delays and replaced playlists")
}
