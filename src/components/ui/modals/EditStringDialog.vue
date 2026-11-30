<template>
    <BaseModal :show="show" labelledBy="edit-string-title" @close="$emit('close')">
        <ModalHeader
            :stepBtns="false"
            :closeBtn="true"
            :title="title"
            titleId="edit-string-title"
            @close="$emit('close')">
        </ModalHeader>
        <div class="modal-body" v-if="show && entry">
            <p class="body-sm original">Now: <span class="mono">{{ entry.text }}</span></p>
            <label class="label-md field-label" for="edit-string-text">New text</label>
            <input id="edit-string-text" ref="field" class="text-field mono" type="text" autocomplete="off" spellcheck="false"
                :value="text" @input="input" @keydown.enter.prevent="save" aria-describedby="edit-string-counter edit-string-help">
            <p id="edit-string-counter" class="label-sm counter" :class="{ over: tooLong }">{{ counterText }}</p>
            <p id="edit-string-help" class="body-sm help">Only the characters this game's own texts use can be typed{{ hasLowerCase ? '' : ', in upper case' }}. Codes are written \xNN, as in the export.</p>
            <p v-if="removed > 0" class="body-sm notice" role="status">{{ removed }} {{ removed == 1 ? 'character was' : 'characters were' }} left out: the game can't show {{ removed == 1 ? 'it' : 'them' }}.</p>

            <fieldset v-if="usages.length > 0" class="choices">
                <legend class="label-md">This text is also used by {{ usages.length }} other {{ usages.length == 1 ? 'string' : 'strings' }}: {{ usageNames }}</legend>
                <label class="choice">
                    <input type="radio" name="edit-scope" value="all" v-model="scope">
                    <span class="body-sm">Change for all</span>
                </label>
                <label class="choice">
                    <input type="radio" name="edit-scope" value="one" v-model="scope">
                    <span class="body-sm">Only this one (the others keep the text they have now)</span>
                </label>
            </fieldset>

            <p v-if="needsSpace" class="body-sm notice">{{ spaceText }}</p>
            <p v-if="error" class="body-sm error" role="alert">{{ error }}</p>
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
import store from "../../../stores/store.js";
import { useMainStore } from '../../../stores/mainStore.js';
import { cleanText, languageName, stringNumber, textByteLength } from '../../../helpers/strings.js';

const MainStore = useMainStore(store);

// Changes the text of one string. A text that fits is written in place
// (for every string that shares it, or only this one); a longer text is
// written in free space in the same page and this string is pointed to it.
export default {
    name: 'EditStringDialog',
    components: {
        BaseModal,
        ModalHeader,
        ModalFooter,
        StandardButton
    },
    props: {
        show: Boolean,
        // { key, table, entry } of the string to change
        string: Object
    },
    emits: ['close', 'saved'],
    data() {
        return {
            text: '',
            removed: 0,
            scope: 'all',
            error: '',
            usages: [],
            characters: new Set(),
            pageFree: 0,
            pageMarked: false
        }
    },
    computed: {
        entry() {
            return this.string?.entry;
        },
        title() {
            if (!this.string) {
                return 'Edit string';
            }
            const { table, entry } = this.string;
            const language = table.language === null ? '' : `${languageName(table.language)} `;
            return `Edit ${language}string ${stringNumber(table, entry)}`;
        },
        hasLowerCase() {
            return [...this.characters].some((c) => c >= 'a' && c <= 'z');
        },
        length() {
            return textByteLength(this.text);
        },
        tooLong() {
            return this.length !== null && this.length > this.entry.maxLength;
        },
        counterText() {
            if (this.length === null) {
                return 'Finish the code: \\x and two hex digits';
            }
            return `${this.length} / ${this.entry.maxLength} bytes${this.tooLong ? ': too long for its place' : ''}`;
        },
        usageNames() {
            const names = this.usages.slice(0, 6).map(({ table, entry }) =>
                `${table.language === null ? '' : languageName(table.language) + ' '}${stringNumber(table, entry)}`);
            return names.join(', ') + (this.usages.length > 6 ? ` and ${this.usages.length - 6} more` : '');
        },
        // The text goes to free space: it is too long, or only this one of
        // several strings that share it changes
        needsSpace() {
            return this.tooLong || (this.usages.length > 0 && this.scope === 'one');
        },
        spaceBytes() {
            return (this.length ?? 0) + 1 + (this.pageMarked ? 0 : 8);
        },
        spaceText() {
            const where = this.scope === 'one' || this.usages.length === 0 ? 'this string is pointed to it' : `all ${this.usages.length + 1} strings are pointed to it`;
            const fits = this.spaceBytes <= this.pageFree ? '' : ' That is more than there is.';
            return `The text will be written in free space in the same part of the ROM, and ${where}. It needs ${this.spaceBytes} bytes; ${this.pageFree} are free.${fits}`;
        }
    },
    watch: {
        show: {
            immediate: true,
            handler(show) {
                if (show && this.string) {
                    this.text = this.string.entry.text;
                    this.removed = 0;
                    this.scope = 'all';
                    this.error = '';
                    this.characters = MainStore.stringCharacters();
                    this.usages = MainStore.stringUsages(this.string.key);
                    this.pageFree = MainStore.stringPageFree(this.string.key);
                    this.pageMarked = MainStore.stringPageMarked(this.string.key);
                    // After the window has put focus on its first button
                    setTimeout(() => this.$refs.field?.focus(), 0);
                }
            }
        }
    },
    methods: {
        input(event) {
            const field = event.target;
            const { text, removed } = cleanText(field.value, this.characters);
            this.removed = removed;
            this.error = '';
            if (text !== field.value) {
                // Keep the cursor where it was, less what was left out
                const cursor = Math.max(0, (field.selectionStart ?? text.length) - (field.value.length - text.length));
                field.value = text;
                field.setSelectionRange(cursor, cursor);
            }
            this.text = text;
        },
        save() {
            if (this.length === null) {
                this.error = 'The text has a code that is not finished: write \\x and two hex digits.';
                return;
            }
            if (this.text === this.entry.text) {
                this.$emit('close');
                return;
            }
            const key = this.string.key;
            let result;
            if (!this.needsSpace) {
                result = MainStore.editString(key, this.text);
            } else if (this.scope === 'all' && this.usages.length > 0) {
                result = MainStore.addString(key, this.text, this.usages.map((usage) => usage.key));
            } else {
                result = MainStore.addString(key, this.text);
            }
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
    max-width: 64rem;
    margin: 0 auto;
}
.mono {
    font-family: ui-monospace, Menlo, Consolas, monospace;
}
.original {
    color: var(--grey8);
    margin-bottom: var(--space-md);
    word-break: break-all;
}
.field-label {
    display: block;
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
.text-field:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
}
.counter {
    margin-top: var(--space-xs);
    color: var(--grey9);
}
.counter.over {
    color: var(--accent);
    font-weight: 700;
}
.help {
    color: var(--grey8);
    margin-top: var(--space-xs);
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
.choices {
    border: none;
    padding: 0;
    margin: var(--space-md) 0 0;
}
.choices legend {
    margin-bottom: var(--space-xs);
}
.choice {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    padding: var(--space-xs) 0;
    cursor: pointer;
}
.choice input {
    accent-color: var(--accent);
    width: 1.8rem;
    height: 1.8rem;
}
.choice input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
}
.button-container {
    display: flex;
    flex-direction: row;
    justify-content: center;
}
.save-btn {
    margin-right: var(--space-md);
}
</style>
