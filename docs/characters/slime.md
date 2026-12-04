# Slime

The bouncy blob. In Turkish it is called Jöle. Back to the [characters overview](README.md).

Status: *implemented* (`src/shared/characters/slime.ts`, `src/renderer/overlay/characters/slime/`, `src/shared/i18n/characters/slime.ts`); *covered by unit tests* (`tests/unit/renderer/characters/slime.module.test.ts`, `slime.test.ts`); *preview sheets* exist; *run in the real Windows app* with simulated pointer input ([test report](../TEST_REPORT.md), 1.7.0).

## Personality

From the app's copy: "Playful and affectionate. Everything is a game, and everything wobbles." Newborn means: curiosity 0.55, energy 0.72, playfulness 0.95, sociability 0.7, mischief 0.45, affection 0.8, independence 0.25 (spread 0.15). Tuning: speed 0.95, rests less (0.8), explores (1.15), plays much more (1.5), likes the cursor (1.4), jumpy (1.5), bold (0.7).

## How it moves

A limbless jelly that bounces (locomotion `bounce`, gait scale 0.95): `walk`, `run` and `sprint` are drawn as `bounce`, and `stalk` and `slink` as `hop`. It draws `groom`, `scratch`, `pawAt`, `swat`, `meow`, `hiss`, `impact`, `rollOver` and `tailChase` natively (they used to be aliases). It squashes and stretches with each step and wobbles after landing (capability `squashes`). Nominal size 70 by 58 DIP. It flattens to a puddle for `hide`, `sleep` and `squish`, so its clickable region is widest there. It does not climb edges.

**Its own movement (1.7.0, `movement` profile).** `crawlAbout` creeps flat, `springJumps` springs high, it leaves a short trail (at most 14 blots, each gone after 7 seconds, removed with the window it lies on), clings to a side of the screen or the top when thrown or set down against it, creeps down, peels off, and flattens into a puddle before wobbling back. SIMULATED in unit tests and preview renders only; not run in the real app.

## Signature behaviours

Eight, with cooldowns of 35 to 100 seconds:

- **Stretch to the cursor**: reaches tall toward the cursor (moves toward it).
- **Double bounce**: crouches and springs twice, high.
- **Melt into a puddle**: squishes flat, rests, re-forms with a wobble.
- **Wobble dance**: shakes the whole body to a beat.
- **Shape shift**: tries tall, flat and ball shapes while looking around.
- **Bubble blow**: blows a bubble and watches it float away.
- **Peekaboo**: sinks into a puddle and peeks out.
- **Jelly shake**: shakes like jelly on a plate.

## What it reacts to

Reactions: squelches when petted, boings when held, squeaks when startled, stretches toward a cursor that comes near and bounces after the laser dot.

## Palettes

lime (default), berry, ocean, sunset. Each has a darker core, a brighter highlight and a deep outline of the body's own hue so the silhouette reads on light and dark desktops (palette comments).

## Voice

Squelchy voice, pitch 1, gain 0.8, at least 2.5 s between sounds. Cues: squelch (voice), boing (happy), squeak (startled), boing (move). Off by default; not heard in a real run.

## Capabilities

Climbs edges: no. Flies: no. Passes through things: no. Squashes: yes. Memory: all kinds.

## Known limitations

- Not run in the real app; the squash and stretch have been seen only on preview sheets, if at all.
- A flat puddle is a wide target; whether the clickable region ever feels too generous is unobserved.
- One character at a time.
