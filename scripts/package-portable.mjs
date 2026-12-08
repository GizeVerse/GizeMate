#!/usr/bin/env node
// Packs an electron-builder unpacked Windows build into the PORTABLE edition ZIP.
// Separate from the NSIS installers, which are built and named exactly as before. Nothing is executed
// from the build; the unpacked folder is only read and copied.
//
// Usage: node scripts/package-portable.mjs --arch <x64|arm64> [--dir <unpacked>] [--out <dir>] [--allow-dirty]
//   --dir     default release/win-unpacked (x64) or release/win-arm64-unpacked (arm64)
//   --out     default release/<version>/portable
//   --allow-dirty  package a tree with uncommitted changes (marked "-dirty"; never for release)
//
// Output (in --out):
//   GizeMate-<v>-win-<arch>-portable/               staging folder = the ZIP's single root folder
//     DesktopCat.exe, resources/, ...                the unpacked build, unchanged
//     GizeMate-Portable.txt                          marker: portable mode on (src/main/lifecycle/portable.ts)
//     README-PORTABLE.txt                            build/portable/README-PORTABLE.txt
//     LICENSE.txt, THIRD_PARTY_NOTICES.md            from the repository
//     BUILD-INFO.txt                                 version, source commit and toolchain
//     MANIFEST.sha256                                SHA-256 of every other file in the folder
//   GizeMate-<v>-win-<arch>-portable.zip            fixed order and commit time: same files, same ZIP
//   SHA256SUMS-portable.txt                          "<sha256>  <zip name>" for every portable ZIP in --out
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileReader, readAsarFile, readAsarHeader } from './check-win-payload.mjs';
import { writeDeterministicZip } from './lib/deterministic-zip.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};
const arch = opt('arch', '');
if (!['x64', 'arm64'].includes(arch)) fail('pass --arch x64 or --arch arm64');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const dir = path.resolve(opt('dir', path.join(root, 'release', arch === 'x64' ? 'win-unpacked' : 'win-arm64-unpacked')));
const out = path.resolve(opt('out', path.join(root, 'release', version, 'portable')));
const git = (...args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' }).stdout?.trim() ?? '';
const commit = git('rev-parse', 'HEAD');
const dirty = git('status', '--porcelain') !== '';
if (!commit) fail('git rev-parse failed: package from a git checkout, so the source can be recorded');
if (dirty && !argv.includes('--allow-dirty')) fail('the working tree has uncommitted changes; commit them or pass --allow-dirty');
const tag = git('tag', '--points-at', 'HEAD').split('\n')[0] ?? '';
const commitTime = new Date(git('show', '-s', '--format=%cI', 'HEAD'));
const electron = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'electron', 'package.json'), 'utf8')).version;
const name = `GizeMate-${version}-win-${arch}-portable${dirty ? '-dirty' : ''}`;

function fail(msg) {
  console.error(`package-portable: ${msg}`);
  process.exit(2);
}

// 1. The unpacked build must be this version and this architecture, and must not be an installed copy.
const exe = path.join(dir, 'DesktopCat.exe');
if (!fs.existsSync(exe)) fail(`${exe} not found (build with: npx electron-builder --win dir --${arch} --publish never)`);
const asar = path.join(dir, 'resources', 'app.asar');
const r = fileReader(asar);
let asarVersion;
try {
  asarVersion = JSON.parse(readAsarFile(r, readAsarHeader(r), 'package.json').toString('utf8')).version;
} finally {
  r.close();
}
if (asarVersion !== version) fail(`${asar} is version ${asarVersion}, the repository is ${version}`);
const machine = peMachine(exe);
const wantMachine = arch === 'x64' ? 0x8664 : 0xaa64;
if (machine !== wantMachine) fail(`${exe} is PE machine 0x${machine.toString(16)}, expected 0x${wantMachine.toString(16)} (${arch})`);
const uninstallers = fs.readdirSync(dir).filter((f) => /^uninstall/i.test(f));
if (uninstallers.length) fail(`${dir} contains ${uninstallers.join(', ')}: that is an installed copy, not a build output`);

// 2. Staging folder.
fs.mkdirSync(out, { recursive: true });
const stage = path.join(out, name);
fs.rmSync(stage, { recursive: true, force: true });
fs.cpSync(dir, stage, { recursive: true });
fs.writeFileSync(
  path.join(stage, 'GizeMate-Portable.txt'),
  [
    'GizeMate portable edition marker.',
    '',
    'While this file sits next to DesktopCat.exe, GizeMate runs as the portable edition:',
    '  - all of its data is stored in the GizeMate-Data folder next to this file,',
    '  - it never registers itself to start with Windows,',
    '  - it runs independently of an installed GizeMate (separate data, separate instance).',
    '',
    'Removing this file turns the copy into a normal GizeMate that uses %APPDATA%\\Desktop Cat,',
    'the same data as an installed GizeMate. Keep it.',
    '',
  ].join('\r\n'),
);
fs.copyFileSync(path.join(root, 'build', 'portable', 'README-PORTABLE.txt'), path.join(stage, 'README-PORTABLE.txt'));
fs.copyFileSync(path.join(root, 'LICENSE'), path.join(stage, 'LICENSE.txt'));
fs.copyFileSync(path.join(root, 'THIRD_PARTY_NOTICES.md'), path.join(stage, 'THIRD_PARTY_NOTICES.md'));

// 3. Build information, a manifest of every file (forward slashes, sorted), then the ZIP.
fs.writeFileSync(
  path.join(stage, 'BUILD-INFO.txt'),
  [
    'Product: GizeMate (Windows portable edition)',
    `Version: ${version}`,
    `Architecture: ${arch}`,
    `Source commit: ${commit}${dirty ? ' (with uncommitted changes)' : ''}`,
    `Source tag: ${tag || '(none)'}`,
    `Electron: ${electron}`,
    'Code signing: none (unsigned)',
    '',
  ].join('\r\n'),
);
const relative = (f) => path.relative(stage, f).split(path.sep).join('/');
const files = walk(stage).sort((a, b) => (relative(a) < relative(b) ? -1 : 1));
const manifest = files.map((f) => `${sha256(f)}  ${relative(f)}`);
fs.writeFileSync(path.join(stage, 'MANIFEST.sha256'), `${manifest.join('\n')}\n`);

const zip = path.join(out, `${name}.zip`);
fs.rmSync(zip, { force: true });
writeDeterministicZip(
  zip,
  walk(stage).map((f) => ({ name: `${name}/${relative(f)}`, read: () => fs.readFileSync(f) })),
  commitTime,
);

// 4. Checksums over every portable ZIP in the output folder.
const zips = fs.readdirSync(out).filter((f) => /-portable(-dirty)?\.zip$/i.test(f)).sort();
const sums = zips.map((z) => `${sha256(path.join(out, z))}  ${z}`);
fs.writeFileSync(path.join(out, 'SHA256SUMS-portable.txt'), `${sums.join('\n')}\n`);
console.log(`portable ${arch}: ${zip} (${fs.statSync(zip).size} bytes, ${files.length + 1} files)`);
console.log(`sha256:  ${sha256(zip)}`);

function walk(d) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
}
function sha256(f) {
  return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
}
function peMachine(f) {
  const fd = fs.openSync(f, 'r');
  try {
    const head = Buffer.alloc(0x400);
    fs.readSync(fd, head, 0, head.length, 0);
    const pe = head.readUInt32LE(0x3c);
    const sig = Buffer.alloc(6);
    fs.readSync(fd, sig, 0, 6, pe);
    if (sig.toString('latin1', 0, 4) !== 'PE\0\0') fail(`${f} is not a PE file`);
    return sig.readUInt16LE(4);
  } finally {
    fs.closeSync(fd);
  }
}
