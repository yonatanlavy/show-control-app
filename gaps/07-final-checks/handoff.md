# 07 · Final checks and audit

**Problem:** the whole test suite has not passed in a single run on the final code, and the final `crit` audit was not run.

**State**

- The last full run, before the fixes, passed 1,677 of 1,711 tests. The 34 failures were in six files: 28 from a missing test stub, 4 from wording that had been replaced, and 2 timeouts on a busy computer.
- After the test fixes, each of those six files passed completely on its own.
- The gap 01 code came later. Its own tests and `workflow-usability` (33 tests) pass, as do the type check, the translation check (884 messages) and lint of the changed areas. No other test files were rerun after it.

## To do

1. Close other heavy programs; timeouts came from a computer with under 1 GB of free memory.
2. Run `pnpm run typecheck`, `pnpm run lint`, `pnpm test`, `pnpm run test:architecture`, `pnpm run check:translations` and `node scripts/generate-tokens.mjs --check`.
3. If a test times out, rerun that file alone with `--testTimeout=400000` before treating it as a bug.
4. Run `/crit` once on the interruption and Do Not Disturb changes.
5. Update the "Automated" row in `docs/live-interruptions-2026-12-14.md`. It still describes the earlier run.

**Done when:** one complete run passes on the final code and the audit has no open findings.

## Result of the second pass (14 December 2026, Linux, 4 cores, 15 GB memory)

- One complete run on the final code before any change: 1,719 of 1,719 tests in 98 files. Type check, lint, `test:architecture` (22), translations (884 messages) and tokens passed.
- After the audit fixes below: 1,727 of 1,727 tests in 99 files, and every other check above passed again.
- The audit (the `crit` profile, run as two independent reviews of the native and TypeScript sides, then a review of the fixes) found no critical or high issues.

Fixed:

1. **Medium, Android:** a failed switch-off of Do Not Disturb recorded the mode as off, so nothing retried it. Now the marker and the watchdog stay until the switch-off succeeds or Android removed the rule.
2. **Medium, Android:** a service destroyed in the middle of preparing could turn the mode on after its own shutdown. It now skips turning it on once shutting down, and its last cleanup releases an abandoned mode when no other owner is attached.
3. **Medium, both platforms:** in older cue-stack shows, **Replay** of the song kept after a call continued from the kept place. Replay now sends `fromStart`, so it starts the song again. GO still continues from the place.
4. **Medium:** the saved place was rewritten in place about once a second, so a kill mid-write lost it. It is now written to a temporary file and moved over the old one.
5. **Medium:** Preflight read the saved place once, so an offer could outlive its three hours. It now looks again every minute and just before arming.
6. **Low:** saves counted song seconds, so faster playback wrote more often. Now at most once a real second within one song; a pause, a call or a new song is never held back.
7. **Low:** a place in a song's last half second armed the end of that song. It now arms the next song, as after a call.

Left open, low:

- Every performance preparation on Android waits about 400 ms to check that media was not muted. Nothing is playing then; it only delays the first command.
- The iPhone fade-in jump described in gap 06.
- The saved place lives in the documents folder, which device backups include. It holds only ids and a position and expires after three hours.

Still to do: run the Android release lint and release build, and the Kotlin regression runners in `tests/native`, because this computer has no Android SDK. The Kotlin changes are in `ShowQuietMode.kt`, `ShowAudioService.kt` and `ShowAudioModule.kt`.
