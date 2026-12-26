# 118 repairs, one by one

Each entry is one separate problem: what you would have seen, how it was confirmed, what changed, and the check that now guards it. Each has its own commit, so a single repair can be looked at or taken back.

Every check was run twice: with the repair it passes, and with the repair taken out it fails. Strict second readings of the list struck five entries; they stand at the end and are not counted.

The finished version was also built for real. The Android app ran on an emulator without internet: it added songs, started a show, paused and went on at the same place, changed songs on a GO shortly before the end, went back, kept playing in the background and faded out, and as an update over the version before it kept the show and its songs. A rehearsal jumped ten seconds, and the song editor played, stopped and played again at once. The iPhone app was built to the end on a Mac.

What the checks cannot show: nothing here was listened to or tried on a real phone. The single checks of the Android sound code run with a pretend player and a pretend sound output, and those of the iPhone code read the code. Times and sizes given as "minutes" or "gigabytes" are estimates unless a measurement is named.


## On stage (17)

1. **The whole stage was redrawn at every tick while a song plays**
   - Seen: Start song 2 with GO and let it play. From the first song on there is always a place that Back leads to, and the app took every report from the phone (10 a second on Android, up to 40 on iPhone) as a new one, so every key, name and cover was drawn again all through the show and a press on GO had to wait its turn.
   - Confirmed: 100 redraws of the whole app in 10 seconds of one playing song, 0 expected. The earlier check had no Back place in it, so it did not see this.
   - Changed: The same place in the same song counts as unchanged. 10 seconds of playing now cause 0 redraws of the whole app; only the clock moves.
   - Check: tests/runtime/running-show.test.ts :: a song that simply plays on leaves the stage still although every report from the phone repeats where Back leads

2. **A song's length jumped by a second and back at other speeds**
   - Seen: Set a song that lasts 2:06 to speed 1.2 and play it. Its whole length under the line on the stage kept changing between 01:45 and 01:46 while it played. The same at 0.7 and 1.4, whenever the length at that speed is a whole number of seconds.
   - Confirmed: The same song read both 01:45 and 01:46 over its reports, also 02:30/02:31, 05:00/05:01 and 01:30/01:31. Played and left were each divided by the speed, and tiny rounding made their sum a hair longer than the song.
   - Changed: What is left is now the whole length minus what was played, so the two always add up to the same length.
   - Check: tests/runtime/song-length.test.ts :: the whole length of a song at another speed at speed 1.2 a song of 126000 ms reads 01:45 from its first second to its last

3. **A closed 'next song could not start' notice came straight back**
   - Seen: With all eight sounds busy, or the next song's file missing, GO is refused and the song on stage goes on. On Songs, the notice about it has a close key, but it was back within a tenth of a second, again and again until another song started, so it also hid every other word in that place.
   - Confirmed: After closing the notice, the next ordinary report from the phone opened it again. The phone repeats its last refusal with every report, on Android and iPhone alike.
   - Changed: A refusal opens the notice once. Closing it holds, and the next refused GO opens it again.
   - Check: src/ui/__tests__/live-notices.test.tsx :: notices during a show keeps a refused next song's notice closed once the performer closed it, and shows the next refusal

4. **A playback problem was still announced after it was solved**
   - Seen: A song cannot be read in the middle of the show. Press the key that gets the show ready again: the show is ready at its place, but the stage kept saying that playback needs attention, in the place where it should say what GO does next, until something else cleared it.
   - Confirmed: After getting ready again the notice read 'PLAYBACK_FAULT: Replacing the faulted native audio owner' although the show was ready. Replacing the broken player changed the state, and the old fault was read as a new one.
   - Changed: Every report from the phone opens a notice once. A change that no report caused never repeats an old one.
   - Check: src/ui/__tests__/live-notices.test.tsx :: notices during a show says nothing about a playback problem any more once the show was made ready again after it

5. **Fade out all while getting ready was reported as an error**
   - Seen: After a call, press the key that gets the show ready again and at once Fade out all or Stop all (the same while a show is first being prepared). The show ends silently, as asked, but a red notice said something went wrong and offered Retry.
   - Confirmed: The notice read 'A newer preparation replaced this run' after a deliberate, successful silent exit.
   - Changed: Ending the getting-ready yourself counts as a cancel: the show ends silently and no error is shown. Real failures are still shown.
   - Check: src/ui/__tests__/live-notices.test.tsx :: notices during a show does not call it a problem when Fade out all ends the silent getting ready

6. **Getting ready again could offer a song's last half second**
   - Seen: The player is lost just as a song ends (for example the phone closes the audio service). The key offered 'Get ready · 0:59 · Song 5' for a one-minute song, and the next GO played its last instant and then silence, with the audience waiting.
   - Confirmed: With 0.3 seconds left the kept place was song 5 at 0:59. When the phone itself reports the place, or the app was closed mid-show, the next song is offered; only this third way missed the rule.
   - Changed: A place in the last half second of a song means the next song here too, as everywhere else.
   - Check: tests/runtime/stopped-place.test.ts :: the place kept when the player is lost without a word about it is the next song when the song on stage had less than half a second left

7. **The next show could open black and locked**
   - Seen: Black out the stage, get a call, press the key that gets the show ready again and then at once Fade out all or Stop all. The show ends. The next show or rehearsal you started opened in blackout with the keys locked.
   - Confirmed: After those steps a newly prepared run still had blackout and lock on. Only the Exit key cleared them; ending the show with Fade out all or Stop all while it was getting ready goes another way.
   - Changed: Blackout and lock end with the show, however it ends.
   - Check: src/ui/__tests__/live-notices.test.tsx :: notices during a show opens the next show lit and unlocked after a dark one ended while it was getting ready

8. **A song still downloading kept every key closed, even Start show**
   - Seen: Start a download of a long song on a slow connection, leave the app and come back, or close and open it. Until the download was done, minutes later, the whole app stood at 'Loading': no editing, no rehearsal and no starting the show.
   - Confirmed: With a download still running after opening the app, the app reported itself busy and preparing a show was refused. Looking after the download counted as work that must finish first.
   - Changed: Waiting for a download no longer closes anything. Keys only wait for the moment the finished song is written into the playlist. When a show starts, the download is left alone, quietly, and looked after again when the show is over.
   - Check: src/ui/__tests__/live-notices.test.tsx :: notices during a show lets a show start while a song is still downloading, and does not report the pause of that download on stage

9. **A crossfade longer than the next song left it nearly unheard**
   - Seen: Set ten seconds of crossfade into a three-second sound. The sound entered so slowly that it was over at a fifth of its volume, and silence followed. With the short song in front, it stopped while still loud and the next one was not there yet.
   - Confirmed: The real Android volume code: a three-second sound entering over ten seconds is never louder than 21% of its set volume. Entering over its own three seconds it reaches 100%. The prepared show carried the ten seconds unchanged.
   - Changed: When a playlist is prepared, a crossfade is never longer than either of its two songs at their speed, and the countdown on the stage follows it. A very short sound is still short, so a crossfade into it stays quick. What was saved stays, and loops and older cue stacks are untouched.
   - Check: tests/domain/short-songs.test.ts :: a song shorter than its crossfade is brought in and taken out by a crossfade no longer than itself

10. **Search missed songs with an apostrophe or an accent**
   - Seen: On iPhone, search for Don't Stop Me Now: the keyboard writes a curly apostrophe, the file has a straight one, and the answer is no songs, also on the Songs page in the middle of a show. The same for ד"ש, for beyonce when the song is Beyoncé, and for a Hebrew name saved with vowel points.
   - Confirmed: Nine ordinary searches of this kind found nothing, in the playlist and in the song finder alike.
   - Changed: Search treats curly and straight quotes as one, and does not ask for accents or vowel points. Different Japanese sounds stay different.
   - Check: src/ui/__tests__/song-search.test.ts :: searching in the playlist finds what the phone's keyboard writes: Don’t in Don't Stop Me Now

11. **On iPhone the end of the show never read as complete**
   - Seen: On iPhone, play the last song to its end. The stage said Ready with a dead GO key instead of saying that the show is complete, and offered no clear way out. After a wait step, GO carried the number of the step itself instead of the song it would start.
   - Confirmed: iPhone sends its complete state and then, as the last voice falls silent, one bare word 'ready'. In that order the app ended at 'ready', and the check for a finished show answered no. iPhone code read, not run; Android sends the two the other way round.
   - Changed: In a playlist only the complete state decides what the stage says. The bare word is noted and changes nothing. Older cue stacks are untouched.
   - Check: tests/runtime/running-show.test.ts :: a bare word from the player beside the complete state does not undo the end of the show, although iPhone says "ready" once more as its last voice falls silent

12. **The song finder listed song 10 before song 2**
   - Seen: Open the song finder to reuse a song from another show. A library whose songs are numbered 1 to 30 was listed as 1, 10, 11 … 19, 2, 20, so song 2 stood after song 19 and looked missing.
   - Confirmed: Four songs named 1, 2, 10 and Encore came out as 1, 10, 2, Encore. The playlist and the import already sorted numbers by value.
   - Changed: The finder sorts numbers by their value too.
   - Check: tests/domain/numbered-names.test.ts :: names that begin with their place stand in their order in the song finder, where 2 comes before 10

13. **A pulled cable was called a failed attempt to get ready**
   - Seen: The audio cable comes out in the middle of a song. The sound stops safely, and the stage said 'Could not get ready. Try again or open Recovery.', although nobody had tried anything and the real reason, the lost output, was not named. The same after a song that could not be read.
   - Confirmed: For a changed output and for a playback fault the stage's line was the one for a failed attempt.
   - Changed: The line names what happened: the output changed, or playback needs attention. It speaks of a failed attempt only after one.
   - Check: src/ui/__tests__/interruption-words.test.ts :: what the stage says after the sound stopped by itself names the lost output or the playback problem before anyone has tried to get ready

14. **A zero-second crossfade cut the song dead on GO**
   - Seen: In a show from the first version of the app, a song could be set to crossfade with a length of zero. On the stage the line said that GO fades the song out over 1.8 seconds, but GO cut it dead in the middle, with the next song at full volume in the same instant and without its own fade-in.
   - Confirmed: The whole Android player on its test clock: with a zero crossfade the old song was gone and the next at 100% on the first look after GO. Without it the old song faded over 1.8 seconds as the line says. The prepared show still carried the empty crossfade.
   - Changed: When a playlist is prepared, a crossfade of no length counts as none: the next song starts by itself after this one, and GO fades this one out as its line says.
   - Check: tests/domain/short-songs.test.ts :: a song shorter than its crossfade leaves nothing of a crossfade of no length, which an early version could save, so GO still fades the old song out

15. **The stage closed and reopened when a Bluetooth remote connected**
   - Seen: On Android, a pedal, remote or keyboard with arrow keys connects, or its battery dies, during a show. The whole screen closes and opens again: the performer looks at the start-up picture instead of GO.
   - Confirmed: The app's own build settings, as Expo writes them, left "navigation" out of the changes the screen handles itself, and Android restarts a screen for each change it is not told about. The new test failed on them.
   - Changed: The screen now handles this change itself and stays open.
   - Check: tests/architecture/steady-stage.test.ts :: stays open when a pedal, remote or keyboard with arrow keys connects or drops

16. **"Play again" started a song nobody had heard yet**
   - Seen: Song 1 plays to its end by itself and song 2 waits. The performer wants song 1 once more and presses "Play again" in the song list, or Replay on the remote. Song 2 starts instead, before its moment in the show.
   - Confirmed: The new test failed on the old code, from the screen and from the remote, and also after the last song of a show, where nothing played at all. After a fade-out or stop it already worked.
   - Changed: The song that has just gone is remembered also when it ended by itself, on Android and iPhone. The iPhone code was read, not run.
   - Check: native :: service-run, "PASS service run: Play again after a song ended by itself" (tests/native/service-run/PlayAgainRun.kt); iPhone: tests/architecture/iphone-play-again.test.ts :: remembers on iPhone which song ended by itself, before the next one can start and take its place

17. **The audience saw a giant play button during songs without a picture**
   - Seen: A screen or projector is connected. A song without a video, picture or cover begins, and the show has no default picture. Instead of the neutral screen the app promises, the audience sees a huge play triangle on Android, or a music note on iPhone.
   - Confirmed: Read in both phones' code: for such a song they put a symbol of the phone itself on the whole screen. The new check failed on it. The screens themselves were not run here.
   - Changed: The audience's screen stays black during such a song.
   - Check: tests/architecture/audience-neutral.test.ts :: shows the audience nothing at all during a song without a picture, never a symbol from the phone

## Sound engine (26)

18. **The next song waited in silence when GO was pressed near a song's end**
   - Seen: A song has a long fade-out and GO is pressed when less than that is left, for example while the song is already fading by itself. The old song ended, and then the room stayed silent for the rest of the fade time before the next song began. The next song then also played without owning the phone's sound, so another app could start playing over the show.
   - Confirmed: A ten-second song with an eight-second fade-out, GO at 0:08: on the old code the show was still "fading" with nothing sounding 2.2 seconds later, six seconds too long, and the next song started without audio focus. The iPhone uses the same rule; its code was read, not run.
   - Changed: The next song follows as soon as the old one is gone. A fade that is still heard is never cut, and an automatic crossfade keeps its own timing. The old expectation in RootTransportPolicyRegression, that an empty stage still waits, was changed on purpose.
   - Check: native :: service-run, "PASS service run: the next song after one that ended during its fade" (tests/native/service-run/NextSongRun.kt)

19. **A sound shorter than its fade-out ended with a cut**
   - Seen: A short sound with a long fade-out, for example a two-second sting with a five-second fade, or a song cut down with Start and End to less than its fade. On Android it was still loud when it reached its end, and stopped like a cut instead of fading away. The editor played it the same way.
   - Confirmed: Two seconds of sound with a five-second fade-out ended at 61 percent of its level, and at 44 percent at the slowest speed. The iPhone already shortens the fade; only its code was read.
   - Changed: On Android too, such a sound now uses its whole length to fade and ends in silence, in the show and in the editor, also after its speed was changed. A fade that fits the song is unchanged.
   - Check: native :: service-run, "PASS service run: a sound shorter than its fade-out" (tests/native/service-run/ShortSoundRun.kt)

20. **A short loop jumped to full volume in the middle of its fade-in**
   - Seen: A loop that is shorter than its fade-in, like a four-second heartbeat that should creep in over ten seconds. On Android it was still quiet when it repeated for the first time, and then it was suddenly at full volume.
   - Confirmed: A two-second loop with a six-second fade-in went from 33 percent to 100 percent of its level between two tenths of a second. The iPhone fades by the clock and was never affected; only its code was read.
   - Changed: The fade-in runs on through the repeats until it is done, and then every repeat keeps its level. The old expectation in PcmGainEnvelopeRegression, full level right after the first repeat, was changed on purpose.
   - Check: native :: service-run, "PASS service run: a loop shorter than its fade-in" (tests/native/service-run/LoopFadeInRun.kt)

21. **The show lost the phone's sound while a waiting song counted down**
   - Seen: A song crosses over by itself into one that has a wait before it plays, and ends before that wait is over. On Android the app gave the phone's sound back in that silence and did not ask for it again. The next song then played unprotected: another app could start playing over it, and the show did not notice that it should stop.
   - Confirmed: A three-second song crossing into one with a five-second wait: on the old code the app owned no sound during the wait, nor while the next song played, and another app that took the sound did not stop the show. A random run of 4000 press sequences showed the same thing 6003 times, and none afterwards. The iPhone keeps its sound session for the whole show; its code was read, not run.
   - Changed: The silence before a song that is on its way belongs to the show. After Stop, Back, the last sound, or a next song that could not be opened, the sound is given back as before.
   - Check: native :: service-run, "PASS service run: the show owns the sound also after a wait between two songs" (tests/native/service-run/OwnedSoundRun.kt)

22. **Pressing Fade out all again kept the song playing longer**
   - Seen: The fade-out is set to ten seconds. It is pressed, the song is still heard, and an impatient second press follows after six seconds. The fade started over from where it was, so the song was heard for another ten seconds instead of four. Fade out all pressed while GO was already fading the old song within a second also stretched that second to the full ten.
   - Confirmed: With a ten-second fade-out and a second press six seconds in, the old Android code was silent almost six seconds late. The iPhone's code did the same; its rule is run from its own text, the rest was read, not run.
   - Changed: On both phones a second fade-out can end the sound sooner, never later. A shorter one, like Back, still wins.
   - Check: native :: service-run, "PASS service run: a second fade-out never makes the first one longer" (tests/native/service-run/SecondFadeRun.kt); iPhone: tests/architecture/iphone-fades.test.ts :: iPhone fades never make a running fade-out longer when it is pressed again

23. **A second press on Fade out all forgot which song was fading**
   - Seen: Fade out all is pressed and the screen names the song that is fading. A second press, or a remote that sends it twice, cleared the name while the song was still clearly heard, so the screen no longer said what was sounding.
   - Confirmed: On the old Android code the fading song was "a" after the first press and empty after the second, with the song still sounding. The iPhone's code had the same line; it was read, not run.
   - Changed: The name stays until the song is silent, on both phones.
   - Check: native :: service-run, "PASS service run: the fading song keeps its name after a second press" (tests/native/service-run/FadingNameRun.kt); iPhone: tests/architecture/iphone-fades.test.ts :: iPhone fades keep the name of the song when Fade out all is pressed again

24. **A sound effect began after Fade out all was pressed**
   - Seen: An effect is tapped by mistake and Fade out all is pressed right after it, while Android is still opening the effect's file. The effect then began after the fade-out was pressed, at full level, and faded from there.
   - Confirmed: With an effect that needs 0.3 seconds to open and the fade-out pressed 0.1 seconds after it, the old code played the effect at 99 percent of its level 0.3 seconds after the press. The iPhone starts an effect in the same step as the tap, so nothing is left waiting there; its code was read.
   - Changed: An effect that has not begun when everything is faded out never sounds. Everything that is already heard fades as before.
   - Check: native :: service-run, "PASS service run: a Hit that was still opening when everything was faded out" (tests/native/service-run/LateHitRun.kt)

25. **Pause and a sound effect pressed together locked the show**
   - Seen: Pause is pressed on the screen or a remote and an effect is tapped in the same moment, before the screen has closed the effect's key. The show stopped answering with "Playback needs attention", and only getting it ready again brought it back.
   - Confirmed: On the old Android code Pause followed directly by an effect gave the fault ENGINE_PAUSED, which the app treats as a broken engine. The iPhone raised the fault RECOVERY_REQUIRED at the same place, also for an effect sent by a remote; its code was read, not run.
   - Changed: On both phones the effect is simply dropped. The show stays paused, and Resume, GO and the effect work as always. Older playlists keep their own rule.
   - Check: native :: service-run, "PASS service run: a Hit pressed in the same moment as Pause" (tests/native/service-run/PauseAndHitRun.kt); iPhone: tests/architecture/harmless-refusal.test.ts :: a press with nothing to do is a dropped Hit on iPhone when Pause was pressed just before it, from the screen or a remote

26. **Two quick jumps near the end of a song locked the rehearsal**
   - Seen: In rehearsal, Forward is tapped twice near the end of a song. The first jump ends the song, and when the second one arrives in the short moment before the screen has noticed (more than 0.12 seconds after the first, since faster taps count as one), and the rehearsal stopped with "Playback needs attention".
   - Confirmed: On the old Android code a jump that arrived 0.1 seconds after the song had ended gave the fault CUE_NOT_ACTIVE, which locks the session. The iPhone raised SEEK_TARGET_INACTIVE for the same case; its code was read, not run.
   - Changed: On both phones a jump that finds no song any more does nothing. The next song stays ready and GO plays it. Older playlists keep their own rule.
   - Check: native :: service-run, "PASS service run: a jump in rehearsal after the song has ended" (tests/native/service-run/LateSeekRun.kt); iPhone: tests/architecture/harmless-refusal.test.ts :: a press with nothing to do is a jump in an iPhone rehearsal after the song has ended

27. **One sound effect too many told the performer to press GO again**
   - Seen: Eight sounds are playing and another effect is tapped. The effect cannot play, which is right, but the screen said "Next song can't start. This one keeps playing. Press GO again". Nothing was wrong with the next song, and following the advice would have ended the song that was playing.
   - Confirmed: The old Android code sent two messages for a refused effect: the true one (eight sounds) and right after it the one about the next song, which stayed on the screen. The iPhone sent both too; its code was read, not run.
   - Changed: A refused effect only says "8-voice limit. Sound not played". A next song that really is refused still says so. Older playlists keep their own rule.
   - Check: native :: service-run, "PASS service run: one effect more than the phone can play" (tests/native/service-run/NinthSoundRun.kt); iPhone: tests/architecture/harmless-refusal.test.ts :: a press with nothing to do is one effect too many on iPhone, which never says that the next song was refused

28. **One damaged sound effect locked the whole show**
   - Seen: An effect's file is damaged, was removed after the show was prepared, or is of a kind the phone cannot decode. Tapping it while a song played stopped every key with "Playback needs attention", although the song itself went on without a problem.
   - Confirmed: On the old Android code a damaged effect gave the fault DECODE_FAILED and a missing one MEDIA_NOT_LOCAL, and the app treats a fault as a broken engine. The iPhone raised MEDIA_VALIDATION_FAILED for the same tap; its code was read, not run.
   - Changed: The effect stays silent and the screen says that its file could not be read. The song, GO and all other effects work on, also when the effect has its own wait. A damaged song still stops the show and keeps its place. Older playlists keep their own rule.
   - Check: native :: service-run, "PASS service run: a Hit that cannot be played" (tests/native/service-run/BrokenHitRun.kt); src/ui/__tests__/broken-effect.test.tsx :: says that an effect cannot be read, and never sends the performer to GO for it; iPhone: tests/architecture/harmless-refusal.test.ts :: a press with nothing to do is an effect whose file cannot be opened on iPhone, while its song plays on

29. **A spoken command with a delay got stuck in a pause**
   - Seen: Voice rules can wait before they act. "Stop in five seconds", then Pause: the stop slept through the pause and cut the song a few seconds after Resume, minutes later. "Go on in three seconds", said during a pause, never came. When the performer then pressed Resume, the spoken GO woke up and skipped to the next song.
   - Confirmed: On the old Android code a Stop said three seconds ahead, with Pause pressed after one second, still had not come when it was due and stopped the song two seconds after Resume. A Resume and a GO said during the pause never came, and that GO then moved on to the next song after a Resume by hand. The iPhone put every delay to sleep in the same way; its rule is run from its own text, the rest was read, not run.
   - Changed: On both phones Stop, Fade out all and Pause keep their time through a pause, and so does everything that is said during one; GO said there means Resume and nothing else. A GO said before the pause still waits with its song and never sounds in the pause. Older playlists keep their own rule.
   - Check: native :: service-run, "PASS service run: a spoken command whose delay meets a pause" (tests/native/service-run/DelayedVoiceRun.kt); iPhone: tests/architecture/iphone-spoken-delay.test.ts :: a spoken command with a delay on iPhone keeps its time through a pause when it was said there or only makes things quieter

30. **A song started by name in a pause stayed silent when an effect was paused too**
   - Seen: A song and an effect, like a rain loop, play together and are paused. "Play again now", a remote or a spoken "play song three" was accepted, and then nothing was heard: the show stayed paused, with the chosen song waiting behind it. Without the effect the same press starts the song at once.
   - Confirmed: On the old Android code Play again with a paused effect left the show "paused" with nothing sounding a second later; without the effect the song played. The iPhone has the same two lines; its code was read, not run.
   - Changed: On both phones a song that is started on purpose ends the pause, and the paused effect goes on with it. Choosing a song without starting it, and Back, stay silent as before.
   - Check: native :: service-run, "PASS service run: a song started by name while a song and an effect are paused" (tests/native/service-run/StartInPauseRun.kt); iPhone: tests/architecture/iphone-start-in-pause.test.ts :: ends an iPhone pause before a song that was started by name, also when a paused effect kept the pause

31. **After a pause, a song on iPhone lost its fade-out**
   - Seen: On an iPhone a song is paused and resumed. At its end it did not fade out any more but stopped at full level, because its fade was planned as if the song had only just begun. In the song editor, Pause also threw the clock back to where listening had started.
   - Confirmed: iPhone code read, not run. Apple's player gives no time while it is paused. Both places then used the point where playback had begun instead of the place that had been reached, so after a pause at 2:00 a three-minute song's fade was planned two minutes too late, past its end. The check fails on the old code. Android asks its player and is right.
   - Changed: The place is remembered before the pause and at every start or jump, and Resume and the editor's clock use it.
   - Check: tests/architecture/iphone-place.test.ts :: the place of a song on iPhone is remembered while the song is paused, for its fade-out after Resume and for the clock in the editor

32. **Jumping in a paused rehearsal on iPhone did not move the clock**
   - Seen: On an iPhone a rehearsal is paused and the place is moved, with Forward, Back or the wave picture. The sound had moved but the clock and the line stayed where they were until Resume. Forward pressed twice jumped to the same ten seconds instead of twenty, because the second jump counted from the old clock.
   - Confirmed: iPhone code read, not run. A jump sent no new place, and the ten-times-a-second report is off during a pause, so nothing told the screen. The check fails on the old code. Android reports a paused song and showed the jump.
   - Changed: A jump in a pause reports its new place at once.
   - Check: tests/architecture/iphone-place.test.ts :: the place of a song on iPhone is shown at once after a jump in a paused rehearsal

33. **The iPhone's clock ran at the wrong speed for many songs**
   - Seen: On an iPhone, songs recorded at another rate than the player's own (48 kHz from a video next to 44.1 kHz from a CD, for example) showed a place that was about eight percent off: 4:36 at the real 5:00. The remaining time was wrong, Back and a call kept the wrong place, and an automatic crossfade did not start, because the song seemed to have half a minute left when it ended.
   - Confirmed: iPhone code read, not run. The player counts in the rate of the output, which is set once before any song is known, and the code read that count as frames of the file. For 48 kHz on 44.1 kHz that gives 275.6 seconds for 300. The rule is run from its own text for ten pairs of rates. Android's player gives its place in time and is right.
   - Changed: The count is converted with the rate it was counted in.
   - Check: tests/architecture/iphone-place.test.ts :: the place of a song on iPhone is right for a song recorded at another rate than the phone plays

34. **A song already fading out on iPhone jumped back to full volume**
   - Seen: On an iPhone a song is in its own fade-out at the end. Pause and Resume, a new loudness or speed in the editor, or pressing GO, Back or Fade out all in those last seconds brought it back to full volume for a moment, and it then faded all over again in the little time that was left.
   - Confirmed: iPhone code read, not run; it rests on the player reporting its set level, not the ramp, while it fades. The song's own fade is planned once and then only rendered; the code that asks for the current level did not know about it and answered "full". With a ten-second fade and four seconds left that is 100 percent instead of 40. The check fails on the old code. Android counts its fade from the place in the song and is right.
   - Changed: The level comes from the place in the song, so pausing, a new loudness and every other fade go on from what is really heard.
   - Check: tests/architecture/iphone-fades.test.ts :: iPhone fades go on from where a song is in its own fade-out, after a pause, a new loudness, or when it is faded out early

35. **A jump right after GO in an iPhone rehearsal kept the old song for good**
   - Seen: In a rehearsal on an iPhone GO is pressed, and Forward or Back ten seconds right after it, in the short moment between the start of the fade and the screen hearing of it. The jump cancelled the old song's fade-out: it came back at full volume, the next song did not start, and GO did nothing until the old song had played to its end, or for ever with a loop.
   - Confirmed: iPhone code read, not run. A jump cancelled every running fade together with the order to end the song, while the change to the next song waits for exactly that. The check fails on the old code. Android keeps a fade over a jump; PcmGainEnvelopeRegression has that case.
   - Changed: On the iPhone too a fade-out goes on over the jump and ends the song on time.
   - Check: tests/architecture/iphone-fades.test.ts :: iPhone fades go on when the place is moved in a rehearsal, as on Android

36. **On iPhone a song dragged back to its beginning started without its fade-in**
   - Seen: In the iPhone's song editor or rehearsal, a song with a fade-in is heard and the place is dragged back to the start to hear the opening again. It began at full level, so the fade-in could not be judged. A small jump inside a long fade-in also threw the song to full level at once.
   - Confirmed: iPhone code read, not run. A jump set the level to full and planned only the fade-out again. The check fails on the old code. Android counts its fade-in from the place in the song and is right.
   - Changed: A jump into the fade-in picks it up at that place, with the same rule as the start of a song and a kept place.
   - Check: tests/architecture/iphone-fades.test.ts :: iPhone fades let a song come in again when the place is moved into its fade-in

37. **A "linear" fade on iPhone sounded like a cut**
   - Seen: a song with the curve Linear and a 6 second fade-out drops to a sixteenth of its loudness in the first second and a half and is unheard after 3 seconds; a linear fade-in stays unheard and then jumps in. On Android the same song fades evenly.
   - Confirmed: iPhone code read, not run. scheduleRenderGainCurve cuts every curve into 8 to 64 pieces except linear, which it gives the gain unit as one ramp; that unit moves in decibels (0 to -96 dB), so after half of the time the song is at -48 dB. The test works out what such a ramp sounds like and fails on the old single piece.
   - Changed: ios/FadePolicy.swift (fadeSteps, one rule for every curve) and its use in ios/ShowAudioModule.swift.
   - Check: tests/architecture/iphone-fades.test.ts :: follow a linear curve, not a drop in decibels

38. **An iPhone show sent its whole state 40 times a second**
   - Seen: while a song plays on iPhone the app's screen, the visuals and the voice control are told the whole state of the show 40 times a second, four times as often as on Android, so the phone gets warm, the battery drains and the screen has less time for touches.
   - Confirmed: iPhone code read, not run. The clock looks at the songs every 25 ms to catch their end; the place of a song is told at most every 0.1 s, but emitRunState() was called at every look and each call goes to JavaScript, to the visuals and to the voice module. The test finds no such limit on the old code.
   - Changed: ios/ResumePoint.swift (clockIsDue, one rule for the place and the state) and tickProgressClock in ios/ShowAudioModule.swift; the last look, when nothing plays any more, is always told.
   - Check: tests/architecture/iphone-place.test.ts :: is told ten times a second, however often the clock looks

39. **A paused show kept the phone as busy as a playing one**
   - Seen: the performer pauses and talks to the audience for twenty minutes; on Android the screen, the visuals and the voice control get 1,200 messages a minute the whole time although nothing changes, and on iPhone a clock wakes the phone 40 times a second. The battery and the phone's coolness are spent on a silent stage.
   - Confirmed: a run of the real service counts 1,200 messages in a paused minute. iPhone code read, not run: the 25 ms timer goes on in a pause and only returns early.
   - Changed: ShowAudioService.kt: in a pause the clock looks once a second, starts again at Resume, and a jump in a paused rehearsal is told at once. ios/ShowAudioModule.swift: the clock stops in a pause and starts at Resume. The cue stack of older shows keeps its clock.
   - Check: native :: PASS service run: a paused show does not keep the phone busy; tests/architecture/iphone-place.test.ts :: is not looked for in a pause, and again from Resume on

40. **Stop and at once Play in the song editor showed an error**
   - Seen: in the song editor on Android one hears a song again from its start with Stop and then Play. When Play comes within the moment the audition before needs to close (longer on a slow phone), nothing plays and an error about the previous native owner appears; the same press a moment later works.
   - Confirmed: a run of the real service: a preview asked for after Stop and before the old service is gone is rejected with OWNER_SHUTTING_DOWN and stays silent. The editor holds a second Listen back, but not a Listen after Stop. The iPhone puts both presses in one queue and has no such gap.
   - Changed: ShowAudioRuntime in ShowAudioModule.kt: such a Listen waits until the old service is gone and then starts. A later Listen or Stop makes it old, so nothing can begin after a Stop or in a show, and every press gets its answer.
   - Check: native :: PASS service run: Listen pressed while the audition before is still closing

41. **Presses waited seconds while the wave of a song was drawn**
   - Seen: with its seek tools open, a rehearsal draws the wave of every song that starts. Until a long song is read through, which takes seconds, GO, Pause and Fade out all on the screen do nothing and then all happen at once. The same when the voice is armed (its big model file is checked) and with Listen and Stop in the song editor.
   - Confirmed: Expo runs the async functions of all modules one after another on one queue, on Android (HandlerThread expo.modules.AsyncFunctionQueue) and on iPhone (its default queue). waveform, sha256File and probeMedia did their whole work on it, and dispatch and dispatchUrgent go through the same one. Read in the code of both; the test shows the shared queue and fails on the old functions.
   - Changed: ShowAudioModule.kt and ios/ShowAudioModule.swift: these three read files on a queue of their own, still one after another. The words of a failure stay the same.
   - Check: tests/architecture/file-work-queue.test.ts :: never keeps a press waiting on Android; tests/architecture/file-work-queue.test.ts :: never keeps a press waiting on iPhone

42. **Every looping effect sent its place ten times a second**
   - Seen: rain, wind and a heartbeat go round under a song; the phone sends 3,000 messages a minute to the screen, the visuals and the voice control instead of 1,200, more with every effect, although nothing on the screen shows where an effect is. The phone gets warm and the screen has less time for touches.
   - Confirmed: a run of the real service counts 3,000 messages in a minute with three looping effects. show-session.ts and ShowVisualModule drop every PROGRESS that is not the song's. iPhone code read, not run: the same rule.
   - Changed: ShowAudioService.kt (isPlaceShown) and ios/ResumePoint.swift (placeIsShown) with its use in ios/ShowAudioModule.swift: only the song and an audition in the editor tell their place. The start and the end of an effect are told as before, and so is everything in the cue stack of older shows.
   - Check: native :: PASS service run: looping effects under a song tell nothing the screen does not show; tests/architecture/iphone-place.test.ts :: is told for the song, not for every effect beside it

43. **A rehearsal read a whole song again at every return to it**
   - Seen: with its seek tools open, a rehearsal goes back and forth between two songs. At every return the wave is gone, the page says it is loading, and the phone reads the whole recording again for some seconds.
   - Confirmed: the page asks for the wave of the song that plays each time the song changes, and every ask decoded the file from start to end; the test counts one reading for each ask on the old code.
   - Changed: modules/show-audio/index.ts keeps the waves of the last 40 songs. A recording is stored under a name made of its own checksum, so its wave cannot change; a failed reading is not kept, so Retry reads again.
   - Check: tests/platform/native-audio-wrapper-regressions.test.ts :: is read once, however often a rehearsal comes back to the song

## Remotes and voice (33)

44. **Heard words vanish the moment they start something**
   - Seen: Open Voice, choose Transcript, say a phrase that has a rule. The words flash and are replaced by "No recognized phrases yet", so the words that worked can never be read or turned into a new rule.
   - Confirmed: The new test failed on the old code: after the report of the started command the sentence was gone from the screen.
   - Changed: The last sentence stays until the next one is heard.
   - Check: src/ui/__tests__/voice-screen-edges.test.tsx :: words that were heard stay readable after the command they started is reported

45. **The speech download bar stays after the download ended**
   - Seen: Open Voice, start the speech download, press Cancel (or lose the internet, or let it finish). The bar stays on the screen at the last percentage as if the download still ran.
   - Confirmed: The new test failed on the old code for a cancelled and for a finished download: the bar was still there.
   - Changed: The bar goes away whenever the download ends, whatever way it ends.
   - Check: src/ui/__tests__/voice-screen-edges.test.tsx :: download progress takes the bar away once the download is cancelled

46. **Arming voice shows nothing and a second tap reports an error**
   - Seen: Open Voice and press Arm. The phone first checks the 148 MB speech model, which takes a moment, and the button shows no sign of it. A second tap arms again and ends in an error message, although voice is running.
   - Confirmed: The new test failed on the old code: two taps armed twice (2 calls instead of 1) and the button stayed pressable.
   - Changed: The button shows that it is working and takes no second press until voice is on or refused. Disarm stays available the whole time.
   - Check: src/ui/__tests__/voice-screen-edges.test.tsx :: arming voice starts once while the speech model is still being checked, however often the button is tapped

47. **Arm looks ready when no voice rule fits this playlist**
   - Seen: The only voice rule belongs to a song of another playlist (or plays one). Voice offers Arm as if everything were ready, checks the speech model, and then fails with a general error that does not name the reason.
   - Confirmed: The new test failed on the old code: Arm was enabled for a rule tied to, or playing, a song that is not in the chosen playlist. The prepared playlist drops such rules, and the phone refuses to listen without any.
   - Changed: Only rules this playlist can use count. Otherwise step 3 says that a rule is needed before you press.
   - Check: src/ui/__tests__/voice-screen-edges.test.tsx :: rules this playlist cannot use do not count as ready to arm: a rule for a song of another playlist

48. **Editing a voice rule moves it to the app's current language**
   - Seen: A Hebrew rule is edited while the app is in English, for example only to change its delay. Saving silently turns it into an English rule: back in Hebrew it no longer listens, and in English its Hebrew words are never heard.
   - Confirmed: The new test failed on the old code: a saved delay change turned the rule's language from Hebrew to English.
   - Changed: The rule keeps its language as long as one of its phrases stays. Replace every phrase and it takes the language on screen.
   - Check: src/ui/__tests__/voice-screen-edges.test.tsx :: editing a rule made in another language keeps the language its words are in

49. **Suggestions for the last phrase join the next voice rule**
   - Seen: Type "okay", ask for variants, save. The suggestion "ok" stays under the empty form, and also after Edit is pressed on another rule. One tap adds "ok" to that other rule, for example to the one that stops the show.
   - Confirmed: The new test failed on the old code: the suggestion was still offered after Save and after Edit.
   - Changed: Saving a rule or opening another one clears the suggestions.
   - Check: src/ui/__tests__/voice-screen-edges.test.tsx :: suggested phrases leave with the phrase they were suggested for

50. **Calibrating voice never says that a microphone is missing**
   - Seen: Press Calibrate with only the phone, or after refusing microphone access. The one answer is "Review your settings and try again", and trying again fails for ever. Nothing on the page says that voice needs an external microphone (it even said that it uses the one of the phone), or that access was refused.
   - Confirmed: The new test failed on the old code for both phones' answers: the reason was nowhere on the screen.
   - Changed: Step 2 now says what to do: connect an external microphone, or allow the microphone in the phone settings. In all ten languages.
   - Check: src/ui/__tests__/voice-screen-edges.test.tsx :: calibration that cannot start says what is missing: Connect an external microphone before calibration

51. **Cancelling the speech download answers with an error**
   - Seen: Open Voice, start the 148 MB speech download, press Cancel or go to another page. An error banner with Retry appears, on whatever page you went to, as if something had broken.
   - Confirmed: The new test failed on the old code: the cancelled download was reported as an ordinary failure, which the app shows with Retry.
   - Changed: Cancelling is reported as cancelling, so nothing is shown, as with every other cancelled task.
   - Check: tests/domain/voice-setup-edges.test.ts :: cancelling the speech download ends quietly, as every other cancelled task does

52. **A half-finished speech download keeps up to 148 MB for good**
   - Seen: The phone closes the app, or it is swiped away, while the speech model downloads. The unfinished file stays on the phone. It is not shown anywhere and only another download would replace it, so someone who gives up on voice loses the space that songs need.
   - Confirmed: The new test failed on the old code: opening Voice again left the 120 MB leftover in place.
   - Changed: Opening Voice removes a download that is no longer running. One that is still running is left alone.
   - Check: tests/domain/voice-setup-edges.test.ts :: a speech download cut short when the app was closed gives its space back when Voice is opened again

53. **Phrase suggestions glue all lines of a voice rule into one**
   - Seen: The form takes one phrase per line. Type "okay" and "lights" on two lines and ask for variants: it offers "okay lights" and "ok lights". A rule with those never fires, because nobody says both.
   - Confirmed: The new test failed on the old code: the suggestions were "okay lights" and "ok lights" instead of "ok".
   - Changed: Each line gets its own suggestions, and a phrase that is already there is not offered again.
   - Check: tests/domain/voice-setup-edges.test.ts :: suggested phrases are made for each line, never for all of them run together

54. **Japanese and Russian phrase suggestions are misspelled**
   - Seen: Ask for variants of ゴー or of давай. The app offers コー and даваи, which are other words or no words at all. Added to a rule they are never heard, or they answer to the wrong word.
   - Confirmed: The new test failed on the old code for four phrases, for example ゴー gave コー and стой gave стои.
   - Changed: Suggestions still drop accents and vowel points, and keep the marks that make a different letter.
   - Check: tests/domain/voice-setup-edges.test.ts :: suggested spellings without accents never turn ゴー into another word

55. **Learning a remote button sticks to the first press**
   - Seen: Learn panic, touch the wrong pedal first, then press the right one. The page keeps showing the first button, and Save stores it: panic sits on the wrong pedal. Some remotes also report a Play by themselves as they connect, and that takes the place of the button you press.
   - Confirmed: The new test failed on the old code: after Page Down and then Page Up the page still showed Page Down.
   - Changed: The page shows and saves the button pressed last.
   - Check: src/ui/__tests__/remote-setup-edges.test.tsx :: learns the button pressed last, so a wrong first press can simply be pressed over

56. **A Flic button without Bluetooth access gives no reason**
   - Seen: Bluetooth access was refused or taken away in the phone settings after Flic buttons had been paired and assigned. Remotes shows "Paired: 0. Ready: 0" and nothing else, as if the pairing were lost, and GO on the Flic does nothing.
   - Confirmed: The new test failed on the old code: with access missing and a Flic button assigned, the page gave no reason.
   - Changed: The page says that access has to be allowed in the phone settings. Before a first pairing, when the phone has not asked yet, it stays quiet.
   - Check: src/ui/__tests__/remote-setup-edges.test.tsx :: says that Bluetooth access was taken away when an assigned Flic button cannot connect

57. **Spoken words with vowel points or marks are never recognised on Android**
   - Seen: A rule for "شكرا لكم". The phone writes what it hears as "شكرًا لكم", with its small mark, and nothing happens. The same with a Hebrew phrase pasted from a script with niqqud: it can never fire.
   - Confirmed: The new check failed on the old Android code for the Arabic and the Hebrew phrase: no command was sent. Each mark was turned into a space, which cut the word in pieces. The iPhone code was read, not run: it already takes the marks out.
   - Changed: Marks are taken out of the word instead of cutting it.
   - Check: native :: spoken-stop ("spoken phrase: vowel points stay inside their word")

58. **A pasted phrase with hidden direction marks never fires**
   - Seen: Copy a Hebrew or Arabic phrase from WhatsApp or a document into a voice rule. Such text often carries invisible right-to-left marks. The rule looks right on the screen and never fires, on Android or iPhone.
   - Confirmed: The new check failed on the old Android code: "עצרו" with such a mark and "stop now" with another sent no command. iPhone code read, not run: its text kept the marks as well, and the check on that text failed too.
   - Changed: Both phones ignore marks that nobody can see or say.
   - Check: native :: spoken-stop ("spoken phrase: invisible direction marks in a pasted phrase"), and for iPhone tests/architecture/spoken-phrases.test.ts :: phrases on iPhone lose the invisible direction marks a pasted phrase can carry

59. **A Japanese phrase is missed when it is written with a pause**
   - Seen: The app runs in Japanese with a rule for さあ始めよう. The phone writes what it hears as さあ、始めよう。 and nothing happens. A phrase typed with a comma is missed just the same.
   - Confirmed: The new check failed on the old Android code: no command was sent. The comma became a space, and Japanese has no spaces. iPhone code read, not run: its text did the same, and the check on that text failed too.
   - Changed: In Japanese, commas, full stops and spaces no longer count.
   - Check: native :: spoken-stop ("spoken phrase: the pause written inside a Japanese phrase"), and for iPhone tests/architecture/spoken-phrases.test.ts :: phrases on iPhone are one run of letters in Japanese, which is written without spaces

60. **The music itself can fire the voice rule for "music"**
   - Seen: A rule says that "מוזיקה" (or "music", or "applause") starts the next song. While a song plays or the room claps, the speech model writes down what it hears as [מוזיקה], (applause) or ♪…♪, and the rule fires although nobody spoke. The show jumps to the next song.
   - Confirmed: The new check failed on the old Android code: "[מוזיקה]" sent GO. The brackets were dropped and only the word was compared. iPhone code read, not run: its text did the same, and the check on that text failed too.
   - Changed: Whatever the model puts in brackets, stars or between notes is a sound, not speech, and starts nothing. A command said beside it still works.
   - Check: native :: spoken-stop ("spoken phrase: sounds that are only described"), and for iPhone tests/architecture/spoken-phrases.test.ts :: phrases on iPhone are not started by sounds that are only described, as Android decides

61. **"Stop the music" does nothing when "stop" has its own rule**
   - Seen: Two rules: "stop" stops at once, "stop the music" fades out. Saying "stop the music" holds both phrases, so the app calls it unclear and does nothing. The longer phrase can never work, and the song plays on.
   - Confirmed: The new check failed on the old Android code: "Please stop the music" sent no command. iPhone code read, not run: its text refused in the same way, and the check on that text failed too.
   - Changed: When one phrase is part of the other, the longer one counts. Two separate wishes in one sentence still do nothing.
   - Check: native :: spoken-stop ("spoken phrase: a longer phrase that contains another rule's phrase"), and for iPhone tests/architecture/spoken-phrases.test.ts :: phrases on iPhone go to the longest phrase that was said, not to a refusal

62. **Two voice rules for the same action cancel each other**
   - Seen: One rule stops on "stop now", another stops on "that's enough". In the heat of the moment both are said in one breath: "stop now, that's enough". The app calls it unclear and the song plays on. Saving the same phrase twice silences it for good.
   - Confirmed: The new check failed on the old Android code: no stop was sent. iPhone code read, not run: its text counted rules instead of wishes, and the check on that text failed too.
   - Changed: Rules that ask for the same thing at the same time are one wish, and it is carried out once.
   - Check: native :: spoken-stop ("spoken phrase: two rules that want the same thing"), and for iPhone tests/architecture/spoken-phrases.test.ts :: phrases on iPhone of two rules that want the same thing are no riddle

63. **A spoken stop is ignored right after another spoken command**
   - Seen: Say "next one", hear that it is the wrong song, and say "stop now" at once. For two seconds after any spoken command every other one is thrown away, the stop and the fade-out too, and nothing tells you. The wrong song plays on.
   - Confirmed: The new check failed on the old Android code: a stop and a fade-out said within two seconds after GO sent no command. iPhone code read, not run: its text waited in the same way, and the check on that text failed too.
   - Changed: A stop or fade-out without a delay is always carried out at once. The two seconds still keep an echo of the same words from starting two songs.
   - Check: native :: spoken-stop ("spoken phrase: a stop right after another spoken command"), and for iPhone tests/architecture/spoken-phrases.test.ts :: phrases on iPhone that stop at once never wait for the pause between two commands

64. **A command said right after a sentence is thrown away**
   - Seen: "…so I asked her to think of a card." A breath, then "stop now". The phone still needs a moment to work out the first sentence, and whatever is said in that moment is dropped without a word. The stop, or the "next one", never happens.
   - Confirmed: The new check failed on the old Android code: a stop said while the sentence before was being worked out sent no command. iPhone code read, not run: its text dropped it in the same way, and the check on that text failed too.
   - Changed: The newest words wait for their turn. Only one phrase waits, so nothing piles up, and it still does nothing once the song it was meant for is over.
   - Check: native :: spoken-stop ("spoken phrase: words said while the last sentence is still being worked out"), and for iPhone tests/architecture/spoken-phrases.test.ts :: phrases on iPhone wait for their turn while the sentence before is still being worked out

65. **Phrases typed without accents or hamza are never heard on Android**
   - Seen: Most people type اوقف, musica or все. The phone writes أوقف, música or всё, and on Android the rule never fires. The same rule works in Spanish on an iPhone.
   - Confirmed: The new check failed on the old Android code for all three: no command was sent. iPhone code read, not run: it already ignored Latin and Russian accents. Whether it ignored the Arabic hamza could not be checked here, so it now takes the same plain step as Android.
   - Changed: Both phones compare words without accents, points and hamza. In Japanese, where such a mark makes another word, it still counts.
   - Check: native :: spoken-stop ("spoken phrase: letters typed without their accent or hamza"), and for iPhone tests/architecture/spoken-phrases.test.ts :: phrases on iPhone match without accents, points and hamza, except in Japanese, where they make another word

66. **Android says the microphone broke when voice was turned off**
   - Seen: Turn voice off, or let a phone call turn it off, and open Voice, Terminal. Instead of "Voice is disarmed" or "Voice disarmed after route or session interruption" it often says "Microphone/inference unavailable", so you look for a fault in a microphone that is fine.
   - Confirmed: The new check runs the app's own listening service with a stand-in microphone and failed on the old code: letting the microphone go ended its last read, and that was reported as a failure over the real reason. Android only.
   - Changed: Voice that is already off keeps the reason it was given.
   - Check: native :: voice-service ("listening: disarming keeps its own reason"), run with node tests/native/voice-service-source-regression.mjs --kotlin-lib=<the Kotlin library folder>

67. **Voice says it is on after the microphone was unplugged**
   - Seen: On Android, calibrate, unplug the headset or USB microphone, then arm voice. The page says that voice is running, and a moment later it is off again without a word. Step 2 keeps its tick, so nothing points to the microphone.
   - Confirmed: The new check failed on the old code: arming answered that voice was on with no external microphone connected. The iPhone code was read, not run: it already forgets the calibration when the microphone goes.
   - Changed: Arming checks that the microphone is still there. If not, it refuses at once and step 2 asks to calibrate again.
   - Check: native :: voice-service ("listening: arming without the microphone it was calibrated with"), run with node tests/native/voice-service-source-regression.mjs --kotlin-lib=<the Kotlin library folder>

68. **Android goes on listening through the phone after the microphone drops**
   - Seen: A USB or wired microphone is unplugged, or its cable fails, in the middle of the show. Android quietly moves the recording to the phone's own microphone, in a pocket or beside a speaker, while the screen still says that voice is on. It misses commands, or hears the song instead of you. (With a headset the sound output goes too, and the show already noticed that.)
   - Confirmed: The new check failed on the old code: with the microphone gone, voice stayed on for as long as the check waited. The iPhone code was read, not run: it already turns voice off when the microphone changes.
   - Changed: Voice turns itself off when the sound starts coming from another microphone, as on iPhone. The screen and the remote are not affected.
   - Check: native :: voice-service ("listening: a microphone unplugged in the middle of the show"), run with node tests/native/voice-service-source-regression.mjs --kotlin-lib=<the Kotlin library folder>

69. **The microphone stays on after the app is swiped away**
   - Seen: On Android, arm voice at home to try it, then swipe the app away. The microphone keeps recording and working out speech for hours, with a notification and an empty battery by the evening, although there is no show it could control.
   - Confirmed: The new check failed on the old code: after the app was closed, voice was still on and its service still ran. An iPhone ends the app itself.
   - Changed: Closing the app turns voice off when no show is ready. A show that is ready goes on without its screen, and so does its voice control.
   - Check: native :: voice-service ("listening: the app swiped away with no show"), run with node tests/native/voice-service-source-regression.mjs --kotlin-lib=<the Kotlin library folder>

70. **The remote service comes back alone after the phone closed the app**
   - Seen: On Android with a Flic button, the phone closes the app during or after a show. A moment later "Show controller active" is back in the notifications and the Bluetooth link to the button is held again, with no show and no app behind it: a press does nothing, and the batteries of phone and button run down.
   - Confirmed: The new check runs the app's own remote module with a stand-in phone and Flic, and failed on the old code: the service asked Android to be started again by itself (answer 1, not 2). Android only.
   - Changed: The service starts only with a show, as the sound service already does.
   - Check: native :: remote-service ("remote: a phone that closed the app does not bring the remote service back alone"), run with node tests/native/remote-service-source-regression.mjs --kotlin-lib=<the Kotlin library folder>

71. **A paired Flic stays dead on older Android without location access**
   - Seen: On Android 11 or older, pairing a Flic asks for location. Answer "Only this time" at home. At the venue the access is gone, and the app silently leaves the Flic unconnected: GO and panic on it do nothing, while the show arms as usual.
   - Confirmed: The new check failed on the old code: without location access the paired button was never connected. The Flic library's own notes say that location is needed only to look for new buttons, and Android's older Bluetooth access, given at install, is enough to connect. Android only; not tried on a phone.
   - Changed: A show that uses a Flic connects it without location access. Looking for a new button still asks. Android 12 and newer have their own Bluetooth question, and nothing changes there.
   - Check: native :: remote-service ("remote: a paired Flic reconnects without location access on older phones"), run with node tests/native/remote-service-source-regression.mjs --kotlin-lib=<the Kotlin library folder>

72. **A key assigned to panic cannot be typed on Android**
   - Seen: A small Bluetooth keyboard is the remote, with panic on B or on Space. Open Remotes once, or finish a show, then rename a song on the same keyboard: the letter B, or every space, is missing from the name.
   - Confirmed: The new check failed on the old code: with no show armed, the key was swallowed while a text field was being edited. The iPhone never takes keys away from the text.
   - Changed: With no show armed the key is an ordinary letter. During a show it is panic or stop at once, also in the middle of typing, exactly as before.
   - Check: native :: remote-service ("remote: the panic key can be typed while no show is armed"), run with node tests/native/remote-service-source-regression.mjs --kotlin-lib=<the Kotlin library folder>

73. **Two unnamed pedal buttons count as one on Android**
   - Seen: A programmable pedal or macro pad sends F13 to F24, keys for which most Android phones have no name. Teach the left one GO and the right one panic: the app says that this button already runs GO, and saving replaces it. The two can never do different things.
   - Confirmed: The new check failed on the old code: both buttons were reported as KEYCODE_UNKNOWN. iPhone names every key by its number and is not affected.
   - Changed: Such a button is told apart by the number the remote sends with it. One saved before this keeps working as it was until it is taught again.
   - Check: native :: remote-service ("remote: two buttons that Android has no name for"), run with node tests/native/remote-service-source-regression.mjs --kotlin-lib=<the Kotlin library folder>

74. **The remote stayed connected and awake after the show was over**
   - Seen: A show played with a Flic or pedal ends and the performer leaves the stage screen. On Android the "Show controller active" message stays, and with a Flic the app also holds the Bluetooth link, until the next show or until the app is closed.
   - Confirmed: The new test failed on the old code: leaving the show never told the remote to stop. Only the next show, or closing the whole app, did.
   - Changed: Leaving a show lets go of the remote, also when Fade out all ends it while it is getting ready again. A show that could not be left keeps it.
   - Check: src/ui/__tests__/live-notices.test.tsx :: lets go of the remote when the performer leaves the show

75. **The remote's notification was in English in every language**
   - Seen: A performer using the app in Hebrew (or any of the other nine languages) starts a show with a Flic button. Android shows an English notification about it for the whole show, beside the Hebrew one of the show itself.
   - Confirmed: The new check failed on the old code: with the app in Hebrew the notification still read "Show controller connection". The other three notifications of the app were already translated.
   - Changed: The notification uses the language chosen in the app, in all ten languages, and the translation check now covers it.
   - Check: native :: remote-service ("remote: the notification speaks the language of the app"), run with node tests/native/remote-service-source-regression.mjs --kotlin-lib=<the Kotlin library folder>

76. **Every sentence the microphone heard redrew the whole stage**
   - Seen: Voice is on during a show. The performer talks for ten minutes, and with every sentence the phone draws the complete stage again although nothing on it changes. It costs battery and can make a tap feel late.
   - Confirmed: Measured with the new test: 201 redraws of the whole screen for 200 sentences and one command on the old code.
   - Changed: 0 redraws. The stage is told only when voice goes on or off or its setup changes, at once. The Voice page still shows every word.
   - Check: src/ui/__tests__/heard-words.test.tsx :: leaves the stage still while the microphone only hears words, and shows at once that voice went off

## Playlist and song page (2)

77. **A song or show name with a $ sign was written wrong in messages**
   - Seen: A song called "Pay $$ now" or "Cash $& carry", or a show called "The {count} trick", is deleted, moved or saved. The message names something else: "Pay $ now", "Cash {name} carry" or "The 3 trick".
   - Confirmed: The new test failed on the old code for all four names; the sentence was filled in by a replacement that reads $ signs as commands, one word after the other.
   - Changed: The sentence is filled in once, and a name goes in letter by letter as it was typed.
   - Check: src/i18n/__tests__/names-in-sentences.test.tsx :: is written exactly as the performer wrote it: Pay $$ now

78. **Closing a song in a long playlist jumped back to the first song**
   - Seen: In a playlist of 60 songs, open song 41, change its volume and close it. The playlist stands at song 1 again, and the performer has to scroll all the way down for the next one, after every single song.
   - Confirmed: The new test failed on the old code: after closing the 41st song the list was drawn from its top, and that song was not even on the page.
   - Changed: The playlist opens again at the song that was just edited, also after stepping to it from another one. Sound effects, which stand below the songs, are not covered.
   - Check: src/ui/__tests__/back-to-the-song.test.tsx :: opens the playlist again where the song that was just edited stands, not at its top

## Music and downloads (4)

79. **One very long search result made the whole music search fail**
   - Seen: On Android the performer searches for "calm piano". Among the five results is a mix of ten hours. Instead of the other four, the app shows a general error, every time that search is tried.
   - Confirmed: The new test failed on the old code: the search gave an error as soon as one result was longer than two hours, the longest the app can download.
   - Changed: Recordings that are too long to download are left out, and the rest is offered.
   - Check: tests/storage/music-download-edges.test.ts :: still offers the songs that can be downloaded

80. **A Wi-Fi hiccup of a few seconds ended a song's download on iPhone**
   - Seen: On iPhone a song is downloading through the helper on the computer. The phone changes its Wi-Fi, or loses it for three seconds. The download is marked as failed at once, although the computer goes on and finishes it, and everything has to start again.
   - Confirmed: The new test failed on the old code: a single question without an answer, in a download of many minutes, ended it for good.
   - Changed: The phone keeps asking for up to 45 seconds. A helper that stays away is still reported.
   - Check: tests/storage/music-download-edges.test.ts :: goes on when the phone loses the network for a few seconds, and gives up when the helper stays away

81. **After 200 downloads no song could be downloaded any more**
   - Seen: A performer who has downloaded 200 songs over the years presses Download. "Another search or download is active. Wait for it or cancel it first", although nothing is running, and waiting never helps. Only deleting old entries one by one, each with a question, would.
   - Confirmed: The new test failed on the old code: with 200 songs in the list, both phones refuse the next one, also when all of them are in a playlist already.
   - Changed: The oldest entry that is no longer needed is forgotten by itself. The songs in the playlists stay, and a finished song that never reached a playlist is never thrown away; 200 of those would still give the old message.
   - Check: tests/storage/music-download-edges.test.ts :: makes room for the next song by forgetting the oldest one that is already in a playlist

82. **A download wrote the phone's storage at every step of its progress**
   - Seen: On Android a song is downloading in the background. The percentage moves many times a second, and each time the phone writes the complete list of all downloads to its storage again. It makes the download slower, and it warms and wears the phone.
   - Confirmed: Measured with the new check: 1,001 writes for one song with 1,000 lines of progress on the old code.
   - Changed: 2 writes. The list is written when a new step begins or something fails; the percentage is read from memory.
   - Check: native :: download-progress ("PASS download progress: written once for each step, not for every line"), run with node tests/native/download-progress-source-regression.mjs --kotlin-lib=<the Kotlin library folder>

## Settings and helpers (11)

83. **Smart editing never said that its key is missing or refused**
   - Seen: Open Smart editing without having added a key, or with a wrong one, with used-up credit or without internet, and send a request. Each time the page only says "Review your settings and try again", so the performer looks through the settings of the show for a mistake that is not there. The same on the page that generates music.
   - Confirmed: On the old code all four reasons end in that one general sentence; the new check stops at the first of them.
   - Changed: The page now says what it is: add a valid key, the provider's limit was reached, or the provider cannot be reached. The sentences are the ones Find music already used, in all ten languages.
   - Check: src/ui/__tests__/ai-helper-edges.test.tsx :: what the smart editing page says when a request fails names the reason: no key yet, a refused key, a used-up quota or no internet

84. **Crossfades made with Smart editing did nothing, or broke the wait**
   - Seen: Ask Smart editing to crossfade all songs. The provider answers with "crossfade on" for each of them and the page says that it is done, but every line between two songs still says that it waits for GO, and on stage nothing blends. The other way round is worse: ask it to turn the crossfades off, and each song now starts by itself right after the one before, instead of waiting for GO.
   - Confirmed: On the old code, that answer for three songs left "wait, wait"; turning real crossfades off left "plays straight after" twice.
   - Changed: The edit changes both songs of a pair together, as the line between two songs does: with a crossfade the next song starts by itself, without it that song waits for GO. Songs set to play straight after each other stay so, and what the same request says about the next song still counts.
   - Check: tests/domain/ai-transitions.test.ts :: crossfades made with the smart editing page happen between the songs when they are turned on, and wait for GO again when they are turned off

85. **Smart editing forgot the first answer when it asked a second time**
   - Seen: Write "make one song quieter". Smart editing asks which song, tap Finale; it asks how much, tap Half. That second tap sent only "make one song quieter" and "Half": the song was forgotten, and so was every question. The page asks the same thing again, and each round costs the performer's own credit.
   - Confirmed: On the old code the third request held the first sentence and "Half", without "Finale".
   - Changed: An answer now goes back together with everything said before it, the questions too.
   - Check: src/ui/__tests__/ai-helper-requests.test.tsx :: a question that smart editing asks back keeps the first answer when a second question follows

86. **Retry on an AI request could not be cancelled, and ran unseen**
   - Seen: The internet drops while Smart editing works, or while music is being generated. Press Retry in the notice. The page looks idle: no progress, no Cancel key, and leaving the page does not stop it either. The Send key is open too, so one more tap starts a second paid request beside the first.
   - Confirmed: On the old code, after Retry the Send and the Generate key were both open and there was no Cancel, while the request was running.
   - Changed: A retried request is like any other: the page shows that it works, Cancel and leaving the page stop it, and no second one can start beside it.
   - Check: src/ui/__tests__/ai-helper-requests.test.tsx :: Retry after a request that failed on the way can be cancelled on smart editing, and does not start beside a new request

87. **Retry made and charged every finished cover once more**
   - Seen: Let the app make the missing covers of ten songs. After seven the internet drops and a notice offers Retry. Retry began again at the first song: the seven covers that were already in the playlist were made a second time, and paid a second time from the performer's own credit at the provider.
   - Confirmed: With three songs and a failure at the third, the old code asked the provider for six pictures instead of four.
   - Changed: Retry goes on with the covers that are still missing.
   - Check: src/ui/__tests__/ai-helper-requests.test.tsx :: Retry after a request that failed on the way makes only the covers that are still missing, and does not pay again for the finished ones

88. **Every change to a song read all deleted shows again**
   - Seen: Delete a few long shows, then work on a playlist: move songs, trim, rename. The shows page stays alive underneath, and at every single change it read each deleted show completely from the phone's storage, only to keep a list of names nobody was looking at. Deleted shows are never cleared, so every one made each later tap a little slower.
   - Confirmed: Ten changes to a playlist led to ten more full readings of all deleted shows on the old code (11 in total).
   - Changed: They are read once, and again only when a show is deleted, brought back or added: 1 reading instead of 11.
   - Check: src/ui/__tests__/library-reads.test.tsx :: reads the deleted shows when one comes or goes, not at every change in a playlist

89. **Every letter typed in a song search worked through all names again**
   - Seen: Open the search in a playlist of 500 songs, or on the Songs page in the middle of a show, and type. At every letter the phone cleaned up the name and notes of all 500 songs once more (accents, quotes, vowel points), and the typed word 500 times too, so the letters came slower the longer the playlist was. The same work ran again whenever the page was drawn with the search open.
   - Confirmed: Typing the five letters of "magic" with 500 songs took 5,000 of these steps on the old code.
   - Changed: Each name is prepared once and the typed word once per letter: 505 steps for the same five letters. What the search finds is the same.
   - Check: src/ui/__tests__/search-work.test.ts :: typing in the search prepares each song name once, not again at every letter

90. **Opening a song's menu first drew every song on the page again**
   - Seen: In a long playlist tap the three dots of a song, close the sheet, or open the search. Before anything appeared, every song the list held was drawn again, though none of them had changed. The same happened at every press of a connected remote, and when a song you listen to there starts or stops. On a slower phone each of these taps hangs for a moment.
   - Confirmed: In the new check every song that was drawn is drawn again at each of those steps on the old code (7 of 7, expected 0). In the preview with 300 songs, slowed down six times like a cheap phone, the menu took 460 to 684 ms to open.
   - Changed: A song is drawn again only when something it shows has changed: 0 of 7, and 91 to 250 ms for the same menu.
   - Check: src/ui/__tests__/playlist-redraws.test.tsx :: opening a menu, a search or a notice does not draw the songs of a long playlist again

91. **In Hebrew, "04 Closer (Remix)" was shown as "Closer (Remix) 04"**
   - Seen: Use the app in Hebrew or Arabic with songs that have Latin names, and add or delete one. The notice says "Closer (Remix) 04" with the number at the wrong end, and a name with a closing bracket or an exclamation mark at the edge of the sentence loses it to the other side. The same in the title of the choice between two songs and in the playlist line of a show. In the song list itself the names were right.
   - Confirmed: In a picture of the Hebrew preview on the old code the number stood behind the name; the new check finds the name without protection in the sentence.
   - Changed: A name of a song, playlist or show keeps its own order inside every Hebrew and Arabic sentence. The picture now reads "04 Closer (Remix)". One older check that spelled out such a sentence was brought in line.
   - Check: src/i18n/__tests__/names-right-to-left.test.tsx :: a numbered or Latin song name keeps its order inside a Hebrew or Arabic sentence

92. **The help search said "nothing found" for words on the same page**
   - Seen: Open Performance help and search for "speech model", or for "charges" to see who pays for a cancelled request. The answer is "No matching help topics", although the page itself explains both under Optional tools. That last topic was never searched: it vanished when nothing else matched, and it stood under every other result, also when it had nothing to do with the word.
   - Confirmed: On the old code "speech model" ended in "No matching help topics", with the explanation on the same page.
   - Changed: Optional tools is searched like every other topic: it appears when it holds the word, already open, and only then.
   - Check: src/ui/__tests__/help-search.test.tsx :: the help search finds every topic that is on the page, and shows no topic without the word

93. **The iPhone app could not be built at all**
   - Seen: Whoever builds the app for an iPhone never gets one: the build stops, first in the voice part, then in the remote and the store part. So far the iPhone code had only been read, never built.
   - Confirmed: The first real build, on a Mac at GitHub with Xcode 26.6, failed: one header of the speech engine was not found, five calls gave Expo a value that it no longer takes, one call had an old name, another name was claimed by two of Apple's libraries, the compiler gave up on one long line, and the finished speech engine lay in a folder that is never linked.
   - Changed: All six are put right, and the app is built to the end. Nothing that it does is different.
   - Check: tests/architecture/iphone-build.test.ts :: the iPhone build knows both folders in which the speech engine is described

## Saving and files (25)

94. **Every song goes missing on iPhone after an app update**
   - Seen: Update the app on an iPhone (or move the app to other storage on Android): iOS gives the app's folder a new address, and every song, cover and older version still points at the old one, so nothing can be armed and adding the same file again is refused.
   - Confirmed: On the old code the test moves the library folder the way an update does and reopens it: the song's address leads to no file. iPhone code read, not run.
   - Changed: Every song, cover, older version and deleted show is read under the folder the app has today. The files themselves were never lost.
   - Check: tests/storage/moved-library.test.ts :: finds every song after an app update gave the library folder a new address

95. **A song deleted long ago can stop every backup**
   - Seen: Delete a song from a show, then make a backup. The deleted song's file still goes into the ZIP, and if that file is missing or damaged the whole backup is refused, with no song in the show to repair.
   - Confirmed: On the old code the test deletes a song, loses its file and backs up: 'Media changed or is missing; backup was not created'. With the file present it was packed too (2 files for 1 song).
   - Changed: A backup holds the songs, covers and pictures that the shows still use. The show's own version history keeps the old ones on the phone. The fixture of one older test now attaches its picture, because only attached pictures are packed.
   - Check: tests/storage/backup-edges.test.ts :: what a backup holds leaves out songs that were deleted from their show, also when their file is gone

96. **A backup made after midnight is named after the day before**
   - Seen: Finish a late show in Israel and back up at 00:30: the file is called Show-Control- with yesterday's date (until 02:00 or 03:00 every night, and all evening in America with tomorrow's date), so the newest backup looks older than it is.
   - Confirmed: On the old code a backup at 00:30 on 24 December, Tel Aviv time, is named 2026-12-23.
   - Changed: The file name carries the date on the phone's own clock.
   - Check: tests/storage/backup-edges.test.ts :: what a backup holds is named after the day on the performer's own clock, also just after midnight

97. **Every backup ever made stays hidden on the phone and fills it**
   - Seen: Back up a 2 GB library before each show: every ZIP stays in the app's private folder, where nothing can open, share or delete it after the app is closed. After ten shows 20 GB are gone and songs can no longer be added.
   - Confirmed: On the old code five backups leave five ZIP files in the app's folder; now two.
   - Changed: A new backup first removes the older ones and keeps the last one before it, in case it is still being sent. ZIPs that were shared or saved elsewhere are not touched.
   - Check: tests/storage/backup-edges.test.ts :: room on the phone keeps the newest backup and the one before it, not every backup ever made

98. **A cancelled restore leaves all its songs on the phone unseen**
   - Seen: Restore a big backup and cancel near the end, or run out of room while a song is being saved: the songs already copied in stay in the app's folder though no show has them. Gigabytes are gone, nothing in the app shows or removes them, and the next try has even less room.
   - Confirmed: On the old code a restore cancelled at its last step leaves both of its songs in the empty library's media folder, and an import whose save fails leaves its song.
   - Changed: A restore or import that fails or is cancelled removes the files it had added. A file that any saved show, deleted show or another running import uses is never touched, and if that cannot be checked the file stays.
   - Check: tests/storage/backup-edges.test.ts :: room on the phone leaves no copied song behind when a restore is cancelled or a song cannot be saved

99. **A library too big to back up is refused only after minutes**
   - Seen: Back up a library of long WAV files that together pass 4 GB: the app reads and checks every song first, several minutes on a phone, and only then says that it cannot be done.
   - Confirmed: On the old code a 4.5 GB library has all 5 of its songs read before the refusal; now none.
   - Changed: The size, the number of files and the show data are checked before the first song is read.
   - Check: tests/storage/backup-edges.test.ts :: very large libraries says at once that a library is too big for one backup, before reading a single song

100. **One very long recording makes every backup impossible**
   - Seen: Add a three-hour WAV (1.9 GB), which the app accepts and plays. From then on the whole library cannot be backed up, and the message says that the backup is invalid.
   - Confirmed: On the old code a library with one 1.9 GB song is refused with 'Backup file exceeds the size limit' although the archive has room for 4 GB.
   - Changed: One song may fill the whole 4 GB that a backup can hold, both when saving and when restoring. An older test that a file above the limit is refused now uses the new limit.
   - Check: tests/storage/backup-edges.test.ts :: very large libraries backs up a library that holds one three-hour recording

101. **A library of more than 500 songs can never be backed up**
   - Seen: Keep more than 500 different songs, covers and pictures on the phone (the included music collection plus your own): every backup is refused, however small the files are, so the library cannot be moved to a new phone.
   - Confirmed: On the old code a library of 600 tiny songs is refused with 'Backup has too many files'.
   - Changed: A backup may hold 5,000 files; the limit of 4 GB stays. What an interrupted restore of such a library leaves behind is recognised and cleaned as before.
   - Check: tests/storage/backup-edges.test.ts :: very large libraries backs up a library of more than 500 songs

102. **An interrupted restore blocks the next try for a whole day**
   - Seen: The phone dies or the app is swiped away during a 3 GB restore. Open it and try again: the half-restored copies, up to twice the size of the backup, stay for 24 hours, so the second try says that there is not enough free storage.
   - Confirmed: On the old code a restore folder left five minutes ago is still there after the app opens again.
   - Changed: Temporary files that an earlier run of the app left behind are removed as soon as it opens. Files of the current run, and anything the app does not recognise, are left alone as before.
   - Check: tests/storage/backup-edges.test.ts :: after the app was closed in the middle of a restore frees the half-restored files the next time the app opens, not a day later

103. **Every song added is kept twice and fills the phone**
   - Seen: Add 200 songs of 50 MB with the file picker: the picker makes its own copy of each one, and the app never removes it, so 10 GB of songs take 20 GB until the phone runs low and clears it. A restored backup leaves a copy of the whole ZIP the same way.
   - Confirmed: On the old code all 3 picked files are still in the picker's folder after 2 of them were added.
   - Changed: The picker's copy goes as soon as the song, picture or backup is safely in the library. A file that failed stays so that Retry works, and what earlier runs of the app left is cleared when it opens.
   - Check: tests/storage/backup-edges.test.ts :: the copies the file picker makes are gone once the song, or the restored backup, is in the library, and stay while a file waits for Retry

104. **Every small change in a long show saves all its songs again**
   - Seen: In a playlist of 200 songs change the loudness of one, move one or rename the show: the phone writes a record for each of the 200 songs again, one after the other, before the change is saved. Adding 200 songs wrote 20,100 of them.
   - Confirmed: Counted on the old code: 200 song records written for one loudness change in a 200-song show; now 0, and 1 when a song is added.
   - Changed: Only records of songs that are new or different are written.
   - Check: tests/storage/storage-work.test.ts :: does not write every song again when one song of a long playlist changes

105. **Adding a long recording reads the whole file four times**
   - Seen: Add a one-hour WAV (600 MB), or restore a backup full of them: after the copying, the phone reads the whole file four times over to check it, so the wait is about twice what it has to be.
   - Confirmed: Counted on the old code: 4 full reads for one new song; now 2, one of the file as it arrived and one of the copy that is kept.
   - Changed: A check that was already made of the same private file is remembered, and a finished copy is not read again only because it got its final name. Both copies are still compared, so a damaged one is refused as before.
   - Check: tests/storage/storage-work.test.ts :: reads a new song twice to be sure of it, not four times

106. **A tap while the phone is still saving is refused as 'busy'**
   - Seen: While songs are being added or a backup restored, change the phone's text size or language: Android builds the screen again and the old one is still saving. Rename a show, pick a playlist or add a song in the new screen in that moment and it is refused at once because the library is busy.
   - Confirmed: On the old code, with another save holding the library for 0.15 s, renaming a show fails immediately with 'database is locked'. Only settings knew how to wait. The project's own phone tests of 16 October saw the same lock after a text size change.
   - Changed: Every save waits up to a second for the one before it, as opening the library and changing settings already did.
   - Check: tests/storage/library-saves.test.ts :: saves a change while the screen before it is still saving, instead of refusing it

107. **Songs still being added vanish when the show is changed meanwhile**
   - Seen: Add 100 songs, change the phone's text size while they are being added (Android builds the screen again, the import goes on behind it) and rename the show in the new screen: the show is saved from the new screen's older copy, and songs added since then are gone from the playlist. The next song added then undoes the rename.
   - Confirmed: On the old code two screens over one library: after one adds a song and the other renames the show, only the last save survives (the name is back to 'Mind Show').
   - Changed: Before every change the app checks whether another screen saved something newer and builds the change on that. In the moment of saving it checks once more; a change made on an old copy is refused instead of overwriting the newer show.
   - Check: tests/storage/library-saves.test.ts :: keeps songs that the screen before it was still adding when the show is changed in the new screen

108. **On a full phone the app tries to save ten times a second in a show**
   - Seen: Perform with the phone's storage full: keeping the place in the song fails, and from then on the app tries again at every step of the song clock, ten failed writes a second for the whole show, on the same thread that answers GO.
   - Confirmed: Counted on the old code: 100 attempts in 10 seconds of a song; now 10.
   - Changed: A failed save waits a second like a good one, then tries again, so the place is kept as soon as there is room. A new song is still saved at once.
   - Check: tests/storage/notes-on-a-full-phone.test.ts :: tries to keep the place once a second on a full phone, not at every step of the clock

109. **After a clock change the last version hides below older ones**
   - Seen: The phone's clock runs fast (set by hand abroad, or a wrong network time) and is then put right. Until that wrong time has passed, every new change is listed below the older ones in the show's versions and in the assistant's history, so 'the last version' is the wrong one to restore.
   - Confirmed: On the old code, after 25 changes with the clock three hours ahead, a change made after the correction is not first in the history; it is on the second page.
   - Changed: Versions are listed in the order they were saved. The times beside them are shown as before.
   - Check: tests/storage/library-saves.test.ts :: lists the last change first in the version history after the phone clock was put right

110. **Cancelling an import is reported as something that went wrong**
   - Seen: Add ten songs and press Cancel after the third: the app stops as asked, then shows the warning 'Review your settings and try again' with a Retry button, as if the songs had failed.
   - Confirmed: On the old code the cancelled import ends as an ordinary error ('Import cancelled.') and stays behind as the library's error, which the app puts on the screen; a cancelled backup already ended quietly.
   - Changed: A cancelled import ends quietly. The songs added before Cancel stay in the playlist.
   - Check: tests/storage/library-saves.test.ts :: does not report an import that the performer cancelled as an error

111. **A song file called prototype.mp3 cannot be added**
   - Seen: Add 'prototype.mp3' (or name a song, playlist, show or spoken phrase 'prototype' or 'constructor'): the file is copied, then the save is refused as an invalid show, every time.
   - Confirmed: On the old code adding prototype.mp3 fails with 'Local show document is invalid'.
   - Changed: Those words are refused only where the app uses them as keys inside a saved show, never as a name that somebody typed or a file has.
   - Check: tests/storage/odd-names.test.ts :: adds a song called prototype, and lets a show or playlist be called constructor

112. **A short sound effect is added almost silent**
   - Seen: Add a 0.2 second ding or hit: it gets the soft start (0.8 s) and end (1.8 s) meant for music, so it is over before it has faded in, and nothing says why.
   - Confirmed: Worked out with the fade rule both players use: a 0.2 s sound reaches 15% of its volume on the old code, at its very end, and a 0.6 s sound 77%; now 100% from the start. Not listened to on a phone.
   - Changed: A sound that is shorter than its own fades starts at once and only its last tenth fades out; a short sound that loops gets that short fade-out too. Songs keep the soft start and end.
   - Check: tests/storage/short-sounds.test.ts :: adds a sound effect of 200 ms at full volume, not lost in the fades of a song

113. **Songs numbered with Arabic digits join in the wrong order**
   - Seen: Name your files ١, ٢ … ١٠ on an Arabic phone and add them together: song ten lands second, before song two, and the playlist shows each number twice because it does not see ٠١ as the file's number.
   - Confirmed: On the old code ٠١, ٢ and ١٠ are added in the order ٠١, ١٠, ٢.
   - Changed: Arabic and Persian digits count as digits when files are put in order and when the playlist leaves out a number it already shows. The saved names do not change.
   - Check: tests/storage/odd-names.test.ts :: puts songs numbered with Arabic digits in order, and shows their number once

114. **Hebrew file names with a hidden mark join in the wrong order**
   - Seen: Hebrew and Arabic names copied from a document or a message often start with an invisible direction mark. Add such files together: '10' lands before '2', the playlist shows the number twice, a file with nothing but marks gives a song with an empty name, and a line break in a name breaks the row.
   - Confirmed: On the old code files 1 and 10 with a mark and 2 without are added in the order 1, 10, 2, and a name made only of marks is saved as it is.
   - Changed: Marks that cannot be seen no longer count when files are put in order or numbers are read. A new song's name leaves them out at both ends, turns a line break into a space and is 'Audio' when nothing visible is left. Marks in the middle of a name stay.
   - Check: tests/storage/odd-names.test.ts :: ignores the invisible direction marks that Hebrew file names carry

115. **Two copies of a show or song get the same name**
   - Seen: Duplicate a show for tonight and again for tomorrow (or a playlist, or a song): both copies are called 'Mind Show · Duplicate'. In the list they cannot be told apart, so the wrong one is edited, played or deleted.
   - Confirmed: On the old code three copies of a show, of a playlist and of a song all have one and the same name.
   - Changed: The second copy gets a 2 behind its name, the third a 3.
   - Check: tests/storage/odd-names.test.ts :: gives a second copy of a show, playlist or song a name of its own

116. **A copied song or playlist gets an English word in its name**
   - Seen: Use the app in Hebrew (or any other language but English) and duplicate a playlist or a song: the copy is called 'פתיחה copy'. The English word is saved in the show, shown on the stage screen and read out by the screen reader.
   - Confirmed: On the old code the copy of Walk-in is called 'Walk-in copy' with the app in Hebrew.
   - Changed: The word for a copy is in the app's language: 'Walk-in עותק'. Names that are already saved stay.
   - Check: tests/storage/odd-names.test.ts :: names a copy in the language of the app

117. **On a full phone a refused change does not say that it is full**
   - Seen: With the phone's storage full, rename a show or change a song's volume: nothing is saved, and the app says 'Review your settings and try again' instead of 'free some storage', so the performer looks for a mistake that is not there.
   - Confirmed: Tried on a really full disk (a 700 KB test volume): SQLite refuses with 'database or disk is full' and ends the save by itself, so the step after it fails with 'cannot rollback', and only that reaches the app. On the old code the test gets the general advice.
   - Changed: The app recognises both messages and shows the low storage warning. The change can be saved as soon as there is room.
   - Check: tests/storage/library-saves.test.ts :: says that the phone is full when a change cannot be saved for lack of room

118. **The phone forgets every rehearsed show if it stops while saving**
   - Seen: Answer 'rehearsed on this phone' and lose power, or have the app closed by the phone, in the instant the answer is saved: the old list is already gone and the new one is not in place, so every show of the library asks again before it can be made ready. Rare, but it is all shows at once.
   - Confirmed: On the old code, stopping between the two steps of the save leaves both shows as never rehearsed. Android and iPhone file code read: both remove the old file before the new one gets its name.
   - Changed: The complete new list that is still waiting for its name is read. The place kept in a running show already worked this way.
   - Check: tests/storage/rehearsed-file.test.ts :: still knows every rehearsed show when the phone switches off while the answer is saved

## Also changed, not counted

- **Fade out all never ended when the sound output hung** Only a hand-made fault in the test output brought it about. What changed: ShowAudioService.kt: a fade that ends a song gets its own time and two seconds more, counted only while the show is not paused; then the song is taken away and the show goes on. The cue stack of older shows is as before.

- **An app update on a nearly full phone fills it completely** This version changes the library without such a copy, so it can only happen again with a later change. What changed: The app first checks that there is room for the whole library, says 'low storage' when there is not, and removes a copy that was not finished. A finished safety copy is kept as before.

- **A failed speech download talks about a damaged backup** The wrong words belong to the shared error texts, and the exact path to them on a phone was not shown. What changed: Every failed speech download asks to check the internet connection and retry. A full phone still says that space is low.

- **The whole stage was redrawn at every tick of a fade or delay** The same cause as the stage that was redrawn at every tick while a song plays. What changed: The stage is drawn again when the number of seconds changes, and when the wait is over: 10 redraws for 10 seconds.

- **The whole app was locked while one song was downloading** The same cause as the download that kept every key closed after the app was opened again. What changed: A download runs on beside everything else. It joins the playlist when it has arrived, and it waits by itself while a show is on.
