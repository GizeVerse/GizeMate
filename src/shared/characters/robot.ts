// Robot: a small, tidy helper with a visor face, one antenna and a rocket backpack. It walks in
// straight, evenly paced lines, runs scanning patrols, stops to charge, and reaches window tops and
// tab strips on its boosters (it cannot climb and barely jumps). Its reactions are measured: it
// notes things rather than fussing over them. Identity, tuning, signatures and reactions are data;
// the renderer lives in src/renderer/overlay/characters/robot/.
import type { AnimClip } from '../cat';
import type { CharacterModule, SignatureAction } from './types';

/** Clips the renderer draws natively (everything else resolves through clipAlias to one of these). */
const NATIVE_CLIPS: readonly AnimClip[] = [
  'stand',
  'sit',
  'loaf',
  'sleep',
  'wake',
  'yawn',
  'stretch',
  'walk',
  'run',
  'crouch',
  'jump',
  'fall',
  'land',
  'impact',
  'landRecover',
  'startle',
  'annoyed',
  'petted',
  'groom',
  'held',
  'meow',
  'hide',
  'peek',
  'scan',
  'beam',
  'dance',
  'confused',
  'shake',
  'pawAt',
  'swat',
  'balance',
  'edgeSit',
];

/** Clips drawn as the nearest native clip. The robot never climbs or teleports, so those are only for completeness. */
const ALIASES: Readonly<Partial<Record<AnimClip, AnimClip>>> = {
  stalk: 'walk',
  slink: 'walk',
  sprint: 'run',
  climb: 'stand',
  swing: 'held',
  float: 'fall',
  hop: 'jump',
  bounce: 'dance',
  pounce: 'jump',
  slip: 'startle',
  hiss: 'annoyed',
  grumpy: 'annoyed',
  rollOver: 'dance',
  tailChase: 'dance',
  scratch: 'groom',
  squish: 'land',
  vanish: 'hide',
  appear: 'wake',
};

const MIN = 60_000;

const SIGNATURES: readonly SignatureAction[] = [
  {
    // A patrol: evenly spaced stops along the surface and back, with a sweep of the visor at each.
    id: 'patrol',
    clip: 'scan',
    weight: 1.7,
    cooldownMs: 55_000,
    durationMs: [1200, 1600],
    requires: { notWhileSleepy: true, minEnergy: 0.2 },
    traitBias: { curiosity: 0.4 },
    movement: 'patrol',
    sound: 'servo',
  },
  {
    // A methodical sweep on the spot.
    id: 'areaScan',
    clip: 'scan',
    weight: 1.1,
    cooldownMs: 45_000,
    durationMs: [3600, 5600],
    requires: { notWhileSleepy: true },
    traitBias: { curiosity: 0.5 },
    movement: 'none',
    emote: 'question',
  },
  {
    // The boosters: up to a window top or a tab strip (or across the floor), then the landing settle.
    id: 'rocketBoost',
    clip: 'land',
    weight: 1.8,
    cooldownMs: 50_000,
    durationMs: [900, 1100],
    requires: { notWhileSleepy: true, minEnergy: 0.25 },
    traitBias: { curiosity: 0.3, energy: 0.3 },
    movement: 'rocket',
    sound: 'servo',
  },
  {
    // Standby charging: sits back on its pack while the chest meter fills.
    id: 'recharge',
    clip: 'loaf',
    weight: 0.9,
    cooldownMs: 3 * MIN,
    durationMs: [5000, 8000],
    requires: { maxEnergy: 0.65 },
    movement: 'none',
    emote: 'zzz',
  },
  {
    // A joint calibration: arms out, up and down again, in order.
    id: 'calibrate',
    clip: 'stretch',
    weight: 1,
    cooldownMs: 70_000,
    durationMs: [1800, 1800],
    movement: 'none',
    sound: 'servo',
  },
  {
    // Polishes its chest plate with one hand.
    id: 'polish',
    clip: 'groom',
    weight: 0.8,
    cooldownMs: 90_000,
    durationMs: [2800, 4200],
    movement: 'none',
    emote: 'sparkle',
  },
  {
    // Sends a signal from the antenna.
    id: 'signalPing',
    clip: 'beam',
    weight: 0.6,
    cooldownMs: 100_000,
    durationMs: [1400, 1800],
    requires: { notWhileSleepy: true },
    traitBias: { sociability: 0.4 },
    movement: 'none',
    sound: 'chime',
  },
  {
    // Its dance: stiff, square and exactly on the beat. Rare.
    id: 'stepSequence',
    clip: 'dance',
    weight: 0.4,
    cooldownMs: 4 * MIN,
    durationMs: [3600, 4800],
    requires: { minEnergy: 0.45, moods: ['happy', 'excited'], notWhileSleepy: true },
    traitBias: { playfulness: 0.5 },
    movement: 'none',
    emote: 'note',
  },
];

export const ROBOT_MODULE: CharacterModule = Object.freeze({
  id: 'robot',
  kind: 'fantasy',
  locomotion: 'walk',
  i18nPrefix: 'character.robot',
  body: Object.freeze({
    widthDip: 62,
    heightDip: 78,
    gaitScale: 0.85,
    hitFrontExtentDip: Object.freeze({ stand: 30, sit: 32, loaf: 32, sleep: 32, walk: 30, run: 35, crouch: 33, jump: 30, fall: 35, land: 36, impact: 38, startle: 34, petted: 32, held: 30, scan: 32, beam: 35, pawAt: 44, swat: 46, groom: 30, meow: 34, dance: 37, peek: 32, hide: 33 }),
  }),
  skins: Object.freeze(['steel', 'sunny', 'coral', 'mint']),
  clips: Object.freeze([...NATIVE_CLIPS]),
  clipAlias: Object.freeze({ ...ALIASES }),
  personality: Object.freeze({
    means: Object.freeze({ curiosity: 0.72, energy: 0.55, playfulness: 0.32, sociability: 0.45, mischief: 0.12, affection: 0.45, independence: 0.55 }),
    spread: 0.1,
  }),
  // Measured and even: it barely jumps (the boosters are its way up) and every jump it does make is the same.
  movement: Object.freeze({
    jump: Object.freeze({ upScale: 0.2 }),
    agility: 0.85,
    flight: Object.freeze({ kind: 'rocket' as const, speedDip: 430, accelDip: 900 }),
  }),
  behavior: Object.freeze({
    speedScale: 0.9,
    restBias: 0.9,
    exploreBias: 1.4,
    playBias: 0.55,
    cursorInterest: 0.9,
    jumpiness: 0.45,
    shyness: 0.5,
    signatures: Object.freeze(SIGNATURES.map((s) => Object.freeze(s))),
  }),
  reactions: Object.freeze({
    // Restrained: a note of it, a short acknowledgement, back to work.
    laser: Object.freeze({ clip: 'scan', emote: 'exclaim', sound: 'servo', durationMs: 4200, mood: 'curious' }),
    cursorNear: Object.freeze({ clip: 'scan', emote: 'question', durationMs: 2400, mood: 'curious' }),
    petted: Object.freeze({ clip: 'petted', emote: 'sparkle', sound: 'chime', mood: 'relaxed' }),
    held: Object.freeze({ clip: 'held', emote: 'question', sound: 'servo', mood: 'curious' }),
    startled: Object.freeze({ clip: 'startle', emote: 'exclaim', sound: 'servo', mood: 'confused' }),
  }),
  sound: Object.freeze({
    pitch: 0.85,
    voice: 'synthetic',
    gain: 0.7,
    cooldownMs: 3200,
    cues: Object.freeze({ voice: 'servo', happy: 'chime', startled: 'servo' }),
  }),
  memory: Object.freeze({ kinds: Object.freeze(['pet', 'nap', 'chase', 'inspect', 'startle', 'play', 'attention', 'greet', 'stay', 'called']) }),
  capabilities: Object.freeze({ climbsEdges: false, flies: true, passesThrough: false, squashes: false }),
});
