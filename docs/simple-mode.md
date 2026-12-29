# Simple mode

Show Control opens in simple mode. The screens show what one show needs: add songs, rehearse them once, press GO. Everything else is still in the app, one named step further. The switch is **Settings, Appearance, Simple mode**. Turned off, every key and every line is on the screen again, exactly as before.

It is one app with two amounts of detail, not two apps. The same components, the same saved shows, the same engine and the same commands are behind both. Nothing in a show changes when the switch does: not a volume, not a transition, not a Hit.

## Rules

1. **Nothing is removed.** `simple-stage.test.tsx` and `simple-prepare.test.tsx` collect every control of the full stage, playlist, song page, page before the show and More page, and fail when one of them cannot be reached in simple mode.
2. **What a show uses is on its stage.** A show with Hits has the Hits key, an armed voice has its key, a song that starts the next one by itself says so and counts down. Only what this show does not use steps back.
3. **Safety before a clean screen.** Fade out all is the same red key in the same place in every state: playing, paused, locked, dark, with More open, and after a fault. A warning is always in words on the screen the performer is looking at, also over the Hits.
4. **No key moves during a show.** The mode is chosen before a show and stays until it ends (`useScreenMode`). A small note on the phone lets the app come back to the same stage after it was closed, before the library is open (`src/storage/screen-mode.ts`).
5. **A part drawn alone is whole.** `SimpleModeContext` is `false` by default, so a forgotten provider can only show too much.

The switch belongs to the phone, not to the show: it is not exported, and a restored backup leaves it as it is (`DevicePreference`). Someone who used the app before sees one notice about what moved, with the way back beside it.

## Where everything is

| Full mode | Simple mode |
| --- | --- |
| **Stage** | |
| Touch guard, Blackout, Timer | More, over the cover |
| End the running show (from Songs) | More, End show. It asks once more, with "Keep playing" where the first tap was |
| What comes next, above the keys | On GO itself. A line under the clock only when something starts by itself or loops |
| Output badge | Only when the sound leaves the phone itself, or the phone does not say |
| State badge | In the song: NOW, PAUSED, UP FIRST. A fault keeps its badge |
| Hits, Voice | Their own keys, when the show uses them |
| Recovery | Takes the place of Songs, as in full mode |
| **Rehearsal** | |
| −10 s, +10 s, Replay, Stop all, waveform | More |
| Songs, Hits | Their own keys |
| **Playlist** | |
| Import from the phone | The plus beside the name ("Add songs") |
| Find the right music, overview, other playlists, revision history, search | The three dots beside the name. Search has its own key from 13 songs on |
| What happens between two songs | On the song's page, "When this song ends". In the list only where something happens by itself |
| Combine songs | The key under the list, the three dots, and "Combine with other songs" on a song's page |
| Menu of a song (listen, duplicate, move, delete) | The song's page, "Move, copy or delete". Carrying a held song works in the list |
| **Song page** | |
| Tabs Sound, Playback, Details | One page: play, picture, volume, and four closed rows that say what they hold |
| Start here, End here, 0.1 s steps, exact times | "Start and end". Its keys then stand under the picture |
| Transition, crossfade, loop | "When this song ends" |
| The songs inside a combined one | "What plays in it", in both modes: one after another, or Timeline |
| Name, cover, notes, color | "Name, cover and notes", and color in "Speed, fades and extras" |
| Speed, fades, wait before it starts, Hit bank, audience picture, spoken name, file details | "Speed, fades and extras" |
| Volume in dB | In words, compared with a new song, in steps of 2 dB. The number is in full mode |
| **Before the show** | |
| Question, checks, sound settings, limits | The question is on the start key. A check that failed is on the page, the rest is in "Checks and sound settings" |
| **The bar at the bottom** | |
| Run | "Start show" on the playlist and on the first page |
| **More** | |
| Show tools, Music | Two closed rows that say what they hold, under Settings and Help |

## The way through a first show

Add songs → choose files → Start show → Yes, go to the stage → GO. A rehearsed show leads on by itself: "Rehearsed" at the end of a rehearsal gives the answer and opens the page before the show.
