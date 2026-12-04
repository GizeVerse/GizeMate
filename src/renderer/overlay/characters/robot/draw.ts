// The robot's painter: booster flames and exhaust behind everything, then far limbs, the rocket pack,
// the torso with its chest meter, the head with its visor face, the near arm and the antenna light,
// and last the scan sweep, signal pulse, landing steam and sparks. Everything is read from the solved
// rig; nothing is allocated per frame.
import { drawBlobShadow, drawPendantBetween, fillShape, isFineDetail, isPixelMode, strokeOutline, TAU, type Ctx2D } from '../../character/kit';
import type { CatAccessory } from '../../../../shared/cat';
import type { RobotPalette } from './palettes';
import type { Pose } from './pose';
import { EAR_R, EAR_X, FOOT_RX, FOOT_RY, fx, fy, HEAD, HEAD_CY, NOZZLES, NOZZLE_Y, PACK, TORSO, type Frame, type RobotRig } from './rig';

export const ARM_W = 4.2;
export const LEG_W = 4.8;
export const HAND_R = 3.7;
export const BULB_R = 3.1;
export const VISOR_W = 28;
export const VISOR_H = 18;
export const EXHAUST_PUFFS = 3;

/** What the painter needs beyond the rig: the effect clock, the calm weight, the gaze and the ear dial. */
export interface RobotDrawState {
  pose: Pose;
  clock: number;
  calm: number;
  gazeX: number;
  gazeY: number;
  dial: number;
}

export interface RobotDrawOpts {
  outline: number;
  shadow: boolean;
  pixelsPerUnit: number;
  accessory?: CatAccessory | undefined;
}

/** Length of one booster flame: grows with the thrust and flickers (steady under reduced motion). */
export function flameLength(thrust: number, clock: number, nozzle: number, calm: number): number {
  const flicker = Math.sin(clock * 41 + nozzle * 2.3) * 0.11 + Math.sin(clock * 67 + nozzle) * 0.06;
  return (9 + 19 * thrust) * (1 - 0.25 * calm) * (1 + flicker * (1 - calm));
}

/** One exhaust puff behind the flames: centre, radius and alpha into out [x, y, r, alpha]. */
export function exhaustPuff(rig: RobotRig, thrust: number, clock: number, k: number, out: Float64Array): void {
  const phase = clock * 2.6 + k / EXHAUST_PUFFS;
  const u = phase - Math.floor(phase);
  const mid = (NOZZLES[0] + NOZZLES[1]) / 2;
  const d = flameLength(thrust, 0, 0, 1) + 2 + 22 * u;
  out[0] = fx(rig.body, mid, NOZZLE_Y) + rig.jetX * d + Math.sin((k + 1) * 4.1) * 3.5 * u;
  out[1] = fy(rig.body, mid, NOZZLE_Y) + rig.jetY * d;
  out[2] = 2.2 + 3.6 * u;
  out[3] = 0.5 * (1 - u) * Math.max(0, thrust - 0.4);
}

/** Where the scan beam ends (it starts at the front of the visor): into out [x0, y0, x1, y1]. */
export function scanBeam(rig: RobotRig, scan: number, out: Float64Array): void {
  const x = fx(rig.head, HEAD.x1 - 1, HEAD_CY);
  const y = fy(rig.head, HEAD.x1 - 1, HEAD_CY);
  const sweep = scan < 0.5 ? scan * 2 : 2 - scan * 2;
  out[0] = x;
  out[1] = y;
  out[2] = x + 24;
  out[3] = y - 8 + 40 * sweep;
}

const puff = new Float64Array(4);
const ray = new Float64Array(4);

export function drawRobotShadow(ctx: Ctx2D, rig: RobotRig, pixel: boolean): void {
  const k = rig.shadowK;
  if (!(k > 0.01)) return;
  drawBlobShadow(ctx, rig.shadowX + 0.5, 0.4, 17 * k + 1, (pixel ? 3.8 : 3.4) * k + 0.4, 0.27 * Math.min(1, k + 0.15));
}

function roundBox(ctx: Ctx2D, x0: number, y0: number, x1: number, y1: number, r: number): void {
  ctx.moveTo(x0 + r, y0);
  ctx.lineTo(x1 - r, y0);
  ctx.quadraticCurveTo(x1, y0, x1, y0 + r);
  ctx.lineTo(x1, y1 - r);
  ctx.quadraticCurveTo(x1, y1, x1 - r, y1);
  ctx.lineTo(x0 + r, y1);
  ctx.quadraticCurveTo(x0, y1, x0, y1 - r);
  ctx.lineTo(x0, y0 + r);
  ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
  ctx.closePath();
}

function disc(ctx: Ctx2D, x: number, y: number, r: number): void {
  ctx.moveTo(x + r, y);
  ctx.arc(x, y, r, 0, TAU);
}

function applyFrame(ctx: Ctx2D, m: Frame): void {
  ctx.transform(m[0]!, m[1]!, m[2]!, m[3]!, m[4]!, m[5]!);
}

function limb(ctx: Ctx2D, a: Float64Array, color: string, outline: string, w: number, ol: number): void {
  ctx.beginPath();
  ctx.moveTo(a[0]!, a[1]!);
  ctx.lineTo(a[2]!, a[3]!);
  ctx.lineTo(a[4]!, a[5]!);
  ctx.strokeStyle = outline;
  ctx.lineWidth = w + 2 * ol;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}

function leg(ctx: Ctx2D, rig: RobotRig, i: number, pal: RobotPalette, ol: number, px: number, fine: boolean): void {
  const l = rig.leg[i]!;
  const sc = rig.scale;
  limb(ctx, l, i === 0 ? pal.shade : pal.body, pal.outline, LEG_W * px * sc, ol);
  if (fine) {
    ctx.beginPath();
    disc(ctx, l[2]!, l[3]!, 1.7 * sc);
    fillShape(ctx, pal.accent);
  }
  const x = rig.foot[i * 2]!;
  const y = rig.foot[i * 2 + 1]!;
  ctx.beginPath();
  ctx.ellipse(x, y, FOOT_RX * sc, FOOT_RY * sc, 0, 0, TAU);
  strokeOutline(ctx, pal.outline, ol);
  fillShape(ctx, pal.accent);
  if (fine) {
    ctx.save();
    ctx.globalAlpha *= 0.55;
    ctx.beginPath();
    ctx.ellipse(x - 0.5, y - 1.5 * sc, 4.4 * sc, 1.2 * sc, 0, 0, TAU);
    fillShape(ctx, pal.light);
    ctx.restore();
  }
}

function arm(ctx: Ctx2D, rig: RobotRig, i: number, pal: RobotPalette, ol: number, px: number, fine: boolean): void {
  const a = rig.arm[i]!;
  const sc = rig.scale;
  const color = i === 0 ? pal.shade : pal.body;
  limb(ctx, a, color, pal.outline, ARM_W * px * sc, ol);
  // Mitten hand with a gripper notch.
  ctx.beginPath();
  disc(ctx, a[4]!, a[5]!, HAND_R * sc);
  strokeOutline(ctx, pal.outline, ol);
  fillShape(ctx, i === 0 ? pal.shade : pal.accent);
  if (fine) {
    const dx = a[4]! - a[2]!;
    const dy = a[5]! - a[3]!;
    const d = Math.hypot(dx, dy) || 1;
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(a[4]! + (dx / d) * HAND_R * sc, a[5]! + (dy / d) * HAND_R * sc);
    ctx.lineTo(a[4]! + (dx / d) * 0.6, a[5]! + (dy / d) * 0.6);
    ctx.stroke();
    ctx.beginPath();
    disc(ctx, a[2]!, a[3]!, 1.5 * sc);
    fillShape(ctx, pal.accent);
  }
}

function drawFlames(ctx: Ctx2D, rig: RobotRig, st: RobotDrawState, pixel: boolean): void {
  const thrust = st.pose.thrust;
  if (thrust <= 0.02) return;
  const base = ctx.globalAlpha;
  if (!pixel && st.calm < 0.5) {
    ctx.fillStyle = '#aeb8c4';
    for (let k = 0; k < EXHAUST_PUFFS; k++) {
      exhaustPuff(rig, thrust, st.clock, k, puff);
      if (puff[3]! < 0.03) continue;
      ctx.globalAlpha = base * puff[3]!;
      ctx.beginPath();
      disc(ctx, puff[0]!, puff[1]!, puff[2]!);
      ctx.fill();
    }
  }
  const jx = rig.jetX;
  const jy = rig.jetY;
  for (let i = 0; i < 2; i++) {
    const x = fx(rig.body, NOZZLES[i]!, NOZZLE_Y);
    const y = fy(rig.body, NOZZLES[i]!, NOZZLE_Y);
    const len = flameLength(thrust, st.clock, i, st.calm);
    for (let layer = 0; layer < 3; layer++) {
      if (pixel && layer === 2) continue;
      const w = (4.8 - layer * 1.45) * (0.55 + 0.45 * thrust);
      const l = len * (1 - layer * 0.27);
      ctx.globalAlpha = base * Math.min(1, thrust * 2.2) * (layer === 0 ? 0.92 : 1);
      ctx.fillStyle = layer === 0 ? '#ff7a1f' : layer === 1 ? '#ffc93c' : '#fff3c4';
      ctx.beginPath();
      ctx.moveTo(x - jy * w * 0.75, y + jx * w * 0.75);
      ctx.quadraticCurveTo(x - jy * w * 1.2 + jx * l * 0.45, y + jx * w * 1.2 + jy * l * 0.45, x + jx * l, y + jy * l);
      ctx.quadraticCurveTo(x + jy * w * 1.2 + jx * l * 0.45, y - jx * w * 1.2 + jy * l * 0.45, x + jy * w * 0.75, y - jx * w * 0.75);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.globalAlpha = base;
}

function drawPack(ctx: Ctx2D, rig: RobotRig, pal: RobotPalette, ol: number, fine: boolean): void {
  ctx.save();
  applyFrame(ctx, rig.body);
  // Nozzles under the pack.
  ctx.beginPath();
  for (let i = 0; i < 2; i++) {
    const x = NOZZLES[i]!;
    ctx.moveTo(x - 1.7, PACK.y1 - 0.5);
    ctx.lineTo(x + 1.7, PACK.y1 - 0.5);
    ctx.lineTo(x + 2.7, NOZZLE_Y);
    ctx.lineTo(x - 2.7, NOZZLE_Y);
    ctx.closePath();
  }
  strokeOutline(ctx, pal.outline, ol);
  fillShape(ctx, pal.accent);
  ctx.beginPath();
  roundBox(ctx, PACK.x0, PACK.y0, PACK.x1, PACK.y1, PACK.r);
  strokeOutline(ctx, pal.outline, ol);
  fillShape(ctx, pal.shade);
  if (fine) {
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      ctx.moveTo(PACK.x0 + 2.4, PACK.y0 + 4.5 + k * 3);
      ctx.lineTo(PACK.x0 + 6, PACK.y0 + 4.5 + k * 3);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawTorso(ctx: Ctx2D, rig: RobotRig, st: RobotDrawState, pal: RobotPalette, ol: number, pixel: boolean, fine: boolean): void {
  const p = st.pose;
  ctx.save();
  applyFrame(ctx, rig.body);
  // Neck collar.
  ctx.beginPath();
  roundBox(ctx, -5.5, TORSO.y0 - 3, 6.5, TORSO.y0 + 3, 2);
  strokeOutline(ctx, pal.outline, ol);
  fillShape(ctx, pal.accent);
  ctx.beginPath();
  roundBox(ctx, TORSO.x0, TORSO.y0, TORSO.x1, TORSO.y1, TORSO.r);
  strokeOutline(ctx, pal.outline, ol);
  fillShape(ctx, pal.body);
  if (fine) {
    ctx.save();
    ctx.globalAlpha *= 0.7;
    ctx.beginPath();
    ctx.ellipse(-5.5, TORSO.y0 + 5, 4.6, 2.2, -0.45, 0, TAU);
    fillShape(ctx, pal.light);
    ctx.restore();
  }
  // Chest plate with the four-cell meter and a status light.
  ctx.beginPath();
  roundBox(ctx, -4.5, -16.5, 10, -5, 3);
  fillShape(ctx, pal.screen);
  const lit = Math.round(Math.max(0, Math.min(1, p.battery)) * 4);
  for (let k = 0; k < 4; k++) {
    ctx.beginPath();
    roundBox(ctx, -2.8 + k * 3, -10.8, -0.7 + k * 3, -6.8, 0.6);
    fillShape(ctx, k < lit ? pal.led : pal.ledDim);
  }
  ctx.save();
  ctx.globalAlpha *= pixel ? 1 : 0.35 + 0.65 * p.glow;
  ctx.beginPath();
  disc(ctx, -0.8, -13.8, 1.35);
  disc(ctx, 3, -13.8, 0.8);
  fillShape(ctx, pal.led);
  ctx.restore();
  ctx.restore();
}

/** One eye of the screen face, in head coordinates. `side` -1 is the rear eye, 1 the front one. */
function drawEye(ctx: Ctx2D, x: number, y: number, side: number, p: Pose, pal: RobotPalette, pixel: boolean, fine: boolean): void {
  const size = (1 + 0.24 * p.wide) * (1 + side * p.wonk * 0.26);
  const open = Math.max(0, p.eye);
  const w = (pixel ? 6.2 : 5.6) * size;
  const h = 7.8 * size * open;
  if (p.happy > 0.5 || open < 0.2) {
    // Happy: a bright arch. Closed: a soft downward curve.
    const happy = p.happy > 0.5;
    ctx.strokeStyle = pal.led;
    ctx.lineWidth = (happy ? 2.5 : 1.9) * (pixel ? 1.35 : 1);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 3.3 * size, y + (happy ? 1.7 : 0));
    ctx.quadraticCurveTo(x, y + (happy ? -4.8 : 2.6), x + 3.3 * size, y + (happy ? 1.7 : 0));
    ctx.stroke();
    return;
  }
  if (fine) {
    ctx.save();
    ctx.globalAlpha *= 0.2 * (0.4 + p.glow);
    ctx.beginPath();
    ctx.ellipse(x, y, w * 0.78, h * 0.68, 0, 0, TAU);
    fillShape(ctx, pal.led);
    ctx.restore();
  }
  ctx.beginPath();
  ctx.ellipse(x, y, w / 2, h / 2, 0, 0, TAU);
  fillShape(ctx, pal.led);
  if (!pixel && open > 0.45) {
    ctx.beginPath();
    disc(ctx, x - w * 0.14, y - h * 0.2, w * 0.19);
    disc(ctx, x + w * 0.17, y + h * 0.2, w * 0.09);
    fillShape(ctx, pal.glint);
  }
  if (p.annoy > 0.04) {
    // A slanted shutter over the top, lowest toward the middle of the face.
    const top = y - h / 2 - 1.5;
    const inner = y - h / 2 + h * 0.62 * p.annoy;
    const outer = y - h / 2 + h * 0.12 * p.annoy;
    ctx.beginPath();
    ctx.moveTo(x - w / 2 - 0.8, top);
    ctx.lineTo(x + w / 2 + 0.8, top);
    ctx.lineTo(x + w / 2 + 0.8, side < 0 ? inner : outer);
    ctx.lineTo(x - w / 2 - 0.8, side < 0 ? outer : inner);
    ctx.closePath();
    fillShape(ctx, pal.screen);
  }
}

function drawFace(ctx: Ctx2D, st: RobotDrawState, pal: RobotPalette, pixel: boolean, fine: boolean): void {
  const p = st.pose;
  const turn = Math.max(-1, Math.min(1, p.turn));
  const cx = 3 + turn * 3.2;
  const cy = HEAD_CY + 0.5;
  ctx.beginPath();
  roundBox(ctx, cx - VISOR_W / 2, cy - VISOR_H / 2, cx + VISOR_W / 2, cy + VISOR_H / 2, 7);
  fillShape(ctx, pal.screen);
  if (fine) {
    // A diagonal reflection on the glass.
    ctx.save();
    ctx.globalAlpha *= 0.14;
    ctx.beginPath();
    ctx.moveTo(cx - VISOR_W / 2 + 4, cy - VISOR_H / 2 + 1.5);
    ctx.lineTo(cx - VISOR_W / 2 + 10, cy - VISOR_H / 2 + 1.5);
    ctx.lineTo(cx - VISOR_W / 2 + 3.5, cy + 2);
    ctx.lineTo(cx - VISOR_W / 2 + 1.8, cy - 3);
    ctx.closePath();
    fillShape(ctx, pal.glint);
    ctx.restore();
  }
  const gx = Math.max(-1, Math.min(1, st.gazeX)) * 2.4;
  const gy = Math.max(-1, Math.min(1, st.gazeY)) * 1.7;
  const ex = cx + gx + turn * 0.8;
  const ey = cy - 2.2 + gy;
  drawEye(ctx, ex - 6.2, ey, -1, p, pal, pixel, fine);
  drawEye(ctx, ex + 6.2, ey, 1, p, pal, pixel, fine);
  if (p.blush > 0.05) {
    ctx.save();
    ctx.globalAlpha *= 0.75 * p.blush;
    ctx.beginPath();
    ctx.ellipse(cx - 10 + gx * 0.5, cy + 3.8, 2.5, 1.35, 0, 0, TAU);
    ctx.moveTo(cx + 12.5 + gx * 0.5, cy + 3.8);
    ctx.ellipse(cx + 10 + gx * 0.5, cy + 3.8, 2.5, 1.35, 0, 0, TAU);
    fillShape(ctx, pal.blush);
    ctx.restore();
  }
  const mx = cx + gx * 0.6;
  const my = cy + 5;
  ctx.strokeStyle = pal.led;
  ctx.lineCap = 'round';
  if (p.charge > 0.5) {
    // The charging symbol: a small battery filling up.
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    roundBox(ctx, mx - 4.6, my - 1.8, mx + 3.6, my + 2.2, 1);
    ctx.moveTo(mx + 5, my - 0.6);
    ctx.lineTo(mx + 5, my + 1);
    ctx.stroke();
    const fill = Math.max(0, Math.min(1, p.battery)) * 6.6;
    if (fill > 0.4) {
      ctx.beginPath();
      roundBox(ctx, mx - 3.8, my - 1, mx - 3.8 + fill, my + 1.4, 0.2);
      fillShape(ctx, pal.led);
    }
  } else if (p.mouth > 0.08) {
    ctx.beginPath();
    ctx.ellipse(mx, my + 0.4, 1.7 + 0.7 * p.mouth, 0.7 + 2 * p.mouth, 0, 0, TAU);
    fillShape(ctx, pal.led);
  } else if (!pixel || Math.abs(p.smile) > 0.3) {
    ctx.lineWidth = pixel ? 1.8 : 1.25;
    ctx.beginPath();
    ctx.moveTo(mx - 2.8, my - p.smile * 0.6);
    ctx.quadraticCurveTo(mx, my + p.smile * 3.2, mx + 2.8, my - p.smile * 0.6);
    ctx.stroke();
  }
  if (p.scan >= 0) {
    const y = cy - VISOR_H / 2 + 1.5 + (VISOR_H - 3) * p.scan;
    ctx.save();
    ctx.globalAlpha *= 0.65;
    ctx.lineWidth = pixel ? 1.8 : 1.1;
    ctx.beginPath();
    ctx.moveTo(cx - VISOR_W / 2 + 2, y);
    ctx.lineTo(cx + VISOR_W / 2 - 2, y);
    ctx.stroke();
    ctx.restore();
  }
}

function drawHead(ctx: Ctx2D, rig: RobotRig, st: RobotDrawState, pal: RobotPalette, ol: number, pixel: boolean, fine: boolean): void {
  ctx.save();
  applyFrame(ctx, rig.head);
  ctx.beginPath();
  roundBox(ctx, HEAD.x0, HEAD.y0, HEAD.x1, HEAD.y1, HEAD.r);
  strokeOutline(ctx, pal.outline, ol);
  fillShape(ctx, pal.body);
  if (fine) {
    ctx.save();
    ctx.globalAlpha *= 0.8;
    ctx.beginPath();
    ctx.ellipse(-6, HEAD.y0 + 3.6, 7.5, 1.9, -0.12, 0, TAU);
    fillShape(ctx, pal.light);
    ctx.restore();
  }
  drawFace(ctx, st, pal, pixel, fine);
  // The ear dial: a round cap on the side of the head with a notch that clicks round.
  ctx.beginPath();
  disc(ctx, EAR_X, HEAD_CY + 0.5, EAR_R);
  strokeOutline(ctx, pal.outline, ol);
  fillShape(ctx, pal.accent);
  ctx.beginPath();
  disc(ctx, EAR_X, HEAD_CY + 0.5, EAR_R * 0.48);
  fillShape(ctx, pal.shade);
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(EAR_X, HEAD_CY + 0.5);
  ctx.lineTo(EAR_X + Math.sin(st.dial) * EAR_R * 0.72, HEAD_CY + 0.5 - Math.cos(st.dial) * EAR_R * 0.72);
  ctx.stroke();
  ctx.restore();
}

function drawEffects(ctx: Ctx2D, rig: RobotRig, st: RobotDrawState, pal: RobotPalette, pixel: boolean): void {
  const p = st.pose;
  const base = ctx.globalAlpha;
  if (p.scan >= 0) {
    scanBeam(rig, p.scan, ray);
    if (!pixel) {
      ctx.globalAlpha = base * 0.27;
      ctx.fillStyle = pal.led;
      ctx.beginPath();
      ctx.moveTo(ray[0]!, ray[1]!);
      ctx.lineTo(ray[2]!, ray[3]! - 5);
      ctx.lineTo(ray[2]!, ray[3]! + 5);
      ctx.closePath();
      ctx.fill();
    }
    // A dark edge under the light keeps the sweep visible on a white window too.
    for (let pass = 0; pass < 2; pass++) {
      ctx.globalAlpha = base * (pass === 0 ? 0.35 : 0.9);
      ctx.strokeStyle = pass === 0 ? pal.outline : pal.led;
      ctx.lineWidth = pass === 0 ? 3.2 : pixel ? 2 : 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ray[2]!, ray[3]! - 3.5);
      ctx.lineTo(ray[2]!, ray[3]! + 3.5);
      ctx.stroke();
    }
  }
  if (p.beam >= 0 && p.beam <= 1) {
    const x = rig.antenna[4]!;
    const y = rig.antenna[5]!;
    const rings = st.calm > 0.5 ? 1 : 3;
    for (let k = 0; k < rings; k++) {
      const u = p.beam - k * 0.18;
      if (u <= 0 || u >= 1) continue;
      for (let pass = 0; pass < 2; pass++) {
        ctx.globalAlpha = base * (1 - u) * (pass === 0 ? 0.4 : 0.95) * (1 - 0.4 * st.calm);
        ctx.strokeStyle = pass === 0 ? pal.outline : pal.led;
        ctx.lineWidth = pass === 0 ? 3.4 : 1.6;
        ctx.beginPath();
        ctx.arc(x, y, 5 + 20 * u, -2.5, -0.64);
        ctx.stroke();
      }
    }
  }
  if (p.steam >= 0 && p.steam < 1 && st.calm < 0.5) {
    const u = p.steam;
    ctx.globalAlpha = base * 0.6 * (1 - u);
    ctx.fillStyle = '#b4bfcb';
    ctx.beginPath();
    for (let side = -1; side <= 1; side += 2) {
      disc(ctx, rig.shadowX + side * (15 + 11 * u), -4 - 4 * u, 2.4 + 3.6 * u);
      if (!pixel) disc(ctx, rig.shadowX + side * (21 + 14 * u), -2.5 - 2 * u, 1.4 + 2.2 * u);
    }
    ctx.fill();
  }
  if (p.spark > 0.03 && st.calm < 0.5) {
    ctx.globalAlpha = base * Math.min(1, p.spark * 1.4);
    ctx.lineCap = 'round';
    const hx = fx(rig.head, 1, HEAD_CY);
    const hy = fy(rig.head, 1, HEAD_CY);
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass === 0 ? '#7a4a00' : '#ffd43b';
      ctx.lineWidth = pass === 0 ? 3 : 1.4;
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const a = -2.75 + k * 0.78;
        const r = 24 + (k % 2) * 3;
        ctx.moveTo(hx + Math.cos(a) * r, hy + Math.sin(a) * r);
        ctx.lineTo(hx + Math.cos(a) * (r + 4.5), hy + Math.sin(a) * (r + 4.5));
      }
      ctx.stroke();
    }
  }
  ctx.globalAlpha = base;
}

export function drawRobot(ctx: Ctx2D, rig: RobotRig, st: RobotDrawState, pal: RobotPalette, o: RobotDrawOpts): void {
  const p = st.pose;
  const ppu = o.pixelsPerUnit;
  const pixel = isPixelMode(ppu);
  const fine = isFineDetail(ppu);
  const ol = o.outline;
  const px = pixel ? 1.25 : 1;
  if (o.shadow) drawRobotShadow(ctx, rig, pixel);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  drawFlames(ctx, rig, st, pixel);
  leg(ctx, rig, 0, pal, ol, px, fine);
  arm(ctx, rig, 0, pal, ol, px, fine);
  drawPack(ctx, rig, pal, ol, fine);
  leg(ctx, rig, 1, pal, ol, px, fine);
  drawTorso(ctx, rig, st, pal, ol, pixel, fine);

  // Antenna stalk (its foot hides behind the head).
  const an = rig.antenna;
  ctx.beginPath();
  ctx.moveTo(an[0]!, an[1]!);
  ctx.quadraticCurveTo(an[2]!, an[3]!, an[4]!, an[5]!);
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 1.8 * px + 2 * ol;
  ctx.stroke();
  ctx.strokeStyle = pal.shade;
  ctx.lineWidth = 1.8 * px;
  ctx.stroke();

  drawHead(ctx, rig, st, pal, ol, pixel, fine);

  if (o.accessory === 'heartPendant') {
    const ax = fx(rig.body, -6, TORSO.y0 + 1);
    const ay = fy(rig.body, -6, TORSO.y0 + 1);
    const bx = fx(rig.body, 8, TORSO.y0 + 1);
    const by = fy(rig.body, 8, TORSO.y0 + 1);
    drawPendantBetween(ctx, ax, ay, bx, by, 0, 1, 0.65 * rig.scale, pal.outline, ol, ppu);
  }

  arm(ctx, rig, 1, pal, ol, px, fine);

  // Antenna light.
  const bx = an[4]!;
  const by = an[5]!;
  const r = pixel ? BULB_R + 0.7 : BULB_R;
  if (fine && p.glow > 0.08) {
    ctx.save();
    ctx.globalAlpha *= 0.24 * p.glow;
    ctx.beginPath();
    disc(ctx, bx, by, r + 2.4 + 2.6 * p.glow);
    fillShape(ctx, pal.led);
    ctx.restore();
  }
  ctx.beginPath();
  disc(ctx, bx, by, r);
  strokeOutline(ctx, pal.outline, ol);
  fillShape(ctx, pal.ledDim);
  ctx.save();
  ctx.globalAlpha *= pixel ? (p.glow > 0.4 ? 1 : 0) : 0.25 + 0.75 * p.glow;
  ctx.beginPath();
  disc(ctx, bx, by, r);
  fillShape(ctx, pal.led);
  ctx.restore();
  if (fine) {
    ctx.beginPath();
    disc(ctx, bx - 1, by - 1, 0.85);
    fillShape(ctx, pal.glint);
  }
  drawEffects(ctx, rig, st, pal, pixel);
  ctx.restore();
}
