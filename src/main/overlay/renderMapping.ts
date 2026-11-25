// Pure mapping from the simulation's world-space output (physical px) to the
// per-overlay render snapshot (overlay-local DIP), and the presence test that
// decides which overlays draw the cat.
import { CAT_BASE_HEIGHT_DIP, CAT_BASE_WIDTH_DIP, MAX_BODY_EFFECTS, type BodyEffectMark, type CatRenderState } from '../../shared/cat';
import type { CharacterId, CharacterModule } from '../../shared/characters/types';
import { rectIntersection, type Point, type Rect } from '../../shared/geometry';
import type { Settings } from '../../shared/settings';
import type { SimOutput } from '../../shared/sim';
import type { DisplayGeometry } from '../../shared/world';

/**
 * Room around the nominal footprint (CAT_BASE_* DIP, `boundsPx`) that the renderer may
 * draw into, DIP at size 1: tail and paws reach past the sides (crouch, run), the held
 * cat hangs its head and ears above the footprint and its legs below it, a cat climbing
 * a wall reaches about one body length up and lets its tail hang below its hind paws
 * (to ~37 DIP while climbing, pixel style), and pixel style rounds every edge out to whole
 * blocks. An overlay draws the cat whenever this rect touches its display, so nothing is
 * clipped at a monitor seam (tests/unit/renderer/presence.test.ts measures the drawn
 * extent of every clip). v1.2 (ADR 0003 §8.2): larger, so every clip (the stretch, the
 * sprint, the slip's hanging body, the flight poses) keeps at least 6 DIP of headroom.
 */
export const BODY_MARGIN_SIDE_DIP = 44;
export const BODY_MARGIN_TOP_DIP = 60;
export const BODY_MARGIN_BOTTOM_DIP = 48;
/** Top margin while emotes are enabled (an emote floats above the held cat's head). */
export const EMOTE_MARGIN_TOP_DIP = 84;

export type Appearance = Settings['appearance'];
/** An appearance whose palette is a plain string: the cat's enum for the cat, the character's own palette id otherwise. */
export type ResolvedAppearance = Omit<Appearance, 'skin'> & { readonly skin: string };

export interface RenderMapContext {
  seq: number;
  /** Overlay-local DIP conversion for the target overlay's display. */
  toLocalDip: (p: Point) => Point;
  /** Scale factor of the target overlay's display (px per DIP). */
  scaleFactor: number;
  /** Force snap (first frame on this overlay, recreated overlay, display change). */
  forceSnap: boolean;
  /** Cat hidden by the user: the renderer draws nothing. */
  hidden: boolean;
  simNow: number;
  /** settings.behavior.movementSpeed (the renderer times its wall-transition fades with it); absent = 1. */
  movementSpeed?: number;
  /**
   * v1.2: this overlay holds the cat's anchor, so it alone gets the sound cue (a cat straddling two
   * overlays must not play a sound twice). Absent/false: no sound in this snapshot.
   */
  soundOwner?: boolean;
  /** v1.2: settings.sound.volume, carried on the cue. */
  soundVolume?: number;
  /**
   * Living Companion: the target overlay's display bounds (physical px, the same space as SimOutput).
   * With it the laser dot goes only to the display that holds it; without it the laser is passed
   * through as given.
   */
  displayBoundsPx?: Rect;
  /** Living Companion: the cursor position in world px while Laser Mode is on; null/absent = no dot. */
  laser?: Point | null;
  /** Living Companion: the user's reduced-motion choice, carried to the renderer (absent = not sent). */
  reducedMotion?: boolean;
  /** Worn accessory, the same on every display; absent = none. */
  accessory?: 'heartPendant';
  /** GizeMate: the active character; absent = the cat (and the snapshot then carries no `character`, as before). */
  character?: CharacterId;
  /** GizeMate: palette id of the active character (free string for non-cat characters); absent = appearance.skin. */
  skin?: string;
}

/** The laser dot in this overlay's local DIP, or null when it is off, broken, or on another display. */
export function mapLaser(laser: Point | null | undefined, ctx: Pick<RenderMapContext, 'toLocalDip' | 'displayBoundsPx'>): Point | null {
  if (!laser || !Number.isFinite(laser.x) || !Number.isFinite(laser.y)) return null;
  const b = ctx.displayBoundsPx;
  if (b && !(laser.x >= b.x && laser.x < b.x + b.width && laser.y >= b.y && laser.y < b.y + b.height)) return null;
  const at = ctx.toLocalDip(laser);
  return Number.isFinite(at.x) && Number.isFinite(at.y) ? { x: at.x, y: at.y } : null;
}

/** Presence margins around a body, DIP at size 1.0. */
export interface BodyMargins {
  readonly sideDip: number;
  readonly topDip: number;
  readonly bottomDip: number;
}

/** The cat's margins: the shipped BODY_MARGIN_* (the default of presenceRectPx). */
export const CAT_BODY_MARGINS: BodyMargins = { sideDip: BODY_MARGIN_SIDE_DIP, topDip: BODY_MARGIN_TOP_DIP, bottomDip: BODY_MARGIN_BOTTOM_DIP };

/**
 * Presence margins around a body (DIP at size 1.0): the cat's are exactly the shipped BODY_MARGIN_*;
 * a larger body widens them in proportion, a smaller one never goes below the cat's (the margin also
 * holds shadows, tails, emotes and flight poses).
 */
export function bodyMargins(module: Pick<CharacterModule, 'body' | 'movement'>): BodyMargins {
  const w = Math.max(1, module.body.widthDip / CAT_BASE_WIDTH_DIP);
  const h = Math.max(1, module.body.heightDip / CAT_BASE_HEIGHT_DIP);
  // A character with its own movement reports bounds of its own body size: a smaller one gets the
  // difference back as margin, so the presence rect never shrinks below the cat's around the anchor.
  const own = module.movement !== undefined;
  const lessWide = own ? Math.max(0, (CAT_BASE_WIDTH_DIP - module.body.widthDip) / 2) : 0;
  const lessTall = own ? Math.max(0, CAT_BASE_HEIGHT_DIP - module.body.heightDip) : 0;
  return { sideDip: Math.round(BODY_MARGIN_SIDE_DIP * w + lessWide), topDip: Math.round(BODY_MARGIN_TOP_DIP * h + lessTall), bottomDip: Math.round(BODY_MARGIN_BOTTOM_DIP * h) };
}

/**
 * Body bounds plus emote/body margins, physical px. `margins` come from the active character's body
 * (characterIdentity.bodyMargins); absent = the cat's. With emotes on, the top margin is at least the emote margin.
 */
export function presenceRectPx(out: SimOutput, appearance: Pick<Appearance, 'size' | 'emotes'>, scaleFactor: number, margins: BodyMargins = CAT_BODY_MARGINS): Rect {
  const k = appearance.size * scaleFactor;
  const top = (appearance.emotes ? Math.max(EMOTE_MARGIN_TOP_DIP, margins.topDip + (EMOTE_MARGIN_TOP_DIP - BODY_MARGIN_TOP_DIP)) : margins.topDip) * k;
  const side = margins.sideDip * k;
  const bottom = margins.bottomDip * k;
  const b = out.boundsPx;
  return { x: b.x - side, y: b.y - top, width: b.width + side * 2, height: b.height + top + bottom };
}

const OFF_GROUND: ReadonlySet<SimOutput['support']['kind']> = new Set(['flight', 'hang', 'portal', 'stuck']);

/** What a trail blot or a portal may cover, physical px (a square of twice its size, a little spare). */
export function effectRectPx(e: BodyEffectMark, k: number): Rect {
  const r = (Number.isFinite(e.size) ? Math.max(1, e.size) : 1) * k * 1.4;
  return { x: e.x - r, y: e.y - r, width: 2 * r, height: 2 * r };
}

/** The per-character render hints; nothing at all for a sim that sends none (the cat). */
function movementHints(out: SimOutput, ctx: Pick<RenderMapContext, 'toLocalDip'>): Pick<CatRenderState, 'bodyScale' | 'bodyAlpha' | 'stance' | 'hop' | 'effects'> {
  const effects = out.effects
    ?.slice(0, MAX_BODY_EFFECTS)
    .map((e) => {
      const at = ctx.toLocalDip({ x: e.x, y: e.y });
      return { kind: e.kind, x: finiteOr(at.x, 0), y: finiteOr(at.y, 0), size: finiteOr(e.size, 1), alpha: clamp01(e.alpha) };
    });
  return {
    ...(out.bodyScale !== undefined && Number.isFinite(out.bodyScale) && out.bodyScale > 0 ? { bodyScale: Math.min(3, out.bodyScale) } : {}),
    ...(out.bodyAlpha !== undefined && Number.isFinite(out.bodyAlpha) ? { bodyAlpha: clamp01(out.bodyAlpha) } : {}),
    ...(out.stance !== undefined ? { stance: out.stance } : {}),
    ...(out.hop ? { hop: { phase: clamp01(out.hop.phase), height: finiteOr(out.hop.height, 0), rate: finiteOr(out.hop.rate, 0) } } : {}),
    ...(effects && effects.length > 0 ? { effects } : {}),
  };
}

/** Ids of displays whose overlay must draw the cat this tick. */
export function displaysShowingCat(out: SimOutput, displays: readonly DisplayGeometry[], appearance: Pick<Appearance, 'size' | 'emotes'>, hidden: boolean, margins?: BodyMargins): Set<string> {
  const ids = new Set<string>();
  if (hidden || !out.visible) return ids;
  for (const d of displays) {
    if (rectIntersection(presenceRectPx(out, appearance, d.scaleFactor, margins), d.workAreaPx)) ids.add(d.id);
    // A trail or a portal left on another display is drawn there too.
    else if (out.effects?.some((e) => rectIntersection(effectRectPx(e, appearance.size * d.scaleFactor), d.workAreaPx))) ids.add(d.id);
  }
  return ids;
}

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const finiteOr = (v: number, d: number): number => (Number.isFinite(v) ? v : d);

export function mapRenderState(out: SimOutput, appearance: ResolvedAppearance, ctx: RenderMapContext): CatRenderState {
  const anchor = ctx.toLocalDip({ x: out.x, y: out.y });
  const look = out.look ? ctx.toLocalDip(out.look) : null;
  const sf = ctx.scaleFactor > 0 ? ctx.scaleFactor : 1;
  return {
    seq: ctx.seq,
    t: ctx.simNow,
    x: finiteOr(anchor.x, 0),
    y: finiteOr(anchor.y, 0),
    snap: out.snap || ctx.forceSnap,
    scale: appearance.size,
    facing: out.facing,
    state: out.state,
    clip: out.clip,
    clipStartedAt: out.clipStartedAt,
    speed: finiteOr(out.speed, 0),
    vy: finiteOr(out.vy / sf, 0),
    look: look && Number.isFinite(look.x) && Number.isFinite(look.y) ? { x: look.x, y: look.y } : null,
    arousal: clamp01(out.arousal),
    contentment: clamp01(out.contentment),
    emote: appearance.emotes ? out.emote : null,
    emoteStartedAt: out.emoteStartedAt,
    // The simulation's opacity already includes appearance.opacity (times its fade).
    opacity: clamp01(out.opacity),
    visible: out.visible && !ctx.hidden,
    skin: ctx.skin !== undefined && ctx.skin.length > 0 ? ctx.skin : appearance.skin,
    style: appearance.style,
    // A body in flight, gripping, in a portal or stuck to the screen's border has no ground to shade.
    shadow: appearance.shadow && !(out.support !== undefined && OFF_GROUND.has(out.support.kind)),
    animSpeed: appearance.animationSpeed,
    reaction: out.reaction ? { kind: out.reaction.kind, at: out.reaction.at } : null,
    ...(ctx.movementSpeed !== undefined && Number.isFinite(ctx.movementSpeed) && ctx.movementSpeed > 0 ? { movementSpeed: ctx.movementSpeed } : {}),
    // v1.2 render hints: only when the sim sets them (snapshots of a v1.1.1 sim are unchanged).
    ...(out.jumpKind !== undefined ? { jumpKind: out.jumpKind } : {}),
    ...(out.impact !== undefined && Number.isFinite(out.impact) ? { impact: clamp01(out.impact) } : {}),
    ...(out.balance !== undefined && Number.isFinite(out.balance) ? { balance: clamp01(out.balance) } : {}),
    ...(ctx.soundOwner === true && out.sound
      ? { sound: { kind: out.sound.kind, at: out.sound.at, ...(ctx.soundVolume !== undefined && Number.isFinite(ctx.soundVolume) ? { volume: clamp01(ctx.soundVolume) } : {}) } }
      : {}),
    // Living Companion: only the fields the sim/host gave, so a snapshot without them is unchanged.
    ...(out.mood !== undefined ? { mood: out.mood } : {}),
    ...(out.sleepDepth !== undefined && Number.isFinite(out.sleepDepth) ? { sleepDepth: clamp01(out.sleepDepth) } : {}),
    ...(ctx.laser !== undefined ? { laser: mapLaser(ctx.laser, ctx) } : {}),
    ...(ctx.reducedMotion !== undefined ? { reducedMotion: ctx.reducedMotion === true } : {}),
    ...(ctx.accessory !== undefined ? { accessory: ctx.accessory } : {}),
    ...(ctx.character !== undefined && ctx.character !== 'cat' ? { character: ctx.character } : {}),
    ...movementHints(out, ctx),
  };
}

/** Final "nothing to draw" frame for an overlay the cat just left. */
export function hiddenRenderState(previous: CatRenderState, seq: number, simNow: number): CatRenderState {
  // The laser dot goes with the cat: the overlay draws nothing and keeps no residue.
  return {
    ...previous,
    seq,
    t: simNow,
    visible: false,
    emote: null,
    snap: true,
    ...(previous.laser !== undefined ? { laser: null } : {}),
    ...(previous.effects !== undefined ? { effects: [] } : {}),
  };
}
