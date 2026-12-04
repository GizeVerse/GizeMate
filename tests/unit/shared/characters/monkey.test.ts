// Monkey module specifics: lively tuning, authored signatures drawn natively, reactions that resolve.
import { describe, expect, it } from 'vitest';
import { ANIM_CLIPS } from '../../../../src/shared/cat';
import { resolveForCharacter } from '../../../../src/core/behavior/character';
import { MONKEY_MODULE as M } from '../../../../src/shared/characters/monkey';
import { monkeyEn, monkeyTr } from '../../../../src/shared/i18n/characters/monkey';

describe('monkey module', () => {
  it('draws every clip: natively or through an alias onto a native clip', () => {
    for (const c of ANIM_CLIPS) expect(M.clips.includes(resolveForCharacter(M, c)), c).toBe(true);
    for (const c of ['stand', 'sit', 'loaf', 'sleep', 'wake', 'yawn', 'walk', 'run', 'jump', 'fall', 'land', 'startle', 'petted', 'held', 'hide', 'peek', 'climb', 'swing', 'scratch', 'dance', 'groom', 'pawAt', 'scan', 'stretch', 'meow', 'stalk', 'slink', 'sprint', 'pounce', 'slip', 'impact', 'landRecover', 'swat', 'hiss', 'grumpy', 'balance', 'edgeSit', 'tailChase', 'rollOver', 'confused'] as const) expect(M.clips, c).toContain(c);
  });

  it('keeps aliases only for the clips the simulation cannot emit for a walking monkey', () => {
    expect(Object.keys(M.clipAlias).sort()).toEqual(['appear', 'beam', 'bounce', 'float', 'squish', 'vanish']);
  });

  it('has 5+ signatures within the cooldown band, each drawn natively and sensible', () => {
    expect(M.behavior.signatures.length).toBeGreaterThanOrEqual(5);
    for (const s of M.behavior.signatures) {
      expect(M.clips, s.id).toContain(s.clip);
      for (const l of s.leadIn ?? []) expect(M.clips, `${s.id} leadIn`).toContain(l);
      expect(s.cooldownMs, s.id).toBeGreaterThanOrEqual(20_000);
      expect(s.cooldownMs, s.id).toBeLessThanOrEqual(300_000);
    }
    const ids = M.behavior.signatures.map((s) => s.id);
    for (const id of ['ledgeSwing', 'backflip', 'sillyDance', 'headScratch', 'peekaboo', 'cursorMimic']) expect(ids).toContain(id);
    expect(M.behavior.signatures.find((s) => s.id === 'ledgeSwing')?.requires?.needsLedge).toBe(true);
    expect(M.behavior.signatures.find((s) => s.id === 'cursorMimic')?.requires?.cursorNear).toBe(true);
  });

  it('reactions resolve to native clips and cover exactly the interaction stimuli', () => {
    expect(Object.keys(M.reactions).sort()).toEqual(['cursorNear', 'held', 'laser', 'petted', 'startled']);
    for (const r of Object.values(M.reactions)) expect(M.clips.includes(resolveForCharacter(M, r.clip))).toBe(true);
  });

  it('is lively, curious and cursor-loving', () => {
    expect(M.behavior.restBias).toBeLessThan(1);
    expect(M.behavior.exploreBias).toBeGreaterThan(1);
    expect(M.behavior.cursorInterest).toBeGreaterThan(1);
    expect(M.capabilities.climbsEdges).toBe(true);
    expect(M.locomotion).toBe('walk');
    expect(M.skins.length).toBeGreaterThanOrEqual(4);
    expect(M.sound.cooldownMs).toBeGreaterThanOrEqual(2000);
  });

  it('has matching English and Turkish copy keys, all non-empty', () => {
    expect(Object.keys(monkeyTr).sort()).toEqual(Object.keys(monkeyEn).sort());
    for (const v of [...Object.values(monkeyEn), ...Object.values(monkeyTr)]) expect(v.length).toBeGreaterThan(3);
  });
});
