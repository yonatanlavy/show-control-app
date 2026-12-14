# 06 · iPhone code has never been compiled

**Problem:** the iPhone changes were written and reviewed on Windows, where Swift cannot be built.

**State:** `modules/show-audio/ios/ShowAudioModule.swift` was changed and `ResumePoint.swift` was added. Compile errors are possible.

## Second pass (14 December)

`trigger` gained a `fromStart` argument so that **Replay** in an older cue-stack show starts the song again instead of continuing from a kept place. A second careful reading found no compile errors. Two things to watch when it is built: the large run-state dictionary literal could hit Swift's "unable to type-check in reasonable time" limit, and continuing a song inside its fade-in restarts the fade from a straight-line fraction, so smooth and equal-power curves can jump slightly in level there (Android follows the original curve).

## What should happen on iPhone

- A call stops the song and keeps its place. **Get ready**, then **GO**, continues from there.
- iPhone does not let an app turn on Focus. The app asks iOS to reduce interruptions from system alerts and explains how to set up Focus or a Shortcut.
- The saved place from gap 01 uses shared code, so it should work here too, once the iPhone code compiles.

## To do (needs a Mac with Xcode)

1. `pnpm install --frozen-lockfile`, `pnpm run prebuild`, then `pnpm run ios`. Fix compile errors without changing behaviour.
2. Check that `ResumePoint.swift` is included in the build.
3. On a real iPhone: a normal call and a FaceTime or WhatsApp call mid-song, each declined and answered, unlocked and locked.
4. Siri, an alarm and a timer mid-song.
5. Unplug the output and kill the app mid-song.
6. Confirm the app never claims to turn on Do Not Disturb on iPhone.

Compare the results with the behaviour table in `docs/live-interruptions-2026-12-14.md`.

**Done when:** it compiles without errors, steps 3 to 6 pass on a real iPhone, and the evidence is recorded.
