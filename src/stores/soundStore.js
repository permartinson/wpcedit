import { defineStore } from 'pinia';
import { DCSExplorer, EncodedSound, SAMPLE_RATE, formatAddress, formatTrackNumber } from 'dcsexplorer';
import { Pin2151Explorer } from 'pin2151explorer';
import { get, set } from './cache.js';
import { chipNames, describeFiles, planSoundFiles } from '../helpers/soundRoms.js';
import { makeOlderChanges } from '../helpers/olderChanges.js';
import { withUnmade } from '../helpers/unmadeChanges.js';
import { fileNameOf } from '../helpers/romFiles.js';

// The sound ROMs of the opened game, as [{ path, bytes }], and the Rom from
// DCSExplorer.load() or Pin2151Explorer.load() when all of them are there. They
// are kept outside the store's state, so that Vue doesn't make the data
// reactive. For games from before DCS the changes are made here, but most of
// the reading is in helpers/olderSounds.js, since it takes longer.
let soundFiles = [];
let sounds = null;
// The changes to the sounds and tracks, in order. Each is a list of what was
// changed together: new sounds as { index, bytes }, and tracks as
// { track, steps } with the number of the track. For games from before DCS they
// are as in helpers/olderChanges.js.
let changes = [];
// The changes that couldn't be made again when the app started, as in
// helpers/unmadeChanges.js
let unmade = [];

// How many sounds are read between the pauses that let the browser draw
const soundsPerPause = 25;
const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

// A new sound as edit() wants it. Only the bytes are used, and they are what
// is kept in the browser.
const storedSound = (bytes) => new EncodedSound({ bytes, samples: new Int16Array(0), address: 0, level: 0, highCut: 0 });

// What a change was, for the user
const describeSoundChange = (change) => change.map(({ index, track }) => (track === undefined
    ? `The sound ${nameOfSound(index)}`
    : `The track ${formatTrackNumber(track)}`));

// The name in the Sounds view, or a number when the sound can't be read. Sounds
// from before DCS keep the name that they had from the start.
function nameOfSound(index) {
    const info = sounds?.sounds.info(index);
    return info ? formatAddress(info.originalAddress ?? info.address) : `number ${index + 1}`;
}

// Makes the changes on the sound ROMs as they were loaded. Throws if one of
// them can't be made.
function makeDcsChanges(rom, wanted) {
    rom.sounds.revert();
    rom.tracks.revert();
    wanted.flat().forEach(({ index, bytes, track, steps }) => {
        if (steps) {
            rom.tracks.edit(track, steps);
        } else {
            rom.sounds.edit(index, storedSound(bytes));
        }
    });
}

const noFiles = () => ({ system: 'dcs', files: [], missing: [], needsFirst: false, soundName: '' });

export const useSoundStore = defineStore('soundStore', {
    state: () => ({
        // What is loaded: `files` as [{ name, chip, isDamaged }], and the
        // rest, such as `system`, as from describeFiles() in helpers/soundRoms.js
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
        // How many changes there are to the sounds and tracks, for Undo
        changeCount: 0,
        // How many changes couldn't be made again when the app started
        unmadeCount: 0,
        // Counts up when sounds or tracks have changed, so that views read them again
        soundRevision: 0,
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
            changes = [];
            this.setUnmade([]);
            soundFiles = described.files.map(({ path, bytes }) => ({ path, bytes }));
            sounds = null;
            this.system = described.system;
            this.files = described.files.map(({ path, chip, isDamaged }) => ({ name: fileNameOf(path), chip: chipNames([chip])[0], isDamaged }));
            this.missing = described.missing;
            this.needsFirst = described.needsFirst;
            this.soundName = described.soundName;
            this.check = check;
            this.error = '';
            this.isReady = false;
            if (files.length > 0 && !described.needsFirst && described.missing.length === 0) {
                try {
                    sounds = (described.system === 'dcs' ? DCSExplorer : Pin2151Explorer).load(this.originalFiles());
                    this.isReady = true;
                } catch (error) {
                    this.error = error.message;
                }
            }
            this.changeCount = 0;
            this.revision++;
        },
        save() {
            set('soundRoms', { files: soundFiles, check: this.check });
            this.saveChanges();
        },
        saveChanges() {
            set('soundEdits', withUnmade(changes, unmade));
        },
        setUnmade(list) {
            unmade = list;
            this.unmadeCount = list.length;
        },
        // What the changes that couldn't be made were, as texts for the user
        describeUnmade() {
            return unmade.flatMap(({ change }) => describeSoundChange(change));
        },
        // Removes them, when the user has said so
        removeUnmade() {
            this.setUnmade([]);
            this.saveChanges();
        },
        // Loads the sound ROMs again when the app starts: as they were loaded,
        // and the changes, which are made again. Those that can't be made are
        // kept, and the user is told about them.
        async restore() {
            const saved = await get('soundRoms');
            if (saved?.files?.length > 0) {
                this.show(saved.files, saved.check);
                this.makeAgain(await get('soundEdits') ?? []);
            }
        },
        makeAgain(wanted) {
            if (!sounds) {
                this.setUnmade(wanted.map((change) => ({ position: 0, change })));
                return;
            }
            try {
                this.replay(wanted);
                return;
            } catch {
                // One at a time, to find those that can be made
            }
            const failed = [];
            for (const change of wanted) {
                try {
                    this.replay([...changes, change]);
                } catch (error) {
                    console.warn(error.message);
                    failed.push({ position: changes.length, change });
                }
            }
            this.setUnmade(failed);
        },
        clear() {
            soundFiles = [];
            sounds = null;
            changes = [];
            unmade = [];
            this.$reset();
            set('soundRoms', null);
            set('soundEdits', null);
        },
        // Replaces sounds, as one change. `news` is [{ index, sound }] with
        // each sound from the encoder. Throws if one of them doesn't fit.
        replaceSounds(news) {
            this.replay([...changes, news.map(({ index, sound }) => ({ index, bytes: sound.bytes }))]);
            this.saveChanges();
        },
        // Changes a track, as one change. Throws if the steps can't be used,
        // or don't fit in the ROM.
        editTrack(number, steps) {
            this.replay([...changes, [{ track: number, steps }]]);
            this.saveChanges();
        },
        // Replaces the music of a track in a game from before DCS, as one change.
        // `song` is from readFurnace() in helpers/olderSounds.js. Throws if it
        // doesn't fit.
        replaceMusic(song) {
            this.replay([...changes, [song]]);
            this.saveChanges();
        },
        // Takes back the last change
        undo() {
            this.replay(changes.slice(0, -1));
            this.saveChanges();
        },
        revertAll() {
            this.replay([]);
            this.setUnmade([]);
            this.saveChanges();
        },
        // Makes the changes on the sound ROMs as they were loaded. If one of
        // them can't be made, it goes back to the changes from before.
        replay(wanted) {
            if (!sounds) {
                return;
            }
            const make = (list) => (this.system === 'dcs' ? makeDcsChanges : makeOlderChanges)(sounds, list);
            try {
                make(wanted);
                changes = wanted;
            } catch (error) {
                make(changes);
                throw error;
            } finally {
                this.changeCount = changes.length;
                this.soundRevision++;
            }
        },
        // The sound ROMs that have changed, as [{ name, bytes }], with the
        // names that they were loaded with
        changedFiles() {
            return (sounds?.changedFiles ?? []).map(({ inputIndex, bytes }) => ({ name: fileNameOf(soundFiles[inputIndex].path), bytes }));
        },
        // The sound ROMs as they were loaded, for the workers
        originalFiles() {
            return soundFiles.map(({ bytes }) => bytes);
        },
        // The changes, for the workers
        madeChanges() {
            return changes;
        },
        // The sound as samples. DCS sounds are without the frame where they fade out.
        samplesOf(index) {
            const samples = sounds?.sounds.get(index)?.samples ?? null;
            return this.system === 'dcs' ? samples?.slice(0, -240) ?? null : samples;
        },
        // The sounds as [{ index, name, duration, size, room, tracks,
        // trackNames, isLooped, isEdited }]. Reading them takes a moment, so there are pauses.
        // Returns null if the sounds changed meanwhile.
        async readSounds() {
            const rom = sounds;
            const { soundRevision } = this;
            const list = [];
            for (let index = 0; index < (rom?.sounds.count ?? 0); index++) {
                if (index > 0 && index % soundsPerPause === 0) {
                    await pause();
                    if (rom !== sounds || soundRevision !== this.soundRevision) {
                        return null;
                    }
                }
                const { address, duration, size, room, tracks, isLooped, isEdited } = rom.sounds.info(index);
                list.push({ index, name: formatAddress(address), duration, size, room, tracks, trackNames: tracks.map(formatTrackNumber), isLooped, isEdited });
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
        // With steps it is the track as it would be with them.
        trackWavOf(number, steps) {
            return sounds?.tracks.mix(number, steps)?.toWav() ?? null;
        },
        // The same samples a little at a time, as a source for playWhileMade()
        // in helpers/soundPlayer.js. They are made so fast that it needs no
        // worker. Throws if the steps can't be used.
        trackStreamOf(number, steps) {
            const chunks = sounds.tracks.mixChunks(number, steps);
            return {
                sampleRate: SAMPLE_RATE,
                next: async () => chunks.next().value ?? null,
                close: () => chunks.return(),
            };
        },
        // What the track does, step by step (see rom.tracks.steps() in the library)
        stepsOf(number) {
            return sounds?.tracks.steps(number) ?? [];
        },
        // The track as it would be with the steps. Throws if they can't be used.
        previewTrack(number, steps) {
            return sounds?.tracks.get(number, steps) ?? null;
        },
        // The channels that a sound in a track can be played on. The sound
        // programs have four or six, and nothing is heard on the others. A
        // game that only uses the first four may have six too.
        channels() {
            const used = this.readTracks().flatMap(({ channel, sounds: played }) => [channel, ...played.map((sound) => sound.channel)]);
            return used.some((channel) => channel > 3) ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3];
        },
        tracksText() {
            return sounds?.tracks.toText() ?? '';
        },
    },
});
