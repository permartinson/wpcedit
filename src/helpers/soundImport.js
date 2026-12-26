// Reads sound files and prepares them for the encoders in DCSExplorer.js and
// Pin2151Explorer.js
import { SAMPLE_RATE } from 'dcsexplorer';
import { soundFileName } from './soundText.js';

// Longer files are most likely chosen by mistake, and take minutes to encode
export const longestSeconds = 120;

const highestSample = 32767;
// Every frequency is a whole number of these (see the format's 256 samples)
const frequencyStep = SAMPLE_RATE / 256;
const bandCount = 16;

const hertz = (value) => `${Math.round(value).toLocaleString('en-US')} Hz`;
const kilohertz = (value) => `${(value / 1000).toFixed(1)} kHz`;

// The 16 frequency bands that the sound board has, as [{ name, end }]
export const bands = Array.from({ length: bandCount }, (_, band) => {
    // The first two share the width of one, and the last is as wide as two
    const edge = (number) => (number === 0 ? 0 : number === 1 ? 4 : number === bandCount ? 128 : 8 * (number - 1)) * frequencyStep;
    return { name: `${hertz(edge(band))} to ${hertz(edge(band + 1))}`, end: edge(band + 1) };
});

// Where the treble can end
export const highCuts = bands.slice(3).map(({ end }) => ({ value: end, label: kilohertz(end) }));
export const highCutText = (highCut) => kilohertz(highCut);

// The settings that a new import starts with. `volume` and what is in
// `bandQuality` and `sections` are in dB.
export const automaticSettings = () => ({ volume: 0, highCut: 0, bandQuality: Array(bandCount).fill(0), sections: [] });

// The options for rom.sounds.encode()
export function encodeOptions({ highCut, bandQuality, sections }) {
    return {
        ...(highCut > 0 && { highCut }),
        ...(bandQuality.some((value) => value !== 0) && { bandQuality: [...bandQuality] }),
        ...(sections.length > 0 && { sections: sections.map(({ start, end, quality }) => ({ start, end, quality })) }),
    };
}

// What is wrong with the sections, or an empty text
export function sectionsProblem(sections) {
    const isWrong = ({ start, end, quality }) => ![start, end, quality].every(Number.isFinite) || start < 0 || end <= start;
    return sections.some(isWrong) ? 'Each part needs a start, an end that comes after it, and a quality.' : '';
}

// Reads a sound file that the browser can play, as a Float32Array with one
// channel. Throws an error with a text for the user.
export async function readSoundFile(file, sampleRate) {
    const data = await file.arrayBuffer();
    const context = new OfflineAudioContext(1, 1, sampleRate);
    let buffer;
    try {
        buffer = await context.decodeAudioData(data);
    } catch {
        throw new Error('The browser can\'t read it as a sound. Try a WAV or MP3 file.');
    }
    if (buffer.duration > longestSeconds) {
        throw new Error(`It is longer than ${longestSeconds} seconds.`);
    }
    return mixChannels(Array.from({ length: buffer.numberOfChannels }, (_, channel) => buffer.getChannelData(channel)));
}

export function mixChannels(channels) {
    return channels[0].map((_, i) => channels.reduce((sum, channel) => sum + channel[i], 0) / channels.length);
}

// The samples for the encoder, with the volume changed. What is too loud is
// cut off, as when it is played.
export function toSamples(sound, volume = 0) {
    const gain = 10 ** (volume / 20) * (highestSample + 1);
    return Int16Array.from(sound, (sample) => Math.max(-highestSample - 1, Math.min(highestSample, Math.round(sample * gain))));
}

// True if the volume makes some of the sound too loud
export function isTooLoud(sound, volume) {
    const limit = 1.0001 / 10 ** (volume / 20);
    return volume > 0 && sound.some((sample) => Math.abs(sample) > limit);
}

// The change in dB that makes the sound as loud as the samples, in half dB
export function matchingVolume(sound, samples) {
    const power = (values, scale) => values.reduce((sum, value) => sum + (value / scale) ** 2, 0) / values.length;
    const [own, wanted] = [power(sound, 1), power(samples, highestSample + 1)];
    if (own === 0 || wanted === 0) {
        return 0;
    }
    return Math.round(20 * Math.log10(wanted / own)) / 2;
}

const withoutExtension = (name) => name.replace(/\.[^.]*$/, '');

// Finds which sound each file is for, by its name: the address, such as
// 12B4EC.wav or BC-412C.wav, as they are exported. Returns { found: [{ file, sound }], unknown: [file] }. When
// there are several files for a sound, the last one counts.
export function matchFiles(files, sounds) {
    const byName = new Map(sounds.filter(({ size }) => size !== undefined).map((sound) => [withoutExtension(soundFileName(sound.name)), sound]));
    const found = new Map();
    const unknown = [];
    for (const file of files) {
        const sound = byName.get(withoutExtension(file.name).trim().toUpperCase());
        if (sound) {
            found.set(sound.index, { file, sound });
        } else {
            unknown.push(file);
        }
    }
    return { found: [...found.values()], unknown };
}

// About the length of a new sound, or an empty text if it is the same.
// DCS sounds are stored in frames of 7.68 ms, so small differences don't count.
export function lengthText(oldDuration, newDuration, { isLooped, canEdit }) {
    const difference = newDuration - oldDuration;
    if (Math.abs(difference) < 0.02) {
        return '';
    }
    const amount = `${Math.abs(difference).toFixed(2)} s ${difference > 0 ? 'longer' : 'shorter'} than the old one`;
    if (isLooped) {
        return `The new sound is ${amount}. It repeats, so it may get out of step with other sounds.`;
    }
    const about = difference > 0
        ? 'The tracks don\'t wait for it, so the end may be cut off.'
        : 'The tracks don\'t change, so there may be silence after it.';
    return `The new sound is ${amount}. ${about}${canEdit ? ' The times can be changed with Edit in the list of tracks.' : ''}`;
}
