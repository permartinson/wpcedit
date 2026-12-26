// What a channel of the YM2151 sounds like while a song from Furnace is
// played: the instrument, and the effects that change its settings.

// Where the registers of the operators are in a voice (see furnaceFile.js)
const operatorFields = {
    tuning: 2, level: 6, attack: 10, decay: 14, sustain: 18, release: 22,
};
const OPERATORS = 4;
const SILENT = 127;
const operatorNumbers = [0, 1, 2, 3];
// Furnace has the operators in the effects in the order M1, C1, M2, C2, and
// in the instruments M1, M2, C1, C2
const effectOrder = [0, 2, 1, 3];
// The detune, which is written as in furnaceReader.js
const detunes = [7, 6, 5, 0, 1, 2, 3, 4];
// Which operators are heard, for each algorithm
const heard = [[3], [3], [3], [3], [2, 3], [1, 2, 3], [1, 2, 3], [0, 1, 2, 3]];

// How the volume changes an operator
const ALWAYS = 1;
const IF_HEARD = 2;

function setBits(voice, index, mask, value) {
    const lowest = mask & -mask;
    voice[index] = voice[index] & ~mask | value * lowest & mask;
}

// For an effect with the number of the operator in the first digit, or 0 for all
const byDigit = (field, mask, convert = (value) => value) => (voice, value) => {
    const number = value >> 4;
    if (number <= OPERATORS) {
        const chosen = number === 0 ? operatorNumbers : [effectOrder[number - 1]];
        chosen.forEach((operator) => setBits(voice, operatorFields[field] + operator, mask, convert(value & 15)));
    }
};
// For an effect that is for one operator, or for all without a number
const forOperator = (field, mask, number) => (voice, value) => {
    const chosen = number === undefined ? operatorNumbers : [effectOrder[number]];
    chosen.forEach((operator) => setBits(voice, operatorFields[field] + operator, mask, value));
};
const forChannel = (index, mask) => (voice, value) => setBits(voice, index, mask, value);
const inOrder = (firstCode, field, mask, numbers) => Object.fromEntries(numbers.map((number, i) => [firstCode + i, forOperator(field, mask, number)]));
const each = [0, 1, 2, 3];
const allAndEach = [undefined, ...each];

const effects = {
    0x11: forChannel(0, 0x38),
    ...inOrder(0x12, 'level', 0x7f, each),
    0x16: (voice, value) => value >= 0x10 && byDigit('tuning', 0x0f)(voice, value),
    ...inOrder(0x19, 'attack', 0x1f, allAndEach),
    0x50: byDigit('decay', 0x80),
    0x51: byDigit('release', 0xf0),
    0x52: byDigit('release', 0x0f),
    0x53: byDigit('tuning', 0x70, (value) => detunes[value & 7]),
    0x54: byDigit('attack', 0xc0),
    0x55: byDigit('sustain', 0xc0),
    ...inOrder(0x56, 'decay', 0x1f, allAndEach),
    ...inOrder(0x5b, 'sustain', 0x1f, allAndEach),
    0x61: forChannel(0, 0x07),
    0x62: forChannel(1, 0x70),
    0x63: forChannel(1, 0x03),
};

export const isVoiceEffect = (code) => code in effects;

// A new instrument in Furnace. Notes without an instrument also sound like it.
export const newVoice = {
    registers: [
        0xe0, 0, 0x25, 0x21, 0x71, 0x71, 0x2a, 0x30, 0x12, 0x02, 0x1f, 0x1f, 0x1f, 0x1f,
        0x08, 0x04, 0x0a, 0x09, 0, 0, 0, 0, 0xf3, 0xb1, 0xf4, 0xf9,
    ],
    operators: 0x0f,
    volumeScaling: [IF_HEARD, IF_HEARD, IF_HEARD, IF_HEARD],
};

export class FurnaceVoice {
    constructor() {
        this.use(newVoice);
    }

    use({ registers, operators, volumeScaling }) {
        Object.assign(this, { registers: [...registers], operators, volumeScaling });
    }

    change([code, value]) {
        effects[code]?.(this.registers, value);
    }

    // The registers and the volume that sound like the voice does with the
    // volume. The volume is for the operators that are heard, so if it changes
    // others too, it has to be a part of the registers.
    withVolume(volume) {
        const levels = operatorNumbers.map((operator) => operatorFields.level + operator);
        const registers = [...this.registers];
        operatorNumbers.filter((operator) => !this.isOn(operator)).forEach((operator) => {
            registers[levels[operator]] = SILENT;
        });
        const carriers = heard[registers[0] & 7];
        const scaled = operatorNumbers.filter((operator) => {
            const scaling = this.volumeScaling[operator];
            return scaling === ALWAYS || (scaling === IF_HEARD && carriers.includes(operator));
        });
        if (scaled.join() === carriers.join()) {
            return { registers, volume };
        }
        scaled.forEach((operator) => {
            registers[levels[operator]] = Math.min(SILENT, registers[levels[operator]] + SILENT - volume);
        });
        return { registers, volume: SILENT };
    }

    // The levels of the operators that are heard, with the volume
    levels(volume) {
        return heard[this.registers[0] & 7].map((operator) => Math.min(SILENT, this.registers[operatorFields.level + operator] + SILENT - volume));
    }

    isOn(operator) {
        return (this.operators >> operator & 1) > 0;
    }
}
