<template>
    <BaseModal :show="show" labelledBy="edit-string-title" @close="$emit('close')">
        <ModalHeader
            :stepBtns="false"
            :closeBtn="true"
            :title="title"
            titleId="edit-string-title"
            @close="$emit('close')">
        </ModalHeader>
        <div class="modal-body" v-if="show && rows.length > 0">
            <p id="edit-string-help" class="body-sm help">Only the characters that this game's own texts or fonts have can be shown. More can be added in "Sprites and fonts". Lower case letters become upper case in a text that is all upper case now. Codes are written \xNN, as in the export.</p>
            <div class="languages" :class="{ single: rows.length == 1 }">
                <div class="language" v-for="(row, index) in rows" :key="row.key">
                    <label class="label-md field-label" :for="`edit-string-${index}`">{{ row.name }}</label>
                    <input :id="`edit-string-${index}`" :ref="(el) => fields[index] = el" class="text-field mono" type="text" autocomplete="off" spellcheck="false"
                        :value="textOf(index)" :disabled="row.linked" @input="input(index, $event)" @keydown.enter.prevent="save"
                        :aria-describedby="`edit-string-counter-${index} edit-string-now-${index} edit-string-help`" :aria-invalid="problemOf(index) ? 'true' : 'false'">
                    <p :id="`edit-string-counter-${index}`" class="label-sm counter" :class="{ over: checks[index].tooLong, problem: problemOf(index) }">{{ counterOf(index) }}</p>
                    <p :id="`edit-string-now-${index}`" class="body-sm original">Now: <span class="mono">{{ row.now }}</span></p>
                    <label v-if="row.linkedTo !== null" class="same body-sm">
                        <input type="checkbox" :checked="row.linked" @change="setLinked(index, $event.target.checked)">
                        Same text as {{ rows[row.linkedTo].name }}
                    </label>
                </div>
            </div>

            <fieldset v-if="others.length > 0" class="choices">
                <legend class="label-md">The text is also used by {{ others.length }} other {{ others.length == 1 ? 'string' : 'strings' }}: {{ otherNames }}</legend>
                <div class="choice-row">
                    <label class="choice">
                        <input type="radio" name="edit-scope" value="all" v-model="scope">
                        <span class="body-sm">Change {{ others.length == 1 ? 'it' : 'them' }} too</span>
                    </label>
                    <label class="choice">
                        <input type="radio" name="edit-scope" value="one" v-model="scope">
                        <span class="body-sm">Only the strings here ({{ others.length == 1 ? 'it keeps its' : 'they keep their' }} text)</span>
                    </label>
                </div>
            </fieldset>

            <p v-for="item in missing" :key="item.character" class="body-sm notice">{{ missingText(item) }}</p>
            <TextPreview v-if="fonts.length > 0" :texts="previewTexts"></TextPreview>

            <p v-for="page in space" :key="page.page" class="body-sm notice">{{ spaceText(page) }}</p>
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
import TextPreview from '../strings/TextPreview.vue';
import store from "../../../stores/store.js";
import { useMainStore } from '../../../stores/mainStore.js';
import { checkText, hasLowerCase, languageName, stringNumber, textByteLength } from '../../../helpers/strings.js';
import { toHex } from '../../../helpers/formatting.js';

const MainStore = useMainStore(store);

// Changes the text of a string, in every language at once. Each language
// has its own field. A language that shares its text with another (often
// an untranslated text that shows the English one) follows it while "Same
// text as …" is checked. A text that fits is written in place; a longer
// text, or a text that only some of the strings sharing a place get, is
// written in free space in the same page.
export default {
    name: 'EditStringDialog',
    components: {
        BaseModal,
        ModalHeader,
        ModalFooter,
        StandardButton,
        TextPreview
    },
    props: {
        show: Boolean,
        // { key, table, entry } of the string that was chosen
        string: Object
    },
    emits: ['close', 'saved'],
    data() {
        return {
            // One per language: { key, name, entry, text, upperCase, linkedTo, linked }
            rows: [],
            // Strings outside the dialog that share a place with one here:
            // { key, table, entry, row }
            others: [],
            scope: 'all',
            error: '',
            fields: [],
            // The fonts for texts, for the preview
            fonts: []
        }
    },
    computed: {
        title() {
            if (!this.string) {
                return 'Edit string';
            }
            return `Edit string ${stringNumber(this.string.table, this.string.entry)}`;
        },
        // For each row: { length, tooLong, invalid }
        checks() {
            return this.rows.map((row, index) => {
                const text = this.textOf(index);
                const length = textByteLength(MainStore.codedText(text));
                return {
                    length,
                    tooLong: length !== null && length > row.entry.maxLength,
                    invalid: checkText(text, row.characters, row.upperCase).invalid,
                    zero: /\\x00/i.test(text.replace(/\\\\/g, ''))
                };
            });
        },
        otherNames() {
            const names = this.others.slice(0, 6).map(({ table, entry }) =>
                `${table.language === null ? '' : languageName(table.language) + ' '}${stringNumber(table, entry)}`);
            return names.join(', ') + (this.others.length > 6 ? ` and ${this.others.length - 6} more` : '');
        },
        // The new texts, as the store takes them: every string in the
        // dialog, and the others that change with them
        texts() {
            const texts = new Map(this.rows.map((row, index) => [row.key, this.codedOf(index)]));
            if (this.scope === 'all') {
                for (const other of this.others) {
                    const text = this.codedOf(other.row);
                    if (text !== this.rows[other.row].entry.text) {
                        texts.set(other.key, text);
                    }
                }
            }
            return texts;
        },
        // Characters that some of the fonts for texts don't have
        missing() {
            return MainStore.missingCharacters(this.rows.map((_, index) => this.codedOf(index)).join(''));
        },
        // The texts to preview: those of the languages that have their own
        previewTexts() {
            return this.rows
                .map((row, index) => ({ row, text: this.codedOf(index), isReady: this.checks[index].length !== null }))
                .filter(({ row, isReady }) => !row.linked && isReady)
                .map(({ row, text }) => ({ name: row.name, text }));
        },
        // The free space the texts need, per page
        space() {
            return this.show ? MainStore.stringsSpace(this.texts) : [];
        }
    },
    watch: {
        show: {
            immediate: true,
            handler(show) {
                if (show && this.string) {
                    this.open();
                }
            }
        }
    },
    methods: {
        open() {
            this.error = '';
            this.scope = 'all';
            this.fonts = MainStore.textFonts();
            const languages = MainStore.stringInLanguages(this.string.key);
            this.rows = languages.map((language, index) => {
                const linkedTo = languages.findIndex((other, i) => i < index && other.entry.address === language.entry.address);
                return {
                    key: language.key,
                    name: language.language === null ? 'Text' : languageName(language.language),
                    entry: language.entry,
                    text: MainStore.shownText(language.entry.text),
                    now: MainStore.shownText(language.entry.text),
                    characters: MainStore.charactersFor(language.entry.text),
                    // Typed lower case becomes upper case, as in the text now
                    upperCase: !hasLowerCase(language.entry.text),
                    linkedTo: linkedTo >= 0 ? linkedTo : null,
                    linked: linkedTo >= 0
                };
            });
            const keys = new Set(this.rows.map((row) => row.key));
            const others = new Map();
            this.rows.forEach((row, index) => {
                for (const usage of MainStore.stringUsages(row.key)) {
                    if (!keys.has(usage.key) && !others.has(usage.key)) {
                        others.set(usage.key, { ...usage, row: row.linked ? row.linkedTo : index });
                    }
                }
            });
            this.others = [...others.values()];
            this.fields = [];
            // After the window has put focus on its first button: the field
            // of the chosen string, or the one it follows
            const chosen = Math.max(0, this.rows.findIndex((row) => row.key === this.string.key));
            const focusRow = this.rows[chosen].linked ? this.rows[chosen].linkedTo : chosen;
            setTimeout(() => {
                const field = this.fields[focusRow];
                if (field) {
                    field.focus();
                    field.setSelectionRange(field.value.length, field.value.length);
                }
            }, 0);
        },
        // The text of a row: its own, or that of the row it follows
        textOf(index) {
            const row = this.rows[index];
            return row.linked ? this.textOf(row.linkedTo) : row.text;
        },
        // The same with the codes of the characters, as the changes have it
        codedOf(index) {
            return MainStore.codedText(this.textOf(index));
        },
        missingText({ character, tables }) {
            const where = tables.length == this.fonts.length ? 'None of the fonts for texts has' : `The ${tables.length == 1 ? 'font in table' : 'fonts in tables'} ${tables.join(', ')} ${tables.length == 1 ? 'doesn\'t' : 'don\'t'} have`;
            return `${where} ${character}. If the game shows the text with ${tables.length == 1 ? 'that font' : 'such a font'}, there is a space instead.`;
        },
        problemOf(index) {
            const check = this.checks[index];
            if (check.length === null) {
                return 'Finish the code: \\x and two hex digits.';
            }
            if (check.zero) {
                return 'The code \\x00 would end the text.';
            }
            if (check.invalid.length > 0) {
                return `The game can't show ${check.invalid.join(' ')}`;
            }
            return '';
        },
        counterOf(index) {
            const problem = this.problemOf(index);
            if (problem) {
                return problem;
            }
            const check = this.checks[index];
            const max = this.rows[index].entry.maxLength;
            return `${check.length} / ${max} bytes${check.tooLong ? ': longer than its place, written in free space' : ''}`;
        },
        spaceText({ page, bytes, free }) {
            const fits = bytes <= free ? '' : ' That is more than there is.';
            return `The new ${bytes == 1 ? 'text' : 'texts'} will be written in free space in page ${toHex(page, 2)}: ${bytes} bytes; ${free} are free.${fits}`;
        },
        input(index, event) {
            const field = event.target;
            const { text } = checkText(field.value.normalize('NFC'), this.rows[index].characters, this.rows[index].upperCase);
            if (text !== field.value) {
                // Upper case: same length, so the cursor stays where it is
                const cursor = field.selectionStart;
                field.value = text;
                field.setSelectionRange(cursor, cursor);
            }
            this.rows[index].text = text;
            this.error = '';
        },
        setLinked(index, linked) {
            const row = this.rows[index];
            if (!linked) {
                // Starts from the text it showed
                row.text = this.textOf(row.linkedTo);
            }
            row.linked = linked;
            this.error = '';
        },
        save() {
            const problem = this.rows.map((row, index) => this.problemOf(index) ? `${row.name}: ${this.problemOf(index)}` : '').find((text) => text);
            if (problem) {
                this.error = problem;
                return;
            }
            const result = MainStore.editStrings(this.texts);
            if (result.error) {
                this.error = result.msg;
                return;
            }
            this.$emit('saved');
            this.$emit('close');
        }
    }
}
</script>

<style scoped>
.modal-body {
    padding: 0 var(--space-md) var(--space-md);
    max-width: 96rem;
}
.mono {
    font-family: ui-monospace, Menlo, Consolas, monospace;
}
.help {
    color: var(--grey8);
    margin-bottom: var(--space-md);
}
/* One box per language, with the same space between them as between the
   displays in the image views. The field comes right after the name, so
   the fields line up whether a box has a checkbox or not. */
.languages {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-md);
}
.languages.single {
    grid-template-columns: minmax(0, 1fr);
}
@media (max-width: 700px) {
    .languages {
        grid-template-columns: minmax(0, 1fr);
    }
}
.language {
    padding: var(--space-sm);
    background: var(--grey3);
    border-radius: var(--radius-xs);
}
.field-label {
    display: block;
    color: var(--grey10);
}
.text-field {
    box-sizing: border-box;
    width: 100%;
    height: 3.6rem;
    margin-top: var(--space-xs);
    padding: 0 var(--space-sm);
    font-size: 1.5rem;
    color: var(--grey10);
    background: var(--grey2);
    border: 1px solid var(--grey7);
    border-radius: var(--radius-xs);
}
.text-field:disabled {
    color: var(--grey9);
    background: transparent;
    border-style: dashed;
}
.text-field:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
}
.counter {
    margin-top: var(--space-xs);
    color: var(--grey9);
}
.counter.over {
    font-weight: 700;
}
.counter.problem {
    color: var(--accent);
    font-weight: 700;
}
.original {
    color: var(--grey8);
    margin-top: var(--space-xs);
    word-break: break-all;
}
.same {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    margin-top: var(--space-xs);
    color: var(--grey10);
    cursor: pointer;
}
.same input,
.choice input {
    accent-color: var(--accent);
    width: 1.8rem;
    height: 1.8rem;
    margin: 0;
}
.same input:focus-visible,
.choice input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
}
.notice {
    color: var(--grey9);
    margin-top: var(--space-sm);
}
.error {
    color: var(--accent);
    font-weight: 700;
    margin-top: var(--space-sm);
}
.error:empty {
    display: none;
}
.choices {
    border: none;
    padding: 0;
    margin: var(--space-md) 0 0;
}
.choices legend {
    margin-bottom: var(--space-xs);
}
.choice-row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-xs) var(--space-lg);
}
.choice {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    padding: var(--space-xs) 0;
    cursor: pointer;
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
