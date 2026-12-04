// Turns the sim's clip choice into the robot's living pose: clip sampling with cross-fades, plus the
// procedural layers (blinks, gaze, idle routines, moods, reactions, the held pendulum, the boosters)
// and the reduced-motion calming. Allocation-free after construction; no timers of its own (it only
// advances with the frames the scene draws).
import { ANIM_CLIPS, type AnimClip } from '../../../../shared/cat';
import { CLIP_META } from '../../../../shared/animationCatalog';
import { MOODS } from '../../../../shared/companion';
import { ROBOT_MODULE } from '../../../../shared/characters/robot';
import { resolveForCharacter } from '../../../../core/behavior/character';
import { clamp, clamp01, damp, finiteOr, lerp, sseg, TAU } from '../../character/kit';
import type { AnimInput } from '../../character/types';
import { sampleClip, type ClipCtx } from './clips';
import { blendPose, copyPose, createPose, sanitizePose } from './pose';
import type { Pose } from './pose';

const RESOLVED: ReadonlyMap<string, AnimClip> = new Map(ANIM_CLIPS.map((c) => [c, resolveForCharacter(ROBOT_MODULE, c)] as const));

/** How freely the idle routines play over a clip. */
const IDLE_WEIGHT: Readonly<Partial<Record<AnimClip, number>>> = { stand: 1, sit: 0.85, loaf: 0.35 };
export const IDLE_ROUTINES = 7;
const MOOD_RATE_UP = 4;
const MOOD_RATE_DOWN = 2.5;
const REACTION_S: Readonly<Record<string, number>> = { earFlick: 0.35, tailFlick: 0.5, headTilt: 0.7 };
/** Where the face is, character-local (what the gaze is measured from). */
const FACE_X = 3;
const FACE_Y = -54;

export class RobotAnimator {
  /** The final pose of this frame. */
  readonly pose = createPose();
  private readonly neutral = createPose();
  private readonly target = createPose();
  private readonly from = createPose();
  private readonly mixed = createPose();
  private readonly ctx: ClipCtx = { t: 0, speed: 0, gait: 0, impact: 0.5, amp: 1 };
  private clip: AnimClip = 'stand';
  private started = false;
  private fade = 1;
  private fadeMs = 180;
  private loopClock = 0;
  private lastStart = 0;
  private speedSm = 0;
  private gait = 0;
  // Blink (uneven intervals, now and then twice).
  private blinkIn = 2.5;
  private blinkT = -1;
  private blinkAgain = false;
  // Idle routines.
  private routineIn = 4;
  private routine = -1;
  private routineT = 0;
  private routineLen = 1.6;
  private routineDir = 1;
  private lastRoutine = -1;
  // Gaze: toward the pointer, else an occasional glance of its own.
  gazeX = 0;
  gazeY = 0;
  private gazeW = 0;
  private lookX = 0;
  private lookY = 0;
  private glanceIn = 2;
  private glanceX = 0;
  private glanceY = 0;
  /** The ear dial's angle (it clicks round). */
  dial = 0.6;
  private dialTarget = 0.6;
  private readonly mood = new Float64Array(MOODS.length);
  private contentment = 0.5;
  private reactAt = Number.NEGATIVE_INFINITY;
  private reactKind = '';
  private reactT = 1;
  private reactLen = 0.4;
  // Held pendulum.
  private pend = 0;
  private pendV = 0;
  private heldW = 0;
  private sleepD = 0;
  // Boosters.
  private rocketW = 0;
  private thrust = 0;
  private flightLean = 0;
  /** Reduced-motion weight 0..1 (eased). */
  calm = 0;
  reacting = false;
  blending = false;
  /** Seconds-based clock for effects (flame flicker, exhaust). */
  clock = 0;
  dtSec = 0;

  constructor(private readonly random: () => number) {
    this.blinkIn = 1.5 + this.rnd() * 3.5;
    this.routineIn = 2.5 + this.rnd() * 3;
    this.glanceIn = 1.5 + this.rnd() * 3;
  }

  private rnd(): number {
    const v = this.random();
    return Number.isFinite(v) ? clamp01(v) : 0.5;
  }

  /** The clip actually drawn for the current input. */
  get activeClip(): AnimClip {
    return this.clip;
  }

  reset(): void {
    this.pend = 0;
    this.pendV = 0;
    this.flightLean = 0;
  }

  update(input: AnimInput, simTimeMs: number, dtMs: number, motionX: number): Pose {
    const dt = clamp(finiteOr(dtMs, 0) / 1000, 0, 0.1);
    this.dtSec = dt;
    this.clock += dt;
    if (this.clock > 1e5) this.clock = 0;
    const sim = finiteOr(simTimeMs, 0);
    const rc = RESOLVED.get(input.clip) ?? 'stand';
    const start = finiteOr(input.clipStartedAt, 0);
    const meta = CLIP_META[rc];

    // ---- clip switching and cross-fade -------------------------------------------------------
    if (!this.started) {
      this.started = true;
      this.clip = rc;
      this.fade = 1;
      this.lastStart = start;
      this.loopClock = Math.max(0, (sim - start) / 1000);
      this.sleepD = input.sleeping ? 1 : 0;
    } else if (rc !== this.clip || (!meta.loop && Math.abs(start - this.lastStart) > 1)) {
      copyPose(this.from, this.mixed);
      this.clip = rc;
      this.lastStart = start;
      this.loopClock = 0;
      this.fade = 0;
      this.fadeMs = clamp(meta.fadeInMs, 80, 280);
    } else {
      this.lastStart = start;
    }

    // ---- inputs, smoothed ------------------------------------------------------------------
    const rm = input.reducedMotion === true ? 1 : 0;
    this.calm = damp(this.calm, rm, 4, dt);
    if (Math.abs(this.calm - rm) < 0.01) this.calm = rm;
    const amp = 1 - 0.65 * this.calm;
    const animSpeed = clamp(finiteOr(input.animSpeed, 1), 0.25, 3) * (1 - 0.35 * this.calm);
    this.speedSm = damp(this.speedSm, Math.max(0, finiteOr(input.speed, 0)), 8, dt);
    // An even cadence: steps per second follow the ground covered.
    this.gait += dt * TAU * (0.7 + 1.35 * this.speedSm) * animSpeed;
    if (this.gait > 1e5) this.gait %= TAU;
    this.loopClock += dt * animSpeed;
    this.contentment = damp(this.contentment, clamp01(finiteOr(input.contentment, 0.5)), 2, dt);
    const sleeping = input.sleeping === true;
    this.sleepD = damp(this.sleepD, sleeping ? clamp01(finiteOr(input.sleepDepth ?? 0.6, 0.6)) : 0, 1.2, dt);
    for (let i = 0; i < MOODS.length; i++) {
      const tgt = input.mood === MOODS[i] ? 1 : 0;
      this.mood[i] = damp(this.mood[i]!, tgt, tgt > this.mood[i]! ? MOOD_RATE_UP : MOOD_RATE_DOWN, dt);
    }

    // ---- sample the clip --------------------------------------------------------------------
    const c = this.ctx;
    c.t = meta.loop ? this.loopClock : Math.max(0, (sim - start) / 1000) * animSpeed;
    c.speed = this.speedSm;
    c.gait = this.gait;
    c.impact = clamp01(finiteOr(input.impact ?? 0.5, 0.5));
    c.amp = amp;
    sampleClip(this.target, rc, c);
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + (dt * 1000) / this.fadeMs);
      blendPose(this.mixed, this.from, this.target, this.fade * this.fade * (3 - 2 * this.fade));
      this.blending = this.fade < 1;
    } else {
      this.blending = false;
      copyPose(this.mixed, this.target);
    }
    const out = this.pose;
    copyPose(out, this.mixed);

    // ---- blinks -----------------------------------------------------------------------------
    this.blinkIn -= dt;
    if (this.blinkT < 0 && this.blinkIn <= 0) {
      this.blinkIn = 2.4 + this.rnd() * 4.4;
      if (out.eye > 0.35) {
        this.blinkT = 0;
        this.blinkAgain = this.rnd() < 0.16;
      }
    }
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const u = this.blinkT / (0.13 + 0.1 * this.calm + 0.12 * this.moodWeight('sleepy'));
      if (u >= 1) {
        this.blinkT = -1;
        if (this.blinkAgain) {
          this.blinkAgain = false;
          this.blinkIn = 0.14;
        }
      } else out.eye *= 1 - Math.sin(Math.PI * u) * 0.98;
    }

    // ---- idle routines ----------------------------------------------------------------------
    const idleW = sleeping ? 0 : (IDLE_WEIGHT[rc] ?? 0);
    if (this.routine < 0) {
      if (idleW > 0) this.routineIn -= dt;
      if (this.routineIn <= 0) {
        let k = Math.floor(this.rnd() * IDLE_ROUTINES) % IDLE_ROUTINES;
        if (k === this.lastRoutine) k = (k + 1) % IDLE_ROUTINES;
        this.routine = k;
        this.lastRoutine = k;
        this.routineT = 0;
        this.routineLen = (1.4 + this.rnd() * 1.2) * (1 + 0.3 * this.calm);
        this.routineDir = this.rnd() < 0.5 ? -1 : 1;
        if (k === 1) this.dialTarget += this.routineDir * (TAU / 4);
      }
    }
    if (this.routine >= 0) {
      this.routineT += dt;
      const u = this.routineT / this.routineLen;
      if (u >= 1 || idleW === 0) {
        this.routine = -1;
        this.routineIn = 3 + this.rnd() * 4.5;
      } else this.applyRoutine(out, u, idleW * amp);
    }

    // ---- gaze -------------------------------------------------------------------------------
    const hasLook = input.hasLook === true && Number.isFinite(input.lookX) && Number.isFinite(input.lookY);
    this.gazeW = damp(this.gazeW, hasLook ? out.lookW : 0, 6, dt);
    if (hasLook) {
      this.lookX = clamp((input.lookX - FACE_X) / 70, -1, 1);
      this.lookY = clamp((input.lookY - FACE_Y) / 60, -1, 1);
    }
    this.glanceIn -= dt;
    if (this.glanceIn <= 0) {
      this.glanceIn = 1.8 + this.rnd() * 3.6;
      const centre = this.rnd() < 0.45;
      this.glanceX = centre ? 0 : this.rnd() * 1.4 - 0.7;
      this.glanceY = centre ? 0 : this.rnd() * 0.8 - 0.4;
    }
    const idleGlance = idleW * (1 - this.gazeW) * amp;
    this.gazeX = damp(this.gazeX, this.lookX * this.gazeW + this.glanceX * idleGlance, 11, dt);
    this.gazeY = damp(this.gazeY, this.lookY * this.gazeW + this.glanceY * idleGlance, 11, dt);
    // The head follows a little after the eyes.
    out.turn += this.lookX * 0.5 * this.gazeW;
    out.headRot += this.lookY * 0.09 * this.gazeW;
    out.headX += this.lookX * 0.9 * this.gazeW;

    // ---- moods and contentment --------------------------------------------------------------
    const happy = this.moodWeight('happy');
    out.smile += 0.35 * happy + (this.contentment - 0.5) * 0.3;
    out.blush += 0.3 * happy;
    const curious = this.moodWeight('curious');
    out.antA += 0.22 * curious;
    out.headRot += 0.05 * curious;
    const sleepy = this.moodWeight('sleepy');
    out.eye *= 1 - 0.38 * sleepy;
    out.antDroop += 0.35 * sleepy;
    out.glow -= 0.2 * sleepy;
    const startled = this.moodWeight('startled');
    out.wide += 0.45 * startled;
    out.glow += 0.2 * startled;
    const scared = this.moodWeight('scared');
    out.wide += 0.3 * scared;
    out.antDroop += 0.5 * scared;
    const excited = this.moodWeight('excited');
    out.glow += 0.25 * excited;
    out.smile += 0.25 * excited;
    out.antA += 0.18 * excited * Math.sin(this.clock * 7) * amp;
    const relaxed = this.moodWeight('relaxed');
    out.eye *= 1 - 0.08 * relaxed;
    out.smile += 0.25 * relaxed;
    const confused = this.moodWeight('confused');
    out.wonk += 0.35 * confused;
    out.headRot += 0.07 * confused;
    out.glow -= 0.25 * this.sleepD;

    // ---- reaction layer (antenna flick, antenna wag, head tilt) -----------------------------
    let active = false;
    const rx = input.reaction;
    if (rx && Number.isFinite(rx.at) && rx.at !== this.reactAt) {
      this.reactAt = rx.at;
      this.reactKind = rx.kind;
      this.reactT = 0;
      this.reactLen = (REACTION_S[rx.kind] ?? 0.4) * (1 + 0.5 * this.calm);
      if (rx.kind === 'earFlick') this.dialTarget += TAU / 3;
    }
    if (this.reactT < this.reactLen) {
      this.reactT += dt;
      const u = clamp01(this.reactT / this.reactLen);
      const b = Math.sin(Math.PI * u) * amp;
      if (this.reactKind === 'earFlick') {
        out.antA += -0.6 * b;
        out.glow += 0.25 * b;
      } else if (this.reactKind === 'tailFlick') {
        out.antA += 0.6 * Math.sin(u * TAU * 2) * (1 - u) * amp;
        out.glow += 0.2 * b;
      } else {
        out.headRot += 0.2 * b;
        out.headX += 1.2 * b;
      }
      active = true;
    }
    this.dial = damp(this.dial, this.dialTarget, 14, dt);
    if (this.dialTarget > TAU * 8) {
      this.dialTarget -= TAU * 8;
      this.dial -= TAU * 8;
    } else if (this.dialTarget < -TAU * 8) {
      this.dialTarget += TAU * 8;
      this.dial += TAU * 8;
    }

    // ---- held: a pendulum about the head that follows the body's motion ---------------------
    const held = rc === 'held';
    this.heldW = damp(this.heldW, held ? 1 : 0, 8, dt);
    const mx = finiteOr(motionX, 0);
    const vx = dt > 0 ? clamp(mx / Math.max(dt, 1 / 120), -2000, 2000) : 0;
    if (dt > 0) {
      const acc = -34 * this.pend - 3.4 * this.pendV - vx * 0.002 * (held ? 1 : 0);
      this.pendV = clamp(this.pendV + acc * dt, -8, 8);
      this.pend = clamp(this.pend + this.pendV * dt, -0.6, 0.6);
    }
    if (this.heldW > 0.01) {
      out.rot += this.pend * this.heldW * (1 - 0.5 * this.calm);
      out.footLX += -this.pend * 4 * this.heldW;
      out.footRX += -this.pend * 4 * this.heldW;
      active = true;
    } else if (Math.abs(this.pend) < 0.002 && Math.abs(this.pendV) < 0.01) {
      this.pend = 0;
      this.pendV = 0;
    }

    // ---- boosters ---------------------------------------------------------------------------
    const rocket = input.stance === 'rocket';
    this.rocketW = damp(this.rocketW, rocket ? 1 : 0, rocket ? 14 : 7, dt);
    const want = !rocket ? 0 : rc === 'jump' ? 1 : rc === 'fall' ? 0.7 : 0.42;
    this.thrust = damp(this.thrust, want, want > this.thrust ? 16 : 11, dt);
    if (this.thrust < 0.015 && want === 0) this.thrust = 0;
    out.thrust = this.thrust;
    this.flightLean = damp(this.flightLean, rocket ? clamp(vx * 0.0014, -0.18, 0.32) : 0, 6, dt);
    const w = this.rocketW * (rc === 'jump' || rc === 'fall' ? 1 : 0);
    if (w > 0.002) {
      // Flight posture: arms swept down and back, boots together under the body, determined eyes.
      const braking = rc === 'fall' ? 1 : 0;
      out.armLa = lerp(out.armLa, braking ? -0.95 : -0.6, w);
      out.armRa = lerp(out.armRa, braking ? 0.85 : -0.28, w);
      out.armLb = lerp(out.armLb, 0.1, w);
      out.armRb = lerp(out.armRb, braking ? 0.2 : 0.15, w);
      out.footLX = lerp(out.footLX, 1.5, w);
      out.footRX = lerp(out.footRX, -2.5, w);
      out.footLY = lerp(out.footLY, braking ? -0.5 : -1.8, w);
      out.footRY = lerp(out.footRY, braking ? 0 : -2.6, w);
      out.sx = lerp(out.sx, 1, w);
      out.sy = lerp(out.sy, 1, w);
      out.wide *= 1 - w;
      out.smile = lerp(out.smile, 0.55, w);
      out.antA = lerp(out.antA, -0.75, w);
      out.battery = lerp(out.battery, 0.5, w);
      out.shadow *= 1 - 0.5 * w;
    }
    out.lean += this.flightLean * this.rocketW * (1 - 0.5 * this.calm);
    out.offY += Math.sin(this.clock * 19) * 0.5 * this.rocketW * this.thrust * amp * (rc === 'crouch' ? 0 : 1);

    // ---- reduced motion: small amplitudes, no big swings, no particle-like effects ----------
    const cm = this.calm;
    if (cm > 0.001) {
      out.offX *= 1 - 0.6 * cm;
      out.rot *= 1 - 0.75 * cm;
      out.lean *= 1 - 0.35 * cm;
      out.sx = 1 + (out.sx - 1) * (1 - 0.65 * cm);
      out.sy = 1 + (out.sy - 1) * (1 - 0.65 * cm);
      out.offY *= 1 - 0.5 * cm;
      out.spark *= 1 - cm;
    }

    sanitizePose(out, this.neutral);
    this.reacting = active;
    return out;
  }

  private moodWeight(name: (typeof MOODS)[number]): number {
    const w = this.mood[MOODS.indexOf(name)] ?? 0;
    return w < 1e-3 ? 0 : w;
  }

  /** The small routines it runs while idle; `w` = layer weight, `u` = 0..1 through the routine. */
  private applyRoutine(p: Pose, u: number, w: number): void {
    // Quick in, a flat hold, quick out: a servo, not a sway.
    const env = sseg(u, 0, 0.16) * (1 - sseg(u, 0.8, 1)) * w;
    const d = this.routineDir;
    switch (this.routine) {
      case 0: {
        // Looks one way, then the other.
        const k = sseg(u, 0.08, 0.2) * (1 - 2 * sseg(u, 0.45, 0.58)) * (1 - sseg(u, 0.82, 0.95));
        p.turn += 0.85 * k * d * w;
        p.headRot += 0.05 * k * d * w;
        break;
      }
      case 1:
        // The ear dial clicks round and the antenna answers with two twitches.
        p.antA += 0.4 * Math.sin(u * TAU * 3) * env;
        p.glow += 0.25 * env;
        break;
      case 2:
        // A precise head tilt, one eye a little bigger.
        p.headRot += 0.17 * env * d;
        p.wonk += 0.3 * env * d;
        break;
      case 3:
        // Checks its hand: turns it over once.
        p.armRa += (1.15 - p.armRa) * env;
        p.armRb += (1.5 + 0.25 * Math.sin(u * TAU * 2) - p.armRb) * env;
        p.headRot += 0.1 * env;
        p.turn += 0.55 * env;
        break;
      case 4:
        // A self-test: the chest meter runs through its cells.
        if (env > 0.3) p.battery = (Math.floor(u * 10) % 5) / 4;
        p.glow += 0.2 * env;
        break;
      case 5:
        // A contented little hum: a bob and a smile.
        p.smile += 0.45 * env;
        p.blush += 0.4 * env;
        p.crouch += 1.4 * env * (0.5 - 0.5 * Math.cos(u * TAU * 3));
        p.antA += 0.2 * env * Math.sin(u * TAU * 2);
        break;
      default:
        // Taps one boot on the count.
        p.footRY += -2.2 * env * Math.max(0, Math.sin(u * TAU * 4));
        p.headY += 0.6 * env;
        break;
    }
  }
}
