// Unpacks "implode", a method of PKZIP 1 from 1989 that many old zip files
// with ROMs use, and that browsers can't read. Described in section 5.3 of
// https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT
//
// The data is a row of single bytes and copies of what has already been
// unpacked. Their codes come from two or three trees, stored first.

const LARGE_DICTIONARY = 2; // bits in the flags of the file
const LITERAL_TREE = 4;
const LONGEST_CODE = 16;
const LONGEST_LENGTH = 63; // a length that is followed by 8 more bits

class BitReader {
  constructor(bytes) {
    this.bytes = bytes;
    this.position = 0; // in bits
  }
  read(count) {
    let value = 0;
    for (let i = 0; i < count; i++) {
      const byte = this.bytes[this.position >> 3];
      if (byte === undefined) {
        throw new Error('the packed data ends too early');
      }
      value |= ((byte >> (this.position & 7)) & 1) << i;
      this.position++;
    }
    return value;
  }
}

// Reads a tree of `count` values. Returns a function that reads a value.
function readTree(reader, count) {
  const lengths = [];
  for (let n = reader.read(8) + 1; n > 0; n--) {
    const length = reader.read(4) + 1;
    const repeats = reader.read(4) + 1;
    lengths.push(...Array(repeats).fill(length));
  }
  if (lengths.length !== count) {
    throw new Error('a tree is damaged');
  }
  // The codes are given out from the longest to the shortest, and from the
  // last value to the first
  const values = lengths
    .map((length, value) => ({ length, value }))
    .sort((a, b) => b.length - a.length || b.value - a.value);
  const codes = new Map();
  const key = (length, code) => (length << LONGEST_CODE) | code;
  let code = 0;
  let step = 0;
  let previous = 0;
  for (const { length, value } of values) {
    code += step;
    if (length !== previous) {
      previous = length;
      step = 1 << (LONGEST_CODE - length);
    }
    codes.set(key(length, code >> (LONGEST_CODE - length)), value);
  }
  return () => {
    let read = 0;
    for (let length = 1; length <= LONGEST_CODE; length++) {
      read = (read << 1) | reader.read(1);
      const value = codes.get(key(length, read));
      if (value !== undefined) {
        return value;
      }
    }
    throw new Error('a code is damaged');
  };
}

// `size` is the size of the unpacked data, and `flags` those of the file in
// the zip. Throws an Error if the data is damaged.
export function explode(bytes, size, flags) {
  const reader = new BitReader(bytes);
  const hasLiteralTree = (flags & LITERAL_TREE) !== 0;
  const lowBits = flags & LARGE_DICTIONARY ? 7 : 6;
  const shortest = hasLiteralTree ? 3 : 2;
  const readLiteral = hasLiteralTree ? readTree(reader, 256) : () => reader.read(8);
  const readLength = readTree(reader, 64);
  const readDistance = readTree(reader, 64);

  const unpacked = new Uint8Array(size);
  let position = 0;
  while (position < size) {
    if (reader.read(1) === 1) {
      unpacked[position++] = readLiteral();
      continue;
    }
    const low = reader.read(lowBits);
    const distance = ((readDistance() << lowBits) | low) + 1;
    let length = readLength();
    if (length === LONGEST_LENGTH) {
      length += reader.read(8);
    }
    const end = Math.min(position + length + shortest, size);
    for (; position < end; position++) {
      // A copy from before the start gives zeros
      unpacked[position] = position >= distance ? unpacked[position - distance] : 0;
    }
  }
  return unpacked;
}
