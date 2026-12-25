import { defineStore } from 'pinia';
import { DCSExplorer, formatAddress } from 'dcsexplorer';
import { get, set } from './idb.js';
import { chipNames, describeFiles, planSoundFiles } from '../helpers/soundRoms.js';
import { fileNameOf } from '../helpers/romFiles.js';

// The sound ROMs of the opened game, as [{ path, bytes }], and the Rom from
// DCSExplorer.load() when all of them are there. They are kept outside the
// store's state, so that Vue doesn't make the data reactive.
let soundFiles = [];
let sounds = null;

// How many sounds are read between the pauses that let the browser draw
const soundsPerPause = 25;
const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

const noFiles = () => ({ files: [], missing: [], needsFirst: false, soundName: '' });

export const useSoundStore = defineStore('soundStore', {
    state: () => ({
        // What is loaded: `files` as [{ name, chip, isDamaged }], and the
        // rest as from describeFiles() in helpers/soundRoms.js
        ...noFiles(),
        // Whether the sound is for the opened game: 'same', 'other' or 'unknown'
        check: 'same',
        // All sound ROMs are there, and can be read
        isReady: false,
        // Why they can't be read, although all are there
        error: '',
        // About files that were left out when the game was opened
        message: '',
        // Counts up when other sound ROMs are loaded, so that views read them again
        revision: 0,
    }),
    actions: {
        // Works out what adding files would do (see planSoundFiles())
        plan(incoming, game) {
            return planSoundFiles({ existing: soundFiles, incoming, game });
        },
        // Uses the files of a plan
        use({ files, check, leftOut = [] }) {
            this.show(files, check);
            this.message = leftOut.length > 0 ? `Left out, since they don't belong with the others: ${leftOut.map(fileNameOf).join(', ')}.` : '';
            this.save();
        },
        // Takes the sound ROMs from the files that the game was opened from.
        // Nothing is asked then: what isn't right for the game is left out,
        // and the Sounds view tells about it.
        addFromStart(roms, game, gamePath) {
            this.clear();
            const plan = planSoundFiles({ incoming: roms, game, near: gamePath });
            if (plan.error) {
                return; // the view asks for the sound ROMs, or tells why it can't read them
            }
            if (plan.check === 'other') {
                this.message = `The sound ROMs in the files you opened are for ${plan.soundName}, so they are not loaded.`;
                return;
            }
            this.use(plan);
        },
        show(files, check) {
            const described = describeFiles(files);
            soundFiles = described.files.map(({ path, bytes }) => ({ path, bytes }));
            sounds = null;
            this.files = described.files.map(({ path, chip, isDamaged }) => ({ name: fileNameOf(path), chip: chipNames([chip])[0], isDamaged }));
            this.missing = described.missing;
            this.needsFirst = described.needsFirst;
            this.soundName = described.soundName;
            this.check = check;
            this.error = '';
            if (files.length > 0 && !described.needsFirst && described.missing.length === 0) {
                try {
                    sounds = DCSExplorer.load(soundFiles.map(({ bytes }) => bytes));
                } catch (error) {
                    this.error = error.message;
                }
            }
            this.isReady = sounds !== null;
            this.revision++;
        },
        save() {
            set('soundRoms', { files: soundFiles, check: this.check });
        },
        // Loads the sound ROMs again when the app starts
        async restore() {
            const saved = await get('soundRoms');
            if (saved?.files?.length > 0) {
                this.show(saved.files, saved.check);
            }
        },
        clear() {
            soundFiles = [];
            sounds = null;
            this.$reset();
            set('soundRoms', null);
        },
        // The sounds as [{ index, address, name, duration, size, tracks,
        // isLooped }]. Reading them takes a moment, so there are pauses.
        // Returns null if other sound ROMs were loaded meanwhile.
        async readSounds() {
            const rom = sounds;
            const list = [];
            for (let index = 0; index < (rom?.sounds.count ?? 0); index++) {
                if (index > 0 && index % soundsPerPause === 0) {
                    await pause();
                    if (rom !== sounds) {
                        return null;
                    }
                }
                const { address, duration, size, tracks, isLooped } = rom.sounds.info(index);
                list.push({ index, name: formatAddress(address), duration, size, tracks, isLooped });
            }
            return list;
        },
        readTracks() {
            return sounds ? [...sounds.tracks] : [];
        },
        // The sound as a WAV file, or null if it is damaged. One that repeats
        // has loop points.
        wavOf(index) {
            const loop = sounds?.sounds.info(index)?.isLooped ?? false;
            return sounds?.sounds.get(index)?.toWav({ loop }) ?? null;
        },
        // The whole track as a WAV file, or null if it plays nothing or has a
        // damaged sound. One with a part that repeats has loop points.
        trackWavOf(number) {
            return sounds?.tracks.mix(number)?.toWav() ?? null;
        },
        tracksText() {
            return sounds?.tracks.toText() ?? '';
        },
    },
});
