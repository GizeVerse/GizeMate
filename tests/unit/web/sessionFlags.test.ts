// Laser mode is session-only (src/web/sessionFlags.ts): off unless a record says otherwise, never
// throwing on blocked or corrupt storage.
import { describe, expect, it } from 'vitest';
import { NO_SESSION_FLAGS, parseSessionFlags, readSessionFlags, SESSION_FLAGS_KEY, writeSessionFlags } from '../../../src/web/sessionFlags';
import type { StorageLike } from '../../../src/web/storage';

function memory(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('session flags', () => {
  it('are off by default, for missing, empty, oversized and corrupt records', () => {
    expect(parseSessionFlags(null)).toEqual(NO_SESSION_FLAGS);
    expect(parseSessionFlags('')).toEqual(NO_SESSION_FLAGS);
    expect(parseSessionFlags('not json')).toEqual(NO_SESSION_FLAGS);
    expect(parseSessionFlags('[1,2]')).toEqual(NO_SESSION_FLAGS);
    expect(parseSessionFlags(`{"laser":true,"pad":"${'x'.repeat(300)}"}`)).toEqual(NO_SESSION_FLAGS);
  });

  it('read only strict booleans', () => {
    expect(parseSessionFlags('{"laser":true}')).toEqual({ laser: true });
    expect(parseSessionFlags('{"laser":"yes"}')).toEqual(NO_SESSION_FLAGS);
    // A record written by 1.6.0 (with the removed events pause) still reads its laser flag.
    expect(parseSessionFlags('{"laser":true,"eventsPaused":true}')).toEqual({ laser: true });
  });

  it('round trip through storage, holding one boolean and nothing else', () => {
    const store = memory();
    expect(writeSessionFlags(() => store, { laser: true })).toBe(true);
    expect(JSON.parse(store.data.get(SESSION_FLAGS_KEY) ?? '{}')).toEqual({ laser: true });
    expect(readSessionFlags(() => store)).toEqual({ laser: true });
    writeSessionFlags(() => store, NO_SESSION_FLAGS);
    expect(readSessionFlags(() => store)).toEqual(NO_SESSION_FLAGS);
  });

  it('survive blocked storage', () => {
    const blocked = (): StorageLike => {
      throw new Error('SecurityError');
    };
    expect(readSessionFlags(blocked)).toEqual(NO_SESSION_FLAGS);
    expect(writeSessionFlags(blocked, { laser: true })).toBe(false);
    expect(writeSessionFlags(() => null, { laser: true })).toBe(false);
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('x');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(readSessionFlags(() => throwing)).toEqual(NO_SESSION_FLAGS);
    expect(writeSessionFlags(() => throwing, { laser: false })).toBe(false);
  });
});
