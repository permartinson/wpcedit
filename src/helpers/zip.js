// Reads and writes zip files, without dependencies.
import { explode } from './explode.js';

const END_RECORD = 0x06054b50;
const END_RECORD_SIZE = 22;
const DIRECTORY_ENTRY = 0x02014b50;
const DIRECTORY_ENTRY_SIZE = 46;
const FILE_HEADER = 0x04034b50;
const FILE_HEADER_SIZE = 30;
const ENCRYPTED = 1; // a bit in the flags
const METHOD = { stored: 0, imploded: 6, deflated: 8 };

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value;
});

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// Whether a file starts like a zip (one with no files starts with its end)
export function isZip(bytes) {
  if (bytes.length < 4) {
    return false;
  }
  const start = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true);
  return start === FILE_HEADER || start === END_RECORD;
}

// Returns [{ name, bytes }], where the name has the folders in the zip. Only
// files that `isWanted(size)` says yes to are unpacked, so that manuals and
// pictures take no time.
// Throws an Error, whose message continues "The zip file can't be read: ".
export async function readZip(bytes, isWanted = () => true) {
  const files = [];
  for (const entry of readDirectory(bytes)) {
    if (isWanted(entry.size)) {
      files.push({ name: entry.name, bytes: await unpack(bytes, entry) });
    }
  }
  return files;
}

// The list of files is at the end of the zip
function readDirectory(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - END_RECORD_SIZE;
  while (end >= 0 && view.getUint32(end, true) !== END_RECORD) {
    end--;
  }
  if (end < 0) {
    throw new Error('the end of it is missing');
  }
  const entries = [];
  let position = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (position + DIRECTORY_ENTRY_SIZE > end || view.getUint32(position, true) !== DIRECTORY_ENTRY) {
      throw new Error('its list of files is damaged');
    }
    const number = (offset) => view.getUint32(position + offset, true);
    const short = (offset) => view.getUint16(position + offset, true);
    const nameStart = position + DIRECTORY_ENTRY_SIZE;
    entries.push({
      name: new TextDecoder().decode(bytes.subarray(nameStart, nameStart + short(28))),
      flags: short(8),
      method: short(10),
      crc: number(16),
      packedSize: number(20),
      size: number(24),
      position: number(42),
    });
    position = nameStart + short(28) + short(30) + short(32);
  }
  return entries;
}

async function unpack(bytes, { name, flags, method, crc, packedSize, size, position }) {
  if (flags & ENCRYPTED) {
    throw new Error(`${name} has a password`);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const isDamaged = position + FILE_HEADER_SIZE > bytes.length || view.getUint32(position, true) !== FILE_HEADER;
  const start = isDamaged
    ? bytes.length
    : position + FILE_HEADER_SIZE + view.getUint16(position + 26, true) + view.getUint16(position + 28, true);
  if (isDamaged || start + packedSize > bytes.length) {
    throw new Error(`${name} is damaged`);
  }
  const packed = bytes.subarray(start, start + packedSize);
  let unpacked;
  try {
    unpacked = await unpackData(packed, method, size, flags);
  } catch {
    throw new Error(`${name} is damaged`);
  }
  if (unpacked === null) {
    throw new Error(`${name} is packed with a method that WPC Edit doesn't know (${method})`);
  }
  if (unpacked.length !== size || crc32(unpacked) !== crc) {
    throw new Error(`${name} is damaged`);
  }
  return unpacked;
}

// Null for an unknown method
async function unpackData(packed, method, size, flags) {
  switch (method) {
    case METHOD.stored:
      return packed.slice();
    case METHOD.imploded:
      return explode(packed, size, flags);
    case METHOD.deflated:
      return inflateRaw(packed, size);
    default:
      return null;
  }
}

// Stops when more than `size` bytes come out, since that can only be a
// damaged file, or one made to fill the memory
async function inflateRaw(packed, size) {
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  // An error also comes to the reader below
  writer.write(packed).catch(() => {});
  writer.close().catch(() => {});
  const unpacked = new Uint8Array(size);
  const reader = stream.readable.getReader();
  let position = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return unpacked.subarray(0, position);
    }
    if (position + value.length > size) {
      reader.cancel().catch(() => {});
      throw new Error('more data than expected');
    }
    unpacked.set(value, position);
    position += value.length;
  }
}

const littleEndian = (size) => (value) => Array.from({ length: size }, (_, i) => (value >>> (8 * i)) & 0xff);
const uint16 = littleEndian(2);
const uint32 = littleEndian(4);
const VERSION = 20; // the version of the format that a program needs
const UTF8_NAMES = 0x800; // a bit in the flags

// Files from different folders can have the same name, and would replace each
// other when the zip is unpacked: the second "u2.rom" becomes "u2 (2).rom".
export function withUniqueNames(files) {
  const taken = new Set();
  return files.map((file) => {
    const [, base, extension] = file.name.match(/^(.*?)(\.[^.]*)?$/);
    let name = file.name;
    for (let number = 2; taken.has(name.toLowerCase()); number++) {
      name = `${base} (${number})${extension ?? ''}`;
    }
    taken.add(name.toLowerCase());
    return { ...file, name };
  });
}

// Makes a zip of [{ name, bytes }], as a list of parts for a Blob. The files
// are not packed: that takes long, and makes sounds only a little smaller.
export function writeZip(files) {
  const { date, time } = dosTime(new Date());
  const parts = [];
  const directory = [];
  let position = 0;
  for (const { name, bytes } of files) {
    const nameBytes = new TextEncoder().encode(name);
    const about = [
      ...uint16(VERSION), ...uint16(UTF8_NAMES), ...uint16(METHOD.stored), ...uint16(time), ...uint16(date),
      ...uint32(crc32(bytes)), ...uint32(bytes.length), ...uint32(bytes.length),
      ...uint16(nameBytes.length), ...uint16(0),
    ];
    const header = Uint8Array.from([...uint32(FILE_HEADER), ...about, ...nameBytes]);
    parts.push(header, bytes);
    directory.push(...uint32(DIRECTORY_ENTRY), ...uint16(VERSION), ...about, ...Array(10).fill(0), ...uint32(position), ...nameBytes);
    position += header.length + bytes.length;
  }
  const count = uint16(files.length);
  parts.push(Uint8Array.from([
    ...directory,
    ...uint32(END_RECORD), ...uint32(0), ...count, ...count, ...uint32(directory.length), ...uint32(position), ...uint16(0),
  ]));
  return parts;
}

function dosTime(now) {
  return {
    date: ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate(),
    time: (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1),
  };
}
