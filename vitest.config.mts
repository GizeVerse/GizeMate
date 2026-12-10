import fs from 'node:fs';
import { configDefaults, defineConfig } from 'vitest/config';

// Test files that run long, CPU-bound, deterministic work (hours of simulated behaviour, sweeps over
// every clip and character). Their assertions never depend on wall-clock time, so the per-test timeout
// is only a hang guard, and the 60 s guard of ordinary tests is too short for them on a busy PC:
// up to ~55 s per test in a normal parallel run, several times that when other jobs share the cores
// (reproduced 2026-12-11 on one contended core: 155-233 s). Listed: every file with a test over 2.5 s
// in a full run (24x headroom under 60 s) and every file that runs a simulation. The list is data
// (tests/helpers/longRunningFiles.json); tests/unit/scripts/longRunning.test.ts keeps it complete.
const LONG_RUNNING_FILES: string[] = JSON.parse(fs.readFileSync(new URL('./tests/helpers/longRunningFiles.json', import.meta.url), 'utf8'));
// Same rule as slow(120_000) in tests/helpers/slowTimeout.ts: at least 3x, or VITEST_TEST_TIMEOUT_MS / 60000.
const configured = Number(process.env.VITEST_TEST_TIMEOUT_MS) || 0;
const LONG_RUNNING_TIMEOUT_MS = Math.round(120_000 * Math.max(3, configured > 0 ? configured / 60_000 : 1));

export default defineConfig({
  define: {
    __DEV__: 'true',
    __APP_VERSION__: JSON.stringify('0.0.0-test'),
  },
  test: {
    environment: 'node',
    pool: 'forks',
    // Shared machine (other heavy jobs, verify at below-normal priority): the long seeded
    // behaviour simulations slow down several-fold when every core runs one. Half the cores keeps
    // them responsive; the timeout is only a hang guard, never an assertion.
    maxWorkers: '50%',
    // CI runners (fewer, slower cores) may raise it: VITEST_TEST_TIMEOUT_MS (still only a hang guard).
    testTimeout: Number(process.env.VITEST_TEST_TIMEOUT_MS) || 60000,
    restoreMocks: true,
    // Two projects, one run: ordinary tests keep the 60 s guard; the long CPU-bound files get a guard
    // sized for a busy PC. An explicit per-test timeout still wins over both.
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
          exclude: [...configDefaults.exclude, ...LONG_RUNNING_FILES],
        },
      },
      {
        extends: true,
        test: { name: 'long', include: [...LONG_RUNNING_FILES], testTimeout: LONG_RUNNING_TIMEOUT_MS },
      },
    ],
  },
});
