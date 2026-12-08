// Portable edition rules (src/main/lifecycle/portable.ts). Pure, no Electron.
import { describe, expect, it } from 'vitest';
import {
  ensureWritableDir,
  isPortable,
  PORTABLE_DATA_FOLDER,
  PORTABLE_MARKER_FILE,
  portableDataDialog,
  portableUserDataDir,
  type PortableProbe,
} from '../../../src/main/lifecycle/portable';

const DIR = 'D:\\My Apps\\GizeMate 1.7.0 portable';
const EXE = `${DIR}\\DesktopCat.exe`;
const probe = (over: Partial<PortableProbe> = {}, files: string[] = [`${DIR}\\${PORTABLE_MARKER_FILE}`]): PortableProbe => ({
  packaged: true,
  platform: 'win32',
  execPath: EXE,
  isFile: (p) => files.includes(p),
  ...over,
});

describe('portable edition detection', () => {
  it('is on for a packaged Windows build with the marker next to the exe (path with spaces)', () => {
    expect(isPortable(probe())).toBe(true);
    expect(portableUserDataDir(probe())).toBe(`${DIR}\\${PORTABLE_DATA_FOLDER}`);
  });
  it('is off without the marker (installed copy, release/win-unpacked)', () => {
    expect(isPortable(probe({}, []))).toBe(false);
    expect(portableUserDataDir(probe({}, []))).toBeNull();
  });
  it('is off when unpackaged (npm run dev) or not on Windows, even with a marker', () => {
    expect(isPortable(probe({ packaged: false }))).toBe(false);
    expect(isPortable(probe({ platform: 'darwin' }))).toBe(false);
    expect(isPortable(probe({ platform: 'linux' }))).toBe(false);
  });
  it('only looks next to the exe, not in parent folders', () => {
    expect(isPortable(probe({}, [`D:\\My Apps\\${PORTABLE_MARKER_FILE}`]))).toBe(false);
  });
  it('explains an unwritable folder without falling back silently', () => {
    const d = portableDataDialog(`${DIR}\\${PORTABLE_DATA_FOLDER}`, 'EPERM');
    expect(d.message).toContain(PORTABLE_DATA_FOLDER);
    expect(d.message).toContain('EPERM');
  });
});

describe('portable data folder write probe', () => {
  const calls: string[] = [];
  const fsLike = (failOn?: 'mkdirSync' | 'writeFileSync') => ({
    mkdirSync: (p: string) => {
      calls.push(`mkdir ${p}`);
      if (failOn === 'mkdirSync') throw new Error('EPERM mkdir');
    },
    writeFileSync: (p: string) => {
      calls.push(`write ${p}`);
      if (failOn === 'writeFileSync') throw new Error('EPERM write');
    },
    rmSync: (p: string) => {
      calls.push(`rm ${p}`);
    },
  });
  it('creates the folder, writes a probe file and removes it', () => {
    calls.length = 0;
    ensureWritableDir('D:\\x\\GizeMate-Data', fsLike());
    expect(calls).toEqual(['mkdir D:\\x\\GizeMate-Data', 'write D:\\x\\GizeMate-Data\\.write-probe', 'rm D:\\x\\GizeMate-Data\\.write-probe']);
  });
  it('throws when an existing folder refuses writes (the case accessSync misses on Windows)', () => {
    expect(() => ensureWritableDir('D:\\x', fsLike('writeFileSync'))).toThrow('EPERM write');
    expect(() => ensureWritableDir('D:\\x', fsLike('mkdirSync'))).toThrow('EPERM mkdir');
  });
});
