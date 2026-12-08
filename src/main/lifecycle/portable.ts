// Portable edition (Windows ZIP, experimental). Pure functions.
//
// Portable mode is on only for a packaged Windows build with the marker file next to the exe. The
// portable ZIP ships the marker; the NSIS installer never does (it is added to the ZIP's staging
// folder by scripts/package-portable.mjs, never to release/win-unpacked). In portable mode:
//  - userData is `<exe folder>\GizeMate-Data` instead of %APPDATA%\Desktop Cat (settings, cat state,
//    characters, DPAPI-encrypted secrets, logs, Chromium profile). Because the single-instance lock
//    is keyed on userData, a portable copy runs independently of an installed copy.
//  - the startup (Run key) write gate stays closed (loginItem.ts `portable`), so a portable copy never
//    registers, changes or removes a startup entry, even if an uninstaller sits next to it.
// An explicit DESKTOP_CAT_USER_DATA / --user-data-dir= override still wins (tests, power users).
import path from 'node:path';

export const PORTABLE_MARKER_FILE = 'GizeMate-Portable.txt';
export const PORTABLE_DATA_FOLDER = 'GizeMate-Data';

export interface PortableProbe {
  packaged: boolean;
  platform: string;
  execPath: string;
  /** True when a regular file exists at the path. Must never throw. */
  isFile: (p: string) => boolean;
}

/** True when this process is the portable edition. */
export function isPortable(p: PortableProbe): boolean {
  if (!p.packaged || p.platform !== 'win32' || !p.execPath) return false;
  return p.isFile(path.win32.join(path.win32.dirname(p.execPath), PORTABLE_MARKER_FILE));
}

/** The portable data folder for this process, or null when not portable. */
export function portableUserDataDir(p: PortableProbe): string | null {
  return isPortable(p) ? path.win32.join(path.win32.dirname(p.execPath), PORTABLE_DATA_FOLDER) : null;
}

/** The file system calls the write probe needs (node:fs in the app). */
export interface ProbeFs {
  mkdirSync(dir: string, opts: { recursive: true }): unknown;
  writeFileSync(file: string, data: string): void;
  rmSync(file: string, opts: { force: true }): void;
}

/**
 * Creates the data folder and proves it can be written, by writing a file. (`fs.accessSync(W_OK)` on
 * Windows only reads the read-only attribute and misses access rules.) Throws when it cannot.
 */
export function ensureWritableDir(dir: string, fsLike: ProbeFs): void {
  fsLike.mkdirSync(dir, { recursive: true });
  const probe = path.win32.join(dir, '.write-probe');
  fsLike.writeFileSync(probe, '');
  fsLike.rmSync(probe, { force: true });
}

/** Shown (then the app exits) when the portable data folder cannot be written: never a silent fallback to %APPDATA%. */
export function portableDataDialog(dir: string, error: string): { title: string; message: string } {
  return {
    title: 'GizeMate Portable cannot save its data',
    // Electron titles an error box shown before the app is ready just "Error", so the message names the app.
    message:
      `GizeMate Portable cannot save its data.\n\nIt keeps its data next to the app, in:\n${dir}\n\n` +
      `That folder could not be written (${error}).\n\n` +
      'Move the extracted GizeMate folder to a place you can write to (for example Documents or a USB drive, ' +
      'not Program Files and not inside the ZIP viewer) and start it again.',
  };
}
