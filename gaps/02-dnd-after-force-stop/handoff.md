# 02 · Do Not Disturb stays on after a force-stop

**Problem:** if someone force-stops the app during a show, Do Not Disturb can stay on.

**State:** the app cannot prevent this. Android runs none of an app's code after a force-stop and cancels its alarms. A notice was added instead.

## How it works now

- After a crash, restart or app update, the app releases its own mode. See `ShowQuietMode.kt` and `QuietModeReceiver` in `modules/show-audio/android/src/main/java/app/showcontrol/audio/`.
- After a force-stop, only opening the app again releases it, or the performer turning it off in Android.
- Preflight on Android explains this under "What can still interrupt" (`quiet.forceStop`, ten languages).

## Still to do

1. Allow Do Not Disturb access, arm, then run `adb shell am force-stop app.showcontrol.working`. Confirm the mode stays on with `adb shell settings get global zen_mode`.
2. Open the app and confirm the mode turns off without sound.
3. Repeat step 1, and turn the mode off from Android's quick settings instead. The notice promises this works.
4. Look at the notice on screen in English and Hebrew.
5. Wait out the 15-minute check after an ordinary crash, and test a phone restart. Neither has been seen running.

Some manufacturers may treat swiping the app away as a force-stop. Check this in gap 05.

**Done when:** the notice is confirmed accurate. Do not promise automatic cleanup after a force-stop.
