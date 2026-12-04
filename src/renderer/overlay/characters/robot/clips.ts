// The robot's authored clips. Each writes pose channels for `t` seconds into the clip (looping clips
// use it as a phase, one-shots hold their last pose), starting from the neutral pose. The style is
// mechanical: even beats, flat holds with quick eased moves between them, a level head while walking.
import type { AnimClip } from '../../../../shared/cat';
import { clamp01, lerp, sseg, TAU } from '../../character/kit';
import { resetPose, type Pose } from './pose';

export interface ClipCtx {
  /** Seconds into the clip (animation speed applied). */
  t: number;
  /** Smoothed locomotion speed (body lengths per second). */
  speed: number;
  /** Gait phase (rad), advanced by the animator at a rate that follows the speed. */
  gait: number;
  /** Landing hardness 0..1. */
  impact: number;
  /** Reduced-motion amplitude factor 0.35..1 for oscillations. */
  amp: number;
}

const sin = Math.sin;
const cos = Math.cos;
const fract = (x: number): number => x - Math.floor(x);
/** A square-ish wave: -1..1 with flat holds and quick eased changes (a servo moving between stops). */
const servo = (phase: number): number => {
  const s = sin(phase) * 2.2;
  return s > 1 ? 1 : s < -1 ? -1 : s;
};

/** Legs folded under for sitting and standby: hips down, feet forward on the ground. */
function sitLegs(p: Pose, k: number): void {
  p.crouch = lerp(p.crouch, 8.5, k);
  p.footLX = lerp(p.footLX, 3, k);
  p.footRX = lerp(p.footRX, 8, k);
}

/** The dance steps: armLa, armLb, armRa, armRb, headRot, lean, offX, footLY, footRY per beat. */
const STEPS = new Float64Array([
  -1.57, 0, 1.57, 0, 0.14, 0, 2, -4, 0,
  -1.57, -1.57, 1.57, 1.57, -0.14, 0, -2, 0, -4,
  -2.3, -0.3, 0.2, 0.2, 0.14, -0.08, 2, -4, 0,
  -0.2, 0.2, 2.3, 0.3, -0.14, 0.08, -2, 0, -4,
  -1.57, 1.57, 1.57, 1.57, 0, 0, 0, 0, 0,
  -1.57, -1.57, 1.57, -1.57, 0, 0, 0, 0, 0,
]);
const STEP_COLS = 9;
const STEP_HZ = 2;

export function sampleClip(p: Pose, clip: AnimClip, c: ClipCtx): void {
  resetPose(p);
  const t = c.t;
  const A = c.amp;
  switch (clip) {
    case 'sit':
    case 'edgeSit': {
      sitLegs(p, 1);
      p.armLa = 0.35;
      p.armLb = 0.5;
      p.armRa = 0.75;
      p.armRb = 0.35;
      p.headRot = 0.025 * sin(TAU * 0.22 * t) * A;
      p.antA = 0.07 * sin(TAU * 0.35 * t) * A;
      if (clip === 'edgeSit') {
        p.headRot = 0.2;
        p.headY = 1.5;
        p.turn = 0.4;
        p.footRX = 10;
        p.footRY = -1.5 + 1.5 * sin(TAU * 0.6 * t) * A;
      }
      break;
    }
    case 'loaf': {
      // Standby: sat back on its pack, charging: the meter fills in steps, again and again.
      sitLegs(p, 1);
      p.crouch = 9.5;
      p.lean = -0.08;
      p.armLa = 0.5;
      p.armLb = 0.9;
      p.armRa = 0.7;
      p.armRb = 0.8;
      p.eye = 0.55;
      p.smile = 0.5;
      p.charge = 1;
      p.battery = Math.floor(fract(t / 4.5) * 5) / 4;
      p.antDroop = 0.25;
      p.glow = 0.45 + 0.25 * sin(TAU * 0.4 * t);
      break;
    }
    case 'sleep': {
      sitLegs(p, 1);
      p.crouch = 10;
      p.lean = 0.06;
      p.headRot = 0.2;
      p.headY = 3;
      p.headX = 1.5;
      p.armLa = 0.15;
      p.armLb = 0.5;
      p.armRa = 0.5;
      p.armRb = 0.45;
      p.eye = 0;
      p.smile = 0.3;
      p.antDroop = 0.8;
      p.lookW = 0;
      p.charge = 1;
      p.battery = Math.floor(fract(t / 9) * 5) / 4;
      p.glow = 0.22 + 0.18 * sin(TAU * 0.2 * t);
      p.shadow = 0.9;
      break;
    }
    case 'wake': {
      // Boot up: the lights flicker on, it rises in one motion, the antenna snaps upright.
      const rise = sseg(t, 0.45, 1.1);
      sitLegs(p, 1 - rise);
      const flicker = t < 0.15 ? 0 : t < 0.22 ? 0.7 : t < 0.3 ? 0.05 : sseg(t, 0.3, 0.5);
      p.eye = flicker;
      p.headRot = lerp(0.2, 0, sseg(t, 0.2, 0.6));
      p.headY = lerp(3, 0, sseg(t, 0.2, 0.6));
      p.antDroop = 0.8 * (1 - sseg(t, 0.25, 0.7));
      p.antA = 0.25 * sin(TAU * 4 * t) * sseg(t, 0.7, 0.85) * (1 - sseg(t, 1.2, 1.5));
      p.glow = 0.25 + 0.55 * sseg(t, 0.25, 0.9);
      p.battery = sseg(t, 0.1, 1.2);
      break;
    }
    case 'yawn': {
      // A power cycle: arms up, eyes dim, then a bright flare back on.
      const u = t / 1.2;
      const up = sseg(u, 0.05, 0.35) * (1 - sseg(u, 0.7, 0.95));
      p.armLa = lerp(-0.28, -2.25, up);
      p.armRa = lerp(0.24, 2.25, up);
      p.armLb = lerp(0.18, -0.25, up);
      p.armRb = lerp(0.22, 0.25, up);
      p.sy = 1 + 0.05 * up;
      p.sx = 1 - 0.025 * up;
      p.eye = 1 - 0.9 * sseg(u, 0.2, 0.4) * (1 - sseg(u, 0.7, 0.85));
      p.mouth = 0.9 * sseg(u, 0.15, 0.35) * (1 - sseg(u, 0.6, 0.8));
      p.antDroop = 0.5 * sseg(u, 0.2, 0.45) * (1 - sseg(u, 0.65, 0.85));
      p.glow = 0.6 - 0.45 * sseg(u, 0.1, 0.45) * (1 - sseg(u, 0.65, 0.8)) + 0.4 * sseg(u, 0.78, 0.9) * (1 - sseg(u, 0.92, 1));
      break;
    }
    case 'stretch': {
      // Calibration: front, up, back, down: four stops on an even count.
      const u = Math.min(1, t / 1.8) * 4;
      const k = Math.min(3, Math.floor(u));
      const e = sseg(u - k, 0, 0.45);
      const stops = [0.24, 1.57, 2.35, -1.2, 0.24];
      const a = lerp(stops[k]!, stops[k + 1]!, e);
      p.armRa = a;
      p.armLa = -a;
      p.armLb = p.armRb = 0;
      p.headRot = 0.08 * (k % 2 === 0 ? 1 : -1) * sin(Math.PI * clamp01(u - k));
      p.glow = 0.75;
      p.battery = Math.min(1, (k + e) / 4);
      p.lookW = 0.3;
      break;
    }
    case 'walk':
    case 'run': {
      // An even march: the feet trade places on a flat cadence, the head stays level.
      const run = clip === 'run' ? 1 : 0;
      const g = c.gait;
      const stride = (5 + 2.2 * run) * (0.5 + 0.5 * A);
      const lift = (3.6 + 2.2 * run) * A;
      // Rest spots are 14 DIP apart: each foot swings about the middle.
      p.footLX = 5 + stride * cos(g);
      p.footRX = -5 - stride * cos(g);
      p.footLY = -lift * Math.max(0, -sin(g));
      p.footRY = -lift * Math.max(0, sin(g));
      const arm = (0.45 + 0.35 * run) * A;
      p.armLa = -0.05 - arm * cos(g);
      p.armRa = 0.05 + arm * cos(g);
      p.armLb = 0.25 + 0.7 * run;
      p.armRb = 0.25 + 0.7 * run;
      p.offY = -(0.9 + 0.9 * run) * Math.abs(sin(g)) * A;
      p.lean = 0.04 + 0.14 * run;
      p.crouch = 0.5 + run;
      p.antA = (-0.12 - 0.25 * run) + 0.1 * sin(2 * g) * A;
      p.battery = 0.75;
      break;
    }
    case 'crouch': {
      // Pre-ignition: knees bent, arms swept back, eyes on the target.
      const k = sseg(t, 0, 0.18);
      p.crouch = 8 * k;
      p.footLX = -2 * k;
      p.footRX = 2 * k;
      p.lean = 0.16 * k;
      p.armLa = lerp(-0.28, -1.1, k);
      p.armRa = lerp(0.24, -0.85, k);
      p.armLb = p.armRb = 0.25;
      p.wide = 0.25 * k;
      p.smile = 0.1;
      p.antA = -0.35 * k + 0.06 * sin(TAU * 7 * t) * k * A;
      p.headX = 1.2 * k;
      break;
    }
    case 'jump': {
      const k = sseg(t, 0, 0.14);
      p.sy = 1 + 0.08 * (1 - sseg(t, 0.1, 0.45)) * k;
      p.sx = 1 - 0.05 * (1 - sseg(t, 0.1, 0.45)) * k;
      p.footLY = -3.5 * sseg(t, 0.1, 0.35);
      p.footRY = -2 * sseg(t, 0.1, 0.35);
      p.armLa = -0.8;
      p.armRa = -0.45;
      p.armLb = p.armRb = 0.2;
      p.lean = 0.1;
      p.headRot = -0.08;
      p.wide = 0.15;
      p.antA = -0.45;
      p.shadow = 0.7;
      break;
    }
    case 'fall': {
      const k = sseg(t, 0, 0.2);
      p.armLa = lerp(-0.28, -1.5, k);
      p.armRa = lerp(0.24, 1.5, k);
      p.armLb = lerp(0.18, -0.25, k);
      p.armRb = lerp(0.22, 0.25, k);
      p.footLX = -1.5 * k;
      p.footRX = 1.5 * k;
      p.footLY = -1.2 * k;
      p.footRY = -0.4 * k;
      p.headRot = 0.1 * k;
      p.turn = 0.2 * k;
      p.wide = 0.3 * k;
      p.antA = 0.2 * sin(TAU * 3 * t) * A;
      p.shadow = 0.75;
      break;
    }
    case 'land': {
      // The landing settle: a squash, a damped rebound, two puffs of steam from the pack.
      const hard = 0.55 + 0.9 * c.impact;
      const w = Math.exp(-t * 6.5) * cos(t * 15);
      p.crouch = 6.5 * Math.max(0, w) * hard * A;
      p.sy = 1 - 0.1 * w * hard * A;
      p.sx = 1 + 0.07 * w * hard * A;
      const out = 1 - sseg(t, 0.15, 0.65);
      p.armLa = lerp(-0.28, -1.15, out);
      p.armRa = lerp(0.24, 1.15, out);
      p.footLX = -2 * out;
      p.footRX = 2 * out;
      p.eye = 1 - 0.75 * (1 - sseg(t, 0.08, 0.22));
      p.antA = 0.55 * w * A;
      p.steam = t < 0.7 ? t / 0.7 : -1;
      p.smile = lerp(0.1, 0.5, sseg(t, 0.35, 0.7));
      p.happy = sseg(t, 0.4, 0.55) * (1 - sseg(t, 0.85, 1));
      break;
    }
    case 'impact': {
      const w = Math.exp(-t * 5) * cos(t * 13);
      const flat = 1 - sseg(t, 0.12, 0.45);
      p.crouch = 9.5 * flat;
      p.sy = 1 - (0.14 + 0.1 * c.impact) * w * A;
      p.sx = 1 + (0.1 + 0.08 * c.impact) * w * A;
      p.footLX = -4 * flat;
      p.footRX = 4 * flat;
      p.armLa = -1.35 * flat - 0.28 * (1 - flat);
      p.armRa = 1.35 * flat + 0.24 * (1 - flat);
      p.eye = 0.12 + 0.6 * sseg(t, 0.3, 0.45);
      p.mouth = 0.35 * flat;
      p.headY = 3 * flat;
      p.antDroop = 0.6 * flat;
      p.spark = 1 - sseg(t, 0.15, 0.45);
      p.steam = clamp01(t / 0.45);
      break;
    }
    case 'landRecover': {
      // Reboot: the screen blinks out and back, a head shake, the antenna resets.
      const u = t / 0.9;
      const off = (u > 0.12 && u < 0.2) || (u > 0.3 && u < 0.36) ? 1 : 0;
      p.eye = off ? 0.05 : 1;
      p.turn = 0.7 * sin(TAU * 2.5 * u) * (1 - sseg(u, 0.5, 0.75)) * A;
      p.headRot = 0.1 * sin(TAU * 2.5 * u + 1) * (1 - sseg(u, 0.5, 0.75)) * A;
      p.antDroop = 0.5 * (1 - sseg(u, 0.3, 0.7));
      p.antA = 0.3 * sin(TAU * 5 * u) * sseg(u, 0.6, 0.7) * (1 - sseg(u, 0.85, 1)) * A;
      p.crouch = 4 * (1 - sseg(u, 0.05, 0.5));
      p.battery = sseg(u, 0.1, 0.9);
      p.spark = 0.5 * (1 - sseg(u, 0, 0.25));
      break;
    }
    case 'startle': {
      const hop = sin(Math.PI * clamp01(t / 0.36));
      const hold = 1 - sseg(t, 0.55, 0.8);
      p.offY = -7 * hop * A;
      p.sy = 1 + 0.07 * hop * A;
      p.wide = hold;
      p.mouth = 0.6 * hold;
      p.smile = 0;
      p.armLa = lerp(-0.28, -2.1, hold);
      p.armRa = lerp(0.24, 2.1, hold);
      p.armLb = p.armRb = 0;
      p.antA = 0.18 * sin(TAU * 9 * t) * hold * A;
      p.headY = -2 * hold;
      p.lean = -0.08 * hold;
      p.glow = 0.95;
      p.lookW = 0.4;
      break;
    }
    case 'annoyed': {
      // Hands on hips, narrowed eyes, one foot tapping on the count.
      p.annoy = 1;
      p.smile = -0.45;
      p.armLa = -0.85;
      p.armLb = 1.7;
      p.armRa = 0.75;
      p.armRb = -1.7;
      p.footRY = -2.4 * Math.max(0, servo(TAU * 1.6 * t)) * A;
      p.footRX = 1.5;
      p.antDroop = 0.45;
      p.lean = -0.04;
      p.headRot = -0.05;
      p.glow = 0.75;
      break;
    }
    case 'petted': {
      p.happy = 1;
      p.blush = 1;
      p.smile = 0.9;
      p.headRot = 0.13 + 0.035 * sin(TAU * 0.9 * t) * A;
      p.headX = 1.5;
      p.crouch = 1.5 + 0.8 * sin(TAU * 1.2 * t) * A;
      p.antA = 0.3 * sin(TAU * 1.5 * t) * A;
      p.armLa = -0.15;
      p.armLb = 0.9;
      p.armRa = 0.55;
      p.armRb = 0.75;
      p.glow = 0.65 + 0.25 * sin(TAU * 1.2 * t) * A;
      break;
    }
    case 'held': {
      p.armLa = -0.55 + 0.12 * sin(TAU * 0.9 * t) * A;
      p.armRa = 0.45 - 0.12 * sin(TAU * 0.9 * t + 0.8) * A;
      p.armLb = p.armRb = 0.1;
      p.footLY = 1.8 + 0.7 * sin(TAU * 1.1 * t) * A;
      p.footRY = 1.8 + 0.7 * sin(TAU * 1.1 * t + 2) * A;
      p.footLX = 2;
      p.footRX = -2;
      p.pivScruff = 1;
      p.wide = 0.35;
      p.mouth = 0.25;
      p.smile = 0;
      p.antDroop = 0.2;
      p.shadow = 0.35;
      p.lookW = 0.7;
      break;
    }
    case 'groom': {
      // Polishes the chest plate in neat circles.
      const k = sseg(t, 0, 0.35);
      const a = TAU * 1.4 * t;
      p.armRa = lerp(0.24, 0.25 + 0.22 * cos(a) * A, k);
      p.armRb = lerp(0.22, -2.05 + 0.25 * sin(a) * A, k);
      p.headRot = 0.18 * k;
      p.headY = 1.5 * k;
      p.turn = 0.3 * k;
      p.eye = 1 - 0.3 * k;
      p.happy = 0;
      p.smile = 0.55;
      p.lookW = 0.2;
      break;
    }
    case 'meow': {
      // Speaks in beeps: the mouth opens twice, the antenna light blinks with it.
      const u = t / 0.9;
      const beep = Math.max(sin(Math.PI * clamp01((u - 0.1) / 0.3)), sin(Math.PI * clamp01((u - 0.55) / 0.3)), 0);
      p.mouth = 0.85 * beep;
      p.glow = 0.5 + 0.5 * beep;
      p.headRot = -0.08 * beep;
      p.armRa = lerp(0.24, 1.4, sseg(u, 0, 0.3) * (1 - sseg(u, 0.75, 1)));
      p.armRb = 0.9;
      p.antA = 0.12 * beep;
      break;
    }
    case 'hide': {
      const k = sseg(t, 0, 0.35);
      p.crouch = 10.5 * k;
      p.headY = 4.5 * k;
      p.lean = 0.1 * k;
      p.footLX = -2 * k;
      p.footRX = 3 * k;
      p.armLa = lerp(-0.28, 0.7, k);
      p.armLb = 1.6 * k;
      p.armRa = lerp(0.24, 0.95, k);
      p.armRb = 1.5 * k;
      p.eye = 1 - 0.45 * k;
      p.smile = 0.1;
      p.antDroop = 0.9 * k;
      p.glow = 0.35;
      break;
    }
    case 'peek': {
      // Up for a look, down again, on an even count.
      const up = clamp01(servo(TAU * 0.4 * t - 1.2) * 0.5 + 0.5);
      p.crouch = lerp(10.5, 2, up);
      p.headY = lerp(4.5, -1, up);
      p.footLX = -2;
      p.footRX = 3;
      p.armLa = 0.7;
      p.armLb = 1.6;
      p.armRa = 0.95;
      p.armRb = 1.5;
      p.eye = lerp(0.55, 1.05, up);
      p.wide = 0.2 * up;
      p.antDroop = lerp(0.9, 0.05, up);
      p.turn = 0.5 * up * servo(TAU * 0.8 * t);
      break;
    }
    case 'scan': {
      // Looks across in three stops while the line sweeps the screen and the beam sweeps the ground.
      const sweep = servo(TAU * 0.28 * t);
      p.turn = 0.75 * sweep * (0.5 + 0.5 * A);
      p.headRot = 0.07 * sweep;
      p.headX = 1.5 * sweep;
      p.scan = fract(t / 1.6);
      p.eye = 0.85;
      p.smile = 0.1;
      p.armLa = -0.2;
      p.armRa = 0.55;
      p.armRb = 1.2;
      p.antA = 0.35 * sin(TAU * 1.1 * t) * A;
      p.glow = 0.75 + 0.25 * sin(TAU * 2.2 * t) * A;
      p.lookW = 0.15;
      break;
    }
    case 'beam': {
      const u = clamp01(t / 1.4);
      p.beam = u < 1 ? u : -1;
      p.glow = 0.65 + 0.35 * sin(Math.PI * u);
      p.antA = 0;
      p.armLa = lerp(-0.28, -0.9, sin(Math.PI * u));
      p.armRa = lerp(0.24, 2.4, sseg(u, 0, 0.3) * (1 - sseg(u, 0.75, 1)));
      p.armRb = 0.3;
      p.headRot = -0.1 * sin(Math.PI * u);
      p.happy = sseg(u, 0.35, 0.5) * (1 - sseg(u, 0.8, 0.95));
      break;
    }
    case 'dance': {
      const beat = fract((t * STEP_HZ) / 6) * 6;
      const k = Math.floor(beat) % 6;
      const n = (k + 1) % 6;
      // Hold the pose, then snap into the next on the last third of the beat.
      const e = sseg(beat - Math.floor(beat), 0.62, 0.95);
      const v = (i: number): number => lerp(STEPS[k * STEP_COLS + i]!, STEPS[n * STEP_COLS + i]!, e);
      p.armLa = v(0);
      p.armLb = v(1);
      p.armRa = v(2);
      p.armRb = v(3);
      p.headRot = v(4) * A;
      p.lean = v(5) * A;
      p.offX = v(6) * A;
      p.footLY = v(7) * A;
      p.footRY = v(8) * A;
      p.offY = -2 * Math.abs(sin(Math.PI * STEP_HZ * t)) * A;
      p.happy = 1;
      p.smile = 0.8;
      p.blush = 0.5;
      p.antA = 0.35 * servo(Math.PI * STEP_HZ * t) * A;
      break;
    }
    case 'confused': {
      const k = sseg(t, 0, 0.3);
      const side = servo(TAU * 0.35 * t);
      p.wonk = 0.8 * k * side;
      p.headRot = 0.2 * k * side;
      p.smile = -0.2;
      p.mouth = 0;
      p.armRa = lerp(0.24, 2.55, k);
      p.armRb = lerp(0.22, 0.9 + 0.12 * sin(TAU * 3 * t) * A, k);
      p.antA = -0.5 * k * side;
      p.lookW = 0.35;
      break;
    }
    case 'shake': {
      const env = sseg(t, 0.05, 0.2) * (1 - sseg(t, 0.7, 1.0));
      const s = sin(TAU * 11 * t) * env * A;
      p.offX = 2 * s;
      p.headRot = 0.12 * sin(TAU * 11 * t + 1.3) * env * A;
      p.antA = 0.6 * sin(TAU * 11 * t + 2.4) * env * A;
      p.armLa = -0.28 - 0.5 * env;
      p.armRa = 0.24 + 0.5 * env;
      p.eye = 1 - 0.8 * env;
      p.steam = t > 0.3 && t < 1 ? (t - 0.3) / 0.7 : -1;
      break;
    }
    case 'pawAt': {
      // Pokes at it with one hand, twice a second.
      const k = sseg(t, 0, 0.2);
      const poke = 0.5 + 0.5 * servo(TAU * 1.6 * t);
      p.armRa = lerp(0.24, 1.35 + 0.15 * poke * A, k);
      p.armRb = lerp(0.22, 0.9 * (1 - poke), k);
      p.lean = 0.08 * k + 0.05 * poke * k * A;
      p.headRot = 0.07 * k;
      p.footRX = 2 * k;
      p.wide = 0.15 * k;
      break;
    }
    case 'swat': {
      const u = clamp01(t / 0.45);
      const out = sseg(u, 0.15, 0.4) * (1 - sseg(u, 0.6, 1));
      const wind = sseg(u, 0, 0.15) * (1 - sseg(u, 0.15, 0.35));
      p.armRa = lerp(lerp(0.24, -0.9, wind), 1.55, out);
      p.armRb = lerp(0.9, 0, out);
      p.lean = 0.14 * out - 0.06 * wind;
      p.footRX = 3 * out;
      p.annoy = 0.5 * (wind + out);
      break;
    }
    case 'balance': {
      const s = sin(TAU * 0.7 * t) * A;
      p.crouch = 4;
      p.footLX = -2.5;
      p.footRX = 2.5;
      p.armLa = -1.65 + 0.25 * s;
      p.armRa = 1.65 + 0.25 * s;
      p.armLb = p.armRb = 0;
      p.rot = 0.05 * s;
      p.wide = 0.2;
      p.antA = -0.3 * s;
      break;
    }
    default: {
      // stand, and anything unexpected: at attention, with the slightest idle motion.
      p.crouch = 0.35 + 0.35 * sin(TAU * 0.22 * t) * A;
      p.antA = 0.06 * sin(TAU * 0.3 * t) * A;
      p.battery = 0.75;
      break;
    }
  }
}
