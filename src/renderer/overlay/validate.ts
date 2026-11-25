// Defensive shape check for render snapshots arriving over IPC. Main is trusted, but a
// malformed snapshot must never crash the frame loop.
import { resolveClip } from '../../shared/animationCatalog';
import { ANIM_CLIPS, BEHAVIOR_STATES, CAT_REACTIONS, EMOTES, JUMP_KINDS, RENDER_STYLES, SKINS, SOUND_CUES, type CatReaction, type CatRenderState, type CatSoundCue } from '../../shared/cat';
import { characterOrDefault } from '../../shared/characters/registry';
import { MOODS } from '../../shared/companion';
import type { OverlayConfig } from '../../shared/ipc';

const CLIPS: ReadonlySet<string> = new Set(ANIM_CLIPS);
const STATES: ReadonlySet<string> = new Set(BEHAVIOR_STATES);
const EMOTE_SET: ReadonlySet<string> = new Set(EMOTES);
const SKIN_SET: ReadonlySet<string> = new Set(SKINS);
const STYLE_SET: ReadonlySet<string> = new Set(RENDER_STYLES);
const REACTION_SET: ReadonlySet<string> = new Set(CAT_REACTIONS);
const JUMP_KIND_SET: ReadonlySet<string> = new Set(JUMP_KINDS);
const SOUND_SET: ReadonlySet<string> = new Set(SOUND_CUES);

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function isReaction(v: unknown): v is CatReaction {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return typeof r.kind === 'string' && REACTION_SET.has(r.kind) && isNum(r.at);
}

function isSoundCue(v: unknown): v is CatSoundCue {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return typeof r.kind === 'string' && SOUND_SET.has(r.kind) && isNum(r.at) && (r.volume === undefined || (isNum(r.volume) && r.volume >= 0 && r.volume <= 1));
}

const isUnit = (v: unknown): v is number => isNum(v) && v >= 0 && v <= 1;

const MOOD_SET: ReadonlySet<string> = new Set(MOODS);

/**
 * True for a usable snapshot. A malformed optional field never costs the frame: a bad `reaction`
 * becomes null and a bad `movementSpeed` is dropped, on the snapshot (a copy IPC made for this renderer).
 */
export function isRenderState(v: unknown): v is CatRenderState {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  if (!isNum(s.seq) || !isNum(s.t) || !isNum(s.x) || !isNum(s.y) || !isNum(s.scale) || s.scale <= 0) return false;
  if (!isNum(s.clipStartedAt) || !isNum(s.speed) || !isNum(s.vy) || !isNum(s.arousal) || !isNum(s.contentment)) return false;
  if (!isNum(s.emoteStartedAt) || !isNum(s.opacity) || !isNum(s.animSpeed)) return false;
  if (typeof s.snap !== 'boolean' || typeof s.visible !== 'boolean' || typeof s.shadow !== 'boolean') return false;
  if (s.facing !== 1 && s.facing !== -1) return false;
  if (typeof s.clip !== 'string') return false;
  if (typeof s.state !== 'string' || !STATES.has(s.state)) return false;
  if (typeof s.skin !== 'string') return false;
  // Mixed-version bundles: a host may run a newer sim/renderer vocabulary (a clip, a skin or a
  // character this renderer does not know). That must degrade, never blank the character: an
  // unknown clip resolves through the catalogue's fallback chain to a safe one ('stand' at worst),
  // an unknown character is the cat and an unknown cat skin the default coat. Only structural
  // damage (wrong types, non-finite numbers, bad enums that have no safe reading) drops the frame.
  if (!CLIPS.has(s.clip)) s.clip = resolveClip(s.clip);
  if (s.character !== undefined) s.character = characterOrDefault(s.character);
  if (s.character === undefined || s.character === 'cat') {
    if (!SKIN_SET.has(s.skin)) s.skin = 'ginger';
  } else if (s.skin.length === 0 || s.skin.length > 24) {
    s.skin = '';
  }
  if (typeof s.style !== 'string' || !STYLE_SET.has(s.style)) return false;
  if (s.emote !== null && (typeof s.emote !== 'string' || !EMOTE_SET.has(s.emote))) return false;
  if (s.look !== null) {
    if (typeof s.look !== 'object' || s.look === undefined) return false;
    const l = s.look as Record<string, unknown>;
    if (!isNum(l.x) || !isNum(l.y)) return false;
  }
  if (s.reaction !== undefined && s.reaction !== null && !isReaction(s.reaction)) s.reaction = null;
  if (s.movementSpeed !== undefined && !(isNum(s.movementSpeed) && s.movementSpeed > 0)) delete s.movementSpeed;
  // v1.2 optional render hints: a malformed one is dropped, never the frame.
  if (s.jumpKind !== undefined && s.jumpKind !== null && !(typeof s.jumpKind === 'string' && JUMP_KIND_SET.has(s.jumpKind))) s.jumpKind = null;
  if (s.impact !== undefined && !isUnit(s.impact)) delete s.impact;
  if (s.balance !== undefined && !isUnit(s.balance)) delete s.balance;
  if (s.sound !== undefined && s.sound !== null && !isSoundCue(s.sound)) s.sound = null;
  // Living Companion optional fields (old snapshots lack them and stay valid): a bad one is dropped, never the frame.
  if (s.mood !== undefined && !(typeof s.mood === 'string' && MOOD_SET.has(s.mood))) delete s.mood;
  if (s.sleepDepth !== undefined && !isUnit(s.sleepDepth)) delete s.sleepDepth;
  if (s.laser !== undefined && s.laser !== null) {
    const l = s.laser as Record<string, unknown> | null;
    s.laser = typeof l === 'object' && l !== null && isNum(l.x) && isNum(l.y) ? { x: l.x, y: l.y } : null;
  }
  if (s.reducedMotion !== undefined && typeof s.reducedMotion !== 'boolean') delete s.reducedMotion;
  if (s.accessory !== undefined && s.accessory !== 'heartPendant') delete s.accessory;
  return true;
}

export function isOverlayConfig(v: unknown): v is OverlayConfig {
  if (typeof v !== 'object' || v === null) return false;
  const c = v as Record<string, unknown>;
  return typeof c.displayId === 'string' && isNum(c.scaleFactor) && c.scaleFactor > 0 && typeof c.debug === 'boolean';
}
