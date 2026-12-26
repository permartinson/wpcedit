// Reads the songs that Furnace saves (https://github.com/tildearrow/furnace),
// if they are for the YM2151. It is written from the description of the format:
// https://github.com/tildearrow/furnace/blob/master/papers/format.md
//
// A song is { title, ticksPerSecond, tempo, speeds, grooves, patternLength,
// orderCount, songCount, behavior, channels, ymStart, instruments, samples }:
// - `speeds` and `grooves` are lists of how many ticks the rows take, in turn.
//   Those that effects set are multiplied by `timeBase`.
// - `behavior` has how Furnace plays the song. It has changed over the years,
//   and a song keeps what it was made with.
// - `channels` has a Map for each channel, from the number of the row in the
//   whole song to { note, instrument, volume, effects: [[code, value]] }, as
//   for writeSong() in furnaceFile.js. The YM2151 has eight from `ymStart`.
// - `instruments` has { name, registers, operators, volumeScaling, hasMacros }
//   for the YM2151, { name, sample } for a sampled sound, or { name }.
import { NOTE_OFF } from './furnaceFile.js';
import { newVoice } from './furnaceVoice.js';

const SIGNATURE = '-Furnace module-';
const HEADER_SIZE = 32;
const OLDEST_VERSION = 157;
const NEW_INFO_VERSION = 240;
// The effect E5 got twice the range on the YM2151
const WIDE_PITCH_VERSION = 236;
// The channels of the chips that a song can have
const chipChannels = new Map([[0x82, 8], [0xc0, 1]]);
const YM2151 = 0x82;
const CHIP_SLOTS = 32;
const OPERATORS = 4;
const SPEEDS = 16;

const NOTE_OFFSET = 48;
const noteCodes = new Map([[180, NOTE_OFF], [181, NOTE_OFF], [182, undefined]]);
const RAW_FREQUENCY = 183;

const decoder = new TextDecoder();
const range = (count) => Array.from({ length: count }, (_, i) => i);

// Tells the user why a file can't be used
export class FurnaceFileError extends Error {}

const notASong = () => new FurnaceFileError('It isn\'t a song from Furnace, or it is damaged.');

class Reader {
    constructor(bytes, position = 0) {
        this.bytes = bytes;
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        this.position = position;
    }

    next(size) {
        const start = this.position;
        this.position += size;
        if (this.position > this.bytes.length) {
            throw notASong();
        }
        return start;
    }

    uint8() {
        return this.view.getUint8(this.next(1));
    }

    uint16() {
        return this.view.getUint16(this.next(2), true);
    }

    uint32() {
        return this.view.getUint32(this.next(4), true);
    }

    float() {
        return this.view.getFloat32(this.next(4), true);
    }

    array(count) {
        const start = this.next(count);
        return this.bytes.subarray(start, start + count);
    }

    pointers(count) {
        return range(count).map(() => this.uint32());
    }

    text() {
        const end = this.bytes.indexOf(0, this.position);
        if (end < 0) {
            throw notASong();
        }
        const text = decoder.decode(this.bytes.subarray(this.position, end));
        this.position = end + 1;
        return text;
    }

    texts(count) {
        return range(count).map(() => this.text());
    }

    // A reader for the block at a position, after its name and size
    block(position, ...names) {
        const reader = new Reader(this.bytes, position);
        if (!names.includes(decoder.decode(reader.array(4)))) {
            throw notASong();
        }
        reader.uint32();
        return reader;
    }
}

async function unpack(bytes) {
    try {
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
        return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch {
        throw notASong();
    }
}

const isSong = (bytes) => decoder.decode(bytes.subarray(0, SIGNATURE.length)) === SIGNATURE;

// `file` has the bytes as Furnace saved them. Throws a FurnaceFileError if it
// can't be used.
export async function readSong(file) {
    const bytes = isSong(file) ? file : await unpack(file);
    if (!isSong(bytes)) {
        throw notASong();
    }
    const reader = new Reader(bytes, SIGNATURE.length);
    const version = reader.uint16();
    if (version < OLDEST_VERSION) {
        throw new FurnaceFileError('It is from an old version of Furnace. Open it in a newer version, and save it there.');
    }
    reader.uint16();
    const start = reader.uint32();
    const { chips, pointers, ...info } = version < NEW_INFO_VERSION ? readOldInfo(reader, start || HEADER_SIZE, version) : readInfo(reader, start);
    const patterns = readPatterns(reader, pointers.patterns, version);
    return {
        ...info,
        ymStart: chips.slice(0, chips.indexOf(YM2151)).reduce((sum, chip) => sum + chipChannels.get(chip), 0),
        channels: info.orders.map((order, channel) => joinPatterns(order, patterns[channel], info.patternLength)),
        instruments: pointers.instruments.map((pointer) => readInstrument(reader.block(pointer, 'INS2'))),
        samples: pointers.samples.map((pointer) => ({ name: reader.block(pointer, 'SMP2').text() })),
    };
}

// How many channels the chips have together
function countChannels(chips) {
    if (chips.filter((chip) => chip === YM2151).length !== 1 || chips.some((chip) => !chipChannels.has(chip))) {
        throw new FurnaceFileError('It is for other sound chips. A song needs one YM2151, and can also have the chip "PCM DAC" for sampled sounds. An exported track has them.');
    }
    return chips.reduce((sum, chip) => sum + chipChannels.get(chip), 0);
}

const readOrders = (reader, channelCount, orderCount) => range(channelCount).map(() => [...reader.array(orderCount)]);

// The first block of a file before version 240. The order of everything is as
// in the description.
function readOldInfo(file, position, version) {
    const reader = file.block(position, 'INFO');
    const timeBase = reader.uint8() + 1;
    reader.array(3);
    const ticksPerSecond = reader.float();
    const [patternLength, orderCount] = [reader.uint16(), reader.uint16()];
    reader.array(2);
    const [instrumentCount, wavetableCount, sampleCount] = [reader.uint16(), reader.uint16(), reader.uint16()];
    const patternCount = reader.uint32();
    const chips = [...reader.array(CHIP_SLOTS)].filter((chip) => chip > 0);
    const channelCount = countChannels(chips);
    reader.array(2 * CHIP_SLOTS + 4 * CHIP_SLOTS);
    const [title] = reader.texts(2);
    reader.float();
    const flags = reader.array(20);
    const instruments = reader.pointers(instrumentCount);
    reader.pointers(wavetableCount);
    const pointers = { instruments, samples: reader.pointers(sampleCount), patterns: reader.pointers(patternCount) };
    const orders = readOrders(reader, channelCount, orderCount);
    reader.array(3 * channelCount);
    reader.texts(2 * channelCount + 1);
    reader.float();
    const moreFlags = reader.array(28);
    const tempo = [reader.uint16(), reader.uint16()];
    reader.texts(2);
    const songCount = 1 + reader.uint8();
    reader.array(3);
    reader.pointers(songCount - 1);
    reader.texts(6);
    reader.array(3 * 4 * chips.length);
    reader.pointers(reader.uint32());
    reader.array(1 + 8);
    const speeds = readSpeeds(reader, () => reader.uint8());
    const grooves = range(reader.uint8()).map(() => readSpeeds(reader, () => reader.uint8()));
    return {
        title, chips, pointers, ticksPerSecond, tempo, patternLength, orderCount, orders, songCount, timeBase, grooves,
        speeds: speeds.map((speed) => speed * timeBase),
        arpSpeed: 1,
        behavior: {
            pitchScale: version < WIDE_PITCH_VERSION ? 2 : 1,
            hasSharedArpSpeed: true,
            slideSpeed: moreFlags[13],
            delay: moreFlags[22],
            jump: moreFlags[23],
            ignoresLastJump: moreFlags[3] > 0,
            slidesAtOnce: moreFlags[1] === 0,
            noteOffStopsSlides: flags[8] > 0,
            slidesEnd: flags[9] > 0,
            noteOffStopsPortamento: flags[14] > 0,
            keepsVibrato: flags[15] > 0,
            arpEndsAtNote: flags[19] > 0,
        },
    };
}

function readSpeeds(reader, readOne) {
    const count = reader.uint8();
    const speeds = range(SPEEDS).map(readOne);
    if (count < 1 || count > SPEEDS) {
        throw notASong();
    }
    return speeds.slice(0, count).map((speed) => Math.max(1, speed));
}

// The first block of a file from version 240
function readInfo(file, position) {
    const reader = file.block(position, 'INF2');
    const [title] = reader.texts(8);
    reader.float();
    reader.uint8();
    reader.float();
    reader.uint16();
    const chips = range(reader.uint16()).map(() => {
        const chip = reader.uint16();
        reader.array(2 + 3 * 4);
        return chip;
    });
    const channelCount = countChannels(chips);
    reader.pointers(reader.uint32());
    reader.uint8();
    const elements = new Map();
    for (let type = reader.uint8(); type > 0; type = reader.uint8()) {
        elements.set(type, reader.pointers(reader.uint32()));
    }
    const pointersTo = (type) => elements.get(type) ?? [];
    const [SONGS, INSTRUMENTS, SAMPLES, PATTERNS, FLAGS, GROOVES] = [1, 4, 6, 7, 8, 10];
    const songs = pointersTo(SONGS);
    if (songs.length === 0) {
        throw notASong();
    }
    const grooves = pointersTo(GROOVES).map((pointer) => {
        const groove = reader.block(pointer, 'GROV');
        return readSpeeds(groove, () => groove.uint16());
    });
    return {
        title, chips, songCount: songs.length, grooves,
        pointers: { instruments: pointersTo(INSTRUMENTS), samples: pointersTo(SAMPLES), patterns: pointersTo(PATTERNS) },
        ...readFirstSong(reader.block(songs[0], 'SNG2'), channelCount),
        behavior: readBehavior(pointersTo(FLAGS).map((pointer) => reader.block(pointer, 'CFLG').text())[0] ?? ''),
    };
}

function readFirstSong(reader, channelCount) {
    const ticksPerSecond = reader.float();
    const arpSpeed = Math.max(1, reader.uint8());
    const timeBase = Math.max(1, reader.uint8());
    const [patternLength, orderCount] = [reader.uint16(), reader.uint16()];
    reader.array(2);
    const tempo = [reader.uint16(), reader.uint16()];
    const speeds = readSpeeds(reader, () => reader.uint16()).map((speed) => speed * timeBase);
    reader.texts(2);
    return { ticksPerSecond, arpSpeed, timeBase, patternLength, orderCount, tempo, speeds, orders: readOrders(reader, channelCount, orderCount) };
}

// What isn't in the text is as in a new song
function readBehavior(text) {
    const flags = new Map(text.split('\n').map((line) => line.split('=').map((part) => part.trim())));
    const number = (name, normal) => Number(flags.get(name) ?? normal);
    const flag = (name, normal = false) => (flags.has(name) ? ['true', '1'].includes(flags.get(name)) : normal);
    return {
        pitchScale: 1,
        hasSharedArpSpeed: flag('arpSpeedGlobal'),
        slideSpeed: number('pitchSlideSpeed', 4),
        delay: number('delayBehavior', 2),
        jump: number('jumpTreatment', 0),
        ignoresLastJump: flag('ignoreJumpAtEnd'),
        slidesAtOnce: !flag('noSlidesOnFirstTick'),
        noteOffStopsSlides: flag('noteOffResetsSlides', true),
        slidesEnd: flag('targetResetsSlides', true),
        noteOffStopsPortamento: flag('stopPortaOnNoteOff'),
        keepsVibrato: flag('continuousVibrato'),
        arpEndsAtNote: flag('arp0Reset', true),
    };
}

// The rows of the patterns of the first song: [channel][number]
function readPatterns(file, pointers, version) {
    const patterns = [];
    for (const pointer of pointers) {
        const reader = file.block(pointer, 'PATN');
        const song = reader.uint8();
        const channel = version < NEW_INFO_VERSION ? reader.uint8() : reader.uint16();
        const number = reader.uint16();
        reader.text();
        if (song === 0) {
            patterns[channel] ??= [];
            patterns[channel][number] = readRows(reader);
        }
    }
    return patterns;
}

function readRows(reader) {
    const END = 0xff;
    const cells = [];
    let row = 0;
    for (let mask = reader.uint8(); mask !== END; mask = reader.uint8()) {
        if (mask & 0x80) {
            row += (mask & 0x7f) + 2;
            continue;
        }
        if (mask > 0) {
            cells.push({ row, cell: readCell(reader, mask) });
        }
        row++;
    }
    return cells;
}

function readCell(reader, mask) {
    const [NOTE, INSTRUMENT, VOLUME, FIRST_EFFECT, SOME_EFFECTS, MORE_EFFECTS] = [0x01, 0x02, 0x04, 0x18, 0x20, 0x40];
    // Two bits for each effect: its code and its value. The first is also in the mask.
    const some = mask & SOME_EFFECTS ? reader.uint8() : (mask & FIRST_EFFECT) >> 3;
    const parts = some | (mask & MORE_EFFECTS ? reader.uint8() << 8 : 0);
    const cell = {};
    if (mask & NOTE) {
        const note = readNote(reader);
        Object.assign(cell, note !== undefined && { note });
    }
    if (mask & INSTRUMENT) {
        cell.instrument = reader.uint8();
    }
    if (mask & VOLUME) {
        cell.volume = reader.uint8();
    }
    cell.effects = range(8).flatMap((i) => {
        const code = parts & 1 << 2 * i ? reader.uint8() : undefined;
        const value = parts & 2 << 2 * i ? reader.uint8() : 0;
        return code === undefined ? [] : [[code, value]];
    });
    return cell;
}

function readNote(reader) {
    const code = reader.uint8();
    if (code === RAW_FREQUENCY) {
        reader.uint32();
        return undefined;
    }
    return noteCodes.has(code) ? noteCodes.get(code) : code - NOTE_OFFSET;
}

// The cells of a channel in the whole song
function joinPatterns(order, patterns = [], patternLength) {
    const cells = new Map();
    order.forEach((number, i) => (patterns[number] ?? [])
        .filter(({ row }) => row < patternLength)
        .forEach(({ row, cell }) => cells.set(i * patternLength + row, cell)));
    return cells;
}

const macroFeatures = ['MA', 'O1', 'O2', 'O3', 'O4'];
// Instead of the number of the first macro
const NO_MACROS = 255;

// What isn't in the file is as in a new instrument. The types are FM (OPM) and
// Generic Sample.
const newInstruments = { 33: newVoice, 4: { sample: 0 } };

function readInstrument(reader) {
    reader.uint16();
    const instrument = { name: '', ...newInstruments[reader.uint16()] };
    for (let id = decoder.decode(reader.array(2)); id !== 'EN'; id = decoder.decode(reader.array(2))) {
        const feature = new Reader(reader.array(reader.uint16()));
        if (id === 'NA') {
            instrument.name = feature.text();
        } else if (id === 'FM') {
            Object.assign(instrument, readFmSettings(feature));
        } else if (id === 'SM') {
            instrument.sample = feature.uint16();
        } else if (macroFeatures.includes(id)) {
            instrument.hasMacros ||= hasMacros(feature);
        }
    }
    return instrument;
}

function hasMacros(reader) {
    reader.uint16();
    return reader.uint8() !== NO_MACROS;
}

// Furnace has the detune from -3 to 3 as 0 to 6, and the chip has the sign in bit 2
const detunes = [7, 6, 5, 0, 1, 2, 3, 4];

// `registers` and `operators` are as in furnaceFile.js. `volumeScaling` has
// how the volume changes the level of each operator: 0 is not at all, 1 is
// always, and 2 is if it is heard.
function readFmSettings(reader) {
    const flags = reader.uint8();
    const [connection, sensitivity] = reader.array(3);
    if (reader.bytes.length > 4 + 8 * (flags & 0x0f)) {
        reader.uint8();
    }
    const operators = range(Math.min(OPERATORS, flags & 0x0f)).map(() => reader.array(8));
    if (operators.length < OPERATORS) {
        return {};
    }
    const settings = operators.map(([tuning, level, attack, decay, sustain, release, , more]) => [
        detunes[(tuning >> 4) & 7] << 4 | tuning & 0x0f,
        level & 0x7f,
        attack & 0xdf,
        decay & 0x9f,
        ((more >> 3) & 3) << 6 | sustain & 0x1f,
        release,
    ]);
    return {
        registers: [
            0xc0 | (connection & 7) << 3 | (connection >> 4) & 7,
            (sensitivity & 7) << 4 | (sensitivity >> 3) & 3,
            ...range(6).flatMap((kind) => settings.map((values) => values[kind])),
        ],
        operators: flags >> 4,
        volumeScaling: operators.map((values) => (values[4] >> 5) & 3),
    };
}
