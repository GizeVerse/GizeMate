// Each character's own movement in the whole simulation (real modules, seeded, SIMULATED desktop):
// long runs on a lived-in desktop (never stuck, never off the screen, its signature behaviours really
// happen and the others' do not), the interruptions (a grab, a pet, windows moving and closing,
// reduced motion) and rocket flight (the robot, and any module that declares it). The cat is covered
// by the golden (catGolden.test.ts).
import { describe, expect, it, vi } from 'vitest';
import type * as RegistryModule_ from '../../../../src/shared/characters/registry';
import type { CharacterModule } from '../../../../src/shared/characters/types';

type RegistryModule = typeof RegistryModule_;

const overrides = vi.hoisted(() => new Map<string, unknown>()) as Map<string, CharacterModule>;
vi.mock('../../../../src/shared/characters/registry', async (importOriginal) => {
  const original = await importOriginal<RegistryModule>();
  return { ...original, getCharacter: (id: never) => overrides.get(id) ?? original.getCharacter(id) };
});

import { needsHoverDwell } from '../../../../src/core/interaction/clickThrough';
import { MAX_BODY_EFFECTS } from '../../../../src/shared/cat';
import { FOX_MODULE } from '../../../../src/shared/characters/fox';
import { ROBOT_MODULE } from '../../../../src/shared/characters/robot';
import type { CharacterId } from '../../../../src/shared/characters/types';
import type { Rect } from '../../../../src/shared/geometry';
import type { SimEvent, SimOutput } from '../../../../src/shared/sim';
import { slow } from '../../../helpers/slowTimeout';
import { Harness, insideAnyWorkArea, settingsWith, SINGLE, WAKE_MS } from './fixtures';

const MIN = 60_000;
/** Low enough to leap to from the floor. */
const LOW: Rect = { x: 260, y: 420, width: 640, height: 300 };
const MID: Rect = { x: 1120, y: 300, width: 600, height: 340 };
const WINDOWS = { w1: LOW, w2: MID };

const supportOf = (o: SimOutput): string => (o.support.kind === 'surface' ? o.support.surfaceKind : o.support.kind === 'hang' ? `hang:${o.support.on}` : o.support.kind === 'flight' ? `flight:${o.support.mode}` : o.support.kind);
const center = (o: SimOutput | null): { x: number; y: number } => ({ x: o?.x ?? 0, y: (o?.y ?? 0) - 30 });
const signaturesStarted = (h: Harness): string[] => [...(h.sim as unknown as { sigLastAt: Map<string, number> }).sigLastAt.keys()];

interface Lived {
  outs: SimOutput[];
  supports: Set<string>;
  stances: Set<string>;
  signatures: Set<string>;
}

/**
 * A lived-in desktop: two windows (one moves, closes and comes back), a pointer that wanders in and
 * out, a pet now and then and an occasional drag with a toss.
 */
function live(character: CharacterId, seed: number, minutes: number): Lived {
  const h = new Harness({ seed, character });
  h.env = { windows: WINDOWS, undersides: true };
  const res: Lived = { outs: [], supports: new Set(), stances: new Set(), signatures: new Set() };
  const dt = 50;
  let busySince: number | null = null;
  let dragLeft = 0;
  const broken: string[] = [];
  h.run(minutes * MIN, dt, (hh, i) => {
    const o = hh.last;
    const t = i * dt;
    const phase = Math.floor(t / (3 * MIN)) % 4;
    const windows = phase === 1 ? { w1: LOW, w2: { ...MID, x: MID.x - Math.min(200, (t % (3 * MIN)) / 40) } } : phase === 2 ? { w1: LOW } : WINDOWS;
    const cursorOn = Math.floor(t / (2 * MIN)) % 3 === 0;
    hh.env = { windows, undersides: true, cursor: cursorOn ? { x: 960 + 700 * Math.sin(i / 300), y: 760 + 200 * Math.sin(i / 130), speed: 90 } : null, cursorIdleMs: 500, ...(hh.env.dragCursor && dragLeft > 0 ? { dragCursor: hh.env.dragCursor } : {}) };
    if (!o) return [];
    res.outs.push(o);
    res.supports.add(supportOf(o));
    if (o.stance) res.stances.add(o.stance);
    for (const id of signaturesStarted(hh)) res.signatures.add(id);
    // Always on the screen, and no manoeuvre lasts for ever (checked per tick, asserted once below).
    if (!insideAnyWorkArea(SINGLE, o.x, o.y, 2)) broken.push(`@${t} off screen ${o.x},${o.y} ${supportOf(o)}`);
    if (o.support.kind === 'hang' || o.support.kind === 'portal' || o.support.kind === 'stuck') {
      busySince ??= t;
      if (t - busySince >= 75_000) broken.push(`@${t} stuck in ${supportOf(o)}`);
    } else busySince = null;
    if ((o.effects?.length ?? 0) > MAX_BODY_EFFECTS) broken.push(`@${t} ${o.effects!.length} effects`);
    const events: SimEvent[] = [];
    // A pet every few minutes, a drag with a toss now and then.
    if (t % (4 * MIN) >= 3 * MIN && t % (4 * MIN) < 3 * MIN + 2000 && i % 9 === 0) events.push({ type: 'pointer.pet', at: center(o), strength: 0.7 });
    if (t % (5 * MIN) === 4 * MIN) {
      events.push({ type: 'pointer.dragStart', at: center(o) });
      dragLeft = 20;
      hh.env = { ...hh.env, dragCursor: { x: o.x, y: Math.max(120, o.y - 200) } };
    }
    if (dragLeft > 0) {
      dragLeft--;
      const at = hh.env.dragCursor ?? { x: o.x, y: o.y };
      hh.env = { ...hh.env, dragCursor: { x: Math.min(1900, Math.max(20, at.x + 25)), y: at.y } };
      if (dragLeft === 0) {
        events.push({ type: 'pointer.dragEnd', at: hh.env.dragCursor!, velocity: { x: 900, y: -500 } });
        delete hh.env.dragCursor;
      }
    }
    return events;
  });
  expect(broken.slice(0, 5), `${character} ${seed}`).toEqual([]);
  const info = h.sim.debugInfo();
  expect(info.invalidRequests, `${character} ${seed}: ${JSON.stringify(info.invalidSamples)}`).toBe(0);
  expect(info.eventErrors).toBe(0);
  // Never stuck: in every ten minutes it went somewhere, and nothing but sleeping or resting lasts three.
  const per = (10 * MIN) / dt;
  for (let from = 0; from + per <= res.outs.length; from += per) {
    const xs = res.outs.slice(from, from + per).map((o) => o.x);
    expect(Math.max(...xs) - Math.min(...xs), `${character} ${seed}: still from ${from}`).toBeGreaterThan(80);
  }
  let since = 0;
  const longest = new Map<string, number>();
  for (let i = 1; i < res.outs.length; i++) {
    const o = res.outs[i] as SimOutput;
    if (o.state !== res.outs[i - 1]!.state) since = i;
    if (o.state !== 'sleeping' && o.state !== 'resting') longest.set(o.state, Math.max(longest.get(o.state) ?? 0, (i - since) * dt));
  }
  for (const [state, ms] of longest) expect(ms, `${character} ${seed}: in ${state}`).toBeLessThan(3 * MIN);
  return res;
}

/** Two seeded half-hours of a character, merged. */
function lives(character: CharacterId, seeds: readonly number[] = [1, 2], minutes = 24): Lived {
  const all: Lived = { outs: [], supports: new Set(), stances: new Set(), signatures: new Set() };
  for (const seed of seeds) {
    const r = live(character, seed, minutes);
    for (const o of r.outs) all.outs.push(o);
    for (const k of ['supports', 'stances', 'signatures'] as const) for (const v of r[k]) all[k].add(v);
  }
  return all;
}

const has = (set: Set<string>, ...values: string[]): void => {
  for (const v of values) expect([...set], v).toContain(v);
};
const lacks = (set: Set<string>, ...values: string[]): void => {
  for (const v of values) expect([...set], v).not.toContain(v);
};
const NO_CLIMBING = ['windowSide', 'screenEdge', 'hang:screenSide', 'hang:screenTop', 'hang:underside'];

describe('a lived-in desktop, long seeded runs (SIMULATED)', () => {
  it('monkey: climbs, goes along the top of the screen and under windows, with its hanging poses', () => {
    const r = lives('monkey', [1, 3]);
    has(r.supports, 'floor', 'windowTop', 'hang:screenSide', 'hang:screenTop', 'hang:underside');
    has(r.signatures, 'topTraverse', 'underHang');
    expect(['hang-one', 'hang-flip'].some((s) => r.stances.has(s))).toBe(true);
    const top = r.outs.filter((o) => o.support.kind === 'hang' && o.support.on === 'screenTop');
    expect(Math.max(...top.map((o) => o.x)) - Math.min(...top.map((o) => o.x))).toBeGreaterThan(400);
    for (const o of top) expect(o.y).toBe(0);
    // Resting up there it keeps clear of the corners (the window controls).
    const resting = top.filter((x) => x.stance !== undefined && x.stance !== 'hang');
    expect(resting.length).toBeGreaterThan(20);
    for (const o of resting) {
      expect(o.x).toBeGreaterThanOrEqual(200);
      expect(o.x).toBeLessThanOrEqual(1720);
    }
    // The body hangs under the held line: so do its bounds.
    for (const o of top) expect(o.boundsPx.y).toBe(o.y);
    for (const o of r.outs) if (o.support.kind === 'hang') expect(needsHoverDwell(o.support)).toBe(true);
    lacks(r.supports, 'portal', 'flight:hover', 'stuck');
  }, slow(240_000));

  it('fox: never climbs, noses about on its own and circles the pointer', () => {
    const r = lives('fox', [1, 2]);
    lacks(r.supports, ...NO_CLIMBING, 'portal', 'flight:hover');
    has(r.signatures, 'ownErrand', 'circleRound');
    has(r.stances, 'sniff');
  }, slow(240_000));

  it('rabbit: hops of many heights, sniffs, never climbs', () => {
    const r = lives('rabbit', [1, 2]);
    lacks(r.supports, ...NO_CLIMBING, 'portal', 'flight:hover');
    has(r.signatures, 'sniffAbout', 'highJumps');
    has(r.stances, 'sniff');
    const heights = r.outs.flatMap((o) => (o.hop ? [o.hop.height] : []));
    expect(heights.length).toBeGreaterThan(500);
    expect(Math.min(...heights)).toBeLessThan(10);
    expect(Math.max(...heights)).toBeGreaterThan(24);
    expect(new Set(heights.map((v) => Math.round(v / 4))).size).toBeGreaterThanOrEqual(5);
    for (const o of r.outs) if (o.hop) expect(o.support.kind === 'floor' || o.support.kind === 'surface').toBe(true);
  }, slow(240_000));

  it('ghost: flies the whole screen without ground, fades and changes size within bounds', () => {
    const r = lives('ghost', [1, 2]);
    for (const s of r.supports) expect(['flight:hover', 'held']).toContain(s);
    has(r.signatures, 'freeFlight', 'vanishAppear', 'peekaboo');
    const air = r.outs.filter((o) => o.support.kind === 'flight');
    expect(Math.min(...air.map((o) => o.y))).toBeLessThan(350);
    expect(Math.max(...air.map((o) => o.y))).toBeGreaterThan(950);
    expect(air.filter((o) => o.y < 800).length / air.length).toBeGreaterThan(0.2);
    const alpha = r.outs.flatMap((o) => (o.bodyAlpha !== undefined ? [o.bodyAlpha] : []));
    const size = r.outs.flatMap((o) => (o.bodyScale !== undefined ? [o.bodyScale] : []));
    expect(Math.min(...alpha)).toBeLessThan(0.55);
    expect(Math.min(...alpha)).toBeGreaterThanOrEqual(0.33);
    expect(Math.min(...size)).toBeGreaterThanOrEqual(0.7);
    expect(Math.max(...size)).toBeLessThanOrEqual(1.46);
    expect(Math.max(...size)).toBeGreaterThan(1.2);
    // Resting, it ticks slowly like anyone.
    expect(air.some((o) => o.state === 'sleeping' && o.nextTickMs >= 100)).toBe(true);
  }, slow(240_000));

  it('slime: crawls, springs, leaves a short bounded trail that fades, never climbs', () => {
    const r = lives('slime', [1, 2]);
    lacks(r.supports, ...NO_CLIMBING, 'portal', 'flight:hover');
    has(r.signatures, 'crawlAbout', 'springJumps');
    has(r.stances, 'crawl');
    const marks = r.outs.map((o) => o.effects?.filter((e) => e.kind === 'trail').length ?? 0);
    expect(Math.max(...marks)).toBeGreaterThan(4);
    expect(Math.max(...marks)).toBeLessThanOrEqual(14);
    // Temporary: most of the time there is nothing left of it.
    expect(marks.filter((n) => n === 0).length / marks.length).toBeGreaterThan(0.4);
    expect(r.outs.every((o) => (o.effects ?? []).every((e) => e.alpha >= 0 && e.alpha <= 1))).toBe(true);
  }, slow(240_000));

  it('alien: gets up onto windows through portals, watches the pointer, never climbs', () => {
    const r = lives('alien', [1, 2]);
    lacks(r.supports, ...NO_CLIMBING, 'flight:hover', 'stuck');
    has(r.supports, 'portal', 'windowTop');
    has(r.signatures, 'portalVisit', 'teleportHop');
    has(r.stances, 'observe');
    // Every arrival up from the floor goes through a portal, not a jump.
    let climbs = 0;
    for (let i = 1; i < r.outs.length; i++) {
      const a = r.outs[i - 1]!;
      const b = r.outs[i]!;
      if (a.support.kind === 'floor' && supportOf(b) === 'windowTop' && Math.abs(a.y - b.y) > 200) climbs++;
    }
    expect(climbs).toBe(0);
    expect(r.outs.some((o) => o.effects?.some((e) => e.kind === 'portal'))).toBe(true);
    expect(r.outs.some((o) => o.bodyAlpha === 0 && o.boundsPx.width === 0)).toBe(true);
  }, slow(240_000));

  it('is deterministic: the same seed lives the same life', () => {
    const go = (): string => JSON.stringify(live('monkey', 5, 10).outs);
    expect(go()).toBe(go());
  }, slow(120_000));
});

// ---- interruptions and the particular behaviours -------------------------------------------------------

/** Runs until `pred` holds (nudging the signature clock so the wanted move comes soon); fails after `ms`. */
function until(h: Harness, pred: (o: SimOutput) => boolean, ms = 40 * MIN): SimOutput {
  expect(h.runUntil(pred, ms, 50), 'never happened').toBe(true);
  return h.last as SimOutput;
}

/** A harness whose character has only these signatures, so a wanted move comes up quickly. */
function only(character: CharacterId, base: CharacterModule, ids: string[], seed = 2): Harness {
  overrides.set(character, Object.freeze({ ...base, behavior: Object.freeze({ ...base.behavior, signatures: base.behavior.signatures.filter((s) => ids.includes(s.id)).map((s) => ({ ...s, weight: 30, cooldownMs: 1000, requires: {} })) }) }));
  const h = new Harness({ seed, character });
  overrides.delete(character);
  h.env = { windows: WINDOWS, undersides: true };
  h.run(WAKE_MS, 50);
  return h;
}

const real = async (): Promise<RegistryModule> => vi.importActual<RegistryModule>('../../../../src/shared/characters/registry');

describe('interrupting the monkey up there', () => {
  it('a grab takes it off the top of the screen at once, and it lands and carries on', async () => {
    const h = only('monkey', (await real()).getCharacter('monkey'), ['topTraverse']);
    const o = until(h, (x) => x.support.kind === 'hang' && x.support.on === 'screenTop');
    h.step([{ type: 'pointer.dragStart', at: { x: o.x, y: o.y + 40 } }]);
    h.env = { ...h.env, dragCursor: { x: 900, y: 400 } };
    h.run(600, 50);
    expect(h.last!.state).toBe('held');
    expect(h.last!.support.kind).toBe('held');
    h.step([{ type: 'pointer.dragEnd', at: { x: 900, y: 400 }, velocity: { x: 0, y: 0 } }]);
    h.env = { windows: WINDOWS, undersides: true };
    until(h, (x) => x.support.kind === 'floor' || x.support.kind === 'surface', 10_000);
    h.run(10_000, 50);
    expect(h.sim.debugInfo().invalidRequests).toBe(0);
  }, slow(120_000));

  it('a pet up there is answered where it hangs, holding still; afterwards it comes down by itself', async () => {
    const h = only('monkey', (await real()).getCharacter('monkey'), ['underHang']);
    until(h, (x) => x.support.kind === 'hang' && x.support.on === 'underside' && x.stance !== undefined);
    h.run(1500, 50);
    const at = h.last!;
    expect(at.support.kind).toBe('hang');
    let petted = 0;
    h.run(2500, 50, (hh, i) => (i % 6 === 0 ? [{ type: 'pointer.pet', at: { x: hh.last!.x, y: hh.last!.y + 40 }, strength: 0.9 }] : []));
    for (let i = 0; i < 4; i++) {
      const o = h.step([{ type: 'pointer.pet', at: { x: h.last!.x, y: h.last!.y + 40 }, strength: 0.9 }]);
      if (o.state === 'beingPetted' && o.support.kind === 'hang') {
        petted++;
        expect(o.stance).toBe('hang-still');
        expect(o.clip).toBe('swing');
      }
    }
    expect(petted).toBeGreaterThan(0);
    until(h, (x) => x.support.kind !== 'hang' && x.support.kind !== 'air', 15_000);
    expect(h.sim.debugInfo().invalidRequests).toBe(0);
  }, slow(120_000));

  it('the window closing under which it hangs drops it', async () => {
    const h = only('monkey', (await real()).getCharacter('monkey'), ['underHang']);
    until(h, (x) => x.support.kind === 'hang' && x.support.on === 'underside');
    h.env = { windows: {}, undersides: true };
    until(h, (x) => x.support.kind === 'floor', 8000);
  }, slow(120_000));

  it('hidden or paused up there, it never stays hanging', async () => {
    for (const env of [{ hidden: true }, { paused: true }]) {
      const h = only('monkey', (await real()).getCharacter('monkey'), ['topTraverse']);
      until(h, (x) => x.support.kind === 'hang');
      h.env = { windows: WINDOWS, undersides: true, ...env };
      h.run(40_000, 50);
      expect(h.last!.support.kind, JSON.stringify(env)).not.toBe('hang');
    }
  }, slow(120_000));

  it('reduced motion: calm grips only (no flips, no one-handed swings, no fling)', async () => {
    const h = only('monkey', (await real()).getCharacter('monkey'), ['underHang']);
    h.env = { windows: WINDOWS, undersides: true, reducedMotion: true };
    h.keepOutputs = true;
    h.run(6 * MIN, 50);
    const hung = h.outputs.filter((o) => o.support.kind === 'hang' && o.stance !== undefined);
    expect(hung.length).toBeGreaterThan(10);
    for (const o of hung) expect(['hang-still', 'hang']).toContain(o.stance);
    expect(h.outputs.some((o) => o.jumpKind === 'across' && o.state === 'jumping' && o.stance !== undefined)).toBe(false);
  }, slow(120_000));

  it('without undersides from the host, and with climbing switched off, no grip is ever tried', () => {
    for (const settings of [settingsWith({ behavior: { disabledBehaviors: ['climbWindows'] } }), settingsWith({})]) {
      const h = new Harness({ seed: 3, character: 'monkey', settings });
      h.env = { windows: WINDOWS, ...(settings.behavior.disabledBehaviors.includes('climbWindows') ? { undersides: true } : {}) };
      h.keepOutputs = true;
      h.run(15 * MIN, 100);
      expect(h.outputs.some((o) => o.support.kind === 'hang' && o.support.on === 'underside')).toBe(false);
    }
  }, slow(120_000));
});

describe('the ghost', () => {
  it('tossed about it keeps flying, and when irritated it puffs up into a boo and settles back', () => {
    const h = new Harness({ seed: 4, character: 'ghost' });
    h.keepOutputs = true;
    h.run(WAKE_MS, 50);
    let scared = false;
    for (let k = 0; k < 8 && !scared; k++) {
      const o = h.last!;
      h.step([{ type: 'pointer.dragStart', at: center(o) }]);
      h.env = { dragCursor: { x: 700, y: 400 } };
      h.run(400, 50);
      h.step([{ type: 'pointer.dragEnd', at: { x: 700, y: 400 }, velocity: { x: 2500, y: -900 } }]);
      h.env = {};
      const from = h.outputs.length;
      h.run(4000, 50);
      for (const x of h.outputs.slice(from)) {
        expect(['flight', 'held']).toContain(x.support.kind);
        expect(x.state).not.toBe('falling');
      }
      scared = h.outputs.slice(from).some((x) => x.stance === 'scare');
    }
    expect(scared).toBe(true);
    const boo = h.outputs.filter((o) => o.stance === 'scare');
    expect(boo[0]!.clip).toBe('beam');
    expect(Math.max(...boo.map((o) => o.bodyScale!))).toBeGreaterThan(1.25);
    // The bounds follow the size.
    const big = boo.reduce((a, b) => (b.bodyScale! > a.bodyScale! ? b : a));
    expect(big.boundsPx.width).toBeCloseTo(64 * big.bodyScale!, 0);
    h.run(15_000, 50);
    expect(h.last!.bodyScale!).toBeLessThan(1.2);
    expect(h.last!.stance).toBeUndefined();
  }, slow(120_000));

  it('reduced motion keeps its size nearly unchanged', () => {
    const h = new Harness({ seed: 4, character: 'ghost' });
    h.env = { reducedMotion: true };
    h.keepOutputs = true;
    h.run(10 * MIN, 100);
    for (const o of h.outputs.filter((x) => x.visible)) {
      expect(o.bodyScale!).toBeGreaterThanOrEqual(0.87);
      expect(o.bodyScale!).toBeLessThanOrEqual(1.13);
    }
  }, slow(120_000));
});

describe('the fox keeps its space', () => {
  /** A pointer rushing at the character from one side; returns how far apart they are 2.5 s later. */
  const rush = (character: CharacterId, seed: number): number => {
    const h = new Harness({ seed, character });
    h.run(WAKE_MS + 1000, 50);
    h.runUntil((o) => (o.state === 'idle' || o.state === 'resting' || o.state === 'watchingCursor') && o.x > 500 && o.x < 1400, 5 * MIN, 50);
    const x0 = h.last!.x;
    const y = h.last!.y - 30;
    let gap = 0;
    h.run(2500, 50, (hh, i) => {
      const cx = Math.min(x0 - 90, x0 - 600 + i * 35);
      hh.env = { cursor: { x: cx, y, speed: i < 15 ? 700 : 500 }, cursorIdleMs: 0 };
      gap = Math.abs(hh.last!.x - cx);
    });
    return gap;
  };

  it('steps away from a quick approach, more than a character without that profile', () => {
    let fox = 0;
    let plain = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      fox += rush('fox', seed);
      overrides.set('fox', Object.freeze({ ...FOX_MODULE, movement: undefined as never }));
      plain += rush('fox', seed);
      overrides.delete('fox');
    }
    expect(fox / 6).toBeGreaterThan(plain / 6 + 60);
  }, slow(120_000));
});

describe('the rabbit', () => {
  it('hops closer after a pet and flops down beside the hand', () => {
    let seen = 0;
    for (const seed of [1, 2, 3]) {
      const h = new Harness({ seed, character: 'rabbit' });
      h.keepOutputs = true;
      h.run(WAKE_MS + 2000, 50);
      h.run(2500, 50, (hh, i) => {
        hh.env = { cursor: { x: hh.last!.x + 90, y: hh.last!.y - 30, speed: 0 }, cursorIdleMs: 2000 };
        return i % 6 === 0 ? [{ type: 'pointer.pet', at: center(hh.last), strength: 0.8 }] : [];
      });
      const from = h.outputs.length;
      h.run(9000, 50);
      const after = h.outputs.slice(from);
      if (after.some((o) => o.support.kind === 'air') && after.some((o) => o.clip === 'loaf')) seen++;
    }
    expect(seen).toBeGreaterThan(0);
  }, slow(120_000));
});

describe('the slime', () => {
  it('its trail goes with the window it lies on, and nothing is drawn while it is hidden', () => {
    // A window top within its jump from the floor.
    const step: Rect = { x: 300, y: 820, width: 1200, height: 180 };
    const h = new Harness({ seed: 2, character: 'slime' });
    h.env = { windows: { w1: step } };
    h.run(WAKE_MS, 50);
    const ledgeTrail = until(h, (o) => o.support.kind === 'surface' && (o.effects?.filter((e) => e.y === o.y).length ?? 0) > 1);
    const y = ledgeTrail.y;
    h.env = { windows: {} };
    h.run(300, 50);
    expect((h.last!.effects ?? []).filter((e) => Math.abs(e.y - y) < 2)).toEqual([]);
    until(h, (o) => (o.effects?.length ?? 0) > 0);
    h.env = { windows: {}, hidden: true };
    h.run(2000, 50);
    expect(h.last!.effects).toBeUndefined();
    h.env = { windows: {} };
    h.run(9000, 200);
  }, slow(120_000));

  it('thrown at the side of the screen it sticks, then wobbles back into shape', () => {
    const h = new Harness({ seed: 4, character: 'slime' });
    h.keepOutputs = true;
    h.run(WAKE_MS, 50);
    h.step([{ type: 'pointer.dragStart', at: center(h.last) }]);
    h.env = { dragCursor: { x: 1600, y: 400 } };
    h.run(600, 50);
    h.step([{ type: 'pointer.dragEnd', at: { x: 1600, y: 400 }, velocity: { x: 2500, y: -200 } }]);
    h.env = {};
    h.run(20_000, 50);
    const stuck = h.outputs.findIndex((o) => o.support.kind === 'stuck');
    expect(stuck).toBeGreaterThan(0);
    expect(h.outputs[stuck]!.stance).toBe('stick');
    expect(h.outputs[stuck]!.clip).toBe('squish');
    expect(h.outputs.slice(stuck).some((o) => o.support.kind === 'floor')).toBe(true);
    expect(h.outputs.slice(stuck).some((o) => o.support.kind === 'floor' && o.clip === 'hide')).toBe(true);
  }, slow(120_000));
});

describe('a body on its way for a signature move (SIMULATED)', () => {
  // The moves that walk or fly the body somewhere (the slime's crawl draws itself through its stance).
  for (const id of ['monkey', 'fox', 'rabbit', 'ghost', 'robot'] as const) {
    it(`${id}: is drawn moving, never sliding along in a resting pose`, () => {
      let travelling = 0;
      let longestResting = 0;
      for (const seed of [1, 2, 3]) {
        const h = new Harness({ seed, character: id });
        h.env = { windows: WINDOWS, undersides: true };
        let prev: SimOutput | null = null;
        let resting = 0;
        h.run(30 * MIN, 50, (hh) => {
          const o = hh.last;
          if (!o) return [];
          const moving = (hh.sim as unknown as { move: unknown }).move !== null;
          // Faster than 20 px/s between two ticks, while a signature move is under way.
          if (moving && prev && !o.snap && (o.support.kind === 'floor' || o.support.kind === 'flight') && Math.hypot(o.x - prev.x, o.y - prev.y) > 1) {
            travelling++;
            resting = o.clip === 'sit' || o.clip === 'loaf' ? resting + 1 : 0;
            longestResting = Math.max(longestResting, resting);
          } else resting = 0;
          prev = o;
          return [];
        });
      }
      expect(travelling, 'such a move happened').toBeGreaterThan(40);
      // The one tick on which it starts or stops may still show the pose it is leaving.
      expect(longestResting, 'consecutive ticks sliding in a resting pose').toBeLessThanOrEqual(2);
    }, slow(120_000));
  }
});

describe('the alien', () => {
  it('watches the pointer: its eyes follow it while it sits about', () => {
    const h = new Harness({ seed: 3, character: 'alien' });
    h.run(WAKE_MS, 50);
    let watched = 0;
    h.run(4 * MIN, 50, (hh) => {
      const o = hh.last!;
      const c = { x: o.x + 260, y: o.y - 200, speed: 20 };
      hh.env = { cursor: c, cursorIdleMs: 400 };
      if (o.stance === 'observe' && o.look && Math.abs(o.look.x - c.x) < 30) watched++;
    });
    expect(watched).toBeGreaterThan(40);
  }, slow(120_000));
});

describe('the robot (real module, SIMULATED)', () => {
  it('walks, patrols and reaches window tops on its boosters; it never climbs, hovers or uses a portal', () => {
    const r = lives('robot');
    has(r.supports, 'floor', 'flight:rocket', 'windowTop');
    lacks(r.supports, ...NO_CLIMBING, 'flight:hover', 'portal', 'stuck');
    has(r.stances, 'rocket');
    has(r.signatures, 'patrol', 'rocketBoost', 'areaScan');
    // The boosters are drawn exactly while it flies on them, with the ignition, burst and braking poses.
    const clips = new Set<string>();
    for (const o of r.outs) {
      const flying = o.support.kind === 'flight';
      expect(o.stance === 'rocket').toBe(flying);
      if (flying) {
        clips.add(o.clip);
        expect(needsHoverDwell(o.support)).toBe(true);
      }
    }
    expect([...clips].sort()).toEqual(['crouch', 'fall', 'jump']);
    // It lands: after a burst it stands on a window top or the floor again.
    let tops = 0;
    for (let i = 1; i < r.outs.length; i++) if (r.outs[i - 1]!.support.kind === 'flight' && supportOf(r.outs[i]!) === 'windowTop') tops++;
    expect(tops).toBeGreaterThan(0);
  }, slow(180_000));

  it('a patrol is regular: evenly spaced stops out and back, each with a scan', () => {
    const only: CharacterModule = Object.freeze({
      ...ROBOT_MODULE,
      behavior: Object.freeze({ ...ROBOT_MODULE.behavior, signatures: Object.freeze([{ id: 'patrol', clip: 'scan' as const, weight: 60, cooldownMs: 1000, durationMs: [500, 600] as const, movement: 'patrol' as const }]) }),
    });
    overrides.set('robot', only);
    try {
      const h = new Harness({ seed: 3, character: 'robot' });
      h.keepOutputs = true;
      h.run(12 * MIN, 50);
      // Runs of standing scans: where it stopped, in order, with the time between them.
      const stops: Array<{ x: number; from: number; to: number }> = [];
      for (let i = 0; i < h.outputs.length; i++) {
        const o = h.outputs[i]!;
        if (o.clip !== 'scan' || o.speed > 0.05) continue;
        const last = stops[stops.length - 1];
        if (last && i - last.to <= 1 && Math.abs(o.x - last.x) < 1) last.to = i;
        else stops.push({ x: o.x, from: i, to: i });
      }
      expect(stops.length).toBeGreaterThan(6);
      // Somewhere two consecutive legs of one patrol: outward stops the same distance apart.
      let even = 0;
      for (let i = 2; i < stops.length; i++) {
        const [a, b, c] = [stops[i - 2]!, stops[i - 1]!, stops[i]!];
        const d1 = b.x - a.x;
        const d2 = c.x - b.x;
        if (Math.abs(d1) > 40 && Math.sign(d1) === Math.sign(d2) && Math.abs(d1 - d2) < 14 && c.from - b.to < 200) even++;
      }
      expect(even).toBeGreaterThan(0);
      expect(h.sim.debugInfo().invalidRequests).toBe(0);
    } finally {
      overrides.delete('robot');
    }
  }, slow(120_000));

  it('keeps its restraint: it reports mild moods for a pet, a grab and a startle', () => {
    for (const r of Object.values(ROBOT_MODULE.reactions)) expect(['excited', 'startled', 'scared']).not.toContain(r?.mood);
  });
});

describe('rocket flight is ready for a character that has it', () => {
  it('a module with rocket flight and a rocket signature bursts to window tops and floor spots and lands', () => {
    const rocketeer: CharacterModule = Object.freeze({
      ...FOX_MODULE,
      movement: Object.freeze({ flight: Object.freeze({ kind: 'rocket' as const, speedDip: 520, accelDip: 900 }) }),
      behavior: Object.freeze({ ...FOX_MODULE.behavior, signatures: Object.freeze([{ id: 'boost', clip: 'scan' as const, weight: 30, cooldownMs: 1000, durationMs: [500, 900] as const, movement: 'rocket' as const }]) }),
    });
    overrides.set('fox', rocketeer);
    try {
      const h = new Harness({ seed: 6, character: 'fox' });
      h.env = { windows: WINDOWS };
      h.keepOutputs = true;
      h.run(15 * MIN, 50);
      const flights = h.outputs.filter((o) => o.support.kind === 'flight' && o.support.mode === 'rocket');
      expect(flights.length).toBeGreaterThan(20);
      expect(new Set(flights.map((o) => o.clip))).toEqual(new Set(['crouch', 'jump', 'fall']));
      for (const o of h.outputs) expect(insideAnyWorkArea(SINGLE, o.x, o.y, 2)).toBe(true);
      let landedTop = 0;
      for (let i = 1; i < h.outputs.length; i++) {
        const a = h.outputs[i - 1]!;
        const b = h.outputs[i]!;
        if (a.support.kind === 'flight' && supportOf(b) === 'windowTop') landedTop++;
      }
      expect(landedTop).toBeGreaterThan(0);
      expect(h.sim.debugInfo().invalidRequests).toBe(0);
    } finally {
      overrides.delete('fox');
    }
  }, slow(120_000));
});
