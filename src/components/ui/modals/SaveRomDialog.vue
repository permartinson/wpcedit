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
            <p class="body-sm" v-if="changeCount > 0">{{ changeCount }} {{ changeCount == 1 ? 'change' : 'changes' }} will be saved.</p>
            <p class="body-sm" v-if="soundChangeCount > 0">This doesn't save the changed sounds. They are in other files, which are saved in the Sounds view.</p>
            <p class="body-sm">You run the saved ROM in your game at your own risk. Test it carefully in an emulator, such as PinMAME, before you put it in a machine.</p>
            <div class="checksum" v-if="!checksumOff">
                <h3 class="label-md checksum-title">Checksum</h3>
                <p class="body-sm">The ROM has changes, so its checksum needs to be updated for the game to accept it.</p>
                <CheckBox :checked="updateChecksum" @change="updateChecksum = $event" label="Update checksum"></CheckBox>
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
import CheckBox from '../CheckBox.vue';
import store from "../../../stores/store.js";
import { useMainStore } from '../../../stores/mainStore.js';
import { useSoundStore } from '../../../stores/soundStore.js';

const MainStore = useMainStore(store);
const SoundStore = useSoundStore(store);

// Asks whether the checksum should be updated before the ROM is saved. It is
// done on a copy, so the ROM being edited never changes.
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
            checksumOff: false
        }
    },
    computed: {
        changeCount() {
            return MainStore.changes.length;
        },
        soundChangeCount() {
            return SoundStore.changeCount;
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
