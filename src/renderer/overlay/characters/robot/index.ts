// The robot as a CharacterRenderer: a small rounded robot with a visor face, one springy antenna, an
// ear dial, mitten hands and a rocket backpack. Pose, clips, rig and painter live beside this file;
// this class is the seam (geometry roles, tracked points, emote anchor, draw).
import type { AnimInput, CharacterRenderer, DrawParams, EmoteAnchor, GeometryCollector } from '../../character/types';
import type { Ctx2D } from '../../character/kit';
import { RobotAnimator } from './animator';
import { ARM_W, BULB_R, drawRobot, drawRobotShadow, exhaustPuff, EXHAUST_PUFFS, flameLength, HAND_R, LEG_W, scanBeam, type RobotDrawState } from './draw';
import { getRobotPalette } from './palettes';
import type { Pose } from './pose';
import { EAR_R, EAR_X, FOOT_RX, FOOT_RY, fx, fy, HEAD, HEAD_CY, NOZZLES, NOZZLE_Y, PACK, RobotRig, TORSO, type Frame } from './rig';

/** Extra radius around a traced point: half the outline and a little anti-aliasing. */
const EDGE = 1.7;

/**
 * Hit roles (indices into the scene's hit rects): head 0, torso and pack 1, back arm 2, front arm 3,
 * back leg 4, front leg 5, antenna 6. Flames, beams, steam and sparks are drawn bounds only: they
 * never take a click.
 */
export class RobotRenderer implements CharacterRenderer {
  readonly id = 'robot' as const;
  readonly animator: RobotAnimator;
  readonly rig = new RobotRig();
  private pixel = false;
  private readonly st: RobotDrawState;
  private g: GeometryCollector | null = null;
  private readonly tmp = new Float64Array(4);

  constructor(random: () => number) {
    this.animator = new RobotAnimator(random);
    this.st = { pose: this.animator.pose, clock: 0, calm: 0, gazeX: 0, gazeY: 0, dial: this.animator.dial };
    // First solve so measure/draw work before the first advance.
    this.rig.solve(this.animator.pose, 0);
  }

  get pose(): Pose {
    return this.animator.pose;
  }

  get blending(): boolean {
    return this.animator.blending;
  }

  get reacting(): boolean {
    return this.animator.reacting;
  }

  advance(input: AnimInput, simTime: number, dtMs: number, motionX: number, _motionY: number): void {
    const pose = this.animator.update(input, simTime, dtMs, motionX);
    this.rig.solve(pose, this.animator.dtSec);
  }

  resetMotion(): void {
    this.animator.reset();
    this.rig.reset(this.animator.pose);
  }

  private add(x: number, y: number, r: number, hit: number): void {
    this.g!.add(x, y, r, hit);
  }

  /** The twelve outline points of a rounded box in a part's frame. */
  private box(m: Frame, x0: number, y0: number, x1: number, y1: number, r: number, hit: number): void {
    const k = r * 0.25;
    this.point(m, x0 + r, y0, hit);
    this.point(m, x1 - r, y0, hit);
    this.point(m, x1, y0 + r, hit);
    this.point(m, x1, y1 - r, hit);
    this.point(m, x1 - r, y1, hit);
    this.point(m, x0 + r, y1, hit);
    this.point(m, x0, y1 - r, hit);
    this.point(m, x0, y0 + r, hit);
    this.point(m, x0 + k, y0 + k, hit);
    this.point(m, x1 - k, y0 + k, hit);
    this.point(m, x1 - k, y1 - k, hit);
    this.point(m, x0 + k, y1 - k, hit);
  }

  private point(m: Frame, x: number, y: number, hit: number): void {
    this.add(fx(m, x, y), fy(m, x, y), EDGE, hit);
  }

  measure(g: GeometryCollector): void {
    this.g = g;
    const rig = this.rig;
    const pose = this.animator.pose;
    const sc = rig.scale;
    this.box(rig.head, HEAD.x0, HEAD.y0, HEAD.x1, HEAD.y1, HEAD.r, 0);
    this.add(fx(rig.head, EAR_X, HEAD_CY + 0.5), fy(rig.head, EAR_X, HEAD_CY + 0.5), EAR_R * sc + EDGE, 0);
    this.box(rig.body, TORSO.x0, TORSO.y0 - 3, TORSO.x1, TORSO.y1, TORSO.r, 1);
    this.box(rig.body, PACK.x0, PACK.y0, PACK.x1, PACK.y1, PACK.r, 1);
    for (let i = 0; i < 2; i++) {
      this.point(rig.body, NOZZLES[i]! - 2.7, NOZZLE_Y, 1);
      this.point(rig.body, NOZZLES[i]! + 2.7, NOZZLE_Y, 1);
      const a = rig.arm[i]!;
      const armR = ARM_W * 0.625 * sc + EDGE;
      this.add(a[0]!, a[1]!, armR, 2 + i);
      this.add(a[2]!, a[3]!, armR, 2 + i);
      this.add(a[4]!, a[5]!, HAND_R * sc + EDGE, 2 + i);
      const l = rig.leg[i]!;
      const legR = LEG_W * 0.625 * sc + EDGE;
      this.add(l[0]!, l[1]!, legR, 4 + i);
      this.add(l[2]!, l[3]!, legR, 4 + i);
      this.add(l[4]!, l[5]!, legR, 4 + i);
      const x = rig.foot[i * 2]!;
      const y = rig.foot[i * 2 + 1]!;
      const ry = FOOT_RY * sc;
      this.add(x - (FOOT_RX * sc - ry), y, ry + EDGE, 4 + i);
      this.add(x + (FOOT_RX * sc - ry), y, ry + EDGE, 4 + i);
    }
    const an = rig.antenna;
    this.add(an[0]!, an[1]!, 2.4, 6);
    this.add(an[2]!, an[3]!, 2.4, 6);
    this.add(an[4]!, an[5]!, BULB_R + 1.6, 6);
    // The light's halo: drawn bounds only.
    this.add(an[4]!, an[5]!, BULB_R + 6, -1);
    // Pendant (when worn) hangs below the collar.
    this.add(fx(rig.body, 1, TORSO.y0 + 14), fy(rig.body, 1, TORSO.y0 + 14), 9, -1);

    // ---- effects: bounds only ----------------------------------------------------------------
    if (pose.thrust > 0.02) {
      const clock = this.animator.clock;
      for (let i = 0; i < 2; i++) {
        const x = fx(rig.body, NOZZLES[i]!, NOZZLE_Y);
        const y = fy(rig.body, NOZZLES[i]!, NOZZLE_Y);
        const len = flameLength(pose.thrust, clock, i, this.animator.calm);
        this.add(x, y, 6, -1);
        this.add(x + rig.jetX * len * 0.5, y + rig.jetY * len * 0.5, 6, -1);
        this.add(x + rig.jetX * len, y + rig.jetY * len, 2.5, -1);
      }
      for (let k = 0; k < EXHAUST_PUFFS; k++) {
        exhaustPuff(rig, pose.thrust, clock, k, this.tmp);
        this.add(this.tmp[0]!, this.tmp[1]!, this.tmp[2]! + 1, -1);
      }
    }
    if (pose.scan >= 0) {
      scanBeam(rig, pose.scan, this.tmp);
      this.add(this.tmp[2]!, this.tmp[3]! - 5, 2.5, -1);
      this.add(this.tmp[2]!, this.tmp[3]! + 5, 2.5, -1);
      this.add(this.tmp[0]!, this.tmp[1]!, 2, -1);
    }
    if (pose.beam >= 0) {
      this.add(an[4]! - 27, an[5]! - 27, 1, -1);
      this.add(an[4]! + 27, an[5]! + 2, 1, -1);
    }
    if (pose.steam >= 0) {
      this.add(rig.shadowX - 40, -5, 8, -1);
      this.add(rig.shadowX + 40, -5, 8, -1);
    }
    if (pose.spark > 0.03) {
      const x = fx(rig.head, 1, HEAD_CY);
      const y = fy(rig.head, 1, HEAD_CY);
      this.add(x - 32, y - 32, 2, -1);
      this.add(x + 32, y, 2, -1);
    }
    const k = rig.shadowK;
    g.addGround(rig.shadowX + 0.5, 17 * k + 3, 3.8 * k + 1.5);
    this.g = null;
  }

  trackedPoints(out: Float64Array): void {
    const rig = this.rig;
    out[0] = rig.antenna[4]!;
    out[1] = rig.antenna[5]!;
    out[2] = fx(rig.head, HEAD.x1, HEAD_CY);
    out[3] = fy(rig.head, HEAD.x1, HEAD_CY);
    out[4] = rig.arm[1]![4]!;
    out[5] = rig.arm[1]![5]!;
  }

  emoteAnchor(out: EmoteAnchor): void {
    out.x = fx(this.rig.head, 1, HEAD_CY);
    out.y = fy(this.rig.head, 1, HEAD_CY);
    out.lift = 40;
    out.side = 7;
  }

  draw(ctx: Ctx2D, o: DrawParams): void {
    const ppu = Number.isFinite(o.pixelsPerUnit) && o.pixelsPerUnit > 0 ? o.pixelsPerUnit : 1;
    const outline = Number.isFinite(o.outline) ? Math.min(8, Math.max(0.3, o.outline)) : 1.6;
    this.pixel = ppu < 0.6;
    const st = this.st;
    st.clock = this.animator.clock;
    st.calm = this.animator.calm;
    st.gazeX = this.animator.gazeX;
    st.gazeY = this.animator.gazeY;
    st.dial = this.animator.dial;
    drawRobot(ctx, this.rig, st, getRobotPalette(o.skin), { outline, shadow: o.shadow, pixelsPerUnit: ppu, accessory: o.accessory });
  }

  drawShadow(ctx: Ctx2D): void {
    drawRobotShadow(ctx, this.rig, this.pixel);
  }
}

export function createRobotRenderer(random: () => number): CharacterRenderer {
  return new RobotRenderer(random);
}
