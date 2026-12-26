// A channel of a song from Furnace while it is played, one tick at a time.
// It follows what Furnace does with the effects, but not the macros of the
// instruments. Pitches are in 128ths of a semitone, where note 0 is C-1, and
// volumes in 256ths.
import { NOTE_OFF } from './furnaceFile.js';

export const PITCH_UNITS = 128;
const VOLUME_UNITS = 256;
// The notes of the chip
const lowestPitch = 13 * PITCH_UNITS;
const highestPitch = 108 * PITCH_UNITS - 1;
// Where the slides 01 and 02 are going, beyond the notes that can be heard
const farUp = 267;
const farDown = -48;
const CENTER = 0x80;

const vibratoSteps = 64;
const tremoloSteps = 128;
const sine = Array.from({ length: vibratoSteps }, (_, i) => Math.trunc(127 * Math.sin((2 * Math.PI * i) / vibratoSteps)));
const tremolo = Array.from({ length: tremoloSteps }, (_, i) => Math.trunc(127.5 * (1 - Math.cos((2 * Math.PI * i) / tremoloSteps))));
const triangle = (position) => {
    const distance = position & 16 ? 32 - (position & 31) : position & 31;
    return 8 * (position & 32 ? -distance : distance);
};
const vibratoShapes = [
    (position) => sine[position],
    (position) => Math.max(0, sine[position]),
    (position) => Math.min(0, sine[position]),
    triangle,
    (position) => 2 * position,
    (position) => -2 * position,
    (position) => (position >= 32 ? -127 : 127),
    undefined,
    (position) => (position >= 32 ? 0 : 127),
    (position) => (position >= 32 ? 0 : -127),
    (position) => sine[position >> 1],
    (position) => sine[32 | position >> 1],
];
const RANDOM = 7;

const high = (value) => value >> 4;
const low = (value) => value & 15;

// The effects that change the channel, by their codes. Those that aren't
// here or in fmEffects.js or furnacePlayer.js can't be used.
const effects = {
    0x00: (channel, value) => {
        channel.arp = value;
        channel.resetsArp ||= value === 0 && channel.behavior.arpEndsAtNote;
    },
    0x01: (channel, value) => channel.slide(value, farUp),
    0x02: (channel, value) => channel.slide(value, farDown),
    0x03: (channel, value) => channel.startPortamento(value),
    0x04: (channel, value) => {
        channel.lastVibrato = value || channel.lastVibrato;
        channel.setVibrato(value);
    },
    0x05: (channel, value) => {
        channel.setVibrato(value ? channel.lastVibrato : 0);
        channel.slideVolume(value, 64);
    },
    0x06: (channel, value) => {
        channel.startPortamento(value && channel.lastPortamento);
        channel.slideVolume(value, 64);
    },
    0x07: (channel, value) => {
        if (channel.tremolo.depth === 0) {
            channel.tremolo.position = 0;
        }
        Object.assign(channel.tremolo, { depth: low(value), rate: high(value) });
        if (low(value) > 0) {
            channel.setVolumeSpeed(0, true);
        } else {
            channel.heardVolume = channel.volume >> 8;
        }
    },
    0x0a: (channel, value) => channel.slideVolume(value, 64),
    0x0c: (channel, value) => {
        channel.retrigger = value > 0 ? { every: value, wait: 0 } : null;
    },
    0xd3: (channel, value, cell) => channel.slideVolumeTo(cell.volume, value),
    0xd4: (channel, value, cell) => channel.slideVolumeTo(cell.volume, value * VOLUME_UNITS),
    0xdc: (channel, value) => channel.schedule('silence', value),
    0xe1: (channel, value) => channel.slideNotes(high(value), low(value)),
    0xe2: (channel, value) => channel.slideNotes(high(value), -low(value)),
    0xe3: (channel, value) => {
        channel.vibrato.shape = value === RANDOM ? 0 : value;
    },
    0xe4: (channel, value) => {
        channel.vibrato.fine = value;
    },
    0xe5: (channel, value) => {
        const scaled = (value - CENTER) * channel.behavior.pitchScale;
        channel.detune = Math.max(-CENTER, Math.min(CENTER - 1, scaled));
    },
    0xe6: (channel, value) => channel.scheduleNote((high(value) & 7) + 1, value & 0x80 ? -low(value) : low(value)),
    0xe8: (channel, value) => channel.scheduleNote(high(value) + 1, low(value)),
    0xe9: (channel, value) => channel.scheduleNote(high(value) + 1, -low(value)),
    0xea: (channel, value) => {
        channel.isLegato = value > 0;
    },
    0xec: (channel, value) => channel.schedule('cut', value),
    0xf3: (channel, value) => channel.setVolumeSpeed(value),
    0xf4: (channel, value) => channel.setVolumeSpeed(-value),
    0xf8: (channel, value) => channel.stepVolume(value),
    0xf9: (channel, value) => channel.stepVolume(-value),
    0xfa: (channel, value) => channel.slideVolume(value, VOLUME_UNITS),
    0xfc: (channel, value) => channel.schedule('cut', value, 0),
};
// Done after the note has started
const lateEffects = {
    0xf1: (channel, value) => channel.movePitch(value, farUp),
    0xf2: (channel, value) => channel.movePitch(value, farDown),
};
const volumeSlides = [0xd3, 0xd4];

export const isChannelEffect = (code) => code in effects || code in lateEffects;

export class FurnaceChannel {
    constructor(behavior, highestVolume) {
        this.behavior = behavior;
        this.highestVolume = highestVolume * VOLUME_UNITS + VOLUME_UNITS - 1;
        this.volume = this.highestVolume;
        this.heardVolume = highestVolume;
        this.volumeSpeed = 0;
        this.volumeTarget = null;
        this.note = 0;
        this.basePitch = 0;
        this.detune = 0;
        this.vibrato = { depth: 0, rate: 0, position: 0, shape: 0, fine: 15 };
        this.lastVibrato = 0;
        this.vibratoPitch = 0;
        this.tremolo = { depth: 0, rate: 0, position: 0 };
        // Where the pitch is going: { target, speed }, or null
        this.portamento = null;
        this.lastPortamento = 0;
        // The portamento is to the note of the channel (03, E1 and E2)
        this.isInPortamento = false;
        this.arp = 0;
        this.arpSpeed = 1;
        this.arpWait = 0;
        this.arpStage = -1;
        this.isLegato = false;
        this.isOn = false;
        // What happens later: ticks until then
        this.waiting = { cut: 0, silence: 0 };
        this.nextNote = null;
        this.retrigger = null;
        this.instrument = undefined;
        this.hasNewInstrument = false;
        this.startTick();
    }

    // What happened to the note at this tick: 'on', 'off' or nothing. An 'on'
    // goes before an 'off'.
    startTick() {
        this.happened = undefined;
        this.usesInstrument = false;
    }

    // In 128ths of a semitone, as the chip gets it
    get pitch() {
        return Math.max(lowestPitch, Math.min(highestPitch, this.basePitch + this.detune + this.vibratoPitch));
    }

    startRow(cell, rowTicks) {
        const { note, instrument, volume } = cell;
        this.rowTicks = rowTicks;
        const hasNewInstrument = instrument !== undefined && instrument !== this.instrument;
        if (hasNewInstrument) {
            this.instrument = instrument;
            this.hasNewInstrument = true;
        }
        let isNewNote = false;
        if (note === NOTE_OFF) {
            this.stopNote();
        } else if (note !== undefined) {
            this.note = note;
            isNewNote = true;
        }
        const isSlidTo = cell.effects.find(([code]) => volumeSlides.includes(code))?.[1] > 0;
        if (volume !== undefined && !isSlidTo) {
            this.setVolume(volume * VOLUME_UNITS);
        }
        this.retrigger = null;
        this.isCalled = false;
        this.isNewNote = isNewNote;
        cell.effects.forEach(([code, value]) => effects[code]?.(this, value, cell));
        if (hasNewInstrument && (this.isInPortamento || this.isCalled)) {
            this.attack();
        }
        if (this.isNewNote) {
            this.playNote();
        }
        this.isShorthand = false;
        cell.effects.forEach(([code, value]) => lateEffects[code]?.(this, value));
    }

    playNote() {
        if (!this.behavior.keepsVibrato) {
            this.vibrato.position = 0;
        }
        if (this.isLegato && !this.isInPortamento) {
            this.moveTo(this.note);
        } else if (this.isInPortamento && this.isOn && !this.isShorthand) {
            this.portamento &&= { ...this.portamento, target: this.note };
        } else {
            this.attack();
            this.basePitch = this.note * PITCH_UNITS;
        }
        if (!this.isOn && this.stopsSlides) {
            this.portamento = null;
            this.isInPortamento = false;
        }
        this.stopsSlides = false;
        this.isOn = true;
    }

    attack() {
        this.happened = 'on';
        this.usesInstrument = true;
    }

    // Changes the note without an attack
    moveTo(note) {
        this.basePitch = note * PITCH_UNITS;
        this.usesInstrument = true;
    }

    // After a note that was cut a portamento can go on without an attack
    stopNote(isCut = false) {
        const { isInPortamento, behavior } = this;
        this.isOn &&= isCut && !(isInPortamento && behavior.noteOffStopsSlides);
        if (isInPortamento && behavior.noteOffStopsSlides) {
            if (this.stopsWithNote) {
                this.portamento = null;
                this.stopsWithNote = false;
            }
            this.stopsSlides = true;
        }
        this.happened = 'off';
    }

    slide(speed, target) {
        this.portamento = speed > 0 ? { target, speed } : null;
        this.isInPortamento = false;
        this.stopsWithNote = false;
        this.stopsSlides = false;
    }

    startPortamento(speed) {
        if (speed === 0) {
            this.portamento = null;
            this.isInPortamento = false;
            return;
        }
        this.lastPortamento = speed;
        this.isCalled = true;
        this.portamento = { target: this.note, speed };
        this.isInPortamento = true;
        if (this.isOn) {
            this.isNewNote = false;
        }
        this.stopsWithNote = this.behavior.noteOffStopsPortamento;
        this.stopsSlides = false;
    }

    slideNotes(speed, distance) {
        this.portamento = speed > 0 ? { target: this.note + distance, speed: 4 * speed } : null;
        this.isInPortamento = distance !== 0;
        this.isShorthand = distance !== 0;
        this.stopsWithNote = this.behavior.noteOffStopsPortamento;
        this.stopsSlides = false;
    }

    // Moves the pitch towards a note. Returns true when it is there.
    movePitch(speed, target) {
        const end = target * PITCH_UNITS;
        const step = speed * this.behavior.slideSpeed;
        this.basePitch = end > this.basePitch ? Math.min(end, this.basePitch + step) : Math.max(end, this.basePitch - step);
        return this.basePitch === end;
    }

    setVibrato(value) {
        Object.assign(this.vibrato, { depth: low(value), rate: high(value) });
        this.updateVibrato();
    }

    updateVibrato() {
        const { depth, position, shape, fine } = this.vibrato;
        const wave = (vibratoShapes[shape] ?? vibratoShapes[0])(position);
        this.vibratoPitch = Math.trunc(((depth * wave * fine) >> 4) / 15);
    }

    setVolume(volume) {
        this.volume = Math.max(0, Math.min(this.highestVolume, volume));
        this.heardVolume = this.volume >> 8;
    }

    // The volume can't have a tremolo and slide
    setVolumeSpeed(speed, keepsTremolo = false) {
        this.volumeSpeed = speed;
        this.volumeTarget = null;
        if (!keepsTremolo) {
            Object.assign(this.tremolo, { depth: 0, rate: 0 });
        }
    }

    slideVolume(value, units) {
        this.setVolumeSpeed(units * (low(value) > 0 ? -low(value) : high(value)), value === 0);
    }

    slideVolumeTo(volume, speed) {
        const target = volume === undefined ? null : volume * VOLUME_UNITS;
        this.setVolumeSpeed(target === null ? 0 : target > this.volume ? speed : -speed);
        this.volumeTarget = speed > 0 ? target : null;
    }

    stepVolume(steps) {
        this.setVolumeSpeed(0, true);
        this.setVolume(this.volume + steps * VOLUME_UNITS);
    }

    // `value` 0 is only for the effects that can be done at once
    schedule(what, value, lowest = 1) {
        if (value >= lowest && (this.behavior.delay === 2 || value < this.rowTicks)) {
            this.waiting[what] = value + 1;
        }
    }

    scheduleNote(ticks, distance) {
        this.nextNote = distance === 0 ? null : { ticks, distance };
    }

    // Everything that goes on during a note
    tick(isFirst) {
        if (this.retrigger && --this.retrigger.wait < 0) {
            this.retrigger.wait = this.retrigger.every - 1;
            this.attack();
        }
        const slides = this.behavior.slidesAtOnce || !isFirst;
        this.tickVolume(slides);
        if (this.vibrato.depth > 0) {
            this.vibrato.position = (this.vibrato.position + this.vibrato.rate) % vibratoSteps;
            this.updateVibrato();
        }
        if (this.nextNote && --this.nextNote.ticks < 1) {
            this.note += this.nextNote.distance;
            this.nextNote = null;
            this.moveTo(this.note);
        }
        if (slides) {
            this.tickPortamento();
        }
        this.tickWaiting();
        this.tickArp();
    }

    tickVolume(slides) {
        if (!slides) {
            return;
        }
        const { volumeSpeed: speed, volumeTarget: target } = this;
        if (speed !== 0) {
            // It goes on from where a tremolo left it
            const volume = this.heardVolume * VOLUME_UNITS + this.volume % VOLUME_UNITS;
            const next = volume + speed;
            const isThere = target !== null && (speed > 0 ? next >= target : next <= target);
            // It never turns back, although it can be past the target already
            const end = speed > 0 ? Math.max(volume, target) : Math.min(volume, target);
            this.setVolume(isThere ? end : next);
            if (isThere || next < 0 || next > this.highestVolume) {
                this.volumeSpeed = 0;
                this.volumeTarget = null;
            }
        } else if (this.tremolo.depth > 0) {
            this.tremolo.position = (this.tremolo.position + this.tremolo.rate) % tremoloSteps;
            this.heardVolume = Math.max(0, this.volume - tremolo[this.tremolo.position] * this.tremolo.depth) >> 8;
        }
    }

    tickPortamento() {
        const { portamento } = this;
        if (portamento && this.movePitch(portamento.speed, portamento.target) && this.behavior.slidesEnd) {
            this.portamento = null;
            this.isInPortamento = false;
            this.note = portamento.target;
        }
    }

    tickWaiting() {
        if (this.waiting.cut > 0 && --this.waiting.cut < 1) {
            this.stopNote(true);
        }
        if (this.waiting.silence > 0 && --this.waiting.silence < 1) {
            this.setVolume(0);
        }
    }

    tickArp() {
        if (this.resetsArp) {
            this.moveTo(this.note);
            this.resetsArp = false;
        }
        if (this.arp === 0 || this.portamento || --this.arpWait >= 1) {
            return;
        }
        this.arpWait = this.arpSpeed;
        this.arpStage = (this.arpStage + 1) % 3;
        this.moveTo(this.note + [0, high(this.arp), low(this.arp)][this.arpStage]);
    }
}
