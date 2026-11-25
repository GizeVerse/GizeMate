// Alien: a small grey-green visitor with an oversized head, almond eyes and two glowing antennae. It
// levitates a few DIP above the ground and glides instead of walking. Curious about everything and
// never quite sure what is normal here. Identity, tuning, signatures and reactions are data; the
// renderer lives in src/renderer/overlay/characters/alien/. It cannot climb (or jump up high): it
// opens portals with its device to get onto window tops and tab strips, and watches the pointer
// with its eyes and antennae (nothing new is observed or recorded) (movement).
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
  'float',
  'hop',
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
  'beam',
  'vanish',
  'appear',
  'dance',
  'squish',
  'confused',
  'shake',
  'rollOver',
  // Authored for the alien (they used to be aliases of beam, scan, startle, land and rollOver, or had no pose of their own).
  'meow',
  'pawAt',
  'swat',
  'hiss',
  'impact',
  'edgeSit',
  'tailChase',
];

/**
 * Clips drawn as the nearest native clip of the alien. walk/run/stalk/slink/sprint never reach the renderer from the
 * sim (the glide locomotion restyles every gait to float), and bounce, swing and climb are not emitted for it; what is
 * left are poses that genuinely suit a levitating visitor (a stretch is its recharge stretch, scratch tunes an antenna).
 */
const ALIASES: Readonly<Partial<Record<AnimClip, AnimClip>>> = {
  walk: 'float',
  run: 'float',
  stalk: 'float',
  slink: 'float',
  sprint: 'float',
  climb: 'float',
  bounce: 'hop',
  swing: 'held',
  pounce: 'jump',
  grumpy: 'annoyed',
  landRecover: 'shake',
  slip: 'startle',
  balance: 'stand',
  stretch: 'yawn',
  scratch: 'groom',
};

const MIN = 60_000;

const SIGNATURES: readonly SignatureAction[] = [
  {
    // A slow methodical sweep: a thin scan line passes the body while the head pans.
    id: 'scanSweep',
    clip: 'scan',
    weight: 1.1,
    cooldownMs: 50_000,
    durationMs: [4000, 7000],
    requires: { notWhileSleepy: true },
    traitBias: { curiosity: 0.6 },
    movement: 'none',
    emote: 'question',
    sound: 'bleep',
  },
  {
    // The antennae charge, then send a pulse of light rings.
    id: 'lightPulse',
    clip: 'beam',
    weight: 0.8,
    cooldownMs: 90_000,
    durationMs: [1400, 2200],
    requires: { notWhileSleepy: true, minEnergy: 0.25 },
    traitBias: { curiosity: 0.4, mischief: 0.4 },
    movement: 'none',
    emote: 'sparkle',
    sound: 'chime',
  },
  {
    // Dissolves into pixels, reappears elsewhere and looks around as if nothing was normal.
    id: 'teleportHop',
    clip: 'confused',
    weight: 0.7,
    cooldownMs: 2 * MIN,
    durationMs: [1400, 2400],
    requires: { notWhileSleepy: true },
    traitBias: { mischief: 0.6, energy: 0.3 },
    movement: 'teleport',
    emote: 'question',
    sound: 'bleep',
  },
  {
    // Strokes one antenna with a hand, tuning it, tips pulsing.
    id: 'antennaTune',
    clip: 'groom',
    weight: 1.2,
    cooldownMs: 45_000,
    durationMs: [2800, 4800],
    traitBias: { curiosity: 0.3 },
    movement: 'none',
    emote: 'note',
    sound: 'bleep',
  },
  {
    // A levitating barrel roll, for no reason at all.
    id: 'levitateSpin',
    clip: 'rollOver',
    weight: 0.7,
    cooldownMs: 75_000,
    durationMs: [2400, 3600],
    requires: { minEnergy: 0.35, notWhileSleepy: true },
    traitBias: { playfulness: 0.6, energy: 0.4 },
    movement: 'none',
    emote: 'sparkle',
    sound: 'whoo',
  },
  {
    // Drifts up to the cursor and studies it from close up.
    id: 'probeCursor',
    clip: 'scan',
    weight: 1,
    cooldownMs: 70_000,
    durationMs: [3500, 6000],
    requires: { notWhileSleepy: true },
    traitBias: { curiosity: 0.7, independence: -0.2 },
    movement: 'toward-cursor',
    emote: 'question',
    sound: 'bleep',
  },
  {
    // The robot dance: stiff snapping poses on the beat.
    id: 'robotDance',
    clip: 'dance',
    weight: 0.6,
    cooldownMs: 2 * MIN,
    durationMs: [4500, 7500],
    requires: { minEnergy: 0.4, moods: ['happy', 'excited', 'curious'], notWhileSleepy: true },
    traitBias: { playfulness: 0.5 },
    movement: 'none',
    emote: 'note',
    sound: 'chime',
  },
  {
    // The portal device: a way up onto a window or a tab strip, and a look around from up there.
    id: 'portalVisit',
    clip: 'scan',
    weight: 1.8,
    cooldownMs: 60_000,
    durationMs: [2000, 4000],
    requires: { notWhileSleepy: true },
    traitBias: { curiosity: 0.6 },
    movement: 'portal',
    emote: 'question',
    sound: 'bleep',
  },
  {
    // Low on battery: a long recharge stretch with the antennas dimming and flaring.
    id: 'recharge',
    clip: 'yawn',
    weight: 0.5,
    cooldownMs: 3 * MIN,
    durationMs: [1200, 1800],
    requires: { maxEnergy: 0.55 },
    movement: 'none',
    emote: 'sparkle',
  },
];

export const ALIEN_MODULE: CharacterModule = Object.freeze({
  id: 'alien',
  kind: 'fantasy',
  locomotion: 'glide',
  i18nPrefix: 'character.alien',
  body: Object.freeze({
    widthDip: 76,
    heightDip: 80,
    gaitScale: 1.1,
    hitFrontExtentDip: Object.freeze({ stand: 24, sit: 26, float: 34, hop: 28, jump: 30, fall: 28, scan: 28, beam: 28, dance: 30, peek: 28, startle: 30, petted: 28, held: 24, rollOver: 34, hide: 26, loaf: 44, sleep: 30, meow: 28, pawAt: 40, swat: 42, hiss: 34, impact: 36, edgeSit: 28, tailChase: 32 }),
  }),
  skins: Object.freeze(['green', 'blue', 'violet', 'silver']),
  clips: Object.freeze([...NATIVE_CLIPS]),
  clipAlias: Object.freeze({ ...ALIASES }),
  personality: Object.freeze({
    means: Object.freeze({ curiosity: 0.95, energy: 0.6, playfulness: 0.5, sociability: 0.4, mischief: 0.55, affection: 0.35, independence: 0.7 }),
    spread: 0.15,
  }),
  movement: Object.freeze({
    jump: Object.freeze({ upScale: 0.25 }),
    portal: Object.freeze({ openMs: 520, enterMs: 380, transitMs: 160, exitMs: 420 }),
    observes: true,
  }),
  behavior: Object.freeze({
    speedScale: 1.05,
    restBias: 0.8,
    exploreBias: 1.3,
    playBias: 1.05,
    cursorInterest: 1.6,
    jumpiness: 0.7,
    shyness: 0.75,
    signatures: Object.freeze(SIGNATURES.map((s) => Object.freeze(s))),
  }),
  reactions: Object.freeze({
    // The laser is the most fascinating thing there is: tracked, scanned, beamed back at.
    laser: Object.freeze({ clip: 'scan', emote: 'sparkle', sound: 'chime', durationMs: 6000, mood: 'excited' }),
    cursorNear: Object.freeze({ clip: 'scan', emote: 'question', sound: 'bleep', durationMs: 3000, mood: 'curious' }),
    petted: Object.freeze({ clip: 'petted', emote: 'heart', sound: 'chime', mood: 'happy' }),
    held: Object.freeze({ clip: 'held', emote: 'question', sound: 'bleep', mood: 'confused' }),
    startled: Object.freeze({ clip: 'startle', emote: 'exclaim', sound: 'bleep', mood: 'startled' }),
  }),
  sound: Object.freeze({
    pitch: 1.4,
    voice: 'synthetic',
    gain: 0.8,
    cooldownMs: 2500,
    cues: Object.freeze({ voice: 'bleep', happy: 'chime', startled: 'bleep', move: 'whoo' }),
  }),
  memory: Object.freeze({ kinds: 'all' }),
  capabilities: Object.freeze({ climbsEdges: false, flies: true, passesThrough: false, squashes: false }),
});
