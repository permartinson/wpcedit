<template>
    <div class="notices">
        <div role="alert">
            <div v-if="showStorageProblem" class="notice">
                <p class="text">Your work can't be kept in this browser, since its storage is full or turned off. Save the ROM before you close the page, or your changes are gone.</p>
                <StandardButton size="small" @click="hideStorageProblem">Close</StandardButton>
            </div>
        </div>
    </div>
</template>

<script>
import StandardButton from './buttons/StandardButton.vue';
import { hasStorageProblem } from '../../stores/cache.js';

// Messages about the app itself, at the bottom of every view
export default {
    name: 'NoticeBar',
    components: {
        StandardButton
    },
    setup() {
        return { hasStorageProblem };
    },
    data() {
        return {
            isStorageProblemHidden: false
        };
    },
    computed: {
        showStorageProblem() {
            return this.hasStorageProblem && !this.isStorageProblemHidden;
        }
    },
    watch: {
        // Tells again if it works for a while, and then not
        hasStorageProblem() {
            this.isStorageProblemHidden = false;
        }
    },
    methods: {
        hideStorageProblem() {
            this.isStorageProblemHidden = true;
        }
    }
};
</script>

<style scoped>
.notice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: var(--space-sm) var(--space-md);
    padding: var(--space-sm) var(--space-md);
    background: var(--grey1);
    border-top: 0.1rem solid var(--accent);
}
.text {
    margin: 0;
    max-width: 72rem;
    font-size: var(--text-sm);
    line-height: var(--text-leading-sm);
    color: var(--grey9);
}
</style>
