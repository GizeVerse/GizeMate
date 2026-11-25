// Module specifics of the robot: movement, clips, signatures, reactions, palettes, its own voice, copy,
// and that the settings and the per-character store accept it like any other character.
import { describe, expect, it } from 'vitest';
import { ANIM_CLIPS, SOUND_CUES, type AnimClip } from '../../../../src/shared/cat';
import { MOODS } from '../../../../src/shared/companion';
import { resolveForCharacter, locomotionClip } from '../../../../src/core/behavior/character';
import { ROBOT_PALETTES } from '../../../../src/renderer/overlay/characters/robot/palettes';
import { ROBOT_MODULE } from '../../../../src/shared/characters/robot';
import { CHARACTERS, characterOrDefault, getCharacter } from '../../../../src/shared/characters/registry';
import { robotEn, robotTr } from '../../../../src/shared/i18n/characters/robot';
import { SettingsSchema } from '../../../../src/shared/settings';
import { activeCharacterOf, appearanceFor, characterDisplayName } from '../../../../src/main/characterIdentity';
import { characterStatePath } from '../../../../src/main/store/characterStore';
import { characterCard } from '../../../../src/renderer/settings/charactersView';

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe('robot module', () => {
  it('walks, flies on rocket boosters, barely jumps and cannot climb', () => {
    expect(ROBOT_MODULE.locomotion).toBe('walk');
    expect(locomotionClip(ROBOT_MODULE, 'walk')).toBe('walk');
    expect(ROBOT_MODULE.movement?.flight?.kind).toBe('rocket');
    expect(ROBOT_MODULE.movement?.jump?.upScale).toBeLessThan(0.5);
    expect(ROBOT_MODULE.movement?.hang).toBeUndefined();
    expect(ROBOT_MODULE.movement?.portal).toBeUndefined();
    expect(ROBOT_MODULE.capabilities).toEqual({ climbsEdges: false, flies: true, passesThrough: false, squashes: false });
    expect(ROBOT_MODULE.behavior.signatures.some((s) => s.movement === 'rocket')).toBe(true);
    expect(ROBOT_MODULE.behavior.signatures.some((s) => s.movement === 'patrol')).toBe(true);
  });

  it('draws its essential clips natively and covers the whole vocabulary through aliases', () => {
    for (const c of ['stand', 'sit', 'loaf', 'sleep', 'wake', 'walk', 'run', 'crouch', 'jump', 'fall', 'land', 'impact', 'scan', 'beam', 'petted', 'held', 'startle'] as AnimClip[]) expect(ROBOT_MODULE.clips, c).toContain(c);
    for (const c of ANIM_CLIPS) {
      expect(ROBOT_MODULE.clips, c).toContain(resolveForCharacter(ROBOT_MODULE, c));
      if (!ROBOT_MODULE.clips.includes(c)) expect(ROBOT_MODULE.clipAlias[c], `${c} has an explicit alias`).toBeDefined();
    }
  });

  it('has five or more signature actions with natively drawn clips and sane timing', () => {
    const sigs = ROBOT_MODULE.behavior.signatures;
    expect(sigs.length).toBeGreaterThanOrEqual(5);
    for (const s of sigs) {
      expect(ROBOT_MODULE.clips, s.id).toContain(s.clip);
      expect(s.cooldownMs, s.id).toBeGreaterThanOrEqual(20_000);
      expect(s.cooldownMs, s.id).toBeLessThanOrEqual(5 * 60_000);
      expect(s.weight).toBeLessThanOrEqual(2);
    }
  });

  it('answers every stimulus, in a restrained way', () => {
    const r = ROBOT_MODULE.reactions;
    expect(Object.keys(r).sort()).toEqual(['cursorNear', 'held', 'laser', 'petted', 'startled']);
    for (const [k, spec] of Object.entries(r)) {
      expect(ROBOT_MODULE.clips, k).toContain(spec.clip);
      expect(MOODS).toContain(spec.mood);
      expect(['curious', 'relaxed', 'confused']).toContain(spec.mood);
      expect(spec.emote).not.toBe('heart');
    }
  });

  it('is a calm, orderly personality unlike any other character', () => {
    const m = ROBOT_MODULE.personality.means;
    expect(m.mischief).toBeLessThan(0.3);
    expect(m.playfulness).toBeLessThan(0.5);
    for (const other of CHARACTERS) if (other.id !== 'robot') expect(JSON.stringify(other.personality.means)).not.toBe(JSON.stringify(m));
    expect(ROBOT_MODULE.behavior.jumpiness).toBeLessThan(1);
    expect(ROBOT_MODULE.behavior.exploreBias).toBeGreaterThan(1);
  });

  it('has its own voice cue that no other character uses', () => {
    expect(SOUND_CUES).toContain('servo');
    expect(ROBOT_MODULE.sound.cues.voice).toBe('servo');
    for (const c of CHARACTERS) {
      if (c.id === 'robot') continue;
      const used = [...Object.values(c.sound.cues), ...c.behavior.signatures.map((s) => s.sound), ...Object.values(c.reactions).map((x) => x?.sound)];
      expect(used, c.id).not.toContain('servo');
    }
  });

  it('offers four readable palettes: dark outline on light desktops, light body and screen lights on dark ones', () => {
    expect(ROBOT_MODULE.skins).toEqual(Object.keys(ROBOT_PALETTES));
    for (const id of ROBOT_MODULE.skins) {
      const p = ROBOT_PALETTES[id]!;
      expect(contrast(p.outline, '#eef1f6'), `${id} outline on light`).toBeGreaterThan(7);
      expect(contrast(p.body, '#1b2230'), `${id} body on dark`).toBeGreaterThan(5);
      expect(contrast(p.led, p.screen), `${id} lights on the screen`).toBeGreaterThan(7);
      expect(contrast(p.outline, p.body), `${id} outline against body`).toBeGreaterThan(5);
    }
    expect(new Set(ROBOT_MODULE.skins.map((s) => ROBOT_PALETTES[s]!.body)).size).toBe(4);
  });

  it('has English and Turkish copy for every key, named Robot in both', () => {
    expect(Object.keys(robotTr).sort()).toEqual(Object.keys(robotEn).sort());
    expect(robotEn.name).toBe('Robot');
    expect(robotTr.name).toBe('Robot');
    for (const v of [...Object.values(robotEn), ...Object.values(robotTr)]) {
      expect(v.length).toBeGreaterThan(2);
      expect(v).not.toMatch(/desktop cat|gizecat|gizemate/i);
    }
    expect(characterCard('robot', 'en').abilities).toEqual(['Flies on rocket boosters']);
  });

  it('is selectable, nameable and keeps its own palette and state file; unknown ids stay the cat', () => {
    const s = SettingsSchema.parse({ general: { activeCharacter: 'robot', characterNames: { robot: 'Bip' } }, appearance: { characterSkins: { robot: 'coral' } } });
    expect(activeCharacterOf(s)).toBe('robot');
    expect(characterDisplayName(s, 'robot', 'tr')).toBe('Bip');
    expect(characterDisplayName(SettingsSchema.parse({}), 'robot', 'tr')).toBe('Robot');
    expect(appearanceFor(s, 'robot').skin).toBe('coral');
    expect(characterStatePath('C:/data', 'robot').replace(/\\/g, '/')).toBe('C:/data/characters/robot.json');
    expect(SettingsSchema.parse({ general: { activeCharacter: 'toaster' } }).general.activeCharacter).toBe('cat');
    expect(characterOrDefault('toaster')).toBe('cat');
    expect(getCharacter('robot')).toBe(ROBOT_MODULE);
    // A settings file from before the robot existed loads unchanged.
    const old = SettingsSchema.parse({ general: { activeCharacter: 'alien', characterNames: { alien: 'Zed' } } });
    expect(old.general.activeCharacter).toBe('alien');
    expect(old.general.characterNames).toEqual({ alien: 'Zed' });
  });
});
