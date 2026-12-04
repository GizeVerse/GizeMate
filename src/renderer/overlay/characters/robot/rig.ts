// The robot's rig: turns a Pose into final character-local geometry (anchor on the ground between the
// feet, x forward, y down). Rigid parts (torso with pack, head) are affine frames the painter and the
// geometry pass share; limbs are solved points. The antenna is a damped spring that lags the head.
// Everything is written into preallocated arrays once per frame.
import { clamp, finiteOr } from '../../character/kit';
import type { Pose } from './pose';

/** Affine matrix [a, b, c, d, e, f] as the canvas takes it. */
export type Frame = Float64Array;

export const HIP_Y = -17;
export const HIP_X = 5.2;
export const LEG_L = 7.2;
export const FOOT_REST_X = 7;
export const FOOT_REST_Y = -3.6;
export const FOOT_RX = 7;
export const FOOT_RY = 3.8;
/** Torso box in the upper-body frame (origin between the hips). */
export const TORSO = { x0: -12.5, y0: -23, x1: 12.5, y1: 1.5, r: 8 } as const;
/** The rocket pack behind the torso, and its two nozzle mouths. */
export const PACK = { x0: -20.5, y0: -21.5, x1: -9, y1: -5, r: 4.5 } as const;
export const NOZZLES = [-18.2, -12.6] as const;
export const NOZZLE_Y = -0.4;
export const NECK_Y = -23;
/** Head box in the head frame (origin at the neck). */
export const HEAD = { x0: -17.5, y0: -29.5, x1: 20.5, y1: -0.5, r: 11.5 } as const;
export const HEAD_CY = (HEAD.y0 + HEAD.y1) / 2;
export const EAR_X = -16.5;
export const EAR_R = 6;
export const SHOULDER_X = 11;
export const SHOULDER_Y = -17;
export const ARM_L1 = 8;
export const ARM_L2 = 8;
export const ANT_X = 0;
export const ANT_LEN = 10.5;
export const GRIP_Y = -66;

const frame = (): Frame => new Float64Array([1, 0, 0, 1, 0, 0]);

/** out = parent * translate(x, y) * rotate(a). */
function child(out: Frame, parent: Frame, x: number, y: number, a: number): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const a0 = parent[0]!;
  const b0 = parent[1]!;
  const c0 = parent[2]!;
  const d0 = parent[3]!;
  out[0] = a0 * c + c0 * s;
  out[1] = b0 * c + d0 * s;
  out[2] = c0 * c - a0 * s;
  out[3] = d0 * c - b0 * s;
  out[4] = a0 * x + c0 * y + parent[4]!;
  out[5] = b0 * x + d0 * y + parent[5]!;
}

export const fx = (m: Frame, x: number, y: number): number => m[0]! * x + m[2]! * y + m[4]!;
export const fy = (m: Frame, x: number, y: number): number => m[1]! * x + m[3]! * y + m[5]!;

export class RobotRig {
  readonly root = frame();
  readonly body = frame();
  readonly head = frame();
  /** Arms: shoulder, elbow, hand (x,y pairs); index 0 = back arm, 1 = front arm. */
  readonly arm = [new Float64Array(6), new Float64Array(6)];
  /** Legs: hip, knee, ankle; index 0 = back leg, 1 = front leg. */
  readonly leg = [new Float64Array(6), new Float64Array(6)];
  /** Foot centres (x, y pairs: back, front). */
  readonly foot = new Float64Array(4);
  /** Antenna base, control point and tip. */
  readonly antenna = new Float64Array(6);
  antAngle = 0;
  private antVel = 0;
  private prevX = 0;
  private prevVx = 0;
  private hasPrev = false;
  /** Total head angle and the mean body scale (painters size details with it). */
  headAngle = 0;
  scale = 1;
  /** Unit direction the boosters blow in (down and a little back). */
  jetX = 0;
  jetY = 1;
  /** Ground shadow centre and strength. */
  shadowX = 0;
  shadowK = 1;

  /** Solves the pose into geometry; `dtSec` advances the antenna spring. */
  solve(p: Pose, dtSec: number): void {
    const dt = clamp(finiteOr(dtSec, 0), 0, 0.1);
    this.scale = (p.sx + p.sy) / 2;
    // root = translate(off + pivot) * rotate * translate(-pivot) * scale (squash about the ground).
    const pivY = -22 + (GRIP_Y + 22) * p.pivScruff;
    const c = Math.cos(p.rot);
    const s = Math.sin(p.rot);
    const r = this.root;
    r[0] = c * p.sx;
    r[1] = s * p.sx;
    r[2] = -s * p.sy;
    r[3] = c * p.sy;
    r[4] = p.offX + s * pivY;
    r[5] = p.offY + pivY - c * pivY;

    child(this.body, r, 0, HIP_Y + p.crouch, p.lean);
    child(this.head, this.body, p.headX, NECK_Y + p.headY, p.headRot);
    this.headAngle = p.rot + p.lean + p.headRot;

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      // Leg: hips ride the crouch, feet keep their ground spots; the knee bends forward (two-bone IK).
      const hx = side * HIP_X;
      const hy = HIP_Y + p.crouch;
      const tx = side * FOOT_REST_X + (i === 0 ? p.footLX : p.footRX);
      const ty = FOOT_REST_Y + (i === 0 ? p.footLY : p.footRY);
      const dx = tx - hx;
      const dy = ty - hy;
      const dist = Math.hypot(dx, dy);
      const reach = Math.min(dist, LEG_L * 2 - 0.01);
      const ux = dist > 1e-6 ? dx / dist : 0;
      const uy = dist > 1e-6 ? dy / dist : 1;
      const ax = hx + ux * reach;
      const ay = hy + uy * reach;
      const h = Math.sqrt(Math.max(0, LEG_L * LEG_L - (reach / 2) * (reach / 2)));
      const kx = hx + ux * (reach / 2) + uy * h;
      const ky = hy + uy * (reach / 2) - ux * h;
      const leg = this.leg[i]!;
      leg[0] = fx(r, hx, hy);
      leg[1] = fy(r, hx, hy);
      leg[2] = fx(r, kx, ky);
      leg[3] = fy(r, kx, ky);
      leg[4] = fx(r, ax, ay);
      leg[5] = fy(r, ax, ay);
      this.foot[i * 2] = fx(r, ax + 1.6, ay + 0.2);
      this.foot[i * 2 + 1] = fy(r, ax + 1.6, ay + 0.2);

      // Arm: shoulder on the torso, two segments by angle.
      const a = i === 0 ? p.armLa : p.armRa;
      const b = i === 0 ? p.armLb : p.armRb;
      const sx = side * SHOULDER_X;
      const ex = sx + ARM_L1 * Math.sin(a);
      const ey = SHOULDER_Y + ARM_L1 * Math.cos(a);
      const wx = ex + ARM_L2 * Math.sin(a + b);
      const wy = ey + ARM_L2 * Math.cos(a + b);
      const arm = this.arm[i]!;
      arm[0] = fx(this.body, sx, SHOULDER_Y);
      arm[1] = fy(this.body, sx, SHOULDER_Y);
      arm[2] = fx(this.body, ex, ey);
      arm[3] = fy(this.body, ex, ey);
      arm[4] = fx(this.body, wx, wy);
      arm[5] = fy(this.body, wx, wy);
    }

    const jx = -0.22 * Math.cos(p.rot + p.lean) - Math.sin(p.rot + p.lean);
    const jy = Math.cos(p.rot + p.lean) - 0.22 * Math.sin(p.rot + p.lean);
    const jl = Math.hypot(jx, jy) || 1;
    this.jetX = jx / jl;
    this.jetY = jy / jl;

    this.shadowX = p.offX;
    this.shadowK = clamp(p.shadow * (1 + Math.min(0, p.offY) / 60), 0, 1.2);

    // Antenna: a spring toward the head's own angle plus the pose, laid back by droop, trailing motion.
    const bx = fx(this.head, ANT_X, HEAD.y0 + 1);
    const by = fy(this.head, ANT_X, HEAD.y0 + 1);
    let vx = 0;
    let ax = 0;
    if (this.hasPrev && dt > 0) {
      vx = clamp((bx - this.prevX) / dt, -400, 400);
      ax = clamp((vx - this.prevVx) / dt, -5000, 5000);
    }
    const target = this.headAngle + p.antA - 1.75 * p.antDroop - clamp(vx * 0.0025, -0.5, 0.5);
    if (!this.hasPrev) {
      this.antAngle = target;
      this.antVel = 0;
    } else if (dt > 0) {
      this.antVel += (-ax * 0.0008 + (target - this.antAngle) * 90 - this.antVel * 9) * dt;
      this.antVel = clamp(this.antVel, -22, 22);
      this.antAngle = clamp(this.antAngle + this.antVel * dt, target - 1.1, target + 1.1);
    }
    if (dt > 0 || !this.hasPrev) {
      this.prevX = bx;
      this.prevVx = vx;
    }
    this.hasPrev = true;
    const dx = Math.sin(this.antAngle);
    const dy = -Math.cos(this.antAngle);
    const len = ANT_LEN * this.scale;
    const bend = -this.antVel * 0.02 * len;
    const ant = this.antenna;
    ant[0] = bx;
    ant[1] = by;
    ant[2] = bx + dx * len * 0.5 - dy * bend;
    ant[3] = by + dy * len * 0.5 + dx * bend;
    ant[4] = bx + dx * len;
    ant[5] = by + dy * len;
  }

  /** Forgets motion-derived state (after a position snap). */
  reset(p: Pose): void {
    this.hasPrev = false;
    this.antVel = 0;
    this.prevX = 0;
    this.prevVx = 0;
    this.solve(p, 0);
  }
}
