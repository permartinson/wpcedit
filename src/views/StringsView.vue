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
                        <div class="control search">
                            <p class="label-sm">Search</p>
                            <TextInput label="Search" placeholder="Search" :value="query" @input="setQuery"></TextInput>
                        </div>
                        <div class="control export">
                            <StandardButton size="small" @click="exportStrings">Export all as JSON</StandardButton>
                        </div>
                        <div class="control export">
                            <StandardButton size="small" @click="chooseImport">Import from JSON</StandardButton>
                            <input ref="importFile" class="visually-hidden" type="file" accept=".json,application/json" tabindex="-1" aria-hidden="true" @change="importChosen">
                        </div>
                    </div>

                    <div class="edit-controls">
                        <p class="label-md change-count">{{ changeCount }} {{ changeCount == 1 ? 'change' : 'changes' }}</p>
                        <StandardButton size="small" @click="undo" :disabled="changeCount == 0">Undo</StandardButton>
                        <StandardButton size="small" @click="revertAll" :disabled="changeCount == 0">Revert all</StandardButton>
                        <CheckBox label="Show only changed" :checked="onlyChanged" @change="setOnlyChanged"></CheckBox>
                    </div>

                    <p class="label-md status" role="status">{{ statusText }}</p>

                    <table class="string-table">
                        <thead>
                            <tr>
                                <th scope="col" class="label-sm">Number</th>
                                <th scope="col" class="label-sm">Text</th>
                                <th scope="col" class="label-sm num">Length</th>
                                <th scope="col" class="label-sm num">Address</th>
                            </tr>
                        </thead>
                        <tbody v-for="group in shownGroups" :key="group.key">
                            <tr class="group-header">
                                <th scope="rowgroup" colspan="4" class="label-md">{{ group.name }} <span class="group-count">{{ group.count }} {{ group.count == 1 ? 'string' : 'strings' }}<template v-if="group.address">, table at {{ group.address }}</template></span></th>
                            </tr>
                            <tr v-for="row in group.rows" :key="row.key" :class="{ changed: row.changed }">
                                <td class="body-sm mono">{{ row.number }}</td>
                                <td class="body-sm mono text"><button type="button" class="string-btn" @click="openEdit(row)"><span class="visually-hidden">Edit string {{ row.number }}: </span><StringText :text="row.text"></StringText></button><span v-if="row.sameAs !== undefined" class="same-as"> (same as {{ row.sameAs }})</span><span v-if="row.changed" class="changed-mark">Changed</span></td>
                                <td class="body-sm num">{{ row.length }} / {{ row.maxLength }}</td>
                                <td class="body-sm mono num">{{ row.address }}</td>
                            </tr>
                        </tbody>
                    </table>
                    <div ref="more" class="more" v-if="shownRows < stringCount"></div>
                </template>
                <EditStringDialog :show="editing !== null" :string="editing" @close="closeEdit"></EditStringDialog>
                <ImportStringsDialog :file="importing" @close="closeImport"></ImportStringsDialog>
            </div>
        </div>
    </div>
</template>

<script>
    import SelectInput from '../components/ui/inputs/SelectInput.vue';
    import TextInput from '../components/ui/inputs/TextInput.vue';
    import StandardButton from '../components/ui/buttons/StandardButton.vue';
    import StringText from '../components/ui/strings/StringText.vue';
    import CheckBox from '../components/ui/CheckBox.vue';
    import EditStringDialog from '../components/ui/modals/EditStringDialog.vue';
    import ImportStringsDialog from '../components/ui/modals/ImportStringsDialog.vue';
    import store from "../stores/store.js";
    import { ref } from 'vue';
    import { storeToRefs } from 'pinia';
    import { useIntersectionObserver } from '@vueuse/core';
    import { useMainStore } from '../stores/mainStore.js';
    import { toHex } from '../helpers/formatting.js';
    import { languageName, tableHeading, tableKey, stringNumber, searchStrings } from '../helpers/strings.js';

    const MainStore = useMainStore(store);

    // The strings are drawn a few hundred at a time, and more are added when
    // the end of the list comes into view, like the images in the other views.
    // Each step is long enough to push the end out of view again.
    const rowsAtATime = 200;

    export default {
      name: 'StringsView',
      components: {
        SelectInput,
        TextInput,
        StandardButton,
        StringText,
        CheckBox,
        EditStringDialog,
        ImportStringsDialog
      },
      data() {
        return {
          query: '',
          onlyChanged: false,
          // { key, table, entry } of the string in the edit window, or null
          editing: null,
          // The JSON file being imported, or null
          importing: null
        }
      },
      setup() {
        const { stringLanguages, stringLanguage, romRevision, changes } = storeToRefs(MainStore);
        const shownRows = ref(rowsAtATime);
        const more = ref(null);
        useIntersectionObserver(more, ([entry]) => {
          if (entry?.isIntersecting) {
            shownRows.value += rowsAtATime;
          }
        }, { rootMargin: '400px' });
        return { stringLanguages, stringLanguage, romRevision, changes, shownRows, more };
      },
      beforeRouteEnter() {
        MainStore.setViewTitle("Strings");
        MainStore.isAtHomeView = false;
      },
      computed: {
        tables() {
          // romRevision: read the strings again after every change
          return this.romRevision >= 0 ? MainStore.getStringTables(this.stringLanguage) : [];
        },
        changeCount() {
          return this.changes.length;
        },
        changedKeys() {
          return this.romRevision >= 0 ? MainStore.changedKeys() : new Set();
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
        // One group per table, with the strings to show: all of them, or
        // only those that match the search
        groups() {
          const hits = this.isSearching ? searchStrings(this.tables, this.query, MainStore.shownText) : null;
          const changed = this.changedKeys;
          return this.tables.map((table, index) => {
            let entries = hits ? hits.filter((hit) => hit.table === table).map((hit) => hit.entry) : table.entries;
            if (this.onlyChanged) {
              entries = entries.filter((entry) => changed.has(MainStore.stringKey(entry)));
            }
            return {
              key: tableKey(table),
              name: tableHeading(table, index + 1),
              address: table.address >= 0 ? toHex(table.address, 5) : '',
              count: entries.length,
              rows: entries.map((entry) => ({
                key: entry.index,
                stringKey: MainStore.stringKey(entry),
                changed: changed.has(MainStore.stringKey(entry)),
                table,
                entry,
                number: stringNumber(table, entry),
                text: MainStore.shownText(entry.text),
                length: entry.length,
                maxLength: entry.maxLength,
                address: toHex(entry.address, 5),
                sameAs: entry.sameAs === undefined ? undefined : stringNumber(table, { index: entry.sameAs, address: entry.address })
              }))
            };
          }).filter((group) => group.rows.length > 0);
        },
        // The groups cut off after shownRows strings
        shownGroups() {
          const shown = [];
          let left = this.shownRows;
          for (const group of this.groups) {
            if (left <= 0) {
              break;
            }
            shown.push(group.rows.length <= left ? group : { ...group, rows: group.rows.slice(0, left) });
            left -= group.rows.length;
          }
          return shown;
        },
        stringCount() {
          return this.groups.reduce((count, group) => count + group.rows.length, 0);
        },
        statusText() {
          const count = this.stringCount;
          const strings = count === 1 ? 'string' : 'strings';
          const tables = this.groups.length === 1 ? 'table' : 'tables';
          if (this.isSearching || this.onlyChanged) {
            return `${count} ${strings} found in ${this.groups.length} ${tables}`;
          }
          return `${count} ${strings} in ${this.groups.length} ${tables}`;
        }
      },
      watch: {
        // Start from the top of the list again
        stringLanguage() {
          this.shownRows = rowsAtATime;
        },
        query() {
          this.shownRows = rowsAtATime;
        },
        onlyChanged() {
          this.shownRows = rowsAtATime;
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
        setQuery(value) {
          this.query = value;
        },
        exportStrings() {
          MainStore.exportStrings();
        },
        openEdit(row) {
          this.editing = { key: row.stringKey, table: row.table, entry: row.entry };
        },
        closeEdit() {
          this.editing = null;
        },
        chooseImport() {
          this.$refs.importFile.value = '';
          this.$refs.importFile.click();
        },
        importChosen(event) {
          this.importing = event.target.files?.[0] ?? null;
        },
        closeImport() {
          this.importing = null;
        },
        undo() {
          MainStore.undo();
        },
        revertAll() {
          MainStore.revertAll();
        },
        setOnlyChanged(state) {
          this.onlyChanged = state;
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
.string-table .group-header th {
    text-align: left;
    padding: var(--space-lg) var(--space-sm) var(--space-sm);
    border-bottom: 1px solid var(--grey7);
    color: var(--grey9);
}
.string-table tbody:first-of-type .group-header th {
    padding-top: var(--space-sm);
}
.group-count {
    float: right;
    font-weight: 300;
    color: var(--grey8);
}
.more {
    height: 1px;
}
.edit-controls {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-md);
    margin-bottom: var(--space-md);
}
.change-count {
    min-width: 9rem;
}
/* The text is the button that opens the edit window */
.string-btn {
    display: inline-block;
    min-width: 4rem;
    min-height: 2.4rem;
    padding: 0;
    margin: 0;
    font: inherit;
    color: var(--accent);
    text-align: left;
    background: none;
    border: none;
    cursor: pointer;
    text-decoration: none;
    word-break: break-all;
}
.string-btn:hover {
    text-decoration: underline;
    text-underline-offset: 0.3rem;
}
.string-btn:focus-visible {
    outline: 0.2rem solid var(--accent);
    outline-offset: 0.2rem;
}
.changed td {
    background: var(--grey3);
}
.changed-mark {
    display: inline-block;
    font-family: 'Inria Sans', sans-serif;
    font-size: var(--text-xs, 1.1rem);
    font-weight: 700;
    color: var(--grey10);
    background: var(--grey6);
    border-radius: var(--radius-xs);
    padding: 0 var(--space-xs);
    margin-left: var(--space-sm);
    margin-right: var(--space-xs);
}
.visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
}
</style>
