// The laser dot, drawn procedurally with the Canvas 2D API (no images, no DOM). It is drawn over the
// cat and is pointer-events none by construction (a canvas has no hit testing of its own; the hit
// region is reported from the cat's scene only, so nothing here ever makes the overlay interactive).
import { LASER_GLOW_DIP, LASER_RADIUS_DIP } from './propBounds';
import type { Ctx2D } from './cat/draw';

export { laserBounds, LASER_GLOW_DIP, LASER_RADIUS_DIP, type PropRect } from './propBounds';

export interface DrawLaserOptions {
  t: number;
  reducedMotion: boolean;
}

const TAU = Math.PI * 2;

/** A red dot with a soft glow; it pulses gently, and not at all under reduced motion. */
export function drawLaser(ctx: Ctx2D, x: number, y: number, o: DrawLaserOptions): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const pulse = o.reducedMotion ? 1 : 1 + 0.12 * Math.sin(o.t / 90);
  const r = LASER_RADIUS_DIP * pulse;
  ctx.save();
  ctx.globalAlpha = 1;
  const glow = ctx.createRadialGradient(x, y, r * 0.6, x, y, LASER_GLOW_DIP);
  glow.addColorStop(0, 'rgba(255,40,40,0.5)');
  glow.addColorStop(1, 'rgba(255,40,40,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, LASER_GLOW_DIP, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#ff2a2a';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,220,220,0.9)';
  ctx.beginPath();
  ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.35, 0, TAU);
  ctx.fill();
  ctx.restore();
}
