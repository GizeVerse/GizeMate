// Living Companion settings window (DOM-free): the page registry, the live-status sentences, the store
// for a companion leaf, and the wording that must agree with the personality tables.
import { describe, expect, it } from 'vitest';
import { PERSONALITY_PROFILES } from '../../../../src/core/behavior/personalityProfiles';
import { MOODS, PERSONALITY_IDS } from '../../../../src/shared/companion';
import type { CompanionStatus, SettingsViewState } from '../../../../src/shared/ipc';
import { SETTINGS_ACTIONS } from '../../../../src/shared/ipc';
import { PERSONALITY_TEXT } from '../../../../src/shared/personalityText';
import { applySettingsPatch, defaultSettings, type PatchResult, type SettingsPatch } from '../../../../src/shared/settings';
import { CUSTOMIZE_TABS, isPageId, isTabOf, LEGACY_PAGE_IDS, LEGACY_ROUTES, NAV_PAGE_IDS, PAGE_IDS, parseRoute, routeHash, SETTINGS_TABS } from '../../../../src/renderer/settings/catalog';
import { COMPANION_FIELD_IDS, moodLabel, personalityLine } from '../../../../src/renderer/settings/companionView';
import { SettingsStore, type FieldBinding, type Timers } from '../../../../src/renderer/settings/store';
import { S } from '../../../../src/renderer/settings/strings';
import { previewView } from './preview/fixture';

const NOW = Date.UTC(2026, 10, 11, 12, 0, 0);

const status = (over: Partial<CompanionStatus> = {}): CompanionStatus => ({
  mood: 'happy',
  activity: 'walking',
  personality: 'calm',
  personalityIsAuto: false,
  laserActive: false,
  ...over,
});

describe('page registry', () => {
  it('has the four areas (Home first) plus the first-run page, each with a nav label and a hash target', () => {
    expect([...PAGE_IDS]).toEqual(['welcome', 'home', 'characters', 'customize', 'settings']);
    expect([...NAV_PAGE_IDS]).toEqual(['home', 'characters', 'customize', 'settings']);
    for (const id of PAGE_IDS) {
      expect(isPageId(id)).toBe(true);
      expect(S.nav[id].length).toBeGreaterThan(0);
      expect(parseRoute(`#${id}`)).toEqual({ page: id });
    }
    expect(new Set(PAGE_IDS).size).toBe(PAGE_IDS.length);
    // S.nav names every area and every earlier page id (they still label the re-homed views).
    expect(Object.keys(S.nav).sort()).toEqual([...new Set([...PAGE_IDS, ...LEGACY_PAGE_IDS])].sort());
    expect(S.nav.accessibility).toBe('Accessibility');
  });

  it('every earlier page id still opens its content: it routes to an area and a real tab', () => {
    for (const old of LEGACY_PAGE_IDS) {
      const route = LEGACY_ROUTES[old];
      expect(PAGE_IDS).toContain(route.page);
      if (route.tab !== undefined) expect(isTabOf(route.page, route.tab), old).toBe(true);
      expect(parseRoute(`#${old}`), old).toEqual(route);
    }
    // Where the pages went.
    expect(LEGACY_ROUTES.companion).toEqual({ page: 'home' });
    expect(LEGACY_ROUTES.appearance).toEqual({ page: 'customize', tab: 'appearance' });
    expect(LEGACY_ROUTES.ai).toEqual({ page: 'settings', tab: 'privacy' });
    expect(LEGACY_ROUTES.diagnostics).toEqual({ page: 'settings', tab: 'advanced' });
  });

  it('parses and prints routes; an unknown tab keeps the area, an unknown id is nothing', () => {
    expect(parseRoute('#settings/privacy')).toEqual({ page: 'settings', tab: 'privacy' });
    expect(parseRoute('#customize/nope')).toEqual({ page: 'customize' });
    expect(parseRoute('#home/appearance')).toEqual({ page: 'home' });
    expect(parseRoute('#nope')).toBeNull();
    expect(parseRoute('')).toBeNull();
    expect(routeHash({ page: 'settings', tab: 'about' })).toBe('#settings/about');
    expect(routeHash({ page: 'home' })).toBe('#home');
  });

  it('every tab has a label in both languages', () => {
    for (const tab of CUSTOMIZE_TABS) expect(S.ui.tabs.customize[tab].length).toBeGreaterThan(0);
    for (const tab of SETTINGS_TABS) expect(S.ui.tabs.settings[tab].length).toBeGreaterThan(0);
    // Advanced and About come last: ordinary users meet the everyday tabs first.
    expect(SETTINGS_TABS.slice(-2)).toEqual(['advanced', 'about']);
    expect(SETTINGS_TABS[0]).toBe('language');
  });

  it('every companion setting has a control, and the actions the Companion page sends exist', () => {
    const leaves = Object.keys(defaultSettings().companion).map((k) => `companion.${k}`);
    expect([...COMPANION_FIELD_IDS].sort()).toEqual(leaves.sort());
    for (const a of ['startLaserMode', 'stopLaserMode'] as const) expect(SETTINGS_ACTIONS).toContain(a);
    expect(Object.keys(defaultSettings().sound).sort()).toEqual(['cat', 'enabled', 'volume']);
  });
});

describe('store: a companion leaf', () => {
  function fakeTimers(): Timers {
    return { setTimeout: () => 1, clearTimeout: () => undefined };
  }
  function fakeApi() {
    const calls: Array<{ patch: SettingsPatch; resolve(r: PatchResult): void }> = [];
    return {
      calls,
      update(patch: SettingsPatch): Promise<PatchResult> {
        return new Promise<PatchResult>((resolve) => calls.push({ patch, resolve }));
      },
    };
  }
  const view = (): SettingsViewState => previewView(NOW, { electron: '44.9.3', chrome: '152.0.0.0', node: '24.0.0' });

  it('sends only the changed leaf, and not a switch that was moved back to what main already has', async () => {
    const api = fakeApi();
    const store = new SettingsStore(api, view(), fakeTimers());
    store.set('companion', 'reducedMotion', false);
    expect(api.calls).toHaveLength(0);
    store.set('companion', 'reducedMotion', true);
    expect(api.calls.map((c) => c.patch)).toEqual([{ companion: { reducedMotion: true } }]);
    const r = applySettingsPatch(store.settings, api.calls[0]!.patch);
    expect(r.ok).toBe(true);
    api.calls[0]!.resolve(r);
    await store.settled();
    expect(store.settings.companion.reducedMotion).toBe(true);
  });

  it('a rejected change is shown as an error and the control goes back to main’s value', async () => {
    const api = fakeApi();
    const store = new SettingsStore(api, view(), fakeTimers());
    const errors: Array<string | null> = [];
    const b: FieldBinding = { field: 'companion.reducedMotion', isBusy: () => false, sync: () => undefined, showError: (m) => void errors.push(m) };
    store.bind(b);
    store.set('companion', 'reducedMotion', true, { origin: b });
    api.calls[0]?.resolve({ ok: false, error: 'invalid value for companion.reducedMotion' });
    await store.settled();
    expect(store.settings.companion.reducedMotion).toBe(false);
    expect(errors.at(-1)).toBe(S.errors.saveFailed('invalid value for companion.reducedMotion'));
  });
});

describe('live status', () => {
  it('names every mood and falls back to the raw token for an unknown one', () => {
    for (const m of MOODS) expect(moodLabel(m).length).toBeGreaterThan(0);
    expect(moodLabel('happy')).toBe('Happy');
    expect(moodLabel('future-mood')).toBe('future-mood');
    expect(moodLabel('constructor')).toBe('constructor');
  });

  it('says "nearest profile" only for a cat that keeps its born traits', () => {
    expect(personalityLine({ personality: 'calm', personalityIsAuto: false })).toBe('Calm');
    expect(personalityLine({ personality: 'shy', personalityIsAuto: true })).toBe('Shy (nearest profile)');
    expect(personalityLine({ personality: 'toString' as never, personalityIsAuto: false })).toBe('toString');
  });

  it('explains laser mode on the Companion page and copes with a view state without companion status', () => {
    expect(S.companion.laserDesc).toMatch(/never catches it/);
    const v = previewView(NOW, { electron: '44.9.3', chrome: '152.0.0.0', node: '24.0.0' });
    expect(v.companion).toBeUndefined();
    expect(status().laserActive).toBe(false);
  });
});

describe('personality cards', () => {
  it('describes all seven profiles in plain words, with a sentence and a short list each', () => {
    expect(Object.keys(PERSONALITY_TEXT).sort()).toEqual([...PERSONALITY_IDS].sort());
    for (const id of PERSONALITY_IDS) {
      const t = PERSONALITY_TEXT[id];
      expect(t.name.length, id).toBeGreaterThan(0);
      expect(t.summary.endsWith('.'), id).toBe(true);
      expect(t.behaves.length, id).toBeGreaterThanOrEqual(2);
      expect(t.behaves.length, id).toBeLessThanOrEqual(4);
    }
    expect(S.personality.autoTitle).toBe('Auto (keeps the companion’s born traits)');
    expect(S.personality.groupChoiceDesc).toMatch(/your companion never changes it/);
  });

  it('every claim in the words still agrees with the profile numbers', () => {
    const P = PERSONALITY_PROFILES;
    const top = <K extends 'restBias' | 'chaseDuration' | 'startleScale' | 'calmness' | 'playAppetite'>(k: K): string =>
      [...PERSONALITY_IDS].sort((a, b) => P[b][k] - P[a][k])[0] ?? '';
    const lowest = (k: 'restBias' | 'startleScale'): string => [...PERSONALITY_IDS].sort((a, b) => P[a][k] - P[b][k])[0] ?? '';
    const topTrait = (k: 'curiosity' | 'confidence' | 'startleSensitivity'): string => [...PERSONALITY_IDS].sort((a, b) => P[b].traits[k] - P[a].traits[k])[0] ?? '';
    expect(top('restBias')).toBe('lazy');
    expect(PERSONALITY_TEXT.lazy.behaves.join(' ')).toMatch(/Rests most of the time/);
    expect(lowest('restBias')).toBe('energetic');
    expect(PERSONALITY_TEXT.energetic.behaves.join(' ')).toMatch(/rests very little/);
    expect(top('chaseDuration')).toBe('energetic');
    expect(PERSONALITY_TEXT.energetic.behaves.join(' ')).toMatch(/Chases for the longest/);
    expect(top('playAppetite')).toBe('playful');
    expect(PERSONALITY_TEXT.playful.behaves.join(' ')).toMatch(/games the longest/);
    expect(topTrait('curiosity')).toBe('curious');
    expect(PERSONALITY_TEXT.curious.behaves.join(' ')).toMatch(/most curious/);
    expect(topTrait('confidence')).toBe('mischievous');
    expect(PERSONALITY_TEXT.mischievous.behaves.join(' ')).toMatch(/Bold/);
    expect(top('calmness')).toBe('calm');
    expect(PERSONALITY_TEXT.calm.behaves.join(' ')).toMatch(/few sudden movements/i);
    expect(top('startleScale')).toBe('shy');
    expect(topTrait('startleSensitivity')).toBe('shy');
    expect(PERSONALITY_TEXT.shy.behaves.join(' ')).toMatch(/Startles easily/);
    expect(lowest('startleScale')).toBe('calm');
    expect(PERSONALITY_TEXT.calm.behaves.join(' ')).toMatch(/hard to startle/i);
    // No line promises the removed world events.
    for (const id of PERSONALITY_IDS) expect(PERSONALITY_TEXT[id].behaves.join(' '), id).not.toMatch(/event|leaf|new things from a distance/i);
  });
});

describe('accessibility and audio wording', () => {
  it('says the system setting is honoured, the cat stays out of full-screen apps and nothing blocks clicks', () => {
    expect(S.access.reducedDesc).toMatch(/system setting that reduces animations/);
    expect(S.access.fullscreenTitle).toBe('Full-screen quiet mode');
    expect(S.access.fullscreenNote).toMatch(/stays out of full-screen apps/);
    expect(S.access.clickThroughNote).toMatch(/never takes clicks/);
    expect(S.access.pauseTitle).toBe('Pause all autonomous activity');
  });

  it('keeps the sound master switch separate from the companion sounds, and never mentions the microphone as used', () => {
    expect([S.audio.masterTitle, S.audio.catTitle]).toEqual(['Sound', 'Companion sounds']);
    expect(S.audio.intro).toMatch(/microphone is never used/);
    expect(defaultSettings().sound.enabled).toBe(false);
  });

  it('explains laser mode: a real-pointer dot, never caught, clicks pass through, no system cursor change, how to stop', () => {
    const text = [S.interaction.laserIntro, ...S.interaction.laserPoints].join(' ');
    expect(text).toMatch(/real pointer/);
    expect(text).toMatch(/never catches it/);
    expect(text).toMatch(/clicks go straight through/);
    expect(text).toMatch(/does not change your system cursor/);
    expect(text).toMatch(/right-click your companion or use the tray menu/);
    expect(S.companion.laserOn).toMatch(/Right-click your companion or use the tray menu/);
  });
});
