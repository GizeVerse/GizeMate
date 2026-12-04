// The cat's temporary mood: derived from the stats, drives and what it is doing. Mood is colour, not
// state: it tints the renderer's hints and which signature actions a character may pick, and it is
// never persisted. Pure and total (no Date, no randomness here).
import type { Drives, Stats } from '../../shared/catState';
import type { BehaviorState } from '../../shared/cat';
import type { Mood } from '../../shared/companion';
import { MOODS } from '../../shared/companion';

const finiteOr = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);
const clamp01 = (v: number): number => Math.min(1, Math.max(0, finiteOr(v, 0)));

// ---- deriving the mood --------------------------------------------------------------------------------

export interface MoodInput {
  stats: Readonly<Stats>;
  drives: Readonly<Drives>;
  state: BehaviorState;
  /** The mood shown a moment ago: it gets a head start, so two close moods do not flicker. */
  previous?: Mood;
}

/** A challenger must beat the previous mood's score by this much to take over. */
export const MOOD_HYSTERESIS = 0.12;
/** When no mood scores above this the cat is simply relaxed. */
export const MOOD_NEUTRAL_FLOOR = 0.22;

const DOZING: ReadonlySet<BehaviorState> = new Set<BehaviorState>(['sleeping', 'fallingAsleep', 'wakingUp']);
const LAZING: ReadonlySet<BehaviorState> = new Set<BehaviorState>(['resting', 'grooming', 'idle']);
const LIVELY: ReadonlySet<BehaviorState> = new Set<BehaviorState>(['playing', 'chasingCursor', 'running', 'seekingAttention']);
const INTERESTED: ReadonlySet<BehaviorState> = new Set<BehaviorState>(['curious', 'inspectingWindow', 'watchingCursor', 'watchingUser']);

/** Each mood's score in 0..1 from the stats, drives and state. */
function baseScores(i: MoodInput): Record<Mood, number> {
  const { stats: s, drives: d, state } = i;
  return {
    sleepy: clamp01(0.9 * d.sleepiness + (DOZING.has(state) ? 0.55 : 0) + (state === 'resting' ? 0.1 : 0) - 0.3 * s.energy),
    startled: clamp01(state === 'startled' ? 0.9 : 0),
    scared: clamp01(1.2 * s.fear + (state === 'hiding' ? 0.4 : 0)),
    excited: clamp01((LIVELY.has(state) ? 0.45 : 0) + 0.25 * d.playNeed * s.energy + (state === 'playing' ? 0.2 : 0)),
    curious: clamp01((INTERESTED.has(state) ? 0.5 : 0) + 0.3 * d.exploreNeed * (INTERESTED.has(state) ? 1 : 0.4)),
    happy: clamp01(0.4 * s.bond + (state === 'beingPetted' ? 0.55 : 0) + 0.2 * (1 - s.boredom) - 0.5 * s.annoyance - 0.4 * d.irritability),
    relaxed: clamp01((LAZING.has(state) ? 0.3 : 0.1) + 0.2 * (1 - s.fear) + 0.15 * (1 - s.boredom) - 0.2 * d.sleepiness),
    confused: clamp01(0.9 * d.frustration),
  };
}

/**
 * The mood to show: the highest-scoring one, where the previous mood gets a MOOD_HYSTERESIS head
 * start, and a flat field falls back to relaxed. Pure.
 */
export function moodFor(input: MoodInput): Mood {
  const scores = baseScores(input);
  if (input.previous && (MOODS as readonly string[]).includes(input.previous)) scores[input.previous] += MOOD_HYSTERESIS;
  let best: Mood = 'relaxed';
  let bestScore = MOOD_NEUTRAL_FLOOR;
  for (const mood of MOODS) {
    if (scores[mood] > bestScore) {
      best = mood;
      bestScore = scores[mood];
    }
  }
  return best;
}

// ---- sleep depth ----------------------------------------------------------------------------------------

/** Time constant of falling into deep sleep (ms): about two thirds of the way after this long asleep. */
export const SLEEP_DEPTH_TAU_MS = 3 * 60_000;

/**
 * How deeply the cat sleeps, 0 (awake or just dropped off) to 1 (deep): grows with the time asleep
 * (the sim passes the elapsed ms) and is deeper for a sleepy, tired cat. The renderer slows the
 * breathing and the ears with it; nothing else reads it.
 */
export function sleepDepthFor(input: { asleepMs: number; sleepiness: number; energy: number }): number {
  const ms = finiteOr(input.asleepMs, 0);
  if (ms <= 0) return 0;
  const need = 0.5 * clamp01(input.sleepiness) + 0.5 * (1 - clamp01(input.energy));
  return clamp01((1 - Math.exp(-ms / SLEEP_DEPTH_TAU_MS)) * (0.4 + 0.6 * need));
}
