// The other characters' movement modes in the Mover (movement/modes.ts): hover flight, the rocket
// burst, grips on the screen top and under windows, portals, sticking, jump variety. Each: entry,
// traversal, interruption by a grab, a changing world, the screen bounds and the support reported to
// the host (which gives these the click-through hover dwell). Deterministic; no random draws.
import { describe, expect, it } from 'vitest';
import { needsHoverDwell } from '../../../../src/core/interaction/clickThrough';
import { HOVER_SETTLE_MS } from '../../../../src/core/movement/modes';
import { Mover, STICK_MIN_IMPACT_DIP, type MoverConfig, type MoverInput, type MoverStep } from '../../../../src/core/movement';
import type { Rect } from '../../../../src/shared/geometry';
import type { Underside } from '../../../../src/shared/surfaces';
import type { WorldGeometry } from '../../../../src/shared/world';
import { display, DUAL_FLAT, SINGLE, undersidesFromWindows, world } from '../behavior/fixtures';
import { SurfaceDriver } from './surfaceDriver';

const BASE: MoverConfig = { size: 1, movementSpeed: 1, allowMultiMonitor: true, perchOnWindows: true, bailOut: true };
const HOVER: MoverConfig = { ...BASE, body: { widthDip: 64, heightDip: 84 }, hover: { speedDip: 120, accelDip: 260 }, perchOnWindows: false };
const CLIMBER: MoverConfig = { ...BASE, body: { widthDip: 72, heightDip: 86 } };
const FLOOR = 1040;
/** A window whose bottom edge is in a monkey's reach from the floor. */
const LOW: Rect = { x: 500, y: 380, width: 700, height: 330 };

/** A SurfaceDriver that also offers window undersides, with a live lookup. */
class Driver extends SurfaceDriver {
  unders: Underside[] = [];
  override step(dt = 16): MoverStep {
    this.now += dt;
    const all = this.surfaces();
    const byId = new Map(all.map((s) => [s.id, s] as const));
    this.unders = undersidesFromWindows(this.windows, this.w);
    this.m.sense(all);
    const input: MoverInput = {
      now: this.now,
      dtMs: dt,
      dragCursor: this.dragCursor,
      getSurface: (id) => (this.gone.has(id) ? null : (byId.get(id) ?? null)),
      getUnderside: (id) => (this.gone.has(id) ? null : (this.unders.find((u) => u.id === id) ?? null)),
      movingWindowIds: this.moving,
    };
    const r = this.m.step(input);
    this.log.push(r);
    return r;
  }
}

function make(cfg: MoverConfig, windows: Record<string, Rect | null> = {}, w: WorldGeometry = SINGLE, xFrac = 0.5): { m: Mover; d: Driver } {
  const m = new Mover(w, cfg, { displayId: '1', xFrac });
  const d = new Driver(m, w);
  d.windows = windows;
  d.step();
  return { m, d };
}

const inside = (m: Mover, w: WorldGeometry = SINGLE): boolean => w.displays.some((d) => m.x >= d.workAreaPx.x - 0.5 && m.x <= d.workAreaPx.x + d.workAreaPx.width + 0.5 && m.y >= d.workAreaPx.y - 0.5 && m.y <= d.workAreaPx.y + d.workAreaPx.height + 0.5);

describe('hover flight', () => {
  it('is airborne from the start, flies to any point in 2D and stays there, always inside the work area', () => {
    const { m, d } = make(HOVER);
    expect(m.mode).toBe('fly');
    expect(m.grounded).toBe(true);
    expect(m.airborne).toBe(false);
    expect(m.support).toEqual({ kind: 'flight', mode: 'hover' });
    expect(needsHoverDwell(m.support)).toBe(true);
    for (const goal of [
      { x: 300, y: 300 },
      { x: 1700, y: 150 },
      { x: 960, y: 900 },
    ]) {
      d.goal({ ...goal, literal: true });
      expect(d.until((r) => r.goal === 'arrived', 30_000)).toBe(true);
      expect(Math.hypot(m.x - goal.x, m.y - goal.y)).toBeLessThan(8);
      expect(inside(m)).toBe(true);
    }
    // Hovering without a goal, it stays put.
    m.setGoal(null);
    const at = { x: m.x, y: m.y };
    for (let i = 0; i < 200; i++) d.step();
    expect(Math.hypot(m.x - at.x, m.y - at.y)).toBeLessThan(5);
  });

  it('never leaves the screen, whatever it is asked: the whole body stays inside, a grown one too', () => {
    const { m, d } = make(HOVER);
    m.setSizeFactor(1.4);
    for (const goal of [
      { x: -500, y: -500 },
      { x: 5000, y: -10 },
      { x: -20, y: 5000 },
      { x: 5000, y: 5000 },
    ]) {
      d.goal({ ...goal, pace: 'sprint', literal: true });
      for (let i = 0; i < 700; i++) {
        d.step();
        expect(m.x).toBeGreaterThanOrEqual(32 * 1.4 - 0.5);
        expect(m.x).toBeLessThanOrEqual(1920 - 32 * 1.4 + 0.5);
        expect(m.y).toBeGreaterThanOrEqual(84 * 1.4 - 0.5);
        expect(m.y).toBeLessThanOrEqual(FLOOR);
      }
    }
  });

  it('counts as still only after resting a moment: not while flying, not on arrival, not after a throw', () => {
    const { m, d } = make(HOVER);
    d.goal({ x: 1500, y: 300, literal: true });
    for (let i = 0; i < 12; i++) {
      d.step();
      expect(m.support).toEqual({ kind: 'flight', mode: 'hover' });
      expect(needsHoverDwell(m.support)).toBe(true);
    }
    expect(d.until((r) => r.goal === 'arrived', 30_000)).toBe(true);
    const arrived = d.now;
    // Just arrived: still guarded.
    expect(needsHoverDwell(m.support)).toBe(true);
    expect(d.until(() => m.hoverStill, 2000)).toBe(true);
    expect(d.now - arrived).toBeGreaterThanOrEqual(HOVER_SETTLE_MS - 60);
    expect(m.support).toEqual({ kind: 'flight', mode: 'hover', still: true });
    expect(needsHoverDwell(m.support)).toBe(false);
    // A new leg: guarded again from the first step.
    d.goal({ x: 400, y: 600, literal: true });
    d.step();
    expect(needsHoverDwell(m.support)).toBe(true);
    // Thrown: guarded while it coasts, still again once it has come to rest.
    m.startDrag({ x: m.x, y: m.y - 40 });
    d.dragCursor = { x: 600, y: 400 };
    d.step();
    m.setGoal(null);
    m.endDrag(d.dragCursor, { x: 2000, y: -900 }, d.now, true);
    d.dragCursor = null;
    d.step();
    expect(needsHoverDwell(m.support)).toBe(true);
    expect(d.until(() => m.hoverStill, 15_000)).toBe(true);
    expect(m.groundSpeed).toBeLessThan(7);
  });

  it('needs the dwell for every moving, hanging and clinging support, still or not', () => {
    expect(needsHoverDwell({ kind: 'flight', mode: 'rocket', still: true })).toBe(true);
    expect(needsHoverDwell({ kind: 'flight', mode: 'hover', still: false })).toBe(true);
    expect(needsHoverDwell({ kind: 'hang', on: 'screenTop' })).toBe(true);
    expect(needsHoverDwell({ kind: 'hang', on: 'underside' })).toBe(true);
    expect(needsHoverDwell({ kind: 'stuck' })).toBe(true);
    expect(needsHoverDwell({ kind: 'portal' })).toBe(true);
  });

  it('a grab interrupts it; a hard throw does not drop it: it coasts, slows and hovers again, inside the screen', () => {
    const { m, d } = make(HOVER);
    d.goal({ x: 900, y: 500, literal: true });
    d.until((r) => r.goal === 'arrived', 20_000);
    m.startDrag({ x: m.x, y: m.y - 40 });
    expect(m.held).toBe(true);
    d.dragCursor = { x: 400, y: 300 };
    d.step();
    m.endDrag(d.dragCursor, { x: 2400, y: -1800 }, d.now, true);
    d.dragCursor = null;
    expect(m.mode).toBe('fly');
    expect(m.airborne).toBe(false);
    let moved = 0;
    for (let i = 0; i < 600; i++) {
      const before = { x: m.x, y: m.y };
      d.step();
      moved += Math.hypot(m.x - before.x, m.y - before.y);
      expect(inside(m)).toBe(true);
    }
    expect(moved).toBeGreaterThan(150);
    expect(m.groundSpeed).toBeLessThan(5);
    // No ground under it was needed.
    expect(m.y).toBeLessThan(FLOOR - 50);
  });

  it('a slower, calmer flight under reduced motion', () => {
    const time = (calm: boolean): number => {
      const { d } = make({ ...HOVER, ...(calm ? { calm: true } : {}) });
      const t0 = d.now;
      d.goal({ x: 200, y: 200, literal: true });
      expect(d.until((r) => r.goal === 'arrived', 60_000)).toBe(true);
      return d.now - t0;
    };
    expect(time(true)).toBeGreaterThan(1.3 * time(false));
  });

  it('a smaller screen, a hidden character and a teleport keep it hovering inside', () => {
    const { m, d } = make(HOVER);
    d.goal({ x: 1800, y: 200, literal: true });
    d.until((r) => r.goal === 'arrived', 20_000);
    const small = world(display('1', 0, 0, 1280, 720, { primary: true, taskbar: 40 }));
    d.w = small;
    m.setWorld(small);
    expect(m.mode).toBe('fly');
    expect(inside(m, small)).toBe(true);
    expect(m.settleNow()).toBe(false);
    expect(m.mode).toBe('fly');
    expect(m.relocate({ x: 100, y: 300 })).toBe(true);
    expect(m.mode).toBe('fly');
    expect(inside(m, small)).toBe(true);
  });

  it('flies across to a neighbouring display', () => {
    const { m, d } = make(HOVER, {}, DUAL_FLAT);
    d.goal({ x: 3000, y: 300, literal: true });
    expect(d.until((r) => r.goal === 'arrived', 60_000)).toBe(true);
    expect(m.displayId).toBe('2');
  });
});

describe('rocket flight', () => {
  const TOP: Rect = { x: 1200, y: 500, width: 500, height: 400 };
  const start = (cfg: MoverConfig = CLIMBER): { m: Mover; d: Driver } => {
    const s = make(cfg, { w1: TOP }, SINGLE, 0.2);
    const ledge = s.m.ledgeSurfaces.find((l) => l.key === 'windowTop:w1')!;
    expect(s.m.startRocket({ surface: ledge, x: 1450, y: ledge.y }, { speedDip: 520 }, s.d.now)).toBe(true);
    return s;
  };

  it('ignites, bursts, descends and lands on the chosen window top, inside the screen all the way', () => {
    const { m, d } = start();
    expect(m.support).toEqual({ kind: 'flight', mode: 'rocket' });
    expect(m.busy).toBe(true);
    expect(m.grounded).toBe(false);
    const phases: string[] = [];
    let apex = Infinity;
    expect(
      d.until((r) => {
        const p = m.rocketPhase;
        if (p && phases[phases.length - 1] !== p) phases.push(p);
        apex = Math.min(apex, m.y);
        expect(inside(m)).toBe(true);
        return r.moveEnded === 'done';
      }, 10_000),
    ).toBe(true);
    expect(phases).toEqual(['ignite', 'burst', 'descend']);
    expect(apex).toBeLessThan(500);
    expect(m.mode).toBe('ground');
    expect(m.attachedSurface?.surfaceId).toBe('windowTop:w1');
    expect(m.y).toBe(500);
  });

  it('lands on a floor spot too', () => {
    const { m, d } = make(CLIMBER);
    const floor = m.world.floors[0]!;
    expect(m.startRocket({ surface: floor, x: 200, y: FLOOR }, { speedDip: 500 }, d.now)).toBe(true);
    expect(d.until((r) => r.moveEnded === 'done', 10_000)).toBe(true);
    expect(m.support.kind).toBe('floor');
    expect(m.x).toBeCloseTo(200, 0);
  });

  it('the window closing under it in mid-air cuts the boost: it falls and lands on the floor', () => {
    const { m, d } = start();
    for (let i = 0; i < 50; i++) d.step();
    d.windows = { w1: null };
    expect(d.until((r) => r.moveEnded === 'failed', 3000)).toBe(true);
    expect(m.airborne).toBe(true);
    expect(d.until((r) => r.landed !== null, 5000)).toBe(true);
    expect(m.support.kind).toBe('floor');
  });

  it('a grab interrupts it and it falls when released', () => {
    const { m, d } = start();
    for (let i = 0; i < 40; i++) d.step();
    m.startDrag({ x: m.x, y: m.y - 30 });
    expect(m.busy).toBe(false);
    expect(m.held).toBe(true);
    m.endDrag(null, { x: 0, y: 0 }, d.now, true);
    expect(m.airborne).toBe(true);
    expect(d.until((r) => r.landed !== null, 5000)).toBe(true);
  });

  it('a pet cuts it (abortRocket), and reduced motion flies a lower, slower arc', () => {
    const { m, d } = start();
    for (let i = 0; i < 40; i++) d.step();
    m.abortRocket(d.now);
    expect(m.airborne).toBe(true);
    const apexOf = (calm: boolean): { apex: number; ms: number } => {
      const s = start({ ...CLIMBER, ...(calm ? { calm: true } : {}) });
      let apex = Infinity;
      const t0 = s.d.now;
      s.d.until((r) => {
        apex = Math.min(apex, s.m.y);
        return r.moveEnded === 'done';
      }, 15_000);
      return { apex, ms: s.d.now - t0 };
    };
    const full = apexOf(false);
    const calm = apexOf(true);
    expect(calm.apex).toBeGreaterThan(full.apex);
    expect(calm.ms).toBeGreaterThan(full.ms);
  });
});

describe('gripping along the top of the screen', () => {
  const grab = (cfg: MoverConfig = CLIMBER): { m: Mover; d: Driver } => {
    const s = make(cfg, {}, SINGLE, 0.1);
    const option = s.m.screenTopTargets(220).find((o) => o.target.side === 'left')!;
    s.d.goal({ x: option.standX, y: FLOOR, allowJump: false });
    expect(s.d.until((r) => r.goal === 'arrived', 20_000)).toBe(true);
    expect(s.m.startGrip(option.target, { climbDip: 140, traverseDip: 110 }, s.d.now)).toBe(true);
    return s;
  };

  it('offers each outer screen side from the floor, resting clear of the top corners', () => {
    const { m } = make(CLIMBER);
    const options = m.screenTopTargets(220);
    expect(options.map((o) => o.target.side).sort()).toEqual(['left', 'right']);
    for (const o of options) {
      expect(o.target.x0).toBe(220);
      expect(o.target.x1).toBe(1700);
      expect(o.target.lineY).toBe(0);
    }
    // Never between two monitors: only the outer sides.
    const dual = make(CLIMBER, {}, DUAL_FLAT);
    expect(dual.m.screenTopTargets(220).map((o) => o.target.sideX)).toEqual([0, 3840]);
  });

  it('climbs the side, swings in under the top, goes hand over hand and climbs back down', () => {
    const { m, d } = grab();
    const supports = new Set<string>();
    const watch = (): void => {
      const s = m.support;
      supports.add(s.kind === 'hang' ? s.on : s.kind);
      expect(needsHoverDwell(s) || s.kind === 'floor').toBe(true);
      expect(inside(m)).toBe(true);
    };
    expect(d.until(() => (watch(), m.hangResting), 30_000)).toBe(true);
    // The anchor is the held line; the body hangs under it, away from the corner.
    expect(m.y).toBe(0);
    expect(m.hangView?.below).toBe(true);
    expect(m.x).toBeGreaterThanOrEqual(220);
    m.hangTo(1900);
    const xs: number[] = [];
    expect(d.until(() => (watch(), xs.push(m.x), m.hangResting), 40_000)).toBe(true);
    expect(m.x).toBe(1700);
    // Hand over hand: the speed surges and eases with every reach.
    const speeds = xs.slice(1).map((x, i) => x - xs[i]!).filter((v) => v > 0);
    expect(Math.max(...speeds)).toBeGreaterThan(2 * Math.min(...speeds.slice(0, -1)));
    m.hangRelease('climbDown', d.now);
    expect(d.until((r) => (watch(), r.moveEnded === 'done'), 60_000)).toBe(true);
    expect(m.mode).toBe('ground');
    expect(m.support.kind).toBe('floor');
    expect([...supports].sort()).toEqual(['floor', 'screenSide', 'screenTop']);
  });

  it('a grab interrupts it cleanly at any point, and the release drops it to the floor', () => {
    for (const after of [20, 400, 1500]) {
      const { m, d } = grab();
      for (let i = 0; i < after; i++) d.step();
      m.startDrag({ x: m.x, y: m.y + 20 });
      expect(m.held).toBe(true);
      expect(m.hangView).toBeNull();
      m.endDrag(null, { x: 0, y: 0 }, d.now, true);
      expect(d.until((r) => r.landed !== null, 6000)).toBe(true);
      expect(m.support.kind).toBe('floor');
    }
  });

  it('letting go drops from where it hangs; a display change shakes it off', () => {
    const { m, d } = grab();
    expect(d.until(() => m.hangResting, 30_000)).toBe(true);
    m.hangRelease('drop', d.now);
    expect(m.airborne).toBe(true);
    expect(m.jumpKind).toBe('down');
    // The anchor is back at its feet.
    expect(m.y).toBeCloseTo(86, 0);
    expect(d.until((r) => r.landed !== null, 6000)).toBe(true);
    const again = grab();
    expect(again.d.until(() => again.m.hangResting, 30_000)).toBe(true);
    const small = world(display('1', 0, 0, 1280, 720, { primary: true, taskbar: 40 }));
    again.d.w = small;
    again.m.setWorld(small);
    expect(again.m.hangView).toBeNull();
    expect(inside(again.m, small)).toBe(true);
    expect(again.d.until((r) => r.landed !== null, 6000)).toBe(true);
  });
});

describe('gripping a window underside', () => {
  const leap = (windows: Record<string, Rect | null> = { w1: LOW }): { m: Mover; d: Driver } => {
    const s = make(CLIMBER, windows);
    const t = s.m.undersideTarget(s.d.unders[0]!, 520)!;
    expect(t).not.toBeNull();
    s.d.goal({ x: t.standX, y: FLOOR, allowJump: false });
    s.d.until((r) => r.goal === 'arrived', 20_000);
    expect(s.m.startGrip(t.target, { climbDip: 140, traverseDip: 110 }, s.d.now)).toBe(true);
    return s;
  };

  it('only reaches an edge within its leap and with room to hang', () => {
    const high = make(CLIMBER, { w1: { x: 500, y: 20, width: 600, height: 200 } });
    expect(high.m.undersideTarget(high.d.unders[0]!, 520)).toBeNull();
    const low = make(CLIMBER, { w1: { x: 500, y: 700, width: 600, height: 300 } });
    expect(low.m.undersideTarget(low.d.unders[0]!, 520)).toBeNull();
    const narrow = make(CLIMBER, { w1: { x: 500, y: 380, width: 90, height: 330 } });
    expect(narrow.d.unders.length === 0 || narrow.m.undersideTarget(narrow.d.unders[0]!, 520) === null).toBe(true);
  });

  it('leaps up, hangs under the edge, moves along it and drops', () => {
    const { m, d } = leap();
    expect(m.hangView?.phase).toBe('leap');
    expect(d.until(() => m.hangResting, 5000)).toBe(true);
    expect(m.support).toEqual({ kind: 'hang', on: 'underside' });
    expect(m.y).toBe(710);
    m.hangTo(0);
    expect(d.until(() => m.hangResting, 20_000)).toBe(true);
    expect(m.x).toBeGreaterThan(LOW.x);
    expect(m.x).toBeLessThan(LOW.x + 80);
    m.hangRelease('fling', d.now);
    expect(m.airborne).toBe(true);
    expect(d.until((r) => r.landed !== null, 5000)).toBe(true);
    expect(m.support.kind).toBe('floor');
  });

  it('rides a window dragged gently; lets go when it closes, jumps away or is covered', () => {
    const { m, d } = leap();
    d.until(() => m.hangResting, 5000);
    const x = m.x;
    for (let i = 1; i <= 20; i++) {
      d.windows = { w1: { ...LOW, x: LOW.x + i * 6, y: LOW.y + i } };
      d.step();
    }
    expect(m.hangView).not.toBeNull();
    expect(m.y).toBe(730);
    expect(m.x - x).toBeCloseTo(120, 0);

    // Closed, jumped away, covered by a window in front.
    const changes: Array<Record<string, Rect | null>> = [{ w1: null }, { w1: { ...LOW, x: 1300, y: 300 } }, { cover: { x: 400, y: 600, width: 1000, height: 300 }, w1: LOW }];
    for (const change of changes) {
      const s = leap();
      s.d.until(() => s.m.hangResting, 5000);
      s.d.windows = change;
      expect(s.d.until((r) => r.moveEnded === 'failed', 500)).toBe(true);
      expect(s.m.airborne).toBe(true);
      expect(s.d.until((r) => r.landed !== null, 5000)).toBe(true);
    }
  });

  it('a window closing during the leap sends it back down; a grab interrupts it', () => {
    const a = leap();
    a.d.step();
    a.d.windows = { w1: null };
    expect(a.d.until((r) => r.moveEnded === 'failed', 500)).toBe(true);
    const b = leap();
    b.d.until(() => b.m.hangResting, 5000);
    b.m.startDrag({ x: b.m.x, y: b.m.y + 30 });
    expect(b.m.held).toBe(true);
  });

  it('a calm grip never flings', () => {
    const s = make({ ...CLIMBER, calm: true }, { w1: LOW });
    const t = s.m.undersideTarget(s.d.unders[0]!, 520)!;
    s.d.goal({ x: t.standX, y: FLOOR, allowJump: false });
    s.d.until((r) => r.goal === 'arrived', 20_000);
    s.m.startGrip(t.target, { climbDip: 140, traverseDip: 110 }, s.d.now);
    s.d.until(() => s.m.hangResting, 5000);
    s.m.hangRelease('fling', s.d.now);
    expect(Math.abs(s.m.vy)).toBe(0);
    expect(s.m.jumpKind).toBe('down');
  });
});

describe('portals', () => {
  const TIMES = { openMs: 520, enterMs: 380, transitMs: 160, exitMs: 420 };
  const HIGH: Rect = { x: 1100, y: 250, width: 600, height: 300 };
  const open = (): { m: Mover; d: Driver } => {
    const s = make({ ...CLIMBER, jumpUpScale: 0.25 }, { w1: HIGH }, SINGLE, 0.2);
    const ledge = s.m.ledgeSurfaces.find((l) => l.key === 'windowTop:w1')!;
    expect(s.m.startPortal({ surface: ledge, x: 1400, y: ledge.y }, TIMES, s.d.now)).toBe(true);
    return s;
  };

  it('opens two portals, swallows the body, moves it while unseen and lets it out onto the window top', () => {
    const { m, d } = open();
    const phases: string[] = [];
    let snaps = 0;
    let unseen = 0;
    expect(m.support).toEqual({ kind: 'portal' });
    expect(needsHoverDwell(m.support)).toBe(true);
    expect(
      d.until((r) => {
        const v = m.portalView;
        if (v) {
          if (phases[phases.length - 1] !== v.phase) phases.push(v.phase);
          if (v.bodyAlpha === 0) unseen++;
          expect(v.exit.y).toBeLessThan(250);
        }
        if (r.snapped) snaps++;
        expect(inside(m)).toBe(true);
        return r.moveEnded === 'done';
      }, 5000),
    ).toBe(true);
    expect(phases).toEqual(['open', 'enter', 'transit', 'exit', 'close']);
    expect(snaps).toBe(1);
    expect(unseen).toBeGreaterThan(0);
    expect(m.attachedSurface?.surfaceId).toBe('windowTop:w1');
    expect(m.x).toBeCloseTo(1400, 0);
  });

  it('cannot jump up there on its own', () => {
    const { m } = make({ ...CLIMBER, jumpUpScale: 0.25 }, { w1: HIGH }, SINGLE, 0.7);
    expect(m.canReach({ x: 1400, y: 250 })).toBe(false);
  });

  it('the destination closing before the step closes the way: it stays where it was', () => {
    const { m, d } = open();
    const x = m.x;
    d.step();
    d.windows = { w1: null };
    expect(d.until((r) => r.moveEnded === 'failed', 500)).toBe(true);
    expect(m.mode).toBe('ground');
    expect(m.x).toBe(x);
  });

  it('the destination closing after the step drops it; a grab interrupts; a pet before the step cancels', () => {
    const a = open();
    expect(a.d.until(() => a.m.portalView?.phase === 'exit', 3000)).toBe(true);
    a.d.windows = { w1: null };
    expect(a.d.until((r) => r.moveEnded === 'failed', 500)).toBe(true);
    expect(a.d.until((r) => r.landed !== null, 6000)).toBe(true);

    const b = open();
    for (let i = 0; i < 40; i++) b.d.step();
    b.m.startDrag({ x: b.m.x, y: b.m.y - 40 });
    expect(b.m.held).toBe(true);
    expect(b.m.portalView).toBeNull();

    const c = open();
    const x = c.m.x;
    c.d.step();
    c.m.abortPortal();
    expect(c.m.mode).toBe('ground');
    expect(c.m.x).toBe(x);
    expect(c.m.portalView).toBeNull();
  });

  it('goes down again from a window top, and falls if that window closes before the step', () => {
    const { m, d } = open();
    d.until((r) => r.moveEnded === 'done', 5000);
    const floor = m.world.floors[0]!;
    expect(m.startPortal({ surface: floor, x: 300, y: FLOOR }, TIMES, d.now)).toBe(true);
    d.step();
    d.windows = { w1: null };
    expect(d.until((r) => r.moveEnded === 'failed', 500)).toBe(true);
    expect(d.until((r) => r.landed !== null, 6000)).toBe(true);
  });
});

describe('sticking', () => {
  const STICKY: MoverConfig = { ...BASE, body: { widthDip: 70, heightDip: 58 }, stick: { holdMs: 1200, slideDip: 45 } };
  const throwAt = (vx: number, vy: number, cfg: MoverConfig = STICKY): { m: Mover; d: Driver } => {
    const s = make(cfg);
    s.m.startDrag({ x: s.m.x, y: s.m.y - 30 });
    s.d.dragCursor = { x: 1500, y: 400 };
    for (let i = 0; i < 30; i++) s.d.step();
    s.m.endDrag(s.d.dragCursor, { x: vx, y: vy }, s.d.now, true);
    s.d.dragCursor = null;
    return s;
  };

  it('thrown against a screen side it clings, creeps down, peels off and lands', () => {
    const { m, d } = throwAt(2400, -300);
    expect(d.until(() => m.stuckOn !== null, 3000)).toBe(true);
    expect(m.stuckOn).toBe('right');
    expect(m.support).toEqual({ kind: 'stuck' });
    expect(needsHoverDwell(m.support)).toBe(true);
    expect(m.x).toBe(1920 - 35);
    const y = m.y;
    expect(d.until((r) => r.moveEnded === 'done', 3000)).toBe(true);
    expect(m.y).toBeGreaterThan(y + 5);
    expect(d.until((r) => r.landed !== null, 5000)).toBe(true);
    expect(STICK_MIN_IMPACT_DIP).toBeGreaterThan(0);
  });

  it('thrown hard against the top it sticks there a moment', () => {
    const { m, d } = throwAt(100, -2600);
    expect(d.until(() => m.stuckOn !== null, 3000)).toBe(true);
    expect(m.stuckOn).toBe('top');
    expect(inside(m)).toBe(true);
  });

  it('set down gently beside a side it clings; a grab takes it off', () => {
    const s = make(STICKY);
    s.m.startDrag({ x: s.m.x, y: s.m.y - 30 });
    s.d.dragCursor = { x: 12, y: 500 };
    for (let i = 0; i < 40; i++) s.d.step();
    s.m.endDrag(s.d.dragCursor, { x: 0, y: 0 }, s.d.now, true);
    s.d.dragCursor = null;
    expect(s.m.stuckOn).toBe('left');
    s.m.startDrag({ x: s.m.x, y: s.m.y - 30 });
    expect(s.m.held).toBe(true);
    expect(s.m.stuckOn).toBeNull();
  });

  it('without the profile a throw bounces off as ever', () => {
    const { m, d } = throwAt(2400, -300, { ...STICKY, stick: undefined as never });
    expect(d.until((r) => (expect(m.stuckOn).toBeNull(), r.landed !== null), 6000)).toBe(true);
  });
});

describe('a display change during a manoeuvre', () => {
  const small = world(display('1', 0, 0, 1280, 720, { primary: true, taskbar: 40 }));
  const TOP: Rect = { x: 1200, y: 500, width: 500, height: 400 };

  it.each(['rocket', 'portal', 'stick'] as const)('%s: given up, and the body falls and lands inside the new screen', (what) => {
    const cfg: MoverConfig = { ...CLIMBER, stick: { holdMs: 2000, slideDip: 20 } };
    const { m, d } = make(cfg, { w1: TOP }, SINGLE, 0.8);
    const ledge = m.ledgeSurfaces.find((l) => l.key === 'windowTop:w1')!;
    if (what === 'rocket') expect(m.startRocket({ surface: ledge, x: 1450, y: ledge.y }, { speedDip: 500 }, d.now)).toBe(true);
    else if (what === 'portal') expect(m.startPortal({ surface: ledge, x: 1450, y: ledge.y }, { openMs: 500, enterMs: 300, transitMs: 100, exitMs: 300 }, d.now)).toBe(true);
    else {
      m.startDrag({ x: m.x, y: m.y - 30 });
      d.dragCursor = { x: 1905, y: 400 };
      for (let i = 0; i < 30; i++) d.step();
      m.endDrag(d.dragCursor, { x: 0, y: 0 }, d.now, true);
      d.dragCursor = null;
    }
    for (let i = 0; i < 10; i++) d.step();
    expect(m.busy).toBe(true);
    d.w = small;
    d.windows = {};
    m.setWorld(small);
    expect(m.busy).toBe(false);
    expect(inside(m, small)).toBe(true);
    expect(d.until((r) => r.landed !== null, 6000)).toBe(true);
    expect(m.support.kind).toBe('floor');
  });
});

describe('variable jump heights', () => {
  const apexes = (cfg: MoverConfig): number[] => {
    const { m, d } = make(cfg);
    const out: number[] = [];
    for (let i = 0; i < 12; i++) {
      expect(m.leap(d.now, 80)).toBe(true);
      let top = FLOOR;
      expect(d.until((r) => ((top = Math.min(top, m.y)), r.landed !== null), 4000)).toBe(true);
      out.push(FLOOR - top);
    }
    return out;
  };

  it('every jump has its own height from the seeded range; the same seed repeats them', () => {
    const cfg: MoverConfig = { ...BASE, jumpClearance: [0.6, 2], seed: 42 };
    const a = apexes(cfg);
    expect(Math.max(...a) - Math.min(...a)).toBeGreaterThan(40);
    expect(apexes(cfg)).toEqual(a);
    expect(apexes({ ...cfg, seed: 7 })).not.toEqual(a);
  });

  it('without the range every jump is the same', () => {
    const a = apexes(BASE);
    expect(Math.max(...a) - Math.min(...a)).toBeLessThan(3);
  });
});
