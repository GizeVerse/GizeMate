// build/afterSign.cjs gives Windows the display name: the exe's version strings, and electron-builder's
// in-memory productName, from which the NSIS target (built after the hook) takes its window titles, branding
// line, messages and version resource. Runs the real hook on a generated, empty PE file; no installer is built.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import type * as ResEdit from 'resedit';
import { afterEach, describe, expect, it } from 'vitest';
import { BRAND } from '../../../src/shared/brand';
import { IDENTITY } from '../../../src/shared/identity';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const require = createRequire(import.meta.url);
const { NtExecutable, NtExecutableResource, Resource } = require('resedit') as typeof ResEdit;
const hook = require(path.join(ROOT, 'build', 'afterSign.cjs')) as { default: (context: unknown) => Promise<void> };

const LANG = { lang: 0x0409, codepage: 1200 };
let dir: string | null = null;

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

function context(platform: string): { appInfo: { productName: string; productFilename: string; sanitizedProductName: string }; run: () => Promise<void>; exe: string } {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gizemate-aftersign-'));
  const exe = path.join(dir, `${IDENTITY.windowsExecutable}.exe`);
  const executable = NtExecutable.createEmpty(false, false);
  const res = NtExecutableResource.from(executable);
  const info = Resource.VersionInfo.createEmpty();
  info.setStringValues(LANG, { FileDescription: IDENTITY.productName, ProductName: IDENTITY.productName });
  info.outputToResourceEntries(res.entries);
  res.outputResource(executable);
  fs.writeFileSync(exe, Buffer.from(executable.generate()));
  const appInfo = { productName: IDENTITY.productName as string, productFilename: IDENTITY.windowsExecutable as string, sanitizedProductName: IDENTITY.productName as string };
  const packager = { platformSpecificBuildOptions: { executableName: IDENTITY.windowsExecutable }, appInfo };
  return { appInfo, exe, run: () => hook.default({ electronPlatformName: platform, appOutDir: dir, packager }) };
}

function versionStrings(exe: string): Record<string, string> {
  const res = NtExecutableResource.from(NtExecutable.from(fs.readFileSync(exe)));
  return Resource.VersionInfo.fromEntries(res.entries)[0]!.getStringValues(LANG);
}

describe('afterSign: the Windows display name', () => {
  it('names the exe and the installer GizeMate and leaves every identifying name alone', async () => {
    const c = context('win32');
    await c.run();
    expect(versionStrings(c.exe)).toMatchObject({ FileDescription: BRAND.installedName, ProductName: BRAND.installedName });
    expect(c.appInfo.productName).toBe(BRAND.installedName);
    // Install folder, executable and data folder come from these; they must not follow the display name.
    expect(c.appInfo.productFilename).toBe(IDENTITY.windowsExecutable);
    expect(c.appInfo.sanitizedProductName).toBe(IDENTITY.productName);
  });

  it('does nothing on other platforms', async () => {
    const c = context('darwin');
    await c.run();
    expect(c.appInfo.productName).toBe(IDENTITY.productName);
    expect(versionStrings(c.exe).ProductName).toBe(IDENTITY.productName);
  });

  it('electron-builder still takes only display text from productName in the NSIS templates', () => {
    // If a future electron-builder used PRODUCT_NAME for a path or registry key, the override above would
    // change an install's identity: every use must be one of these display statements.
    const templates = path.join(ROOT, 'node_modules', 'app-builder-lib', 'templates', 'nsis');
    const walk = (d: string): string[] =>
      fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.(nsh|nsi)$/.test(e.name) ? [path.join(d, e.name)] : []));
    const uses = walk(templates).flatMap((file) =>
      fs
        .readFileSync(file, 'utf8')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.includes('${PRODUCT_NAME}')),
    );
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) expect(line).toMatch(/^(BrandingText |!searchreplace DoubleAmpersand |Name "|DetailPrint )/);
  });
});
