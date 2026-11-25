import { describe, expect, it } from 'vitest';
import type { BehaviorState } from '../../../../src/shared/cat';
import { DrivesSchema, StatsSchema, type Drives, type Stats } from '../../../../src/shared/catState';
import { MOODS, type Mood } from '../../../../src/shared/companion';
import { MOOD_HYSTERESIS, moodFor, sleepDepthFor, type MoodInput } from '../../../../src/core/behavior/mood';

const stats = (over: Partial<Stats> = {}): Stats => StatsSchema.parse(over);
const drives = (over: Partial<Drives> = {}): Drives => DrivesSchema.parse(over);

function input(over: Partial<MoodInput> & { state?: BehaviorState } = {}): MoodInput {
  return { stats: stats(), drives: drives(), state: 'idle', ...over };
}

describe('moodFor', () => {
  it('derives a mood from stats, drives and state', () => {
    expect(moodFor(input())).toBe('relaxed');
    expect(moodFor(input({ state: 'startled' }))).toBe('startled');
    expect(moodFor(input({ stats: stats({ fear: 0.9 }) }))).toBe('scared');
    expect(moodFor(input({ state: 'sleeping', drives: drives({ sleepiness: 0.8 }) }))).toBe('sleepy');
    expect(moodFor(input({ state: 'playing' }))).toBe('excited');
    expect(moodFor(input({ state: 'curious' }))).toBe('curious');
    expect(moodFor(input({ state: 'beingPetted', stats: stats({ bond: 0.8 }) }))).toBe('happy');
    expect(moodFor(input({ drives: drives({ frustration: 0.9 }) }))).toBe('confused');
  });

  it('is total: every mood is one of the eight, whatever the state', () => {
    for (const state of ['idle', 'sleeping', 'held', 'falling', 'away', 'hiding', 'annoyed', 'landing'] as const) {
      expect(MOODS).toContain(moodFor(input({ state })));
    }
  });

  it('has hysteresis: a challenger must clearly beat the mood shown a moment ago', () => {
    // Confused scores just above relaxed here: the previous one stays whichever it was, so the answer does not flicker.
    const base = input({ drives: drives({ frustration: 0.65 }) });
    expect(moodFor({ ...base, previous: 'relaxed' })).toBe('relaxed');
    expect(moodFor({ ...base, previous: 'confused' })).toBe('confused');
    // An unknown previous mood is ignored.
    expect(moodFor({ ...base, previous: 'furious' as Mood })).toBe(moodFor(base));
    // A strong change still wins over the head start.
    expect(moodFor(input({ state: 'startled', previous: 'relaxed' }))).toBe('startled');
    expect(MOOD_HYSTERESIS).toBeGreaterThan(0);
  });

  it('does not flicker: a value wobbling around a boundary changes the mood far less often than the raw argmax', () => {
    let previous: Mood | undefined;
    let changes = 0;
    let rawChanges = 0;
    let rawPrevious: Mood | undefined;
    for (let i = 0; i < 200; i++) {
      // Frustration pushed up and down around the point where confused and relaxed tie.
      const wobbling = drives({ frustration: 0.63 + 0.08 * Math.sin(i) });
      const raw = moodFor(input({ drives: wobbling }));
      const m = moodFor(input({ drives: wobbling, previous }));
      if (previous !== undefined && m !== previous) changes++;
      if (rawPrevious !== undefined && raw !== rawPrevious) rawChanges++;
      previous = m;
      rawPrevious = raw;
    }
    expect(rawChanges).toBeGreaterThan(10);
    expect(changes).toBeLessThan(5);
  });
});

describe('sleepDepthFor', () => {
  it('is 0 while awake and grows with the time asleep', () => {
    const at = (asleepMs: number): number => sleepDepthFor({ asleepMs, sleepiness: 0.6, energy: 0.4 });
    expect(at(0)).toBe(0);
    expect(at(-5)).toBe(0);
    expect(at(30_000)).toBeLessThan(at(3 * 60_000));
    expect(at(3 * 60_000)).toBeLessThan(at(20 * 60_000));
    expect(at(20 * 60_000)).toBeLessThanOrEqual(1);
  });

  it('is deeper for a sleepy, tired cat and always within 0..1', () => {
    const ms = 5 * 60_000;
    expect(sleepDepthFor({ asleepMs: ms, sleepiness: 0.9, energy: 0.1 })).toBeGreaterThan(sleepDepthFor({ asleepMs: ms, sleepiness: 0.1, energy: 0.9 }));
    for (const v of [sleepDepthFor({ asleepMs: Number.NaN, sleepiness: 2, energy: -1 }), sleepDepthFor({ asleepMs: 1e12, sleepiness: 1, energy: 0 }), sleepDepthFor({ asleepMs: 1000, sleepiness: Number.NaN, energy: Number.NaN })]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});
