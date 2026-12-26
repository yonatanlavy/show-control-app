package app.showcontrol.audio

/** Shared with the Swift check. Run from the repository's root. */
private fun table(name: String): List<List<String>> = java.io.File("tests/native/$name").readLines().filterNot { it.startsWith("#") || it.isBlank() }.map { it.trim().split(Regex(" +")) }

fun main() {
  val goCases = table("go-decision.cases")
  check(goCases.size > 10) { "The shared GO table is missing" }
  for ((paused, transitioning, started, audio, rest) in goCases.map { it.take(4) + listOf(it.drop(4).joinToString(" ")) }) {
    val (sounding, expected) = rest.split(" ")
    val action = rootGoAction(paused == "yes", transitioning == "yes", started == "yes", audio == "yes", sounding.toLongOrNull())
    check(action.name.replace("_", "").equals(expected, ignoreCase = true)) { "GO with paused=$paused transitioning=$transitioning started=$started audio=$audio sounding=$sounding: expected $expected, got $action" }
  }
  check(rootGoAction(false, false, true, false) == RootGoAction.ADVANCE_ROOT) { "A group cannot restart just because it has no primary audio voice" }
  check(rootGoAction(false, false, true, true) == RootGoAction.ADVANCE_ROOT)
  check(rootGoAction(false, false, false, true) == RootGoAction.ADVANCE_AUDIO)
  check(rootGoAction(false, false, false, false) == RootGoAction.START)
  for (group in listOf(false, true)) for (audio in listOf(false, true)) {
    check(rootGoAction(false, true, group, audio) == RootGoAction.IGNORE)
    check(rootGoAction(true, true, group, audio) == RootGoAction.RESUME)
  }
  check(rootCanComplete(true, false, false, 0, 0, false))
  check(!rootCanComplete(true, false, false, 0, 1, false)) { "A later child keeps the root alive" }
  check(!rootCanComplete(true, false, false, 1, 0, false)) { "One finished child cannot advance its siblings" }
  check(!rootCanComplete(true, true, false, 0, 0, false))
  check(!rootCanComplete(true, false, true, 0, 0, false))
  check(!rootCanComplete(true, false, false, 0, 0, true))
  check(!rootCanComplete(false, false, false, 0, 0, false))
  check(rootFutureCapacity(0, 0, 8)) { "Outgoing main slots can be reused after their fade" }
  check(rootFutureCapacity(3, 1, 4))
  check(!rootFutureCapacity(3, 1, 4, 1)) { "New Hits cannot steal the committed future capacity" }
  check(!rootFutureCapacity(8, 0, 1))
  check(!rootFutureCapacity(-1, 0, 1))
  check(!rootFutureCapacity(0, 9, 0))
  check(rootExitReady(false, false, 0)) { "Nothing is left to fade, so the next song does not wait for the rest of the fade" }
  check(!rootExitReady(false, false, 1))
  check(!rootExitReady(true, false, 1)) { "An outgoing voice that has not finished its fade still owns the transition" }
  check(rootExitReady(true, false, 0))
  check(rootExitReady(true, true, 1)) { "Crossfade starts incoming after its delay while retaining outgoing audio" }
  check(!rootExitReady(false, true, 0))
  check(!rootExitReady(true, false, -1))

  val gate = RootAdmissionGate(4, 7, 2, setOf("a", "b"))
  check(!gate.markReady("a", 3, 7) && !gate.markReady("a", 4, 6))
  check(!gate.markReady("unknown", 4, 7))
  check(gate.markReady("a", 4, 7))
  check(!gate.markReady("a", 4, 7))
  check(!gate.beginFade(4, 7, false)) { "The entire group must be prepared" }
  check(gate.markReady("b", 4, 7) && gate.phase == RootAdmissionPhase.READY)
  check(!gate.beginFade(4, 7, true)) { "Preparation must not unpause transport" }
  check(gate.beginFade(4, 7, false))
  check(!gate.beginFade(4, 7, false) && !gate.refuse(4, 7))
  check(!gate.commit(4, 7, true) && !gate.commit(5, 7, false))
  check(gate.commit(4, 7, false) && !gate.commit(4, 7, false))
  check(!gate.cancel())
  val cancelled = RootAdmissionGate(4, 7, 3, setOf("a"))
  check(cancelled.cancel() && !cancelled.cancel())
  check(!cancelled.markReady("a", 4, 7)) { "Late readiness after panic must not start audio" }
  val refused = RootAdmissionGate(4, 7, 3, setOf("a"))
  check(refused.refuse(4, 7) && !refused.refuse(4, 7) && !refused.cancel())
  val empty = RootAdmissionGate(4, 7, 3, emptySet())
  check(empty.beginFade(4, 7, false) && empty.commit(4, 7, false))
  check(runCatching { RootAdmissionGate(4, 7, 3, (1..9).map(Int::toString).toSet()) }.isFailure)

  val clock = SoundingClock()
  check(clock.soundedMs(9_000) == 0L && clock.unbrokenMs(9_000) == null) { "A song still being prepared or counting down has not been heard" }
  clock.pause(9_100); clock.resume(9_200)
  check(clock.soundedMs(9_900) == 0L && clock.unbrokenMs(9_900) == null) { "Pausing a countdown is not listening" }
  clock.begin(10_000); clock.begin(12_000)
  check(clock.soundedMs(12_500) == 2_500L && clock.unbrokenMs(12_500) == 2_500L) { "A later part of a group must not start the song again" }
  clock.pause(13_000); clock.pause(20_000)
  check(clock.soundedMs(60_000) == 3_000L && clock.unbrokenMs(60_000) == null) { "Time on pause is not listening" }
  clock.resume(61_000); clock.resume(61_500)
  check(clock.soundedMs(62_000) == 4_000L && clock.unbrokenMs(62_000) == 1_000L)
  check(clock.unbrokenMs(60_000) == 0L && clock.soundedMs(60_000) == 3_000L) { "A clock never runs backwards" }
  clock.reset(); check(clock.soundedMs(70_000) == 0L && clock.unbrokenMs(70_000) == null)
  println("Root transport/admission: group GO, aggregate completion, capacity, full preparation, pause, stale work, refusal, panic cancellation and listening time passed")
}
