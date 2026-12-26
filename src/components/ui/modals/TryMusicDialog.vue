<template>
    <BaseModal :show="show" labelledBy="try-music-title" @close="$emit('close')">
        <ModalHeader
            :stepBtns="false"
            :closeBtn="true"
            :title="`Try a song as track ${request?.track.name}`"
            titleId="try-music-title"
            @close="$emit('close')">
        </ModalHeader>
        <div class="modal-body" v-if="show" tabindex="0" role="region" aria-label="The song">
            <p class="body-sm" role="status">{{ statusText }}</p>
            <p v-if="error" class="body-sm error" role="alert">{{ error }}</p>
            <template v-if="result">
                <p class="body-sm">{{ changedText }} {{ lengthText }}</p>
                <p v-if="result.next" class="body-sm">After it, the game goes on with track {{ result.next }}, which stays as it is.</p>
                <template v-if="result.leftOut.length > 0">
                    <h3 class="label-md heading">Left out</h3>
                    <ul class="left-out">
                        <li v-for="text in result.leftOut" :key="text" class="body-sm">{{ text }}</li>
                    </ul>
                </template>
                <h3 class="label-md heading">Listen</h3>
                <div class="listen">
                    <SoundButton v-for="{ key, name } in choices" :key="key" compact kind="" :name="name" :isPlaying="playing === key" @toggle="toggle(key)">{{ name }}</SoundButton>
                </div>
                <p class="body-sm">Nothing is changed in the sound ROMs. This only shows how the song would be in the game.</p>
            </template>
        </div>
        <ModalFooter>
            <StandardButton size="small" @click="$emit('close')">Close</StandardButton>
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
import { createSoundPlayer } from '../../../helpers/soundPlayer.js';
import { formatDuration } from '../../../helpers/soundText.js';
import { listText } from '../../../helpers/soundRoms.js';

// The YM2151 has 8 channels, and the last number is for the sampled sounds
const SAMPLES = 8;
// Shorter differences can't be heard, in seconds
const sameLength = 0.1;
const bytes = (number) => `${number.toLocaleString('en-US')} ${number === 1 ? 'byte' : 'bytes'}`;

// Shows how a file from Furnace would be as music in a game from before DCS:
// what is changed, what can't be used and how much space it takes
export default {
    name: 'TryMusicDialog',
    components: {
        BaseModal,
        ModalHeader,
        ModalFooter,
        StandardButton,
        SoundButton
    },
    props: {
        // { track, file, name }: the track from the list, and the bytes and the
        // name of the file. Null when it is closed.
        request: Object,
        // From createOlderSounds() in helpers/olderSoundsWorker.js
        sounds: Object
    },
    emits: ['close'],
    data() {
        return {
            // From readFurnace() in helpers/olderSounds.js, or null until it is ready
            result: null,
            error: '',
            // What will be played when it is ready, 'old' or 'new', or null
            loading: null,
            player: createSoundPlayer()
        }
    },
    computed: {
        show() {
            return this.request !== null;
        },
        playing() {
            return this.loading ?? this.player.playing;
        },
        isSame() {
            return this.result.changed.length === 0;
        },
        statusText() {
            const { result, error, loading } = this;
            if (!result) {
                return error ? '' : `Reading ${this.request.name}…`;
            }
            if (loading) {
                return 'Getting the song ready…';
            }
            if (this.isSame) {
                return 'The song is the same as in the game.';
            }
            const { size, room, fits } = result;
            return fits
                ? `There is room for the song. It takes ${bytes(size)}, and about ${bytes(room)} are free for it.`
                : `There isn't room for the song. It takes ${bytes(size)}, and only about ${bytes(room)} are free for it. What comes again takes no more space, and neither do channels that you don't change.`;
        },
        changedText() {
            const { changed } = this.result;
            if (changed.length === 0) {
                return '';
            }
            if (changed.length === SAMPLES + 1) {
                return 'Everything is changed.';
            }
            const channels = changed.filter((channel) => channel !== SAMPLES).map((channel) => channel + 1);
            const names = [
                ...(channels.length > 0 ? [`${channels.length === 1 ? 'channel' : 'channels'} ${listText(channels)}`] : []),
                ...(changed.includes(SAMPLES) ? ['the sampled sounds'] : [])
            ];
            return `Changed: ${names.join(', and ')}. The rest is as in the game.`;
        },
        lengthText() {
            const { duration, oldDuration } = this.result;
            return Math.abs(duration - oldDuration) < sameLength ? '' : `The song is ${formatDuration(duration)} long, and the one in the game is ${formatDuration(oldDuration)}.`;
        },
        choices() {
            return [
                { key: 'old', name: 'Now in the game' },
                ...(this.result.fits && !this.isSame ? [{ key: 'new', name: 'Your song in the game' }] : [])
            ];
        }
    },
    watch: {
        request(request) {
            this.stop();
            this.result = null;
            this.error = '';
            if (request) {
                this.read(request);
            }
        }
    },
    beforeUnmount() {
        this.player.stop();
    },
    methods: {
        stop() {
            this.player.stop();
            this.sounds.stop();
            this.loading = null;
        },
        async read(request) {
            const { track, file } = request;
            try {
                const result = await this.sounds.run('readFurnace', track.number, file);
                // Undefined if the window was closed meanwhile
                if (result && this.request === request) {
                    this.result = markRaw(result);
                }
            } catch (error) {
                this.error = error.message;
            }
        },
        async toggle(key) {
            const { playing, request } = this;
            this.stop();
            this.error = '';
            if (playing === key) {
                return;
            }
            const { track, file } = request;
            this.loading = key;
            try {
                const wav = await (key === 'old' ? this.sounds.run('trackWav', track.number) : this.sounds.run('furnaceWav', track.number, file));
                // Something else can have been started, or the window closed
                if (wav && this.loading === key && this.request === request) {
                    this.loading = null;
                    await this.player.play(key, wav);
                }
            } catch (error) {
                this.loading = null;
                this.error = `The song can't be played: ${error.message}`;
            }
        }
    }
}
</script>

<style scoped>
.modal-body {
    padding: 0 var(--space-md) var(--space-md);
    max-height: calc(100vh - 20rem);
    overflow-y: auto;
}
.heading {
    margin: var(--space-md) 0 var(--space-xs);
}
.left-out {
    margin: 0;
    padding-left: var(--space-md);
}
.listen {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm);
    margin-bottom: var(--space-md);
}
.error {
    color: var(--accent);
    font-weight: 700;
}
</style>
