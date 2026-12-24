package app.showcontrol.audio

/** Production rules for one Back after a mistaken GO, without a device or decoder. */
fun main() {
  val order = listOf("one", "two", "three", "four")
  fun cut(id: String, at: Long?, duration: Long? = 180_000, loops: Boolean = false) = cutPlace(id, at, duration, loops)

  check(cut("two", 41_000) == ResumePoint("two", 41_000, 180_000)) { "A GO mid-song must keep the exact place it cut" }
  check(cut("two", null) == null && cut("two", 41_000, null) == null) { "An unmeasured place means the beginning" }
  check(cut("two", 0) == null && cut("two", -3) == null && cut("two", 180_000) == null)
  check(cut("two", 179_700) == null) { "A song in its last moment has been heard" }
  check(cut("bed", 9_900, 10_000, loops = true) == ResumePoint("bed", 9_900, 10_000)) { "A loop has no last moment" }

  // Song two played, GO pressed one time too many, song three is sounding.
  val mistake = BackTarget(1, cut("two", 41_000))
  check(backTarget(2, true, mistake, false) === mistake)
  // Stop or a panic fade first, then Back: the place is still there.
  check(backTarget(2, false, mistake, false) === mistake)
  // Back again: the same song from its beginning, then the song before it, then nothing further.
  check(backTarget(1, false, null, true) == BackTarget(1))
  check(backTarget(1, false, null, false) == BackTarget(0))
  check(backTarget(0, false, null, false) == null)
  check(backTarget(0, false, null, true) == BackTarget(0))

  // A song started from silence by mistake goes back to silence with the same song ready.
  check(backTarget(2, true, BackTarget(2), false) == BackTarget(2))
  // After Stop that is already the case, so Back must do something useful instead.
  check(backTarget(2, false, BackTarget(2), false) == BackTarget(1))
  // Continuing from a kept place and stopping again returns to that place.
  val continued = BackTarget(1, cut("two", 41_000))
  check(backTarget(1, true, continued, false) === continued)
  check(backTarget(1, false, continued, false) === continued)
  // A place that is already armed is never offered twice in a row.
  check(backTarget(1, false, continued, true) == BackTarget(1))

  // An automatic change (crossfade or autoplay) goes back to the beginning of the song before it.
  check(backTarget(3, true, BackTarget(2), false) == BackTarget(2))
  check(!BackTarget(2).hasPosition && !BackTarget(2, ResumePoint("three", null, 10)).hasPosition && mistake.hasPosition)
  // The show ended by a GO on the last song: Back returns to that song.
  val ended = BackTarget(3, cut("four", 5_000))
  check(backTarget(order.size, false, ended, false) === ended)
  check(backTarget(order.size, false, null, false) == BackTarget(3)) { "A show that ended by itself goes back to its last song" }
  // An older session without a recorded start still goes to the previous song and never below the first.
  check(backTarget(2, true, null, false) == BackTarget(1) && backTarget(0, true, null, false) == BackTarget(0))
  for (selected in 0..order.size) for (active in listOf(true, false)) for (armed in listOf(selected < order.size, false)) for (undo in listOf(null, mistake, BackTarget(0), BackTarget(3))) {
    val back = backTarget(selected, active, undo, armed)
    check(back == null || back.index in order.indices) { "Back must always name a cue in this playlist" }
    check(active || back == null || back.index != selected || back.hasPosition || armed) { "An idle Back must never be a silent no-op" }
  }
  check(SELECTION_FADE_MS in 300..800)

  // Shared with the Swift check. Run from the repository's root.
  val stops = java.io.File("tests/native/stop-decision.cases").readLines().filterNot { it.startsWith("#") || it.isBlank() }.map { it.trim().split(Regex(" +")) }
  check(stops.size > 20) { "The shared table of stops is missing" }
  for (row in stops) {
    val ready = readyAfterStop(row[0].toInt(), row[1] == "yes", row[2].toIntOrNull(), row[3] == "yes", row[4].toLong(), row[5].toLongOrNull())
    check(ready == row[6].toIntOrNull()) { "A stop at $row left $ready ready" }
  }
  println("PASS back target: cut place, undo after GO/Stop/panic, walking back, automatic changes, finished show, bounds and the song that is ready after a stop")
}
