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
                    <SoundSettings :settings="item.settings" :hasTone="target.hasTone" :duration="duration(item)" @change="changeSettings" @matchVolume="matchVolume"></SoundSettings>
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
import BaseModal from './BaseModal.vue';
import ModalHeader from './ModalHeader.vue';
import ModalFooter from './ModalFooter.vue';
import StandardButton from '../buttons/StandardButton.vue';
import SoundButton from '../sounds/SoundButton.vue';
import SoundSettings from '../sounds/SoundSettings.vue';
import store from "../../../stores/store.js";
import { useSoundStore } from '../../../stores/soundStore.js';
import { createImportTarget } from '../../../helpers/importTargets.js';
import { automaticSettings, isTooLoud, matchFiles, matchingVolume, readSoundFile, toSamples } from '../../../helpers/soundImport.js';
import { createSoundPlayer } from '../../../helpers/soundPlayer.js';
import { soundFileName } from '../../../helpers/soundText.js';
import { wavFile } from '../../../helpers/wavFile.js';
import { listText } from '../../../helpers/soundRoms.js';

const SoundStore = useSoundStore(store);

// How long to wait for more changes to the settings before encoding, in ms
const settingsPause = 300;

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
        // As from readSounds() in stores/soundStore.js, or lists() in
        // helpers/olderSounds.js
        sounds: Array
    },
    emits: ['close', 'replaced'],
    data() {
        return {
            // One for each sound: { sound, file, samples, settings, result,
            // error }. `samples` is what was in the file and `result` what
            // encode() gave (see helpers/importTargets.js), or null until they
            // are ready.
            items: [],
            current: 0,
            unknown: [],
            replaceError: '',
            // The sound board, from createImportTarget()
            target: null,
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
            return `Left out: ${names}. The name of a file has to be the address of a sound in the game, such as ${soundFileName(this.sounds[0].name)}. You can also use the Replace button for a sound, with any file.`;
        },
        aboutText() {
            const { file, sound } = this.item;
            const others = sound.tracks.length - 1;
            return `${file.name} replaces the sound.${others > 0 ? ` It is played by ${sound.tracks.length} tracks, and changes in all of them.` : ''}`;
        },
        lengthNote() {
            const { samples, sound } = this.item;
            return samples ? this.target.lengthText(sound, this.duration(this.item)) : '';
        },
        tooLoud() {
            return isTooLoud(this.item.samples, this.item.settings.volume);
        },
        isSqueezed() {
            const { result, sound } = this.item;
            return result !== null && this.target.isSqueezed(sound, this.duration(this.item));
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
                return this.target.describe(result, sound);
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
            this.target = markRaw(createImportTarget({
                system: SoundStore.system, files: SoundStore.originalFiles(), changes: SoundStore.madeChanges()
            }));
            this.work(this.target);
        },
        stopAll() {
            clearTimeout(this.timer);
            this.player.stop();
            this.items = [];
            this.target?.close();
            this.target = null;
        },
        // Makes the sounds that aren't ready, one at a time, and the one that
        // is shown first. Ends when all are, or when the window is closed.
        async work(target) {
            if (this.isWorking) {
                return;
            }
            this.isWorking = true;
            const isWaiting = ({ result, error, isPaused }) => !result && !error && !isPaused;
            const next = () => (this.item && isWaiting(this.item) ? this.item : this.items.find(isWaiting));
            for (let item = next(); item && this.target === target; item = next()) {
                try {
                    if (!item.samples) {
                        await this.readFile(item, target);
                    }
                    const { settings } = item;
                    if (this.target !== target) {
                        break;
                    }
                    const result = await target.encode(item.sound, toSamples(item.samples, settings.volume), settings);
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
            if (this.target && this.target !== target) {
                this.work(this.target);
            }
        },
        async readFile(item, target) {
            item.samples = markRaw(await readSoundFile(item.file, target.sampleRate(item.sound)));
            if (target.matchesVolume) {
                item.settings = { ...item.settings, volume: this.volumeOf(item) };
            }
        },
        volumeOf({ samples, sound }) {
            return matchingVolume(samples, SoundStore.samplesOf(sound.index));
        },
        choose(index) {
            this.player.stop();
            this.current = index;
        },
        stateText({ result, error }) {
            return result ? '' : error ? ' (can\'t be used)' : ' …';
        },
        duration({ samples, sound }) {
            return samples.length / this.target.sampleRate(sound);
        },
        // Waits a little, since a slider or several fields can change in a row
        changeSettings(settings) {
            const { item, target } = this;
            Object.assign(item, { settings, result: null, error: '', isPaused: true });
            if (this.player.playing !== 'old') {
                this.player.stop();
            }
            target.stop();
            clearTimeout(this.timer);
            this.timer = setTimeout(() => {
                this.items.forEach((other) => { other.isPaused = false; });
                this.work(target);
            }, settingsPause);
        },
        matchVolume() {
            this.changeSettings({ ...this.item.settings, volume: this.volumeOf(this.item) });
        },
        async toggle({ key }) {
            if (this.player.playing === key) {
                this.player.stop();
                return;
            }
            const { samples, settings, result, sound } = this.item;
            const wavs = {
                old: () => SoundStore.wavOf(sound.index),
                file: () => wavFile(toSamples(samples, settings.volume), this.target.sampleRate(sound)),
                new: () => result.wav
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
