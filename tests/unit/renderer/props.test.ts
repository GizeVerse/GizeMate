// The overlay renderer's Living Companion extras: snapshot validation of the optional fields (old and
// new snapshots, malformed fields dropped one by one) and the laser dot (src/renderer/overlay/props.ts).
import { describe, expect, it } from 'vitest';
import type { CatRenderState } from '../../../src/shared/cat';
import { drawLaser, laserBounds } from '../../../src/renderer/overlay/props';
import { isRenderState } from '../../../src/renderer/overlay/validate';
import type { Ctx2D } from '../../../src/renderer/overlay/cat/draw';

function base(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    seq: 1,
    t: 100,
    x: 50,
    y: 60,
    snap: false,
    scale: 1,
    facing: 1,
    state: 'idle',
    clip: 'stand',
    clipStartedAt: 0,
    speed: 0,
    vy: 0,
    look: null,
    arousal: 0.2,
    contentment: 0.5,
    emote: null,
    emoteStartedAt: 0,
    opacity: 1,
    visible: true,
    skin: 'ginger',
    style: 'smooth',
    shadow: true,
    animSpeed: 1,
    ...extra,
  };
}

/** A recording 2D context: every method is a no-op that is logged, every property assignable. */
function fakeCtx(): { ctx: Ctx2D; calls: string[]; log: [string, unknown[]][] } {
  const calls: string[] = [];
  const log: [string, unknown[]][] = [];
  const assigned: Record<string, unknown> = {};
  const ctx = new Proxy(assigned, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === 'createRadialGradient') return () => ({ addColorStop: () => undefined });
      return (...args: unknown[]) => {
        calls.push(key);
        log.push([key, args]);
        return undefined;
      };
    },
    set(target, key: string, value) {
      target[key] = value;
      return true;
    },
  }) as unknown as Ctx2D;
  return { ctx, calls, log };
}

describe('render snapshot validation: Living Companion fields', () => {
  it('accepts an old snapshot without any of the new fields', () => {
    const s = base();
    expect(isRenderState(s)).toBe(true);
    expect('mood' in s).toBe(false);
  });

  it('accepts a full new snapshot and keeps its fields', () => {
    const s = base({ mood: 'happy', sleepDepth: 0.5, laser: { x: 3, y: 4 }, reducedMotion: true });
    expect(isRenderState(s)).toBe(true);
    expect(s.mood).toBe('happy');
    expect(s.sleepDepth).toBe(0.5);
    expect(s.laser).toEqual({ x: 3, y: 4 });
    expect(s.reducedMotion).toBe(true);
    expect((s as unknown as CatRenderState).laser).toEqual({ x: 3, y: 4 });
  });

  it('drops a bad mood, sleepDepth, laser or reducedMotion without losing the frame', () => {
    const s = base({ mood: 'ecstatic', sleepDepth: 3, laser: { x: Number.NaN, y: 1 }, reducedMotion: 'yes' });
    expect(isRenderState(s)).toBe(true);
    expect('mood' in s).toBe(false);
    expect('sleepDepth' in s).toBe(false);
    expect(s.laser).toBeNull();
    expect('reducedMotion' in s).toBe(false);
    const t = base({ laser: 'x' });
    expect(isRenderState(t)).toBe(true);
    expect(t.laser).toBeNull();
  });
});

describe('laser dot', () => {
  it('has padded bounds around the dot and none for a broken position', () => {
    const r = laserBounds(100, 200)!;
    expect(r.x).toBeLessThan(100 - 5);
    expect(r.x + r.width).toBeGreaterThan(100 + 5);
    expect(laserBounds(Number.NaN, 0)).toBeNull();
  });

  it('draws a dot, pulsing only when motion is not reduced', () => {
    const radii = (reducedMotion: boolean): Set<unknown> => {
      const seen = new Set<unknown>();
      for (let t = 0; t < 300; t += 11) {
        const { ctx, calls, log } = fakeCtx();
        drawLaser(ctx, 10, 10, { t, reducedMotion });
        expect(calls).toContain('fill');
        // Every save is paired with a restore.
        expect(calls.filter((c) => c === 'save').length).toBe(calls.filter((c) => c === 'restore').length);
        // The dot itself is the last full-circle arc but one (glow, dot, glint): record the dot's radius.
        const arcs = log.filter(([k]) => k === 'arc');
        seen.add(arcs[1]![1][2]);
      }
      return seen;
    };
    expect(radii(true).size).toBe(1);
    expect(radii(false).size).toBeGreaterThan(1);
    expect(() => drawLaser(fakeCtx().ctx, Number.NaN, 1, { t: 0, reducedMotion: false })).not.toThrow();
  });
});
