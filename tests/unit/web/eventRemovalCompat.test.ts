// 1.7.0 removed the world-event system: what 1.6.0 stored in the browser (settings with the removed keys,
// the cat and the other companions with a `world` block) loads with everything else intact.
// MOCKED: localStorage is an in-memory map.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CAT_STORAGE_KEY, CHARACTERS_STORAGE_KEY, openWebStorage, SETTINGS_STORAGE_KEY, type StorageLike } from '../../../src/web/storage';
import type { Logger } from '../../../src/main/contracts';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const fixture = (name: string): Json => JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../fixtures/v1.6.0', name), 'utf8')) as Json;
const silent: Logger = { debug() {}, info() {}, warn() {}, error() {}, child: () => silent } as unknown as Logger;
const NOW = 1_789_000_000_000;

function withoutWorld(cat: Json): Json {
  const out = { ...cat };
  delete out.world;
  return out;
}

describe('1.6.0 browser storage in 1.7.0', () => {
  const cat = fixture('cat-state.json');
  const fox = fixture('character-fox.json').companion as Json;
  const data = new Map<string, string>([
    [CAT_STORAGE_KEY, JSON.stringify(cat)],
    [CHARACTERS_STORAGE_KEY, JSON.stringify({ schemaVersion: 1, characters: { fox } })],
    [SETTINGS_STORAGE_KEY, JSON.stringify(fixture('settings.json'))],
  ]);
  const memory: StorageLike = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };

  it('loads the cat and another companion with everything but `world`', () => {
    const store = openWebStorage(() => memory, silent);
    expect(store.loadCat(() => 0.5, NOW)).toEqual({ cat: withoutWorld(cat), source: 'stored' });
    expect(store.loadCat(() => 0.5, NOW, 'fox')).toEqual({ cat: withoutWorld(fox), source: 'stored' });
  });

  it('keeps the stored settings and writes them back without the removed keys', () => {
    const store = openWebStorage(() => memory, silent);
    const s = store.loadSettings();
    const old = fixture('settings.json');
    expect(s.general.catName).toBe(old.general.catName);
    expect(s.general.activeCharacter).toBe(old.general.activeCharacter);
    expect(s.general.language).toBe(old.general.language);
    expect(s.general.characterNames).toEqual(old.general.characterNames);
    expect(s.appearance).toEqual(old.appearance);
    expect(s.sound).toEqual({ enabled: true, volume: 0.75, cat: false });
    expect(s.companion).toEqual({ personality: 'shy', reducedMotion: true });
    expect(s.behavior.movementSpeed).toBe(old.behavior.movementSpeed);
    expect(s.behavior.disabledExtras).toEqual(old.behavior.disabledExtras);
    expect(s.interaction.patience).toBe(old.interaction.patience);
    expect(store.saveSettings(s)).toBe(true);
    const saved = JSON.parse(data.get(SETTINGS_STORAGE_KEY)!) as Json;
    expect(saved.sound).toEqual({ enabled: true, volume: 0.75, cat: false });
    expect(saved.companion).toEqual({ personality: 'shy', reducedMotion: true });
  });
});
