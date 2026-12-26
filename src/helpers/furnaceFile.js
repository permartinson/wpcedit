// Writes files for Furnace (https://github.com/tildearrow/furnace), a program
// for music on old sound chips. This knows the format and the few chips that
// are needed here. What goes into a song is decided in trackToFurnace.js.
//
// A song is { title, author, system, rowLength, ticksPerRow, patternLength,
// orderCount, channels, chipVolumes, instruments, samples, effectColumns }:
// - `rowLength` is in seconds.
// - `channels` has a Map for each channel, from the number of the row to
//   { note, instrument, volume, effects: [[code, value]] }, where what is
//   missing isn't changed. A note is a MIDI number (60 is C4) or NOTE_OFF.
// - `chipVolumes` has the volume of the YM2151, which has the first eight
//   channels, and of the chip of each channel after them. 1 is normal.
// - `instruments` has { name, registers, operators } for the YM2151 or
//   { name, sample } for a sampled sound.
// - `samples` has { name, sampleRate, samples }.
//
// The format: https://github.com/tildearrow/furnace/blob/master/papers/format.md
const FORMAT_VERSION = 181;
const YM2151 = 0x82;
const PCM = 0xc0;
export const YM2151_CHANNELS = 8;
export const NOTE_OFF = 'off';

const CHIP_SLOTS = 32;
const HEADER_SIZE = 32;
// C4 has this number in the patterns, and 60 as a MIDI number
const NOTE_OFFSET = 48;
const NOTE_OFF_CODE = 180;
const OPERATORS = 4;
const instrumentTypes = { ym2151: 33, sample: 4 };
// Furnace has the detune from -3 to 3 as 0 to 6, and the chip has the sign in bit 2
const detunes = [3, 4, 5, 6, 3, 2, 1, 0];

const encoder = new TextEncoder();
const text = (string) => [...encoder.encode(string.replaceAll('\0', '')), 0];
const littleEndian = (size, method) => (...values) => {
    const view = new DataView(new ArrayBuffer(size * values.length));
    values.forEach((value, i) => view[method](i * size, value, true));
    return [...new Uint8Array(view.buffer)];
};
const uint16 = littleEndian(2, 'setUint16');
const uint32 = littleEndian(4, 'setUint32');
const int32 = littleEndian(4, 'setInt32');
const float = littleEndian(4, 'setFloat32');
const fill = (count, value = 0) => Array(count).fill(value);
const range = (count) => Array.from({ length: count }, (_, i) => i);

function join(parts) {
    const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let position = 0;
    for (const part of parts) {
        bytes.set(part, position);
        position += part.length;
    }
    return bytes;
}

function block(id, ...parts) {
    const data = join(parts);
    return join([encoder.encode(id), uint32(data.length), data]);
}

const feature = (id, data) => [...encoder.encode(id), ...uint16(data.length), ...data];

function writeInstrument(instrument) {
    const isSample = instrument.sample !== undefined;
    const type = isSample ? instrumentTypes.sample : instrumentTypes.ym2151;
    const settings = isSample ? feature('SM', [...uint16(instrument.sample), 0, 31]) : feature('FM', fmSettings(instrument));
    return block('INS2', uint16(FORMAT_VERSION, type), feature('NA', text(instrument.name)), settings, encoder.encode('EN'), [0, 0]);
}

// `registers` are those of a channel in the order of the chip: 20, 38, and
// then 40, 60 ... E0 for the operators M1, M2, C1 and C2. `operators` has a
// bit for each of those that are on.
function fmSettings({ registers, operators }) {
    const [connection, sensitivity, ...rest] = registers;
    const settings = range(OPERATORS).flatMap((operator) => {
        const [tuning, level, attack, decay, sustain, release] = range(6).map((kind) => rest[kind * OPERATORS + operator]);
        return [
            detunes[(tuning >> 4) & 7] << 4 | tuning & 0x0f,
            level & 0x7f,
            attack & 0xdf,
            decay & 0x9f,
            // Bits 5 and 6 are for other chips
            0x40 | sustain & 0x1f,
            release,
            0,
            (sustain >> 6) << 3,
        ];
    });
    return [
        operators << 4 | OPERATORS,
        (connection & 7) << 4 | (connection >> 3) & 7,
        (sensitivity & 3) << 3 | (sensitivity >> 4) & 7,
        0x20,
        ...settings,
    ];
}

function writeSample({ name, sampleRate, samples }) {
    const DEPTH = 16;
    const NO_LOOP = -1;
    return block(
        'SMP2', text(name), uint32(samples.length, sampleRate, sampleRate), [DEPTH, 0, 0, 0], int32(NO_LOOP, NO_LOOP), fill(16, 0xff),
        new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength),
    );
}

const noteCode = (note) => (note === NOTE_OFF ? NOTE_OFF_CODE : Math.max(0, Math.min(NOTE_OFF_CODE - 1, note + NOTE_OFFSET)));

function writeCell({ note, instrument, volume, effects = [] }) {
    const isThere = (value) => value !== undefined;
    // Two bits for each effect: its code and its value
    const some = (from) => effects.slice(from, from + 4).reduce((bits, _, i) => bits | 3 << (2 * i), 0);
    const [first, last] = [some(0), some(4)];
    const bits = [isThere(note), isThere(instrument), isThere(volume), false, false, first > 0, last > 0];
    return [
        bits.reduce((sum, bit, i) => sum | (bit ? 1 << i : 0), 0),
        ...(first > 0 ? [first] : []),
        ...(last > 0 ? [last] : []),
        ...(isThere(note) ? [noteCode(note)] : []),
        ...(isThere(instrument) ? [instrument] : []),
        ...(isThere(volume) ? [volume] : []),
        ...effects.flat(),
    ];
}

function writeRows(cells, start, length) {
    const END = 0xff;
    const EMPTY = 0;
    const rows = range(length).map((i) => (cells.has(start + i) ? writeCell(cells.get(start + i)) : [EMPTY]));
    return [...rows.flat(), END];
}

// The patterns of a channel, and the number of the pattern for each order.
// Those that are the same are written once.
function writePatterns(cells, channel, { orderCount, patternLength }) {
    const patterns = new Map();
    const orders = range(orderCount).map((order) => {
        const rows = writeRows(cells, order * patternLength, patternLength);
        const key = rows.join();
        if (!patterns.has(key)) {
            const number = patterns.size;
            patterns.set(key, { number, bytes: block('PATN', [0, channel], uint16(number), text(''), rows) });
        }
        return patterns.get(key).number;
    });
    return { orders, blocks: [...patterns.values()].map(({ bytes }) => bytes) };
}

function writeInfo(song, { chips, orders, counts, pointers, directories }) {
    const { ticksPerRow, rowLength, patternLength, orderCount, effectColumns } = song;
    const channelCount = song.channels.length;
    const speeds = [1, ticksPerRow, ...fill(15, ticksPerRow)];
    // Named as in the description of the format, in the same order
    const linearPitch = 2;
    const compatibility = [0, linearPitch, 2, 1, ...fill(4), 1, 1, ...fill(8), 1, 1];
    const moreCompatibility = [
        ...fill(5), 1, ...fill(3), 1, 0, 1, 0, 4, 0, 0, 1, 1, ...fill(4), 2, 0, 1, ...fill(3),
    ];
    return block(
        'INFO',
        [0, ticksPerRow, ticksPerRow, 1], float(ticksPerRow / rowLength), uint16(patternLength, orderCount), [4, 16],
        uint16(counts.instruments, 0, counts.samples), uint32(counts.patterns),
        chips, fill(CHIP_SLOTS - chips.length), fill(CHIP_SLOTS, 64), fill(CHIP_SLOTS), fill(CHIP_SLOTS * 4),
        text(song.title), text(song.author), float(440), compatibility,
        uint32(...pointers),
        orders.flat(),
        effectColumns, fill(channelCount, 1), fill(channelCount), fill(channelCount * 2),
        text(''), float(1), moreCompatibility,
        uint16(150, 150), text(''), text(''), fill(4),
        text(song.system), text(''), ...range(4).map(() => text('')),
        song.chipVolumes.flatMap((volume) => float(volume, 0, 0)),
        uint32(0), [1], fill(8), speeds, [0], uint32(...directories),
    );
}

// The song as a file, without packing
export function writeSong(song) {
    const { instruments, samples, channels } = song;
    const patterns = channels.map((cells, channel) => writePatterns(cells, channel, song));
    const blocks = [...instruments.map(writeInstrument), ...samples.map(writeSample), ...patterns.flatMap((channel) => channel.blocks)];
    const directory = block('ADIR', uint32(0));
    const about = {
        chips: [YM2151, ...fill(channels.length - YM2151_CHANNELS, PCM)],
        orders: patterns.map(({ orders }) => orders),
        counts: { instruments: instruments.length, samples: samples.length, patterns: blocks.length - instruments.length - samples.length },
    };
    // The pointers take the same space whatever they are
    const { length } = writeInfo(song, { ...about, pointers: fill(blocks.length), directories: fill(3) });
    let end = HEADER_SIZE + length;
    const pointers = blocks.map((bytes) => (end += bytes.length) - bytes.length);
    const directories = range(3).map((i) => end + i * directory.length);
    return join([
        encoder.encode('-Furnace module-'), uint16(FORMAT_VERSION, 0), uint32(HEADER_SIZE), fill(8),
        writeInfo(song, { ...about, pointers, directories }), ...blocks, directory, directory, directory,
    ]);
}

// The file as Furnace saves it: packed with zlib
export async function packSong(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}
