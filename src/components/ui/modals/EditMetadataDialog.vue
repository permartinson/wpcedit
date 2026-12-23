<template>
    <BaseModal :show="show" labelledBy="edit-metadata-title" @close="$emit('close')">
        <ModalHeader
            :stepBtns="false"
            :closeBtn="true"
            title="Edit name and version"
            titleId="edit-metadata-title"
            @close="$emit('close')">
        </ModalHeader>
        <div class="modal-body" v-if="show">
            <p class="body-sm help">This is what the game shows in its service menu. The name in images and other texts doesn't change.</p>
            <LabelledField v-if="game.name !== null" ref="name" id="edit-metadata-name" label="Name" mono :value="name"
                :hint="`${name.length} / 16 characters. All except #, % and \\ can be used.`" :problem="tried ? problems.name : ''"
                @input="name = $event" @enter="save"></LabelledField>
            <LabelledField v-if="game.version !== null" ref="version" id="edit-metadata-version" class="version" label="Version" mono :value="version"
                inputmode="decimal" :hint="versionHint" :problem="tried ? problems.version : ''"
                @input="version = $event" @enter="save"></LabelledField>
            <p class="body-sm error" role="alert">{{ error }}</p>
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
import LabelledField from '../inputs/LabelledField.vue';
import store from "../../../stores/store.js";
import { useMainStore } from '../../../stores/mainStore.js';
import { nameProblem, versionProblem } from '../../../helpers/game.js';

const MainStore = useMainStore(store);

// Changes the name and version that the game shows in its service menu.
export default {
    name: 'EditMetadataDialog',
    components: {
        BaseModal,
        ModalHeader,
        ModalFooter,
        StandardButton,
        LabelledField
    },
    props: {
        show: Boolean,
        // The game as readGame() in helpers/game.js gives it
        game: Object
    },
    emits: ['close', 'saved'],
    data() {
        return {
            name: '',
            version: '',
            // Problems are shown by the fields after the first try to save
            tried: false,
            error: ''
        }
    },
    computed: {
        // Only what is new: a name that the game has can always stay
        edits() {
            const edits = {};
            if (this.name !== (this.game.name ?? '')) {
                edits.name = this.name;
            }
            if (this.version.trim() !== (this.game.version ?? '')) {
                edits.version = this.version.trim();
            }
            return edits;
        },
        problems() {
            return {
                name: this.edits.name === undefined ? '' : nameProblem(this.name),
                version: this.edits.version === undefined ? '' : versionProblem(this.version, this.game.versionStyle)
            };
        },
        versionHint() {
            return this.game.versionStyle === 'decimal'
                ? 'Such as 1.0 or 1.09. A letter that the game shows after it can\'t be changed.'
                : `A whole number, 0-99. The game shows letters before it, such as L-${this.game.version}, which can't be changed.`;
        }
    },
    watch: {
        show(show) {
            if (show) {
                this.name = this.game.name ?? '';
                this.version = this.game.version ?? '';
                this.tried = false;
                this.error = '';
                // After the window has put focus on its first button
                setTimeout(() => (this.$refs.name ?? this.$refs.version)?.focus(), 0);
            }
        }
    },
    methods: {
        save() {
            this.tried = true;
            this.error = '';
            const wrong = ['name', 'version'].find((field) => this.problems[field]);
            if (wrong) {
                this.$refs[wrong].focus();
                return;
            }
            if (Object.keys(this.edits).length > 0) {
                const result = MainStore.editGame(this.edits);
                if (result.error) {
                    this.error = result.msg;
                    return;
                }
                this.$emit('saved');
            }
            this.$emit('close');
        }
    }
}
</script>

<style scoped>
.modal-body {
    padding: 0 var(--space-md) var(--space-md);
}
.help {
    color: var(--grey8);
}
.version {
    margin-top: var(--space-md);
}
.error {
    color: var(--accent);
    font-weight: 700;
    margin-top: var(--space-sm);
}
.error:empty {
    display: none;
}
.button-container {
    display: flex;
    flex-direction: row;
    justify-content: flex-start;
    width: 100%;
}
.save-btn {
    margin-right: var(--space-md);
}
</style>
