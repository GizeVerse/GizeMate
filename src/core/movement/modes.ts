// The special movement modes of the other characters: free (hover) flight, the rocket burst, the
// hand-over-hand grip (screen top edge and window undersides), the portal passage and the sticky
// cling after a throw. Pure state machines in physical px over sim time: the Mover owns the body,
// supplies the world (bounds, live surfaces) and applies what these return. Nothing here draws a
// random number or keeps a timer; the cat never enters any of them.
import type { Facing } from '../../shared/cat';
import type { Point } from '../../shared/geometry';
import { clamp } from '../../shared/geometry';

const finite = (v: number, d: number): number => (Number.isFinite(v) ? v : d);
const smooth = (k: number): number => {
  const t = clamp(k, 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** A repeatable 0..1 draw: the n-th of a body's own seeded sequence (variable jump heights). */
export function varyDraw(seed: number, n: number): number {
  let t = (Math.imul((seed | 0) ^ 0x6d2b79f5, 0x2c1b3c6d) + Math.imul((n | 0) + 1, 0x9e3779b1)) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---- hover flight -------------------------------------------------------------------------------------

/** A flyer's pace speeds, as factors of its hover speed (walk 1). */
export const HOVER_PACE: Readonly<Record<'stalk' | 'slow' | 'walk' | 'run' | 'chase' | 'sprint', number>> = { stalk: 0.45, slow: 0.65, walk: 1, run: 1.9, chase: 1.75, sprint: 2.2 };
/** A hover flyer drifting slower than this (DIP/s at size 1) with nowhere left to go is at rest. */
export const HOVER_STILL_SPEED_DIP = 6;
/**
 * It counts as still only after resting this long: a flyer that has only just arrived under a resting
 * pointer must not take a click that was aimed at what lay there a moment ago.
 */
export const HOVER_SETTLE_MS = 300;
/** Under reduced motion a flyer is this much slower. */
export const CALM_FLIGHT_FACTOR = 0.6;
/** Faster than this (x the pace speed) counts as thrown: it is damped, not steered. */
const THROWN_FACTOR = 2.2;
/** Damping of a thrown flyer, per second. */
const THROWN_DAMPING = 3.2;
/** Velocity kept (and reversed) when a flyer bumps into the edge of the screen. */
const FLIGHT_BOUNCE = 0.35;

export interface HoverInput {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Where it is heading (already inside the bounds), or null to hover where it is. */
  target: Point | null;
  /** Cruise speed for the goal's pace, px/s. */
  maxSpeed: number;
  /** Steering acceleration, px/s^2. */
  accel: number;
  /** Arrival tolerance, px. */
  arrive: number;
  dt: number;
  clampPoint: (p: Point) => Point;
}

export interface HoverResult {
  x: number;
  y: number;
  vx: number;
  vy: number;
  arrived: boolean;
}

/** One step of hover flight: accelerate toward the target, brake into it, drift to rest without one. */
export function stepHover(i: HoverInput): HoverResult {
  const dt = Math.max(0, finite(i.dt, 0));
  let vx = finite(i.vx, 0);
  let vy = finite(i.vy, 0);
  const speed = Math.hypot(vx, vy);
  const accel = Math.max(1, i.accel);
  const dx = i.target ? i.target.x - i.x : 0;
  const dy = i.target ? i.target.y - i.y : 0;
  const dist = Math.hypot(dx, dy);
  if (speed > Math.max(1, i.maxSpeed) * THROWN_FACTOR) {
    const k = Math.exp(-THROWN_DAMPING * dt);
    vx *= k;
    vy *= k;
  } else {
    let wx = 0;
    let wy = 0;
    if (i.target && dist > 0.5) {
      const want = Math.min(i.maxSpeed, Math.sqrt(2 * accel * dist));
      wx = (dx / dist) * want;
      wy = (dy / dist) * want;
    }
    const ex = wx - vx;
    const ey = wy - vy;
    const e = Math.hypot(ex, ey);
    // Braking may use twice the steering acceleration: it never sails past what it meant to reach.
    const limit = accel * (Math.hypot(wx, wy) < Math.hypot(vx, vy) ? 2 : 1) * dt;
    const f = e > limit && e > 0 ? limit / e : 1;
    vx += ex * f;
    vy += ey * f;
  }
  let nx = i.x + vx * dt;
  let ny = i.y + vy * dt;
  if (i.target && dist <= Math.hypot(vx, vy) * dt + 0.5) {
    nx = i.target.x;
    ny = i.target.y;
    vx = 0;
    vy = 0;
  }
  const c = i.clampPoint({ x: nx, y: ny });
  if (Math.abs(c.x - nx) > 0.01) vx = -vx * FLIGHT_BOUNCE;
  if (Math.abs(c.y - ny) > 0.01) vy = -vy * FLIGHT_BOUNCE;
  const arrived = i.target !== null && Math.hypot(i.target.x - c.x, i.target.y - c.y) <= i.arrive && Math.hypot(vx, vy) <= Math.max(10, i.maxSpeed * 0.15);
  return { x: c.x, y: c.y, vx, vy, arrived };
}

// ---- rocket flight ------------------------------------------------------------------------------------

/** The ignition on the spot before the rocket lifts, ms. */
export const ROCKET_IGNITE_MS = 280;
const ROCKET_MIN_MS = 700;
const ROCKET_MAX_MS = 3800;

export interface RocketRun {
  t0: number;
  from: Point;
  /** Control point of the arc (above both ends). */
  via: Point;
  to: Point;
  durationMs: number;
  /** The support it means to land on (a ledge's surface id or a floor key). */
  targetKey: string;
}

/** Plans a burst from `from` to a landing at `to`: an arc whose top is `liftPx` above the higher end. */
export function planRocket(now: number, from: Point, to: Point, targetKey: string, speedPx: number, liftPx: number, ceilingY: number): RocketRun {
  const via = { x: lerp(from.x, to.x, 0.35), y: Math.max(ceilingY, Math.min(from.y, to.y) - Math.max(0, liftPx)) };
  const length = Math.hypot(via.x - from.x, via.y - from.y) + Math.hypot(to.x - via.x, to.y - via.y);
  const durationMs = clamp((1000 * length) / Math.max(1, speedPx), ROCKET_MIN_MS, ROCKET_MAX_MS);
  return { t0: now, from: { ...from }, via, to: { ...to }, durationMs, targetKey };
}

export interface RocketPose {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: 'ignite' | 'burst' | 'descend';
  done: boolean;
}

/** Where the rocket is: still during ignition, then eased along the arc, braking into the landing. */
export function rocketAt(run: RocketRun, now: number): RocketPose {
  const t = now - run.t0;
  if (t < ROCKET_IGNITE_MS) return { x: run.from.x, y: run.from.y, vx: 0, vy: 0, phase: 'ignite', done: false };
  const raw = clamp((t - ROCKET_IGNITE_MS) / run.durationMs, 0, 1);
  const at = (r: number): Point => {
    const u = smooth(r);
    const a = 1 - u;
    return { x: a * a * run.from.x + 2 * a * u * run.via.x + u * u * run.to.x, y: a * a * run.from.y + 2 * a * u * run.via.y + u * u * run.to.y };
  };
  const p = at(raw);
  const q = at(Math.min(1, raw + 0.02));
  const dtS = (0.02 * run.durationMs) / 1000;
  const vx = raw >= 1 ? 0 : (q.x - p.x) / dtS;
  const vy = raw >= 1 ? 0 : (q.y - p.y) / dtS;
  return { x: p.x, y: p.y, vx, vy, phase: vy > 0 || raw > 0.6 ? 'descend' : 'burst', done: raw >= 1 };
}

// ---- gripping (screen top, window undersides) ----------------------------------------------------------

/** Where a grip run takes place. All px; `lineY` is the edge the hands hold. */
export type HangTarget =
  | {
      on: 'screenTop';
      displayId: string;
      /** The outer screen side it climbs up (and may climb down again). */
      side: 'left' | 'right';
      /** x of that side's line. */
      sideX: number;
      lineY: number;
      /** Where it rests along the top: clear of the corners. */
      x0: number;
      x1: number;
    }
  | { on: 'underside'; id: string; ownerId: string; lineY: number; x0: number; x1: number; gripX: number };

export type HangPhase = 'climbUp' | 'swingIn' | 'leap' | 'grip' | 'swingOut' | 'climbDown';
export type HangRelease = 'drop' | 'fling' | 'climbDown';

export interface HangRun {
  target: HangTarget;
  phase: HangPhase;
  /** Start of the current phase, ms. */
  t0: number;
  from: Point;
  /** Where along the line it is heading (grip phase), or null. */
  goalX: number | null;
  /** Hand-over-hand rhythm phase, radians (drives the pulsed speed). */
  swing: number;
  /** The way off asked for: climbing down starts once it is back at its side. */
  leaving: HangRelease | null;
}

export const HANG_SWING_IN_MS = 420;
export const HANG_LEAP_MS = 520;
/** One hand-over-hand reach, ms. */
export const HANG_REACH_MS = 460;
/** From this far into the leap the hands are up and the body swings under them. */
export const HANG_LEAP_CATCH = 0.55;

/**
 * The anchor of a gripping body: on the way up and down a side it is the grip on the wall (the body
 * above it, as in a climb); holding a line from below it is the held point itself, on the line, and
 * the body hangs under it (the renderer's `swing` pose).
 */
export interface HangParams {
  /** Body height: how far under the line a hanging body reaches, and above it a climbing one. */
  length: number;
  /** Climbing and traversing speeds, px/s. */
  climbSpeed: number;
  traverseSpeed: number;
  /** Body width, px (how far it swings in from a side). */
  width: number;
}

/** Speed factor of the hand-over-hand rhythm: surges with each reach, pauses between (mean about 0.9). */
export function reachPulse(swing: number): number {
  return 0.35 + 0.87 * Math.abs(Math.sin(swing));
}

export interface HangStep {
  x: number;
  y: number;
  facing: Facing | null;
  vx: number;
  vy: number;
  /** The climb down ended on the floor. */
  landed: boolean;
}

/** The x it swings to from a screen side (just inside it). */
export function swingInX(t: Extract<HangTarget, { on: 'screenTop' }>, width: number): number {
  return t.sideX + (t.side === 'left' ? 1 : -1) * width * 0.9;
}

/**
 * One step of a grip run (mutates `run`). `floorY` is the floor under the screen side (climbing
 * down ends there). The Mover has already refreshed `run.target` from the live surface.
 */
export function stepHang(run: HangRun, now: number, dtS: number, x: number, y: number, p: HangParams, floorY: number): HangStep {
  const t = run.target;
  // Where a climb up a screen side ends (and the climb down begins): the body just under the line.
  const topY = t.lineY + p.length;
  const out: HangStep = { x, y, facing: null, vx: 0, vy: 0, landed: false };
  const dt = Math.max(0, finite(dtS, 0));
  run.swing = (run.swing + (Math.PI * dt * 1000) / HANG_REACH_MS) % (Math.PI * 64);
  const next = (phase: HangPhase, from: Point): void => {
    run.phase = phase;
    run.t0 = now;
    run.from = from;
  };
  switch (run.phase) {
    case 'leap': {
      if (t.on !== 'underside') break;
      const k = clamp((now - run.t0) / HANG_LEAP_MS, 0, 1);
      // A springing reach: fast off the ground, easing as the hands find the edge.
      const e = 1 - (1 - k) * (1 - k);
      out.x = lerp(run.from.x, t.gripX, smooth(k));
      out.y = lerp(run.from.y, t.lineY, e);
      out.vy = dt > 0 ? (out.y - y) / dt : 0;
      if (k >= 1) next('grip', { x: out.x, y: out.y });
      break;
    }
    case 'climbUp': {
      if (t.on !== 'screenTop') break;
      out.facing = t.side === 'left' ? -1 : 1;
      out.x = t.sideX;
      const v = p.climbSpeed * reachPulse(run.swing);
      out.y = Math.max(topY, y - v * dt);
      out.vy = -v;
      if (out.y <= topY + 0.5) {
        out.y = topY;
        next('swingIn', { x: out.x, y: out.y });
      }
      break;
    }
    case 'swingIn': {
      if (t.on !== 'screenTop') break;
      const k = clamp((now - run.t0) / HANG_SWING_IN_MS, 0, 1);
      const to = swingInX(t, p.width);
      out.x = lerp(run.from.x, to, smooth(k));
      out.y = lerp(run.from.y, t.lineY, smooth(k));
      out.facing = t.side === 'left' ? 1 : -1;
      if (k >= 1) {
        next('grip', { x: out.x, y: out.y });
        // Clear of the corner before anything else.
        run.goalX ??= clamp(out.x, t.x0, t.x1);
      }
      break;
    }
    case 'grip': {
      out.y = t.lineY;
      const leavingBack = run.leaving === 'climbDown' && t.on === 'screenTop';
      const goal = leavingBack ? swingInX(t, p.width) : run.goalX;
      if (goal !== null) {
        const dx = goal - x;
        if (Math.abs(dx) <= 1) {
          out.x = goal;
          run.goalX = null;
          if (leavingBack) next('swingOut', { x: out.x, y: out.y });
        } else {
          const v = p.traverseSpeed * reachPulse(run.swing);
          out.x = x + Math.sign(dx) * Math.min(Math.abs(dx), v * dt);
          out.vx = Math.sign(dx) * v;
          out.facing = dx > 0 ? 1 : -1;
        }
      }
      break;
    }
    case 'swingOut': {
      if (t.on !== 'screenTop') break;
      const k = clamp((now - run.t0) / HANG_SWING_IN_MS, 0, 1);
      out.x = lerp(run.from.x, t.sideX, smooth(k));
      out.y = lerp(run.from.y, topY, smooth(k));
      out.facing = t.side === 'left' ? -1 : 1;
      if (k >= 1) next('climbDown', { x: out.x, y: out.y });
      break;
    }
    case 'climbDown': {
      if (t.on !== 'screenTop') break;
      out.facing = t.side === 'left' ? -1 : 1;
      out.x = t.sideX;
      const v = p.climbSpeed * reachPulse(run.swing);
      out.y = Math.min(floorY, y + v * dt);
      out.vy = v;
      out.landed = out.y >= floorY - 0.5;
      break;
    }
  }
  return out;
}

// ---- portals ------------------------------------------------------------------------------------------

export type PortalPhase = 'open' | 'enter' | 'transit' | 'exit' | 'close';

export interface PortalTimes {
  openMs: number;
  enterMs: number;
  transitMs: number;
  exitMs: number;
}

export interface PortalRun {
  t0: number;
  times: PortalTimes;
  /** The anchor where it stands before stepping in, and where it comes out. */
  from: Point;
  to: Point;
  /** Centres of the two portals. */
  entry: Point;
  exit: Point;
  /** Reduced motion: no shrinking, only a fade. */
  calm: boolean;
  fromKey: string;
  toKey: string;
}

export const PORTAL_CLOSE_MS = 420;

export interface PortalPose {
  phase: PortalPhase;
  /** The anchor now. */
  x: number;
  y: number;
  bodyScale: number;
  bodyAlpha: number;
  /** 0..1 how open each portal is. */
  entryOpen: number;
  exitOpen: number;
  done: boolean;
}

export function portalAt(run: PortalRun, now: number): PortalPose {
  const { openMs, enterMs, transitMs, exitMs } = run.times;
  const t = Math.max(0, now - run.t0);
  const shrink = (k: number): number => (run.calm ? 1 : lerp(1, 0.2, k));
  const base: PortalPose = { phase: 'open', x: run.from.x, y: run.from.y, bodyScale: 1, bodyAlpha: 1, entryOpen: 0, exitOpen: 0, done: false };
  if (t < openMs) {
    const k = smooth(t / Math.max(1, openMs));
    return { ...base, entryOpen: k, exitOpen: k };
  }
  const t1 = t - openMs;
  if (t1 < enterMs) {
    const k = smooth(t1 / Math.max(1, enterMs));
    return { ...base, phase: 'enter', x: lerp(run.from.x, run.entry.x, k), bodyScale: shrink(k), bodyAlpha: 1 - k, entryOpen: 1, exitOpen: 1 };
  }
  const t2 = t1 - enterMs;
  if (t2 < transitMs) return { ...base, phase: 'transit', x: run.to.x, y: run.to.y, bodyScale: shrink(1), bodyAlpha: 0, entryOpen: 1 - smooth(t2 / Math.max(1, transitMs)) * 0.5, exitOpen: 1 };
  const t3 = t2 - transitMs;
  if (t3 < exitMs) {
    const k = smooth(t3 / Math.max(1, exitMs));
    return { ...base, phase: 'exit', x: run.to.x, y: run.to.y, bodyScale: shrink(1 - k), bodyAlpha: k, entryOpen: Math.max(0, 0.5 - k), exitOpen: 1 };
  }
  const t4 = t3 - exitMs;
  const k = smooth(t4 / PORTAL_CLOSE_MS);
  return { ...base, phase: 'close', x: run.to.x, y: run.to.y, entryOpen: 0, exitOpen: 1 - k, done: t4 >= PORTAL_CLOSE_MS };
}

// ---- sticking -----------------------------------------------------------------------------------------

export interface StickRun {
  t0: number;
  holdMs: number;
  /** Slide speed down a side, px/s (0 on the top edge). */
  slide: number;
  on: 'left' | 'right' | 'top';
}

/** Where a stuck body is: it creeps down a side, a little faster as it gives way. */
export function stickSlide(run: StickRun, now: number, dtS: number): { dy: number; done: boolean } {
  const k = clamp((now - run.t0) / Math.max(1, run.holdMs), 0, 1);
  return { dy: run.slide * (0.3 + 1.4 * k * k) * Math.max(0, dtS), done: k >= 1 };
}
