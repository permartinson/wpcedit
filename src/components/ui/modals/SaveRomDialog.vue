<template>
    <BaseModal :show="show" labelledBy="save-rom-title" @close="$emit('close')">
        <ModalHeader
            :stepBtns="false"
            :closeBtn="true"
            title="Save ROM"
            titleId="save-rom-title"
            @close="$emit('close')">
        </ModalHeader>
        <div class="modal-body">
            <p class="body-sm" v-if="changeCount > 0">{{ changeCount }} {{ changeCount == 1 ? 'change' : 'changes' }} to the strings will be saved.</p>
            <fieldset class="choices">
                <legend class="label-md">Checksum of the saved ROM</legend>
                <label v-for="option in options" :key="option.action" class="choice">
                    <input type="radio" name="checksum-action" :value="option.action" v-model="action">
                    <span class="choice-text">
                        <span class="label-md">{{ option.label }}</span>
                        <span class="body-sm">{{ option.description }}</span>
                    </span>
                </label>
            </fieldset>
            <div class="result" v-if="preview">
                <div class="result-col">
                    <p class="label-sm">Stored checksum</p>
                    <p class="label-md">{{ preview.stored }}</p>
                </div>
                <div class="result-col">
                    <p class="label-sm">Calculated checksum</p>
                    <p class="label-md">{{ preview.calculated }}</p>
                </div>
                <p class="label-md text-accent result-msg" role="status">{{ resultText }}</p>
            </div>
        </div>
        <ModalFooter>
            <div class="button-container">
                <StandardButton @click="save" size="small" type="primary" class="save-btn">Save</StandardButton>
                <StandardButton @click="$emit('close')" size="small">Cancel</StandardButton>
            </div>
        </ModalFooter>
    </BaseModal>
</template>

<script>
import BaseModal from './BaseModal.vue';
import ModalHeader from './ModalHeader.vue';
import ModalFooter from './ModalFooter.vue';
import StandardButton from '../buttons/StandardButton.vue';
import store from "../../../stores/store.js";
import { useMainStore } from '../../../stores/mainStore.js';

const MainStore = useMainStore(store);

// Asks what should happen with the checksum before the ROM is saved. The
// choice is made on a copy, so the ROM being edited never changes.
export default {
    name: 'SaveRomDialog',
    components: {
        BaseModal,
        ModalHeader,
        ModalFooter,
        StandardButton
    },
    props: {
        show: Boolean
    },
    emits: ['close'],
    data() {
        return {
            action: 'leave',
            options: [
                { action: 'update', label: 'Update checksum', description: 'Calculate a new valid checksum, so that the game accepts the ROM.' },
                { action: 'disable', label: 'Disable checksum', description: 'Turn off the checksum test, for example while testing changes.' },
                { action: 'leave', label: 'Leave as it is', description: 'Save the checksum bytes as they are now.' },
            ]
        }
    },
    computed: {
        changeCount() {
            return MainStore.changes.length;
        },
        preview() {
            return this.show ? MainStore.checksumPreview(this.action) : null;
        },
        resultText() {
            if (this.preview.disabled) {
                return 'The checksum test will be turned off in the saved ROM.';
            }
            return this.preview.valid ? 'The checksum of the saved ROM will be valid.' : 'The checksum of the saved ROM will not be valid.';
        }
    },
    watch: {
        show(show) {
            if (show) {
                this.action = MainStore.suggestedChecksumAction();
            }
        }
    },
    methods: {
        save() {
            MainStore.downloadRom(this.action);
            this.$emit('close');
        }
    }
}
</script>

<style scoped>
.modal-body {
    padding: 0 var(--space-md) var(--space-md);
    max-width: 60rem;
    margin: 0 auto;
}
.choices {
    border: none;
    padding: 0;
    margin: var(--space-md) 0;
}
.choices legend {
    margin-bottom: var(--space-sm);
}
.choice {
    display: flex;
    align-items: flex-start;
    gap: var(--space-sm);
    padding: var(--space-xs) 0;
    cursor: pointer;
}
.choice input {
    margin-top: 0.4rem;
    accent-color: var(--accent);
    width: 1.8rem;
    height: 1.8rem;
}
.choice input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
}
.choice-text {
    display: flex;
    flex-direction: column;
}
.choice-text .body-sm {
    color: var(--grey8);
}
.result {
    display: flex;
    flex-wrap: wrap;
    border: 1px solid var(--grey7);
    border-radius: var(--radius-md);
    padding: var(--space-md);
}
.result-col {
    width: 50%;
}
.result-msg {
    width: 100%;
    margin-top: var(--space-sm);
}
.button-container {
    display: flex;
    flex-direction: row;
    justify-content: center;
}
.save-btn {
    margin-right: var(--space-md);
}
</style>
