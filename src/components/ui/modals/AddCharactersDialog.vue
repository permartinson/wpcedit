<template>
    <BaseModal :show="show" labelledBy="add-characters-title" @close="$emit('close')">
        <ModalHeader
            :stepBtns="false"
            :closeBtn="true"
            title="Add characters"
            titleId="add-characters-title"
            @close="$emit('close')">
        </ModalHeader>
        <div class="modal-body" v-if="show">
            <p class="body-sm help">The new characters are made from the letters of each font. You can change how they look afterwards: export the font as an Aseprite file and import it again.</p>
            <LabelledField id="add-characters-text" label="Characters" focusFirst :value="text"
                hint="Such as ÅÄÖ or ÉÑÇ. Add all the characters you need at the same time, since that takes less space."
                @input="setText" @enter="add"></LabelledField>
            <p class="body-sm summary" role="status">{{ summary }}</p>
            <fieldset v-if="plan && plan.characters.length > 0" class="fonts">
                <legend class="label-md">Fonts for texts</legend>
                <div v-for="row in plan.rows" :key="row.font" class="font">
                    <label class="font-label label-md">
                        <input type="checkbox" :checked="row.willAdd" :disabled="row.pictures.length == 0 || row.problem !== ''"
                            :aria-describedby="`add-characters-notes-${row.font}`" @change="choose(row.font, $event.target.checked)">
                        {{ nameOf(row) }}
                    </label>
                    <div :id="`add-characters-notes-${row.font}`" class="body-sm notes">
                        <p>{{ row.height }} dots high, {{ row.count }} characters.</p>
                        <p v-if="row.problem" class="problem">{{ row.problem }}</p>
                        <p v-for="note in row.notes" :key="note">{{ note }}</p>
                    </div>
                    <GlyphStrip v-if="row.pictures.length > 0" class="pictures" :images="row.pictures.map(({ image }) => image)" :label="pictureLabel(row)"></GlyphStrip>
                </div>
            </fieldset>
            <p class="body-sm error" role="alert">{{ error }}</p>
        </div>
        <ModalFooter>
            <div class="button-container">
                <StandardButton @click="add" size="small" type="primary" class="add-btn" :disabled="!canAdd">Add</StandardButton>
                <StandardButton @click="$emit('close')" size="small">Cancel</StandardButton>
            </div>
        </ModalFooter>
    </BaseModal>
</template>

<script>
import { markRaw } from 'vue';
import BaseModal from './BaseModal.vue';
import ModalHeader from './ModalHeader.vue';
import ModalFooter from './ModalFooter.vue';
import StandardButton from '../buttons/StandardButton.vue';
import LabelledField from '../inputs/LabelledField.vue';
import GlyphStrip from '../../dmd/GlyphStrip.vue';
import store from "../../../stores/store.js";
import { useMainStore } from '../../../stores/mainStore.js';
import { toHex } from '../../../helpers/formatting.js';

const MainStore = useMainStore(store);

// How long to wait after a letter before working out the plan again
const typingPause = 250;

// Adds characters to the game's fonts for texts. The app suggests what they
// look like, and shows it for each font before anything is changed.
export default {
    name: 'AddCharactersDialog',
    components: {
        BaseModal,
        ModalHeader,
        ModalFooter,
        StandardButton,
        LabelledField,
        GlyphStrip
    },
    props: {
        show: Boolean
    },
    emits: ['close'],
    data() {
        return {
            text: '',
            // What adding the characters would do (planNewCharacters() in
            // the store), or null before the first
            plan: null,
            isPlanning: false,
            // The fonts that the user has unchecked
            skipped: new Set(),
            error: '',
            // Counts up for each plan, so that an older one is thrown away
            planNumber: 0,
            timer: null
        }
    },
    computed: {
        rowsToAdd() {
            return this.plan?.rows.filter((row) => row.willAdd) ?? [];
        },
        canAdd() {
            return !this.isPlanning && this.rowsToAdd.length > 0;
        },
        summary() {
            if (this.text.trim() === '') {
                return 'Write the characters to add.';
            }
            if (this.isPlanning || !this.plan) {
                return 'Checking the fonts …';
            }
            const { characters, withoutCode, rows, bytes, free, textPages } = this.plan;
            if (rows.length === 0) {
                return 'No font for texts was found in this ROM.';
            }
            const parts = [];
            if (withoutCode.length > 0) {
                parts.push(`There is no code left for ${withoutCode.join(' ')}.`);
            }
            if (characters.length === 0) {
                parts.push('Write characters that aren\'t among the ordinary ones, such as Å. The game\'s fonts have codes of their own for A-Z, 0-9 and the signs.');
                return parts.join(' ');
            }
            parts.push(`Codes: ${characters.map(([character, code]) => `${character} ${toHex(code)}`).join(', ')}.`);
            if (this.rowsToAdd.length === 0) {
                parts.push('Nothing will be added.');
            } else {
                parts.push(`${this.rowsToAdd.length} of ${rows.length} fonts get new characters.`);
                parts.push(bytes > 0 ? `That takes ${bytes} of the ROM's ${free} free bytes.` : 'That takes no more space.');
                if (textPages.length > 0) {
                    const pages = textPages.map(({ page, before, after }) => `${toHex(page, 2)} (${after} bytes left of ${before})`);
                    parts.push(`Longer texts get less room in ${pages.length === 1 ? 'page' : 'pages'} ${pages.join(', ')}. Uncheck fonts that you don't need to save space.`);
                }
            }
            return parts.join(' ');
        }
    },
    watch: {
        show(show) {
            if (show) {
                this.text = '';
                this.plan = null;
                this.isPlanning = false;
                this.skipped = new Set();
                this.error = '';
            } else {
                this.stopPlanning();
            }
        }
    },
    beforeUnmount() {
        this.stopPlanning();
    },
    methods: {
        nameOf(row) {
            return row.tables.length === 1 ? `Table ${row.font}` : `Tables ${row.tables.join(' and ')} (the same font)`;
        },
        pictureLabel(row) {
            return `${row.pictures.map(({ character }) => character).join(' ')} in the font of table ${row.font}`;
        },
        stopPlanning() {
            clearTimeout(this.timer);
            this.planNumber++;
        },
        setText(text) {
            this.text = text;
            this.error = '';
            this.stopPlanning();
            this.isPlanning = true;
            this.timer = setTimeout(this.makePlan, typingPause);
        },
        choose(font, isChosen) {
            const skipped = new Set(this.skipped);
            if (isChosen) {
                skipped.delete(font);
            } else {
                skipped.add(font);
            }
            this.skipped = skipped;
            this.stopPlanning();
            this.isPlanning = true;
            this.makePlan();
        },
        async makePlan() {
            const number = ++this.planNumber;
            const plan = await MainStore.planNewCharacters(this.text, (font) => !this.skipped.has(font));
            if (number === this.planNumber) {
                this.plan = markRaw(plan);
                this.isPlanning = false;
            }
        },
        add() {
            if (!this.canAdd) {
                return;
            }
            const result = MainStore.addCharacters(this.plan);
            if (result.error) {
                this.error = result.msg;
                return;
            }
            this.$emit('close');
        }
    }
}
</script>

<style scoped>
.modal-body {
    padding: 0 var(--space-md) var(--space-md);
}
.help {
    color: var(--grey8);
    margin-bottom: var(--space-md);
}
.summary {
    color: var(--grey9);
    margin-top: var(--space-md);
}
.fonts {
    border: none;
    padding: 0;
    margin: var(--space-md) 0 0;
    min-width: 0;
}
.fonts legend {
    margin-bottom: var(--space-sm);
}
.font {
    padding: var(--space-sm);
    margin-bottom: var(--space-sm);
    background: var(--grey3);
    border-radius: var(--radius-xs);
}
.font-label {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    color: var(--grey10);
    cursor: pointer;
}
.font-label input {
    accent-color: var(--accent);
    width: 1.8rem;
    height: 1.8rem;
    margin: 0;
}
.font-label input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
}
.notes {
    color: var(--grey9);
}
.notes p {
    margin: var(--space-xs) 0 0;
}
.problem {
    font-weight: 700;
}
.pictures {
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
.button-container {
    display: flex;
    flex-direction: row;
    justify-content: flex-start;
    width: 100%;
}
.add-btn {
    margin-right: var(--space-md);
}
</style>
