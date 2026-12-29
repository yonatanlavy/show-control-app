import Foundation

/// The same as MixRun.kt: plays every case of cases.txt into a WAV file. What comes out is judged elsewhere.
let folder = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let cases = try String(contentsOf: URL(fileURLWithPath: CommandLine.arguments[2]), encoding: .utf8).split(separator: "\n").map(String.init).filter { !$0.hasPrefix("#") }

func samples(_ part: [String], rate: Int, channels: Int) -> Data {
  let frames = Int(part[5])!; var data = Data(capacity: frames * channels * 2)
  for frame in 0..<frames {
    let raw: Double
    switch part[1] {
    case "sine": raw = sin(2 * Double.pi * Double(part[2])! * Double(frame) / Double(rate)) * Double(part[3])!
    case "ramp": raw = Double(frame % 65_536) - 32_768
    default: raw = Double(part[3])!
    }
    let value = max(-32_768, min(32_767, Int((raw + 0.5).rounded(.down))))
    for channel in 0..<channels {
      let encoded = UInt16(bitPattern: Int16(max(-32_768, min(32_767, channel == 0 ? value : -value))))
      data.append(UInt8(truncatingIfNeeded: encoded)); data.append(UInt8(truncatingIfNeeded: encoded >> 8))
    }
  }
  return data
}

var index = 0; var sound = 0
while index < cases.count {
  let head = cases[index].split(separator: " ").map(String.init); index += 1
  let rate = Int(head[2])!; let channels = Int(head[3])!; let from = Int64(head[4])!; let to = Int64(head[5])!
  var voices: [MixVoice] = []
  while index < cases.count, cases[index].hasPrefix("voice") {
    let part = cases[index].split(separator: " ").map(String.init); index += 1
    let file = folder.appendingPathComponent("sound-\(sound).pcm"); sound += 1
    try samples(part, rate: rate, channels: channels).write(to: file)
    voices.append(MixVoice(pcm: file, startFrame: Int64(part[4])!, frames: Int64(part[5])!, gain: Float(part[6])!, fadeInFrames: Int64(part[7])!, fadeInCurve: MixCurve(named: part[8]), fadeOutFrames: Int64(part[9])!, fadeOutCurve: MixCurve(named: part[10])))
  }
  var told: Int64 = 0
  try PcmMixer.writeWav(voices, sampleRate: rate, channels: channels, from: from, to: to, output: folder.appendingPathComponent("\(head[1]).wav"), onFrames: { precondition($0 >= told); told = $0 }, isCancelled: { false })
  precondition(told == to - from)
}
// Asked to stop: it says so.
do {
  try PcmMixer.writeWav([MixVoice(pcm: folder.appendingPathComponent("sound-0.pcm"), startFrame: 0, frames: 44_100, gain: 1, fadeInFrames: 0, fadeInCurve: .smooth, fadeOutFrames: 0, fadeOutCurve: .smooth)], sampleRate: 44_100, channels: 2, from: 0, to: 44_100, output: folder.appendingPathComponent("stopped.wav"), onFrames: { _ in }, isCancelled: { true })
  preconditionFailure("It did not stop.")
} catch is MixCancelled {}
