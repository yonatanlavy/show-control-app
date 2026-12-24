import AVFoundation

/// Where the sound goes, in the words the app knows.
enum OutputRoute: String, CaseIterable {
  // Several outputs at once are rare. The first of these that is present is the one worth naming.
  case bluetooth, airplay, wired, usb, hdmi, other, speaker
}

func outputRoute(port: AVAudioSession.Port) -> OutputRoute {
  switch port {
  case .builtInSpeaker: return .speaker
  case .headphones, .lineOut: return .wired
  case .usbAudio: return .usb
  case .bluetoothA2DP, .bluetoothLE, .bluetoothHFP: return .bluetooth
  // Both are a cable to a screen or a projector.
  case .HDMI, .displayPort: return .hdmi
  case .airPlay: return .airplay
  // The earpiece too: a show that plays into it must not read as "speaker".
  default: return .other
  }
}

/// Nil when iOS names no output.
func outputRoute(ports: [AVAudioSession.Port]) -> OutputRoute? {
  let present = Set(ports.map { outputRoute(port: $0) })
  return OutputRoute.allCases.first { present.contains($0) }
}
