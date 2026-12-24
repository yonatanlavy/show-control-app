package app.showcontrol.audio

/** The production mapping from Android's device types to the output the app names. Run from the repository's root. */
fun main() {
  val cases = java.io.File("tests/native/output-route.cases").readLines().filterNot { it.startsWith("#") || it.isBlank() }.map { it.trim().split(Regex(" +")) }
  check(cases.size > 25)
  for ((devices, expected) in cases) {
    val types = devices.split("+").map(String::toInt)
    for (order in listOf(types, types.reversed())) check((outputRouteOf(order) ?: "-") == expected) { "$devices: expected $expected, got ${outputRouteOf(order)}" }
  }
  check(outputRouteOf(emptyList()) == null) { "No observation must never become a reassuring speaker" }
  println("PASS output route: speaker, cable, USB, Bluetooth, HDMI, docks, call-only headsets and unknown outputs")
}
