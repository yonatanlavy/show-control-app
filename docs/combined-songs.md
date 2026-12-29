# Combined songs

29 December 2026. The performer asked for an easy way "to combine a few songs together" for one moment of the show, "and crossfade if needed or just fade", with a sequence of sounds on a timeline as a second mode in the same place.

## What it was, and what it is

| Three songs for one moment | Before | Now |
| --- | --- | --- |
| Taps, from the playlist | 8, one pair at a time | 5: Combine songs, the three songs, Combine |
| In the playlist | three songs | one song, "3 together" |
| On stage | the first GO starts a chain | one GO, one clock, one Back; a line says which song is on |
| A sound that comes back, or lies over another | not possible | Timeline |

The transition between two songs of a playlist ("When this song ends") is unchanged. It is for songs that follow each other but stay songs of their own.

## How it works for the performer

- **Choose:** the key under the list, or the three dots. The songs are tapped in the order in which they play. A song's page also has "Combine with other songs".
- **Joins:** between two songs the app suggests a crossfade of 2 seconds, a shorter one between short sounds, and none between effects. A tap on the line between them offers three choices: crossfade, fade out and then the next, or straight on. The play key on that line plays just the change.
- **Timeline:** every sound has its own time. It slides, sounds may lie over each other, and one sound can play several times, a chosen distance apart.
- **Back out:** take one song out, or take the whole apart. Every song returns with the cuts, level and fades it had.

## The decision: one finished recording

A combined song is one ordinary audio cue. The phone makes its sound itself, before the show, as one 16-bit WAV file. The recipe (`cue.mix`) stays in the show, so everything can still be changed.

The other way was to let the live engine play several sounds as one cue. That would have added a second clock, and new cases to GO, Back, Pause, seek, recovery and Fade out in both native engines, which are the parts that must never go wrong on stage. A finished file adds none: the engine does not know that the song was combined.

The price is storage and a short wait after a change:

| | |
| --- | --- |
| A combined song on the phone | about 10 MB for each minute in stereo |
| While it is being made or changed | the same again for its sounds, in the cache; freed when the editor closes |
| Three songs of about five minutes, first time | 8.6 s |
| The same after one join was changed | 1.2 s |
| Playing one change | 30 to 45 ms until it is ready |

The times are from an Android 15 emulator on a build server, one run each. A real phone will differ.

## Rules that keep a show safe

- **Never during a show.** Making a recording is refused while a show is armed, and preparing a show stops one that is still running.
- **The old version stays until the new one is finished.** A cancel, a full phone or a failure leaves the song as it was. The app checks for free space first.
- **Names stay.** Remote buttons, spoken phrases, fades and stops made for a song keep naming that song. When a playlist is prepared, `src/domain/inside.ts` finds the combined song that holds it. Taken apart, they fit again.
- **Fades are not applied twice.** Where several sounds end together, the fade at the end lies in the recording (`endsAsRecorded`), and the engine leaves the natural end alone. A GO in the middle still fades.
- **No click at a straight change.** "Straight on" has a seam of 6 ms. The next song begins where the last one really ended, also when a file is a little shorter than it says.
- **Never louder than the files.** Levels are relative to the loudest part. Where sounds lie over each other and would go over the top, the peaks are held.
- **Old recordings go.** While a song is being changed, only one earlier recording is kept for Undo. A file that any saved version still needs is never removed.

## Limits

- Up to 64 sounds and two hours in one combined song. A crossfade or fade can last 30 seconds.
- A song that loops plays once inside a combined one, and the audience sees one picture for the whole. The app says both when it happens.
- Two combined songs that each had a remote button of their own and are then joined keep one of the two. The other one is reported in the check before the show.
- App versions from before this one cannot read a backup that has a combined song in it. They refuse it as a whole and change nothing.
- If the phone switches the app off in the moment between saving the file and saving the show, one unused file can stay behind until the next clean-up.

## Checked, and not checked

- **By tests:** the arithmetic of rows and timelines, joining, changing and taking apart, saving, undo, backup and restore, the screens, and the mixer of both platforms against the same numbers (`tests/domain/mix.test.ts`, `tests/domain/mixing.test.ts`, `tests/storage/combined-songs.test.ts`, `src/ui/__tests__/combine-songs.test.tsx`, `tests/native/mix-source-regression.mjs`).
@@RESULTS@@
- **Not checked:** how the joins sound to an ear, a real phone in a hand, and an iPhone's real sound. On iPhone a sound with a changed speed may begin a few hundredths of a second late, because the system's speed changer has a delay that has not been measured yet.
