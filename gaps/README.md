# Known gaps · live interruptions and Do Not Disturb

Written 14 December 2026. The code described here was committed together with this folder. Expected behaviour and evidence so far: [live-interruptions-2026-12-14.md](../docs/live-interruptions-2026-12-14.md).

| # | Gap | State |
| --- | --- | --- |
| 01 | [Place lost when Android closes the app](01-place-after-app-killed/handoff.md) | Code finished and the banner decision made; emulator steps unfinished |
| 02 | [Do Not Disturb stays on after a force-stop](02-dnd-after-force-stop/handoff.md) | Android limit; notice added, not seen on a device. Failed releases now retry |
| 03 | [WhatsApp or Teams calls, and alarms](03-internet-calls-and-alarms/handoff.md) | Not tested |
| 04 | [Silenced call on a locked screen](04-call-on-locked-screen/handoff.md) | Not tested |
| 05 | [Real phones](05-real-phones/handoff.md) | Not tested |
| 06 | [iPhone code](06-iphone-not-compiled/handoff.md) | Never compiled; reviewed again by reading |
| 07 | [Final checks and audit](07-final-checks/handoff.md) | JavaScript checks and audit done; the Android build of the new Kotlin is still to run |

Suggested order: 07 (Android build), 01, 04, 03, 06, 05.

### 14 December 2026, second pass (cloud computer, no emulator)

This pass ran on a Linux computer without an Android SDK, emulator, Swift toolchain or phone, so it closed only what code and automated checks can close:

- **07:** every automated check passed in one run (1,727 tests in 99 files, plus type check, lint, architecture tests, translations and tokens). The audit found no critical or high issues; the medium and low ones are fixed or listed in its handoff.
- **01:** **Arm from here** now sits in the action bar directly above **Arm show**, names the song that arming really starts, and does nothing if the place expired while Preflight was open.
- **02 to 06:** these need the emulator, real phones, a second caller or a Mac with Xcode. Nothing in them was tested in this pass. The Kotlin and Swift edits from the audit are uncompiled until the Android build and the Mac build run.

## Rules for every gap

- Sound never restarts by itself. **Get ready** or arming is silent; only **GO** plays.
- Panic and Stop keep working in every state.
- User-visible text needs all ten languages (`pnpm run check:translations`).
- Read `AGENTS.md` first. Label evidence as automated, emulator or physical device.

## Build and emulator

Run in `android/`, with `JAVA_HOME` set to Android Studio's `jbr`, `ANDROID_HOME` to the SDK, and `NODE_ENV=production EXPO_NO_DOTENV=1 EXPO_NO_TELEMETRY=1 SHOW_CONTROL_INCLUDE_MUSIC=0`:

```bash
./gradlew :app:assembleRelease -PreactNativeArchitectures=x86_64 --init-script ../tools/android/bundled-music.init.gradle
```

- Leave out `--offline`; it failed on uncached files. A build takes about 8 to 11 minutes.
- Emulator: `ShowControl_QA_API35`, package `app.showcontrol.working`, show "Call test" (three 3:00 songs). The other emulators on this computer belong to the owner.
- It is slow under load. Wait for the load to drop and take a fresh screen dump before each tap; early taps gave false results.
- Simulated call: `adb emu gsm call 5550000`, then `adb emu gsm cancel 5550000`.
- Grant Do Not Disturb access: `adb shell cmd notification allow_dnd app.showcontrol.working` (`disallow_dnd` removes it). It was removed when last set for testing.
