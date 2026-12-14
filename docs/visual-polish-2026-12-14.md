# Visual and interaction polish, 14 December 2026

Goal: one calm, consistent visual language across every screen, without changing what the app does, how the native audio engine behaves, or where GO and panic sit.

## What changed

**Foundations**
- A drawn icon set (44 marks) replaces text glyphs. `assets/icons/icons.json` is the source; `pnpm run generate:icons` renders tintable PNGs at four densities and `src/ui/icon-assets.ts`. `node scripts/generate-icons.mjs --check` verifies them. No native dependency was added.
- New semantic tokens: `control`, themed pressed/border/control roles for Purple Night and Cobra, `micro`/`heading`/`clock` type sizes, Latin title tracking, and 8/12/16/24 radii.
- Cards are borderless and step one tone when nested. A disclosure inside a card is a row, not a box within a box.

**Screens**
- Shows: the current show leads with its artwork, then Open, Rehearse and Run. Search appears only when there is more than one show. Healthy background readiness is one quiet row; any warning or unknown keeps the full card and its repair.
- Builder: album-style playlist header, numbered artwork rows, Import and Find music in a fixed bar.
- Run: on tall screens remaining time is a 64-point readout. GO, panic, Recovery, Touch Guard and Blackout keep fixed positions in every state. An unavailable GO is an empty key rather than a faded live one.
- Recovery: silent selection, leaving, and Stop/Fade are separate groups. The button that returns to the armed show now says "Return to show" instead of "Show armed".
- Rehearsal: on a short landscape screen the four transport controls share one row so the song stays visible.
- Voice, Create music, Provider keys, Find music and Downloads lost duplicated headings and actions.
- Song colour tags show their colour and no longer change hue with the theme. Blue and Purple were previously identical in Purple Night.

**Interaction**
- Haptic confirmation for GO, panic, selection, tabs and switches. It is requested after the action, follows the system setting and never blocks a control.
- Sheets rise over 150 ms, and preparation subpages fade. Both are instant with reduced motion. Tabs, Run and Recovery have no transition.

**Language**
- German used both formal and informal address; it is now informal throughout. Two long German stage labels were shortened so they fit a 360-dp phone.

## Evidence

| Check | Result |
| --- | --- |
| Typecheck, lint, token and icon `--check` | Pass |
| Translation parity | Pass: 861 messages and native OS copy in ten languages |
| Full Jest suite, repository timeouts | 1,687 of 1,691 passed; 4 failed |
| Full Jest suite, 120 s test and 20 s `waitFor` timeouts | 1,691 of 1,691 passed |
| Final audit fix (Shows search with one show left) | One test added; typecheck, UI lint and the library, polish and controller suites pass |
| `expo-doctor` and a native build | Not run |

The machine was heavily loaded. Three of the four failures were 5-second timeouts and the fourth was a `waitFor` that did not settle in time. Rerunning those four suites alone gave three timeouts, partly in different tests. The same four suites on the starting commit gave five failures, in the same two files. The longer timeouts came from a temporary configuration outside the repository; the repository configuration is unchanged.

One existing assertion changed: the rehearsal song list now reads `0:10` instead of `0:10.000`.

**Browser preview only.** Screens were reviewed as React Native Web screenshots with stubbed native modules: the main and preparation screens, three themes, English, Hebrew, Arabic, German and Russian, phone, small phone, tablet and landscape, plus fault, paused, blackout, Touch Guard, empty and long-name states. Not every combination was viewed. This preview ignores `direction` on views, so rows that stay left-to-right in Hebrew and Arabic (clock captions, Recovery transport) could not be confirmed. Large text was not viewed.

**Physical device and emulator:** not run.

## Needs the owner

- **App icon.** `assets/app-icon.png` and the adaptive Android layers are provisional artwork, wired in `app.config.ts`. Approve or replace them before any store submission.
- **Device pass.** Haptics, transitions, the blurred artwork backdrop, native text fitting, VoiceOver/TalkBack order and dim-stage contrast need physical iOS and Android devices. Nothing in this record substitutes for the release gates in `AGENTS.md`.
