// 1.7.0 removed the world-event system. Data written by 1.6.0 (tests/fixtures/v1.6.0: settings.json with
// sound.world, companion.events and companion.journal; cat-state.json and a per-character file with a
// `world` block; an exported profile) must keep loading with everything else intact, and the next save
// writes it without the removed keys. Real files through the real stores, in a temporary directory.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrateCatState } from '../../../src/core/behavior';
import { createCatStore, type CatStore } from '../../../src/main/store/catStore';
import { characterStatePath, createCharacterStores } from '../../../src/main/store/characterStore';
import { createJsonStore } from '../../../src/main/store/jsonStore';
import { createSettingsStore } from '../../../src/main/store/settingsStore';
import { PersistedCatSchema } from '../../../src/shared/catState';
import { applyProfile, parseProfile, PROFILE_FORMAT } from '../../../src/shared/profileTransfer';
import { applySettingsPatch, defaultSettings, migrateSettings, SETTINGS_SCHEMA_VERSION } from '../../../src/shared/settings';
import { memoryLogger, removeDir, tempDir } from './helpers';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const fixtureText = (name: string): string => fs.readFileSync(path.resolve(__dirname, '../../fixtures/v1.6.0', name), 'utf8');
const fixture = (name: string): Json => JSON.parse(fixtureText(name)) as Json;
const readJson = (file: string): Json => JSON.parse(fs.readFileSync(file, 'utf8')) as Json;
/** After every time in the fixtures, so nothing is capped as "from the future". */
const NOW = 1_789_000_000_000;

/** The 1.6.0 settings without exactly the three removed keys. */
function expectedSettings(): Json {
  const s = fixture('settings.json');
  delete s.sound.world;
  delete s.companion.events;
  delete s.companion.journal;
  return s;
}

/** A 1.6.0 cat without exactly its `world` block. */
function withoutWorld(cat: Json): Json {
  const out = { ...cat };
  delete out.world;
  return out;
}

describe('1.6.0 data in 1.7.0', () => {
  let dir: string;
  beforeEach(() => {
    dir = tempDir();
  });
  afterEach(() => removeDir(dir));

  it('the fixtures really carry the removed blocks', () => {
    expect(fixture('settings.json').sound.world).toBe(false);
    expect(fixture('settings.json').companion.events.disabled).toHaveLength(2);
    expect(fixture('settings.json').companion.journal).toEqual({ enabled: false });
    expect(fixture('cat-state.json').world.journal).toHaveLength(1);
    expect(fixture('character-fox.json').companion.world.events).toHaveLength(1);
    expect(fixture('profile.json').preferences.companion.events).toBeDefined();
  });

  it('settings.json loads with every other value kept, and a save drops only the removed keys', () => {
    expect(migrateSettings(fixture('settings.json'))).toEqual(expectedSettings());
    expect(SETTINGS_SCHEMA_VERSION).toBe(3);

    const file = path.join(dir, 'settings.json');
    fs.writeFileSync(file, fixtureText('settings.json'));
    const logger = memoryLogger();
    const store = createSettingsStore({ store: createJsonStore({ filePath: file, logger }), logger });
    expect(store.load().status).toBe('ok');
    expect(store.get()).toEqual(expectedSettings());
    expect(store.patch({ appearance: { size: 1.5 } }).ok).toBe(true);
    store.flushSync();
    store.dispose();
    const saved = readJson(file);
    const want = expectedSettings();
    want.appearance.size = 1.5;
    expect(saved).toEqual(want);
    expect(fs.readdirSync(dir).filter((f) => /corrupt|invalid|quarantine/i.test(f))).toEqual([]);
  });

  it('a renderer patch with a removed key is refused and changes nothing', () => {
    const s = migrateSettings(fixture('settings.json'));
    for (const patch of [{ sound: { world: true } }, { companion: { events: { enabled: true } } }, { companion: { journal: { enabled: true } } }]) {
      expect(applySettingsPatch(s, patch).ok, JSON.stringify(patch)).toBe(false);
    }
    expect(s).toEqual(expectedSettings());
  });

  it('cat-state.json loads as the same cat with everything but `world`, and saves that way', async () => {
    const file = path.join(dir, 'cat-state.json');
    fs.writeFileSync(file, fixtureText('cat-state.json'));
    const logger = memoryLogger();
    const store = createCatStore({ store: createJsonStore({ filePath: file, logger }), migrate: migrateCatState, random: () => 0.5, wallClock: () => NOW, logger });
    const load = store.load();
    expect(load).toMatchObject({ recovered: false, source: 'file' });
    expect(load.cat).toEqual(withoutWorld(fixture('cat-state.json')));
    store.attach(() => load.cat);
    expect(await store.save()).toBe(true);
    store.dispose();
    expect(readJson(file)).toEqual(withoutWorld(fixture('cat-state.json')));
  });

  it('a per-character file keeps its envelope and its companion, without `world`', async () => {
    const file = characterStatePath(dir, 'fox');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, fixtureText('character-fox.json'));
    const logger = memoryLogger();
    const stores = createCharacterStores({ userData: dir, catStore: {} as CatStore, logger, random: () => 0.5, wallClock: () => NOW });
    const store = stores.forCharacter('fox');
    const load = store.load();
    expect(load).toMatchObject({ recovered: false, source: 'file' });
    const want = withoutWorld(fixture('character-fox.json').companion as Json);
    expect(load.cat).toEqual(want);
    store.attach(() => load.cat);
    expect(await store.save()).toBe(true);
    stores.dispose();
    expect(readJson(file)).toEqual({ schemaVersion: 1, character: 'fox', savedAt: NOW, companion: want });
    // No other companion's file appeared or was touched.
    expect(fs.existsSync(path.join(dir, 'cat-state.json'))).toBe(false);
  });

  it('a 1.6.0 profile imports: nothing skipped, every other value applied', () => {
    expect(PROFILE_FORMAT).toEqual({ major: 1, minor: 1 });
    const parsed = parseProfile(fixtureText('profile.json'));
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.skipped).toEqual([]);
    expect(parsed.newerMinor).toBe(false);
    const file = fixture('profile.json');
    delete file.preferences.sound.world;
    delete file.preferences.companion.events;
    delete file.preferences.companion.journal;
    expect(parsed.profile).toEqual(file);

    const local = PersistedCatSchema.parse({ schemaVersion: 1, catId: 'cat-ffffffffffffffff', bornAt: 1000, savedAt: 2000 });
    const r = applyProfile(parsed.profile, { cat: true, appearance: true, preferences: true, memory: true }, defaultSettings(), local, { now: NOW });
    if (!r.ok) throw new Error(r.reason);
    expect(r.settings.general.catName).toBe('Pamuk');
    expect(r.settings.appearance).toMatchObject(file.appearance as Json);
    expect(r.settings.behavior).toMatchObject(file.preferences.behavior as Json);
    expect(r.settings.interaction).toMatchObject(file.preferences.interaction as Json);
    expect(r.settings.sound).toEqual(file.preferences.sound);
    expect(r.settings.companion).toEqual(file.preferences.companion);
    expect(r.catState.catId).toBe(file.cat.catId);
    expect(r.catState.bornAt).toBe(file.cat.bornAt);
    expect(r.catState.traits).toEqual(file.cat.traits);
    expect(r.catState.memory.counters).toEqual(file.memory.counters);
    expect(r.catState.memory.preferences).toEqual(file.memory.learned);
    expect(r.catState.stats.bond).toBe(file.memory.bond);
    expect('world' in r.catState).toBe(false);
  });
});
