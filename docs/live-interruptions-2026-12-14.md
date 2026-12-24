# Live interruptions and automatic Do Not Disturb · 14 December 2026

Builds on [interruption safety](interruption-safety-2026-10-17.md). The rule that sound never restarts by itself is unchanged.

## What happens during a show

| Event | Show Control |
| --- | --- |
| Call, alarm or app that takes the sound | Stops at once and keeps the measured place in the song |
| Call still active when the performer presses **Get ready** | Stays stopped, keeps the place, and can be pressed again |
| Call ended | **Get ready** prepares the same run silently; a separate **GO** continues from the shown time |
| Notification chime or navigation prompt (asks others to duck) | Keeps playing at the show's own level |
| Do Not Disturb changes while media stays audible | Keeps playing |
| Media muted, or Do Not Disturb set to total silence | Stops, because the audience would hear nothing |
| Output unplugged or changed | Stops with the place kept |
| Playback fault | **Get ready** replaces the audio owner, then keeps the place |
| App process killed | Silent on relaunch. For three hours, Preflight for the same unedited playlist offers **Arm from here** at the last saved second. Ordinary **Arm show** still starts from the beginning |

Choosing, skipping or replaying deliberately clears the kept place, so that song starts from its beginning. In a contextual playlist, Stop all and Fade out all leave a kept place alone while nothing plays, and a song they cut keeps its place for Back. A place in the last half second of a song moves to the next one. A looping song keeps its place in the loop. Pre-wait is not repeated when continuing. If no position was measured, the cue starts from its beginning and no time is shown.

**Get ready** uses the fixed GO slot on Run and Rehearsal, and is the first action in Recovery. A remote cannot prepare a stopped run; one touch on the phone is needed.

## Automatic Do Not Disturb (Android 10 or newer)

- On by default; the performer grants Android's Do Not Disturb access once from Preflight or Settings. Without it nothing changes and the show still arms.
- The app owns one Android mode. It turns on when a **performance** is armed (never for rehearsal) and off on exit. Calls, messages, alarms and full-screen alerts are silenced; media stays audible. The performer's own Do Not Disturb settings are never read or changed.
- If the performer turns off or customises that mode in Android settings, the app respects it. Turned off in the middle of a show, it stays off until the next time a show is armed.
- If a device mutes media while the mode is on, the app turns the mode off again during preparation.
- If the app dies during a show, the mode is released by the next launch, a 15-minute check, a restart or an app update. Force-stopping the app blocks those checks until the next launch; Android runs no app code after a force-stop, so the app cannot prevent this. Preflight says so and points to Android's quick settings.
- The choice belongs to the device. It is not written to backups, and restoring a backup does not change it.

iPhone does not let an app turn on Focus. The app asks iOS to reduce interruptions from system alerts, and explains how to turn on Focus or automate it with Shortcuts.

## Evidence

| Level | What was shown |
| --- | --- |
| Automated | Unit, component and Kotlin regression tests for the kept place, repeated calls during recovery, the interruption rules, sound policy, the Do Not Disturb control and backups. One complete run on the final code passed 1,719 of 1,719 tests; after the audit fixes ([gap 07](../gaps/07-final-checks/handoff.md)) one complete run passed 1,727 of 1,727 tests in 99 files, with type check, lint, architecture tests, translations and tokens. Android release lint and release build passed before the audit fixes; the fixed Kotlin is not yet built. |
| Emulator (Android 15, API 35, release build) | **Without access:** a chime kept playing; a simulated call stopped the song and kept 0:16; **Get ready** during the call was refused; hang-up stayed silent; **Get ready** was silent and **GO** continued from 0:16. A call before the first GO and between songs also recovered. **With access:** a call ringing for over 25 seconds, an immediate repeat call and a notification did not stop or cover the show. Playback also continued with the screen locked, but a silenced call was not tried there. Total silence stopped it with the place kept. Exit turned the mode off. After a crash the next launch released it, and after an app update it was released without opening the app. Except for the update check, the runs with access used the build just before the final clock and wording fixes; the runs without access used the final build. |
| Not verified | Any physical phone, venue output, carrier or internet call (WhatsApp, Teams), real alarm clock or manufacturer-specific Do Not Disturb behaviour. The 15-minute check and the restart path were not observed running. The iPhone code was reviewed but **not compiled**, because no Swift toolchain was available. |
