<template>
    <div class="image-edit-controls">
        <StandardButton size="small" @click="chooseImport">Import Aseprite file</StandardButton>
        <input ref="importFile" class="visually-hidden" type="file" accept=".aseprite,.ase" tabindex="-1" aria-hidden="true" @change="importChosen">
        <p class="label-md change-count">{{ changeCount }} {{ changeCount == 1 ? 'change' : 'changes' }}</p>
        <StandardButton size="small" @click="undo" :disabled="changeCount == 0">Undo</StandardButton>
        <StandardButton size="small" @click="revertAll" :disabled="changeCount == 0">Revert all</StandardButton>
        <!-- More controls for the list, such as "Show only changed" -->
        <slot></slot>
        <ImportAsepriteDialog :file="importing" @close="closeImport"></ImportAsepriteDialog>
    </div>
</template>

<script>
import StandardButton from '../buttons/StandardButton.vue';
import ImportAsepriteDialog from '../modals/ImportAsepriteDialog.vue';
import store from "../../../stores/store.js";
import { storeToRefs } from 'pinia';
import { useMainStore } from '../../../stores/mainStore.js';

const MainStore = useMainStore(store);

// The import of Aseprite files (phase F.3), with Undo and Revert all, above
// the full frame list and the sprite list. The changes are the same list
// as in the Strings view, so Undo takes back the last change of any kind.
export default {
    name: 'ImageEditControls',
    components: {
        StandardButton,
        ImportAsepriteDialog
    },
    setup() {
        const { changes } = storeToRefs(MainStore);
        return { changes };
    },
    data() {
        return {
            // The Aseprite file being imported, or null
            importing: null
        }
    },
    computed: {
        changeCount() {
            return this.changes.length;
        }
    },
    methods: {
        chooseImport() {
            this.$refs.importFile.value = '';
            this.$refs.importFile.click();
        },
        importChosen(event) {
            this.importing = event.target.files?.[0] ?? null;
        },
        closeImport() {
            this.importing = null;
        },
        undo() {
            MainStore.undo();
        },
        revertAll() {
            MainStore.revertAll();
        }
    }
}
</script>

<style scoped>
.image-edit-controls {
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
/* The file field is opened with the button, as in the Strings view */
.visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
}
</style>
