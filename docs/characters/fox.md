# Fox

Clever, quick and a little aloof. Back to the [characters overview](README.md).

Status: *implemented* (`src/shared/characters/fox.ts`, `src/renderer/overlay/characters/fox/`, `src/shared/i18n/characters/fox.ts`); *covered by unit tests* (`tests/unit/renderer/characters/fox.module.test.ts`, `fox.test.ts`); *preview sheets* exist; *run in the real Windows app* with simulated pointer input ([test report](../TEST_REPORT.md), 1.7.0).

## Personality

From the app's copy: "Independent and observant. It warms up slowly, but once it trusts you it is loyal in its own quiet way." Newborn means: curiosity 0.78, energy 0.66, playfulness 0.55, sociability 0.35, mischief 0.68, affection 0.4, independence 0.85 (spread 0.15). Tuning: explores more (1.25), rests a little less (0.85), watches the cursor slightly less than the cat (0.9), jumpy (1.25), shy (1.35), speed 1.06.

## How it moves

A long, low quadruped: it trots (`walk`, gait scale 1.1) and has its own `run`, `stalk` and `slink`, and a mouse `pounce`. Nominal size 100 by 62 DIP. It also draws `hop`, `squish`, `scratch`, `meow` and a soft `vanish` and `appear` natively. Clips resolved through its alias table: `sprint` as `run`, `slip` and `hiss` as `startle`, `impact` as `land`, `landRecover` as `shake`, `grumpy` as `annoyed`, `pawAt` as `swat`, `edgeSit` as `sit`, `balance` as `crouch`, `bounce` as `dance`, `float` as `stand`, `swing` as `climb`, `beam` as `scan`.

**Its own movement (1.7.0, `movement` profile).** Cannot climb. Quick to start and stop. It keeps its personal space: a pointer rushing at it makes it step away (a slow hand is let near), walks toward the pointer stop short of it, `circleRound` approaches by a roundabout way and `ownErrand` noses from spot to spot. SIMULATED in unit tests and preview renders only; not run in the real app.

## Signature behaviours

Ten, each with a cooldown of 50 seconds to 4.5 minutes:

- **Mouse pounce**: alert, a low wiggle, a leap and a nose-first dive (moves a little).
- **Play bow**: chest down, rump up, brush wagging.
- **Peek out**: ducks low and rises to look.
- **Slow stare**: sits, then walks toward the cursor for a long, slow look (needs the cursor near).
- **Spin trick**: chases its own brush.
- **Head tilt**: a curious tilt at something near (needs the cursor near).
- **Roll around**: a roll on its back, only in a happy, relaxed or excited mood.
- **Circle round**: creeps to one side of the pointer, watches, and goes round to the other, never close.
- **Own errand**: noses along from spot to spot.
- **Slip away**: slips away in a puff of dust, pops up somewhere else and looks around (movement type `teleport`; rare, long cooldown).

## What it reacts to

Reactions include: chirping when petted, yipping when held, a growl when startled, a long look at a cursor that comes near and crouching at the laser dot.

## Palettes

red (default), arctic, silver, dusk. The dark coats add a light rim outside the outline for dark wallpapers (palette comments).

## Voice

Bright voice, pitch 1.15, gain 0.8, at least 2.8 s between sounds. Cues: yip (voice), chirp (happy), growl (startled). Off by default; not heard in a real run.

## Capabilities

Climbs edges: no. Flies: no. Passes through things: no. Squashes: no. Memory: an allow-list of twelve kinds (pet, nap, chase, inspect, startle, play, hide, hunt, pounce, stay, attention, greet).

## Known limitations

- Not run in the real app; preview sheets show posed frames only (one extra scratch file, `_c3left.png`, sits among its sheets and is not a deliverable).
- One character at a time.
