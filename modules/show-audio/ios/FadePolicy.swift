// Pure rules for fades. The engine owns the gain units and asks these for numbers only.

/// A second fade-out, like an impatient second press, may end the one that is running sooner but never later.
/// `left` is what remains of a running fade-out, nil when there is none.
func fadeOutSeconds(wanted: Double, left: Double?) -> Double {
  if let left, left < wanted { return max(0, left) }
  return wanted
}

/// How far a song has come in its own fade-out: 0 before it begins, 1 at the end. `left` is what remains of the song, `fade` the length of its fade-out, both in real seconds.
func ownFadeProgress(left: Double, fade: Double) -> Double {
  if fade <= 0 || left >= fade { return 0 }
  return min(1, max(0, 1 - left / fade))
}
