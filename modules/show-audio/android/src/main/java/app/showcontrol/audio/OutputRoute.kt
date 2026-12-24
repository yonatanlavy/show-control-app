package app.showcontrol.audio

/** Where the sound goes, in the words the app knows, in the order in which Android prefers them for media. */
private val outputRoutes = listOf(
  // Hearing aid, A2DP, LE headset, LE speaker, LE broadcast. A call-only headset (SCO, 7) never carries media.
  "bluetooth" to setOf(23, 8, 26, 27, 30),
  // Headphones, headset, analog and digital line, aux line, analog dock.
  "wired" to setOf(4, 3, 5, 6, 19, 31),
  // USB headset, device and accessory: most audio interfaces.
  "usb" to setOf(22, 11, 12),
  // HDMI, its return channel and eARC.
  "hdmi" to setOf(9, 10, 29),
  // A digital dock and a remote or shared screen take the sound away from the speaker, but have no word of their own.
  "other" to setOf(13, 25),
  "speaker" to setOf(2, 24),
)

/** Parts of every phone that never carry a show: earpiece, call audio, call-only Bluetooth, radio. */
private val silentParts = setOf(1, 7, 14, 18)

/** [types] are AudioDeviceInfo.TYPE_* values: what media is routed to, or everything that is connected. Null when that says nothing. */
internal fun outputRouteOf(types: Collection<Int>): String? =
  outputRoutes.firstOrNull { (_, known) -> types.any(known::contains) }?.first ?: "other".takeIf { types.any { it > 0 && it !in silentParts } }
