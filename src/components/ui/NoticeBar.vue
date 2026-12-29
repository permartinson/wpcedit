<template>
    <div class="notices">
        <div aria-live="assertive">
            <div v-if="showStorageProblem" class="notice">
                <p class="text">Your work can't be kept in this browser, since its storage is full or turned off. Save the ROM before you close the page, or your changes are gone.</p>
                <StandardButton size="small" @click="hideStorageProblem">Close</StandardButton>
            </div>
        </div>
        <div aria-live="polite">
            <div v-if="showNewVersion" class="notice">
                <p class="text">There is a new version of WPC Edit. Your ROM and your changes stay open when you update.</p>
                <StandardButton size="small" type="primary" @click="update">Update now</StandardButton>
                <StandardButton size="small" @click="isNewVersionHidden = true">Later</StandardButton>
            </div>
        </div>
    </div>
</template>

<script>
import StandardButton from './buttons/StandardButton.vue';
import { hasNewVersion, useNewVersion } from '../../stores/appUpdate.js';
import { hasStorageProblem } from '../../stores/cache.js';

// Messages about the app itself, at the bottom of every view
export default {
    name: 'NoticeBar',
    components: {
        StandardButton
    },
    setup() {
        return { hasStorageProblem, hasNewVersion, update: useNewVersion };
    },
    data() {
        return {
            isStorageProblemHidden: false,
            isNewVersionHidden: false
        };
    },
    computed: {
        showStorageProblem() {
            return this.hasStorageProblem && !this.isStorageProblemHidden;
        },
        // Not when the work would be lost: an update loads the page again
        showNewVersion() {
            return this.hasNewVersion && !this.isNewVersionHidden && !this.hasStorageProblem;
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
