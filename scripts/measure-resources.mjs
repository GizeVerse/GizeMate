#!/usr/bin/env node
// Resource comparison between releases: the SAME script, scenarios and durations, run against any build that
// has the test hooks (out/main/index.js, GizeMate 1.6.0 or later). Uses only hooks that exist in 1.6.0.
//
//   node scripts/with-lock.mjs measure -- node scripts/measure-resources.mjs --label=v1.6.0 [--root=<checkout>] [--phase-sec=90]
//        [--characters=cat,monkey,fox,rabbit,ghost,slime,alien,robot] [--soak-sec=300] [--runs=1] [--out=<file>]
//
// Scenarios, in order, one app launch per run, a fresh temporary userData, the cat first:
//   resting        the character is told to sleep, no input: the idle floor.
//   awake          autonomous behaviour, no input.
//   active         an injected cursor circles the character and it is told to play every 8 s: sustained movement.
//   switching      every listed character in turn (3 full cycles), then `awake` again measured as `afterSwitching`.
//   soak           time scale 12 for --soak-sec with the moving cursor, then `awake` at 1x as `afterSoak`.
// Each sample sums app.getAppMetrics() over all app processes (CPU % of one core; working set and private bytes),
// adds the main heap, active timers/handles, and the whole machine's load (this is a shared PC: a phase measured
// while other jobs ran is visible in `machineLoadPct`). Injected input only: the real mouse is never moved.
import { _electron as electron } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const str = (n, d) => process.argv.find((x) => x.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
// --root measures another checkout's build (the baseline release) with this same script.
const root = path.resolve(str('root', path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')));
const label = str('label', 'unlabelled');
const phaseSec = Number(str('phase-sec', '90'));
const soakSec = Number(str('soak-sec', '300'));
const runs = Number(str('runs', '1'));
const characters = str('characters', 'cat,monkey,fox,rabbit,ghost,slime,alien,robot').split(',');
const outFile = str('out', path.join(root, 'out', 'bench', `resources-${label}.json`));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SAMPLE_MS = 5000;

const cpuTimes = () => os.cpus().reduce((a, c) => ({ idle: a.idle + c.times.idle, all: a.all + Object.values(c.times).reduce((x, y) => x + y, 0) }), { idle: 0, all: 0 });

async function oneRun(runIndex) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'dcat-measure-'));
  fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ schemaVersion: 3, general: { firstRunCompleted: true, activeCharacter: 'cat' } }));
  const app = await electron.launch({
    args: [path.join(root, 'out', 'main', 'index.js')],
    cwd: root,
    env: { ...process.env, DESKTOP_CAT_TEST: '1', DESKTOP_CAT_USER_DATA: userData, ELECTRON_ENABLE_LOGGING: '0', DESKTOP_CAT_LOGIN_ITEM: 'off' },
    timeout: 60_000,
  });
  const hook = (name, ...args) => app.evaluate(async (_e, c) => globalThis.__desktopCatTest[c.name](...c.args), { name, args });
  const metrics = () =>
    app.evaluate(({ app: a }) => {
      const m = a.getAppMetrics();
      const res = process.getActiveResourcesInfo();
      return {
        cpu: m.reduce((s, p) => s + p.cpu.percentCPUUsage, 0),
        workingSetMB: m.reduce((s, p) => s + p.memory.workingSetSize, 0) / 1024,
        privateMB: m.reduce((s, p) => s + (p.memory.privateBytes ?? 0), 0) / 1024,
        mainHeapMB: process.memoryUsage().heapUsed / 1048576,
        processes: m.length,
        timers: res.filter((r) => r === 'Timeout').length,
        handles: res.length,
      };
    });
  const display = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
  const until = async (cond, ms, what) => {
    const end = Date.now() + ms;
    while (!(await cond())) {
      if (Date.now() > end) throw new Error(`timed out: ${what}`);
      await sleep(250);
    }
  };
  await until(async () => (await hook('getSimOutput')) !== null && (await hook('getOverlays')).every((o) => o.ready), 60_000, 'first output');
  await sleep(8000); // start-up settles
  const phases = {};

  /** Moves the injected cursor on a circle around the character (identical in every release). */
  const mover = () => {
    let a = 0;
    let n = 0;
    const timer = setInterval(async () => {
      a += 0.35;
      n++;
      try {
        const o = await hook('getSimOutput');
        if (!o) return;
        const r = 120 + 60 * Math.sin(a / 3);
        await hook('injectCursor', {
          x: Math.round(Math.max(0, Math.min(display.width - 1, o.x + Math.cos(a) * r))),
          y: Math.round(Math.max(0, Math.min(display.height - 1, o.y - 60 + Math.sin(a) * 50))),
        });
        if (n % 80 === 0) await hook('injectEvent', { type: 'command.play' });
      } catch {
        /* the app is quitting */
      }
    }, 100);
    return () => clearInterval(timer);
  };

  const measure = async (name, seconds, during) => {
    const samples = [];
    await metrics(); // resets the CPU counters
    let load = cpuTimes();
    const end = Date.now() + seconds * 1000;
    while (Date.now() < end) {
      await sleep(SAMPLE_MS);
      if (during) await during();
      const m = await metrics();
      const now = cpuTimes();
      m.machineLoadPct = 100 * (1 - (now.idle - load.idle) / Math.max(1, now.all - load.all));
      load = now;
      samples.push(m);
    }
    const keys = Object.keys(samples[0]);
    const avg = Object.fromEntries(keys.map((k) => [k, +(samples.reduce((s, x) => s + x[k], 0) / samples.length).toFixed(2)]));
    const max = Object.fromEntries(keys.map((k) => [k, +Math.max(...samples.map((x) => x[k])).toFixed(2)]));
    const state = (await hook('getSimOutput'))?.state ?? null;
    phases[name] = { seconds, samples: samples.length, avg, max, endState: state };
    console.log(`[run ${runIndex}] ${name.padEnd(15)} cpu ${avg.cpu.toFixed(2).padStart(6)} %  private ${avg.privateMB.toFixed(0).padStart(4)} MB  ws ${avg.workingSetMB.toFixed(0).padStart(4)} MB  heap ${avg.mainHeapMB.toFixed(1)} MB  timers ${avg.timers}  load ${avg.machineLoadPct.toFixed(0)} %  state ${state}`);
  };

  await hook('injectEvent', { type: 'command.sleep' });
  await sleep(15_000);
  await measure('resting', phaseSec, async () => {
    const o = await hook('getSimOutput');
    if (o && o.state !== 'sleeping' && o.state !== 'fallingAsleep') await hook('injectEvent', { type: 'command.sleep' });
  });

  await hook('injectEvent', { type: 'command.wake' });
  await sleep(5000);
  await measure('awake', phaseSec);

  let stop = mover();
  await sleep(3000);
  await measure('active', phaseSec);
  stop();
  await hook('injectCursor', null);

  const switchMs = [];
  for (let cycle = 0; cycle < 3; cycle++) {
    for (const id of [...characters.slice(1), characters[0]]) {
      const t0 = Date.now();
      await hook('patchSettings', { general: { activeCharacter: id } });
      await until(async () => (await hook('getOverlays')).every((o) => o.ready), 30_000, `switch to ${id}`);
      switchMs.push(Date.now() - t0);
      await sleep(2500);
    }
  }
  await sleep(10_000);
  await measure('afterSwitching', phaseSec);

  stop = mover();
  await hook('setTimeScale', 12);
  await measure('soak', soakSec);
  stop();
  await hook('injectCursor', null);
  await hook('setTimeScale', 1);
  await sleep(10_000);
  await measure('afterSoak', phaseSec);

  const problems = await hook('getLogProblems');
  void hook('quit').catch(() => undefined);
  await sleep(3000);
  return { phases, switchMs: { count: switchMs.length, avg: +(switchMs.reduce((a, b) => a + b, 0) / switchMs.length).toFixed(0), max: Math.max(...switchMs) }, logProblems: problems };
}

const result = {
  label,
  at: new Date().toISOString(),
  host: { cpus: os.cpus().length, cpu: os.cpus()[0].model, totalMemGB: +(os.totalmem() / 1073741824).toFixed(1), os: os.release() },
  phaseSec,
  soakSec,
  characters,
  runs: [],
};
for (let i = 1; i <= runs; i++) {
  result.runs.push(await oneRun(i));
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, `${JSON.stringify(result, null, 2)}\n`);
}
console.log(`written ${outFile}`);
process.exit(0);
