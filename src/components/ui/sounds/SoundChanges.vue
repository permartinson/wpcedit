<template>
    <div class="changes">
        <StandardButton size="small" @click="choose(null)">Import sounds</StandardButton>
        <p class="label-md change-count">{{ changeCount }} {{ changeCount === 1 ? 'change' : 'changes' }}</p>
        <StandardButton size="small" :disabled="changeCount === 0" @click="undo">Undo</StandardButton>
        <StandardButton size="small" :disabled="changeCount === 0" @click="revertAll">Revert all</StandardButton>
        <input ref="files" class="visually-hidden" type="file" accept="audio/*,.wav,.mp3" :multiple="importTo === null" tabindex="-1" aria-hidden="true" @change="filesChosen">
    </div>
</template>

<script>
import { storeToRefs } from 'pinia';
import StandardButton from '../buttons/StandardButton.vue';
import store from '../../../stores/store.js';
import { useSoundStore } from '../../../stores/soundStore.js';

const SoundStore = useSoundStore(store);

// Imports sound files, and tells how many changes there are and takes them back
export default {
    name: 'SoundChanges',
    components: {
        StandardButton
    },
    // `chosen` has { files, sound } for ImportSoundsDialog.vue, and `done` a
    // text about what just happened
    emits: ['chosen', 'done'],
    data() {
        return {
            // The sound that the file field is for, or null for several files
            importTo: null
        };
    },
    setup() {
        const { changeCount } = storeToRefs(SoundStore);
        return { changeCount };
    },
    methods: {
        // Opens the file field, for one sound or for files named as sounds
        async choose(sound) {
            this.importTo = sound;
            await this.$nextTick();
            this.$refs.files.value = '';
            this.$refs.files.click();
        },
        filesChosen({ target }) {
            const files = [...target.files];
            if (files.length > 0) {
                this.$emit('chosen', { files, sound: this.importTo });
            }
        },
        undo() {
            SoundStore.undo();
            this.$emit('done', 'The last change is undone.');
        },
        revertAll() {
            SoundStore.revertAll();
            this.$emit('done', 'All changes are undone.');
        }
    }
};
</script>

<style scoped>
.changes {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-sm) var(--space-md);
    margin-top: var(--space-md);
}
/* The file field is opened with the buttons, as in the Strings view */
.visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
}
</style>
