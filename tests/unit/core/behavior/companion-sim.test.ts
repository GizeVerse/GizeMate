// The Living Companion inside the sim: mood, sleep depth, the chosen personality and the companion's
// sound switch.
import { describe, expect, it } from 'vitest';
import { MOODS } from '../../../../src/shared/companion';
import type { Settings } from '../../../../src/shared/settings';
import { nearestPersonality } from '../../../../src/core/behavior/personalityProfiles';
import { Harness, baseSettings, WAKE_MS } from './fixtures';

function settingsFor(tweak: (s: Settings) => void = () => undefined): Settings {
  const s = baseSettings();
  tweak(s);
  return s;
}

/** A harness with the launch nap over and the cat up. */
function awake(tweak?: (s: Settings) => void, seed = 3): Harness {
  const h = new Harness({ seed, settings: settingsFor(tweak) });
  h.run(WAKE_MS + 1500, 50);
  return h;
}

const acting = (h: Harness): ReturnType<Harness['sim']['serialize']>['traits'] =>
  (h.sim as unknown as { traits: ReturnType<Harness['sim']['serialize']>['traits'] }).traits;

describe('sleep depth', () => {
  it('grows while it sleeps and is zero awake', () => {
    const h = awake();
    expect(h.last?.sleepDepth).toBe(0);
    h.step([{ type: 'command.sleep' }], 33);
    expect(h.runUntil((o) => o.state === 'sleeping', 20_000, 50)).toBe(true);
    const early = h.last?.sleepDepth ?? 0;
    h.run(120_000, 100);
    expect(h.last?.sleepDepth ?? 0).toBeGreaterThan(early);
    expect(h.last?.sleepDepth ?? 0).toBeLessThanOrEqual(1);
  });
});

describe('mood and status', () => {
  it('reports a mood always, and the status accessor is consistent', () => {
    const h = awake();
    const st = h.sim.companionStatus();
    expect(st.personalityIsAuto).toBe(true);
    expect(st.nearestPersonality).toBe(nearestPersonality(h.sim.serialize().traits));
    expect(h.last?.mood).toBe(st.mood);
    expect(Object.keys(st).sort()).toEqual(['mood', 'nearestPersonality', 'personalityIsAuto']);
  });

  it('only ever reports a known mood', () => {
    const h = awake();
    h.keepOutputs = true;
    h.run(120_000, 100);
    expect(h.outputs.length).toBeGreaterThan(0);
    for (const o of h.outputs) expect(MOODS).toContain(o.mood);
  });
});

describe('personality', () => {
  it('a chosen personality is reported as chosen and never changes the persisted traits', () => {
    const born = new Harness({ seed: 5, settings: settingsFor() }).sim.serialize().traits;
    const h = awake((s) => {
      s.companion.personality = 'lazy';
    }, 5);
    const st = h.sim.companionStatus();
    expect(st.personalityIsAuto).toBe(false);
    expect(st.nearestPersonality).toBe('lazy');
    h.run(10 * 60_000, 200);
    expect(h.sim.serialize().traits).toEqual(born);
    expect(nearestPersonality(acting(h))).toBe('lazy');
  });

  it('a settings change applies the new personality at once, and auto returns the born traits', () => {
    const h = awake();
    const born = h.sim.serialize().traits;
    h.sim.updateSettings(settingsFor((s) => (s.companion.personality = 'shy')));
    expect(nearestPersonality(acting(h))).toBe('shy');
    expect(h.sim.companionStatus().nearestPersonality).toBe('shy');
    h.sim.updateSettings(settingsFor());
    expect(acting(h)).toEqual(born);
    expect(h.sim.companionStatus().personalityIsAuto).toBe(true);
  });

  it('adopting or resetting a cat re-derives the personality from the new cat', () => {
    const h = awake((s) => (s.companion.personality = 'calm'));
    const other = new Harness({ seed: 9, settings: settingsFor() });
    other.run(WAKE_MS, 50);
    h.sim.adoptCat(other.sim.serialize());
    h.step([], 33);
    expect(nearestPersonality(acting(h))).toBe('calm');
    h.sim.resetPersonality();
    h.step([], 33);
    expect(nearestPersonality(acting(h))).toBe('calm');
  });

  it('named personalities change what the cat does, and a seeded auto run is repeatable', () => {
    const run = (p: Settings['companion']['personality']): string => {
      const h = new Harness({ seed: 21, settings: settingsFor((s) => (s.companion.personality = p)) });
      const parts: string[] = [];
      h.run(120_000, 100, () => {
        const o = h.last;
        if (o) parts.push(`${o.state}:${o.clip}:${Math.round(o.x)}`);
      });
      return parts.join('|');
    };
    expect(run('auto')).toBe(run('auto'));
    expect(run('energetic')).not.toBe(run('lazy'));
  });
});

describe('the companion sound switch', () => {
  /** Strokes an awake cat for a while and returns the cue kinds heard. */
  const strokes = (tweak: (s: Settings) => void): string[] => {
    const h = awake(tweak);
    h.keepOutputs = true;
    h.run(8000, 33, (hh, i) => (i % 9 === 0 ? [{ type: 'pointer.pet', at: { x: hh.last?.x ?? 0, y: (hh.last?.y ?? 0) - 30 }, strength: 0.9 }] : []));
    return h.outputs.flatMap((o) => (o.sound ? [o.sound.kind] : []));
  };

  it('purrs with sound on, and is silent with sound off or the companion sounds off', () => {
    expect(
      strokes((s) => {
        s.sound.enabled = true;
        s.sound.cat = true;
      }),
    ).toContain('purr');
    expect(
      strokes((s) => {
        s.sound.enabled = true;
        s.sound.cat = false;
      }),
    ).toEqual([]);
    expect(strokes(() => undefined)).toEqual([]);
  });
});
