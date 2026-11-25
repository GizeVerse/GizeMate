// The robot renderer: every clip, facing, palette and stance draws finite, balanced and inside its
// dirty rect; hit rects cover the body and never the flames; boosters, expressions, gaze, blinking,
// reduced motion, pixel mode, the pendant, determinism and hostile input all behave.
import { describe, expect, it } from 'vitest';
import { ANIM_CLIPS, HIT_FRONT_EXTENT_DIP, type AnimClip, type CatRenderState, type RenderStyle } from '../../../../src/shared/cat';
import { ROBOT_MODULE } from '../../../../src/shared/characters/robot';
import { resolveForCharacter } from '../../../../src/core/behavior/character';
import type { AnimInput } from '../../../../src/renderer/overlay/cat/animator';
import { seededRandom } from '../../../../src/renderer/overlay/cat/math';
import { createRobotRenderer, RobotRenderer } from '../../../../src/renderer/overlay/characters/robot';
import { ROBOT_PALETTES } from '../../../../src/renderer/overlay/characters/robot/palettes';
import { MAX_HIT_RECTS, type GeometryCollector } from '../../../../src/renderer/overlay/character/types';
import { isFullRateClip } from '../../../../src/renderer/overlay/frameRate';
import { CatScene, type DeviceRect, type Layer } from '../../../../src/renderer/overlay/scene';
import { boxInside, createExtentCtx, type Box } from '../extentCtx';
import { createMockCtx } from '../mockCtx';

const DT = 1000 / 60;
const DRAW = { outline: 1.6, shadow: false, pixelsPerUnit: 1, skin: 'steel' } as const;

function input(clip: AnimClip, extra: Partial<AnimInput> = {}): AnimInput {
  return { clip, clipStartedAt: 0, sleeping: clip === 'sleep', speed: 0, vy: 0, lookX: 0, lookY: 0, hasLook: false, arousal: 0.3, contentment: 0.5, animSpeed: 1, ...extra };
}

function state(clip: AnimClip, t: number, extra: Partial<CatRenderState> = {}): CatRenderState {
  return { seq: Math.round(t), t, x: 400, y: 300, snap: false, scale: 1, facing: 1, state: clip === 'sleep' ? 'sleeping' : 'idle', clip, clipStartedAt: 0, speed: clip === 'walk' ? 0.8 : clip === 'run' ? 2.5 : 0, vy: 0, look: { x: 450, y: 250 }, arousal: 0.4, contentment: 0.5, emote: null, emoteStartedAt: 0, opacity: 1, visible: true, skin: 'steel', style: 'smooth', shadow: true, animSpeed: 1, character: 'robot', ...extra };
}

function run(r: RobotRenderer, clip: AnimClip, ms: number, extra: Partial<AnimInput> = {}, from = 0): void {
  for (let t = from; t <= from + ms; t += DT) r.advance(input(clip, extra), t, t === 0 ? 0 : DT, 0, 0);
}

interface B4 {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function collect(r: RobotRenderer): { hits: B4; all: B4; roles: Set<number> } {
  const empty = (): B4 => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const hits = empty();
  const all = empty();
  const roles = new Set<number>();
  const grow = (b: B4, x: number, y: number, rad: number): void => {
    b.x0 = Math.min(b.x0, x - rad);
    b.y0 = Math.min(b.y0, y - rad);
    b.x1 = Math.max(b.x1, x + rad);
    b.y1 = Math.max(b.y1, y + rad);
  };
  const g: GeometryCollector = {
    add(x, y, rad, hit) {
      grow(all, x, y, rad);
      if (hit >= 0 && hit < MAX_HIT_RECTS) {
        grow(hits, x, y, rad);
        roles.add(hit);
      }
    },
    addGround() {},
  };
  r.measure(g);
  return { hits, all, roles };
}

const frames = (r: RobotRenderer, skin = 'steel'): string => {
  const m = createMockCtx();
  r.draw(m.ctx, { ...DRAW, skin });
  expect(m.nonFinite).toEqual([]);
  expect(m.depth()).toBe(0);
  return JSON.stringify(m.calls.map((c) => c.args.map((a) => (typeof a === 'number' ? Math.round(a * 10) : a))));
};

/** The fill colours one draw used. */
function colours(r: RobotRenderer): Set<string> {
  const seen = new Set<string>();
  const ctx = new Proxy(createMockCtx().ctx, {
    set(target, key, value) {
      if (key === 'fillStyle') seen.add(String(value));
      return Reflect.set(target, key, value);
    },
  });
  r.draw(ctx, DRAW);
  return seen;
}
const FLAME = '#ff7a1f';
const STEAM = '#b4bfcb';

describe('robot renderer: the whole vocabulary', () => {
  it('draws finite, balanced and inside the dirty rect over time, in both facings, every palette and style, flying or not', () => {
    const failures: string[] = [];
    const skins = [...Object.keys(ROBOT_PALETTES), 'no-such-palette'];
    for (const style of ['smooth', 'pixel'] as RenderStyle[]) {
      for (const clip of ANIM_CLIPS) {
        for (const facing of [1, -1] as const) {
          const skin = skins[(ANIM_CLIPS.indexOf(clip) + (facing === 1 ? 0 : 2)) % skins.length]!;
          const rocket = clip === 'jump' || clip === 'fall' || clip === 'crouch';
          const scene = new CatScene(seededRandom(3));
          const main = createExtentCtx();
          const lay = createExtentCtx();
          const layer: Layer = { canvas: {} as CanvasImageSource, ctx: lay.ctx };
          const rect: DeviceRect = { x: 0, y: 0, w: 0, h: 0 };
          const mock = createMockCtx();
          for (let t = 0; t <= 1900; t += 50) {
            const s = state(clip, t, { facing, skin, style, accessory: t % 200 === 0 ? 'heartPendant' : undefined, ...(rocket && facing === 1 ? { stance: 'rocket' as const } : {}) });
            scene.update({ x: s.x + t * 0.05, y: s.y, state: s, simTime: t, dtMs: t === 0 ? 0 : 50, snapped: t === 0 });
            const tag = `${style}/${clip}/f${facing}/${skin}@${t}`;
            if (scene.hitCount < 1 || scene.hitCount > MAX_HIT_RECTS) failures.push(`${tag}: hitCount ${scene.hitCount}`);
            const b = scene.bounds;
            if (![b.x, b.y, b.width, b.height].every(Number.isFinite)) failures.push(`${tag}: bounds`);
            for (let i = 0; i < scene.hitCount; i++) {
              const h = scene.hitRects[i]!;
              if (!(h.width > 0 && h.height > 0)) failures.push(`${tag}: empty hit ${i}`);
              if (h.x < b.x - 0.01 || h.y < b.y - 0.01 || h.x + h.width > b.x + b.width + 0.01 || h.y + h.height > b.y + b.height + 0.01) failures.push(`${tag}: hit ${i} outside bounds`);
              if (h.width > 90 || h.height > 90) failures.push(`${tag}: hit ${i} oversized ${h.width}x${h.height}`);
            }
            main.reset();
            lay.reset();
            scene.deviceRect(1, rect);
            scene.draw(main.ctx, 1, () => layer);
            const px = (bx: Box): Box => ({ x0: Math.floor(bx.x0), y0: Math.floor(bx.y0), x1: Math.ceil(bx.x1), y1: Math.ceil(bx.y1) });
            if (!boxInside(px(main.box), rect)) failures.push(`${tag}: painted ${JSON.stringify(px(main.box))} outside ${JSON.stringify(rect)}`);
            if (style === 'smooth' && t % 300 === 0) scene.draw(mock.ctx, 1, null);
          }
          if (mock.nonFinite.length > 0) failures.push(`${style}/${clip}/f${facing}: non-finite draw args`);
          if (mock.depth() !== 0) failures.push(`${style}/${clip}/f${facing}: unbalanced save/restore`);
        }
      }
    }
    expect(failures.slice(0, 12)).toEqual([]);
  });

  it('native clips look different from one another (authored motion, not stand poses)', () => {
    const seen = new Map<string, AnimClip>();
    for (const clip of ROBOT_MODULE.clips) {
      const r = new RobotRenderer(seededRandom(4));
      run(r, clip, 700, { speed: clip === 'walk' || clip === 'run' ? 1 : 0 });
      const s = frames(r);
      expect(seen.has(s), `${clip} draws exactly like ${String(seen.get(s))}`).toBe(false);
      seen.set(s, clip);
    }
  });
});

describe('robot renderer: geometry', () => {
  it('stands within its nominal size, uses seven hit roles and keeps its feet on the ground', () => {
    const r = new RobotRenderer(seededRandom(2));
    run(r, 'stand', 1500);
    const g = collect(r);
    expect([...g.roles].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(g.hits.x1 - g.hits.x0).toBeLessThanOrEqual(ROBOT_MODULE.body.widthDip);
    expect(g.hits.y1 - g.hits.y0).toBeGreaterThan(ROBOT_MODULE.body.heightDip * 0.9);
    expect(-g.hits.y0).toBeLessThanOrEqual(ROBOT_MODULE.body.heightDip + 10);
    expect(g.hits.y1).toBeGreaterThan(-3);
    expect(g.hits.y1).toBeLessThan(4);
  });

  it('never reaches further ahead than the module (or the shared defaults) declares', () => {
    const extents = ROBOT_MODULE.body.hitFrontExtentDip;
    const over: string[] = [];
    for (const clip of ANIM_CLIPS) {
      const native = resolveForCharacter(ROBOT_MODULE, clip);
      const limit = extents[clip] ?? extents[native] ?? (HIT_FRONT_EXTENT_DIP as Readonly<Record<string, number>>)[clip];
      if (limit === undefined) continue;
      const r = new RobotRenderer(seededRandom(7));
      let front = 0;
      for (let t = 0; t <= 2500; t += DT) {
        r.advance(input(native), t, t === 0 ? 0 : DT, 0, 0);
        front = Math.max(front, collect(r).hits.x1);
      }
      if (front > limit) over.push(`${clip}: ${front.toFixed(1)} > ${limit}`);
    }
    expect(over).toEqual([]);
  });
});

describe('robot renderer: boosters', () => {
  it('blows flames under the pack only while flying on them; they are drawn, never clickable', () => {
    const r = new RobotRenderer(seededRandom(5));
    run(r, 'jump', 600);
    expect(r.pose.thrust).toBe(0);
    const quiet = collect(r);
    run(r, 'jump', 600, { stance: 'rocket' }, 700);
    expect(r.pose.thrust).toBeGreaterThan(0.9);
    const hot = collect(r);
    expect(hot.all.y1).toBeGreaterThan(quiet.all.y1 + 10);
    // The clickable region stays on the body: the flames add nothing below the boots.
    expect(hot.hits.y1).toBeLessThan(4);
    expect(colours(r)).toContain(FLAME);
    run(r, 'land', 1500, {}, 1400);
    expect(r.pose.thrust).toBe(0);
    expect(colours(r)).not.toContain(FLAME);
  });

  it('ignites weakly, bursts fully and brakes in between', () => {
    const level = (clip: AnimClip): number => {
      const r = new RobotRenderer(seededRandom(5));
      run(r, clip, 700, { stance: 'rocket' });
      return r.pose.thrust;
    };
    expect(level('crouch')).toBeGreaterThan(0.2);
    expect(level('crouch')).toBeLessThan(level('fall'));
    expect(level('fall')).toBeLessThan(level('jump'));
  });

  it('settles on landing with a squash that dies away', () => {
    const r = new RobotRenderer(seededRandom(5));
    run(r, 'fall', 600);
    let low = 1;
    for (let t = 700; t < 1600; t += DT) {
      r.advance(input('land', { clipStartedAt: 700, impact: 1 }), t, DT, 0, 0);
      low = Math.min(low, r.pose.sy);
    }
    expect(low).toBeLessThan(0.98);
    expect(Math.abs(r.pose.sy - 1)).toBeLessThan(0.01);
  });
});

describe('robot renderer: face and life', () => {
  const at = (clip: AnimClip, extra: Partial<AnimInput> = {}, ms = 800): RobotRenderer => {
    const r = new RobotRenderer(seededRandom(11));
    run(r, clip, ms, extra);
    return r;
  };

  it('shapes its eyes: happy arcs when petted, shut asleep, wide when startled, slanted when annoyed', () => {
    expect(at('petted').pose.happy).toBeGreaterThan(0.9);
    expect(at('sleep').pose.eye).toBeLessThan(0.05);
    expect(at('startle', {}, 300).pose.wide).toBeGreaterThan(0.8);
    expect(at('annoyed').pose.annoy).toBeGreaterThan(0.9);
    expect(at('stand', { mood: 'sleepy' }).pose.eye).toBeLessThan(0.75);
  });

  it('looks toward the pointer with its eyes and head', () => {
    const right = at('stand', { hasLook: true, lookX: 200, lookY: -150 });
    const left = at('stand', { hasLook: true, lookX: -200, lookY: -10 });
    expect(right.animator.gazeX).toBeGreaterThan(0.5);
    expect(left.animator.gazeX).toBeLessThan(-0.5);
    expect(right.animator.gazeY).toBeLessThan(left.animator.gazeY);
    expect(right.pose.turn).toBeGreaterThan(left.pose.turn);
  });

  it('blinks at uneven intervals', () => {
    const r = new RobotRenderer(seededRandom(9));
    const shut: number[] = [];
    let was = false;
    for (let t = 0; t < 90_000; t += DT) {
      r.advance(input('stand'), t, t === 0 ? 0 : DT, 0, 0);
      const closed = r.pose.eye < 0.15;
      if (closed && !was) shut.push(t);
      was = closed;
    }
    expect(shut.length).toBeGreaterThan(10);
    const gaps = shut.slice(1).map((t, i) => Math.round((t - shut[i]!) / 250));
    expect(new Set(gaps).size).toBeGreaterThan(4);
  });

  it('plays idle routines without asking for the full frame rate, and rests still when asleep', () => {
    const scene = new CatScene(seededRandom(8));
    let fast = 0;
    let frames60 = 0;
    for (let t = 0; t <= 60_000; t += 33) {
      const s = state('stand', t, { look: null });
      scene.update({ x: s.x, y: s.y, state: s, simTime: t, dtMs: t === 0 ? 0 : 33, snapped: t === 0 });
      frames60++;
      if (t > 1000 && scene.frameIntervalMs(s.x, s.y, s) === 0) fast++;
    }
    expect(fast / frames60).toBeLessThan(0.08);
    for (let t = 60_000; t <= 90_000; t += 50) {
      const s = state('sleep', t, { clipStartedAt: 60_000, look: null });
      scene.update({ x: s.x, y: s.y, state: s, simTime: t, dtMs: 50, snapped: false });
      if (t > 64_000) expect(scene.frameIntervalMs(s.x, s.y, s), `@${t}`).toBeGreaterThanOrEqual(50);
    }
    expect(isFullRateClip('sleep')).toBe(false);
  });

  it('cross-fades between clips instead of jumping', () => {
    const r = new RobotRenderer(seededRandom(3));
    run(r, 'stand', 800);
    const before = r.pose.crouch;
    r.advance(input('hide', { clipStartedAt: 820 }), 820, DT, 0, 0);
    expect(r.blending).toBe(true);
    expect(Math.abs(r.pose.crouch - before)).toBeLessThan(2);
  });

  it('is calmer under reduced motion: smaller swings, no steam', () => {
    const swing = (reducedMotion: boolean): number => {
      const r = new RobotRenderer(seededRandom(6));
      let max = 0;
      for (let t = 0; t <= 2500; t += DT) {
        r.advance(input('shake', { reducedMotion }), t, t === 0 ? 0 : DT, 0, 0);
        max = Math.max(max, Math.abs(r.pose.offX));
      }
      return max;
    };
    expect(swing(true)).toBeLessThan(swing(false) * 0.4);
    expect(colours(at('land', {}, 250))).toContain(STEAM);
    expect(colours(at('land', { reducedMotion: true }, 250))).not.toContain(STEAM);
  });

  it('is deterministic for a seed and survives hostile input', () => {
    const a = new RobotRenderer(seededRandom(21));
    const b = new RobotRenderer(seededRandom(21));
    for (const r of [a, b]) run(r, 'stand', 12_000, { hasLook: true, lookX: 40, lookY: -40 });
    expect(frames(a)).toBe(frames(b));
    const h = createRobotRenderer(() => Number.NaN) as RobotRenderer;
    h.advance(input('stand', { speed: Number.NaN, lookX: Infinity, lookY: Number.NaN, hasLook: true, animSpeed: Number.NaN, arousal: Number.NaN, contentment: Infinity, impact: Number.NaN, clipStartedAt: Number.NaN }), Number.NaN, Number.NaN, Number.NaN, Number.NaN);
    h.resetMotion();
    frames(h, 'nope');
    const g = collect(h);
    expect([g.all.x0, g.all.y0, g.all.x1, g.all.y1].every(Number.isFinite)).toBe(true);
  });
});
