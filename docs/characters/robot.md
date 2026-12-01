# Robot

The tidy rocketeer. In Turkish it is also called Robot. Back to the [characters overview](README.md).

Status: *implemented* (`src/shared/characters/robot.ts`, `src/renderer/overlay/characters/robot/`, `src/shared/i18n/characters/robot.ts`); *covered by unit tests* (`tests/unit/renderer/characters/robot.module.test.ts`, `robot.test.ts`, the robot cases in `tests/unit/core/behavior/sim-movement.test.ts`); *preview sheets* exist; *run in the real Windows app* with simulated pointer input ([test report](../TEST_REPORT.md), 1.7.0).

## Personality

From the app's copy: "Methodical, calm and quietly curious. It likes order and routine, takes surprises in its stride and shows what it feels mostly on its screen." Newborn means: curiosity 0.72, energy 0.55, playfulness 0.32, sociability 0.45, mischief 0.12, affection 0.45, independence 0.55 (spread 0.1). Tuning: speed 0.9, rests a little less (0.9), explores (1.4), plays little (0.55), watches the cursor (0.9), rarely jumps (0.45), bold (0.5).

## How it moves

It walks (locomotion `walk`, gait scale 0.85) with an even march and a level head. Nominal size 62 by 78 DIP. It cannot climb and barely jumps: its way up is its **rocket backpack** (`movement.flight` of kind `rocket`). It ignites on the spot, bursts along an arc, brakes into the landing and settles with a squash and two puffs of steam. It lands on window tops and tab strips (never private or leaving windows, and never when "perch on windows" is switched off) or on a floor spot, and can boost away again from a window top. If the landing window vanishes mid-flight the boost cuts out and it falls. A pet in mid-air cuts the boost too. While it flies the character takes the mouse only after the 300 ms hover rest, never in passing; the flames are drawn but are never part of the clickable region. Reduced motion: slower flight on a low arc, smaller steady flames, no exhaust, steam or sparks.

**Patrols** (the `patrol` signature movement): two evenly spaced stops toward the side with more room, then back to the start, with the same length of scan at each.

SIMULATED in unit tests and preview renders only; not run in the real app.

## Signature behaviours

Eight, with cooldowns of 45 seconds to 4 minutes:

- **Patrol**: walks evenly spaced stops and scans at each.
- **Area scan**: a methodical sweep on the spot, a line crossing the screen and a beam sweeping ahead.
- **Rocket boost**: flies to a window top, a tab strip or a floor spot and lands.
- **Recharge**: sits back and charges, the chest meter and a battery symbol filling (only when energy is not high).
- **Calibrate**: moves its arms through four even stops.
- **Polish**: polishes its chest plate.
- **Signal ping**: arcs from the antenna.
- **Step sequence**: a stiff, square dance on the beat (rare; needs a happy or excited mood).

## What it reacts to

Restrained on purpose: it scans the laser dot and a cursor that comes near, answers a pet with a soft chime, a sparkle and happy screen eyes, notes being picked up with a question and its servo voice, and is briefly puzzled by a startle. Being thrown uses the shared landing reactions; after a hard landing it blinks its screen off and on, shakes its head and carries on.

## Look and animation

A rounded head with a dark visor screen (eyes with highlights; happy arcs, shut lines, wide eyes and slanted shutters; a small mouth), a springy antenna with a light, an ear dial that clicks round, a chest meter, mitten hands, big boots and a backpack with two nozzles. The eyes and head follow the pointer where the sim reports it. Blinks come at uneven intervals. Idle routines: a look to each side, an antenna twitch, a head tilt, a check of its hand, a self-test of the meter, a little hum and a boot tap.

## Palettes

steel (default), sunny, coral, mint. Each is a light or mid-toned body with a dark outline and bright screen lights (palette file).

## Voice

Synthetic voice, pitch 0.85, gain 0.7, at least 3.2 s between sounds. Its own cue, `servo` (a motor whirr in two steps and a double tick; no other character uses it), for its voice and surprises, and `chime` when happy. Synthesized on the device, off by default; analysed objectively by `scripts/audio-review.cjs`, not listened to.

## Capabilities

Climbs edges: no. Flies: yes (rocket boosters). Passes through things: no. Squashes: no. Memory: an allow-list of ten kinds (pet, nap, chase, inspect, startle, play, attention, greet, stay, called).

## Known limitations

- Not run in the real app; flames, flight and landing have been seen only on preview sheets and in the simulation.
- Falls that are not a rocket flight (a throw, a closed window) do not fire the boosters.
- Rocket sounds are not synchronised with the burst; the servo cue plays with the landing settle.
- One character at a time.
