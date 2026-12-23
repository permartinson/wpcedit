<template>
    <BaseModal :show="show" labelledBy="edit-scores-title" @close="$emit('close')">
        <ModalHeader
            :stepBtns="false"
            :closeBtn="true"
            title="Edit highscores"
            titleId="edit-scores-title"
            @close="$emit('close')">
        </ModalHeader>
        <div class="modal-body" v-if="show">
            <p class="body-sm help">Initials are 3 characters, A-Z or space. The game counts highscores in steps of {{ formatScore(game.scoreUnit) }}, and no score can be higher than the one above it.</p>
            <p v-if="game.scoresInSomeCountries.length > 0" class="body-sm help">In some countries this game starts with other scores. The scores you save here are used in every country.</p>
            <fieldset v-for="(row, index) in rows" :key="index" class="place">
                <legend class="label-md">{{ placeNames[index] }}</legend>
                <LabelledField ref="initials" :id="`edit-initials-${index}`" class="initials" label="Initials" mono :value="row.initials"
                    :problem="tried ? problems[index].initials : ''" @input="row.initials = $event.toUpperCase()" @enter="save"></LabelledField>
                <LabelledField ref="score" :id="`edit-score-${index}`" class="score" label="Score" mono inputmode="numeric" :value="row.score"
                    :hint="`Highest: ${formatScore(game.highScores[index].maxScore)}`"
                    :problem="tried ? problems[index].score : ''" @input="row.score = $event" @enter="save"></LabelledField>
            </fieldset>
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
import { formatScore, initialsProblem, parseScore, placeNames, scoreProblems } from '../../../helpers/game.js';

const MainStore = useMainStore(store);

// Changes the initials and scores of the five highscores that the game
// starts with, all in one window since each score limits the next.
export default {
    name: 'EditHighscoresDialog',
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
            placeNames,
            // One per place: { initials, score }, as typed
            rows: [],
            // Problems are shown by the fields after the first try to save
            tried: false,
            error: ''
        }
    },
    computed: {
        problems() {
            const scores = scoreProblems(this.rows.map((row) => row.score), this.game.highScores, this.game.scoreUnit);
            return this.rows.map((row, index) => ({ initials: initialsProblem(row.initials), score: scores[index] }));
        },
        isChanged() {
            return this.rows.some((row, index) => {
                const { initials, score } = this.game.highScores[index];
                return row.initials !== initials || parseScore(row.score) !== score;
            });
        }
    },
    watch: {
        show(show) {
            if (show) {
                this.rows = this.game.highScores.map(({ initials, score }) => ({ initials, score: formatScore(score) }));
                this.tried = false;
                this.error = '';
                // After the window has put focus on its first button
                setTimeout(() => this.$refs.initials?.[0].focus(), 0);
            }
        }
    },
    methods: {
        formatScore,
        save() {
            this.tried = true;
            this.error = '';
            const wrong = this.problems.findIndex((problem) => problem.initials || problem.score);
            if (wrong >= 0) {
                this.$refs[this.problems[wrong].initials ? 'initials' : 'score'][wrong].focus();
                return;
            }
            if (this.isChanged) {
                const highScores = this.rows.map((row) => ({ initials: row.initials, score: parseScore(row.score) }));
                const result = MainStore.editGame({ highScores });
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
    /* On a low screen the rows scroll, so the buttons can be reached */
    max-height: calc(100vh - 20rem);
    overflow-y: auto;
}
.help {
    color: var(--grey8);
}
.place {
    display: flex;
    flex-direction: row;
    gap: var(--space-md);
    margin: 0 0 var(--space-sm);
    padding: var(--space-sm);
    background: var(--grey3);
    border: none;
    border-radius: var(--radius-xs);
}
/* A legend in the row of its fields, as a column of its own */
.place legend {
    float: left;
    flex: none;
    width: 12rem;
    padding: 0;
    color: var(--grey10);
}
.initials {
    flex: none;
    width: 14rem;
}
.score {
    flex: 1 1 18rem;
    min-width: 0;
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
@media screen and (max-width: 600px) {
    .place {
        flex-wrap: wrap;
    }
    .place legend {
        width: 100%;
    }
}
</style>
