# Living Companion (since GizeMate 1.5.0)

The Living Companion is the layer that gives the companion a life of its own beyond walking about. It arrived in 1.5.0; **GizeMate (1.6.0) made it multi-character:** the same engine, Laser Mode, mood and sleep depth serve whichever of seven characters is active (one at a time), each with its own companion state; see [the characters](../characters/README.md). This folder was written for the cat; unless a page says otherwise, "the cat" below is the cat's behaviour, and the other characters differ only through their data module (tuning, signature behaviours, reactions, voice). It offers seven selectable personalities, a derived mood, deeper sleep, an opt-in Laser Mode, calmer motion and soft sounds. It runs on Windows and on Android (the floating cat and the in-app cat).

**Removed in 1.7.0:** the world events of 1.5.0 and 1.6.0 (the small visits drawn around the cat), their settings, their sounds and the Cat Journal. Data saved by an earlier version still loads: the event settings and the stored event history and journal are dropped on the next save, and everything else is kept.

This page is the overview. The details are in the other pages of this folder:

- [Personalities](personalities.md): the seven profiles plus Auto, and the numbers behind them.
- [Laser Mode](laser-mode.md): what it does on Windows and on Android, and its honest limits.
- [Animation system](animation-system.md): the clip metadata contract, the posture model and the behaviour catalogue.
- [Architecture](architecture.md): the developer view, and how to add a personality or a clip.
- [The characters](../characters/README.md): the eight companions and the contract each one follows.
- [Living Companion in the sim](../gizeverse/living-companion-sim.md): a design record of the 1.5.0 sim layers (it predates the 1.7.0 removal).

## Status of 1.5.0 (read this first)

1.5.0 is a release candidate. Nothing is published or tagged; the owner reviews and publishes it.

| Word | Meaning | Applies to |
|---|---|---|
| IMPLEMENTED | The code exists in the repository. | Every piece of the Living Companion listed below. |
| COMPILED_OR_PACKAGED | It type-checks, builds or packages. | Reported by the build tooling for the release candidate, not asserted by this documentation. |
| statically verified | Type-check, lint and read-only review. | Every piece below (as of 1.5.0). |
| OWNER-VERIFIED | The owner ran it on real hardware. | Nothing in 1.5.0. |
| NOT RUN | Never executed. | Every piece below: no test, emulator, simulator or application launch was performed for any 1.5.0 code. |

What has been run, by whom, and on what:

- Android: the 1.4.2 floating cat (overlay, drag and throw, screen-edge climbing, touch, rotation, panel, app switching) was OWNER-VERIFIED on one physical Android phone. Tablets and other phones are not individually verified. The Living Companion on Android is new in 1.5.0 and has not been run.
- Windows: the 1.3.0 baseline ran on Windows 11 hardware. The 1.4.0 Preview and 1.5.0 were never run by the build tooling.
- Release artifacts: the Windows installers are unsigned. The Android APK is signed with the Android debug certificate (the trial build) or is unsigned (the release APK and AAB). Nothing here claims a verified publisher, SmartScreen trust, Play approval or a malware-free app.

Scope: Windows and Android only. macOS and iPad are not part of this release; the 1.4.0 Preview documents about them stay as they are.

## What it is

| Piece | What it does | Where it lives |
|---|---|---|
| Personalities | Seven profiles plus Auto. Your choice shapes how the cat behaves; the cat never changes it. | `src/core/behavior/personalityProfiles.ts` |
| Mood | One of eight moods, derived from the cat's state, needs and what it is doing. It colours the animation and gates some signature actions; it is never saved. | `src/core/behavior/mood.ts` |
| Sleep depth | Grows the longer the cat sleeps. Breathing slows and the frame rate drops further. | `mood.ts` (`sleepDepthFor`), the animator |
| Laser Mode | The pointer becomes a red dot the cat chases and never catches. Session only. | `src/core/behavior/laser.ts`, `simLaser.ts` |
| Reduced motion | Calmer movement. | `src/core/behavior/reducedMotion.ts` |
| Sound cues | The companion's own sounds, with their own switch. Audio stays OFF by default. | `src/shared/cat.ts` (`SOUND_CUES`) |
| Body-care clips | `scratch`, `shake`, `confused`. | `src/shared/animationCatalog.ts` |
| Settings pages | Companion, Personality, Interaction, Audio and Accessibility pages on Windows. | `src/renderer/settings/pages/` |
| Android panel | The sectioned home panel of the Android app. | `src/web/androidPanel.ts` |
| Android stage window | A wider, short window that exists only while the laser dot is on screen. | `src/web/stageWindow.ts` |

The sim stays the source of truth for the cat's body. The user's drag, throw, tap, petting and pause always win.

## Windows versus Android

| | Windows 10/11 | Android (floating cat and in-app cat) |
|---|---|---|
| Personalities and mood | Same code. | Same code (the web host runs the same sim). |
| Laser Mode source | A dot drawn on the overlay at the real pointer position. The system cursor is untouched. | Only the touches and mouse hover Android delivers to the cat's small touch window, and short position hints from GizeMate's own app window. No global tracking, no new permission. |
| Laser Mode start and stop | Tray menu, cat context menu, or the Companion settings page. | The Laser mode switch in the Interactions section of the home panel. |
| Reduced motion | The Accessibility switch, and the system "reduce animations" setting (`systemPreferences.getAnimationSettings`). | The panel switch, and Android's "Remove animations" (it reaches the WebView as `prefers-reduced-motion`). |
| Cat memory file | `cat-state.json` in the app's user data folder. | The app's private WebView storage on the device (key `gizecat.web.cat.v1`). |
| Settings pages | `src/renderer/settings` | `src/web/androidPanel.ts` and the settings sheet |

Android permissions did not change with the Living Companion: the manifest declares exactly four (`SYSTEM_ALERT_WINDOW`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_SPECIAL_USE`, `POST_NOTIFICATIONS`). That is a static reading of `android/app/src/main/AndroidManifest.xml`, not a run.

## Controls

All of these default to the value in the last column.

| Control | Where on Windows | Where on Android | Default |
|---|---|---|---|
| Personality (seven profiles or Auto) | Personality page | Personality section | Auto |
| Laser Mode | Tray menu, cat menu, Companion page | Interactions section | Off at every start; session only |
| Reduced motion | Accessibility page | Accessibility section | Off (the system setting also counts) |
| Sound on | Audio page | Audio section | Off |
| Companion sounds | Audio page | Audio section | On (it matters only while Sound is on) |

All of these are stored in the `companion` and `sound` settings sections (`src/shared/settings.ts`), except Laser Mode, which is held by the running app only.

## Principles the code enforces

- Nothing here sends anything anywhere. The mood and the personality are local. No screen capture, no network and no new permission is involved.
- The overlay never blocks the desktop. The laser dot is drawn with `pointer-events` off and is never part of the hit region. See [Laser Mode](laser-mode.md).
- No notifications, no streaks, no scores and no reminders.
- Existing cats are not changed: with Auto, the personality knobs are neutral and the cat keeps the traits it was born with.
