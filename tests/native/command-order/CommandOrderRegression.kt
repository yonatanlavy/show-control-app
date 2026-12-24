package app.showcontrol.audio

private fun expect(actual: List<String>, vararg expected: String) = check(actual == expected.toList()) { "Expected ${expected.toList()} but got $actual" }

fun main() {
  NativeRemoteCoordinator.setArmed(true)
  val refused = "RECOVERABLE_REFUSAL"

  // The reported lock-up: GO is still waiting when the fade-out button is pressed.
  CommandOrderService().run {
    send(1, "GO"); expect(settle(), "GO", "ok 1")
    send(2, "GO"); send(3, "PANIC_FADE")
    expect(settle(), "PANIC_FADE", "ok 3", "$refused 2")
    send(4, "GO"); expect(settle(), "GO", "ok 4")
  }
  // Every waiting press is dropped, a full stop mutes at once, and the show goes on.
  CommandOrderService().run {
    send(1, "GO"); send(2, "TRIGGER_HIT"); send(3, "PAUSE"); send(4, "STOP_ALL")
    expect(settle(), "mute", "STOP_ALL", "ok 4", "$refused 1", "$refused 2", "$refused 3")
    send(5, "PREVIOUS"); send(6, "GO"); expect(settle(), "PREVIOUS", "GO", "ok 5", "ok 6")
  }
  // A playlist from before contextual transport uses the same queue.
  CommandOrderService("legacyCueStack").run {
    send(1, "TRIGGER_CUE"); send(2, "PANIC_FADE"); expect(settle(), "PANIC_FADE", "ok 2", "$refused 1")
    send(3, "TRIGGER_CUE"); expect(settle(), "SOUND", "ok 3")
  }
  // Panic lands while a Hit or an older playlist's song is still being prepared: no sound, and no lock-up.
  for ((mode, type) in listOf("oms" to "TRIGGER_HIT", "legacyCueStack" to "TRIGGER_CUE")) CommandOrderService(mode).run {
    whilePreparing = { send(2, "PANIC_FADE") }
    send(1, type); expect(settle(), "PANIC_FADE", "$refused 1", "ok 2")
    send(3, type); expect(settle(), "SOUND", "ok 3")
  }
  // A stop from a remote or the lock screen has no command ID of its own. It still wins over a waiting GO.
  CommandOrderService().run {
    send(1, "GO"); remote("STOP_ALL")
    expect(settle(), "mute", "STOP_ALL", "accepted STOP_ALL", "$refused 1")
    send(2, "GO"); expect(settle(), "GO", "ok 2")
    send(3, "GO"); remote("PANIC_FADE", epoch = null)
    expect(settle(), "PANIC_FADE", "accepted PANIC_FADE", "$refused 3")
  }
  // A stop that already muted the song always runs, behind a newer panic and for a song that just changed.
  CommandOrderService().run {
    remote("STOP_ALL"); send(1, "PANIC_FADE")
    expect(settle(), "mute", "PANIC_FADE", "STOP_ALL", "accepted STOP_ALL", "ok 1")
    contextIsCurrent = false; remote("STOP_ALL", epoch = null); expect(settle(), "mute", "STOP_ALL", "accepted STOP_ALL"); contextIsCurrent = true
    // One asked for later neither mutes now nor drops what is waiting.
    send(2, "GO"); remote("STOP_ALL", epoch = null, delayMs = 5000); expect(settle(), "later 5000", "accepted STOP_ALL", "GO", "ok 2")
    remote("PANIC_FADE", epoch = null, delayMs = 5000); expect(settle(), "later 5000", "accepted PANIC_FADE")
    // An old notification button is not a new stop.
    val old = NativeRemoteCoordinator.commandEpoch("GO")!!; NativeRemoteCoordinator.commandEpoch("STOP_ALL")
    remote("STOP_ALL", epoch = old); expect(settle())
  }
  // Two quick safety presses arrive newest first. Both run, and neither is a fault.
  CommandOrderService().run {
    send(1, "PANIC_FADE"); send(2, "PANIC_FADE"); expect(settle(), "PANIC_FADE", "PANIC_FADE", "ok 2", "ok 1")
    send(3, "STOP_ALL"); send(4, "PANIC_FADE"); expect(settle(), "mute", "PANIC_FADE", "STOP_ALL", "ok 4", "ok 3")
    send(5, "GO"); expect(settle(), "GO", "ok 5")
  }
  // A press after the stop keeps its place behind it.
  CommandOrderService().run {
    send(1, "PANIC_FADE"); send(2, "GO"); expect(settle(), "PANIC_FADE", "GO", "ok 1", "ok 2")
  }
  // Real duplicates are still refused, and still close the show rather than play twice.
  CommandOrderService().run {
    send(1, "GO"); settle()
    send(1, "GO"); expect(settle(), "FAULT STALE_COMMAND", "STALE_COMMAND 1")
    send(2, "PANIC_FADE"); settle()
    send(2, "PANIC_FADE"); expect(settle(), "FAULT STALE_COMMAND", "STALE_COMMAND 2")
    send(3, "GO"); settle()
    send(2, "STOP_ALL"); expect(settle(), "mute", "FAULT STALE_COMMAND", "STALE_COMMAND 2")
  }
  // A refused GO used its ID; the next press is not a duplicate of it.
  CommandOrderService().run {
    refuseNext = true; send(1, "GO"); expect(settle(), "$refused 1")
    send(2, "GO"); expect(settle(), "GO", "ok 2")
  }
  // A remote or spoken GO with nothing to do is refused quietly. The show stays usable for the next press.
  CommandOrderService().run {
    refuseNext = true; remote("GO"); expect(settle(), "rejected GO")
    remote("PREVIOUS"); expect(settle(), "PREVIOUS", "accepted PREVIOUS")
    refuseNext = true; remote("GO", epoch = null); expect(settle(), "rejected GO")
    // So is a spoken command that was meant for the song before this one, and a stop that was asked for later.
    contextIsCurrent = false; remote("GO", epoch = null); expect(settle(), "rejected GO")
    remote("PANIC_FADE", epoch = null, delayMs = 5000); expect(settle(), "rejected PANIC_FADE")
    // A stop or fade-out for right now is for whatever is sounding, so it always runs.
    remote("PANIC_FADE", epoch = null); expect(settle(), "PANIC_FADE", "accepted PANIC_FADE")
    remote("STOP_ALL", epoch = null); expect(settle(), "mute", "STOP_ALL", "accepted STOP_ALL"); contextIsCurrent = true
    send(1, "GO"); expect(settle(), "GO", "ok 1")
  }
  // With no prepared show there is nothing to protect, and the ordinary refusal stands.
  NativeRemoteCoordinator.setArmed(false)
  CommandOrderService().run { prepared = null; send(1, "GO"); expect(settle(), "FAULT ENGINE_NOT_PREPARED", "ENGINE_NOT_PREPARED 1") }
  println("PASS command order: GO before panic or stop, remote stops, quick safety presses, duplicates and refusals")
}
