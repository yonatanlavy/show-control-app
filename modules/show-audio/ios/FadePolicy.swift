// Pure rules for fades. The engine owns the gain units and asks these for numbers only.

/// A second fade-out, like an impatient second press, may end the one that is running sooner but never later.
/// `left` is what remains of a running fade-out, nil when there is none.
func fadeOutSeconds(wanted: Double, left: Double?) -> Double {
  if let left, left < wanted { return max(0, left) }
  return wanted
}
