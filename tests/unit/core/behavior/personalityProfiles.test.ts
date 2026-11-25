import { describe, expect, it } from 'vitest';
import type { Counters, Traits } from '../../../../src/shared/catState';
import { CountersSchema, TraitsSchema } from '../../../../src/shared/catState';
import { PERSONALITY_IDS, type PersonalityId } from '../../../../src/shared/companion';
import { mulberry32, randomTraits, TRAIT_MAX, TRAIT_MIN } from '../../../../src/core/behavior';
import {
  adaptTraits,
  effectiveTraits,
  knobsFor,
  MAX_TRAIT_DRIFT,
  nearestPersonality,
  NEUTRAL_KNOBS,
  PERSONALITY_PROFILES,
  profileTraits,
} from '../../../../src/core/behavior/personalityProfiles';

const TRAIT_KEYS = Object.keys(TraitsSchema.shape) as Array<keyof Traits>;
const dist = (a: Traits, b: Traits): number => Math.sqrt(TRAIT_KEYS.reduce((s, k) => s + (a[k] - b[k]) ** 2, 0));

const counters = (over: Partial<Counters> = {}): Counters => CountersSchema.parse(over);

describe('the seven profiles', () => {
  it('is one profile per personality id, in the contract order', () => {
    expect(Object.keys(PERSONALITY_PROFILES)).toEqual([...PERSONALITY_IDS]);
  });

  it('keeps every target trait inside the generator band and every knob in range', () => {
    for (const id of PERSONALITY_IDS) {
      const p = PERSONALITY_PROFILES[id];
      for (const k of TRAIT_KEYS) {
        expect(p.traits[k], `${id}.${k}`).toBeGreaterThanOrEqual(TRAIT_MIN);
        expect(p.traits[k], `${id}.${k}`).toBeLessThanOrEqual(TRAIT_MAX);
      }
      for (const k of ['restBias', 'calmness', 'playAppetite'] as const) {
        expect(p[k], `${id}.${k}`).toBeGreaterThanOrEqual(0);
        expect(p[k], `${id}.${k}`).toBeLessThanOrEqual(1);
      }
      expect(p.chaseDuration).toBeGreaterThanOrEqual(0.5);
      expect(p.chaseDuration).toBeLessThanOrEqual(1.6);
      expect(p.startleScale).toBeGreaterThanOrEqual(0.5);
      expect(p.startleScale).toBeLessThanOrEqual(1.5);
    }
  });

  it('differ measurably: every pair of profiles is far apart in trait space', () => {
    for (const a of PERSONALITY_IDS) {
      for (const b of PERSONALITY_IDS) {
        if (a < b) expect(dist(PERSONALITY_PROFILES[a].traits, PERSONALITY_PROFILES[b].traits), `${a} vs ${b}`).toBeGreaterThan(0.3);
      }
    }
  });

  it('honours the described character of each personality', () => {
    const P = PERSONALITY_PROFILES;
    const others = (id: PersonalityId): PersonalityId[] => PERSONALITY_IDS.filter((x) => x !== id);
    // Curious wants to know the most; shy is the least sure of itself and the jumpiest.
    expect(P.curious.traits.curiosity).toBe(Math.max(...PERSONALITY_IDS.map((i) => P[i].traits.curiosity)));
    for (const o of others('shy')) {
      expect(P.shy.traits.confidence).toBeLessThan(P[o].traits.confidence);
      expect(P.shy.traits.startleSensitivity).toBeGreaterThan(P[o].traits.startleSensitivity);
    }
    // Playful spends longest with toys; energetic moves most and chases longest.
    for (const o of others('playful')) expect(P.playful.playAppetite).toBeGreaterThan(P[o].playAppetite);
    for (const o of others('energetic')) {
      expect(P.energetic.chaseDuration).toBeGreaterThan(P[o].chaseDuration);
      expect(P.energetic.restBias).toBeLessThan(P[o].restBias);
    }
    // Lazy rests most.
    for (const o of others('lazy')) expect(P.lazy.restBias).toBeGreaterThan(P[o].restBias);
    // Mischievous is the boldest; calm makes the fewest sudden movements.
    for (const o of others('mischievous')) expect(P.mischievous.traits.confidence).toBeGreaterThan(P[o].traits.confidence);
    for (const o of others('calm')) {
      expect(P.calm.calmness).toBeGreaterThan(P[o].calmness);
      expect(P.calm.startleScale).toBeLessThanOrEqual(P[o].startleScale);
    }
  });

  it('every profile sets exactly the knobs the sim reads', () => {
    const knobs = Object.keys(NEUTRAL_KNOBS).sort();
    expect(knobs).toEqual(['calmness', 'chaseDuration', 'playAppetite', 'restBias', 'startleScale']);
    for (const id of PERSONALITY_IDS) expect(Object.keys(PERSONALITY_PROFILES[id]).sort(), id).toEqual([...knobs, 'traits'].sort());
  });

  it('profileTraits returns a copy of the target traits', () => {
    const t = profileTraits('shy');
    expect(t).toEqual(PERSONALITY_PROFILES.shy.traits);
    t.curiosity = 0;
    expect(PERSONALITY_PROFILES.shy.traits.curiosity).toBe(0.5);
  });
});

describe('nearestPersonality', () => {
  it('round-trips profileTraits', () => {
    for (const id of PERSONALITY_IDS) expect(nearestPersonality(profileTraits(id)), id).toBe(id);
  });

  it('is total: non-finite traits count as the middle and the answer is always a profile', () => {
    const odd = { ...TraitsSchema.parse({}), curiosity: Number.NaN, confidence: Number.POSITIVE_INFINITY };
    expect(PERSONALITY_IDS).toContain(nearestPersonality(odd));
    for (let seed = 1; seed <= 50; seed++) expect(PERSONALITY_IDS).toContain(nearestPersonality(randomTraits(mulberry32(seed))));
  });
});

describe('adaptTraits', () => {
  const busy = counters({ pets: 5000, attentionAnswered: 3000, throws: 900, hardLandings: 900, chasesEngaged: 4000, pounces: 3000, chasesIgnored: 2000, hunts: 3000, windowsInspected: 4000, excursions: 4000, naps: 5000 });

  it('with no experience gives exactly the profile targets', () => {
    for (const id of PERSONALITY_IDS) expect(adaptTraits(id, counters()), id).toEqual(profileTraits(id));
  });

  it('drifts by at most 0.08 per trait, stays in the band, and never changes the profile, however much experience', () => {
    for (const id of PERSONALITY_IDS) {
      for (const c of [counters({ pets: 50 }), busy, counters({ throws: 1e9, naps: 1e9, pets: 1e9 })]) {
        const out = adaptTraits(id, c);
        for (const k of TRAIT_KEYS) {
          expect(Math.abs(out[k] - PERSONALITY_PROFILES[id].traits[k]), `${id}.${k}`).toBeLessThanOrEqual(MAX_TRAIT_DRIFT + 1e-12);
          expect(out[k]).toBeGreaterThanOrEqual(TRAIT_MIN);
          expect(out[k]).toBeLessThanOrEqual(TRAIT_MAX);
        }
        expect(nearestPersonality(out), id).toBe(id);
      }
    }
  });

  it('moves in the obvious directions: petting raises affection, being thrown raises startle and lowers confidence', () => {
    const petted = adaptTraits('calm', counters({ pets: 2000 }));
    expect(petted.affection).toBeGreaterThan(PERSONALITY_PROFILES.calm.traits.affection);
    const thrown = adaptTraits('playful', counters({ throws: 400 }));
    expect(thrown.startleSensitivity).toBeGreaterThan(PERSONALITY_PROFILES.playful.traits.startleSensitivity);
    expect(thrown.confidence).toBeLessThan(PERSONALITY_PROFILES.playful.traits.confidence);
  });

  it('is pure and tolerates odd counters', () => {
    expect(adaptTraits('lazy', busy)).toEqual(adaptTraits('lazy', busy));
    const odd = { ...counters(), pets: Number.NaN, throws: -5 };
    expect(adaptTraits('lazy', odd)).toEqual(profileTraits('lazy'));
  });

  it('effectiveTraits keeps the born traits for auto and adapts a named choice', () => {
    const born = randomTraits(mulberry32(9));
    expect(effectiveTraits('auto', born, busy)).toEqual(born);
    expect(effectiveTraits('shy', born, busy)).toEqual(adaptTraits('shy', busy));
  });
});

describe('knobsFor', () => {
  it('is neutral for auto and the profile for a named choice', () => {
    expect(knobsFor('auto')).toBe(NEUTRAL_KNOBS);
    for (const id of PERSONALITY_IDS) expect(knobsFor(id)).toBe(PERSONALITY_PROFILES[id]);
  });
});
