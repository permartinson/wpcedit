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
                            <tr v-for="row in group.rows" :key="row.key">
                                <td class="body-sm mono">{{ row.number }}</td>
                                <td class="body-sm mono text"><StringText :text="row.text"></StringText><span v-if="row.sameAs !== undefined" class="same-as"> (same as {{ row.sameAs }})</span></td>
                                <td class="body-sm num">{{ row.length }} / {{ row.maxLength }}</td>
                                <td class="body-sm mono num">{{ row.address }}</td>
                            </tr>
                        </tbody>
                    </table>
                    <div ref="more" class="more" v-if="shownRows < stringCount"></div>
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
        StringText
      },
      data() {
        return {
          query: ''
        }
      },
      setup() {
        const { stringLanguages, stringLanguage } = storeToRefs(MainStore);
        const shownRows = ref(rowsAtATime);
        const more = ref(null);
        useIntersectionObserver(more, ([entry]) => {
          if (entry?.isIntersecting) {
            shownRows.value += rowsAtATime;
          }
        }, { rootMargin: '400px' });
        return { stringLanguages, stringLanguage, shownRows, more };
      },
      beforeRouteEnter() {
        MainStore.setViewTitle("Strings");
        MainStore.isAtHomeView = false;
      },
      computed: {
        tables() {
          return MainStore.getStringTables(this.stringLanguage);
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
          const hits = this.isSearching ? searchStrings(this.tables, this.query) : null;
          return this.tables.map((table, index) => {
            const entries = hits ? hits.filter((hit) => hit.table === table).map((hit) => hit.entry) : table.entries;
            return {
              key: tableKey(table),
              name: tableHeading(table, index + 1),
              address: table.address >= 0 ? toHex(table.address, 5) : '',
              count: entries.length,
              rows: entries.map((entry) => ({
                key: entry.index,
                number: stringNumber(table, entry),
                text: entry.text,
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
          if (this.isSearching) {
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
    font-weight: 300;
    color: var(--grey8);
}
.more {
    height: 1px;
}
</style>
