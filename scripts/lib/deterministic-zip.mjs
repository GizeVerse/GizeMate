// A small ZIP writer whose output depends only on the entry names, their bytes and the given time:
// no directory entries, no extra fields, ordinal entry order, UTF-8 names. Used by package-portable.mjs
// so that the same files give the same ZIP (and the same published SHA-256). No ZIP64: it refuses
// archives that would need it.
import fs from 'node:fs';
import zlib from 'node:zlib';

const LIMIT = 0xffffffff;

function dosDateTime(date) {
  const year = Math.max(1980, date.getUTCFullYear());
  return {
    time: (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1),
    day: ((year - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate(),
  };
}

/**
 * @param {string} zipPath output file (overwritten)
 * @param {{ name: string, read: () => Buffer }[]} entries names use forward slashes
 * @param {Date} when stamped on every entry
 */
export function writeDeterministicZip(zipPath, entries, when) {
  if (entries.length > 0xfffe) throw new Error('too many files for a ZIP without ZIP64');
  const sorted = [...entries].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const { time, day } = dosDateTime(when);
  const central = [];
  const fd = fs.openSync(zipPath, 'w');
  let offset = 0;
  const write = (buf) => {
    fs.writeSync(fd, buf);
    offset += buf.length;
    if (offset > LIMIT) throw new Error('archive too large for a ZIP without ZIP64');
  };
  try {
    for (const entry of sorted) {
      const name = Buffer.from(entry.name, 'utf8');
      const data = entry.read();
      const deflated = zlib.deflateRawSync(data, { level: 9 });
      const stored = deflated.length >= data.length;
      const body = stored ? data : deflated;
      const crc = zlib.crc32(data) >>> 0;
      const at = offset;
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4); // version needed
      local.writeUInt16LE(0x0800, 6); // UTF-8 names
      local.writeUInt16LE(stored ? 0 : 8, 8);
      local.writeUInt16LE(time, 10);
      local.writeUInt16LE(day, 12);
      local.writeUInt32LE(crc, 14);
      local.writeUInt32LE(body.length, 18);
      local.writeUInt32LE(data.length, 22);
      local.writeUInt16LE(name.length, 26);
      write(local);
      write(name);
      write(body);
      const head = Buffer.alloc(46);
      head.writeUInt32LE(0x02014b50, 0);
      head.writeUInt16LE(20, 4); // version made by (FAT)
      local.copy(head, 6, 4, 30); // version needed .. name length (same layout)
      head.writeUInt32LE(at, 42);
      central.push(head, name);
    }
    const start = offset;
    for (const part of central) write(part);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(sorted.length, 8);
    end.writeUInt16LE(sorted.length, 10);
    end.writeUInt32LE(offset - start, 12);
    end.writeUInt32LE(start, 16);
    write(end);
  } finally {
    fs.closeSync(fd);
  }
}
