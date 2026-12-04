// Fox: clever, agile, independent and observant. It warms up slowly, watches from a distance, hides, and
// plays the odd trick when you least expect it. A long, low, sleek quadruped (longer snout, longer legs,
// a brush as big as its body) that explores more than it naps, trots briskly and bounds when it hurries.
// Lively between the occasional signature bits: the signatures are flavour, not a constant show.
// It cannot climb. It keeps its personal space (a quick hand makes it step away), comes to the cursor
// by a roundabout way and likes its own errands (movement.space).
import type { AnimClip } from '../cat';
import type { CharacterModule, ReactionSpec, SignatureAction } from './types';

/** The clips the fox's renderer draws natively (src/renderer/overlay/characters/fox/clips.ts). */
const CLIPS: readonly AnimClip[] = [
  'stand',
  'sit',
  'loaf',
  'sleep',
  'wake',
  'yawn',
  'stretch',
  'walk',
  'run',
  'stalk',
  'slink',
  'climb',
  'crouch',
  'jump',
  'fall',
  'land',
  'startle',
  'annoyed',
  'petted',
  'groom',
  'held',
  'hide',
  'peek',
  'scan',
  'rollOver',
  'swat',
  'tailChase',
  'confused',
  'dance',
  'shake',
  'pounce',
  'scratch',
  'meow',
  'hop',
  'squish',
  'vanish',
  'appear',
];

/** Everything else draws as one of the native clips (the shared fallbacks would pick similar ones). */
const ALIAS: Readonly<Partial<Record<AnimClip, AnimClip>>> = {
  sprint: 'run',
  slip: 'startle',
  impact: 'land',
  landRecover: 'shake',
  hiss: 'startle',
  grumpy: 'annoyed',
  pawAt: 'swat',
  edgeSit: 'sit',
  balance: 'crouch',
  bounce: 'dance',
  float: 'stand',
  swing: 'climb',
  beam: 'scan',
};

const SIGNATURES: readonly SignatureAction[] = [
  // Trots off, then the mouse-pounce: alert, low wiggle, a leap and a nose-first dive into the ground.
  {
    id: 'mousePounce',
    clip: 'pounce',
    weight: 1.5,
    cooldownMs: 150_000,
    durationMs: [3300, 3500],
    requires: { minEnergy: 0.25, notWhileSleepy: true },
    traitBias: { mischief: 0.5, playfulness: 0.4 },
    movement: 'random-hop',
    emote: 'exclaim',
    sound: 'yip',
  },
  // The play bow: chest down, rump up, brush wagging: an invitation.
  {
    id: 'playBow',
    clip: 'dance',
    weight: 1.2,
    cooldownMs: 90_000,
    durationMs: [2600, 4600],
    requires: { minEnergy: 0.3, notWhileSleepy: true },
    traitBias: { playfulness: 0.6, affection: 0.3 },
    emote: 'note',
    sound: 'chirp',
  },
  // Low behind nothing at all: the head rises, looks, ducks back down.
  {
    id: 'peekOut',
    clip: 'peek',
    leadIn: ['hide'],
    weight: 1.2,
    cooldownMs: 120_000,
    durationMs: [3200, 5600],
    requires: { notWhileSleepy: true },
    traitBias: { independence: 0.3, curiosity: 0.4 },
    emote: 'question',
  },
  // Watches from a distance first, then walks over for a closer look and a long, slow stare.
  {
    id: 'slowStare',
    clip: 'scan',
    leadIn: ['sit'],
    weight: 1.7,
    cooldownMs: 100_000,
    durationMs: [3200, 5200],
    requires: { cursorNear: true, notWhileSleepy: true },
    traitBias: { curiosity: 0.5, independence: 0.2 },
    movement: 'toward-cursor',
    emote: 'question',
  },
  // The spin trick: chases its own brush.
  {
    id: 'spinTrick',
    clip: 'tailChase',
    weight: 0.9,
    cooldownMs: 180_000,
    durationMs: [2200, 3400],
    requires: { minEnergy: 0.45, notWhileSleepy: true },
    traitBias: { playfulness: 0.5, mischief: 0.3 },
    emote: 'sparkle',
    sound: 'chirp',
  },
  // The curious head-tilt at something near.
  {
    id: 'headTilt',
    clip: 'confused',
    weight: 1.1,
    cooldownMs: 70_000,
    durationMs: [2600, 4200],
    requires: { cursorNear: true },
    traitBias: { curiosity: 0.5 },
    emote: 'question',
  },
  // A roll on its back when it is in a good mood.
  {
    id: 'rollAround',
    clip: 'rollOver',
    weight: 0.8,
    cooldownMs: 240_000,
    durationMs: [3200, 5200],
    requires: { moods: ['happy', 'relaxed', 'excited'], notWhileSleepy: true },
    traitBias: { playfulness: 0.4 },
    emote: 'heart',
    sound: 'chirp',
  },
  // The roundabout approach: creeps to one side, watches, circles to the other, never too close.
  {
    id: 'circleRound',
    clip: 'scan',
    weight: 1.3,
    cooldownMs: 60_000,
    durationMs: [1400, 2600],
    requires: { notWhileSleepy: true },
    traitBias: { curiosity: 0.4, independence: 0.3 },
    movement: 'circle',
    emote: 'question',
  },
  // Its own errands: noses along from spot to spot, minding nobody.
  {
    id: 'ownErrand',
    clip: 'confused',
    weight: 1,
    cooldownMs: 50_000,
    durationMs: [1200, 2400],
    requires: { notWhileSleepy: true },
    traitBias: { independence: 0.6 },
    movement: 'sniff',
  },
  // The sly trick: slips away in a puff of dust, pops up somewhere else and looks around as if nothing happened.
  // Rare, long cooldown; the sim only offers it when the fox has a floor to land on (never held or laser).
  {
    id: 'slipAway',
    clip: 'scan',
    weight: 0.7,
    cooldownMs: 270_000,
    durationMs: [1400, 2400],
    requires: { notWhileSleepy: true },
    traitBias: { mischief: 0.6, independence: 0.3 },
    movement: 'teleport',
    emote: 'sparkle',
    sound: 'yip',
  },
];

const rx = (r: ReactionSpec): ReactionSpec => Object.freeze(r);

const REACTIONS: CharacterModule['reactions'] = Object.freeze({
  petted: rx({ clip: 'petted', emote: 'heart', sound: 'chirp', mood: 'happy' }),
  held: rx({ clip: 'held', emote: 'exclaim', sound: 'yip', mood: 'startled' }),
  startled: rx({ clip: 'startle', emote: 'exclaim', sound: 'growl', mood: 'startled' }),
  cursorNear: rx({ clip: 'scan', emote: 'question', mood: 'curious' }),
  laser: rx({ clip: 'crouch', emote: 'exclaim', sound: 'yip', mood: 'excited' }),
});

export const FOX_MODULE: CharacterModule = Object.freeze({
  id: 'fox',
  kind: 'animal',
  locomotion: 'walk',
  i18nPrefix: 'character.fox',
  body: Object.freeze({
    widthDip: 100,
    heightDip: 62,
    gaitScale: 1.1,
    hitFrontExtentDip: Object.freeze({ crouch: 58, pounce: 70, land: 58, swat: 64, stalk: 58, dance: 66 }),
  }),
  skins: Object.freeze(['red', 'arctic', 'silver', 'dusk']),
  clips: Object.freeze(CLIPS),
  clipAlias: Object.freeze(ALIAS),
  personality: Object.freeze({
    means: Object.freeze({ curiosity: 0.78, energy: 0.66, playfulness: 0.55, sociability: 0.35, mischief: 0.68, affection: 0.4, independence: 0.85 }),
    spread: 0.15,
  }),
  // Agile: quick to start and stop, light on its jumps, and it minds its distance.
  movement: Object.freeze({
    jump: Object.freeze({ upScale: 1.1, clearance: Object.freeze([0.75, 1.15] as const) }),
    agility: 1.55,
    space: Object.freeze({ keepBodyWidths: 2.2 }),
  }),
  behavior: Object.freeze({
    speedScale: 1.06,
    restBias: 0.85,
    exploreBias: 1.25,
    playBias: 1.1,
    cursorInterest: 0.7,
    jumpiness: 1.25,
    shyness: 1.35,
    signatures: Object.freeze(SIGNATURES),
  }),
  reactions: REACTIONS,
  sound: Object.freeze({
    pitch: 1.15,
    voice: 'bright',
    gain: 0.8,
    cooldownMs: 2800,
    cues: Object.freeze({ voice: 'yip', happy: 'chirp', startled: 'growl' }),
  }),
  memory: Object.freeze({ kinds: Object.freeze(['pet', 'nap', 'chase', 'inspect', 'startle', 'play', 'hide', 'hunt', 'pounce', 'stay', 'attention', 'greet']) }),
  capabilities: Object.freeze({ climbsEdges: false, flies: false, passesThrough: false, squashes: false }),
});
