// What ImportSoundsDialog.vue needs to know about each kind of sound board:
// - hasTone: whether the settings are more than the volume
// - matchesVolume: whether new sounds start as loud as the old ones
// - sampleRate(sound): the samples per second that encode() wants
// - encode(sound, samples, settings): resolves to { bytes, size, wav }, or to
//   null if it was stopped
// - describe(result, sound): what is shown when it is done
// - isSqueezed(sound, duration): whether the space makes the sound noisy
// - lengthText(sound, duration): what is shown about the length
import { SAMPLE_RATE } from 'dcsexplorer';
import { createOlderSounds } from './olderSoundsWorker.js';
import { createSoundEncoder } from './soundEncoder.js';
import { encodeOptions, highCutText, lengthText, sectionsProblem } from './soundImport.js';

// Bits per second. Most sounds in the games have 20,000 to 40,000.
const noisyBelow = 14000;
const bytes = (number) => number.toLocaleString('en-US');

function createDcsTarget(files) {
    const encoder = createSoundEncoder(files);
    return {
        hasTone: true,
        matchesVolume: false,
        sampleRate: () => SAMPLE_RATE,
        async encode({ index }, samples, settings) {
            const problem = sectionsProblem(settings.sections);
            if (problem) {
                throw new Error(problem);
            }
            const sound = await encoder.encode(index, samples, encodeOptions(settings));
            return sound && { bytes: sound.bytes, size: sound.size, highCut: sound.highCut, wav: sound.toWav() };
        },
        describe: ({ size, highCut }, { room }) => `The new sound takes ${bytes(size)} of ${bytes(room)} bytes, with treble up to ${highCutText(highCut)}.`,
        isSqueezed: ({ room }, duration) => room * 8 / duration < noisyBelow,
        lengthText: ({ duration, isLooped }, newDuration) => lengthText(duration, newDuration, { isLooped, canEdit: true }),
        stop: () => encoder.stop(),
        close: () => encoder.close(),
    };
}

// Speech has one bit for each sample and sampled sounds have eight, so the
// length decides the size
function createOlderTarget(files, changes) {
    const sounds = createOlderSounds(files, changes);
    return {
        hasTone: false,
        matchesVolume: true,
        sampleRate: (sound) => sound.sampleRate,
        encode: async ({ index }, samples) => await sounds.run('encodeSound', index, samples) ?? null,
        describe: ({ size }, { room }) => `The new sound takes ${bytes(size)} bytes, and there is room for ${bytes(room)}.`,
        isSqueezed: () => false,
        lengthText: ({ duration, isLooped }, newDuration) => lengthText(duration, newDuration, { isLooped, canEdit: false }),
        stop: () => sounds.stop(),
        close: () => sounds.close(),
    };
}

// `system` is as in stores/soundStore.js, and `files` and `changes` are its
// sound ROMs and the changes to them
export function createImportTarget({ system, files, changes }) {
    return system === 'dcs' ? createDcsTarget(files) : createOlderTarget(files, changes);
}
