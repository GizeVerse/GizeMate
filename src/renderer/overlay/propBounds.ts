// The pure geometry of the laser dot: the padded rectangle the renderer's dirty rect must cover and
// the host's routing reasons about. No DOM, no canvas types, no drawing: it is imported by the web host
// (src/web/overlaySurface.ts) and by tests that run in the node project, which must not reach the
// DOM-typed drawing code in props.ts. props.ts re-exports everything here, so the renderer's own
// imports keep working.
export interface PropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Dot radius (DIP) and the glow's reach; the dirty rect covers the pulse and the glow. */
export const LASER_RADIUS_DIP = 5;
export const LASER_GLOW_DIP = 15;

/** Padded bounds of the laser dot at (x, y), DIP (covers the pulse and the glow). */
export function laserBounds(x: number, y: number): PropRect | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const r = LASER_GLOW_DIP + 3;
  return { x: x - r, y: y - r, width: r * 2, height: r * 2 };
}
