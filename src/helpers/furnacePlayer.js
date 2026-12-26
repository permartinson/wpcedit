// Plays a song from Furnace without any sound, to find what happens and when.
import { isChannelEffect, FurnaceChannel, PITCH_UNITS } from './furnaceChannel.js';
import { YM2151_CHANNELS } from './furnaceFile.js';
import { FurnaceVoice, isVoiceEffect } from './furnaceVoice.js';

const YM2151_VOLUME = 127;
const SAMPLE_VOLUME = 255;
const PITCH_STEPS = 64; // in a semitone
// A song that is longer is most likely not meant to be
const longestSeconds = 600;

// What the first letters of the effects on the whole song do
const effect = {
    speed: 0x09, secondSpeed: 0x0f, jump: 0x0b, nextPattern: 0x0d, delay: 0xed, arpSpeed: 0xe0,
    ticks: [0xc0, 0xc1, 0xc2, 0xc3], beats: 0xf0, tempoTop: 0xfd, tempoBottom: 0xfe, stop: 0xff,
};
// The tremolo and the vibrato of the chip, and what they write to it
const LFO_DEPTH = 0x19;
const IS_VIBRATO = 0x80;
const lfoEffects = {
    0x17: (value) => [0x18, value],
    0x18: (value) => [0x1b, value & 3],
    0x1e: (value) => [LFO_DEPTH, value & 0x7f],
    0x1f: (value) => [LFO_DEPTH, IS_VIBRATO | value & 0x7f],
};
const songEffects = new Set([...Object.values(effect).flat(), ...Object.keys(lfoEffects).map(Number)]);
// These don't change how it sounds here: the sound board has one loudspeaker
// signal, and the others are for other programs or for the envelopes
const harmlessEffects = new Set([0x08, 0x80, 0x81, 0x82, 0x83, 0x84, 0x88, 0x89, 0x8a, 0x30, 0xee]);

const NOISE = 0x10; // only turned off, which it is from the start

const isKnown = (code, value) => (code === NOISE && value === 0) || songEffects.has(code) || isChannelEffect(code) || isVoiceEffect(code) || harmlessEffects.has(code);

class SongPlayer {
    constructor(song) {
        this.song = song;
        const { channels, behavior, ymStart, arpSpeed } = song;
        this.time = 0;
        this.order = 0;
        this.row = 0;
        this.speeds = [...song.speeds];
        this.speedIndex = 0;
        this.ticksPerSecond = song.ticksPerSecond;
        this.tempo = song.tempo.map((value) => Math.max(1, value));
        this.tempoRest = 0;
        this.players = channels.map((cells, i) => {
            const isYm2151 = i >= ymStart && i < ymStart + YM2151_CHANNELS;
            const channel = new FurnaceChannel(behavior, isYm2151 ? YM2151_VOLUME : SAMPLE_VOLUME);
            channel.arpSpeed = arpSpeed;
            return { cells, channel, voice: isYm2151 ? new FurnaceVoice() : null, events: [], delayed: null };
        });
        this.settings = [];
        this.unknownEffects = new Map();
        this.missingInstruments = 0;
        // The time of each row the first time it is played
        this.rowTimes = new Map();
        this.lengths = new Set();
    }

    play() {
        let end = null;
        while (!end) {
            const key = this.order * this.song.patternLength + this.row;
            if (this.rowTimes.has(key)) {
                end = { loopStartTime: this.rowTimes.get(key) };
            } else if (this.time > longestSeconds) {
                end = { isCut: true };
            } else {
                this.rowTimes.set(key, this.time);
                end = this.playRow(key);
            }
        }
        const { players, settings, unknownEffects, missingInstruments, lengths } = this;
        const list = (isYm2151) => players.filter(({ voice }) => (voice !== null) === isYm2151).map(({ events }) => events);
        return {
            ...end, duration: this.time, channels: list(true), sounds: list(false).flat().sort((a, b) => a.time - b.time),
            settings, unknownEffects, missingInstruments, stepDuration: this.stepOf([...lengths]),
        };
    }

    // The longest time that all rows are a whole number of, if there is one
    stepOf(lengths) {
        const divide = (a, b) => (b === 0 ? a : divide(b, a % b));
        return this.ticksPerSecond === this.song.ticksPerSecond ? lengths.reduce(divide) * this.tickLength : undefined;
    }

    get tickLength() {
        return 1 / Math.max(1, this.ticksPerSecond);
    }

    // Returns what comes after it, if the song ends there
    playRow(key) {
        this.next = null;
        this.stops = false;
        this.players.forEach((player) => this.applyDelayed(player));
        const cells = this.players.map((player) => player.cells.get(key));
        const ticks = this.speeds[this.speedIndex];
        cells.forEach((cell) => cell?.effects.forEach((one) => this.applyToSong(one)));
        this.players.forEach((player, i) => this.startCell(player, cells[i], ticks));
        this.move();
        // The effects of the row can have changed the speed
        const length = this.speeds[this.speedIndex];
        this.speedIndex = (this.speedIndex + 1) % this.speeds.length;
        this.playTicks(length);
        return this.stops ? {} : null;
    }

    startCell(player, cell = { effects: [] }, ticks) {
        if (this.song.behavior.delay !== 2) {
            player.delayed = null;
        }
        const delay = cell.effects.findLast(([code, value]) => code === effect.delay && value > 0)?.[1] ?? 0;
        if (delay > 0 && this.canDelay(delay, ticks)) {
            player.delayed = { cell, ticks: delay, rowTicks: ticks };
        } else {
            this.applyCell(player, cell, ticks);
        }
    }

    canDelay(delay, ticks) {
        const { delay: policy } = this.song.behavior;
        return policy === 2 || (policy === 1 ? delay <= ticks : delay < ticks);
    }

    applyToSong([code, value]) {
        const { behavior, timeBase, grooves, orderCount } = this.song;
        if (!isKnown(code, value)) {
            this.unknownEffects.set(code, (this.unknownEffects.get(code) ?? 0) + 1);
        } else if (code === effect.speed && grooves.length > 0) {
            if (grooves[value]) {
                this.speeds = grooves[value].map((speed) => speed * timeBase);
                this.speedIndex = 0;
            }
        } else if (code === effect.speed || code === effect.secondSpeed) {
            const isSecond = code === effect.secondSpeed && this.speeds.length === 2 && grooves.length === 0;
            this.speeds[isSecond ? 1 : 0] = value > 0 ? value * timeBase : this.speeds[isSecond ? 1 : 0];
        } else if (code === effect.jump) {
            this.next = { order: value, row: behavior.jump === 0 ? this.next?.row ?? 0 : 0 };
        } else if (code === effect.nextPattern && (this.order < orderCount - 1 || !behavior.ignoresLastJump)) {
            this.next = behavior.jump === 0 && this.next ? { ...this.next, row: value } : this.next ?? { order: this.order + 1, row: value };
        } else if (code === effect.tempoTop || code === effect.tempoBottom) {
            this.tempo[code === effect.tempoTop ? 0 : 1] = value || 1;
        }
    }

    applyCell(player, cell, rowTicks) {
        const { channel, voice } = player;
        channel.startRow(cell, rowTicks);
        this.useInstrument(player);
        for (const [code, value] of cell.effects) {
            voice?.change([code, value]);
            this.applyLate(player, code, value);
        }
    }

    // The effects on the whole song that wait with their cell, if it does
    applyLate({ channel }, code, value) {
        if (code in lfoEffects) {
            const [register, written] = lfoEffects[code](value);
            this.settings.push({ time: this.time, register, value: written });
        } else if (code === effect.arpSpeed && value > 0) {
            const channels = this.song.behavior.hasSharedArpSpeed ? this.players.map((player) => player.channel) : [channel];
            channels.forEach((one) => {
                one.arpSpeed = value;
            });
        } else if (effect.ticks.includes(code)) {
            this.ticksPerSecond = Math.max(1, (code & 3) << 8 | value);
        } else if (code === effect.beats) {
            this.ticksPerSecond = Math.max(1, (value * 2) / 5);
        } else if (code === effect.stop) {
            this.stops = true;
        }
    }

    useInstrument({ channel, voice }) {
        if (channel.usesInstrument && channel.hasNewInstrument) {
            const instrument = this.song.instruments[channel.instrument];
            if (voice && instrument?.registers) {
                voice.use(instrument);
            }
            channel.hasNewInstrument = false;
        }
    }

    // Goes to the next row
    move() {
        const { patternLength, orderCount } = this.song;
        const isLast = this.row + 1 >= patternLength;
        const next = this.next ?? (isLast ? { order: this.order + 1, row: 0 } : { order: this.order, row: this.row + 1 });
        this.order = next.order >= orderCount ? 0 : next.order;
        this.row = Math.min(patternLength - 1, next.row);
    }

    // The tempo can make the row take more or fewer ticks
    countTicks(length) {
        const [top, bottom] = this.tempo;
        let ticks = 0;
        for (let left = length; left > 0; ticks++) {
            this.tempoRest += top;
            for (; this.tempoRest >= bottom && left > 0; left--) {
                this.tempoRest -= bottom;
            }
        }
        return ticks;
    }

    playTicks(length) {
        const ticks = this.countTicks(length);
        this.lengths.add(ticks);
        for (let tick = 0; tick < ticks; tick++) {
            for (const player of this.players) {
                if (tick > 0) {
                    this.applyDelayed(player);
                }
                player.channel.tick(tick === 0);
                this.useInstrument(player);
                this.addEvent(player);
                player.channel.startTick();
            }
            this.time += this.tickLength;
        }
    }

    // The cells with a delay, which can be longer than the row
    applyDelayed(player) {
        if (player.delayed && --player.delayed.ticks <= 0) {
            const { cell, rowTicks } = player.delayed;
            player.delayed = null;
            this.applyCell(player, cell, rowTicks);
        }
    }

    addEvent(player) {
        if (player.voice) {
            this.addNoteEvent(player);
        } else {
            this.addSoundEvent(player);
        }
    }

    // An event is { time, type, pitch, registers, volume }, where the type is
    // 'on', 'off' or 'change'. The pitch is a MIDI number with decimals.
    addNoteEvent(player) {
        const { channel, voice, events } = player;
        const { happened } = channel;
        const { time } = this;
        if (happened === 'off') {
            if (player.sounding) {
                events.push({ time, type: 'off' });
            }
            player.sounding = null;
            return;
        }
        if (!happened && !player.sounding) {
            return;
        }
        const pitch = Math.floor((channel.pitch * PITCH_STEPS) / PITCH_UNITS) / PITCH_STEPS;
        const { registers, volume } = voice.withVolume(channel.heardVolume);
        const sounding = [pitch, ...voice.levels(volume), ...registers].join();
        if (happened || sounding !== player.sounding) {
            events.push({ time, type: happened ?? 'change', pitch, registers, volume });
            player.sounding = sounding;
        }
    }

    // An event is { time, sound, volume, note }, where the sound is the number
    // of the sample, or null when it stops
    addSoundEvent({ channel, events }) {
        const { time } = this;
        if (channel.happened === 'off') {
            events.push({ time, sound: null });
        } else if (channel.happened) {
            const { sample } = this.song.instruments[channel.instrument] ?? {};
            if (sample === undefined) {
                this.missingInstruments++;
                return;
            }
            events.push({ time, sound: sample, volume: channel.heardVolume, note: channel.note });
        }
    }
}

// Returns { duration, loopStartTime, isCut, channels, sounds, settings,
// stepDuration, unknownEffects, missingInstruments }, with times in seconds.
// `channels` are those of the YM2151. Without `loopStartTime` the song ends.
export function playSong(song) {
    return new SongPlayer(song).play();
}
