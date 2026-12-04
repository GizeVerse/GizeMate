// Living Companion over IPC: the laser actions (session-only state, no settings writes) and the live
// status in the view state. MOCKED: the action targets and the sim (a stub that only answers
// companionStatus).
import { describe, expect, it } from 'vitest';
import { createActionRunner, type ActionTargets } from '../../../src/main/ipc/actions';
import { buildCompanionStatus } from '../../../src/main/ipc/viewState';
import type { JsonStore } from '../../../src/main/store/jsonStore';
import { createSettingsStore } from '../../../src/main/store/settingsStore';
import { SETTINGS_ACTIONS, SettingsActionSchema } from '../../../src/shared/ipc';
import type { CatSim } from '../../../src/shared/sim';
import { memoryLogger } from './helpers';

function memoryJsonStore(): JsonStore & { writes: number } {
  let value: unknown = null;
  const store = {
    writes: 0,
    filePath: 'mem://settings.json',
    backupPath: 'mem://settings.json.bak',
    read: () => ({ status: value === null ? 'missing' : 'ok', value, quarantinedTo: null }),
    readBackup: () => ({ ok: false }),
    quarantine: () => null,
    writeSync: (v: unknown) => {
      store.writes++;
      value = v;
      return true;
    },
    write: (v: unknown) => {
      store.writes++;
      value = v;
      return Promise.resolve(true);
    },
  };
  return store as unknown as JsonStore & { writes: number };
}

describe('Living Companion actions', () => {
  function setup(targets: Partial<ActionTargets>) {
    const json = memoryJsonStore();
    const settings = createSettingsStore({ store: json, logger: memoryLogger() });
    settings.load();
    return { json, settings, runner: createActionRunner({ targets: targets as ActionTargets, settings, logger: memoryLogger() }) };
  }

  it('are listed and accepted by the action schema', () => {
    for (const a of ['startLaserMode', 'stopLaserMode']) {
      expect(SETTINGS_ACTIONS).toContain(a);
      expect(SettingsActionSchema.safeParse(a).success).toBe(true);
    }
  });

  it('reach main session state and never touch the settings', async () => {
    const calls: string[] = [];
    const { json, settings, runner } = setup({
      setLaserMode: (on) => calls.push(`laser:${on}`),
    });
    await settings.flush();
    const before = JSON.stringify(settings.get());
    const writes = json.writes;
    expect(await runner.run('startLaserMode')).toEqual({ ok: true });
    expect(await runner.run('stopLaserMode')).toEqual({ ok: true });
    expect(calls).toEqual(['laser:true', 'laser:false']);
    expect(JSON.stringify(settings.get())).toBe(before);
    await settings.flush();
    expect(json.writes).toBe(writes);
  });

  it('report failure, not a throw, where the target is missing, and contain a throwing target', async () => {
    const { runner } = setup({});
    for (const a of ['startLaserMode', 'stopLaserMode'] as const) {
      expect((await runner.run(a)).ok).toBe(false);
    }
    const broken = setup({
      setLaserMode: () => {
        throw new Error('boom');
      },
    });
    expect((await broken.runner.run('startLaserMode')).ok).toBe(false);
  });
});

describe('view state companion status', () => {
  const stub = (over: Partial<ReturnType<CatSim['companionStatus']>> = {}): Pick<CatSim, 'companionStatus'> => ({
    companionStatus: () => ({ mood: 'happy', nearestPersonality: 'curious', personalityIsAuto: true, ...over }),
  });
  const session = { laserActive: false };

  it('combines the sim report with the activity and the session flag', () => {
    expect(buildCompanionStatus(stub(), 'idle', 'auto', { laserActive: true })).toEqual({
      mood: 'happy',
      activity: 'idle',
      personality: 'curious',
      personalityIsAuto: true,
      laserActive: true,
    });
  });

  it('shows the chosen personality instead of the nearest one, and is not auto then', () => {
    const s = buildCompanionStatus(stub(), 'idle', 'lazy', session);
    expect(s?.personality).toBe('lazy');
    expect(s?.personalityIsAuto).toBe(false);
  });

  it('is absent, never a throw, when the sim cannot answer', () => {
    expect(buildCompanionStatus({} as Pick<CatSim, 'companionStatus'>, 'idle', 'auto', session)).toBeUndefined();
    const throwing: Pick<CatSim, 'companionStatus'> = {
      companionStatus: () => {
        throw new Error('boom');
      },
    };
    expect(buildCompanionStatus(throwing, 'idle', 'auto', session)).toBeUndefined();
    expect(buildCompanionStatus(stub({ mood: 'furious' as never }), 'idle', 'auto', session)).toBeUndefined();
  });
});

