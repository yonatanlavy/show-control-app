# DESIGN.md · Show Control

How Show Control looks, moves and answers a touch. Read this before you change or add a screen.

- **This file** decides the look: color, type, space, shape, depth, motion, touch, components and their states.
- [docs/design-system.md](docs/design-system.md) decides what each screen must do and keep safe, and keeps the history of why. Where the two differ on looks, this file wins. Where they differ on safety, the safer one wins.
- [src/design/tokens.json](src/design/tokens.json) holds the values. The tables below are written from it by `pnpm run generate:tokens`, and `--check` fails when they differ. Screens never use a raw color, size, radius, font or duration.

## 1. The idea: house lights down

A performer opens this app at a kitchen table to arrange ten songs, and then again on a dark stage to press one button. The room is dark, the phone is at arm's length, and the performer is looking at an audience.

So the app is a dark room with **one light in it**.

1. **Light means press.** Each screen has at most one near-white key. It is the thing to do next. On stage it is GO. Nothing else on the screen is that bright.
2. **Color means something is happening.** The accent marks what is live or chosen. Red stops sound or deletes. Amber needs a look. Any other color comes from the songs' own covers.
3. **Size does the talking.** What matters is bigger and has space around it. Boxes, borders, tinted icon tiles and shouted capitals are not how we show importance.
4. **The next step is in view, the rest is one tap away.** A first-time user sees how to add songs and run them. Trims, curves, hits and remotes wait behind a named row.
5. **GO never waits.** No animation, sound of a tap, loading state or question sits between the press and the music.
6. **It works by feel.** On stage every control keeps its place in every state, language and song.

### What we studied

The level of craft was studied in three community-written design analyses from [awesome-design-md](https://github.com/VoltAgent/awesome-design-md) (MIT). We took ways of working, not anyone's identity: no logos, names, product pictures, layouts, brand colors or fonts.

| Studied | What it does well | What it became here |
| --- | --- | --- |
| Apple | One message at a time, one interactive color, tight semibold headlines, keys that sink a little under the finger | One light per screen, two font weights, the press |
| Bugatti | A black room where only size and space create importance | The Run screen: no boxes around the song, the time left in the largest type we have |
| Suno | A listening room where cover art brings the color and the main key is light | Neutral greys, a light main key, a drawn cover for every song |

## 2. Color

Three themes, all dark, share one structure. There is no light mode, because the screen must never light up a stage.

<!-- tokens:color -->
| Role | Dark Blue | Purple Night | Cobra | Use it for |
| --- | --- | --- | --- | --- |
| `canvas` | `#07080B` | `#0A0810` | `#060A09` | The dark room: every screen, bar and live readout sits on it |
| `surface` | `#111319` | `#15121E` | `#0E1513` | A group of controls or a field, one step up from the room |
| `surfaceRaised` | `#1A1D25` | `#1F1A2C` | `#16201D` | A group inside a group, a notice, the sheet’s own controls |
| `surfacePressed` | `#323743` | `#3A324D` | `#2D3C36` | A row or grey key while a finger is on it; the chosen segment |
| `control` | `#242832` | `#2A2439` | `#1F2B27` | Grey keys, segment tracks, unselected chips |
| `border` | `#363C49` | `#433A58` | `#33453E` | The unplayed part of a track |
| `borderSubtle` | `#1F232C` | `#251F33` | `#1A2622` | Hairlines between rows and above docked bars |
| `borderStrong` | `#6F7889` | `#7C7391` | `#6A7F77` | The outline of an empty check, radio or switch (3:1 or more) |
| `text` | `#F5F6F8` | same | same | Names, titles, key labels |
| `textMuted` | `#ABB2BF` | same | same | Explanations and secondary facts |
| `textSubtle` | `#8A92A1` | same | same | Placeholders, chevrons, inactive tabs. Never on a pressed fill |
| `accent` | `#7DB1FF` | `#C2A8FF` | `#86E0B6` | What is live or chosen: progress, the current song, a switch that is on, an automatic transition |
| `accentSurface` | `#13233F` | `#2B1F49` | `#12302A` | The fill behind something chosen |
| `accentInk` | `#08101E` | same | same | Ink on an accent fill |
| `go` | `#F4F5F7` | same | same | The one light: GO on stage, the main action everywhere else |
| `goPressed` | `#C6CAD2` | same | same | The light while a finger is on it |
| `goInk` | `#0B0D11` | same | same | Ink on the light |
| `warning` | `#F3BC55` | same | same | Needs a look before the show |
| `warningSurface` | `#2B2110` | same | same | Fill behind a warning |
| `danger` | `#FF7A72` | same | same | Stops sound or deletes |
| `dangerSurface` | `#3A1518` | same | same | Fill behind a stop or delete key |
| `success` | `#66D9A6` | same | same | Checked and ready |
| `successSurface` | `#0F2B21` | same | same | Fill behind a finished step |
| `overlay` | `#000000B8` | same | same | The room behind an open sheet |
| `blackout` | `#000000` | same | same | Stage blackout: true black, so an OLED screen gives off no light |
| `coverEdge` | `#FFFFFF1A` | same | same | The fine edge that lifts a dark cover off the dark room |
| `tagOrange` | `#F79A56` | same | same | The orange song tag |
<!-- /tokens:color -->

**Rules**

- One `go` fill in view at a time. If two actions compete, the second one is a grey key.
- The accent never asks for a press. A word in the accent color says "this is live" or "this is chosen", never "tap here".
- Color never carries a meaning alone. Pair it with a word, a mark or a position.
- `danger` is a red word on a dark red key. It is never the biggest or brightest thing, and it never sits right beside the light without 12 dp between them.
- Text contrast is at least 4.5:1 on the fill it sits on, and 7:1 for anything read on stage. Outlines that carry meaning are at least 3:1. `design-contrast.test.ts` checks the pairs in all three themes.
- Song tags keep their own fixed hues in every theme.

## 3. Type

**Geist** for Latin and Cyrillic, **Heebo** for Hebrew, the system font for Arabic and Japanese. All bundled fonts are under the SIL Open Font License. **Geist Mono** is only for technical details that someone may copy: diagnostics, ids and keys.

Two weights: 400 for sentences, 600 for names, headings and keys. There is no bold. If something needs more weight, it needs more size or more space.

<!-- tokens:type -->
| Tone | Size / line | Latin tracking | Use it for |
| --- | --- | --- | --- |
| `micro` | 12 / 16 | 0 | Tab labels |
| `caption` | 14 / 20 | 0 | Facts under a name, help |
| `body` | 16 / 24 | 0 | Sentences |
| `label` | 17 / 22 | -0.2 | Names in lists, keys, field groups |
| `heading` | 22 / 28 | -0.4 | Section and sheet headings |
| `title` | 28 / 34 | -0.7 | The song, playlist or show in front of you |
| `display` | 40 / 44 | -1.4 | Screen titles and the word GO |
| `time` | 34 / 40 | 0 | Paired clocks |
| `clockSmall` | 72 / 76 | -2.5 | Time left on a small phone |
| `clock` | 104 / 108 | -4 | Time left on stage |
<!-- /tokens:type -->

**Rules**

- One `display` line per screen: its title. On stage it is the word GO.
- Tracking tightens as Latin type grows. Hebrew, Arabic and Japanese are never tracked.
- Clocks use tabular figures in the text face, so digits never push each other around.
- Sentence case everywhere. The stage words GO, NEXT and NOW are the exception.
- A heading and its explanation sit 4 dp apart, and the pair sits 24 dp or more from what follows.
- Text grows with the phone's text size. Stage keys stop at 1.3×, the word GO at 1×, because their boxes cannot move. Names shrink to 0.72× at most and then end in "…", and their full text stays in the spoken label.

## 4. Space and layout

<!-- tokens:space -->
| Token | dp | Use it for |
| --- | --- | --- |
| `xxs` | 4 | Between a name and its detail |
| `xs` | 8 | Between an icon and its label; between paired keys |
| `sm` | 12 | Between controls in one group |
| `md` | 16 | Inside a group |
| `gutter` | 20 | Screen edge to content |
| `lg` | 24 | Between groups |
| `xl` | 32 | Above a section heading |
| `xxl` | 48 | Around an empty state |
| `xxxl` | 72 | Above a welcome |
<!-- /tokens:space -->

<!-- tokens:size -->
| Token | dp | Use it for |
| --- | --- | --- |
| `control` | 48 | Smallest touch target and ordinary key |
| `controlLarge` | 56 | Stage keys and the main action of a screen |
| `iconStroke` | 2 | Focus ring and mark outlines |
| `iconSmall` | 20 | Icon beside a label |
| `dot` | 8 | Status dot |
| `track` | 4 | Sliders and preparation progress |
| `trackStage` | 6 | Progress on stage |
| `iconTile` | 36 | Step numbers and the small brand mark |
| `coverStage` | 48 | Cover beside the song on stage |
| `coverRow` | 56 | Cover in a list |
| `coverMedium` | 80 | The same cover on a short or sideways screen |
| `coverLarge` | 120 | Cover beside a playlist or song title |
| `coverHero` | 200 | Cover band of the current show |
| `coverPoster` | 232 | Welcome art |
| `go` | 104 | GO |
| `goTall` | 128 | GO in simple mode, where fewer keys stand around it |
| `goCompact` | 96 | GO on a short or sideways screen |
| `contentMax` | 720 | Widest column on a tablet |
<!-- /tokens:size -->

- Content starts one `gutter` from the screen edge and never grows wider than `contentMax`.
- The playlist belongs to its songs: the show, the playlist and its facts share the height of one row with a cover (56), and search waits behind a key. At 412 × 915 at least four songs with their lines are in view, at 360 × 640 at least two and a half.
- Order on every preparation screen: title, what you are working on, the main action, the list, extras. Extras are closed rows at the end.
- **Lists sit straight on the dark room** with hairlines between rows. The hairline starts at the text, so covers read as one column.
- **A box is for a group of controls that change one thing.** Do not box a single sentence, a list, a title or another box.
- Anything you press is at least 48 × 48 dp, with 8 dp to the next one. A smaller mark keeps a 48 dp target around it.
- Small phones (360 dp): the same order and sizes. Two keys side by side stack when a label would break inside a word. Tablets and sideways: preparation keeps one centered column, Run uses two panes.

## 5. Shape

<!-- tokens:radius -->
| Token | dp | Use it for |
| --- | --- | --- |
| `sm` | 10 | Covers in lists, small insets |
| `md` | 14 | Fields, rows under a finger |
| `lg` | 20 | Groups and notices |
| `xl` | 28 | Keys up to 56 high (a full pill), sheets, the current show |
| `stage` | 36 | GO |
| `round` | 999 | Dots, round buttons, tracks |
<!-- /tokens:radius -->

Corners are concentric: something inside a 20 dp group with 12 dp of padding has corners of about 10. On iPhone, corners are continuous (`borderCurve`).

Keys are pills. A key whose label wraps to two lines keeps the 28 dp corner and becomes a soft rectangle.

## 6. Depth

Depth is tone, not shadow: `canvas`, `surface`, `surfaceRaised`, `control`, one step at a time. No drop shadows, outlines around cards, gradients or glass. An open sheet darkens the room behind it.

The only light and color inside a layout is a cover.

### Covers

Every song, playlist and show has one. If the user added artwork, it is that artwork. If not, the app picks one of twelve drawn covers from the name, always the same one for the same name. Each is a dark field with one soft light in it, original to this app and drawn by `scripts/generate-covers.mjs`. They carry no letters, because the name is already beside them.

## 7. Motion and touch

<!-- tokens:motion -->
| Token | ms | Use it for |
| --- | --- | --- |
| `instant` | 0 | Everything on Run and Recovery, and everywhere with reduced motion |
| `micro` | 90 | A key answering a finger |
| `short` | 160 | A key let go, a section opening, a page fading in |
| `exit` | 200 | A sheet leaving |
| `sheet` | 320 | A sheet arriving |
<!-- /tokens:motion -->

**What answers a finger**

| You touch | It answers | With |
| --- | --- | --- |
| A key | sinks to 0.97 and back | a tick when it changes a choice |
| A list row | fills with `surfacePressed` behind it | nothing |
| A song, held for a moment | comes along with the finger, in the same fill, and carries its new number | a tick when it lifts |
| GO, Back, fade, any stage key | changes fill at once, never moves | a firm tap, after the command is sent |
| A switch, segment or chip | the new state at once | a tick |

**What moves**

- A sheet rises over 320 ms on a curve that starts fast and settles (`0.2, 0.8, 0.2, 1`), and the room darkens with it. It can be used from the first frame. It leaves in 200 ms, by its close button, the dark area, Back or a pull down on its handle.
- A section opens at its full height and its content fades in over 160 ms, so nothing slides away from under a finger.
- A notice rises 8 dp and fades in over 160 ms.
- Songs step aside in 160 ms for the one that is carried. The lines between songs are gone while one is in the air, because what follows what is not decided yet.
- A preparation page fades in. Tabs switch at once.
- **Run and Recovery do not move.** The only thing that changes by itself is the clock and its line.
- With reduced motion, everything appears at once. Nothing is explained by movement alone.

Haptics follow the phone's own setting and always come after the action, never before it.

## 8. Components

Use these. If a screen needs something they cannot do, extend the component, not the screen. All live in `src/ui`.

| Need | Use | File |
| --- | --- | --- |
| Page with title, bars and notices | `AppShell`, `SectionHeader`, `BackLink` | primitives |
| Main action of a screen | `Button variant="primary"`, or `PrimaryAction` with an icon | primitives, studio-components |
| Any other action | `Button` (grey key), `variant="ghost"` (words only), `variant="danger"` | primitives |
| Two equal actions | `ActionPair` | primitives |
| An action that is only a mark | `IconButton`, always with a spoken label | primitives |
| A list of songs or shows | `CollectionViewport` with `CollectionRow` | CollectionViewport, workflow-components |
| Something to open | `TaskRow` | primitives |
| Extras that stay closed | `Disclosure` | primitives |
| A group of controls | `SectionCard`, `Surface` | primitives |
| Choose one of two to four | `Segments` | primitives |
| Choose from many | `ChoiceChip` | primitives |
| A number to tune | `ValueSlider` | primitives |
| Something to say | `StatusBanner` | primitives |
| A fact about state | `Badge` | primitives |
| A focused choice or form | `WorkflowDialog` | workflow-components |
| Nothing here yet | `EmptyState` | studio-components |
| Which show or playlist this is about | `ScreenIdentity` | studio-components |
| Time left in a song | `SongClock` | CueDeck |
| Short work under way | `QuietProgress` | primitives |
| What happens between two songs | `TransitionGap`, `TransitionPicker` | SongTransition |
| Songs that are one song: their joins, their places | `MixEditor`, `MixTimeline`, `PickMark` | mix-editor, MixTimeline |
| A song, playlist or show picture | `CoverTile` | primitives |
| Less on a screen, nothing gone | `useSimpleMode` | simple-mode |

### Keys

| Key | Fill | Ink | Height | Corner |
| --- | --- | --- | --- | --- |
| Main (`primary`) | `go` | `goInk` | 56 | pill |
| Grey (`secondary`) | `control` | `text` | 48 | pill |
| Words only (`ghost`) | none | `text` | 48 | pill |
| Stop or delete (`danger`) | `dangerSurface` | `danger` | 48 | pill |
| Stage tool (`tool`) | `surface` | `text` | 56 | pill |
| GO (`go`) | `go` | `goInk` | 104, 128 in simple mode, never under 96 | 36 |

States, the same for every key:

- **Pressed:** main and GO turn `goPressed`, grey keys turn `surfacePressed`. Ordinary keys also sink.
- **Focused** with a keyboard or switch: a 2 dp ring in `text`, 2 dp outside the key. Nothing shifts.
- **Unavailable:** an ordinary key fades to 0.42. An unavailable main key or GO becomes an empty grey key, not a washed-out white one, so the light is only ever on something you can press. The reason is written close by.
- **Working:** the label stays and gains "…". The key keeps its size.
- **Failed or done:** a mark and a word, then the ordinary label again.

### Rows

A song row is number, cover (56), name in `label`, facts in `caption`, and one round menu key. The whole row opens the song. The line below it says what happens before the next song and opens that choice, in 32 dp of list with a 48 dp target. Automatic transitions are in the accent color with a solid rail, because they will happen by themselves.

A song has one number. Where its place is shown, a file number that says the same is left out of the name (`songTitle`): "01 Walk-in" in place 1 reads "Walk-in". A number that differs from the place stays, and speech always gets the saved name.

In simple mode the whole row is the only key: number, cover, name, length, chevron. There is a line between two songs only where the next one starts by itself or a song loops, because waiting for GO is what every song does.

A held song can be carried to another place (`CollectionViewport` with `onMove`). The same move is in the song's menu and in its spoken actions, and it can be undone.

A row that opens something ends in a chevron. A row that is chosen ends in a check in the accent color. A row never has both.

A closed row says what it holds, so nobody has to open it to know ("The whole song, 1:00", "Hits, audience screen, voice, color"). It never hides a warning: what is wrong inside is said on the row.

### Groups, notices and badges

- A **group** is a `surface` with 20 dp corners and 16 dp inside. Its title is a `label`, with a plain icon at most, in `textMuted`. No tinted tile behind it.
- A **notice** says what happened, then what to do. Neutral and finished notices use the group fill, and only a warning has its own fill. Its mark (i, ✓, !) carries the tone.
- A **badge** is a dot and a word. It has no box. The dot's color is the state, and the word says it.

### Fields, switches and sliders

- A field is a filled 48 dp box (`surfaceRaised`) with a 14 dp corner and a fine `borderStrong` edge, because an empty box has to be found before it can be filled. Focus turns the edge to the accent, a mistake turns it red and adds a sentence. A search field is a pill with a magnifier and its own words, so it needs no edge.
- Numbers in a field, a clock or a list are Geist with figures of one width.
- A switch or check that is on uses the accent. Off is an empty outline in `borderStrong`.
- A waveform fills the width of its group. What was heard is `text`, what is still to come is the accent, and what was cut away is `border`. A fine accent outline marks the part the show will play.
- A slider has a 4 dp track, a 24 dp light thumb inside a 48 dp target, a minus and a plus, and its value in words beside its name.
- What a slider changes follows the finger at once, in the ear or on the page, and is saved once, when it has settled. A finger that scrolls past a slider changes nothing.
- What someone types saves itself when typing ends. Only a value that cannot be kept says so, at its own field, and only that asks before leaving.

### Sheets

A `surface` from the bottom edge, 28 dp top corners, a small handle, a `heading` and a close button. The choice made most often comes first. Deleting is last, alone and red. A sheet never opens over an armed show.

### Empty, loading and failed

- **Empty:** a cover-lit picture or nothing, one `heading`, one sentence at most, one main key. No box. Keys that need something to work on wait until there is something.
- **Loading:** the page keeps its shape. One quiet line with a small spinner says what is happening, and only once it has taken a moment, so an ordinary save never flickers. Anything over a few seconds shows real progress and a Cancel.
- **Failed:** say what did not happen and what is safe, in plain words, with the key that fixes it. Technical detail stays behind "Diagnostics".

### The bar at the bottom

Shows, Playlist, Run, More. The current one is `text`, the others `textSubtle`, with no pill behind them. A hairline separates the bar from the page. A screen's fixed keys sit directly above it. Simple mode has Shows, Playlist and More, because a show starts from its playlist.

## 9. The stage

Run is the reason for everything else. It has its own rules, and they win.

1. **Status line:** badges only. Quiet when all is well.
2. **The song:** cover, position in the show, and name at the top. The time left centered in the free space, readable from two meters. A 6 dp line shows where the song is. All of this sits straight on the dark room, with no box.
3. **What comes next:** the name, and what the end of this song will do. If it will happen by itself, that line is in the accent color.
4. **Back** and **Fade out all**, side by side, above GO.
5. **GO:** the one light, across the full width.
6. **Tools:** quiet keys below: Pause, Timer and Songs. Hits and Voice appear only in a show that uses them.

- The keys have fixed heights and sit at the bottom. The song and the clock take the room above them, and their own lines have fixed heights too. A long name, a warning or another language cannot move a key.
- The clock comes in three sizes: `clock`, `clockSmall` and `time`. `stageClock` picks the biggest one that fits whole, from the size of the screen alone, so it never changes size during a song.
- In the last ten seconds of a song that ends, the clock turns amber. Only its color changes. Loops, paused songs and sounds under twenty seconds stay white.
- The stopwatch is one slim row under the status. Opening it gives it a place of its own above the song, so it covers nothing. It can still be dragged by its time to another place.
- Nothing decorative: no covers as backdrops, meters, pulses or animated numbers.
- **GO acts as the finger lands**, once per touch. Every other key acts on release, and so does GO within 32 dp of the side edges, where the phone's own back swipe starts. A key that has just appeared or changed its meaning takes no touch for 400 ms: a finger that lands too early is asked again when it lifts.
- While Fade out all is at work, GO says which song is fading and which one waits. Fading never leaves the stage.
- Only the clock, its line and the countdown redraw while a song plays (`useSessionClock`). Everything else reads `session`, which changes when something happens.
- Names stand beside their number everywhere on stage ("05 Book test"), and in a playlist that numbers its files only the place in the show is said, also after a song was moved.
- The status line names the phone's output. Amber means look at it: the sound comes from the phone itself, or the phone does not say.
- Blackout paints true black and dims every key in its place. The song's name and its time left stay, at the same low light. Leaving takes a hold.
- One act has one name on every screen: Fade out all is red, Stop all is a quiet key beside it.
- Clocks and progress run left to right in every language.
- **Rehearsal is the same stage.** `StageKeys` lays out both, so Back, Fade out all, GO and Pause have one place each. Rehearsal puts −10 s and +10 s where Run has Touch guard and Blackout.
- **Songs** is the list during a show. A tap marks a song and changes nothing, one key gets it ready and returns to the stage. Stop all and Fade all never scroll. Ending a running show asks twice. After a call or a fault the same page is called Recovery and leads with the way back.

### The simple stage

The app opens in simple mode (`docs/simple-mode.md`). Its stage is the same room with fewer things in it, and the same rules hold.

- **One picture, one name, one clock, one light.** The cover is the size the free room allows (`stageCover`), the name and the clock sit under it in the middle, and GO grows to `goTall`. On a short or sideways screen the cover steps beside the name.
- **House lights:** the cover and the clock are at full light only while a song plays. Before GO, in a pause and after Fade out all they wait at `opacity.disabled` and in `textMuted`, so one look from the side tells whether the room should hear something. The change is immediate, with no fade.
- **Each fact is said once.** The next song is named on GO. Under the clock there is one line for what will happen by itself and one for a warning, in a place that is always kept.
- **More** opens four keys over the cover, which goes to half light under them. The name, the clock and every key stay where they are. End show turns that row into its question, with the way on under the finger and the way out on the other side.
- **The end** is three of the show's own covers and one light key.
- Neighbouring songs never wear the same drawn cover (`neighbourCovers`), so the picture changes when the song does.

## 10. Hebrew, Arabic and other languages

- Layout uses start and end, never left and right. Reading arrows mirror. Play, next, previous, clocks, waveforms and progress do not.
- A name the user typed keeps its own direction inside a sentence (`isolateName`).
- Design in English and Hebrew together. Then check German for length, Russian for width and Japanese for line height.
- Every visible or spoken word comes from the dictionaries, in all ten languages. Do not build sentences from pieces.

## 11. Do and don't

| Do | Don't |
| --- | --- |
| Give the main action the only light key | Put two light keys, or a light key and an accent key, in one view |
| Let names and covers fill a list | Put each row, or the whole list, in a box |
| Use a plain icon beside a label | Put icons in colored tiles |
| Say it once, near where it matters | Repeat the page title inside a card |
| Leave space empty | Fill space with badges, dividers or tips |
| Keep a disabled GO grey and in place | Hide, move or shrink a stage key |
| Write "Waits for GO" | Write "Autoplay: off" |
| Fade or appear | Bounce, spin, pulse, slide in from the side |

## 12. Building a new screen

1. Write the one thing the user came to do. That is the light key.
2. Start with `AppShell` and `SectionHeader`. Put the thing they are working on under it, with its cover.
3. Add the list or the controls. Put everything that most people will not touch in a `Disclosure`.
4. Write the empty, loading and failed states before the full one.
5. Add the words to all ten dictionaries and run `pnpm run check:translations`.
6. Look at it at 360 × 640 and 412 × 915, in English and Hebrew, in all three themes, at 1× and 1.6× text, with reduced motion, and with every key pressed, focused and unavailable.
7. Squint. You should see one light, and it should be the right one.

Pictures from a browser or an emulator show layout only. Brightness in a dark room, reach, haptics and the real feel of a press need a phone in a hand.
