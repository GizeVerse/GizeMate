// The per-character movement hints from the sim to the screen (1.7.0): body size and opacity, stances,
// hops and the temporary marks (trail, portals). The hit rects and the dirty rect follow the size,
// a swallowed body takes no click, a bad hint never costs the frame, and the cat sends none.
import { describe, expect, it } from 'vitest';
import { displaysShowingCat, hiddenRenderState, mapRenderState, presenceRectPx, bodyMargins, type RenderMapContext } from '../../../src/main/overlay/renderMapping';
import { createMockCtx } from './mockCtx';
import { MAX_BODY_EFFECTS, type AnimClip, type CatRenderState } from '../../../src/shared/cat';
import { CHARACTERS } from '../../../src/shared/characters/registry';
import { CatScene, type DeviceRect } from '../../../src/renderer/overlay/scene';
import { seededRandom } from '../../../src/renderer/overlay/cat/math';
import { isRenderState } from '../../../src/renderer/overlay/validate';
import { defaultSettings } from '../../../src/shared/settings';
import type { SimOutput } from '../../../src/shared/sim';
import { display } from '../core/behavior/fixtures';

function state(clip: AnimClip, extra: Partial<CatRenderState> = {}): CatRenderState {
  return { seq: 1, t: 0, x: 400, y: 300, snap: false, scale: 1, facing: 1, state: 'idle', clip, clipStartedAt: 0, speed: 0, vy: 0, look: null, arousal: 0.3, contentment: 0.5, emote: null, emoteStartedAt: 0, opacity: 1, visible: true, skin: '', style: 'smooth', shadow: false, animSpeed: 1, ...extra };
}

function played(clip: AnimClip, extra: Partial<CatRenderState>, ms = 600): CatScene {
  const scene = new CatScene(seededRandom(3));
  for (let t = 0; t <= ms; t += 16) {
    const s = state(clip, { ...extra, t });
    scene.update({ x: s.x, y: s.y, state: s, simTime: t, dtMs: t === 0 ? 0 : 16, snapped: t === 0 });
  }
  return scene;
}

const rectOf = (scene: CatScene): DeviceRect => scene.deviceRect(1, { x: 0, y: 0, w: 0, h: 0 });

describe('the scene', () => {
  it('scales the whole body, its hit rects and bounds about the anchor', () => {
    const one = played('float', { character: 'ghost' });
    const big = played('float', { character: 'ghost', bodyScale: 1.4 });
    expect(big.bounds.width).toBeGreaterThan(one.bounds.width * 1.3);
    expect(big.hitRects[0]!.height).toBeGreaterThan(one.hitRects[0]!.height * 1.3);
    expect(rectOf(big).h).toBeGreaterThan(rectOf(one).h);
  });

  it('a swallowed body takes no click and is not drawn; its portal still is', () => {
    const gone = played('vanish', { character: 'alien', bodyAlpha: 0, effects: [{ kind: 'portal', x: 900, y: 200, size: 44, alpha: 1 }] });
    expect(gone.hitCount).toBe(0);
    expect(gone.isVisible).toBe(true);
    const r = rectOf(gone);
    expect(r.x + r.w).toBeGreaterThan(920);
    const m = createMockCtx(1280, 720);
    gone.draw(m.ctx, 1, null);
    expect(m.calls.some((c) => c.name === 'ellipse')).toBe(true);
    const there = played('stand', { character: 'alien', bodyAlpha: 0.6 });
    expect(there.hitCount).toBeGreaterThan(0);
  });

  it('switching the character leaves nothing of the old one: no marks, no size, no faded body', () => {
    const scene = played('stand', { character: 'alien', bodyScale: 1.4, bodyAlpha: 0, effects: [{ kind: 'portal', x: 900, y: 200, size: 44, alpha: 1 }] });
    const plain = state('stand', { t: 700 });
    scene.update({ x: plain.x, y: plain.y, state: plain, simTime: 700, dtMs: 16, snapped: true });
    expect(scene.hitCount).toBeGreaterThan(0);
    const r = rectOf(scene);
    expect(r.x + r.w).toBeLessThan(600);
    const m = createMockCtx(1280, 720);
    scene.draw(m.ctx, 1, null);
    expect(m.calls.length).toBeGreaterThan(0);
  });

  it('draws a hop as high as the sim drew it', () => {
    const low = played('hop', { character: 'rabbit', speed: 1, hop: { phase: 0.6, height: 6, rate: 0 } });
    const high = played('hop', { character: 'rabbit', speed: 1, hop: { phase: 0.6, height: 34, rate: 0 } });
    expect(low.bounds.y - high.bounds.y).toBeGreaterThan(18);
  });

  it('a monkey gripping upside down hangs its feet at the held line', () => {
    const flip = played('swing', { character: 'monkey', stance: 'hang-flip' }, 1500);
    const upright = played('swing', { character: 'monkey', stance: 'hang' }, 1500);
    for (const s of [flip, upright]) {
      // The body hangs under the anchor (the held line): nothing reaches far above it.
      expect(s.bounds.y).toBeGreaterThan(300 - 24);
      expect(s.bounds.y + s.bounds.height).toBeGreaterThan(300 + 60);
    }
  });
});

const ctx: RenderMapContext = { seq: 3, toLocalDip: (p) => ({ x: p.x / 2, y: p.y / 2 }), scaleFactor: 2, forceSnap: false, hidden: false, simNow: 5000 };
const out = (over: Partial<SimOutput> = {}): SimOutput => ({ x: 400, y: 600, facing: 1, state: 'idle', clip: 'sit', clipStartedAt: 10, speed: 0, vy: 0, look: null, arousal: 0.4, contentment: 0.7, emote: null, emoteStartedAt: 0, opacity: 1, visible: true, snap: false, displayId: '1', support: { kind: 'floor', displayId: '1' }, boundsPx: { x: 358, y: 536, width: 84, height: 64 }, nextTickMs: 33, requests: [], ...over });
const appearance = defaultSettings().appearance;

describe('the render mapping', () => {
  it('carries nothing of it for a sim that sends none (the cat), and keeps its shadow', () => {
    const s = mapRenderState(out(), appearance, ctx);
    for (const k of ['bodyScale', 'bodyAlpha', 'stance', 'hop', 'effects']) expect(k in s, k).toBe(false);
    expect(s.shadow).toBe(appearance.shadow);
  });

  it('maps the marks into the overlay, drops the shadow off the ground and clears marks on a hidden frame', () => {
    const s = mapRenderState(out({ support: { kind: 'flight', mode: 'hover' }, bodyScale: 1.2, bodyAlpha: 0.5, stance: 'scare', effects: Array.from({ length: 40 }, (_v, i) => ({ kind: 'trail' as const, x: 100 + i, y: 600, size: 15, alpha: 1 })) }), appearance, ctx);
    expect(s).toMatchObject({ bodyScale: 1.2, bodyAlpha: 0.5, stance: 'scare', shadow: false });
    expect(s.effects).toHaveLength(MAX_BODY_EFFECTS);
    expect(s.effects![0]).toEqual({ kind: 'trail', x: 50, y: 300, size: 15, alpha: 1 });
    expect(hiddenRenderState(s, 4, 6000).effects).toEqual([]);
  });

  it('shows a display that only holds a mark', () => {
    const displays = [display('1', 0, 0, 1920, 1080), display('2', 1920, 0, 1920, 1080)];
    const away = out({ effects: [{ kind: 'portal', x: 3000, y: 300, size: 44, alpha: 1 }] });
    expect([...displaysShowingCat(away, displays, appearance, false)].sort()).toEqual(['1', '2']);
    expect([...displaysShowingCat(out(), displays, appearance, false)]).toEqual(['1']);
  });

  it('the presence rect of every character holds the cat-sized one around its anchor', () => {
    const catOut = out({ boundsPx: { x: 400 - 42, y: 600 - 64, width: 84, height: 64 } });
    const cat = presenceRectPx(catOut, appearance, 1);
    for (const m of CHARACTERS.filter((c) => c.movement !== undefined)) {
      const w = m.body.widthDip;
      const h = m.body.heightDip;
      const r = presenceRectPx(out({ boundsPx: { x: 400 - w / 2, y: 600 - h, width: w, height: h } }), appearance, 1, bodyMargins(m));
      expect(r.x, m.id).toBeLessThanOrEqual(cat.x + 0.5);
      expect(r.y, m.id).toBeLessThanOrEqual(cat.y + 0.5);
      expect(r.x + r.width, m.id).toBeGreaterThanOrEqual(cat.x + cat.width - 0.5);
    }
  });
});

describe('the renderer guard', () => {
  it('keeps good hints and drops bad ones without dropping the frame', () => {
    const good = state('swing', { character: 'monkey', bodyScale: 1.3, bodyAlpha: 0.4, stance: 'hang-one', hop: { phase: 0.5, height: 20, rate: 2 }, effects: [{ kind: 'trail', x: 1, y: 2, size: 15, alpha: 0.5 }] });
    const copy = structuredClone(good);
    expect(isRenderState(copy)).toBe(true);
    expect(copy).toEqual(good);
    const bad = { ...state('stand'), bodyScale: -1, bodyAlpha: 7, stance: 'levitate', hop: { phase: 2 }, effects: [{ kind: 'laser', x: 0, y: 0, size: 1, alpha: 1 }, { kind: 'trail', x: Number.NaN, y: 0, size: 1, alpha: 1 }, { kind: 'trail', x: 0, y: 0, size: 1e6, alpha: 1 }] } as unknown as Record<string, unknown>;
    expect(isRenderState(bad)).toBe(true);
    for (const k of ['bodyScale', 'bodyAlpha', 'stance', 'hop']) expect(k in bad, k).toBe(false);
    expect(bad['effects']).toEqual([]);
    const notAList = { ...state('stand'), effects: 'many' } as unknown as Record<string, unknown>;
    expect(isRenderState(notAList)).toBe(true);
    expect('effects' in notAList).toBe(false);
  });
});
