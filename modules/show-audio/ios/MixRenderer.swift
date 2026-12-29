import AVFoundation
import CryptoKit

/// Makes one recording out of the parts of a combined song, before the show and never during one.
///
/// Each part is decoded once and kept, so a moved join is only a new pass over sounds that are ready. The engine of the
/// show knows nothing of this: what it gets is a finished file.
enum MixRenderer {
  private final class Job {
    private let lock = NSLock()
    private let total: Int64
    private var done: Int64 = 0
    private var stopped = false
    init(total: Int64) { self.total = max(1, total) }
    var isCancelled: Bool { lock.lock(); defer { lock.unlock() }; return stopped }
    var share: Double { lock.lock(); defer { lock.unlock() }; return min(1, Double(done) / Double(total)) }
    var frames: Int64 { lock.lock(); defer { lock.unlock() }; return done }
    func cancel() { lock.lock(); stopped = true; lock.unlock() }
    func add(_ frames: Int64) { lock.lock(); done += frames; lock.unlock() }
    func reach(_ frames: Int64) { lock.lock(); done = frames; lock.unlock() }
  }
  private struct Sound: Hashable { let file: URL; let trimInMs: Int64; let trimOutMs: Int64; let rate: Double }

  private static let lock = NSLock()
  private static var jobs: [String: Job] = [:]
  /// Asked to stop before it had begun.
  private static var stopped: Set<String> = []
  /// Decoding a second takes far longer than mixing one, and the number that is shown should say so.
  private static let decodeWeight: Int64 = 8
  private static let spareBytes: Int64 = 32_000_000
  private static let keptBytes: Int64 = 500_000_000
  private static let pieceFrames: AVAudioFrameCount = 16_384

  static func progress(_ id: String) -> Double { lock.lock(); defer { lock.unlock() }; return jobs[id]?.share ?? 0 }
  static func cancel(_ id: String) { lock.lock(); stopped.insert(id); let job = jobs[id]; lock.unlock(); job?.cancel() }
  static func cancelAll() { lock.lock(); let running = Array(jobs.values); lock.unlock(); running.forEach { $0.cancel() } }
  private static func folder() throws -> URL {
    try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("show-control-mix", isDirectory: true)
  }
  /// The decoded sounds take 10 MB a minute. They are only needed while somebody is still changing the song.
  static func release() {
    lock.lock(); let busy = !jobs.isEmpty; lock.unlock()
    if !busy, let folder = try? folder() { try? FileManager.default.removeItem(at: folder) }
  }

  /// `approved` answers with the real place of a file the app owns, and refuses every other.
  static func render(_ json: String, approved: (String) throws -> URL) throws -> [String: Any] {
    guard let request = try JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any], let id = request["jobId"] as? String,
      let outputUri = request["outputUri"] as? String, let named = URL(string: outputUri), let items = request["parts"] as? [[String: Any]], !items.isEmpty else { throw MixFailure("A combined song needs at least one part.") }
    let output = try approved(named.deletingLastPathComponent().absoluteString).appendingPathComponent(named.lastPathComponent)
    guard !FileManager.default.fileExists(atPath: output.path) else { throw MixFailure("The new file needs a free place in app-owned storage.") }
    func number(_ item: [String: Any], _ key: String, _ fallback: Double = 0) -> Double { (item[key] as? NSNumber)?.doubleValue ?? fallback }
    let sounds = try items.map { item in Sound(file: try approved(item["uri"] as? String ?? ""), trimInMs: Int64(number(item, "trimInMs")), trimOutMs: Int64(number(item, "trimOutMs")), rate: number(item, "playbackRate", 1)) }
    guard sounds.allSatisfy({ $0.trimInMs >= 0 && $0.trimOutMs > $0.trimInMs && (0.7...2).contains($0.rate) }) else { throw MixFailure("A part of the combined song has invalid cuts.") }
    let formats = try Set(sounds.map(\.file)).map { try AVAudioFile(forReading: $0).processingFormat }
    let sampleRate = formats.map { outputRate(Int($0.sampleRate)) }.max() ?? 48_000; let channels = formats.contains { $0.channelCount > 1 } ? 2 : 1
    func frames(_ milliseconds: Int64) -> Int64 { milliseconds * Int64(sampleRate) / 1_000 }
    let starts = items.map { Int64(number($0, "startMs")) }; let lengths = items.map { Int64(number($0, "lengthMs")) }
    let lengthMs = zip(starts, lengths).map(+).max() ?? 1
    let from = frames(min(max(0, Int64(number(request, "fromMs"))), lengthMs - 1)); let to = max(from + 1, frames(min(max(0, Int64(number(request, "toMs", Double(lengthMs)))), lengthMs)))
    let cache = try folder(); try FileManager.default.createDirectory(at: cache, withIntermediateDirectories: true)
    var decoded: [Sound: URL] = [:]
    for sound in Set(sounds) {
      let attributes = try FileManager.default.attributesOfItem(atPath: sound.file.path)
      let key = "\(sound.file.path)|\(attributes[.size] ?? 0)|\((attributes[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0)|\(sound.trimInMs)|\(sound.trimOutMs)|\(sound.rate)|\(sampleRate)|\(channels)"
      decoded[sound] = cache.appendingPathComponent(SHA256.hash(data: Data(key.utf8)).map { String(format: "%02x", $0) }.joined() + ".pcm")
    }
    // Only what is heard between `from` and `to` has to be ready.
    let needed = Set(sounds.indices.filter { frames(starts[$0]) < to && frames(starts[$0] + lengths[$0]) > from }.map { sounds[$0] })
    let missing = needed.filter { !FileManager.default.fileExists(atPath: decoded[$0]!.path) }
    func soundingFrames(_ sound: Sound) -> Int64 { frames(Int64(Double(sound.trimOutMs - sound.trimInMs) / sound.rate) + 1) }
    let room = (missing.map(soundingFrames).reduce(0, +) + to - from) * Int64(channels) * 2 + spareBytes
    keepRoom(in: cache, wanted: Set(decoded.values.map(\.lastPathComponent)))
    if let free = try? cache.resourceValues(forKeys: [.volumeAvailableCapacityKey]).volumeAvailableCapacity, Int64(free) < room { throw MixFailure("Not enough free storage to put the songs together.") }
    let job = Job(total: missing.map(soundingFrames).reduce(0, +) * decodeWeight + to - from)
    lock.lock(); jobs[id] = job; if stopped.remove(id) != nil { job.cancel() }; lock.unlock()
    defer { lock.lock(); jobs[id] = nil; stopped.remove(id); lock.unlock() }
    do {
      try decodeAll(Array(missing), decoded, sampleRate: sampleRate, channels: channels, job: job)
      if job.isCancelled { throw MixCancelled() }
      // A compressed file is often some hundredths of a second shorter than it says. Its fade ends where its sound does, and a song that follows it without a pause begins there.
      var earlier: Int64 = 0; var missingEnd: Int64 = 0
      let voices = items.indices.map { index -> MixVoice in
        let item = items[index]; if item["follows"] as? Bool == true { earlier += missingEnd }
        let planned = frames(starts[index]); let length = frames(starts[index] + lengths[index]) - planned; let start = max(0, planned - earlier); let pcm = decoded[sounds[index]]!
        let size = (try? FileManager.default.attributesOfItem(atPath: pcm.path)[.size] as? NSNumber)?.int64Value; let short = size.map { length - $0 / Int64(channels * 2) } ?? 0
        missingEnd = short >= 1 && short <= Int64(sampleRate) / 4 ? short : 0
        return MixVoice(pcm: pcm, startFrame: start, frames: length - missingEnd, gain: Float(min(1, max(0, number(item, "gain")))),
          fadeInFrames: frames(Int64(number(item, "fadeInMs"))), fadeInCurve: MixCurve(named: item["fadeInCurve"] as? String ?? ""),
          fadeOutFrames: frames(Int64(number(item, "fadeOutMs"))), fadeOutCurve: MixCurve(named: item["fadeOutCurve"] as? String ?? ""))
      }
      let decodedShare = job.frames; let end = request["toMs"] != nil ? to : max(from + 1, voices.map { $0.startFrame + $0.frames }.max() ?? to)
      try PcmMixer.writeWav(voices, sampleRate: sampleRate, channels: channels, from: from, to: end, output: output, onFrames: { job.reach(decodedShare + $0) }, isCancelled: { job.isCancelled })
      return ["durationMs": (end - from) * 1_000 / Int64(sampleRate), "bytes": (end - from) * Int64(channels) * 2 + 44, "sampleRate": sampleRate, "channels": channels]
    } catch { try? FileManager.default.removeItem(at: output); throw error }
  }

  /// Several songs are decoded side by side, so three of them take hardly longer than the longest one.
  private static func decodeAll(_ missing: [Sound], _ decoded: [Sound: URL], sampleRate: Int, channels: Int, job: Job) throws {
    let failures = NSLock(); var failure: Error?
    DispatchQueue.concurrentPerform(iterations: missing.count) { index in
      let target = decoded[missing[index]]!; let partial = target.appendingPathExtension("part")
      do {
        try? FileManager.default.removeItem(at: partial)
        try decode(missing[index], sampleRate: sampleRate, channels: channels, output: partial, job: job)
        try FileManager.default.moveItem(at: partial, to: target)
      } catch {
        job.cancel(); try? FileManager.default.removeItem(at: partial)
        failures.lock(); if failure == nil || failure is MixCancelled { failure = error }; failures.unlock()
      }
    }
    if let failure { throw failure }
  }

  /// Older decoded sounds go first, and only when they take much of the phone.
  private static func keepRoom(in cache: URL, wanted: Set<String>) {
    let keys: Set<URLResourceKey> = [.fileSizeKey, .contentModificationDateKey]
    let others = ((try? FileManager.default.contentsOfDirectory(at: cache, includingPropertiesForKeys: Array(keys))) ?? []).filter { !wanted.contains($0.lastPathComponent) }
      .map { file -> (file: URL, bytes: Int64, at: Date) in let values = try? file.resourceValues(forKeys: keys); return (file, Int64(values?.fileSize ?? 0), values?.contentModificationDate ?? .distantPast) }.sorted { $0.at < $1.at }
    var kept = others.map(\.bytes).reduce(0, +)
    for entry in others where kept > keptBytes { kept -= entry.bytes; try? FileManager.default.removeItem(at: entry.file) }
  }

  /// 44.1 and 48 kHz stay as they are, and above 48 nothing is heard.
  private static func outputRate(_ rate: Int) -> Int { [44_100, 22_050, 11_025, 88_200].contains(rate) ? 44_100 : 48_000 }

  /// One sound between its cuts, at its speed, as 16-bit frames of the finished song.
  private static func decode(_ sound: Sound, sampleRate: Int, channels: Int, output: URL, job: Job) throws {
    let file = try AVAudioFile(forReading: sound.file); let format = file.processingFormat; let rate = format.sampleRate
    let first = min(file.length, Int64(Double(sound.trimInMs) * rate / 1_000)); let last = min(file.length, Int64(Double(sound.trimOutMs) * rate / 1_000))
    guard last > first else { throw MixFailure("Audio has no decoded samples.") }
    guard FileManager.default.createFile(atPath: output.path, contents: nil) else { throw MixFailure("The decoded sound could not be kept.") }
    let out = try FileHandle(forWritingTo: output); defer { try? out.close() }
    let writer = try PieceWriter(format: format, sampleRate: sampleRate, channels: channels, out: out, job: job)
    if sound.rate == 1 {
      file.framePosition = first
      guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: pieceFrames) else { throw MixFailure("PCM float decoding unavailable") }
      while file.framePosition < last {
        if job.isCancelled { throw MixCancelled() }
        try file.read(into: buffer, frameCount: AVAudioFrameCount(min(Int64(pieceFrames), last - file.framePosition)))
        // Compressed files can report an estimated length; an empty read is the real end.
        if buffer.frameLength == 0 { break }
        try writer.take(buffer)
      }
    } else { try stretch(file, first: first, last: last, by: sound.rate, into: writer, job: job) }
    try writer.finish()
  }

  /// The speed of the show's own engine, without its clock.
  private static func stretch(_ file: AVAudioFile, first: Int64, last: Int64, by speed: Double, into writer: PieceWriter, job: Job) throws {
    let engine = AVAudioEngine(); let player = AVAudioPlayerNode(); let timePitch = AVAudioUnitTimePitch(); timePitch.rate = Float(speed)
    let format = file.processingFormat; let piece: AVAudioFrameCount = 4_096
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: piece)
    engine.attach(player); engine.attach(timePitch)
    engine.connect(player, to: timePitch, format: format); engine.connect(timePitch, to: engine.mainMixerNode, format: format)
    try engine.start(); defer { player.stop(); engine.stop() }
    player.scheduleSegment(file, startingFrame: first, frameCount: AVAudioFrameCount(last - first), at: nil)
    player.play()
    guard let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: piece) else { throw MixFailure("PCM float decoding unavailable") }
    var left = Int64(Double(last - first) / speed); var waits = 0
    while left > 0 {
      if job.isCancelled { throw MixCancelled() }
      switch try engine.renderOffline(AVAudioFrameCount(min(Int64(piece), left)), to: buffer) {
      case .success: left -= Int64(buffer.frameLength); waits = 0; try writer.take(buffer)
      case .insufficientDataFromInputNode, .cannotDoInCurrentContext: waits += 1; if waits > 1_000 { throw MixFailure("Audio decoding stopped responding.") }; Thread.sleep(forTimeInterval: 0.002)
      default: throw MixFailure("The speed of a part could not be changed.")
      }
    }
  }

  /// Brings decoded frames to the channels and rate of the finished song.
  private final class PieceWriter {
    private let channels: Int
    private let out: FileHandle
    private let job: Job
    private let middle: AVAudioFormat
    private let converter: AVAudioConverter?
    private let changed: AVAudioFormat

    init(format: AVAudioFormat, sampleRate: Int, channels: Int, out: FileHandle, job: Job) throws {
      self.channels = channels; self.out = out; self.job = job
      guard let middle = AVAudioFormat(standardFormatWithSampleRate: format.sampleRate, channels: AVAudioChannelCount(channels)),
        let changed = AVAudioFormat(standardFormatWithSampleRate: Double(sampleRate), channels: AVAudioChannelCount(channels)) else { throw MixFailure("PCM float decoding unavailable") }
      self.middle = middle; self.changed = changed
      if Int(format.sampleRate) == sampleRate { converter = nil } else {
        guard let converter = AVAudioConverter(from: middle, to: changed) else { throw MixFailure("The sample rate of a part could not be changed.") }
        converter.sampleRateConverterQuality = AVAudioQuality.max.rawValue; self.converter = converter
      }
    }
    func take(_ source: AVAudioPCMBuffer) throws {
      let count = Int(source.frameLength); let given = Int(source.format.channelCount)
      guard count > 0 else { return }
      guard let input = source.floatChannelData, let folded = AVAudioPCMBuffer(pcmFormat: middle, frameCapacity: AVAudioFrameCount(count)), let target = folded.floatChannelData else { throw MixFailure("PCM float decoding unavailable") }
      folded.frameLength = AVAudioFrameCount(count)
      for index in 0..<count {
        if channels == 1 { target[0][index] = input[0][index]; continue }
        // The middle of a film's sound goes to both sides; its rooms at the back are left out.
        let middle = given > 2 ? input[2][index] * 0.707 : 0; let scale: Float = given > 2 ? 0.586 : 1
        target[0][index] = (input[0][index] + middle) * scale; target[1][index] = ((given > 1 ? input[1][index] : input[0][index]) + middle) * scale
      }
      if converter == nil { try write(folded) } else { try convert(folded) }
    }
    func finish() throws { if converter != nil { try convert(nil) } }
    private func convert(_ input: AVAudioPCMBuffer?) throws {
      guard let converter else { return }
      var pending = input
      while true {
        guard let output = AVAudioPCMBuffer(pcmFormat: changed, frameCapacity: 16_384) else { throw MixFailure("PCM float decoding unavailable") }
        var problem: NSError?
        let status = converter.convert(to: output, error: &problem) { _, answer in
          if let next = pending { pending = nil; answer.pointee = .haveData; return next }
          answer.pointee = input == nil ? .endOfStream : .noDataNow; return nil
        }
        if status == .error { throw problem ?? MixFailure("The sample rate of a part could not be changed.") }
        if output.frameLength > 0 { try write(output) }
        if status != .haveData { return }
      }
    }
    private func write(_ buffer: AVAudioPCMBuffer) throws {
      guard let input = buffer.floatChannelData else { throw MixFailure("PCM float decoding unavailable") }
      let count = Int(buffer.frameLength); var samples = [Int16](repeating: 0, count: count * channels)
      for index in 0..<count { for channel in 0..<channels { samples[index * channels + channel] = PcmMixer.encodedSample(input[channel][index] * 32_768).littleEndian } }
      try samples.withUnsafeBytes { try out.write(contentsOf: Data($0)) }
      job.add(Int64(count) * MixRenderer.decodeWeight)
    }
  }
}
