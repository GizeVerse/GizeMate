// The robot's pose: a flat bag of numeric channels that every clip writes and the animator blends.
// Character-local frame: x forward (+), y down (+), origin on the ground between the feet.

export const POSE_KEYS = [
  /** Whole body: offset, rotation, squash/stretch about the ground, and a pivot move to the head (held). */
  'offX', 'offY', 'rot', 'sx', 'sy', 'pivScruff',
  /** Hips lowered by this much (the legs fold, the feet stay), upper body lean (+ forward). */
  'crouch', 'lean',
  /** Head: rotation, offset, face turn -1..1, how much the pointer steers eyes and head. */
  'headRot', 'headX', 'headY', 'turn', 'lookW',
  /** Face: lid openness, happy arcs, annoyed slant, surprised size, one-eye-bigger, mouth, blush. */
  'eye', 'happy', 'annoy', 'wide', 'wonk', 'mouth', 'smile', 'blush', 'glow',
  /** Antenna angle (+ forward) and droop (0 upright .. 1 laid back). */
  'antA', 'antDroop',
  /** Arms: shoulder angle from straight down (+ forward) and elbow bend. */
  'armLa', 'armLb', 'armRa', 'armRb',
  /** Foot offsets from their rest spots (back foot L, front foot R). */
  'footLX', 'footLY', 'footRX', 'footRY',
  'shadow',
  /** Chest meter 0..1 and the charging symbol on the screen. */
  'battery', 'charge',
  /** Effects: booster flame 0..1; landing steam, scan sweep and signal pulse (< 0 off, else 0..1); sparks 0..1. */
  'thrust', 'steam', 'scan', 'beam', 'spark',
] as const;

export type PoseKey = (typeof POSE_KEYS)[number];
export type Pose = Record<PoseKey, number>;

/** The neutral standing pose; every clip starts from it. */
export function resetPose(p: Pose): void {
  for (let i = 0; i < POSE_KEYS.length; i++) p[POSE_KEYS[i]!] = 0;
  p.sx = 1;
  p.sy = 1;
  p.lookW = 1;
  p.eye = 1;
  p.smile = 0.35;
  p.glow = 0.6;
  p.armLa = -0.28;
  p.armLb = 0.18;
  p.armRa = 0.24;
  p.armRb = 0.22;
  p.shadow = 1;
  p.battery = 0.75;
  p.steam = -1;
  p.scan = -1;
  p.beam = -1;
}

export function createPose(): Pose {
  const p = {} as Pose;
  resetPose(p);
  return p;
}

export function copyPose(dst: Pose, src: Pose): void {
  for (let i = 0; i < POSE_KEYS.length; i++) {
    const k = POSE_KEYS[i]!;
    dst[k] = src[k];
  }
}

/** dst = a + (b - a) * t. The sweeping effects (steam, scan, beam) switch rather than blend. */
export function blendPose(dst: Pose, a: Pose, b: Pose, t: number): void {
  for (let i = 0; i < POSE_KEYS.length; i++) {
    const k = POSE_KEYS[i]!;
    dst[k] = a[k] + (b[k] - a[k]) * t;
  }
  const side = t >= 0.5 ? b : a;
  dst.steam = side.steam;
  dst.scan = side.scan;
  dst.beam = side.beam;
}

const LIMITS: Readonly<Partial<Record<PoseKey, readonly [number, number]>>> = {
  offX: [-20, 20],
  offY: [-30, 20],
  rot: [-1.2, 1.2],
  sx: [0.7, 1.35],
  sy: [0.7, 1.3],
  pivScruff: [0, 1],
  crouch: [-3, 11],
  lean: [-0.7, 0.7],
  headRot: [-0.6, 0.6],
  headX: [-6, 6],
  headY: [-5, 7],
  turn: [-1, 1],
  lookW: [0, 1],
  eye: [0, 1.15],
  happy: [0, 1],
  annoy: [0, 1],
  wide: [0, 1],
  wonk: [-1, 1],
  mouth: [0, 1],
  smile: [-1, 1],
  blush: [0, 1],
  glow: [0, 1],
  antA: [-1.6, 1.6],
  antDroop: [0, 1],
  armLa: [-3.2, 3.2],
  armLb: [-2.8, 2.8],
  armRa: [-3.2, 3.2],
  armRb: [-2.8, 2.8],
  footLX: [-12, 12],
  footLY: [-12, 5],
  footRX: [-12, 12],
  footRY: [-12, 5],
  shadow: [0, 1.5],
  battery: [0, 1],
  charge: [0, 1],
  thrust: [0, 1],
  spark: [0, 1],
};

/** Replaces non-finite channels with the neutral value and clamps every channel to a sane range. */
export function sanitizePose(p: Pose, neutral: Pose): void {
  for (let i = 0; i < POSE_KEYS.length; i++) {
    const k = POSE_KEYS[i]!;
    let v = p[k];
    if (!Number.isFinite(v)) v = neutral[k];
    const lim = LIMITS[k];
    if (lim) v = v < lim[0] ? lim[0] : v > lim[1] ? lim[1] : v;
    p[k] = v;
  }
}
