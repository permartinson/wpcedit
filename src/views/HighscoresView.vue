<template>
    <div class="scroll-area">
        <div class="main-container">
            <div class="content-wrapper" v-if="game">
                <p v-if="game.highScores.length == 0" class="body-sm missing">The highscores were not found in this ROM.</p>
                <template v-else>
                    <ChangeControls @done="statusText = $event"></ChangeControls>
                    <p class="label-md status" role="status">{{ statusText }}</p>
                    <p class="body-sm">The highscores that the game starts with. The game's own champions, such as for a mode, are not included.</p>
                    <p class="body-sm notice"><LargeIcon type="info"></LargeIcon><span>A game keeps its highscores in its memory. New ones show only after a factory reset, which also resets all the game's settings.</span></p>
                    <table class="score-table">
                        <thead>
                            <tr>
                                <th scope="col" class="label-sm">Place</th>
                                <th scope="col" class="label-sm">Initials</th>
                                <th scope="col" class="label-sm num">Score</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(highScore, index) in game.highScores" :key="index">
                                <th scope="row" class="body-sm">{{ placeNames[index] }}</th>
                                <td class="body-sm mono">{{ highScore.initials }}</td>
                                <td class="body-sm mono num">{{ formatScore(highScore.score) }}</td>
                            </tr>
                        </tbody>
                    </table>
                    <StandardButton size="small" @click="editing = true">Edit highscores</StandardButton>
                    <template v-if="game.scoresInSomeCountries.length > 0">
                        <h2 class="label-md countries">Other scores in some countries</h2>
                        <p class="body-sm">In some countries, set with switches in the machine, this game starts with other scores, from the Grand Champion to highscore 4. If you change the scores, the new ones are used in every country.</p>
                        <ul class="body-sm">
                            <li v-for="scores in game.scoresInSomeCountries" :key="scores.join()" class="mono">{{ scores.map(formatScore).join(' / ') }}</li>
                        </ul>
                    </template>
                    <EditHighscoresDialog :show="editing" :game="game" @close="editing = false" @saved="statusText = 'The highscores are changed.'"></EditHighscoresDialog>
                </template>
            </div>
        </div>
    </div>
</template>

<script>
    import StandardButton from '../components/ui/buttons/StandardButton.vue';
    import ChangeControls from '../components/ui/edits/ChangeControls.vue';
    import LargeIcon from '../components/icons/LargeIcon.vue';
    import EditHighscoresDialog from '../components/ui/modals/EditHighscoresDialog.vue';
    import store from "../stores/store.js";
    import { storeToRefs } from 'pinia';
    import { useMainStore } from '../stores/mainStore.js';
    import { formatScore, placeNames } from '../helpers/game.js';

    const MainStore = useMainStore(store);

    // The highscores that the game starts with
    export default {
      name: 'HighscoresView',
      components: {
        StandardButton,
        ChangeControls,
        LargeIcon,
        EditHighscoresDialog
      },
      data() {
        return {
          placeNames,
          editing: false,
          statusText: ''
        }
      },
      setup() {
        const { game } = storeToRefs(MainStore);
        return { game };
      },
      beforeRouteEnter() {
        MainStore.setViewTitle("Highscores");
        MainStore.isAtHomeView = false;
      },
      methods: {
        formatScore
      }
    }
</script>

<style scoped>
.missing {
    margin-top: var(--space-md);
}
.status {
    min-height: var(--text-leading-sm);
}
.notice {
    display: flex;
    align-items: center;
}
.notice .icon {
    flex-shrink: 0;
    margin-right: var(--space-sm);
    background-color: var(--accent);
}
.score-table {
    width: 100%;
    max-width: 49rem;
    border-collapse: collapse;
    margin-bottom: var(--space-md);
}
.score-table th,
.score-table td {
    width: auto;
    padding: var(--space-xs) var(--space-sm);
    text-align: left;
    border-bottom: 1px solid var(--grey4);
}
.score-table thead th {
    font-weight: 700;
    color: var(--grey8);
    border-bottom-color: var(--grey7);
}
.score-table .num {
    text-align: right;
}
.score-table td {
    white-space: pre;
}
.mono {
    font-family: ui-monospace, Menlo, Consolas, monospace;
}
.countries {
    margin: var(--space-lg) 0 var(--space-xs);
}
</style>
