// The portable ZIP writer: same inputs give the same bytes, and the archive reads back exactly.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JS build script without types
import { writeDeterministicZip } from '../../../scripts/lib/deterministic-zip.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-zip-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const when = new Date('2026-12-08T10:20:30Z');
const files: Record<string, Buffer> = {
  'root/b.txt': Buffer.from('hello hello hello hello hello'),
  'root/a.bin': Buffer.from([0, 255, 1, 254]),
  'root/ığş 测.txt': Buffer.from('unicode name'),
};
const entries = (names: string[]) => names.map((name) => ({ name, read: () => files[name] as Buffer }));

/** Minimal reader: walks the central directory. */
function readZip(zip: Buffer): { name: string; data: Buffer }[] {
  const end = zip.length - 22;
  expect(zip.readUInt32LE(end)).toBe(0x06054b50);
  let at = zip.readUInt32LE(end + 16);
  return Array.from({ length: zip.readUInt16LE(end + 10) }, () => {
    expect(zip.readUInt32LE(at)).toBe(0x02014b50);
    const method = zip.readUInt16LE(at + 10);
    const crc = zip.readUInt32LE(at + 16);
    const size = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    const bodyAt = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const body = zip.subarray(bodyAt, bodyAt + size);
    const data = method === 8 ? zlib.inflateRawSync(body) : Buffer.from(body);
    expect(zlib.crc32(data) >>> 0).toBe(crc);
    at += 46 + nameLength;
    return { name, data };
  });
}

describe('writeDeterministicZip', () => {
  it('writes identical bytes whatever order the entries are given in', () => {
    const one = path.join(dir, 'one.zip');
    const two = path.join(dir, 'two.zip');
    writeDeterministicZip(one, entries(['root/b.txt', 'root/a.bin', 'root/ığş 测.txt']), when);
    writeDeterministicZip(two, entries(['root/ığş 测.txt', 'root/a.bin', 'root/b.txt']), when);
    expect(fs.readFileSync(one).equals(fs.readFileSync(two))).toBe(true);
  });

  it('reads back every name and byte, in ordinal order', () => {
    const zip = path.join(dir, 'read.zip');
    writeDeterministicZip(zip, entries(Object.keys(files)), when);
    const got = readZip(fs.readFileSync(zip));
    expect(got.map((e) => e.name)).toEqual(['root/a.bin', 'root/b.txt', 'root/ığş 测.txt']);
    for (const e of got) expect(e.data.equals(files[e.name] as Buffer)).toBe(true);
  });
});
