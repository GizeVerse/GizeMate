// Rabbit: a round, plush, energetic hopper with big expressive ears. It hops instead of walking, startles
// at sudden things (freeze, thump, bolt) and recovers fast, and needs a calm moment before it trusts a
// surprise. Everything the shared engine needs to know lives here; the drawing is in
// src/renderer/overlay/characters/rabbit/ (the native clip list below is exactly what it draws).
// Every hop has its own height and length, jumps vary just as much, it noses from spot to spot, and
// after being petted it hops closer and flops down beside the hand (movement).
import type { CharacterModule } from './types';

export const RABBIT_MODULE: CharacterModule = Object.freeze({
  id: 'rabbit',
  kind: 'animal',
  locomotion: 'hop',
  i18nPrefix: 'character.rabbit',
  body: Object.freeze({
    widthDip: 66,
    heightDip: 68,
    gaitScale: 1,
    hitFrontExtentDip: Object.freeze({ crouch: 38, land: 38, pawAt: 38, wake: 44, stretch: 44, bounce: 46, jump: 42, hop: 42, startle: 40, scratch: 36 }),
  }),
  skins: Object.freeze(['white', 'brown', 'gray', 'spotted']),
  // Native clips: the whole rest and play vocabulary, the stomp/puff/sulk/balance/dangle/spin/flop/splat/scramble/squeak
  // gestures, the pounce leap and the burrow vanish/appear. Gaits (walk, run, sprint, stalk, slink) are the 'hop' clip: the
  // sim restyles every gait to it and the pace shows in the speed (creep, hop, long leaps).
  clips: Object.freeze([
    'stand', 'sit', 'loaf', 'sleep', 'wake', 'yawn', 'crouch', 'jump', 'fall', 'land', 'startle', 'annoyed', 'petted', 'groom', 'pawAt', 'held',
    'hide', 'peek', 'scratch', 'shake', 'confused', 'hop', 'bounce', 'dance', 'scan', 'squish', 'stretch',
    'pounce', 'swat', 'hiss', 'grumpy', 'balance', 'edgeSit', 'tailChase', 'rollOver', 'impact', 'slip', 'meow', 'vanish', 'appear',
  ] as const),
  // Kept aliases, each a pose that suits a rabbit (never emitted for it, or the same motion):
  // walk/run/sprint/stalk/slink: the hop clip itself (speed shapes it); landRecover: shaking it off is what a rabbit does after
  // a hard landing; climb: never emitted (no wall climbing, climbsEdges false); float: unused by a hopper; swing: hangs by the
  // scruff like held; beam: unused, the upright periscope with antenna ears is the nearest pose.
  clipAlias: Object.freeze({
    walk: 'hop',
    run: 'hop',
    sprint: 'hop',
    stalk: 'hop',
    slink: 'hop',
    landRecover: 'shake',
    climb: 'stand',
    float: 'bounce',
    swing: 'held',
    beam: 'scan',
  } as const),
  personality: Object.freeze({
    means: Object.freeze({ curiosity: 0.55, energy: 0.78, playfulness: 0.68, sociability: 0.72, mischief: 0.22, affection: 0.78, independence: 0.28 }),
    spread: 0.15,
  }),
  movement: Object.freeze({
    jump: Object.freeze({ upScale: 1.1, clearance: Object.freeze([0.7, 2.2] as const) }),
    agility: 1.35,
    hops: Object.freeze({ heightDip: Object.freeze([5, 34] as const), lengthDip: Object.freeze([26, 74] as const) }),
    nuzzles: true,
  }),
  behavior: Object.freeze({
    speedScale: 1.15,
    restBias: 0.9,
    exploreBias: 1.2,
    playBias: 1.25,
    cursorInterest: 1.1,
    jumpiness: 1.3,
    shyness: 1.45,
    signatures: Object.freeze([
      // The joyful leap with a twist, out of nowhere when the mood is right.
      Object.freeze({
        id: 'binky',
        clip: 'bounce',
        leadIn: Object.freeze(['crouch'] as const),
        weight: 1.3,
        cooldownMs: 90_000,
        durationMs: Object.freeze([1500, 3000] as const),
        requires: Object.freeze({ minEnergy: 0.35, notWhileSleepy: true }),
        traitBias: Object.freeze({ playfulness: 0.8, energy: 0.6 }),
        movement: 'none',
        emote: 'sparkle',
        sound: 'trill',
      }),
      // Stand tall on the hind feet and look around, ears up like antennae.
      Object.freeze({
        id: 'periscope',
        clip: 'scan',
        weight: 1.4,
        cooldownMs: 60_000,
        durationMs: Object.freeze([3500, 7000] as const),
        requires: Object.freeze({ notWhileSleepy: true }),
        traitBias: Object.freeze({ curiosity: 0.8 }),
        movement: 'none',
        emote: 'question',
      }),
      // Pull an ear down and wash it with both forepaws.
      Object.freeze({
        id: 'earWash',
        clip: 'groom',
        leadIn: Object.freeze(['sit'] as const),
        weight: 1.1,
        cooldownMs: 80_000,
        durationMs: Object.freeze([5000, 9000] as const),
        traitBias: Object.freeze({ independence: 0.3 }),
        movement: 'none',
      }),
      // Thump a hind foot: a warning to the world.
      Object.freeze({
        id: 'footThump',
        clip: 'annoyed',
        weight: 0.8,
        cooldownMs: 150_000,
        durationMs: Object.freeze([2200, 4000] as const),
        requires: Object.freeze({ moods: Object.freeze(['curious', 'startled', 'confused'] as const) }),
        traitBias: Object.freeze({ independence: 0.5, mischief: 0.4 }),
        movement: 'none',
        emote: 'exclaim',
        sound: 'thud',
      }),
      // Nibble something, forepaws holding it, nose busy.
      Object.freeze({
        id: 'nibble',
        clip: 'pawAt',
        leadIn: Object.freeze(['sit'] as const),
        weight: 1.1,
        cooldownMs: 70_000,
        durationMs: Object.freeze([4500, 8000] as const),
        requires: Object.freeze({ moods: Object.freeze(['relaxed', 'happy', 'curious'] as const) }),
        traitBias: Object.freeze({ affection: 0.2 }),
        movement: 'none',
        emote: 'note',
      }),
      // Hop in circles, the zoomies.
      Object.freeze({
        id: 'zoomies',
        clip: 'dance',
        leadIn: Object.freeze(['crouch'] as const),
        weight: 0.9,
        cooldownMs: 180_000,
        durationMs: Object.freeze([3000, 5000] as const),
        requires: Object.freeze({ minEnergy: 0.5, notWhileSleepy: true, moods: Object.freeze(['happy', 'excited'] as const) }),
        traitBias: Object.freeze({ energy: 0.9, playfulness: 0.8 }),
        movement: 'random-hop',
        emote: 'sparkle',
        sound: 'boing',
      }),
      // Dive into a burrow and pop up somewhere else, looking around: rare, and never with reduced motion (the engine swaps).
      Object.freeze({
        id: 'burrow',
        clip: 'scan',
        weight: 0.5,
        cooldownMs: 240_000,
        durationMs: Object.freeze([1800, 3000] as const),
        requires: Object.freeze({ notWhileSleepy: true }),
        traitBias: Object.freeze({ playfulness: 0.5, mischief: 0.4 }),
        movement: 'teleport',
        emote: 'question',
      }),
      // Nose down from spot to spot, sniffing at each one.
      Object.freeze({
        id: 'sniffAbout',
        clip: 'scan',
        weight: 1.6,
        cooldownMs: 45_000,
        durationMs: Object.freeze([1500, 2800] as const),
        requires: Object.freeze({ notWhileSleepy: true }),
        traitBias: Object.freeze({ curiosity: 0.7 }),
        movement: 'sniff',
        emote: 'question',
      }),
      // Up! One, two or three leaps, each its own height.
      Object.freeze({
        id: 'highJumps',
        clip: 'dance',
        weight: 1,
        cooldownMs: 90_000,
        durationMs: Object.freeze([900, 1600] as const),
        requires: Object.freeze({ minEnergy: 0.35, notWhileSleepy: true }),
        traitBias: Object.freeze({ energy: 0.7, playfulness: 0.5 }),
        movement: 'big-jump',
        emote: 'sparkle',
        sound: 'boing',
      }),
      // Duck low and peek out again.
      Object.freeze({
        id: 'peekaboo',
        clip: 'peek',
        weight: 0.7,
        cooldownMs: 120_000,
        durationMs: Object.freeze([4000, 7000] as const),
        traitBias: Object.freeze({ playfulness: 0.5 }),
        movement: 'none',
        emote: 'heart',
      }),
    ]),
  }),
  reactions: Object.freeze({
    petted: Object.freeze({ clip: 'petted', emote: 'heart', sound: 'trill', mood: 'happy' }),
    held: Object.freeze({ clip: 'held', emote: 'exclaim', sound: 'squeak', mood: 'scared' }),
    startled: Object.freeze({ clip: 'startle', emote: 'exclaim', sound: 'thud', mood: 'startled' }),
    cursorNear: Object.freeze({ clip: 'scan', emote: 'question', mood: 'curious', durationMs: 2000 }),
    laser: Object.freeze({ clip: 'hop', emote: 'exclaim', sound: 'chirp', mood: 'excited', durationMs: 2600 }),
  }),
  sound: Object.freeze({
    pitch: 1.3,
    voice: 'soft',
    gain: 0.6,
    cooldownMs: 2500,
    cues: Object.freeze({ voice: 'squeak', happy: 'trill', startled: 'thud' }),
  }),
  memory: Object.freeze({ kinds: Object.freeze(['pet', 'nap', 'chase', 'inspect', 'startle', 'play', 'attention', 'greet', 'hide', 'called'] as const) }),
  capabilities: Object.freeze({ climbsEdges: false, flies: false, passesThrough: false, squashes: true }),
});
