// The Living Companion user settings: the `companion` section and the companion sound switch (defaults,
// canonical round trip through applySettingsPatch, tolerant loading, the privacy lines untouched).
import { describe, expect, it } from 'vitest';
import { PERSONALITY_IDS } from '../../../src/shared/companion';
import { applySettingsPatch, defaultSettings, migrateSettings, SETTINGS_SCHEMA_VERSION, type Settings } from '../../../src/shared/settings';

function patched(cur: Settings, patch: unknown): Settings {
  const r = applySettingsPatch(cur, patch);
  if (!r.ok) throw new Error(r.error);
  return r.settings;
}

describe('companion defaults', () => {
  it('start as auto personality with motion normal', () => {
    expect(defaultSettings().companion).toEqual({ personality: 'auto', reducedMotion: false });
  });

  it('sound stays off by default and the companion sounds are on (they only matter while sound is on)', () => {
    const s = defaultSettings();
    expect(s.sound).toEqual({ enabled: false, volume: 0.4, cat: true });
  });

  it('does not bump the settings schema version and leaves the privacy defaults alone', () => {
    const s = defaultSettings();
    expect(SETTINGS_SCHEMA_VERSION).toBe(3);
    expect(s.perception.visualMode).toBe('off');
    expect(s.perception.consentAt).toBeNull();
    expect(s.ai.allowCloud).toBe(false);
  });

  it('an older settings file (no companion, no sound switch) loads with the defaults and every other value kept', () => {
    const file = JSON.parse(JSON.stringify(defaultSettings())) as Record<string, Record<string, unknown>>;
    delete file.companion;
    delete file.sound!.cat;
    file.general!.catName = 'Pamuk';
    file.sound!.enabled = true;
    const s = migrateSettings(file);
    expect(s.companion).toEqual(defaultSettings().companion);
    expect(s.sound).toEqual({ enabled: true, volume: 0.4, cat: true });
    expect(s.general.catName).toBe('Pamuk');
  });
});

describe('companion patches', () => {
  it('accepts every personality and refuses anything else', () => {
    for (const id of [...PERSONALITY_IDS, 'auto'] as const) expect(patched(defaultSettings(), { companion: { personality: id } }).companion.personality).toBe(id);
    expect(applySettingsPatch(defaultSettings(), { companion: { personality: 'grumpy' } }).ok).toBe(false);
    expect(applySettingsPatch(defaultSettings(), { companion: { personality: 3 } }).ok).toBe(false);
  });

  it('refuses wrong types and unknown leaves, the removed 1.6.0 ones included (every patched leaf must survive unchanged)', () => {
    const cur = defaultSettings();
    for (const bad of [{ reducedMotion: 'true' }, { notALeaf: 1 }, { events: { enabled: false } }, { journal: { enabled: false } }]) {
      expect(applySettingsPatch(cur, { companion: bad }).ok, JSON.stringify(bad)).toBe(false);
    }
    expect(applySettingsPatch(cur, { sound: { cat: 'yes' } }).ok).toBe(false);
    expect(applySettingsPatch(cur, { sound: { world: false } }).ok).toBe(false);
    expect(patched(cur, { sound: { cat: false } }).sound.cat).toBe(false);
  });

  it('a patch to another section never touches the companion choices', () => {
    const cur = patched(defaultSettings(), { companion: { personality: 'shy', reducedMotion: true } });
    const next = patched(cur, { appearance: { size: 1.2 } });
    expect(next.companion).toEqual(cur.companion);
  });

  it('round-trips through JSON and migrateSettings unchanged', () => {
    const s = patched(defaultSettings(), { companion: { personality: 'mischievous', reducedMotion: true }, sound: { enabled: true, cat: false } });
    expect(migrateSettings(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
});

describe('companion loading is tolerant', () => {
  const load = (companion: unknown): Settings => migrateSettings({ ...JSON.parse(JSON.stringify(defaultSettings())), companion });

  it('degrades field by field: a bad leaf falls back, its siblings survive', () => {
    const s = load({ personality: 'grumpy', reducedMotion: true });
    expect(s.companion.personality).toBe('auto');
    expect(s.companion.reducedMotion).toBe(true);
  });

  it('survives garbage sections and strips the removed keys', () => {
    for (const bad of ['x', 3, null, [], { events: 'x', journal: [] }]) expect(load(bad).companion).toEqual(defaultSettings().companion);
    expect(load({ personality: 'lazy', events: { enabled: false }, journal: { enabled: false } }).companion).toEqual({ personality: 'lazy', reducedMotion: false });
  });
});
