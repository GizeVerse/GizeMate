// The golden of the seeded cat: hashes of everything the simulation emits over several scenarios
// (every output field, every decision, the saved state). Recorded on the 1.7.0 tree BEFORE the
// per-character movement work, so a change that alters the cat in any way - a position, a clip, a
// random draw, an added output field - fails here. The other characters must never move these.
//
// Numbers are rounded to 1e-6 before hashing (positions in px): the golden pins behaviour, not the
// last bit of a libm result. Re-record only for an intended change to the CAT, and say why in the
// commit: print the new values with CAT_GOLDEN_PRINT=1.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Rect } from '../../../../src/shared/geometry';
import type { SimEvent, SimOutput } from '../../../../src/shared/sim';
import type { ScreenEdgeBand } from '../../../../src/shared/surfaces';
import { slow } from '../../../helpers/slowTimeout';
import { DUAL_FLAT, DUAL_MIXED, Harness, settingsWith, SINGLE, taskbar } from './fixtures';

const MIN = 60_000;

const round = (_k: string, v: unknown): unknown => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : v);

interface Record_ {
  hash: string;
  /** Coverage of the scenario (so the golden is known to exercise movement, not a sleeping cat). */
  seen: { states: number; supports: string[] };
}

function record(build: (note: (d: unknown) => void) => Harness, drive: (h: Harness, step: (events?: readonly SimEvent[], dt?: number) => SimOutput) => void): Record_ {
  const hash = createHash('sha256');
  const states = new Set<string>();
  const supports = new Set<string>();
  const h = build((d) => hash.update(`D${JSON.stringify(d, round)}`));
  const step = (events: readonly SimEvent[] = [], dt = 33): SimOutput => {
    const out = h.step(events, dt);
    hash.update(JSON.stringify(out, round));
    states.add(out.state);
    supports.add(out.support.kind === 'surface' ? out.support.surfaceKind : out.support.kind);
    return out;
  };
  drive(h, step);
  hash.update(JSON.stringify(h.sim.serialize(), round));
  return { hash: hash.digest('hex').slice(0, 32), seen: { states: states.size, supports: [...supports].sort() } };
}

const hooks = (note: (d: unknown) => void) => ({ onDecision: (r: unknown) => note(r) });

/** Runs `ms` of sim time with a per-tick hook. */
function run(h: Harness, step: (e?: readonly SimEvent[], dt?: number) => SimOutput, ms: number, dt = 50, each?: (i: number) => readonly SimEvent[] | void): void {
  const end = h.now + ms;
  for (let i = 0; h.now < end; i++) step(each?.(i) ?? [], dt);
}

const W1: Rect = { x: 280, y: 620, width: 620, height: 380 };
const W2: Rect = { x: 1150, y: 420, width: 520, height: 520 };

const bands = (ids: Array<{ displayId: string; side: 'left' | 'right' }>): ScreenEdgeBand[] => ids.map((b) => ({ ...b, clearSpans: [{ y0: 0, y1: 1040 }] }));

function cursorAt(i: number): { x: number; y: number; speed: number } {
  return { x: 960 + 700 * Math.sin(i / 220), y: 820 + 180 * Math.sin(i / 97), speed: 120 + 100 * Math.sin(i / 31) };
}

const at = (o: SimOutput | null): { x: number; y: number } => ({ x: o?.x ?? 0, y: (o?.y ?? 0) - 30 });

const SCENARIOS: Record<string, () => Record_> = {
  floor: () =>
    record(
      (n) => new Harness({ seed: 1, hooks: hooks(n) }),
      (h, step) => run(h, step, 12 * MIN),
    ),
  windows: () =>
    record(
      (n) => new Harness({ seed: 2, hooks: hooks(n), settings: settingsWith({ sound: { enabled: true, cat: true, volume: 0.5 }, behavior: { autonomy: 1 } }) }),
      (h, step) => {
        h.env = { windows: { w1: W1, w2: W2 } };
        run(h, step, 6 * MIN);
        // A window is moved while the cat may be on it, then closed, then comes back smaller.
        h.env = { windows: { w1: W1, w2: { ...W2, x: 900, y: 480 } } };
        run(h, step, 3 * MIN);
        h.env = { windows: { w1: W1 } };
        run(h, step, 3 * MIN);
        h.env = { windows: { w1: { ...W1, width: 300 }, w2: W2 }, extraSurfaces: [taskbar('tb', SINGLE.displays[0]!, 1040)] };
        run(h, step, 4 * MIN, 50, (i) => {
          h.env = { ...h.env, cursor: cursorAt(i), cursorIdleMs: 200 };
        });
      },
    ),
  interaction: () =>
    record(
      (n) => new Harness({ seed: 3, hooks: hooks(n) }),
      (h, step) => {
        h.env = { windows: { w1: W1, w2: W2 } };
        run(h, step, 20_000);
        for (let k = 0; k < 8; k++) {
          // Pets, taps, a drag with a throw, a call, a play command.
          run(h, step, 4000, 33, (i) => (i % 9 === 0 ? [{ type: 'pointer.pet', at: at(h.last), strength: 0.8 }] : []));
          run(h, step, 9000, 33);
          step([{ type: 'pointer.tap', at: at(h.last) }]);
          run(h, step, 3000, 33);
          const grab = at(h.last);
          step([{ type: 'pointer.dragStart', at: grab }]);
          run(h, step, 800, 33, (i) => {
            h.env = { ...h.env, dragCursor: { x: grab.x + (k % 2 === 0 ? 9 : -9) * i, y: grab.y - 12 * i } };
          });
          const rel = h.env.dragCursor ?? grab;
          h.env = { windows: { w1: W1, w2: W2 } };
          step([{ type: 'pointer.dragEnd', at: rel, velocity: { x: (k % 3 - 1) * 700, y: -500 + 100 * k } }]);
          run(h, step, 12_000, 33);
          step([{ type: k % 2 === 0 ? 'command.callCat' : 'command.play', at: { x: 300 + 180 * k, y: 1000 } } as SimEvent]);
          run(h, step, 15_000, 33);
          step([{ type: 'pointer.doubleTap', at: at(h.last) }]);
          run(h, step, 5000, 33);
        }
      },
    ),
  edges: () =>
    record(
      (n) => new Harness({ seed: 4, world: DUAL_FLAT, hooks: hooks(n), settings: settingsWith({ behavior: { autonomy: 1 } }) }),
      (h, step) => {
        h.env = { windows: { w1: W1, w2: { x: 2300, y: 500, width: 700, height: 420 } }, edgeBands: bands([{ displayId: '1', side: 'left' }, { displayId: '2', side: 'right' }]) };
        run(h, step, 24 * MIN, 50);
      },
    ),
  modes: () =>
    record(
      (n) => new Harness({ seed: 5, hooks: hooks(n) }),
      (h, step) => {
        h.env = { windows: { w1: W1 } };
        run(h, step, 60_000);
        run(h, step, 90_000, 33, (i) => {
          h.env = { ...h.env, laserMode: true, cursor: cursorAt(i * 3), cursorIdleMs: 0 };
        });
        h.env = { windows: { w1: W1 }, reducedMotion: true };
        run(h, step, 3 * MIN);
        h.env = { windows: { w1: W1 }, paused: true };
        run(h, step, 60_000);
        h.env = { windows: { w1: W1 }, hidden: true };
        run(h, step, 30_000, 200);
        h.env = { windows: { w1: W1 } };
        run(h, step, 60_000);
        h.setWorld(DUAL_MIXED);
        run(h, step, 3 * MIN);
        h.setWorld(SINGLE);
        h.env = { windows: { w1: W1 }, typing: true, typingIntensity: 0.8 };
        run(h, step, 60_000);
        h.env = { windows: { w1: W1 }, userIdleMs: 20 * MIN, localHour: 2 };
        run(h, step, 5 * MIN, 100);
        step([{ type: 'activity.userReturned', idleMs: 20 * MIN }]);
        h.env = { windows: { w1: W1 } };
        run(h, step, 2 * MIN);
        step([{ type: 'lifecycle.quitRequested' }]);
        run(h, step, 2000, 33);
      },
    ),
};

const GOLDEN: Readonly<Record<string, string>> = {
  floor: '2b6365c70c7b92a463a0391eee060966',
  windows: '2e3f7ae150cc7f09dd875d8f66a1860e',
  interaction: '2eb1b33c551576a158ea5a523aeb6442',
  edges: '63d0cdc99913e02628aac1c2b817e923',
  modes: '7f48b7d0bba8d94d12cbb957a6273163',
};

describe('the seeded cat is unchanged (golden)', () => {
  it.each(Object.keys(SCENARIOS))(
    '%s',
    (name) => {
      const r = SCENARIOS[name]!();
      if (process.env['CAT_GOLDEN_PRINT'] === '1') console.log(`GOLDEN ${name}: '${r.hash}', // states ${r.seen.states}, supports ${r.seen.supports.join(' ')}`);
      expect(r.seen.states).toBeGreaterThanOrEqual(5);
      expect(r.hash).toBe(GOLDEN[name]);
    },
    slow(60_000),
  );
});
