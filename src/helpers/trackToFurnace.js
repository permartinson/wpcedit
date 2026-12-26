// Turns a track from Pin2151Explorer.js into a song for Furnace.
//
// It goes by what the track writes to the YM2151, and not by the list of
// notes, because fades and other changes during a note are only there. The
// sound board has no rows and no beat, so the rows are found by where the
// notes start. A note that starts between two rows is delayed with the effect
// ED, and one that ends in the row where it started is cut with EC.
import { findRows } from './rowGrid.js';
import { NOTE_OFF, YM2151_CHANNELS } from './furnaceFile.js';

// The registers of the YM2151. Those of the operators start at 40.
const KEY = 0x08;
const NOISE = 0x0f;
const LFO_RATE = 0x18;
const LFO_DEPTH = 0x19;
const LFO_WAVEFORM = 0x1b;
const CONNECTION = 0x20;
const KEY_CODE = 0x28;
const KEY_FRACTION = 0x30;
const SENSITIVITY = 0x38;
const operatorRegisters = [0x40, 0x60, 0x80, 0xa0, 0xc0, 0xe0].flatMap((first) => [0, 8, 16, 24].map((offset) => first + offset));

// Where the levels of the operators are in the registers of a voice, and
// which of them are heard, for each algorithm. The order is M1, M2, C1, C2.
const LEVELS = 6;
const carriers = [[3], [3], [3], [3], [2, 3], [1, 2, 3], [1, 2, 3], [0, 1, 2, 3]].map((list) => list.map((operator) => LEVELS + operator));
const SILENT = 127;

// The effects in Furnace
const effect = {
    lfoRate: 0x17, lfoWaveform: 0x18, noise: 0x10, tremoloDepth: 0x1e, vibratoDepth: 0x1f,
    jump: 0x0b, nextPattern: 0x0d, pitch: 0xe5, legato: 0xea, cut: 0xec, delay: 0xed, stop: 0xff,
};
const CENTER_PITCH = 0x80;
const PITCH_STEPS = 64; // in a semitone
const MAX_EFFECTS = 8;

// So that the balance in Furnace is the same as in the WAV files from
// Pin2151Explorer.js, measured with the same tracks in both
const chipVolumes = { ym2151: 0.31, sampled: 0.32, speech: 1 };

const tickSeconds = 0.0018;
// Changes this short before a note belong to the note
const settleSeconds = 0.008;
const patternLengths = [64, 128, 256];
const maxOrders = 256;
// Furnace has room for 256, and some are needed for the sounds
const maxInstruments = 200;
const secondsAtEnd = 1;

// The note names of the chip skip every fourth number
const semitones = [0, 1, 2, 2, 3, 4, 5, 5, 6, 7, 8, 8, 9, 10, 11, 11];
// 60 is C4. The octaves of the chip start with C sharp.
const readPitch = (code, fraction) => 12 * (((code >> 4) & 7) + 1) + 1 + semitones[code & 15] + (fraction >> 2) / PITCH_STEPS;

// Everything that happens on the channels of the YM2151, and to the chip as a
// whole: { channels: [[event]], settings: [{ time, code, value }] }. An event
// is { time, type, pitch, voice, operators }, where the type is 'on', 'off' or
// 'change', and the voice has the registers of the channel.
function readWrites(writes) {
    const registers = new Uint8Array(0x100);
    const channels = Array.from({ length: YM2151_CHANNELS }, () => []);
    const playing = Array(YM2151_CHANNELS).fill(0);
    const settings = [];
    const addEvent = (time, type, channel) => {
        const events = channels[channel];
        const event = {
            time,
            type,
            pitch: readPitch(registers[KEY_CODE + channel], registers[KEY_FRACTION + channel]),
            voice: [CONNECTION, SENSITIVITY, ...operatorRegisters].map((register) => registers[register + channel]),
            operators: playing[channel],
        };
        // Only the last of several changes that are done together
        const last = events[events.length - 1];
        if (type === 'change' && last?.type === 'change' && time - last.time < tickSeconds) {
            event.time = last.time;
            events.pop();
        }
        events.push(event);
    };
    for (const { time, register, value } of writes) {
        const isChanged = registers[register] !== value;
        registers[register] = value;
        if (register === KEY) {
            const channel = value & 7;
            const before = playing[channel];
            playing[channel] = (value >> 3) & 15;
            if (playing[channel] > 0 && before === 0) {
                addEvent(time, 'on', channel);
            } else if (playing[channel] === 0 && before > 0) {
                addEvent(time, 'off', channel);
            }
        } else if (register >= CONNECTION) {
            if (isChanged && playing[register & 7] > 0) {
                addEvent(time, 'change', register & 7);
            }
        } else {
            settings.push(...readSetting(time, register, value));
        }
    }
    return { channels: channels.map(withoutPreparations), settings };
}

function readSetting(time, register, value) {
    const setting = (code, number) => [{ time, code, value: number }];
    switch (register) {
        case LFO_RATE:
            return setting(effect.lfoRate, value);
        case LFO_DEPTH:
            return setting(value & 0x80 ? effect.vibratoDepth : effect.tremoloDepth, value & 0x7f);
        case LFO_WAVEFORM:
            return setting(effect.lfoWaveform, value & 3);
        case NOISE:
            return setting(effect.noise, value & 0x80 ? value & 0x1f : 0);
        default:
            return [];
    }
}

// Leaves out the changes that are made for the next note, while the one
// before is about to end
function withoutPreparations(events) {
    let next = Infinity;
    return events.toReversed().filter(({ time, type }) => {
        if (type === 'change') {
            return next - time > settleSeconds;
        }
        next = time;
        return true;
    }).toReversed();
}

// The volume isn't a part of the instrument: { key, level }. Two
// voices with the same key are the same instrument.
function readVoice({ voice, operators }) {
    const heard = carriers[voice[0] & 7];
    const level = Math.min(...heard.map((i) => voice[i] & SILENT));
    const isOn = (voice[0] & 0xc0) > 0;
    const same = voice.map((value, i) => (heard.includes(i) ? (value & SILENT) - level : i === 0 ? value & 0x3f : value));
    return { key: [operators, ...same].join(), level: isOn ? level : SILENT };
}

// Collects the instruments, and gives them names after their numbers in the
// ROM. One that the track has changed gets a number more in its name.
class InstrumentList {
    constructor() {
        this.voices = new Map();
        this.used = [];
        this.names = new Map();
    }

    // Finds the loudest of the voices first, so that no volume has to be
    // higher than the highest
    add(event, numberInRom) {
        const { key, level } = readVoice(event);
        const known = this.voices.get(key);
        if (!known) {
            this.voices.set(key, { level, registers: event.voice, operators: event.operators, numberInRom });
        } else if (level < known.level) {
            Object.assign(known, { level, registers: event.voice });
        }
    }

    // { instrument, volume } for the cell of an event
    find(event) {
        const { key, level } = readVoice(event);
        const voice = this.voices.get(key);
        if (voice.index === undefined) {
            this.use(voice);
        }
        return { instrument: voice.index, volume: Math.max(0, SILENT - level + voice.level) };
    }

    use(voice) {
        if (this.used.length === maxInstruments) {
            voice.index = maxInstruments - 1;
            return;
        }
        voice.index = this.used.length;
        const name = voice.numberInRom === undefined ? 'Instrument' : `Instrument ${voice.numberInRom}`;
        const count = (this.names.get(name) ?? 0) + 1;
        this.names.set(name, count);
        const { registers, operators } = voice;
        this.used.push({ name: count === 1 ? name : `${name} (${count})`, registers, operators });
    }
}

// The number that the ROM has for the instrument of each note
function numbersInRom(notes) {
    const byChannel = Array.from({ length: YM2151_CHANNELS }, () => []);
    notes.forEach((note) => byChannel[note.channel].push(note));
    const positions = Array(YM2151_CHANNELS).fill(0);
    // Asked for in the order of time
    return (channel, time) => {
        const list = byChannel[channel];
        while (positions[channel] + 1 < list.length && list[positions[channel] + 1].time <= time + tickSeconds) {
            positions[channel]++;
        }
        return list[positions[channel]]?.instrument;
    };
}

// Moves what happens in the first part of the loop to after its end too, so
// that the loop can start a little later, at a row
function extendLoop(events, { startTime, endTime }, extra) {
    const repeated = events
        .filter(({ time }) => time >= startTime && time < startTime + extra)
        .map((event) => ({ ...event, time: event.time + endTime - startTime }));
    return [...events, ...repeated];
}

// Where things are in the song. Row 0 is at `origin`.
class Layout {
    constructor({ rows, loop, duration }) {
        const { length } = rows;
        this.rowLength = length;
        this.ticksPerRow = Math.max(1, Math.min(250, Math.round(length / tickSeconds)));
        this.tickLength = length / this.ticksPerRow;
        const anchor = loop ? rows.start : rows.start - Math.ceil(rows.start / length) * length;
        const introRows = loop ? Math.max(0, Math.ceil((anchor - margin) / length)) : 0;
        this.origin = anchor - introRows * length;
        const loopRows = loop ? Math.round((loop.endTime - loop.startTime) / length) : 0;
        const rowCount = loop ? loopRows : Math.ceil((duration + secondsAtEnd - this.origin) / length);
        // The loop starts with a new pattern, since a jump can only go there
        this.patternLength = patternLengths.find((rowsInOne) => this.countOrders(introRows, rowCount, rowsInOne) <= maxOrders) ?? patternLengths.at(-1);
        this.introRows = introRows;
        this.loopOrder = Math.ceil(introRows / this.patternLength);
        this.shift = this.loopOrder * this.patternLength - introRows;
        this.orderCount = Math.min(maxOrders, this.countOrders(introRows, rowCount, this.patternLength));
        this.lastRow = Math.min(this.loopOrder * this.patternLength + rowCount, this.orderCount * this.patternLength) - 1;
        this.hasLoop = loop !== undefined;
    }

    countOrders(introRows, rowCount, patternLength) {
        return Math.ceil(introRows / patternLength) + Math.ceil(rowCount / patternLength);
    }

    // { row, tick } for a time, or null if it is after the end
    place(time) {
        const ticks = Math.max(0, Math.round((time - this.origin) / this.tickLength));
        const played = Math.floor(ticks / this.ticksPerRow);
        const row = played < this.introRows ? played : played + this.shift;
        return row > this.lastRow ? null : { row, tick: ticks % this.ticksPerRow, ticks };
    }

    get loopRow() {
        return this.loopOrder * this.patternLength;
    }
}

const margin = 1e-6;

// The cells of a channel, each with its effects as { code: value }
class Cells {
    constructor() {
        this.cells = new Map();
    }

    at(row) {
        if (!this.cells.has(row)) {
            this.cells.set(row, { effects: new Map() });
        }
        return this.cells.get(row);
    }

    set(row, tick, { effects = [], ...values }) {
        const cell = Object.assign(this.at(row), values);
        effects.forEach(([code, value]) => cell.effects.set(code, value));
        if (tick > 0) {
            cell.effects.set(effect.delay, tick);
        } else {
            cell.effects.delete(effect.delay);
        }
        return cell;
    }

    has(row) {
        return this.cells.has(row);
    }

    get effectColumns() {
        return Math.max(1, ...[...this.cells.values()].map(({ effects }) => effects.size));
    }

    get list() {
        return new Map([...this.cells].map(([row, { effects, ...values }]) => [row, { ...values, effects: [...effects].slice(0, MAX_EFFECTS) }]));
    }
}

function splitPitch(pitch) {
    const note = Math.round(pitch);
    return { note, fine: CENTER_PITCH + Math.round((pitch - note) * PITCH_STEPS) };
}

function writeChannel(events, layout, instruments) {
    const cells = new Cells();
    // What Furnace remembers from one row to the next
    let state = {};
    let started = null;
    events.forEach((event, i) => {
        const place = layout.place(event.time);
        if (!place) {
            return;
        }
        const { row, tick, ticks } = place;
        if (layout.hasLoop && row >= layout.loopRow && !state.isInLoop) {
            // The last time through the loop may have ended with something else
            state = { isInLoop: true };
        }
        if (event.type === 'off') {
            const next = events[i + 1] && layout.place(events[i + 1].time);
            if (started?.row === row) {
                cells.at(row).effects.set(effect.cut, Math.max(1, ticks - started.ticks));
            } else if (next?.row !== row) {
                cells.set(row, tick, { note: NOTE_OFF, instrument: undefined, volume: undefined });
            }
            return;
        }
        const isOn = event.type === 'on';
        // A row has one time. The start of a note goes before its changes.
        if (!isOn && started?.row === row) {
            return;
        }
        const { note, fine } = splitPitch(event.pitch);
        const { instrument, volume } = instruments.find(event);
        const isNewNote = isOn || note !== state.note || instrument !== state.instrument;
        const effects = [];
        if (isNewNote && state.isLegato !== !isOn) {
            effects.push([effect.legato, isOn ? 0 : 1]);
            state.isLegato = !isOn;
        }
        if (fine !== state.fine) {
            effects.push([effect.pitch, fine]);
        }
        cells.set(row, isOn ? tick : 0, { ...(isNewNote && { note, instrument }), volume, effects });
        Object.assign(state, { note, instrument, fine });
        if (isOn) {
            started = { row, ticks };
        }
    });
    return cells;
}

// The sampled sounds and the speech have a channel each
function writeSounds(played, layout, samples) {
    const cells = new Cells();
    played.forEach((sound, i) => {
        const place = layout.place(sound.time);
        const instrument = samples.get(sound.sound);
        if (!place || instrument === undefined) {
            return;
        }
        cells.set(place.row, place.tick, { note: 60, instrument, volume: sound.volume });
        const end = layout.place(sound.time + sound.duration);
        const next = played[i + 1] && layout.place(played[i + 1].time);
        if (sound.isStopped && end && end.row > place.row && end.row !== next?.row) {
            cells.set(end.row, end.tick, { note: NOTE_OFF });
        }
    });
    return cells;
}

function writeSettings(settings, cells, layout) {
    const last = new Map();
    // Furnace starts with a tremolo and a vibrato, but the sound board doesn't
    const start = [effect.lfoRate, effect.lfoWaveform, effect.tremoloDepth, effect.vibratoDepth]
        .map((code) => ({ time: layout.origin, code, value: 0 }));
    for (const { time, code, value } of [...start, ...settings]) {
        const place = layout.place(time);
        if (place && (last.get(code) !== value || place.row === layout.loopRow)) {
            cells.at(place.row).effects.set(code, value);
            last.set(code, value);
        }
    }
}

function writeEnd(cells, layout) {
    if (layout.introRows % layout.patternLength > 0) {
        const row = layout.introRows - 1;
        cells.at(row).effects.set(effect.nextPattern, 0);
    }
    const [code, value] = layout.hasLoop ? [effect.jump, layout.loopOrder] : [effect.stop, 0];
    cells.at(layout.lastRow).effects.set(code, value);
}

// How many notes would share a row with another on the same channel
function countCrowded(channels, length, start) {
    return channels.reduce((sum, times) => {
        const rows = times.map((time) => Math.floor((time - start) / length));
        return sum + rows.filter((row, i) => i > 0 && row === rows[i - 1]).length;
    }, 0);
}

// Where the row that the loop starts with is: the last one before the loop, if
// nothing happens between them, or else the first one after
function findLoopRow({ length, start }, loop, events) {
    const next = start + Math.ceil((loop.startTime - start) / length) * length;
    const early = loop.startTime - (next - length);
    const isFree = [loop.startTime, loop.endTime].every((end) => !events.some(({ time }) => time >= end - early && time < end));
    return isFree ? next - length : next;
}

// Makes the rows shorter until most changes during the notes get a row of their
// own. It is for effects, which slide and fade more than they follow a beat.
const mostCrowded = 0.1;
const shortestRow = 0.015;

function splitRows({ length, start }, channels) {
    const changes = channels.map((events) => events.filter(({ type }) => type !== 'off').map(({ time }) => time));
    const allowed = mostCrowded * changes.flat().length;
    let parts = 1;
    while (length / (parts + 1) >= shortestRow && countCrowded(changes, length / parts, start) > allowed) {
        parts++;
    }
    return { length: length / parts, start };
}

// `rom` is from Pin2151Explorer.load(), and `track` one of its tracks. Returns
// a song for writeSong() in furnaceFile.js, or null if there is nothing in it.
export function trackToFurnace(rom, track, { title }) {
    const { loop, duration, notes } = track;
    const { channels, settings } = readWrites(track.writes);
    const sounds = track.sounds.map((sound) => ({
        ...sound, isStopped: sound.duration < rom.sounds.info(sound.sound).duration - tickSeconds,
    }));
    const noteTimes = channels.map((events) => events.filter(({ type }) => type === 'on').map(({ time }) => time));
    const starts = [...noteTimes, sounds.map(({ time }) => time)];
    const times = starts.flat().sort((a, b) => a - b);
    if (times.length === 0) {
        return null;
    }

    const beat = findRows({
        times,
        period: loop ? loop.endTime - loop.startTime : duration,
        repeats: loop !== undefined,
        countCrowded: (length, start) => countCrowded(starts, length, start),
    });
    const rows = track.kind === 'music' ? beat : splitRows(beat, channels);
    if (loop) {
        rows.start = findLoopRow(rows, loop, [...channels, sounds].flat());
    }
    const layout = new Layout({ rows, loop, duration });
    const complete = (events) => (loop ? extendLoop(events, loop, Math.max(0, rows.start - loop.startTime)) : events);

    const instruments = new InstrumentList();
    const numberOf = numbersInRom(notes);
    channels.forEach((events, channel) => events
        .filter(({ type }) => type !== 'off')
        .forEach((event) => instruments.add(event, numberOf(channel, event.time))));
    const fmCells = channels.map((events) => writeChannel(complete(events), layout, instruments));
    writeSettings(complete(settings), fmCells[0], layout);

    const samples = new Map();
    const usedSounds = [...new Set(sounds.map(({ sound }) => sound))].map((index) => ({ index, sound: rom.sounds.get(index) })).filter(({ sound }) => sound);
    const fmInstruments = instruments.used;
    usedSounds.forEach(({ index }, i) => samples.set(index, fmInstruments.length + i));
    const soundKinds = ['sampled', 'speech'].filter((kind) => sounds.some((sound) => sound.kind === kind));
    const soundCells = soundKinds.map((kind) => writeSounds(complete(sounds.filter((sound) => sound.kind === kind)), layout, samples));
    const cells = [...fmCells, ...soundCells];
    writeEnd(cells[0], layout);

    return {
        title,
        author: '',
        system: 'Williams WPC sound board',
        rowLength: layout.rowLength,
        ticksPerRow: layout.ticksPerRow,
        patternLength: layout.patternLength,
        orderCount: layout.orderCount,
        channels: cells.map(({ list }) => list),
        chipVolumes: ['ym2151', ...soundKinds].map((kind) => chipVolumes[kind]),
        effectColumns: cells.map(({ effectColumns }) => Math.min(MAX_EFFECTS, effectColumns)),
        instruments: [...fmInstruments, ...usedSounds.map(({ sound }, i) => ({ name: soundName(sound), sample: i }))],
        samples: usedSounds.map(({ sound }) => ({ name: soundName(sound), sampleRate: sound.sampleRate, samples: sound.samples })),
    };
}

const soundName = ({ kind, address }) => {
    const text = address.toString(16).toUpperCase().padStart(6, '0');
    return `${kind === 'speech' ? 'Speech' : 'Sound'} ${text.slice(0, 2)}:${text.slice(2)}`;
};
