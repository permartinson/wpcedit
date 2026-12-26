// Reads the parts of a Furnace file that the tests look at. It is written from
// the description of the format, and doesn't use src/helpers/furnaceFile.js:
// https://github.com/tildearrow/furnace/blob/master/papers/format.md
import { inflateSync } from 'node:zlib';

const text = (bytes) => new TextDecoder().decode(bytes);

// { version, ticksPerRow, rowSeconds, patternLength, orderCount, chips,
// title, instruments, samples, patterns }. The patterns have
// { channel, index, rows }, and a row that isn't empty is
// { row, note, instrument, volume, effects }.
export function readFurnaceFile(packed) {
  const bytes = new Uint8Array(inflateSync(packed));
  const view = new DataView(bytes.buffer);
  if (text(bytes.subarray(0, 16)) !== '-Furnace module-') {
    throw new Error('Not a Furnace file');
  }
  const blocks = readBlocks(bytes, view);
  const find = (id) => blocks.filter((block) => block.id === id);
  const info = view.getUint32(20, true) + 8;
  const chips = [...bytes.subarray(info + 24, info + 56)].filter((chip) => chip > 0);
  return {
    version: view.getUint16(16, true),
    ticksPerRow: bytes[info + 1],
    rowSeconds: bytes[info + 1] / view.getFloat32(info + 4, true),
    patternLength: view.getUint16(info + 8, true),
    orderCount: view.getUint16(info + 10, true),
    chips,
    title: readText(bytes, info + 248),
    // The name is in the first feature of an instrument: NA, its size, the text
    instruments: find('INS2').map(({ start }) => readText(bytes, start + 8)),
    samples: find('SMP2').map(({ start }) => {
      const name = readText(bytes, start);
      return { name, length: view.getUint32(start + name.length + 1, true) };
    }),
    patterns: find('PATN').map(({ start }) => ({
      channel: bytes[start + 1], index: view.getUint16(start + 2, true), rows: readRows(bytes, start + 5),
    })),
  };
}

function readBlocks(bytes, view) {
  const blocks = [];
  let position = 32;
  while (position < bytes.length) {
    const size = view.getUint32(position + 4, true);
    blocks.push({ id: text(bytes.subarray(position, position + 4)), start: position + 8 });
    position += 8 + size;
  }
  return blocks;
}

const readText = (bytes, start) => text(bytes.subarray(start, bytes.indexOf(0, start)));

function readRows(bytes, start) {
  const rows = [];
  let position = start;
  for (let row = 0; bytes[position] !== 0xff; row++) {
    const mask = bytes[position++];
    const next = (bit) => (mask & bit ? bytes[position++] : undefined);
    const effectMasks = [mask & 1 << 5 ? bytes[position++] : 0, mask & 1 << 6 ? bytes[position++] : 0];
    const cell = { row, note: next(1), instrument: next(2), volume: next(4), effects: {} };
    const parts = effectMasks[0] | effectMasks[1] << 8;
    for (let i = 0; i < 8; i++) {
      const [hasCode, hasValue] = [parts & 1 << 2 * i, parts & 2 << 2 * i];
      const code = hasCode ? bytes[position++] : undefined;
      const value = hasValue ? bytes[position++] : undefined;
      if (code !== undefined) {
        cell.effects[code] = value;
      }
    }
    if (mask > 0) {
      rows.push(cell);
    }
  }
  return rows;
}
