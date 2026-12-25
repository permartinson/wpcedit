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
            <p class="body-sm" v-if="hasFiles && changeCount > 0">{{ changeCount }} {{ changeCount == 1 ? 'change' : 'changes' }} will be saved.</p>
            <p class="body-sm" v-if="filesText">{{ filesText }}</p>
            <p class="body-sm">You run the saved ROM in your game at your own risk. Test it carefully in an emulator, such as PinMAME, before you put it in a machine.</p>
            <div class="checksum" v-if="romIsAltered && !checksumOff">
                <h3 class="label-md checksum-title">Checksum</h3>
                <p class="body-sm">The game ROM has changes, so its checksum needs to be updated for the game to accept it.</p>
                <CheckBox :checked="updateChecksum" @change="updateChecksum = $event" label="Update checksum"></CheckBox>
            </div>
        </div>
        <ModalFooter>
            <div class="button-container">
                <StandardButton @click="save" :disabled="!hasFiles" size="small" type="primary" class="save-btn">Save</StandardButton>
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
import CheckBox from '../CheckBox.vue';
import store from "../../../stores/store.js";
import { useMainStore } from '../../../stores/mainStore.js';
import { useSoundStore } from '../../../stores/soundStore.js';
import { listText } from '../../../helpers/soundRoms.js';

const MainStore = useMainStore(store);
const SoundStore = useSoundStore(store);

// Tells which ROMs have changed and are saved, and asks whether the checksum of
// the game ROM should be updated. It is done on a copy, so the ROM being edited
// never changes.
export default {
    name: 'SaveRomDialog',
    components: {
        BaseModal,
        ModalHeader,
        ModalFooter,
        StandardButton,
        CheckBox
    },
    props: {
        show: Boolean
    },
    emits: ['close'],
    data() {
        return {
            updateChecksum: true,
            checksumOff: false,
            // The names of the sound ROMs that have changed
            soundFiles: []
        }
    },
    computed: {
        changeCount() {
            return MainStore.changes.length + SoundStore.changeCount;
        },
        romIsAltered() {
            return MainStore.romIsAltered;
        },
        hasFiles() {
            return this.romIsAltered || this.soundFiles.length > 0;
        },
        // Nothing when only the game ROM has changed, since that is the usual
        filesText() {
            if (!this.hasFiles) {
                return 'The sounds are the same as when they were loaded, so there is nothing to save.';
            }
            if (this.soundFiles.length === 0) {
                return '';
            }
            const names = listText([...(this.romIsAltered ? ['the game ROM'] : []), ...this.soundFiles]);
            return this.romIsAltered || this.soundFiles.length > 1
                ? `The changes are in ${names}, which are saved in one zip file. Other sound ROMs stay as they are.`
                : `The changes are in ${names}. The other sound ROMs stay as they are.`;
        }
    },
    watch: {
        show(show) {
            if (show) {
                // A ROM whose checksum test is turned off keeps it off, so
                // there is nothing to ask
                this.checksumOff = MainStore.checksumChoice?.action === 'disable'
                    || MainStore.checksumPreview('leave')?.disabled === true;
                this.updateChecksum = true;
                this.soundFiles = SoundStore.changedFiles().map(({ name }) => name);
            }
        }
    },
    methods: {
        save() {
            let action = this.updateChecksum ? 'update' : 'leave';
            if (this.checksumOff) {
                action = MainStore.checksumChoice?.action === 'disable' ? 'disable' : 'leave';
            }
            MainStore.downloadRom(action);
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
.checksum {
    margin-top: var(--space-lg);
}
.checksum-title {
    margin-bottom: var(--space-xs);
}
.button-container {
    display: flex;
    flex-direction: row;
    justify-content: flex-start;
}
.save-btn {
    margin-right: var(--space-md);
}
</style>
