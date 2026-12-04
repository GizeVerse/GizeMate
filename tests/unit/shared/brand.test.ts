// Display names (ADR 0004 §9): the product is GizeMate wherever a user reads it; the frozen productName stays
// an identifier. Settings-window strings are covered by tests/unit/renderer/settings/branding.test.ts, and
// earlier display names by formerNames.test.ts.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LAUNCH_NOTICE } from '../../../src/main/lifecycle/loginItemNotice';
import { NO_SANDBOX_MESSAGE, NO_SANDBOX_TITLE } from '../../../src/main/platform/boot';
import { BRAND } from '../../../src/shared/brand';
import { CAT_CHARACTER } from '../../../src/shared/character';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (...parts: string[]): string => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');

describe('BRAND', () => {
  it('names the product, its platform and the installed name, and nothing else', () => {
    expect(BRAND).toEqual({ platform: 'GizeVerse', product: 'GizeMate', installedName: 'GizeMate' });
    expect(Object.isFrozen(BRAND)).toBe(true);
    expect(CAT_CHARACTER.displayName).toBe(BRAND.product);
  });

  it('installedName is what the installer really shows in Windows (shortcut, Apps list, exe description)', () => {
    const yml = read('electron-builder.yml');
    const value = (key: string): string | undefined => new RegExp(`^[ \\t]*${key}:[ \\t]*(.+?)[ \\t]*$`, 'm').exec(yml)?.[1];
    // productName is frozen (app.getName(), userData folder, install folder): it is NOT the installed name.
    expect(value('productName')).toBe('Desktop Cat');
    expect(value('shortcutName')).toBe(BRAND.installedName);
    expect(value('uninstallDisplayName')).toBe(BRAND.installedName);
    // The exe's FileDescription / ProductName (Task Manager › Startup apps) are set by the afterSign hook.
    expect(value('afterSign')).toBe('build/afterSign.cjs');
    expect(read('build/afterSign.cjs')).toContain(`const DISPLAY_NAME = '${BRAND.installedName}';`);
    // The installer file name carries the product name too.
    expect(value('artifactName')).toBeDefined();
    expect(yml).toContain('artifactName: GizeMate-Setup-${version}-${arch}.${ext}');
  });
});

describe('product name in the main process and the window titles', () => {
  it('dialogs and the startup notice say GizeMate', () => {
    expect(NO_SANDBOX_TITLE).toBe('GizeMate cannot start safely');
    expect(NO_SANDBOX_MESSAGE.startsWith('GizeMate was started with --no-sandbox')).toBe(true);
    expect(LAUNCH_NOTICE.title).toBe('GizeMate now starts with Windows');
  });

  it('window titles, the tray tooltip and the page titles use the product name', () => {
    // These modules construct Electron objects, so their source is checked.
    expect(read('src', 'main', 'overlay', 'overlayWindow.ts')).toContain('title: BRAND.product,');
    expect(read('src', 'main', 'settingsWindow.ts')).toContain('title: `${BRAND.product} — Settings`,');
    expect(read('src', 'main', 'tray.ts')).toContain('tray.setToolTip(BRAND.product);');
    expect(read('src', 'renderer', 'overlay', 'index.html')).toContain(`<title>${BRAND.product}</title>`);
    expect(read('src', 'renderer', 'settings', 'index.html')).toContain(`<title>${BRAND.product} Settings</title>`);
  });
});
