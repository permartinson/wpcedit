// Makes small zip files for the tests, so that they also run without ROM
// files. Used by both Vitest and Playwright.
import { crc32, deflateRawSync } from 'node:zlib';

const number = (value, size) => Array.from({ length: size }, (_, i) => Math.floor(value / 256 ** i) & 0xff);

// Packs with implode (method 6), in the simplest way: every code is 6 bits,
// and there are only single bytes and copies of the byte before, 3 or 4 long.
export function implode(bytes) {
  const bits = [];
  const put = (value, count) => {
    for (let i = 0; i < count; i++) bits.push((value >> i) & 1);
  };
  // The codes are written from their highest bit, and the last value has code 0
  const putCode = (value) => {
    for (let i = 5; i >= 0; i--) bits.push(((63 - value) >> i) & 1);
  };
  for (let i = 0; i < bytes.length;) {
    let length = 0;
    while (length < 4 && i > 0 && i + length < bytes.length && bytes[i + length] === bytes[i - 1]) length++;
    if (length >= 3) {
      put(0, 1);
      put(0, 6); // the low bits of the distance minus 1
      putCode(0); // and the high bits
      putCode(length - 2);
      i += length;
    } else {
      put(1, 1);
      put(bytes[i++], 8);
    }
  }
  // A tree of 64 values with 6 bits: 4 groups of 16
  const tree = [3, 0xf5, 0xf5, 0xf5, 0xf5];
  const packed = [];
  bits.forEach((bit, i) => { packed[i >> 3] = (packed[i >> 3] ?? 0) | (bit << (i & 7)); });
  return Uint8Array.from([...tree, ...tree, ...packed]);
}

const methods = {
  stored: [0, (bytes) => bytes],
  imploded: [6, implode],
  deflated: [8, deflateRawSync],
  unknown: [99, (bytes) => bytes],
};

// files: [{ name, bytes, method, flags, size, crc }]. Only name and bytes
// are needed; size and crc are for zips that say something that isn't true.
export function makeZip(files) {
  const parts = [];
  const directory = [];
  let position = 0;
  for (const { name, bytes, method = 'deflated', flags = 0, size = bytes.length, crc = crc32(bytes) } of files) {
    const [methodNumber, pack] = methods[method];
    const packed = pack(bytes);
    const nameBytes = Buffer.from(name);
    const about = [
      ...number(20, 2), ...number(flags, 2), ...number(methodNumber, 2), ...number(0, 4),
      ...number(crc, 4), ...number(packed.length, 4), ...number(size, 4),
      ...number(nameBytes.length, 2), ...number(0, 2),
    ];
    parts.push(Buffer.from([0x50, 0x4b, 3, 4, ...about]), nameBytes, packed);
    directory.push(
      Buffer.from([0x50, 0x4b, 1, 2, ...number(20, 2), ...about, ...number(0, 10), ...number(position, 4)]),
      nameBytes,
    );
    position += 30 + nameBytes.length + packed.length;
  }
  const list = Buffer.concat(directory);
  const end = [0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...number(files.length, 2), ...number(files.length, 2), ...number(list.length, 4), ...number(position, 4), 0, 0];
  return new Uint8Array(Buffer.concat([...parts, list, Buffer.from(end)]));
}
