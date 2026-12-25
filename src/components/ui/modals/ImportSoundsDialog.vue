<template>
    <BaseModal :show="show" labelledBy="import-sounds-title" @close="close">
        <ModalHeader
            :stepBtns="false"
            :closeBtn="true"
            :title="title"
            titleId="import-sounds-title"
            @close="close">
        </ModalHeader>
        <div class="modal-body" v-if="show" tabindex="0" role="region" aria-label="Import">
            <p v-if="unknownText" class="body-sm" role="alert">{{ unknownText }}</p>
            <div v-if="items.length > 1" class="files" role="group" aria-label="Sound to listen to and adjust">
                <StandardButton v-for="(item, index) in items" :key="item.sound.index" size="small" :type="index === current ? 'primary' : ''" :aria-pressed="index === current" @click="choose(index)">{{ item.sound.name }}{{ stateText(item) }}</StandardButton>
            </div>

            <template v-if="item">
                <p class="body-sm">{{ aboutText }}</p>
                <p v-if="lengthNote" class="body-sm">{{ lengthNote }}</p>
                <p v-if="item.error" class="body-sm error" role="alert">{{ item.error }}</p>
                <template v-if="item.samples">
                    <h3 class="label-md heading">Listen</h3>
                    <div class="listen">
                        <SoundButton v-for="choice in choices" :key="choice.key" compact kind="" :name="choice.name" :isPlaying="player.playing === choice.key" @toggle="toggle(choice)">{{ choice.name }}</SoundButton>
                    </div>
                    <p class="body-sm" role="status">{{ statusText }}</p>
                    <p v-if="isSqueezed" class="body-sm">The file is long for this space, so the sound gets noisy. A shorter file, or a sound that takes more bytes, gives better quality.</p>
                    <p v-if="tooLoud" class="body-sm">At this volume the loudest parts are cut off.</p>
                    <h3 class="label-md heading">Settings</h3>
                    <SoundSettings :settings="item.settings" :duration="duration(item)" @change="changeSettings" @matchVolume="matchVolume"></SoundSettings>
                </template>
            </template>
            <p v-if="replaceError" class="body-sm error" role="alert">{{ replaceError }}</p>
        </div>
        <ModalFooter>
            <div class="button-container">
                <StandardButton v-if="items.length > 0" size="small" type="primary" :disabled="!canReplace" @click="replace">{{ replaceText }}</StandardButton>
                <StandardButton size="small" @click="close">Cancel</StandardButton>
            </div>
        </ModalFooter>
    </BaseModal>
</template>

<script>
import { markRaw } from 'vue';
import { DcsSound, SAMPLE_RATE } from 'dcsexplorer';
import BaseModal from './BaseModal.vue';
import ModalHeader from './ModalHeader.vue';
import ModalFooter from './ModalFooter.vue';
import StandardButton from '../buttons/StandardButton.vue';
import SoundButton from '../sounds/SoundButton.vue';
import SoundSettings from '../sounds/SoundSettings.vue';
import store from "../../../stores/store.js";
import { useSoundStore } from '../../../stores/soundStore.js';
import { createSoundEncoder } from '../../../helpers/soundEncoder.js';
import { automaticSettings, encodeOptions, highCutText, isTooLoud, lengthText, matchFiles, matchingVolume, readSoundFile, sectionsProblem, toSamples } from '../../../helpers/soundImport.js';
import { createSoundPlayer } from '../../../helpers/soundPlayer.js';
import { listText } from '../../../helpers/soundRoms.js';

const SoundStore = useSoundStore(store);

// How long to wait for more changes to the settings before encoding, in ms
const settingsPause = 300;
// Bits per second. Most sounds in the games have 20,000 to 40,000.
const noisyBelow = 14000;
const bytes = (number) => number.toLocaleString('en-US');

// Replaces sounds with sound files. Each file is encoded to fit where the old
// sound is, and can be listened to and adjusted before anything changes.
export default {
    name: 'ImportSoundsDialog',
    components: {
        BaseModal,
        ModalHeader,
        ModalFooter,
        StandardButton,
        SoundButton,
        SoundSettings
    },
    props: {
        // { files, sound }: the chosen files, and the sound to replace, or
        // null when the names of the files tell. Null when it is closed.
        request: Object,
        // As from readSounds() in stores/soundStore.js
        sounds: Array
    },
    emits: ['close', 'replaced'],
    data() {
        return {
            // One for each sound: { sound, file, samples, settings, result,
            // error }. `samples` is what was in the file and `result` the
            // EncodedSound, or null until they are ready.
            items: [],
            current: 0,
            unknown: [],
            replaceError: '',
            player: createSoundPlayer()
        }
    },
    computed: {
        show() {
            return this.request !== null;
        },
        item() {
            return this.items[this.current];
        },
        title() {
            return this.items.length === 1 ? `Replace sound ${this.items[0].sound.name}` : 'Import sounds';
        },
        unknownText() {
            if (this.unknown.length === 0) {
                return '';
            }
            const names = listText(this.unknown.map(({ name }) => name));
            return `Left out: ${names}. The name of a file has to be the address of a sound in the game, such as 12B4EC.wav. You can also use the Replace button for a sound, with any file.`;
        },
        aboutText() {
            const { file, sound } = this.item;
            const others = sound.tracks.length - 1;
            return `${file.name} replaces the sound.${others > 0 ? ` It is played by ${sound.tracks.length} tracks, and changes in all of them.` : ''}`;
        },
        lengthNote() {
            const { samples, sound } = this.item;
            return samples ? lengthText(sound.duration, this.duration(this.item), sound.isLooped) : '';
        },
        tooLoud() {
            return isTooLoud(this.item.samples, this.item.settings.volume);
        },
        isSqueezed() {
            const { result, sound } = this.item;
            return result !== null && sound.room * 8 / this.duration(this.item) < noisyBelow;
        },
        choices() {
            return [
                { key: 'old', name: 'Now in the ROM' },
                { key: 'file', name: 'Your file' },
                ...(this.item.result ? [{ key: 'new', name: 'New sound in the ROM' }] : [])
            ];
        },
        statusText() {
            const { result, error, sound } = this.item;
            if (result) {
                return `The new sound takes ${bytes(result.size)} of ${bytes(sound.room)} bytes, with treble up to ${highCutText(result.highCut)}.`;
            }
            return error ? '' : 'Making the new sound…';
        },
        // The sounds that can be replaced now
        ready() {
            return this.items.filter(({ result }) => result !== null);
        },
        canReplace() {
            return this.ready.length > 0 && this.items.every(({ result, error }) => result || error);
        },
        replaceText() {
            return this.items.length === 1 ? 'Replace' : `Replace ${this.ready.length} ${this.ready.length === 1 ? 'sound' : 'sounds'}`;
        }
    },
    watch: {
        request: {
            immediate: true,
            handler(request) {
                this.stopAll();
                if (request) {
                    this.start(request);
                }
            }
        }
    },
    beforeUnmount() {
        this.stopAll();
    },
    methods: {
        start({ files, sound }) {
            const { found, unknown } = sound ? { found: [{ file: files[0], sound }], unknown: [] } : matchFiles(files, this.sounds);
            this.items = found.map((item) => ({ ...item, file: markRaw(item.file), samples: null, settings: automaticSettings(), result: null, error: '' }));
            this.unknown = unknown.map(markRaw);
            this.current = 0;
            this.replaceError = '';
            this.encoder = createSoundEncoder(SoundStore.originalFiles());
            this.work(this.encoder);
        },
        stopAll() {
            clearTimeout(this.timer);
            this.player.stop();
            this.encoder?.close();
            this.encoder = null;
            this.items = [];
        },
        // Makes the sounds that aren't ready, one at a time, and the one that
        // is shown first. Ends when all are, or when the window is closed.
        async work(encoder) {
            if (this.isWorking) {
                return;
            }
            this.isWorking = true;
            const isWaiting = ({ result, error, isPaused }) => !result && !error && !isPaused;
            const next = () => (this.item && isWaiting(this.item) ? this.item : this.items.find(isWaiting));
            for (let item = next(); item && this.encoder === encoder; item = next()) {
                try {
                    item.samples ??= markRaw(await readSoundFile(item.file));
                    const { settings } = item;
                    const problem = sectionsProblem(settings.sections);
                    if (problem) {
                        throw new Error(problem);
                    }
                    if (this.encoder !== encoder) {
                        break;
                    }
                    const result = await encoder.encode(item.sound.index, toSamples(item.samples, settings.volume), encodeOptions(settings));
                    // Null, or for other settings, if they changed meanwhile
                    if (result && item.settings === settings) {
                        item.result = markRaw(result);
                    }
                } catch (error) {
                    item.error = error.message;
                }
            }
            this.isWorking = false;
            // The window may have been opened again with other files
            if (this.encoder && this.encoder !== encoder) {
                this.work(this.encoder);
            }
        },
        choose(index) {
            this.player.stop();
            this.current = index;
        },
        stateText({ result, error }) {
            return result ? '' : error ? ' (can\'t be used)' : ' …';
        },
        duration({ samples }) {
            return samples.length / SAMPLE_RATE;
        },
        // Waits a little, since a slider or several fields can change in a row
        changeSettings(settings) {
            const { item, encoder } = this;
            Object.assign(item, { settings, result: null, error: '', isPaused: true });
            if (this.player.playing !== 'old') {
                this.player.stop();
            }
            encoder.stop();
            clearTimeout(this.timer);
            this.timer = setTimeout(() => {
                this.items.forEach((other) => { other.isPaused = false; });
                this.work(encoder);
            }, settingsPause);
        },
        matchVolume() {
            const { samples, settings, sound } = this.item;
            this.changeSettings({ ...settings, volume: matchingVolume(samples, SoundStore.samplesOf(sound.index)) });
        },
        async toggle({ key }) {
            if (this.player.playing === key) {
                this.player.stop();
                return;
            }
            const { samples, settings, result, sound } = this.item;
            const wavs = {
                old: () => SoundStore.wavOf(sound.index),
                file: () => new DcsSound({ samples: toSamples(samples, settings.volume), address: 0, level: 0 }).toWav(),
                new: () => result.toWav()
            };
            try {
                await this.player.play(key, wavs[key]());
            } catch (error) {
                this.item.error = `The browser can't play the sound: ${error.message}`;
            }
        },
        replace() {
            const { ready } = this;
            try {
                SoundStore.replaceSounds(ready.map(({ sound, result }) => ({ index: sound.index, sound: result })));
            } catch (error) {
                this.replaceError = error.message;
                return;
            }
            this.$emit('replaced', ready.map(({ sound }) => sound.name));
        },
        close() {
            this.$emit('close');
        }
    }
}
</script>

<style scoped>
.modal-body {
    padding: 0 var(--space-md) var(--space-md);
    /* On a low screen the settings scroll, so the buttons can be reached */
    max-height: calc(100vh - 20rem);
    overflow-y: auto;
}
.files,
.listen {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm);
    margin-bottom: var(--space-md);
}
.heading {
    margin: var(--space-md) 0 var(--space-xs);
}
.error {
    color: var(--accent);
    font-weight: 700;
}
.button-container {
    display: flex;
    gap: var(--space-md);
}
</style>
