// The only user-facing product name is GizeMate. This fails when an earlier display name appears in anything a
// user can read: the string catalogues (settings window, shared i18n, web and Android hosts), the pages, the
// Android resources, the installer, the package metadata, the generated notices page and the CI file names.
//
// Frozen technical identifiers and storage paths (src/shared/identity.ts) keep their spelling. Every place one
// of them still contains an earlier name is listed here explicitly; anything else fails.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { STRING_TABLES } from '../../../src/renderer/settings/strings';
import { ACTION_MESSAGES } from '../../../src/shared/i18n/actionMessages';
import { en, tr } from '../../../src/shared/i18n';
import { systemEn, systemTr } from '../../../src/shared/i18n/system';
import { IDENTITY } from '../../../src/shared/identity';
import { WEB_STRING_TABLES } from '../../../src/web/strings';
// @ts-expect-error -- a plain script module without types
import { renderLicensesHtml } from '../../../scripts/web-licenses.mjs';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/**
 * The earlier display names as people read them. Identifiers spelled without a space or in lower case
 * (DesktopCat.exe, desktop-cat://, gizecat.web.cat.v1, window.desktopCat) are not display names and do not match.
 */
const FORMER = [/desktop[ \u00a0]cat/i, /Desktop[-_]Cat/, /GizeCat/, /Gize[ \u00a0-]Cat/i];
const hasFormer = (text: string): boolean => FORMER.some((re) => re.test(text));

function filesUnder(rel: string, pick: RegExp): string[] {
  const dir = path.join(ROOT, rel);
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const child = `${rel}/${e.name}`;
    if (e.isDirectory()) return filesUnder(child, pick);
    return pick.test(e.name) ? [child] : [];
  });
}

/** Lines that are not whole-line comments, as "file:line: text". */
function codeLines(rel: string, comment: RegExp): Array<{ at: string; text: string }> {
  return read(rel)
    .split(/\r?\n/)
    .map((text, i) => ({ at: `${rel}:${i + 1}`, text: text.trim() }))
    .filter((l) => !comment.test(l.text));
}

/** The lines holding an earlier name once the allowed identifier spellings are taken out of them. */
function offenders(files: string[], comment: RegExp, allowed: readonly string[] = []): string[] {
  return files.flatMap((file) =>
    codeLines(file, comment)
      .filter((l) => hasFormer(allowed.reduce((text, a) => text.split(a).join(''), l.text)))
      .map((l) => `${l.at}: ${l.text.slice(0, 160)}`),
  );
}

/** Every string reachable in a catalogue; functions are called with placeholder arguments where they allow it. */
function strings(value: unknown, at: string, out: string[]): string[] {
  if (typeof value === 'string') {
    if (hasFormer(value)) out.push(`${at}: ${value}`);
  } else if (typeof value === 'function') {
    try {
      strings((value as (...args: unknown[]) => unknown)('x', 'y', 'z'), `${at}()`, out);
    } catch {
      // Needs typed arguments; its fixed text is covered by the source scan below.
    }
  } else if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) strings(v, `${at}.${k}`, out);
  }
  return out;
}

describe('no earlier product name where a user can read it', () => {
  it('the patterns catch the earlier names and leave the frozen identifiers alone', () => {
    for (const name of ['Desktop Cat', 'desktop cat', 'Desktop-Cat-Setup.exe', 'GizeCat', 'Gize Cat']) expect(hasFormer(name), name).toBe(true);
    for (const id of [IDENTITY.appId, IDENTITY.packageName, IDENTITY.scheme, IDENTITY.windowsExecutable, IDENTITY.uiaHelperExe, IDENTITY.androidApplicationId, IDENTITY.overlayGlobal, IDENTITY.env.userData]) {
      expect(hasFormer(id), id).toBe(false);
    }
  });

  it('string catalogues: settings window, shared i18n, web and Android hosts, in every language', () => {
    const found = strings({ settings: STRING_TABLES, i18n: { en, tr }, system: { systemEn, systemTr }, actions: ACTION_MESSAGES, web: WEB_STRING_TABLES }, 'S', []);
    expect(found).toEqual([]);
  });

  it('app source and pages: only identity.ts spells one, as the frozen product name and data folder', () => {
    const files = filesUnder('src', /\.(ts|html|css|webmanifest|json)$/);
    expect(files.length).toBeGreaterThan(100);
    const found = offenders(
      files.filter((f) => f !== 'src/shared/identity.ts'),
      /^(\/\/|\*|\/\*|<!--)/,
    );
    expect(found).toEqual([]);
    expect(codeLines('src/shared/identity.ts', /^(\/\/|\*|\/\*)/).filter((l) => hasFormer(l.text)).map((l) => l.text)).toEqual([
      `productName: '${IDENTITY.productName}',`,
      `userDataFolder: '${IDENTITY.userDataFolder}',`,
    ]);
  });

  it('Android: resources, manifest labels and the text the native code shows', () => {
    const xml = filesUnder('android/app/src', /\.xml$/).filter((f) => !f.includes('/assets/'));
    expect(xml.length).toBeGreaterThan(5);
    const found = xml.flatMap((file) => {
      const body = read(file).replace(/<!--[\s\S]*?-->/g, '');
      const shown = [
        ...[...body.matchAll(/<(string|item)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => m[2] ?? ''),
        ...[...body.matchAll(/android:(?:label|description|summary|title|text|contentDescription)="([^"]*)"/g)].map((m) => m[1] ?? ''),
      ];
      return shown.filter(hasFormer).map((text) => `${file}: ${text}`);
    });
    expect(found).toEqual([]);
    expect(offenders(filesUnder('android/app/src', /\.kt$/), /^(\/\/|\*|\/\*)/, ['Theme_GizeCat'])).toEqual([]);
    expect(offenders(['android/app/build.gradle.kts', 'android/settings.gradle.kts', 'android/version.properties'], /^(\/\/|\*|\/\*|#)/)).toEqual([]);
  });

  it('the installer: its messages and display names; only the frozen data folder path and product name remain', () => {
    expect(offenders(['build/installer.nsh'], /^;/, [`$APPDATA\\${IDENTITY.userDataFolder}`])).toEqual([]);
    expect(offenders(['electron-builder.yml'], /^#/, [`productName: ${IDENTITY.productName}`])).toEqual([]);
    expect(offenders(['package.json'], /^$/, [`"productName": "${IDENTITY.productName}"`])).toEqual([]);
    expect(offenders(['build/afterSign.cjs'], /^(\/\/|\*|\/\*)/)).toEqual([]);
  });

  it('the generated notices page, the packaged web read-me and the issue forms', () => {
    const page = (renderLicensesHtml as (o: { notices: string; apacheTerms: string }) => string)({ notices: read('THIRD_PARTY_NOTICES.md'), apacheTerms: read('src/web/apache-2.0.txt') });
    expect(page.split('\n').filter(hasFormer)).toEqual([]);
    expect(offenders(['scripts/package-web.mjs', 'scripts/web-licenses.mjs'], /^(\/\/|\*|\/\*)/)).toEqual([]);
    expect(offenders([...filesUnder('.github/ISSUE_TEMPLATE', /\.yml$/), '.github/pull_request_template.md'], /^#(?!#)/)).toEqual([]);
  });

  it('CI and release files: artifact names and titles; only the frozen bundle folder and old Apps-list name remain', () => {
    const workflows = filesUnder('.github/workflows', /\.yml$/);
    expect(offenders(workflows, /^#/, [`${IDENTITY.productName}.app`, `@('GizeMate', '${IDENTITY.productName}')`])).toEqual([]);
  });
});
