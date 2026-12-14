# 03 · WhatsApp or Teams calls, and alarms

**Problem:** only simulated carrier calls were tested. Internet calls and alarms reach the app differently.

**State:** not tested.

## Expected behaviour (from the code, not proven)

- With Do Not Disturb on, ringing and alarms should be silent and full-screen alerts should not cover Run.
- If another app takes the sound, for example when a call is answered, the song stops and keeps its place. **Get ready** is refused until that app releases the sound.
- An app that only asks others to play more quietly does not stop the song.

Relevant code: `AudioInterruptionGate.kt`, `SystemAudioPolicy.kt` and the audio-focus handling in `ShowAudioService.kt`.

## To do

Run each case with Do Not Disturb on, then off:

1. A clock alarm and a timer going off mid-song. The emulator is enough for a first pass.
2. A WhatsApp voice call and video call: ringing, declined, answered and ended. Needs a real phone and a second person.
3. The same with Teams or another calling app.
4. A voice assistant starting by accident.

For each, record whether the music stopped, whether anything covered GO, whether the place was kept, and whether recovery worked after the call.

Look closely at an app that keeps hold of the sound after its call ends: **Get ready** would keep being refused. If that happens, the message must tell the performer what to close.

**Done when:** every case is recorded with the phone, Android version and app version, and any failure is fixed or documented.
