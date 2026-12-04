// The temporary marks a character leaves in the world: a slime's trail blots and the two ends of an
// alien's portal. Drawn in overlay DIP behind the character, never part of its hit region. Flat
// fills only (no gradients, nothing allocated per frame); the bounds below cover everything drawn,
// for the dirty rect.
import type { BodyEffectMark } from '../../shared/cat';
import type { Rect } from '../../shared/geometry';
import type { Ctx2D } from './cat/draw';
import { getPalette as getAlienPalette } from './characters/alien/palettes';
import { getSlimePalette } from './characters/slime/skins';

const TAU = Math.PI * 2;

/** The drawn extent of one mark as a multiple of its size. */
const REACH = 1.25;

const usable = (e: BodyEffectMark): boolean => Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.size) && e.size > 0 && e.alpha > 0.001;

/** The union of the marks' extents (overlay DIP) into `out`; false (out untouched) when nothing shows. */
export function effectBounds(effects: readonly BodyEffectMark[] | undefined, scale: number, out: Rect): boolean {
  if (!effects || effects.length === 0) return false;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const e of effects) {
    if (!usable(e)) continue;
    const r = e.size * scale * REACH + 2;
    const rx = e.kind === 'portal' ? r * 0.75 : r;
    const ry = e.kind === 'portal' ? r : r * 0.45;
    if (e.x - rx < x0) x0 = e.x - rx;
    if (e.y - ry < y0) y0 = e.y - ry;
    if (e.x + rx > x1) x1 = e.x + rx;
    if (e.y + ry > y1) y1 = e.y + ry;
  }
  if (!Number.isFinite(x0)) return false;
  out.x = x0;
  out.y = y0;
  out.width = x1 - x0;
  out.height = y1 - y0;
  return true;
}

const ellipse = (ctx: Ctx2D, x: number, y: number, rx: number, ry: number): void => {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, TAU);
};

/** A wet blot on the surface: it lies on the line y, mostly just above it, and fades with `alpha`. */
function drawBlot(ctx: Ctx2D, e: BodyEffectMark, scale: number, skin: string, opacity: number): void {
  const p = getSlimePalette(skin);
  const r = e.size * scale;
  // A fading blot also draws in on itself.
  const k = 0.55 + 0.45 * e.alpha;
  ctx.globalAlpha = opacity * 0.82 * e.alpha;
  ctx.fillStyle = p.lip;
  ellipse(ctx, e.x, e.y - r * 0.17 * k, r * k, r * 0.28 * k);
  ctx.fill();
  ellipse(ctx, e.x + r * 0.75 * k, e.y - r * 0.1, r * 0.24 * k, r * 0.13 * k);
  ctx.fill();
  ctx.globalAlpha = opacity * 0.75 * e.alpha;
  ctx.fillStyle = p.light;
  ellipse(ctx, e.x - r * 0.3 * k, e.y - r * 0.28 * k, r * 0.3 * k, r * 0.07 * k);
  ctx.fill();
}

/** One end of a portal: a standing oval that opens from a slit, a bright rim around a dark middle. */
function drawPortal(ctx: Ctx2D, e: BodyEffectMark, scale: number, skin: string, opacity: number): void {
  const p = getAlienPalette(skin);
  const open = e.alpha;
  const ry = e.size * scale * (0.55 + 0.45 * open);
  const rx = e.size * scale * 0.55 * open;
  ctx.globalAlpha = opacity * 0.35 * open;
  ctx.fillStyle = p.glow;
  ellipse(ctx, e.x, e.y, rx * 1.28, ry * 1.1);
  ctx.fill();
  ctx.globalAlpha = opacity * Math.min(1, 0.4 + open);
  ctx.fillStyle = p.outline;
  ellipse(ctx, e.x, e.y, rx, ry);
  ctx.fill();
  ctx.strokeStyle = p.glow;
  ctx.lineWidth = Math.max(1, 3.2 * scale);
  ctx.stroke();
  ctx.strokeStyle = p.glowDim;
  ctx.lineWidth = Math.max(0.75, 1.8 * scale);
  ellipse(ctx, e.x, e.y, rx * 0.62, ry * 0.66);
  ctx.stroke();
  ctx.fillStyle = p.glint;
  ellipse(ctx, e.x - rx * 0.25, e.y - ry * 0.3, rx * 0.12, ry * 0.07);
  ctx.fill();
}

/**
 * Draws the marks into a context whose canvas pixels are overlay DIP * `dpr`; `scale` is the
 * character's size, `opacity` the user's opacity.
 */
export function drawEffects(ctx: Ctx2D, effects: readonly BodyEffectMark[], dpr: number, scale: number, skin: string, opacity: number): void {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const e of effects) {
    if (!usable(e)) continue;
    if (e.kind === 'trail') drawBlot(ctx, e, scale, skin, opacity);
    else drawPortal(ctx, e, scale, skin, opacity);
  }
  ctx.restore();
}
