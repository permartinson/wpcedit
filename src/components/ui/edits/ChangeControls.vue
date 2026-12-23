<template>
    <div class="change-controls">
        <p class="label-md change-count">{{ changeCount }} {{ changeCount == 1 ? 'change' : 'changes' }}</p>
        <StandardButton size="small" @click="undo" :disabled="changeCount == 0">Undo</StandardButton>
        <StandardButton size="small" @click="revertAll" :disabled="changeCount == 0">Revert all</StandardButton>
    </div>
</template>

<script>
import StandardButton from '../buttons/StandardButton.vue';
import store from "../../../stores/store.js";
import { storeToRefs } from 'pinia';
import { useMainStore } from '../../../stores/mainStore.js';

const MainStore = useMainStore(store);

// The number of changes, with Undo and Revert all, for the highscores and
// the metadata. The changes are the same list as in the other views, so
// Undo takes back the last change of any kind. `done` has a text for the
// view's status message.
export default {
    name: 'ChangeControls',
    components: {
        StandardButton
    },
    emits: ['done'],
    setup() {
        const { changes } = storeToRefs(MainStore);
        return { changes };
    },
    computed: {
        changeCount() {
            return this.changes.length;
        }
    },
    methods: {
        undo() {
            MainStore.undo();
            this.$emit('done', 'The last change is undone.');
        },
        revertAll() {
            MainStore.revertAll();
            this.$emit('done', 'All changes are undone.');
        }
    }
}
</script>

<style scoped>
.change-controls {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-md);
    margin: var(--space-md) 0;
}
.change-count {
    min-width: 9rem;
}
</style>
