// The character contract (GizeMate). Pure, platform-agnostic data: everything the shared engine,
// the renderers, the settings UI and the hosts need to know about one companion. The engine never
// switches on a character name; it reads these fields. Adding a character means adding one module
// file here, one renderer under src/renderer/overlay/characters/<id>/ and its strings in
// src/shared/i18n/.
import type { AnimClip, Emote, SoundCue } from '../cat';
import type { Mood } from '../companion';

export const CHARACTER_IDS = ['cat', 'monkey', 'fox', 'rabbit', 'ghost', 'slime', 'alien', 'robot'] as const;
export type CharacterId = (typeof CHARACTER_IDS)[number];
/** The companion every existing install has; also the fallback for any unknown id. */
export const DEFAULT_CHARACTER: CharacterId = 'cat';

export type CharacterKind = 'animal' | 'fantasy';
export type Locomotion = 'walk' | 'hop' | 'float' | 'bounce' | 'glide';

/**
 * The seven personality dimensions (0..1). A read-only view derived from a companion's stored
 * traits and drives; a character's module supplies the means used when a NEW companion of that
 * character is born. Stable over time; mood is what changes.
 */
export interface SevenTraits {
  readonly curiosity: number;
  readonly energy: number;
  readonly playfulness: number;
  readonly sociability: number;
  readonly mischief: number;
  readonly affection: number;
  readonly independence: number;
}
export type TraitName = keyof SevenTraits;

/**
 * What a signature action does with the body. The first five are the shared ones; the others are
 * physical moves the movement engine runs for characters whose movement profile supports them
 * (a move that is not possible right now is simply not offered):
 *   fly         free flight to a point anywhere in the work area (hover flyers)
 *   fly-cursor  drifts to a spot near the cursor, never onto it (hover flyers)
 *   rocket      burst flight to a window top or a floor spot, then a landing (rocket flight)
 *   patrol      walks to evenly spaced stops along the surface and back, scanning at each
 *   hang-top    climbs a screen side and goes hand over hand along the top edge of the screen
 *   hang-under  leaps up, grips the underside of a window and moves along it
 *   portal      opens a pair of portals and steps through to a window top, a tab strip or the floor
 *   crawl       creeps slowly along the surface
 *   sniff       visits a few spots and sniffs each
 *   big-jump    one high jump in place (the height varies)
 *   circle      an indirect approach around the cursor that keeps its distance
 */
export type SignatureMovement =
  | 'none'
  | 'toward-cursor'
  | 'away-from-cursor'
  | 'random-hop'
  | 'teleport'
  | 'fly'
  | 'fly-cursor'
  | 'rocket'
  | 'patrol'
  | 'hang-top'
  | 'hang-under'
  | 'portal'
  | 'crawl'
  | 'sniff'
  | 'big-jump'
  | 'circle';

/** A change of the body's look while an action plays (characters with a `shape` profile). */
export type BodyEffect = 'fade' | 'grow' | 'shrink';

/**
 * How a character's body moves, beyond the shared walking, jumping and falling. Absent (the cat):
 * exactly the shared physics, and not one random draw more. Every field is optional; the engine and
 * the renderers select behaviour by these fields, never by a character id. Distances are DIP at
 * size 1, times are ms.
 */
export interface MovementProfile {
  /** Planned jumps: `upScale` x the highest jump, `clearance` = [min, max] factor on the arc height, drawn per jump. */
  readonly jump?: { readonly upScale?: number; readonly clearance?: readonly [number, number] };
  /** Multiplier on ground acceleration and braking (agile > 1, sluggish < 1). */
  readonly agility?: number;
  /** Multiplier on climbing speed up and down walls (still within the climb clip's limit). */
  readonly climbScale?: number;
  /** Travels in discrete hops whose height and length vary (the anchor leaves the ground in each hop). */
  readonly hops?: { readonly heightDip: readonly [number, number]; readonly lengthDip: readonly [number, number] };
  /** Grips and moves hand over hand: along the top edge of the screen and under windows. */
  readonly hang?: {
    readonly screenTop: boolean;
    readonly undersides: boolean;
    /** Highest grip it can leap to, above its feet and beyond its own height. */
    readonly reachDip: number;
    /** Speed up and down a screen side, and along a grip line. */
    readonly climbDip: number;
    readonly traverseDip: number;
    /** Stays this far from the screen's top corners (window controls live there). */
    readonly cornerClearDip: number;
  };
  /**
   * Flight. 'hover': always airborne, anywhere in the work area, no ground needed. 'rocket': a
   * walker that can burst to a window top or a floor spot and land there.
   */
  readonly flight?: { readonly kind: 'hover' | 'rocket'; readonly speedDip: number; readonly accelDip: number };
  /** Variable transparency and size: [min, max] factors, and the size of a (harmless) scare. */
  readonly shape?: { readonly alpha: readonly [number, number]; readonly scale: readonly [number, number]; readonly scare: number };
  /** Leaves a temporary trail where it goes (at most `max` marks, each fading out over `lifeMs`). */
  readonly trail?: { readonly spacingDip: number; readonly lifeMs: number; readonly max: number; readonly sizeDip: number };
  /** Sticks where it is thrown against a screen side or the top, slides a little, then peels off. */
  readonly stick?: { readonly holdMs: number; readonly slideDip: number };
  /** Keeps its personal space: this many body widths from the cursor, and approaches it indirectly. */
  readonly space?: { readonly keepBodyWidths: number };
  /** Travels by a portal device (instead of climbing). */
  readonly portal?: { readonly openMs: number; readonly enterMs: number; readonly transitMs: number; readonly exitMs: number };
  /** Watches the cursor (looking and turning only: nothing new is observed or recorded). */
  readonly observes?: boolean;
  /** Seeks the hand out after being petted: a little hop closer and a flop beside it. */
  readonly nuzzles?: boolean;
}

/** A signature behaviour: an autonomous action only this character performs, picked by the shared weighted engine. */
export interface SignatureAction {
  /** Unique within the character; also the persisted counter token (content-free). */
  readonly id: string;
  /** The clip that carries the action. */
  readonly clip: AnimClip;
  /** Optional clips played before the main clip (lead-in), in order. */
  readonly leadIn?: readonly AnimClip[];
  /** Base selection weight among all autonomous actions (1 = as likely as a common idle variation). */
  readonly weight: number;
  readonly cooldownMs: number;
  /** How long the main clip plays (ms, min and max); one-shot clips use their own length when longer. */
  readonly durationMs: readonly [number, number];
  readonly requires?: {
    readonly minEnergy?: number;
    readonly maxEnergy?: number;
    readonly moods?: readonly Mood[];
    readonly needsLedge?: boolean;
    readonly needsWall?: boolean;
    readonly cursorNear?: boolean;
    readonly notWhileSleepy?: boolean;
  };
  /** Weight multiplier per trait: 1 + bias * (trait - 0.5) * 2, clamped to 0.1..3. */
  readonly traitBias?: Readonly<Partial<Record<TraitName, number>>>;
  /** What happens to the anchor during the action. 'teleport' relocates it while hidden (through a portal, with a portal profile). */
  readonly movement?: SignatureMovement;
  /** The body's look while the action plays (needs a `shape` profile). */
  readonly effect?: BodyEffect;
  readonly emote?: Emote;
  readonly sound?: SoundCue;
}

/** How the character answers a stimulus (the laser, being petted, held or startled, the cursor near). */
export interface ReactionSpec {
  readonly clip: AnimClip;
  readonly emote?: Emote;
  readonly sound?: SoundCue;
  /** How long the reaction plays (ms); omitted = the clip's own length or the engine default. */
  readonly durationMs?: number;
  /** Mood nudge applied while it plays. */
  readonly mood?: Mood;
}
export type StimulusKey = 'laser' | 'petted' | 'held' | 'startled' | 'cursorNear';

/** The voice of a character: the sound layer applies it to the shared cue synthesis. Audio stays off by default. */
export interface SoundProfile {
  /** Pitch multiplier on the cue frequencies (0.5..2). */
  readonly pitch: number;
  readonly voice: 'soft' | 'bright' | 'hollow' | 'squelchy' | 'synthetic';
  /** Relative loudness before the user's volume (0.2..1). */
  readonly gain: number;
  /** Minimum time between two cues of this character (ms): never repetitive. */
  readonly cooldownMs: number;
  /** The cue this character uses for its general voice, petting and delight. */
  readonly cues: {
    readonly voice: SoundCue;
    readonly happy: SoundCue;
    readonly startled: SoundCue;
    readonly move?: SoundCue;
  };
}

export interface CharacterModule {
  readonly id: CharacterId;
  readonly kind: CharacterKind;
  readonly locomotion: Locomotion;
  /** i18n key prefix: `character.<id>`; the keys name, tagline, description, personality, interactions live under it. */
  readonly i18nPrefix: string;
  /** Nominal footprint at size 1.0 in DIP and the movement scale versus the cat's gait limits. */
  readonly body: {
    readonly widthDip: number;
    readonly heightDip: number;
    /** Multiplier on the cat's gait speed limits (GAIT_LIMIT_DIP). */
    readonly gaitScale: number;
    /** How far in front of the body each clip's hit region may reach (DIP at size 1); missing clips use the cat's values. */
    readonly hitFrontExtentDip: Readonly<Partial<Record<AnimClip, number>>>;
  };
  /** Palette ids the user can choose in Customize; the first is the default. */
  readonly skins: readonly string[];
  /** Clips this character's renderer draws natively. */
  readonly clips: readonly AnimClip[];
  /** Clips drawn as another clip of this character (applied before the shared fallbacks). */
  readonly clipAlias: Readonly<Partial<Record<AnimClip, AnimClip>>>;
  /** Personality defaults for a newly born companion of this character. */
  readonly personality: { readonly means: SevenTraits; readonly spread: number };
  /** Tuning of the shared decision engine. 1 = unchanged; the cat is all 1. */
  readonly behavior: {
    readonly speedScale: number;
    readonly restBias: number;
    readonly exploreBias: number;
    readonly playBias: number;
    readonly cursorInterest: number;
    readonly jumpiness: number;
    readonly shyness: number;
    readonly signatures: readonly SignatureAction[];
  };
  readonly reactions: Readonly<Partial<Record<StimulusKey, ReactionSpec>>>;
  readonly sound: SoundProfile;
  /** The body's own movement and physics (absent: the cat's, i.e. the shared engine unchanged). */
  readonly movement?: MovementProfile;
  /** Which content-free memory kinds this character records ('all' = every kind the engine knows). */
  readonly memory: { readonly kinds: 'all' | readonly string[] };
  readonly capabilities: {
    readonly climbsEdges: boolean;
    readonly flies: boolean;
    readonly passesThrough: boolean;
    readonly squashes: boolean;
  };
}
