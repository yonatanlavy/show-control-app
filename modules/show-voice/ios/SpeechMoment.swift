/// What the player was doing when a phrase ended. The words come out a little later, and the song can change meanwhile.
struct SpeechMoment {
  let generation: Int
  let song: String
  let commands: Int
}

/// A phrase belongs to the song it was said in, so it does nothing once that song is over. A stop or fade-out
/// still counts when the song changed by itself: it is for whatever is sounding now. After another command it
/// does not, because a late stop must not silence a song that was just started on purpose.
func phraseStillCounts(heard: SpeechMoment, now: SpeechMoment, type: String, delayMs: Int) -> Bool {
  if heard.generation == now.generation && heard.song == now.song { return true }
  return heard.commands == now.commands && delayMs == 0 && (type == "STOP_ALL" || type == "PANIC_FADE")
}
