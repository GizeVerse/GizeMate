# Monkey

The acrobat. Back to the [characters overview](README.md).

Status: *implemented* (module `src/shared/characters/monkey.ts`, renderer `src/renderer/overlay/characters/monkey/`, copy `src/shared/i18n/characters/monkey.ts`); *covered by unit tests* (`tests/unit/shared/characters/monkey.test.ts`, `tests/unit/renderer/characters/monkey.test.ts`); *preview sheets* exist; *run in the real Windows app* with simulated pointer input ([test report](../TEST_REPORT.md), 1.7.0).

## Personality

From the app's copy: "Playful, restless and a little mischievous. Gets bored quickly, so it is always up to something." Newborn means: curiosity 0.88, energy 0.86, playfulness 0.88, sociability 0.7, mischief 0.72, affection 0.55, independence 0.32 (spread 0.14). Tuning versus the cat: rests less (0.55), explores more (1.5), plays more (1.6), watches the cursor much more (1.7), jumpier (1.5), much less shy (0.55), speed 1.1.

## How it moves

A hunched knuckle-walk on all fours (locomotion `walk`, gait scale 1.05). Nominal size 72 by 86 DIP. It climbs window edges and hangs from ledges. Clips it draws natively include walk, run, stalk, slink, sprint, climb, swing, hop, pounce, scan, peek, dance, scratch, groom, pawAt and a chest-beating `meow`, plus slip, impact, landRecover, swat, hiss, grumpy, balance, edgeSit, tailChase, rollOver and confused. Only six clips resolve through its alias table: `bounce` as `hop`, `float` as `fall`, `vanish` as `hide`, `appear` as `peek`, `squish` as `land`, `beam` as `meow`.

**Its own movement (1.7.0, `movement` profile).** Leaps higher and climbs window sides faster. It climbs a side of the screen and goes hand over hand along the top edge (resting well clear of the top corners), and leaps up to grip the underside of a window, rides it if the window is dragged gently, and drops if it closes. Hanging poses: two hands, one hand, head down, and a calm still grip (always the calm one under reduced motion). Two signature actions start these: `topTraverse` and `underHang`. Window undersides are listed by the surface provider only while the monkey is active; tab strips have no underside. SIMULATED in unit tests and preview renders only; not run in the real app.

## Signature behaviours

Nine, chosen by the shared weighted engine, each with its own cooldown (60 to 150 seconds):

- **Ledge swing**: hangs by its hands from a ledge and swings (needs a ledge and some energy).
- **Backflip**: a standing backflip, a few times in a row (needs energy, not while sleepy).
- **Silly dance**: pumping arms and bouncing knees.
- **Head scratch**: a long ponder, then the armpit.
- **Peekaboo**: ducks behind its hands, then peeks out.
- **Cursor mimic**: comes over to the cursor and copies it (needs the cursor near; moves toward it).
- **Chest beat**: a short hoot.
- **Survey the horizon**: a hand over the brow, looking around.
- **Pick fleas**: picks over its own fur (not when very energetic).

## What it reacts to

Reactions are written for petting (heart, trill), being held (startled, squeak), being startled, a cursor that comes near (reaches for it) and the laser (crouches, chatters, excited).

## Palettes

brown (default), golden, gray, cream, black. The black coat gets a thin light halo so it stays visible on a dark wallpaper (stated in the palette file's comments; check on the preview sheets).

## Voice

Bright voice, pitch 1.25, gain 0.8, at least 2.5 s between sounds. Cues: chatter (voice), chirp (happy), squeak (startled). Off by default; synthesized on the device; not heard in a real run.

## Capabilities

Climbs edges: yes. Flies: no. Passes through things: no. Squashes: no. Memory: all kinds.

## Known limitations

- Not run in the real app; the preview sheets show posed frames only.
- Its own name and palette are stored separately from the cat's (`general.characterNames`, `appearance.characterSkins`).
- One character at a time; switching on the web and Android host reloads the page.
