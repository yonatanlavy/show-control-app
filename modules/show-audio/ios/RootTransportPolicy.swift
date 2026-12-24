// Pure command-queue policy; the native engine owns the actual audio resources.
enum RootGoAction: Equatable { case resume, ignore, advanceRoot, advanceAudio, start }

/// A GO this soon after a song began or was resumed is one nervous press too many, not a wish to leave it.
let goSettleMs: Double = 400

/// `unbrokenMs` counts from what was heard, not from the press: a slow start must not eat the protection.
func rootGoAction(paused: Bool, transitioning: Bool, rootStarted: Bool, primaryAudioActive: Bool, unbrokenMs: Double?) -> RootGoAction {
  if paused { return .resume }
  if transitioning { return .ignore }
  if rootStarted || primaryAudioActive, let unbrokenMs, unbrokenMs < goSettleMs { return .ignore }
  if rootStarted { return .advanceRoot }
  if primaryAudioActive { return .advanceAudio }
  return .start
}

/// How long the main song has really been sounding, in monotonic milliseconds. Its position cannot say that:
/// a loop wraps it, a rehearsal seek moves it and a kept place starts it in the middle.
struct SoundingClock {
  private var sinceMs: Double?
  private var earlierMs: Double = 0
  private var began = false

  /// The first sound of this song. Later parts of a group do not start it again.
  mutating func begin(at nowMs: Double) { if !began { began = true; sinceMs = nowMs } }
  mutating func pause(at nowMs: Double) { earlierMs = soundedMs(at: nowMs); sinceMs = nil }
  mutating func resume(at nowMs: Double) { if began && sinceMs == nil { sinceMs = nowMs } }
  mutating func reset() { sinceMs = nil; earlierMs = 0; began = false }

  func soundedMs(at nowMs: Double) -> Double { earlierMs + (sinceMs.map { max(0, nowMs - $0) } ?? 0) }
  /// Since the first sound or the last Resume; nil while nothing sounds.
  func unbrokenMs(at nowMs: Double) -> Double? { sinceMs.map { max(0, nowMs - $0) } }
}

/// A stop or fade-out for right now. One with a delay, from a voice rule, waits its turn like any other command.
func isImmediateStop(type: String, delayMs: Double) -> Bool {
  delayMs == 0 && (type == "STOP_ALL" || type == "PANIC_FADE")
}

/// Whether the delay of a spoken command runs on during a pause. One that was said in the pause is about the pause, and a stop
/// that came minutes late, after Resume, would silence a song nobody wanted to stop. A GO said before the pause waits with its song.
func delayRunsInPause(paused: Bool, type: String) -> Bool {
  return paused || type == "STOP_ALL" || type == "PANIC_FADE" || type == "PAUSE"
}

func rootCanComplete(started: Bool, launching: Bool, transitioning: Bool, voices: Int, pendingActions: Int, heldForRetry: Bool) -> Bool {
  started && !launching && !transitioning && !heldForRetry && voices == 0 && pendingActions == 0
}

func rootFutureCapacity(independentVoices: Int, independentReservations: Int, incomingVoices: Int, newHitVoices: Int = 0) -> Bool {
  let counts = [independentVoices, independentReservations, incomingVoices, newHitVoices]
  return counts.allSatisfy { (0...8).contains($0) } && counts.reduce(0, +) <= 8
}

enum RootAdmissionPhase: Equatable { case preparing, ready, fading, committed, refused, cancelled }

/// A crossfade starts the next song on its own time. Otherwise it follows as soon as the old one is gone, also when that one ended before its fade did.
func rootExitReady(delayElapsed: Bool, overlapping: Bool, outgoingVoices: Int) -> Bool {
  if overlapping { return delayElapsed && outgoingVoices >= 0 }
  return outgoingVoices == 0
}

final class RootAdmissionGate {
  let generation: Int
  let rootEpoch: Int
  let targetIndex: Int
  private let expected: Set<String>
  private var ready: Set<String> = []
  private(set) var phase: RootAdmissionPhase

  init(generation: Int, rootEpoch: Int, targetIndex: Int, preparedKeys: Set<String>) {
    precondition(generation >= 0 && rootEpoch >= 0 && targetIndex >= 0)
    precondition(preparedKeys.count <= 8 && preparedKeys.allSatisfy { !$0.isEmpty })
    self.generation = generation; self.rootEpoch = rootEpoch; self.targetIndex = targetIndex
    expected = preparedKeys; phase = preparedKeys.isEmpty ? .ready : .preparing
  }

  func isCurrent(generation: Int, rootEpoch: Int) -> Bool { self.generation == generation && self.rootEpoch == rootEpoch }

  @discardableResult
  func markReady(_ key: String, generation: Int, rootEpoch: Int) -> Bool {
    guard isCurrent(generation: generation, rootEpoch: rootEpoch), phase == .preparing,
          expected.contains(key), ready.insert(key).inserted else { return false }
    if ready == expected { phase = .ready }
    return true
  }

  func beginFade(generation: Int, rootEpoch: Int, paused: Bool) -> Bool {
    guard isCurrent(generation: generation, rootEpoch: rootEpoch), !paused, phase == .ready else { return false }
    phase = .fading; return true
  }

  func commit(generation: Int, rootEpoch: Int, paused: Bool) -> Bool {
    guard isCurrent(generation: generation, rootEpoch: rootEpoch), !paused, phase == .fading else { return false }
    phase = .committed; return true
  }

  func refuse(generation: Int, rootEpoch: Int) -> Bool {
    guard isCurrent(generation: generation, rootEpoch: rootEpoch), phase == .preparing || phase == .ready else { return false }
    phase = .refused; return true
  }

  @discardableResult
  func cancel() -> Bool {
    guard phase != .committed, phase != .refused, phase != .cancelled else { return false }
    phase = .cancelled; return true
  }
}
