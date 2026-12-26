# Never stuck: what is ready before it is asked for

26 December 2026. The performer asked for an app that is "never stuck or hitches". This lists where it waited, what was changed and what the change is worth.

## How it was measured

- **Sound:** the real Android service on a computer, with a player that needs 150 ms or 400 ms to open a file and a clock that the test moves (`tests/native/service-run`).
- **Screens:** the web preview in Chromium, slowed down six times, with 30 shows and a playlist of 100 songs. The number is the longest time in which the screen could not answer. One run each, so read them as about right (±20 %).
- **Library:** SQLite on the same computer, not on a phone's storage.

- **The finished app:** Android 15 on an emulator, with two MP3 files and the phone's real player, pressed by a script, the version of 25 December against this one.

None of this is a phone in a hand. The real times are in "Only a real phone can show" below.

## Sound

| From the press to the sound | Before | Now |
| --- | --- | --- |
| First GO | 160 / 410 ms | 10 ms |
| NEXT without a fade | 160 / 410 ms | 10 ms |
| NEXT after a fade of 1 s | 1,170 / 1,420 ms | 1,020 ms |
| Silence between songs that follow by themselves | 170 / 420 ms | 20 ms |
| An effect, also the same one again | 160 / 410 ms | 10 ms |
| A song picked from the list, Play again, GO within a second after Back | 160 / 410 ms | unchanged |

The first number is for a file that opens in 150 ms, the second for 400 ms.

On the emulator, 20 presses on GO each, from the press until the song runs: **143 ms before, 17 ms now** (median; the slowest 249 ms and 39 ms). The app used 157 MB before GO, and 161 MB after twelve quick presses.

- **Android:** a quarter of a second after things settle, one silent player opens the song that GO would start, and up to four more open the first effects. GO takes the open player. Finished players are closed one by one a moment later, not during the press.
- **iPhone:** the same songs and effects have their file open and its first part read. Preparing a show again no longer checks recordings that already passed.
- **Never an old version:** an open player is used only if the song, its trims, volume, fades and speed, the starting point and the size and time of its file are all still the same. Otherwise the song opens at the press, as before.
- **Never too much:** one song and four effects at most. The effects close when the phone runs short of memory, everything closes on a stop, and all of it opens again when the sound moves to another output.
- **Never heard, never in the way:** what waits is silent, does not ask the phone for the sound, and a file that cannot be opened says so only when it is asked for.

## Screens

| The longest block, 100 songs, simple mode | Before | Now |
| --- | --- | --- |
| Go to the stage | 1,707 ms | 371 ms |
| GO | 277 ms and 240 ms | 63 ms |
| GO to the next song | 337 ms and 290 ms | 71 ms |
| A saved change, playlist in sight | 276 ms and 147 ms | 52 ms |
| A saved change, song's page in sight | 180 ms and 149 ms | under 50 ms |
| Adding 20 songs, each | 304 ms | 111 ms |
| Adding 20 songs, all the work together | 7.6 s | 2.7 s |
| Typing in the search | 311 ms | 86 ms |
| Back to the playlist from song 80 | 1.4 s of rows running past | the list stands where it was, after 250 ms |
| Opening a song, opening Songs during the show | 140 ms, 100 ms | about the same |

- **Pages below the stage stand still** (`StillWhileHidden`). Shows and the playlist stayed mounted below the stage and were drawn again at every GO. The stage now stands alone, and a covered page keeps what it last knew until it is in sight again. Run, Rehearsal and Recovery always know the present moment.
- **One changed song draws one row.** A save keeps everything it left alone as the same object (`keepUnchanged`), and a row names what it is drawn from (`drawnFrom`).
- **The playlist stays below the song that is open,** out of reach, so Back finds it at its place.
- **The next cover is loaded** behind the one on stage (`StageCover`), so it does not appear late at GO.
- **Waves stay on the phone.** The picture of a recording is about 6 KB, named by the fingerprint of the recording, in the phone's own cache folder, a thousand at most. While the playlist is only looked at, the missing ones are drawn one by one; any task, listening, a rehearsal or a show stops that. Trims and volume are not part of the picture, so it can never be out of date.
- **Drawing a wave has its own lane** on both phones, so an import or a file check never waits for a picture.

## Opening the app

The whole library file was checked before the first page: 5 ms new, 66 ms after 300 edits, 177 ms after 1,000, 481 ms after 3,000 on the computer, and growing with every edit. Now the first page waits only for the tables it shows. The whole file is still checked, right behind the first page, and the first change waits for the answer. If something in it is damaged, the shows still open, play and can be backed up, every change is refused, and the app says why. Before an update changes the file, all of it is checked first, as before.

## Only a real phone can show

- How long a song really takes to open and to be heard, with a cable and with Bluetooth.
- Memory with five silent players beside the show on a small phone.
- That the first moment of a song is complete after the sound is moved to another speaker during a show.
- How long the library, the fonts and a wave of a long recording take on slow storage.

## Left alone on purpose

- The twenty small messages a second between the player and the screen while a song plays. They cost little, and the lock screen and the remotes depend on them.
- A song picked from the list and Play again: any song can be picked, so it cannot be open in advance.
