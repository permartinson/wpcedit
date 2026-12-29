<template>
    <AlertDialog :show="isShown" title="Some changes are missing" @cancel="keep">
        <p class="body-sm">WPC Edit could not make {{ count === 1 ? 'one of your changes' : `${count} of your changes` }} again. It can happen when the app has been updated. {{ count === 1 ? 'It is' : 'They are' }} not in the ROM now, and not in the files that you save:</p>
        <ul class="body-sm list" tabindex="0" aria-label="Changes that are missing">
            <li v-for="(text, index) in texts" :key="index">{{ text }}</li>
        </ul>
        <p class="body-sm">If you keep {{ count === 1 ? 'it' : 'them' }}, WPC Edit tries again the next time it starts.</p>
        <div class="alert-footer">
            <StandardButton type="primary" @click="keep" data-autofocus>Keep for later</StandardButton>
            <StandardButton @click="remove">Remove</StandardButton>
        </div>
    </AlertDialog>
</template>

<script>
import { storeToRefs } from 'pinia';
import AlertDialog from './AlertDialog.vue';
import StandardButton from '../buttons/StandardButton.vue';
import store from '../../../stores/store.js';
import { useMainStore } from '../../../stores/mainStore.js';
import { useSoundStore } from '../../../stores/soundStore.js';

const MainStore = useMainStore(store);
const SoundStore = useSoundStore(store);

// Tells about changes that couldn't be made again when the app started. They
// stay in the browser until the user removes them.
export default {
    name: 'UnmadeChangesDialog',
    components: {
        AlertDialog,
        StandardButton
    },
    setup() {
        const { unmadeChanges } = storeToRefs(MainStore);
        const { unmadeCount } = storeToRefs(SoundStore);
        return { unmadeChanges, unmadeCount };
    },
    data() {
        return {
            // How many the user has chosen to keep
            keptCount: 0
        };
    },
    computed: {
        count() {
            return this.unmadeChanges.length + this.unmadeCount;
        },
        isShown() {
            return this.count > this.keptCount;
        },
        texts() {
            return this.count > 0 ? [...MainStore.describeUnmade(), ...SoundStore.describeUnmade()] : [];
        }
    },
    watch: {
        // Another ROM can have changes that can't be made too
        count(count) {
            this.keptCount = Math.min(this.keptCount, count);
        }
    },
    methods: {
        keep() {
            this.keptCount = this.count;
        },
        remove() {
            MainStore.removeUnmade();
            SoundStore.removeUnmade();
        }
    }
};
</script>

<style scoped>
.list {
    box-sizing: border-box;
    max-height: 20rem;
    overflow-y: auto;
    padding-left: var(--space-lg);
}
.alert-footer {
    display: flex;
    justify-content: center;
    margin-top: var(--space-lg);
}
.alert-footer button {
    margin: 0 var(--space-sm);
}
</style>
