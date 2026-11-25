# Living Companion: developer architecture

This page describes the code as of 1.7.0. It is a reading of the code, not an observation of a running app; what has been run is recorded in `docs/TEST_REPORT.md`.

Back to the [overview](README.md). The sim layers of 1.5.0 are described in [Living Companion in the sim](../gizeverse/living-companion-sim.md) (a design record that predates the 1.7.0 removal of world events). Project-wide rules (what must never change) are in `CLAUDE.md` and `docs/THREAT_MODEL.md`.

## Layers and seams

```
src/shared/      contracts and zod schemas: vocabulary (companion.ts), settings, persisted cat (catState.ts),
                 render state (cat.ts), sim contract (sim.ts), animation metadata (animationCatalog.ts),
                 UI text tables (personalityText.ts), profile transfer
src/core/        pure logic, no Electron, no DOM, no Node
   behavior/     the sim (state machine and layers), personalities, mood, laser, reduced motion
src/main/        Windows host: catHost, overlay manager, win32, store, ipc, tray and menus
src/renderer/    overlay (rig, animator, laser dot, runtime) and settings pages (sandboxed)
src/web/         web and Android host: the same sim and host in a page, Android floating window protocol,
                 stage window, home panel
android/         the native Android shell (Kotlin): the floating windows, the service
```

The seams, from the inside out:

1. **`src/shared` is platform-agnostic** (ESLint-enforced: no Node built-ins, no Electron, no `Math.random`, no `new Date()` in core). Vocabulary and schemas live here so that every layer and both hosts read the same definition.
2. **The sim is the source of truth for the body.** `simCompanion.ts` derives the mood and sleep depth and applies the chosen personality; it never takes the body. `simLaser.ts` and `simCharacter.ts` layer Laser Mode, reduced motion, body care and character signatures on the same state machine.
3. **The sim and the host meet at `SimEnv` (in) and `SimOutput` (out)** (`src/shared/sim.ts`). `SimEvent` carries input from the user and the system. The Living Companion fields are all optional: `laserMode` and `reducedMotion` in; `mood` and `sleepDepth` out.
4. **The host maps the output to each overlay** (`src/main/overlay/renderMapping.ts`, `overlayManager.ts`), then the renderer draws (`src/renderer/overlay`).

## Characters

The engine is character-agnostic: `createCatSim` takes an optional character whose `CharacterModule` (`src/shared/characters/`) supplies locomotion clips, decision multipliers, signature actions, reactions to interaction, a sound profile and a memory allow-list; the engine never switches on a character name. Renderers implement `CharacterRenderer` (`src/renderer/overlay/character/types.ts`) and register in `src/renderer/overlay/characters/registry.ts` (the cat's is `CatRenderer`, wrapping the original code). On the desktop, `src/main/characterRuntime.ts` owns the active sim and host and the swap (save, stop the old host, build the next from its own store, redraw); stores are in `src/main/store/characterStore.ts`; the web host is in `src/web/storage.ts` and `src/web/main.ts` (a swap reloads the page). One character is alive at a time. How to add a character: [docs/characters/README.md](../characters/README.md); decision record: [ADR 0005](../adr/0005-gizemate-multi-character.md).

## Data flow

```
host tick (catHost.step)
   SimEnv: cursor, window info, hidden/paused, localHour, laserMode?, reducedMotion?
      |
      v
CatSim.tick -> ... SimCompanion.stepCompanion (personality, sleep depth, mood) -> SimLaser -> activity
      |
      v
SimOutput (world px): cat pose, clip, mood?, sleepDepth?
      |
      v
renderMapping.mapLaser / render state (overlay-local DIP, one per display)
      |
      v
OverlayRuntime (renderer): sanitise (validate.ts) -> animator (clip + mood layers + deep sleep)
                           -> cat -> drawLaser (over the cat)
```

Notes on the steps:

- `catHost.step` (shared by Windows and the web host) samples the cursor, fullscreen displays and the clock, builds `SimEnv`, runs the sim in bounded sub-steps and passes `extras` (the laser dot and the reduced-motion flag) to the overlays only when set.
- `renderMapping` sends the laser only to the display that holds it. After the mode ends, one clearing message follows so nothing stays drawn.
- The renderer sanitises every field (`validate.ts`: a bad mood or laser point is dropped, never trusted), draws the dot over the cat with pointer events off, and reports the hit region from the cat's scene only.
- The renderer keeps a calm 30 fps while the dot is on screen, even while the cat sleeps (`runtime.ts`).

## Platform adapters

| Concern | Windows host | Web and Android host |
|---|---|---|
| Composition | `src/main/app.ts` builds `createCatHost` with the Win32 pieces. | `src/web/main.ts` builds the same `createCatHost` (imported from `src/main/catHost.ts`) with an unavailable Win32 API, web overlays and a pointer router. |
| Overlays | Transparent, click-through Electron windows per display (`overlayManager.ts`). | `createWebOverlays` (`webOverlays.ts`) draws into the page; on the Android floating cat `overlaySurface.ts` sizes and places the native window and its small touch window. |
| Stage window | Not needed (one overlay per display). | `stageWindow.ts`: the union of the cat's window and the padded dot bounds, sticky, clipped to the screen, never above the protocol caps (`floatingProtocol.ts`, kept in lockstep with the native side). |
| Pointer for Laser Mode | The cursor sample, handed on only while the mode is on. | `cursorFallback` in `web/main.ts`: the router's cursor while pressed or hovering, else a fresh hint from the app window (`overlaySurface.cursorHint`, 1.8 s). |
| Reduced motion | `systemPreferences.getAnimationSettings().prefersReducedMotion` (`app.ts`). | `prefers-reduced-motion` in the WebView. |
| Persistence | `cat-state.json` through `catStore.ts` and `jsonStore.ts` (atomic write, backup, quarantine). | `localStorage` through `src/web/storage.ts` (`gizecat.web.cat.v1`, `gizecat.web.settings.v1`), same schemas and recovery. |
| Session-only flag | Held by the host (`setLaserMode`). | `sessionFlags.ts`, written by the app page and read by the floating page, cleared at app start. |
| UI | `src/renderer/settings/pages` (Companion, Personality, Interaction, Audio, Accessibility), tray and cat menus (`menuModel.ts`), IPC actions (`ipc/actions.ts`). | `androidPanel.ts` and the settings sheet, through the web allow-list (`settingsModel.ts`). |

Every IPC payload on Windows stays zod-validated and sender-checked, and the renderers stay sandboxed (see `docs/THREAT_MODEL.md`).

## Determinism and the injected clock and random

Everything in `src/core` is deterministic for a given seed:

- **No ambient time or randomness.** The clock and the random source arrive through `SimEnv` and the sim options; ESLint forbids `Math.random` and `new Date()` in core.
- **Separate streams.** Laser Mode, the body-care variety and the character signatures each have their own streams (`simLaser.ts`, `simCharacter.ts`), so a seeded run that never uses them draws exactly what it drew without them. The companion layer draws nothing.
- **Pure helpers.** `laser.ts`, `mood.ts`, `personalityProfiles.ts` and `animationCatalog.ts` are pure functions over plain data, tested without a sim.

## Persistence

- The user's choices live in the `companion` section (`personality`, `reducedMotion`) and the `sound` section (`cat` switch) of the settings (`src/shared/settings.ts`).
- Mood, sleep depth and Laser Mode are never persisted.
- The profile file carries the `companion` and `sound` choices (`PROFILE_FIELD_POLICY` and `PROFILE_CAT_POLICY` are exhaustive at compile time).
- Files written by 1.5.0 or 1.6.0 may still carry the removed keys (`sound.world`, `companion.events`, `companion.journal`, and the cat's `world` section). The schemas strip unknown keys on load, so they are dropped on the next save and nothing else changes. No schema version was bumped.

## How to add things

Each step names the file; the compiler or a test catches most omissions.

### Add a personality

1. Add the id to `PERSONALITY_IDS` in `src/shared/companion.ts`. The order matters: a tie in `nearestPersonality` goes to the earlier id.
2. Add the profile to `PERSONALITY_PROFILES` in `src/core/behavior/personalityProfiles.ts` (a `Record<PersonalityId, ...>`: the compiler requires it): seven target traits inside the generator band and the knobs. Keep it far from the others in trait space, or the drift guard (halving until the cat still reads as its own personality) has nothing to hold on to.
3. Add its words to `PERSONALITY_TEXT` in `src/shared/personalityText.ts`.
4. Check the settings enum (it is built from `PERSONALITY_IDS`), the Android panel and the pages; update `tests/unit/core/behavior/personalityProfiles.test.ts` and `tests/unit/renderer/settings/companionPages.test.ts`.
5. Update [Personalities](personalities.md).

### Add a clip

1. Add the name to `ANIM_CLIPS` in `src/shared/cat.ts` (and to `ONE_SHOT_CLIPS` if it is a one-shot).
2. Add its entry to `CLIP_META` in `src/shared/animationCatalog.ts` (a `Record<AnimClip, ClipMeta>`: it fails to compile otherwise) and, if a platform may lack it, a stand-in in `CLIP_FALLBACK`.
3. Draw it in `src/renderer/overlay/cat/clips.ts` (and `rig.ts` or `animator.ts` if it needs a new pose field; list it in `TAIL_AUTHORED` if its tail is authored).
4. Reach it from the sim through a phase in `src/core/behavior/clips.ts` or a character reaction or signature.
5. If it fits a product behaviour, add or update the row in `BEHAVIOR_CATALOG`.
6. Tests: `tests/unit/renderer/clips.test.ts` and `presence.test.ts` (the drawn extent of every clip against the margins), `livingCompanion.test.ts`. Update [Animation system](animation-system.md).

## Which files and tests pin what

| Area | Source | Tests |
|---|---|---|
| Personalities and drift | `personalityProfiles.ts` | `tests/unit/core/behavior/personalityProfiles.test.ts` |
| Mood and sleep depth | `mood.ts` | `tests/unit/core/behavior/mood.test.ts` |
| The sim integration | `simCompanion.ts` | `tests/unit/core/behavior/companion-sim.test.ts` |
| Laser Mode | `laser.ts`, `simLaser.ts` | `tests/unit/core/behavior/laser.test.ts`, `sim-laser.test.ts` |
| Settings, profile policy and 1.6.0 data | `settings.ts`, `profileTransfer.ts` | `tests/unit/shared/companionSettings.test.ts`, `profileTransfer.test.ts`, `settings.test.ts`, `tests/unit/main/eventRemovalCompat.test.ts`, `tests/unit/web/eventRemovalCompat.test.ts` |
| World events stay removed | all of `src` | `tests/unit/shared/noEventSystem.test.ts` |
| Render mapping, host | `renderMapping.ts`, `catHost.ts` | `tests/unit/main/renderMapping.test.ts`, `catHost.test.ts`, `overlayManager.test.ts` |
| Laser dot, animator, clips | `src/renderer/overlay/*` | `tests/unit/renderer/props.test.ts`, `livingCompanion.test.ts`, `animator.test.ts`, `clips.test.ts`, `presence.test.ts`, `sound.test.ts` |
| Menus, IPC actions, pages | `menuModel.ts`, `ipc/actions.ts`, `settings/pages` | `tests/unit/main/companionMenus.test.ts`, `companionIpc.test.ts`, `tests/unit/renderer/settings/companionPages.test.ts` |
| Android stage window, panel, flags | `src/web/*` | `tests/unit/web/stageWindow.test.ts`, `overlaySurface.test.ts`, `floatingProtocol.test.ts`, `sessionFlags.test.ts`, `settingsModel.test.ts`, `strings.test.ts`, `tests/unit/android/androidProject.test.ts` |

The definition of done for a change here is the project's own: `node .claude/scripts/verify.mjs fast` passes on the final tree and every claim carries a label (see `CLAUDE.md`).
