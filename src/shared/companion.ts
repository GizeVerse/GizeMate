// Living Companion vocabulary shared by the sim (src/core), the host (src/main, src/web), the renderers
// and the UIs: personality ids, moods and the laser stand-off. Pure data and types (platform-agnostic,
// ESLint-enforced for src/shared); the behaviour lives in src/core/behavior. Nothing here is persisted
// by itself: the user's choice is persisted by the schema in settings.ts.

// ---- personality and mood --------------------------------------------------------------------

/** The seven selectable base personalities. Chosen by the user; never changed by the cat. */
export const PERSONALITY_IDS = ['curious', 'playful', 'energetic', 'lazy', 'shy', 'mischievous', 'calm'] as const;
export type PersonalityId = (typeof PERSONALITY_IDS)[number];

/**
 * The stored personality choice. 'auto' = the cat keeps the random traits it was born with (every
 * pre-Living-Companion cat), shown as its nearest profile but tuned by no profile table.
 */
export type PersonalityChoice = PersonalityId | 'auto';

/** Temporary mood, derived from stats, drives and what the cat is doing. Never persisted. */
export const MOODS = ['happy', 'curious', 'sleepy', 'startled', 'scared', 'excited', 'relaxed', 'confused'] as const;
export type Mood = (typeof MOODS)[number];

// ---- laser mode ------------------------------------------------------------------------------

/**
 * How close (body lengths) the cat comes to the laser dot before it holds off and reaches. The cat
 * never closes the gap: the dot is light, not prey (no pounce, no catch, no 'caught' memory).
 */
export const LASER_STANDOFF_BODY_LENGTHS = 0.9;
