# 04 · Silenced call on a locked screen

**Problem:** a call arriving while the screen is locked and Do Not Disturb is on was never tried.

**State:** not tested. Two nearby cases worked on the emulator: playback continued with the screen locked, and a call with Do Not Disturb off stopped the song and kept its place.

## To do

1. Allow Do Not Disturb access, arm, press GO and lock the screen.
2. Place a call. Let it ring for at least 30 seconds, then hang up and call again straight away.
3. Confirm the song keeps playing, the screen does not light up with a call, and the show is intact after unlocking.
4. Repeat and answer the call. Confirm the song stops with its place kept, then recover after unlocking.
5. Repeat after the phone has been locked for 20 minutes or more, when Android saves power more aggressively.

Check playback with `adb shell dumpsys media_session` and the mode with `adb shell settings get global zen_mode`.

**Done when:** steps 1 to 4 pass on the emulator and steps 1 to 5 pass on a real phone.
