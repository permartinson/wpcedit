<template>
    <BaseModal :show="show" labelledBy="choose-game-title" @close="$emit('close')">
        <ModalHeader
            :stepBtns="false"
            :closeBtn="true"
            title="Choose a game ROM"
            titleId="choose-game-title"
            @close="$emit('close')">
        </ModalHeader>
        <div class="modal-body">
            <p class="body-sm">There is more than one game ROM here. Which one do you want to open?</p>
            <ul class="games">
                <li v-for="(game, index) in games" :key="game.path">
                    <button type="button" class="game" :data-autofocus="index === 0 ? '' : null" @click="$emit('choose', game)">
                        <span class="label-md">{{ title(game) }}</span>
                        <span class="label-sm path">{{ game.path }}</span>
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

// Shown when the chosen files have several games, or versions of a game
export default {
    name: 'ChooseGameDialog',
    components: {
        BaseModal,
        ModalHeader,
        ModalFooter,
        StandardButton
    },
    props: {
        // As from findGames() in helpers/romFiles.js, or empty when the window is closed
        games: Array
    },
    emits: ['choose', 'close'],
    computed: {
        show() {
            return this.games.length > 0;
        }
    },
    methods: {
        title({ name, version }) {
            return [name || 'Unknown game', version && `version ${version}`].filter(Boolean).join(', ');
        }
    }
}
</script>

<style scoped>
.modal-body {
    padding: 0 var(--space-md) var(--space-md);
}
.games {
    margin: 0;
    padding: 0;
    list-style: none;
}
.game {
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
.game:hover {
    background: var(--grey5);
}
.path {
    overflow-wrap: anywhere;
}
</style>
