# Known gaps · live interruptions and Do Not Disturb

Written 14 December 2026. The code described here was committed together with this folder. Expected behaviour and evidence so far: [live-interruptions-2026-12-14.md](../docs/live-interruptions-2026-12-14.md).

| # | Gap | State |
| --- | --- | --- |
| 01 | [Place lost when Android closes the app](01-place-after-app-killed/handoff.md) | Code written, last test steps unfinished |
| 02 | [Do Not Disturb stays on after a force-stop](02-dnd-after-force-stop/handoff.md) | Android limit; notice added, not seen on a device |
| 03 | [WhatsApp or Teams calls, and alarms](03-internet-calls-and-alarms/handoff.md) | Not tested |
| 04 | [Silenced call on a locked screen](04-call-on-locked-screen/handoff.md) | Not tested |
| 05 | [Real phones](05-real-phones/handoff.md) | Not tested |
| 06 | [iPhone code](06-iphone-not-compiled/handoff.md) | Never compiled |
| 07 | [Final checks and audit](07-final-checks/handoff.md) | Not run on the final code |

Suggested order: 01, 07, 04, 03, 06, 05.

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
