// 1.7.0 removed the world-event system (definitions, scheduling, props, journal and their UI). This
// fails if its modules or symbols come back into src. SimEvent (input events from the user and the
// system) is core and is not part of it.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../../..');
const SRC = path.join(ROOT, 'src');

const REMOVED_PATHS = [
  'src/core/events',
  'src/core/behavior/worldMemory.ts',
  'src/shared/worldText.ts',
  'src/shared/i18n/worldTextTr.ts',
  'src/renderer/settings/worldEventRows.ts',
  'src/renderer/settings/pages/journal.ts',
];

const FORBIDDEN: ReadonlyArray<readonly [string, RegExp]> = [
  ['an import of a removed module', /(?:from|import\()\s*['"][^'"]*(?:core\/events|\.\.?\/events(?:\/[^'"]*)?|worldMemory|worldText|worldTextTr|worldEventRows|pages\/journal|\.\/journal)['"]/],
  ['a world-event type or engine', /\b(?:WorldEvent\w*|createWorldEventEngine|EventTemperament|EventIntent|AnyEventId|RareEventId|ALL_EVENT_IDS|EVENT_CATALOG|EVENT_PACE_RANGE)\b/],
  ['an event prop', /\b(?:RenderProp|PropKind|PROP_KINDS|MAX_PROPS|drawProps|propsBounds|blendProps|sanitizeProps|displaysShowingProps|eventStage)\b/],
  ['the journal or event history', /\b(?:JournalEntry|journalEntry|JOURNAL_MAX|getJournal|clearJournal|settingsGetJournal|WorldMemory\w*|forgetWorld)\b|settings:get-journal/],
  ['an event command, setting or voice', /\b(?:eventsPaused?|setEventsPaused|pauseEvents|resumeEvents|eventsResume|eventAffinity|WORLD_SOUND_CUES|soundWorld|worldEvent\w*)\b|sound\.world|companion\.(?:events|journal)/],
];

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return sources(full);
    return /\.(?:ts|css|html|webmanifest)$/.test(e.name) ? [full] : [];
  });
}

describe('the world-event system stays removed', () => {
  it('has none of the removed files or folders', () => {
    for (const p of REMOVED_PATHS) expect(fs.existsSync(path.join(ROOT, p)), p).toBe(false);
  });

  it('would catch what it forbids', () => {
    const samples = [
      "import { createWorldEventEngine } from '../events/engine';",
      "import { eventName } from '../../shared/worldText';",
      'const x: RenderProp[] = [];',
      'sim.clearJournal();',
      "{ type: 'x', pauseEvents: true }",
      's.companion.events.enabled = true;',
    ];
    for (const s of samples) expect(FORBIDDEN.some(([, re]) => re.test(s)), s).toBe(true);
    // The input events of the sim are core and stay allowed.
    expect(FORBIDDEN.some(([, re]) => re.test("import type { SimEvent } from '../../shared/sim'; const eventErrors = 0;"))).toBe(false);
  });

  it('has no event-system symbol anywhere in src', () => {
    const files = sources(SRC);
    expect(files.length).toBeGreaterThan(200);
    const hits: string[] = [];
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      for (const [what, re] of FORBIDDEN) {
        const found = re.exec(text);
        if (found) hits.push(`${path.relative(ROOT, file)}: ${what} (${found[0]})`);
      }
    }
    expect(hits).toEqual([]);
  });
});
