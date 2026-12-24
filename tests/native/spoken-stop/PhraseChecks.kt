package app.showcontrol.voice

import org.json.JSONObject

private fun listening(language: String, vararg rules: JSONObject) = VoiceHarness(rules.toList(), language).apply { player("opening", commands = 1) }

/** What a performer says against what they typed. Each line is a phrase that did nothing, or did the wrong thing, on stage. */
internal fun phraseChecks() {
  val missed = listOf<Pair<String, () -> Unit>>(
    "vowel points stay inside their word" to {
      // Speech recognition writes the Arabic thank-you with its mark, and a script pasted into the form can carry Hebrew points.
      expect(listening("ar", rule("شكرا لكم", "PANIC_FADE")).say("شكرًا لكم."), "PANIC_FADE")
      expect(listening("he", rule("עִצְרוּ עַכְשָׁיו", "STOP_ALL")).say("עצרו עכשיו!"), "STOP_ALL")
    },
    "invisible direction marks in a pasted phrase" to {
      expect(listening("he", rule("\u200Fעצרו\u200F", "STOP_ALL")).say("עצרו."), "STOP_ALL")
      expect(listening("en", rule("\u202Astop\u202C now", "STOP_ALL")).say("Stop now."), "STOP_ALL")
    },
    "the pause written inside a Japanese phrase" to {
      expect(listening("ja", rule("さあ始めよう", "GO")).say("さあ、始めよう。"), "GO")
      expect(listening("ja", rule("はい、止めて", "STOP_ALL")).say("はい止めて"), "STOP_ALL")
    },
    "sounds that are only described" to {
      // The song itself is written down like this, so it must not start the rule for the word "music".
      for (heard in listOf("[מוזיקה]", "(מוזיקה)", "♪ מוזיקה ♪")) expect(listening("he", rule("מוזיקה", "GO")).say(heard))
      expect(listening("en", rule("applause", "PANIC_FADE")).say("(audience applause)"))
      expect(listening("ja", rule("音楽", "GO")).say("（音楽）"))
      expect(listening("he", rule("מוזיקה", "GO")).say("מוזיקה, בבקשה"), "GO")
      expect(listening("en", rule("stop now", "STOP_ALL")).say("[Music] Stop now!"), "STOP_ALL")
      // Words over a song can be written between notes. They start nothing, but a stop said there still counts.
      expect(listening("en", rule("stop now", "STOP_ALL")).say("♪ Stop now ♪"), "STOP_ALL"); expect(listening("he", rule("די", "PANIC_FADE")).say("♪ די ♪"), "PANIC_FADE")
      expect(listening("en", rule("go on", "GO")).say("♪ Go on ♪"))
    },
    "a longer phrase that contains another rule's phrase" to {
      val rules = arrayOf(rule("stop", "STOP_ALL"), rule("stop the music", "PANIC_FADE"))
      expect(listening("en", *rules).say("Please stop the music."), "PANIC_FADE")
      expect(listening("en", *rules).say("Stop!"), "STOP_ALL")
      // Two separate wishes in one sentence stay a riddle, and nothing happens.
      expect(listening("en", rule("lights", "GO"), rule("quiet", "STOP_ALL")).say("lights and quiet"))
    },
    "two rules that want the same thing" to {
      expect(listening("en", rule("stop now", "STOP_ALL"), rule("that's enough", "STOP_ALL")).say("Stop now, that's enough."), "STOP_ALL")
      expect(listening("en", rule("stop now", "STOP_ALL"), rule("that's enough", "STOP_ALL", delayMs = 3_000)).say("Stop now, that's enough."))
    },
    "a stop right after another spoken command" to {
      for ((words, type) in listOf("stop now" to "STOP_ALL", "fade it" to "PANIC_FADE")) listening("en", rule("next one", "GO"), rule(words, type)).run {
        expect(say("next one"), "GO")
        expect(say("next one", after = 1_500))
        expect(say(words, after = 400), type)
      }
    },
    "words said while the last sentence is still being worked out" to {
      expect(listening("en", rule("stop now", "STOP_ALL")).say("so I asked her to think of a card") { hear("stop now") }, "STOP_ALL")
      // Only the newest words wait, so a long story never builds a queue of old wishes.
      expect(listening("en", rule("next one", "GO"), rule("stop now", "STOP_ALL")).say("think of a card") { hear("next one"); hear("stop now") }, "STOP_ALL")
    },
    "letters typed without their accent or hamza" to {
      expect(listening("ar", rule("اوقف", "STOP_ALL")).say("أوقف."), "STOP_ALL")
      expect(listening("es", rule("musica ya", "GO")).say("¡Música ya!"), "GO")
      expect(listening("ru", rule("все стоп", "STOP_ALL")).say("Всё, стоп."), "STOP_ALL")
      // In Japanese the small marks make another word.
      expect(listening("ja", rule("かき", "GO")).say("がき"))
    },
  ).mapNotNull { (name, check) -> runCatching(check).exceptionOrNull()?.let { "$name: ${it.message}" }.also { println(if (it == null) "PASS spoken phrase: $name" else "FAIL spoken phrase: $it") } }
  check(missed.isEmpty()) { missed.joinToString("\n") }
}
