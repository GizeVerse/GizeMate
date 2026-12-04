# Personalities

Status: IMPLEMENTED and statically verified (type-check, lint, read-only review). NOT RUN: no 1.5.0 code has been executed by anyone, so none of the behaviour described here has been seen on a desktop or a phone. Everything below is read from `src/core/behavior/personalityProfiles.ts` and the files that call it.

Back to the [overview](README.md).

## More than one character (unreleased 1.6.0)

The seven named profiles, Auto and the knobs below are **global choices** (`settings.companion.personality`) that apply to whichever character is active. Each character also has its own **born** personality: its module (`src/shared/characters/<id>.ts`) gives means for seven dimensions (curiosity, energy, playfulness, sociability, mischief, affection, independence) and a spread, used only when a **new** companion of that character is created (through the inverse mapping `storedFromSeven` in `src/shared/characters/seven.ts`, on a dedicated random stream). The stored format did not change: `sevenTraitsOf` is a read-only view derived from the stored traits and the mischief drive, with the formulas written in that file. The cat's existing traits are never rewritten. On top of that, a character's module tunes the shared engine (speed, rest, exploring, play, cursor interest, jumpiness, shyness) and adds signature behaviours. Per-character numbers: [the character pages](../characters/README.md). Implemented; not run in the real app.

## The rule

You choose the personality. The cat never changes your choice.

- The choice is stored in `settings.companion.personality`: one of `curious`, `playful`, `energetic`, `lazy`, `shy`, `mischievous`, `calm` or `auto` (`src/shared/settings.ts`). Only you, or an imported profile you accept, write it.
- A named profile gives the cat that profile's target traits plus a small drift from experience. The drift is bounded: no trait ever moves more than 0.08 from the profile's target (`MAX_TRAIT_DRIFT`), and it is halved, step by step, until the cat still reads as its own personality (`adaptTraits`). With no drift at all it always does. The cat's persisted traits and your choice are never rewritten by this: the drifted values are computed on the fly and recomputed every 3 minutes (`PERSONALITY_RECHECK_MS`).
- Auto keeps the traits the cat was born with, unchanged, and uses neutral knobs, so every cat that existed before 1.5.0 behaves as it did. Auto is shown as the nearest profile (the closest of the seven by distance over the seven traits). The 1.5.0 drift above is not applied to Auto.

## The seven profiles in plain words

The words are the ones the settings pages show (`src/shared/personalityText.ts`); a unit test keeps them in step with the numbers below.

| Profile | In one sentence | What you may notice |
|---|---|---|
| Curious | Wants to know what everything is, and goes to look. | The most curious about what changes around it, often goes over to have a look, explores more than it rests. |
| Playful | Turns almost anything into a game. | Stays longest with its games, chases a little longer than most, rests less than average. |
| Energetic | Always on the move. | Moves a lot and rests very little, chases for the longest of all, bold with new things. |
| Lazy | Happiest curled up somewhere comfortable. | Rests most of the time, is rarely curious about what changes around it, keeps chases short, plays little. |
| Shy | Careful with anything new. | Startles easily and is more likely to hide after a fright. |
| Mischievous | Always up to something a little cheeky. | Quick to start a game, bold and sure of itself, hard to startle. |
| Calm | Relaxed and composed, whatever happens. | Few sudden movements, very hard to startle, reacts to surprises with a quiet look. |

Mischievous is a personality profile, not one of the eight moods.

## The tunable parameters

Every number lives in one table, `PERSONALITY_PROFILES`. Retuning a personality is editing that table, not hunting for an if-chain.

### Target traits (seven per profile, 0 to 1)

| Profile | curiosity | playfulness | affection | confidence | energyLevel | laziness | startleSensitivity |
|---|---|---|---|---|---|---|---|
| curious | 0.88 | 0.55 | 0.50 | 0.62 | 0.55 | 0.30 | 0.40 |
| playful | 0.60 | 0.88 | 0.62 | 0.60 | 0.68 | 0.25 | 0.45 |
| energetic | 0.62 | 0.72 | 0.45 | 0.66 | 0.90 | 0.14 | 0.45 |
| lazy | 0.38 | 0.30 | 0.58 | 0.50 | 0.18 | 0.88 | 0.40 |
| shy | 0.50 | 0.35 | 0.42 | 0.16 | 0.40 | 0.45 | 0.84 |
| mischievous | 0.72 | 0.80 | 0.30 | 0.78 | 0.66 | 0.22 | 0.25 |
| calm | 0.45 | 0.35 | 0.66 | 0.62 | 0.34 | 0.62 | 0.14 |

### Knobs (beyond the traits)

0.5 is neutral for the 0 to 1 knobs; 1 is neutral for the two multipliers. Auto uses the neutral values (`NEUTRAL_KNOBS`).

| Profile | restBias | chaseDuration | startleScale | calmness | playAppetite |
|---|---|---|---|---|---|
| auto (neutral) | 0.50 | 1.00 | 1.00 | 0.50 | 0.50 |
| curious | 0.40 | 1.00 | 0.90 | 0.45 | 0.55 |
| playful | 0.35 | 1.30 | 1.00 | 0.35 | 0.95 |
| energetic | 0.15 | 1.60 | 1.00 | 0.20 | 0.75 |
| lazy | 0.92 | 0.55 | 0.85 | 0.70 | 0.25 |
| shy | 0.55 | 0.70 | 1.50 | 0.50 | 0.30 |
| mischievous | 0.30 | 1.20 | 0.70 | 0.25 | 0.85 |
| calm | 0.65 | 0.80 | 0.50 | 0.95 | 0.40 |

What each knob does, as the code reads it:

- `restBias` (0 restless to 1 a sofa): becomes a resting multiplier of 0.75 to 1.25 (`restFactor` in `simCore.ts`), widens the Laser Mode dead zone and lengthens Laser Mode breaks.
- `chaseDuration` (0.5 to 1.6): sets the Laser Mode chase budget.
- `startleScale` (0.5 to 1.5): multiplies how strongly the cat startles in the sim's reactions.
- `calmness`: becomes a multiplier of 0.7 to 1.3 on sudden activity (`liveliness`).
- `playAppetite`: sets how readily the cat reaches toward the laser dot.

Everything else a profile changes comes from its seven target traits, which the sim reads like any cat's born traits.

### Experience drift

A named profile's traits drift slowly with what the cat has lived through (`ADAPT_RULES`). Each rule saturates (count / (count + scale)) and has a small maximum weight:

| Counter | Trait | Direction | Half-weight at | Most it moves alone |
|---|---|---|---|---|
| pets | affection | up | 400 | 0.05 |
| attentionAnswered | affection | up | 150 | 0.04 |
| throws | startleSensitivity | up | 40 | 0.05 |
| hardLandings | startleSensitivity | up | 80 | 0.03 |
| throws | confidence | down | 60 | 0.04 |
| chasesEngaged | playfulness | up | 200 | 0.05 |
| pounces | playfulness | up | 150 | 0.03 |
| chasesIgnored | playfulness | down | 150 | 0.04 |
| hunts | energyLevel | up | 200 | 0.03 |
| windowsInspected | curiosity | up | 200 | 0.05 |
| excursions | curiosity | up | 150 | 0.04 |
| naps | laziness | up | 400 | 0.04 |

The sum per trait is clamped to plus or minus 0.08. Counters only grow slowly, so this changes over days, not minutes. Clearing history resets the counters and therefore the drift.

## Where it is pinned

- `tests/unit/core/behavior/personalityProfiles.test.ts` covers the table, nearest profile and drift.
- `tests/unit/renderer/settings/companionPages.test.ts` checks the personality text against the numbers.
- `tests/unit/shared/companionSettings.test.ts` covers the `companion` settings section.
