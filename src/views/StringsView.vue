<template>
    <div class="scroll-area">
        <div class="main-container">
            <div class="content-wrapper">
                <p v-if="tables.length == 0" class="body-sm">No strings were found in this ROM.</p>
                <template v-else>
                    <div class="string-controls">
                        <div class="control" v-if="stringLanguages > 1">
                            <p class="label-sm">Language</p>
                            <SelectInput name="language" label="Language" :options="languageOptions" @change="setLanguage"></SelectInput>
                        </div>
                        <div class="control">
                            <p class="label-sm">Table</p>
                            <SelectInput name="table" label="Table" :options="tableOptions" @change="setTable" :key="stringLanguage"></SelectInput>
                        </div>
                        <div class="control search">
                            <p class="label-sm">Search</p>
                            <TextInput label="Search in all tables" placeholder="Search in all tables" :value="query" @input="setQuery"></TextInput>
                        </div>
                        <div class="control export">
                            <StandardButton size="small" @click="exportStrings">Export all as JSON</StandardButton>
                        </div>
                    </div>

                    <p class="label-md status" role="status">{{ statusText }}</p>

                    <table class="string-table">
                        <thead>
                            <tr>
                                <th scope="col" class="label-sm" v-if="isSearching">Table</th>
                                <th scope="col" class="label-sm">Number</th>
                                <th scope="col" class="label-sm">Text</th>
                                <th scope="col" class="label-sm num">Length</th>
                                <th scope="col" class="label-sm num">Address</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="row in shownRows" :key="row.key">
                                <td class="body-sm" v-if="isSearching">{{ row.tableName }}</td>
                                <td class="body-sm mono">{{ row.number }}</td>
                                <td class="body-sm mono text"><StringText :text="row.text"></StringText><span v-if="row.sameAs !== undefined" class="same-as"> (same as {{ row.sameAs }})</span></td>
                                <td class="body-sm num">{{ row.length }} / {{ row.maxLength }}</td>
                                <td class="body-sm mono num">{{ row.address }}</td>
                            </tr>
                        </tbody>
                    </table>
                    <p v-if="rows.length > shownRows.length" class="body-sm more">Showing the first {{ shownRows.length }} of {{ rows.length }}. Search for something longer to see fewer.</p>
                </template>
            </div>
        </div>
    </div>
</template>

<script>
    import SelectInput from '../components/ui/inputs/SelectInput.vue';
    import TextInput from '../components/ui/inputs/TextInput.vue';
    import StandardButton from '../components/ui/buttons/StandardButton.vue';
    import StringText from '../components/ui/strings/StringText.vue';
    import store from "../stores/store.js";
    import { storeToRefs } from 'pinia';
    import { useMainStore } from '../stores/mainStore.js';
    import { toHex } from '../helpers/formatting.js';
    import { languageName, tableName, tableKey, stringNumber, searchStrings } from '../helpers/strings.js';

    const MainStore = useMainStore(store);

    // More rows than this make the view slow to draw
    const maxRows = 500;

    export default {
      name: 'StringsView',
      components: {
        SelectInput,
        TextInput,
        StandardButton,
        StringText
      },
      data() {
        return {
          selectedTable: '',
          query: ''
        }
      },
      setup() {
        const { stringLanguages, stringLanguage } = storeToRefs(MainStore);
        return { stringLanguages, stringLanguage };
      },
      beforeRouteEnter() {
        MainStore.setViewTitle("Strings");
        MainStore.isAtHomeView = false;
      },
      computed: {
        tables() {
          return MainStore.getStringTables(this.stringLanguage);
        },
        currentTable() {
          return this.tables.find((table) => tableKey(table) === this.selectedTable) ?? this.tables[0];
        },
        isSearching() {
          return this.query.trim() !== '';
        },
        languageOptions() {
          return Array.from({ length: this.stringLanguages }, (_, language) => ({
            value: language,
            label: languageName(language),
            selected: language === this.stringLanguage
          }));
        },
        tableOptions() {
          return this.tables.map((table) => ({
            value: tableKey(table),
            label: `${tableName(table)} (${table.entries.length})`,
            selected: table === this.currentTable
          }));
        },
        rows() {
          const hits = this.isSearching
            ? searchStrings(this.tables, this.query)
            : (this.currentTable?.entries ?? []).map((entry) => ({ table: this.currentTable, entry }));
          return hits.map(({ table, entry }) => ({
            key: `${tableKey(table)}/${entry.index}`,
            tableName: tableName(table),
            number: stringNumber(table, entry),
            text: entry.text,
            length: entry.length,
            maxLength: entry.maxLength,
            address: toHex(entry.address, 5),
            sameAs: entry.sameAs === undefined ? undefined : stringNumber(table, { index: entry.sameAs, address: entry.address })
          }));
        },
        shownRows() {
          return this.rows.slice(0, maxRows);
        },
        statusText() {
          if (this.isSearching) {
            const count = this.rows.length;
            return `${count} ${count === 1 ? 'string' : 'strings'} found`;
          }
          return `${this.rows.length} strings in ${tableName(this.currentTable)}`;
        }
      },
      methods: {
        // SelectInput also passes on the select's own change event, without a value
        setLanguage(event) {
          if (event.value === undefined) {
            return;
          }
          MainStore.setStringLanguage(Number(event.value));
        },
        setTable(event) {
          if (event.value === undefined) {
            return;
          }
          this.selectedTable = event.value;
          this.query = '';
        },
        setQuery(value) {
          this.query = value;
        },
        exportStrings() {
          MainStore.exportStrings();
        }
      }
    }
</script>

<style scoped>
.string-controls {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-md);
    margin: var(--space-md) 0;
}
.control {
    width: 22rem;
}
.control.search {
    flex-grow: 1;
    min-width: 22rem;
}
.control.export {
    width: auto;
}
.status {
    margin-bottom: var(--space-md);
}
.string-table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: var(--space-lg);
}
.string-table th {
    text-align: left;
    font-weight: 700;
    color: var(--grey8);
    padding: var(--space-xs) var(--space-sm);
    border-bottom: 1px solid var(--grey7);
}
.string-table td {
    padding: var(--space-xs) var(--space-sm);
    border-bottom: 1px solid var(--grey4);
    vertical-align: top;
    margin: 0;
    width: auto;
}
.string-table .num {
    text-align: right;
    white-space: nowrap;
}
.string-table .text {
    width: 100%;
}
.mono {
    font-family: ui-monospace, Menlo, Consolas, monospace;
}
.same-as {
    color: var(--grey8);
}
.more {
    color: var(--grey8);
}
</style>
