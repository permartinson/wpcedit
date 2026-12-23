<template>
    <div class="scroll-area">
        <div class="main-container">
            <div class="content-wrapper">
                <p v-if="adjustments.game.length + adjustments.standard.length == 0" class="body-sm missing">The adjustments were not found in this ROM.</p>
                <template v-else>
                    <p class="body-sm notice"><LargeIcon type="info"></LargeIcon><span>These are the adjustments in the game's service menu, with their factory values. A machine can be set up in another way. They can't be changed here.</span></p>
                    <p class="body-sm">A default value that depends on the country is the one for the USA. For prices and coins, a machine can start with another value there too.</p>
                    <div class="search">
                        <p class="label-sm">Search</p>
                        <TextInput label="Search" placeholder="Search" :value="query" @input="setQuery"></TextInput>
                    </div>
                    <p class="label-md status" role="status">{{ statusText }}</p>
                    <section v-for="group in groups" :key="group.key" :aria-labelledby="`${group.key}-adjustments`">
                        <h2 :id="`${group.key}-adjustments`" class="label-md">
                            <button type="button" class="group-btn" :aria-expanded="group.open" @click="toggle(group.key)">
                                <SmallIcon :type="group.open ? 'down' : 'right'"></SmallIcon>{{ group.name }} <span class="group-count">({{ group.rows.length }})</span>
                            </button>
                        </h2>
                        <AdjustmentTable v-if="group.open" :adjustments="group.rows"></AdjustmentTable>
                    </section>
                </template>
            </div>
        </div>
    </div>
</template>

<script>
    import AdjustmentTable from '../components/ui/adjustments/AdjustmentTable.vue';
    import TextInput from '../components/ui/inputs/TextInput.vue';
    import LargeIcon from '../components/icons/LargeIcon.vue';
    import SmallIcon from '../components/icons/SmallIcon.vue';
    import store from "../stores/store.js";
    import { storeToRefs } from 'pinia';
    import { useMainStore } from '../stores/mainStore.js';
    import { searchAdjustments } from '../helpers/adjustments.js';

    const MainStore = useMainStore(store);

    const groupNames = { game: "The game's own adjustments", standard: 'Standard adjustments' };

    // The adjustments in the service menu of the game, to read only
    export default {
      name: 'AdjustmentsView',
      components: {
        AdjustmentTable,
        TextInput,
        LargeIcon,
        SmallIcon
      },
      data() {
        return {
          query: '',
          open: { game: true, standard: false },
          // While searching, both groups are open until they are closed
          openInSearch: { game: true, standard: true }
        }
      },
      setup() {
        const { romRevision } = storeToRefs(MainStore);
        return { romRevision };
      },
      beforeRouteEnter() {
        MainStore.setViewTitle("Adjustments");
        MainStore.isAtHomeView = false;
      },
      computed: {
        adjustments() {
          // romRevision: read them again after every change, since the names are strings
          return this.romRevision >= 0 ? MainStore.getAdjustments() : { game: [], standard: [] };
        },
        isSearching() {
          return this.query.trim() !== '';
        },
        // The groups to show, without those that have nothing that matches
        groups() {
          const open = this.isSearching ? this.openInSearch : this.open;
          return Object.entries(groupNames).map(([key, name]) => ({
            key,
            name,
            open: open[key],
            rows: this.isSearching ? searchAdjustments(this.adjustments[key], this.query) : this.adjustments[key]
          })).filter((group) => group.rows.length > 0);
        },
        statusText() {
          const count = this.groups.reduce((sum, group) => sum + group.rows.length, 0);
          return `${count} ${count === 1 ? 'adjustment' : 'adjustments'}${this.isSearching ? ' found' : ''}`;
        }
      },
      methods: {
        setQuery(value) {
          if (!this.isSearching) {
            this.openInSearch = { game: true, standard: true };
          }
          this.query = value;
        },
        toggle(key) {
          const open = this.isSearching ? this.openInSearch : this.open;
          open[key] = !open[key];
        }
      }
    }
</script>

<style scoped>
.missing {
    margin-top: var(--space-md);
}
.notice {
    display: flex;
    align-items: center;
    margin-top: var(--space-md);
}
.notice .icon {
    flex-shrink: 0;
    margin-right: var(--space-sm);
    background-color: var(--accent);
}
.search {
    max-width: 44rem;
    margin-bottom: var(--space-md);
}
.status {
    margin-bottom: var(--space-sm);
}
/* The heading is the button that opens and closes the group */
.group-btn {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    width: 100%;
    min-height: 4.4rem;
    padding: 0;
    font: inherit;
    color: inherit;
    text-align: left;
    background: none;
    border: none;
    cursor: pointer;
}
.group-btn:hover {
    color: var(--accent);
}
.group-count {
    font-weight: 300;
    color: var(--grey8);
}
</style>
