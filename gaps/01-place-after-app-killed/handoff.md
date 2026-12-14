# 01 · Place lost when Android closes the app

**Problem:** if the app process died mid-song, the show reopened with no memory of where it stopped.

**State:** the code is written. The last part of the emulator test was stopped, so this is not finished.

## How it works

- During a performance, the app saves its place at most once a second: show, playlist, revision, song and position. Rehearsals are never saved.
- After reopening, Preflight shows "Your last show stopped unexpectedly" with **Arm from here · 0:25 · Opening song**.
- The normal required checks still apply. **Arm show** still starts from the beginning.
- The offer needs the same unedited playlist and disappears after three hours. Leaving a performance normally deletes it.

## Files

- `src/storage/run-checkpoint.ts`: saving, reading and expiry
- `src/runtime/show-session.ts`: `currentPlace()` and the optional place in `prepareShow`
- `src/ui/AppProvider.tsx`: starts tracking, clears on exit, passes the place when arming
- `src/ui/screens.tsx`: the Preflight banner
- `src/i18n/polish-messages.ts`: `checkpoint.*` text
- `tests/runtime/run-checkpoint.test.ts`, plus new cases in `interruption-recovery.test.ts` and `workflow-usability.test.tsx`

## Checked

- The new and related tests, type check, lint of the changed areas and translation check pass.
- Emulator: the process was killed with the song at about 0:24. After reopening, no audio was active and Preflight offered 0:25.

## Still to do

1. On the emulator, tick the three checks, press **Arm from here** above **Arm show**, and confirm Run shows `GO · 0:25 · Opening song` with no sound. Then press GO and confirm it plays from about 0:25.
2. Confirm **Arm show** starts at 0:00 and removes the old offer, and that a normal exit removes it.
3. Repeat with a kill between songs, and with a kill while the screen is locked.
4. Rebuild first. The current test build started before the final wording edits in Hebrew, German, Japanese and Arabic.
5. Add the results to the evidence table in `docs/live-interruptions-2026-12-14.md`. Its behaviour table already describes this feature.

## Decision made (14 December, second pass)

The banner stays above the checks as a notice, and **Arm from here** moved into the action bar, directly above **Arm show**, so both choices are in view once the checks are ticked. Its label names the song arming really starts: a place in a song's last half second moves to the next song, as after a call. Preflight looks at the saved place again every minute and just before arming, so an offer that expired while the screen stayed open arms nothing.

Audit fixes in the same pass: the place is written to a temporary file and then moved over the old one, so a kill mid-write keeps the previous place; saves within one song happen at most once a real second, also at faster playback rates.

Step 1 below now uses the **Arm from here** button above **Arm show**, not the one in the banner.

**Done when:** steps 1 to 3 pass and the evidence is recorded.
