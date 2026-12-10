// The release gate stays reliable only while every long CPU-bound test file has the long hang guard.
// 2026-12-11: B5/B6 and two review simulations failed full runs on the 60 s default, because an
// earlier fix had given the long guard to single tests and missed their neighbours.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { pathToFileURL } from 'node:url';
import { slow } from '../../helpers/slowTimeout';

const ROOT = path.resolve(__dirname, '../../..');
const LONG_RUNNING_FILES: string[] = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/helpers/longRunningFiles.json'), 'utf8'));
const LONG_RUNNING_TIMEOUT_MS = slow(120_000);
const testFiles = (dir: string): string[] =>
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const p = `${dir}/${e.name}`;
    return e.isDirectory() ? testFiles(p) : p.endsWith('.test.ts') ? [p] : [];
  });
// The config file is loaded the way the runner loads it (a path TypeScript does not need to resolve).
type Cfg = { test?: { testTimeout?: number; projects?: unknown[] } };
const config = ((await import(/* @vite-ignore */ pathToFileURL(path.join(ROOT, 'vitest.config.mts')).href)) as { default: Cfg }).default;
const projects = (config.test?.projects ?? []) as { test: { name: string; include: string[]; exclude?: string[]; testTimeout?: number } }[];
const project = (name: string) => projects.find((p) => p.test.name === name)?.test;

describe('hang guards of the long-running test files', () => {
  it('lists only files that exist', () => {
    expect(LONG_RUNNING_FILES.filter((f) => !fs.existsSync(path.join(ROOT, f)))).toEqual([]);
  });

  it('lists every test file that runs a simulation (a runner or a Harness)', () => {
    const self = 'tests/unit/scripts/longRunning.test.ts';
    const runners = [...testFiles('tests/unit'), ...testFiles('tests/integration')].filter(
      (f) => f !== self && /\b(runCell|runProfile|runThrowMonteCarlo)\(|new Harness\(/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')),
    );
    expect(runners.length).toBeGreaterThan(0);
    expect(runners.filter((f) => !LONG_RUNNING_FILES.includes(f))).toEqual([]);
  });

  it('runs each listed file once, under the long guard, and leaves the others at the default', () => {
    expect(LONG_RUNNING_TIMEOUT_MS).toBeGreaterThanOrEqual(360_000);
    expect(project('long')?.testTimeout).toBe(LONG_RUNNING_TIMEOUT_MS);
    expect(project('long')?.include).toEqual([...LONG_RUNNING_FILES]);
    expect(project('unit')?.exclude).toEqual(expect.arrayContaining([...LONG_RUNNING_FILES]));
    expect(project('unit')?.testTimeout).toBeUndefined();
    expect(config.test?.testTimeout).toBe(Number(process.env['VITEST_TEST_TIMEOUT_MS']) || 60_000);
  });
});
