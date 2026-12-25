<template>
    <BaseModal :show="show" labelledBy="choose-rom-title" @close="$emit('close')">
        <ModalHeader
            :stepBtns="false"
            :closeBtn="true"
            :title="title"
            titleId="choose-rom-title"
            @close="$emit('close')">
        </ModalHeader>
        <div class="modal-body">
            <p class="body-sm">{{ text }}</p>
            <ul class="choices">
                <li v-for="(choice, index) in choices" :key="choice.path">
                    <button type="button" class="choice" :data-autofocus="index === 0 ? '' : null" @click="$emit('choose', choice)">
                        <span class="label-md">{{ label(choice) }}</span>
                        <span class="label-sm path">{{ choice.path }}</span>
                    </button>
                </li>
            </ul>
        </div>
        <ModalFooter>
            <StandardButton size="small" @click="$emit('close')">Cancel</StandardButton>
        </ModalFooter>
    </BaseModal>
</template>

<script>
import BaseModal from './BaseModal.vue';
import ModalHeader from './ModalHeader.vue';
import ModalFooter from './ModalFooter.vue';
import StandardButton from '../buttons/StandardButton.vue';

// Shown when the chosen files have several versions of a game, or of its sound
export default {
    name: 'ChooseRomDialog',
    components: {
        BaseModal,
        ModalHeader,
        ModalFooter,
        StandardButton
    },
    props: {
        title: String,
        text: String,
        // [{ path, name, version }], or empty when the window is closed. The
        // version is optional.
        choices: Array
    },
    emits: ['choose', 'close'],
    computed: {
        show() {
            return this.choices.length > 0;
        }
    },
    methods: {
        label({ name, version }) {
            return [name || 'Unknown game', version && `version ${version}`].filter(Boolean).join(', ');
        }
    }
}
</script>

<style scoped>
.modal-body {
    padding: 0 var(--space-md) var(--space-md);
}
.choices {
    margin: 0;
    padding: 0;
    list-style: none;
}
.choice {
    display: flex;
    flex-direction: column;
    gap: var(--space-xs);
    width: 100%;
    margin-bottom: var(--space-sm);
    padding: var(--space-sm) var(--space-md);
    font-family: inherit;
    text-align: left;
    background: var(--grey4);
    border: none;
    border-radius: var(--radius-sm);
    cursor: pointer;
}
.choice:hover {
    background: var(--grey5);
}
.path {
    overflow-wrap: anywhere;
}
</style>
