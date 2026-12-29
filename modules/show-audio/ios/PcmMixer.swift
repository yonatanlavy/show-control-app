import Foundation

/*
 * Puts the parts of a combined song together. Only arithmetic on 16-bit samples: no engine, no clock, no player.
 * PcmMixer.kt does the same on Android, and tests/native/mix holds both to the same numbers.
 */

enum MixCurve {
  case linear, smooth, equalPower

  init(named name: String) { self = name == "linear" ? .linear : name == "equalPower" ? .equalPower : .smooth }
  /// The shape of the player's own fades, so a part sounds as it did in the playlist.
  func rising(_ progress: Float) -> Float {
    switch self {
    case .linear: return progress
    case .smooth: return progress * progress * (3 - 2 * progress)
    case .equalPower: return sin(progress * Float.pi / 2)
    }
  }
  func falling(_ progress: Float) -> Float { self == .equalPower ? cos(progress * Float.pi / 2) : 1 - rising(progress) }
}

/// One decoded sound: 16-bit little-endian frames in `pcm`, at the rate and channel count of the finished song.
struct MixVoice {
  let pcm: URL
  let startFrame: Int64
  let frames: Int64
  let gain: Float
  let fadeInFrames: Int64
  let fadeInCurve: MixCurve
  let fadeOutFrames: Int64
  let fadeOutCurve: MixCurve
  var endFrame: Int64 { startFrame + frames }

  func level(at frame: Int64) -> Float {
    var level: Float = 1
    if frame < fadeInFrames { level = fadeInCurve.rising(Float(frame) / Float(fadeInFrames)) }
    let left = frames - frame
    if left <= fadeOutFrames { level = min(level, fadeOutCurve.falling(min(1, max(0, Float(fadeOutFrames - left) / Float(fadeOutFrames))))) }
    return level * gain
  }
}

struct MixCancelled: LocalizedError { var errorDescription: String? { "MIX_CANCELLED" } }
struct MixFailure: LocalizedError { let errorDescription: String?; init(_ message: String) { errorDescription = message } }

enum PcmMixer {
  /// The loudness is decided once per block, and slides from one block to the next.
  static let block = 256
  /// How fast the level comes back after two loud songs met, per block.
  private static let release: Float = 0.03
  private static let writeSamples = 128 * 1024

  /// Writes the frames `from` until `to` of the combined song as a WAV file.
  ///
  /// One sound alone passes through unchanged, bit for bit. Where several meet and would be louder than a file can hold,
  /// the level steps back just ahead of the peak instead of being cut off.
  static func writeWav(_ voices: [MixVoice], sampleRate: Int, channels: Int, from: Int64, to: Int64, output: URL, onFrames: (Int64) -> Void, isCancelled: () -> Bool) throws {
    guard (1...2).contains(channels), sampleRate > 0, to > from else { throw MixFailure("The combined song has no length.") }
    let bytes = (to - from) * Int64(channels) * 2
    guard bytes <= Int64(Int32.max) - 44 else { throw MixFailure("The combined song is too long.") }
    guard FileManager.default.createFile(atPath: output.path, contents: nil) else { throw MixFailure("The combined song could not be written.") }
    let out = try FileHandle(forWritingTo: output); defer { try? out.close() }
    try out.write(contentsOf: wavHeader(sampleRate: sampleRate, channels: channels, bytes: Int(bytes)))
    // A quarter of an hour has eighty million samples, so they are written in place and not one by one into a growing file.
    var packed = [Int16](repeating: 0, count: writeSamples + block * channels); var filled = 0
    func flush() throws {
      let count = filled * 2; filled = 0
      if count > 0 { try out.write(contentsOf: packed.withUnsafeBytes { Data($0.prefix(count)) }) }
    }
    let sources = try voices.filter { $0.endFrame > from && $0.startFrame < to }.map { try Source($0, channels: channels) }
    defer { sources.forEach { $0.close() } }

    func finish(_ samples: [Float], frames: Int, fromLevel: Float, toLevel: Float) throws {
      let start = filled
      samples.withUnsafeBufferPointer { source in
        packed.withUnsafeMutableBufferPointer { target in
          for index in 0..<frames {
            let now = fromLevel == 1 && toLevel == 1 ? 1 : fromLevel + (toLevel - fromLevel) * Float(index) / Float(frames)
            for sample in (index * channels)..<((index + 1) * channels) { target[start + sample] = encodedSample(source[sample] * now).littleEndian }
          }
        }
      }
      filled = start + frames * channels
      if filled >= writeSamples { try flush() }
    }

    var held: [Float]? = nil; var heldFrames = 0; var heldNeed: Float = 1; var level: Float = 1; var frame = from
    while frame < to {
      if (frame - from) % Int64(block * 64) == 0 { if isCancelled() { throw MixCancelled() }; onFrames(frame - from) }
      let frames = Int(min(Int64(block), to - frame)); var samples = [Float](repeating: 0, count: block * channels)
      for source in sources { try source.add(to: &samples, frame: frame, frames: frames) }
      let peak = samples.withUnsafeBufferPointer { loud -> Float in
        var most: Float = 0
        for index in 0..<(frames * channels) { most = max(most, abs(loud[index])) }
        return most
      }
      let need: Float = peak > 32768 ? 32767 / peak : 1
      if let waiting = held {
        // Never louder than either block allows, and coming back only slowly.
        let next = min(heldNeed, need, level + release)
        try finish(waiting, frames: heldFrames, fromLevel: level, toLevel: next); level = next
      } else { level = need }
      held = samples; heldFrames = frames; heldNeed = need; frame += Int64(frames)
    }
    if let waiting = held { try finish(waiting, frames: heldFrames, fromLevel: level, toLevel: min(level + release, heldNeed)) }
    try flush()
    onFrames(to - from)
  }

  static func encodedSample(_ value: Float) -> Int16 { Int16(max(-32768, min(32767, (value + 0.5).rounded(.down)))) }

  static func wavHeader(sampleRate: Int, channels: Int, bytes: Int) -> Data {
    var header = Data()
    func put(_ value: Int, width: Int) { for index in 0..<width { header.append(UInt8(truncatingIfNeeded: value >> (index * 8))) } }
    header.append(contentsOf: "RIFF".utf8); put(36 + bytes, width: 4); header.append(contentsOf: "WAVEfmt ".utf8); put(16, width: 4); put(1, width: 2); put(channels, width: 2)
    put(sampleRate, width: 4); put(sampleRate * channels * 2, width: 4); put(channels * 2, width: 2); put(16, width: 2); header.append(contentsOf: "data".utf8); put(bytes, width: 4)
    return header
  }

  /// Reads one decoded sound in order, a quarter of a second at a time.
  private final class Source {
    private let voice: MixVoice
    private let channels: Int
    private let file: FileHandle
    private let available: Int64
    private var buffer = [Int16]()
    private var first: Int64 = 0
    private var last: Int64 = 0

    init(_ voice: MixVoice, channels: Int) throws {
      self.voice = voice; self.channels = channels
      file = try FileHandle(forReadingFrom: voice.pcm)
      available = min(voice.frames, Int64(try file.seekToEnd()) / Int64(channels * 2))
    }
    func add(to samples: inout [Float], frame: Int64, frames: Int) throws {
      let voice = self.voice; let channels = self.channels
      var at = max(frame, voice.startFrame); let end = min(frame + Int64(frames), voice.startFrame + available)
      while at < end {
        let inside = at - voice.startFrame
        if inside < first || inside >= last { try load(inside) }
        if last <= first { return }
        let count = Int(min(end - at, last - inside)); let source = Int(inside - first) * channels; let target = Int(at - frame) * channels
        buffer.withUnsafeBufferPointer { decoded in
          samples.withUnsafeMutableBufferPointer { sum in
            for index in 0..<count {
              let level = voice.level(at: inside + Int64(index)); let place = index * channels
              for channel in place..<(place + channels) { sum[target + channel] += Float(decoded[source + channel]) * level }
            }
          }
        }
        at += Int64(count)
      }
    }
    private func load(_ inside: Int64) throws {
      try file.seek(toOffset: UInt64(inside) * UInt64(channels * 2))
      let wanted = Int(min(12_288, available - inside)) * channels * 2
      let data = try file.read(upToCount: wanted) ?? Data(); let count = data.count / 2
      buffer = [Int16](repeating: 0, count: count)
      _ = buffer.withUnsafeMutableBytes { data.copyBytes(to: $0, count: count * 2) }
      first = inside; last = inside + Int64(count / channels)
    }
    func close() { try? file.close() }
  }
}
