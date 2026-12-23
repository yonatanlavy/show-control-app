# Usability critique: a 10-song mentalist show on Android

Date: 22 December 2026. Branch: `main` after pull request 1.

The findings below describe the app as it was on 22 December, and stay as written. What was done about each one is listed first.

## What was done: 23 December 2026

All 20 findings are built. Automated tests and a second walkthrough of the same 10-song show in a browser passed. **Nothing here has been tried on a real phone yet**: no sound was heard, the Android code was type-checked but not run, and the iPhone code was not compiled.

| Finding | Done |
| --- | --- |
| R1, R2 | A Back button on Run, beside the fade. It undoes the last GO: a half-second fade, then the previous song waits at the exact place where GO cut it. Back again starts that song from the top, and once more goes to the song before. Recovery now opens without stopping the sound. |
| R3 | No double tap on GO, on purpose. The app would have to wait after every GO to see whether a second tap was coming, so every song would start late. Back, on screen or on the remote, does the job. |
| R4 | A line under NEXT says what the end of this song does, with a countdown before a crossfade. |
| R5, R6, R8 | "Fade out all (2 s)", "End show", and a line saying what NEXT fades and starts. |
| R7 | The remote badge shows only when a remote is set up, and tapping a badge explains it. The count of sounds moved to Hits and to Diagnostics. |
| R9 | A remote button can learn Back, Skip and Replay. |
| S1 | Pick several files at once. They join in file-name order, and any file that fails is named, with a retry. |
| S2 | "Song" everywhere, in all ten languages. |
| S3, S4, S5, S6 | The line between two songs shows what happens there, and one choice sets both songs. The editor's summary says it too. |
| S7 | Arrows to the previous and next song, keeping the same tab. |
| S8 | Messages say what changed or stay away, the first playlist is "Main playlist", the welcome art is plain, and the volume row explains the quiet start. |
| P1, P2 | One question, remembered on this phone until the songs, their order or what starts by itself change. Plain words, and "Start show mode". |
| D1 | Four tabs: Shows, Playlist, Run, More. Hits and Voice appear on Run only when the show uses them. |

Where the build differs from the suggestion below:

- **R2:** the kept place doesn't expire after a few seconds. It lasts until that song ends by itself, or another song is chosen.
- **S5:** songs that wait say "Waits for GO" too, because that line is also the button that changes it.
- **S8:** the playlist line is hidden while a show has one playlist, and the playlist has its own name as well.

The same steps, counted again in the walkthrough:

| Step | Before | Now |
| --- | --- | --- |
| Add 10 songs | 20 or more taps | 4 |
| Set the one crossfade | 8 | 3 |
| Start show mode | 5 | 3 the first time, then 2 |
| Go back after one GO too many | 3 | 1 |

## The scenario

A mentalist wants to run his own show music from an Android phone:

1. Add 10 songs to one playlist.
2. Song 3 crossfades automatically into song 4.
3. Every other song waits. When a song ends, nothing new starts until he presses GO (on screen or on a remote).
4. If he presses GO one time too many, he can stop that song and go back quickly (the owner suggested something like a double tap).

The bar is not only "it works". The core job (run a playlist, move to the next song fast) should be extremely easy, and the advanced features should stay out of the way until he asks for them.

## How this was tested, and how far to trust each finding

An Android emulator can't run on the cloud computer used for this review (no hardware virtualisation, and the Android downloads are blocked). So the review combined two sources, and every finding says which one it rests on:

- **Seen**: I used the app's real screens in a phone-sized browser (412 × 915) on my own computer, built with `expo export --platform web`. Two things were faked for this, only on my computer and **not** committed:
  - the library was kept in memory instead of SQLite, and "Import" added a made-up song without opening a file picker;
  - the native audio engine was replaced by a small simulator I wrote from the Android rules in `ShowAudioService.kt` (GO, crossfade, autoplay, Previous, Stop all, panic). No sound plays.

  So the **screens, words, buttons and flow are the real app**. Timing and audio are a simulation, and anything that depends on them is also confirmed in the code.
- **Code**: read in the source, with file and line.

Not tested at all: real sound, a real Bluetooth remote, Android's file picker, lock screen and background play, iPhone, Hebrew and right-to-left layout, tablets and landscape. Web-only quirks that I saw and did **not** count as findings: the "Background readiness" warning, the iPhone Focus text on Preflight (Android shows a quiet-mode switch instead, `src/ui/QuietModeControl.tsx:37`), and the big countdown digits looking clipped (that may be a web font issue; worth a glance on a phone).

Severity follows `.agents/skill-profiles/crit.md`: Critical, High, Medium, Low.

## Verdict in one paragraph

The scenario **works**: with the default settings every song waits for GO, the crossfade from song 3 into song 4 happened by itself, extra taps during a transition were ignored, and I could get back to the right song. But the two moments that matter most to a performer are harder than they should be. Setting up one crossfade takes two switches on two different songs, and the screen that tells you this doesn't help you do it. Going back after one GO too many takes three taps through a dense Recovery screen, cuts the sound with no fade the moment you open it, and the song you cut can't continue where it was. Around that, the app speaks engineer ("cue", "arm", "native preparation", "app-owned storage") and shows a lot of advanced controls up front.

## Top five to fix first

| # | Finding | Severity | Why first |
| --- | --- | --- | --- |
| 1 | [R1](#r1) No Back on the Run screen; going back takes 3 taps and hard-cuts the sound | High | This is the "one too many" moment, live, in front of an audience |
| 2 | [R2](#r2) The song you cut by mistake can only restart from 0:00 | High | Undoing a mistake should put things back the way they were |
| 3 | [S3](#s3) Crossfade needs two switches on two songs, with no one-tap fix | High | The only "advanced" thing this performer needs is hard to set up |
| 4 | [R4](#r4) The Run screen never says whether the current song will wait or crossfade | Medium | He can't trust what happens at the end of the song |
| 5 | [S1](#s1) Songs import one at a time | High | 10 songs means 10 trips through the Android file picker |

## Walkthrough with tap counts

| Step | What I did | Taps | Notes |
| --- | --- | --- | --- |
| First open | Welcome screen, Start building | 1 | Clear. The language picker is up front, which is good for Hebrew users |
| New show | New show, type a name, New show | 3 | Fine. The show and its first playlist both get the same name |
| Add 10 songs | Import, pick a file, 10 times | 20+ | One file per pick ([S1](#s1)) |
| Crossfade 3 into 4 | Open song 3, Playback tab, Crossfade on, Back, open song 4, Playback tab, "Start automatically after the previous song" on, Back | 8 | Two songs, two different switches ([S3](#s3)) |
| Get to the Run screen | Run, tick 3 manual checks, Arm show | 5 | The ticks reset after any edit ([P1](#p1)) |
| Play songs 1 and 2 | GO, wait for the end, GO | 1 per song | Works. Song 1 ended and song 2 waited, as wanted |
| Song 3 into song 4 | GO for song 3, then nothing | 1 | Crossfade happened by itself |
| One too many | NEXT once too often, so the wrong song starts | 1 | Extra taps *during* the 1.8 s fade were ignored, which is good |
| Go back | Recovery, Previous cue, Return to show | 3 | Sound is cut instantly on the first tap ([R1](#r1)) |
| Last song | The big button reads just "NEXT" | | Pressing it ends the show ([R6](#r6)) |

## Findings: setting up the playlist

### S1. Songs import one at a time <a id="s1"></a>

- **Severity:** High. **Evidence:** Seen (each Import added one song) and Code (`src/storage/media-files.ts:67`, `multiple: false`).
- **What happens:** the picker returns one file. Ten songs means ten trips through Android's picker, each time finding the folder again.
- **How to improve:** allow multiple selection. Add the songs in the order the files are named (most performers number them "01", "02" ...), import in the background with one progress line ("Adding 7 of 10"), and report failures per file at the end instead of stopping.

### S2. "Songs" and "cues" mean the same thing on the same screen <a id="s2"></a>

- **Severity:** Medium. **Evidence:** Seen.
- **What happens:** the playlist header says "Songs" with "10 cues" next to it. The library says "10 cues". Preflight says "cue files were auditioned". Recovery says "Previous cue", "Replay current" and "Start selected cue", but its help line says "Press GO to start the selected song".
- **Why it matters:** "cue" is theatre and engineering language. A solo performer thinks in songs.
- **How to improve:** use "song" everywhere a performer sees it. Keep "cue" for advanced cue types (group, fade, stop, wait) if and when those are shown.

### S3. One crossfade needs two switches on two different songs <a id="s3"></a>

- **Severity:** High. **Evidence:** Seen, and Code (`ShowAudioService.kt:2397-2401`: crossfade needs `crossfadeEnabled` on the outgoing song **and** `autoPlay` on the next song).
- **What happens:**
  - On song 3, Playback tab, I turned on "Crossfade into the next song". An amber line appeared: "Automatic overlap needs a following audio song with autoplay on, and this song's loop off." (screenshot 2)
  - That line doesn't name song 4 and has no button. I had to go back, open song 4, open its Playback tab, and turn on "Start automatically after the previous song" (screenshot 3).
  - Nothing tells you this second switch is part of the crossfade. If song 3's crossfade is later turned off, song 4 still starts by itself after song 3 ends.
- **How to improve (pick one):**
  - **Best:** make the transition a property of the gap *between* two songs. In the playlist, show a small control between rows: "Wait for GO" (default), "Crossfade 2 s", "Play straight after". Choosing "Crossfade" sets both fields together, and turning it off clears both.
  - **Smaller step:** when crossfade is turned on, replace the amber line with a button: "Let 04 Drawing duplication start by itself", and set it in one tap.

### S4. The song summary leaves out the crossfade <a id="s4"></a>

- **Severity:** Medium. **Evidence:** Seen (song 3 still read "Starts with GO · Stops at the end" after the crossfade was on) and Code (`src/ui/song-editor.tsx:84-85`: the summary is built from autoplay and end behaviour only).
- **How to improve:** add the outgoing transition, for example "Starts with GO · Crossfades into 04 (2 s)". The summary at the top of the editor is a good idea, and it's the place a performer will check.

### S5. The playlist doesn't show how songs connect <a id="s5"></a>

- **Severity:** Medium. **Evidence:** Seen (screenshot 4).
- **What happens:** song 3 gets a "Crossfade" chip and song 4 an "Autoplay" chip. Songs that wait for GO show nothing. You can't see at a glance that 3 flows into 4 and everything else waits.
- **How to improve:** show the transition between rows (see S3), for example a thin line between 03 and 04 marked "crossfade 2 s", and a small "waits for GO" mark elsewhere, or nothing at all, if waiting is clearly the default.

### S6. "Autoplay allowed" is vague <a id="s6"></a>

- **Severity:** Low. **Evidence:** Seen (song 4 summary).
- **How to improve:** say what happens: "Starts by itself after 03". The switch label "Start automatically after the previous song" is clear; the summary should match it.

### S7. No way to step to the next song inside the editor <a id="s7"></a>

- **Severity:** Medium. **Evidence:** Seen (the editor offers only "Back to playlist").
- **How to improve:** add previous and next song arrows in the editor header, keeping the same tab open. Setting fades or volumes on 10 songs becomes 10 swipes, not 30 taps.

### S8. Small setup polish <a id="s8"></a>

- **Severity:** Low. **Evidence:** Seen.
- The toast "✓ Complete" appears after import and after onboarding without saying what completed, and it sits over the bottom of the song list. Say "Added 01 Walk-in music", or drop it for routine saves.
- The show and its first playlist share a name, so cards read "Mind Show - Saturday / Mind Show - Saturday". Name the first playlist "Main set", or hide the playlist line while a show has only one.
- The welcome and empty-library art shows two cut-off cards reading "SH" and "RE". It reads like a rendering mistake.
- New songs come in at −18 dB (`src/music/categories.ts:33`). That's sensible headroom, but much quieter than the same file in any other player. Worth a one-line note at first import, or in the volume row.

## Findings: getting ready to perform

### P1. Three manual ticks, in engineer language, every time anything changes <a id="p1"></a>

- **Severity:** High. **Evidence:** Seen (screenshot 5) and Code (`src/ui/AppProvider.tsx:103-124`: ticks are kept in memory only and reset when the show's revision changes).
- **What happens:**
  - "Arm show" stays disabled until three boxes are ticked: "Manual: media was copied into app-owned storage", "Manual: cue files were auditioned on this device", "Manual: playlist order was rehearsed from start to finish".
  - The first one is already covered by the green line above it ("Automatic check passed: songs, media and order are ready to arm").
  - Any edit, even a volume change, clears all three. So does closing the app.
- **Why it matters:** a performer will learn to tick all three without reading them, which defeats the point, and "app-owned storage" means nothing to him.
- **How to improve:** keep one plain question, "Have you rehearsed this show on this phone?", remember the answer with the show revision, and only ask again after changes that affect playback order or audio files. Drop the storage tick, since the app already checks it.

### P2. The Preflight screen opens with internal wording <a id="p2"></a>

- **Severity:** Medium. **Evidence:** Seen.
- "Confirm venue checks yourself. Native preparation validates the selected revision before arming." and the badge "Native audio engine available" are developer language. "Arm" is also unfamiliar to most performers.
- **How to improve:** "Check your phone before the show" as the intro, and "Start show mode" (or "Go live") on the button. Keep the engine badge in Diagnostics.

## Findings: running the show

### R1. No Back on the Run screen, and Recovery cuts the sound instantly <a id="r1"></a>

- **Severity:** High. **Evidence:** Seen (screenshots 9 to 11) and Code (`src/ui/screens.tsx:184`: the Recovery button runs `stopAll()` and then opens Recovery).
- **What happens after one GO too many:**
  1. Tap **Recovery**. All sound stops at once, with no fade, before you have chosen anything.
  2. On a dense screen (search box, "Select silently", Previous cue, Replay current, Skip next, Start selected cue, Continue silent, Stop and exit show, Diagnostics, the song list, Stop all, Fade all), find **Previous cue**.
  3. Tap **Return to show**. The right song is now ready, and GO plays it.
- **Why it matters:** this is the most likely live mistake, and the fix is three taps on a screen that reads like a control desk. The instant cut is audible to the audience.
- **How to improve:**
  - Add a **Back** button on the Run screen, smaller than GO and set apart from it (for example to the left of NEXT, at least 48 dp, not touching GO).
  - Back does one thing: fade the current song out quickly (about 0.5 s, its own setting) and select the previous song, ready and silent. It never starts anything.
  - The remote's Previous key already maps to Previous by default (`src/controllers/setup.ts:6`). Give it the same short fade, since today it also cuts without a fade (`ShowAudioService.kt:1004`).
  - Let Recovery open without stopping anything, and offer "Stop all" and "Fade all" there as choices (they're already at the bottom).

### R2. The song cut by the mistake can't continue <a id="r2"></a>

- **Severity:** High. **Evidence:** Code (`ShowAudioService.kt:1006-1008`: choosing a song "always means its own beginning", and the saved place is cleared). In the simulation, going back started the song from 0:00.
- **What happens:** say song 5 was meant to keep playing under a routine, and he hit GO. Song 5 faded out, song 6 started. After going back, song 5 can only restart from the top.
- **How to improve:** treat a Back within a few seconds of a GO as **Undo**. Remember where the previous song was when GO cut it, and offer "Resume 05 at 0:41" (default) or "Start 05 from the top". After the undo window, Back behaves as in R1.

### R3. About the double-tap idea <a id="r3"></a>

- **Severity:** advice. **Evidence:** Code (GO acts on the first press: `src/runtime/show-session.ts:463-468`).
- A double tap on GO can't work well: the first tap of a double tap already starts the next song. To tell a double tap from a single tap, every GO would have to wait about 300 ms, which makes GO feel late, every time, in a live show.
- **How to improve:** use a separate control instead: the on-screen Back button from R1, and on a remote either its Previous key or a long press on a *second* button. If a double tap is still wanted, put it on a separate area (for example double-tap the NOW panel), never on GO.

### R4. The Run screen doesn't say what happens at the end of the song <a id="r4"></a>

- **Severity:** Medium. **Evidence:** Seen (screenshot 8: song 3 with 6 seconds left showed nothing about the crossfade that was about to start).
- **What happens:** during song 3 the screen looked exactly like any other song. After song 1 ended, the "ready" screen for song 2 looked the same as before the show started.
- **How to improve:** one short line under NEXT: "Crossfades into 04 in 0:06", "Waits for GO", or "Song ended. Press GO for 02". This is the information a performer glances at between lines.

### R5. "Fade 2s" is the panic button but doesn't say so <a id="r5"></a>

- **Severity:** Medium. **Evidence:** Seen (screenshots 6 and 7).
- **What happens:** the red button reads "Fade 2s". It doesn't say that it fades *everything*, and pressing it opens Recovery straight away.
- **How to improve:** "Fade out all (2 s)" or "Panic fade". Keep the red style and the placement, which are good.

### R6. The last song's button reads just "NEXT" <a id="r6"></a>

- **Severity:** Medium. **Evidence:** Seen (screenshot 12).
- **What happens:** during song 10 the NEXT row says "Complete" and the big button says "NEXT" with no song name. Pressing it fades out the last song and ends the show.
- **How to improve:** label it "End show (fade out)" or "Fade out 10".

### R7. Status words that worry without helping <a id="r7"></a>

- **Severity:** Low. **Evidence:** Seen, and Code (`src/ui/screens.tsx:181`: the remote badge is always "unverified").
- "REMOTE ?" and "OUTPUT ?" are always amber with a question mark, even with no remote in use. "Active sounds: 0 / 8" is shown all the time. Before the first GO, the panel says "NOW 01 Walk-in music" although nothing is playing.
- **How to improve:** show the remote badge only when a remote is set up for this show, and make both badges tappable with one line of explanation. Move "Active sounds" to Diagnostics. Say "READY" or "UP FIRST" until a song is actually playing.

### R8. GO in the middle of a song: works, but the gap isn't explained <a id="r8"></a>

- **Severity:** Low. **Evidence:** Seen and Code (`ShowAudioService.kt:1213-1215`).
- Pressing NEXT mid-song fades the current song over its own fade-out (1.8 s by default), then starts the next one. That's reasonable, but the hint only says "GO advances once."
- **How to improve:** "NEXT fades out 01 (1.8 s), then starts 02."

### R9. Remote control choices are narrow <a id="r9"></a>

- **Severity:** Medium. **Evidence:** Code (`src/controllers/setup.ts:3-6`).
- A media-style remote works without setup: Next = GO, Play/Pause = pause, Previous = Previous, Stop = stop all. Presenters, pedals and Flic need each button assigned, and only GO, Pause/Resume, Previous, Stop all and Panic fade can be assigned. Skip and Replay can't.
- **How to improve:** offer "Back (undo last GO)" as an assignable action once R1 and R2 exist, and add Skip and Replay to the list.

## Findings: progressive disclosure

### D1. Too much is visible before the performer needs it <a id="d1"></a>

- **Severity:** Medium. **Evidence:** Seen (screenshot 13 and the Run screen).
- The bottom bar has five tabs (Shows, Builder, Rehearse, Run, More). More lists ten tools: Preflight, Controllers, Audience display, Voice director, Find the right music, Downloads, Smart editing, Create music, Settings, Performance help.
- The Run screen footer always shows Hits, Pause, Timer and Voice off, even when the show has no Hits or voice rules (Hits and Voice off are greyed out).
- **How to improve:**
  - Make the default path three places: **Shows** (pick a show), **Playlist** (songs, with the transition between each pair, see S3), **Run**. Rehearse can be a button on the playlist, as it already is.
  - Show Hits and Voice on the Run screen only when the show uses them.
  - Group More into "Show tools" (Controllers, Audience display, Voice director) and "Music" (Find, Downloads, Create), with Settings and Help last.

## What already works well

- **Waiting is the default.** A freshly imported song waits for GO (`src/music/categories.ts:33-36`), which is exactly what this performer wants for 9 of his 10 songs.
- **The crossfade happened on its own**, owned by the outgoing song, at the time set on it.
- **Extra taps during a transition are ignored.** Three taps within 0.75 s during the fade advanced only once (Seen with real taps; Code `src/runtime/show-session.ts:466`).
- **The big button changes its label.** Before the show it reads "GO 01 Walk-in music", during a song "NEXT 02 Opener - The Prediction". It's always clear what it will start.
- **Touch guard and Stage blackout** are one tap away, and unlocking the guard needs a hold, so it can't be mistaken for GO.
- **The song editor's tabs** (Audio, Playback, Artwork & details) and its "Saved playback behavior" summary are a good start on progressive disclosure.
- **Recovery is complete**: every recovery action a performer could need is there. The issue is how it's reached (R1), not what it offers.

## Screenshots

All from the web preview at phone size, in `docs/critique/`:

1. `01-ten-songs-imported.png`: the playlist after 10 imports
2. `02-song3-crossfade-on.png`: crossfade on for song 3, with the amber line
3. `03-song4-autoplay-on.png`: the second switch, on song 4
4. `04-playlist-chips.png`: "Crossfade" and "Autoplay" chips
5. `05-preflight.png`: the three manual checks
6. `06-run-ready.png`: Run screen before the first GO
7. `07-run-playing.png`: during a song, the button reads NEXT
8. `08-song3-before-auto-crossfade.png`: 6 seconds before the crossfade, with no sign of it
9. `09-one-too-many.png`: the wrong song playing
10. `10-recovery.png`: the Recovery screen
11. `11-back-on-track.png`: after Previous cue and Return to show
12. `12-last-song.png`: the last song's NEXT button
13. `13-more-tab.png`: the More tab

## Suggested order of work

1. R1 and R2 together: a Back / Undo on the Run screen and the remote, with a short fade and a kept place.
2. S3, S4 and S5 together: transitions as a choice between two songs, shown in the playlist and the summary.
3. R4: say what happens at the end of the current song.
4. S1: multi-file import.
5. P1 and P2: one remembered rehearsal check and plain Preflight words.
6. S2 and the Low items: wording and polish.
7. D1: the simpler default layout.

Each change touches the Run screen or transport, so each needs the repo's UI and native checks from `AGENTS.md`, all ten languages, and a test on a real Android phone before it counts as done.
