// The seven selectable personalities as explicit, tunable data, and the pure functions that turn
// a personality into numbers the sim reads. The user's choice is the
// source of truth: 'auto' keeps the traits a cat was born with (every pre-Living-Companion cat) and
// uses neutral knobs, so those cats behave exactly as before; a named choice gives the cat that
// profile's traits (plus a small, bounded drift from experience) and its knobs. The cat never
// changes the choice.
//
// Everything here is a table or a small formula over explicit parameters (weights, targets):
// retuning a personality is editing PERSONALITY_PROFILES, never hunting for an if-chain. Pure, total
// (odd input is clamped, nothing throws), no clock and no randomness.
import type { Counters, Traits } from '../../shared/catState';
import { TraitsSchema } from '../../shared/catState';
import type { PersonalityChoice, PersonalityId } from '../../shared/companion';
import { PERSONALITY_IDS } from '../../shared/companion';
import { TRAIT_MAX, TRAIT_MIN } from './personality';

// ---- the profile table ---------------------------------------------------------------------------

/**
 * Knobs beyond the seven traits that the sim reads. 0..1 unless noted; 0.5 (1 for the
 * multipliers) is neutral, which is what 'auto' uses.
 */
export interface PersonalityKnobs {
  /** How much it prefers resting over wandering (0 restless, 1 a sofa). */
  readonly restBias: number;
  /** Chase and play duration multiplier, 0.5 short .. 1.6 long. */
  readonly chaseDuration: number;
  /** Scales how strongly it startles, 0.5 unflappable .. 1.5 jumpy. */
  readonly startleScale: number;
  /** Fewer sudden movements, relaxed reactions. */
  readonly calmness: number;
  /** Appetite for toys and games: how long it stays with the laser light. */
  readonly playAppetite: number;
}

export interface PersonalityProfile extends PersonalityKnobs {
  /** The target traits (inside the generator band TRAIT_MIN..TRAIT_MAX). */
  readonly traits: Readonly<Traits>;
}

/** What 'auto' uses: no knob moves anything away from what the cat's own traits and state give. */
export const NEUTRAL_KNOBS: PersonalityKnobs = Object.freeze({
  restBias: 0.5,
  chaseDuration: 1,
  startleScale: 1,
  calmness: 0.5,
  playAppetite: 0.5,
});

export const PERSONALITY_PROFILES: Readonly<Record<PersonalityId, PersonalityProfile>> = Object.freeze({
  /** Curious about everything: explores and goes to look. */
  curious: {
    traits: { curiosity: 0.88, playfulness: 0.55, affection: 0.5, confidence: 0.62, energyLevel: 0.55, laziness: 0.3, startleSensitivity: 0.4 },
    restBias: 0.4,
    chaseDuration: 1,
    startleScale: 0.9,
    calmness: 0.45,
    playAppetite: 0.55,
  },
  /** Spends longer with toys and games. */
  playful: {
    traits: { curiosity: 0.6, playfulness: 0.88, affection: 0.62, confidence: 0.6, energyLevel: 0.68, laziness: 0.25, startleSensitivity: 0.45 },
    restBias: 0.35,
    chaseDuration: 1.3,
    startleScale: 1,
    calmness: 0.35,
    playAppetite: 0.95,
  },
  /** Moves more and chases for longer. */
  energetic: {
    traits: { curiosity: 0.62, playfulness: 0.72, affection: 0.45, confidence: 0.66, energyLevel: 0.9, laziness: 0.14, startleSensitivity: 0.45 },
    restBias: 0.15,
    chaseDuration: 1.6,
    startleScale: 1,
    calmness: 0.2,
    playAppetite: 0.75,
  },
  /** Rests more and plays less. */
  lazy: {
    traits: { curiosity: 0.38, playfulness: 0.3, affection: 0.58, confidence: 0.5, energyLevel: 0.18, laziness: 0.88, startleSensitivity: 0.4 },
    restBias: 0.92,
    chaseDuration: 0.55,
    startleScale: 0.85,
    calmness: 0.7,
    playAppetite: 0.25,
  },
  /** Timid and jumpy. */
  shy: {
    traits: { curiosity: 0.5, playfulness: 0.35, affection: 0.42, confidence: 0.16, energyLevel: 0.4, laziness: 0.45, startleSensitivity: 0.84 },
    restBias: 0.55,
    chaseDuration: 0.7,
    startleScale: 1.5,
    calmness: 0.5,
    playAppetite: 0.3,
  },
  /** Bold, hard to startle and quick to start a game. */
  mischievous: {
    traits: { curiosity: 0.72, playfulness: 0.8, affection: 0.3, confidence: 0.78, energyLevel: 0.66, laziness: 0.22, startleSensitivity: 0.25 },
    restBias: 0.3,
    chaseDuration: 1.2,
    startleScale: 0.7,
    calmness: 0.25,
    playAppetite: 0.85,
  },
  /** Few sudden movements, relaxed and composed reactions. */
  calm: {
    traits: { curiosity: 0.45, playfulness: 0.35, affection: 0.66, confidence: 0.62, energyLevel: 0.34, laziness: 0.62, startleSensitivity: 0.14 },
    restBias: 0.65,
    chaseDuration: 0.8,
    startleScale: 0.5,
    calmness: 0.95,
    playAppetite: 0.4,
  },
});

export const isPersonalityId = (v: unknown): v is PersonalityId => typeof v === 'string' && (PERSONALITY_IDS as readonly string[]).includes(v);

/** The knobs of a choice: the profile's, or the neutral ones for 'auto' (and for anything unknown). */
export function knobsFor(choice: PersonalityChoice): PersonalityKnobs {
  return isPersonalityId(choice) ? PERSONALITY_PROFILES[choice] : NEUTRAL_KNOBS;
}

/** A copy of a profile's target traits. */
export function profileTraits(id: PersonalityId): Traits {
  return { ...PERSONALITY_PROFILES[id].traits };
}

// ---- nearest profile -------------------------------------------------------------------------------

const TRAIT_KEYS = Object.keys(TraitsSchema.shape) as ReadonlyArray<keyof Traits>;

const finiteOr = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, finiteOr(v, lo)));

/** Squared distance between two trait sets (a missing or non-finite trait counts as the middle, 0.5). */
function traitDistance(a: Readonly<Traits>, b: Readonly<Traits>): number {
  let sum = 0;
  for (const k of TRAIT_KEYS) {
    const d = finiteOr(a[k], 0.5) - finiteOr(b[k], 0.5);
    sum += d * d;
  }
  return sum;
}

/**
 * The profile whose target traits are closest to `traits` (Euclidean over the seven traits; a tie goes
 * to the earlier id in PERSONALITY_IDS). This is how 'auto' cats are shown, and what keeps adapted
 * traits from ever leaving their own profile.
 */
export function nearestPersonality(traits: Readonly<Traits>): PersonalityId {
  let best: PersonalityId = PERSONALITY_IDS[0];
  let bestD = Number.POSITIVE_INFINITY;
  for (const id of PERSONALITY_IDS) {
    const d = traitDistance(traits, PERSONALITY_PROFILES[id].traits);
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  return best;
}

// ---- experience-driven drift -----------------------------------------------------------------------

/** No trait ever moves further than this from the chosen profile's target. */
export const MAX_TRAIT_DRIFT = 0.08;

interface AdaptRule {
  readonly counter: keyof Counters;
  readonly trait: keyof Traits;
  /** +1 raises the trait, -1 lowers it. */
  readonly sign: 1 | -1;
  /** The count at which the rule has reached half of its weight (saturating: n / (n + scale)). */
  readonly scale: number;
  /** The most this rule alone moves the trait. */
  readonly weight: number;
}

/** What a life of petting, rough handling, play and exploring slowly does to a cat, as explicit data. */
const ADAPT_RULES: readonly AdaptRule[] = [
  { counter: 'pets', trait: 'affection', sign: 1, scale: 400, weight: 0.05 },
  { counter: 'attentionAnswered', trait: 'affection', sign: 1, scale: 150, weight: 0.04 },
  { counter: 'throws', trait: 'startleSensitivity', sign: 1, scale: 40, weight: 0.05 },
  { counter: 'hardLandings', trait: 'startleSensitivity', sign: 1, scale: 80, weight: 0.03 },
  { counter: 'throws', trait: 'confidence', sign: -1, scale: 60, weight: 0.04 },
  { counter: 'chasesEngaged', trait: 'playfulness', sign: 1, scale: 200, weight: 0.05 },
  { counter: 'pounces', trait: 'playfulness', sign: 1, scale: 150, weight: 0.03 },
  { counter: 'chasesIgnored', trait: 'playfulness', sign: -1, scale: 150, weight: 0.04 },
  { counter: 'hunts', trait: 'energyLevel', sign: 1, scale: 200, weight: 0.03 },
  { counter: 'windowsInspected', trait: 'curiosity', sign: 1, scale: 200, weight: 0.05 },
  { counter: 'excursions', trait: 'curiosity', sign: 1, scale: 150, weight: 0.04 },
  { counter: 'naps', trait: 'laziness', sign: 1, scale: 400, weight: 0.04 },
];

/** Drift steps tried, largest first; the last (0) is the profile's own targets and always keeps the choice. */
const ADAPT_FACTORS: readonly number[] = [1, 0.5, 0.25, 0.125, 0];

function driftDeltas(counters: Readonly<Partial<Counters>>): Partial<Record<keyof Traits, number>> {
  const out: Partial<Record<keyof Traits, number>> = {};
  for (const r of ADAPT_RULES) {
    const n = Math.max(0, finiteOr(counters[r.counter] ?? 0, 0));
    out[r.trait] = (out[r.trait] ?? 0) + r.sign * r.weight * (n / (n + r.scale));
  }
  return out;
}

/**
 * The chosen personality's traits after a little life experience: the profile's targets moved by at
 * most MAX_TRAIT_DRIFT per trait according to the memory counters (ADAPT_RULES), never outside the
 * generator band, and never far enough that another profile becomes the nearest one (the drift is
 * halved until the cat still reads as its own personality; with no drift it always does). Pure: the
 * same counters give the same traits. Counters only grow slowly, so this changes over days, not minutes.
 */
export function adaptTraits(id: PersonalityId, counters: Readonly<Partial<Counters>>): Traits {
  const target = PERSONALITY_PROFILES[id].traits;
  const deltas = driftDeltas(counters);
  for (const factor of ADAPT_FACTORS) {
    const out = { ...target };
    for (const k of TRAIT_KEYS) {
      const d = clamp(deltas[k] ?? 0, -MAX_TRAIT_DRIFT, MAX_TRAIT_DRIFT) * factor;
      out[k] = clamp(target[k] + d, Math.max(TRAIT_MIN, target[k] - MAX_TRAIT_DRIFT), Math.min(TRAIT_MAX, target[k] + MAX_TRAIT_DRIFT));
    }
    if (factor === 0 || nearestPersonality(out) === id) return out;
  }
  return { ...target };
}

/**
 * The traits the sim should act on for a choice: the cat's born traits for 'auto' (unchanged, so
 * existing cats behave exactly as before), else the chosen profile's adapted traits.
 */
export function effectiveTraits(choice: PersonalityChoice, born: Readonly<Traits>, counters: Readonly<Partial<Counters>>): Traits {
  return isPersonalityId(choice) ? adaptTraits(choice, counters) : { ...born };
}
