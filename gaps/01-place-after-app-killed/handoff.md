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

1. On the emulator, tick the three checks (scroll down; the banner pushes them below the fold), press **Arm from here**, and confirm Run shows `GO · 0:25 · Opening song` with no sound. Then press GO and confirm it plays from about 0:25.
2. Confirm **Arm show** starts at 0:00 and removes the old offer, and that a normal exit removes it.
3. Repeat with a kill between songs, and with a kill while the screen is locked.
4. Rebuild first. The current test build started before the final wording edits in Hebrew, German, Japanese and Arabic.
5. Add the results to the evidence table in `docs/live-interruptions-2026-12-14.md`. Its behaviour table already describes this feature.

## Decision to consider

The banner sits above the checks, so after ticking them the large button in view is **Arm show**, which starts from the beginning. Moving the banner below the checks, or repeating the choice beside **Arm show**, could prevent a mistake under pressure.

**Done when:** steps 1 to 3 pass and the evidence is recorded.
