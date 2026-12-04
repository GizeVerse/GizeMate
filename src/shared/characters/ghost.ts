// Ghost: a soft, translucent sheet ghost that floats, bobs, slips through things, vanishes and
// reappears elsewhere. Playful, mischievous and curious, never scary: every trick is harmless.
// It flies freely anywhere in the work area, fades part way out, grows and shrinks, and puffs up
// into a harmless boo when it is irritated (movement).
// Its renderer lives in src/renderer/overlay/characters/ghost/; copy in src/shared/i18n/characters/ghost.ts.
import type { AnimClip } from '../cat';
import type { CharacterModule, ReactionSpec, SignatureAction } from './types';

const sig = (s: SignatureAction): SignatureAction => Object.freeze({ ...s, ...(s.requires ? { requires: Object.freeze({ ...s.requires }) } : {}), ...(s.traitBias ? { traitBias: Object.freeze({ ...s.traitBias }) } : {}) });
const rx = (r: ReactionSpec): ReactionSpec => Object.freeze({ ...r });

/** Clips the ghost renderer draws natively (every other clip resolves through clipAlias). */
const CLIPS: readonly AnimClip[] = [
  'stand', 'sit', 'loaf', 'sleep', 'wake', 'yawn', 'float', 'crouch', 'jump', 'fall', 'land', 'startle', 'petted', 'held', 'hide',
  'peek', 'vanish', 'appear', 'dance', 'scan', 'squish', 'beam', 'annoyed', 'confused', 'shake',
  // Authored for the ghost (they used to be aliases of wake, sit, confused, yawn, scan, startle, petted and land).
  'stretch', 'groom', 'scratch', 'meow', 'pawAt', 'swat', 'rollOver', 'tailChase', 'impact',
];

export const GHOST_MODULE: CharacterModule = Object.freeze({
  id: 'ghost',
  kind: 'fantasy',
  locomotion: 'float',
  i18nPrefix: 'character.ghost',
  body: Object.freeze({ widthDip: 64, heightDip: 84, gaitScale: 0.9, hitFrontExtentDip: Object.freeze({ crouch: 40, land: 42, impact: 60, pawAt: 60, swat: 60, rollOver: 60, tailChase: 56 }) }),
  skins: Object.freeze(['pale', 'mint', 'lavender', 'midnight', 'peach']),
  clips: Object.freeze(CLIPS),
  clipAlias: Object.freeze({
    // Gaits never reach the renderer from the sim: the 'float' locomotion restyles them to float (rate follows speed).
    walk: 'float', run: 'float', stalk: 'float', slink: 'float', sprint: 'float', climb: 'float', balance: 'float', hop: 'float', bounce: 'float',
    edgeSit: 'sit', pounce: 'jump', slip: 'startle', grumpy: 'annoyed', swing: 'held',
    // A defensive hiss is a harmless "boo": the sheet swells, mouth wide, a glow flare, then a giggle.
    hiss: 'beam',
    // Shaking itself off is how it recovers from a hard landing (wake drew a sleepy, dimmed sheet).
    landRecover: 'shake',
  } as const),
  personality: Object.freeze({
    means: Object.freeze({ curiosity: 0.7, energy: 0.55, playfulness: 0.8, sociability: 0.55, mischief: 0.9, affection: 0.5, independence: 0.6 }),
    spread: 0.15,
  }),
  movement: Object.freeze({
    flight: Object.freeze({ kind: 'hover', speedDip: 120, accelDip: 260 }),
    shape: Object.freeze({ alpha: Object.freeze([0.34, 1] as const), scale: Object.freeze([0.72, 1.32] as const), scare: 1.45 }),
  }),
  behavior: Object.freeze({
    speedScale: 1.05,
    restBias: 0.8,
    exploreBias: 1.25,
    playBias: 1.3,
    cursorInterest: 1.3,
    jumpiness: 0.7,
    shyness: 0.8,
    signatures: Object.freeze([
      // The highest-value trick: fade out in a swirl of sparkles, pop up somewhere else and look around.
      sig({ id: 'vanishAppear', clip: 'scan', weight: 3, cooldownMs: 40_000, durationMs: [1400, 2400], movement: 'teleport', emote: 'sparkle', sound: 'whoo', traitBias: { mischief: 0.6, playfulness: 0.3 } }),
      sig({ id: 'peekaboo', clip: 'peek', leadIn: ['hide'], weight: 2, cooldownMs: 60_000, durationMs: [3500, 6000], effect: 'fade', emote: 'sparkle', sound: 'chime', traitBias: { playfulness: 0.5, mischief: 0.3 } }),
      sig({ id: 'boo', clip: 'beam', weight: 1.6, cooldownMs: 90_000, durationMs: [1500, 1900], effect: 'grow', emote: 'exclaim', sound: 'whoo', traitBias: { mischief: 0.8 } }),
      // A swoop to somewhere else on the screen, high or low, sometimes two in a row.
      sig({ id: 'freeFlight', clip: 'float', weight: 1.3, cooldownMs: 45_000, durationMs: [700, 1800], movement: 'fly', requires: { notWhileSleepy: true }, traitBias: { energy: 0.4, curiosity: 0.3 } }),
      // Drifts over to hang in the air near the pointer and peer at it.
      sig({ id: 'driftByCursor', clip: 'peek', weight: 0.6, cooldownMs: 75_000, durationMs: [2000, 3600], movement: 'fly-cursor', emote: 'question', requires: { notWhileSleepy: true }, traitBias: { curiosity: 0.6 } }),
      // Puffs up big and round, then settles back.
      sig({ id: 'growBig', clip: 'dance', weight: 0.5, cooldownMs: 120_000, durationMs: [2200, 3400], effect: 'grow', emote: 'note', requires: { notWhileSleepy: true }, traitBias: { playfulness: 0.5 } }),
      // Shrinks down small and shy.
      sig({ id: 'shrinkSmall', clip: 'sit', weight: 0.5, cooldownMs: 120_000, durationMs: [2500, 4200], effect: 'shrink', emote: 'sparkle', requires: { notWhileSleepy: true }, traitBias: { independence: 0.4 } }),
      sig({ id: 'hauntDrift', clip: 'float', weight: 1.4, cooldownMs: 75_000, durationMs: [2500, 4000], movement: 'random-hop', emote: 'note', sound: 'whoo', requires: { notWhileSleepy: true }, traitBias: { energy: 0.4, independence: 0.3 } }),
      sig({ id: 'phaseThrough', clip: 'squish', weight: 1.3, cooldownMs: 75_000, durationMs: [700, 1200], movement: 'random-hop', emote: 'sparkle', sound: 'chime', requires: { notWhileSleepy: true }, traitBias: { curiosity: 0.5 } }),
      sig({ id: 'spinFloat', clip: 'dance', weight: 1.4, cooldownMs: 50_000, durationMs: [2500, 4000], emote: 'note', sound: 'chime', requires: { minEnergy: 0.3, notWhileSleepy: true }, traitBias: { playfulness: 0.6, energy: 0.3 } }),
      sig({ id: 'giggleFit', clip: 'shake', weight: 1, cooldownMs: 45_000, durationMs: [1100, 1800], emote: 'heart', sound: 'chime', traitBias: { affection: 0.4, playfulness: 0.3 } }),
      sig({ id: 'curiousScan', clip: 'scan', weight: 1.2, cooldownMs: 25_000, durationMs: [3000, 5000], emote: 'question', requires: { notWhileSleepy: true }, traitBias: { curiosity: 0.7 } }),
    ]),
  }),
  reactions: Object.freeze({
    petted: rx({ clip: 'petted', emote: 'heart', sound: 'chime', mood: 'happy' }),
    held: rx({ clip: 'held', emote: 'sparkle', mood: 'curious' }),
    startled: rx({ clip: 'startle', emote: 'exclaim', sound: 'whoo', mood: 'startled' }),
    cursorNear: rx({ clip: 'peek', emote: 'question', mood: 'curious' }),
    laser: rx({ clip: 'crouch', emote: 'note', sound: 'chime', mood: 'excited', durationMs: 2500 }),
  }),
  sound: Object.freeze({
    pitch: 0.8,
    voice: 'hollow',
    gain: 0.9,
    cooldownMs: 3000,
    cues: Object.freeze({ voice: 'whoo', happy: 'chime', startled: 'whoo', move: 'whoo' }),
  }),
  memory: Object.freeze({ kinds: Object.freeze(['pet', 'nap', 'inspect', 'startle', 'play', 'attention', 'greet', 'hide', 'chase', 'called']) }),
  capabilities: Object.freeze({ climbsEdges: false, flies: true, passesThrough: true, squashes: false }),
});
