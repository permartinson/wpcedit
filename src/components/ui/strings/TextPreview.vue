<template>
    <div class="preview">
        <div class="controls">
            <div class="control">
                <p class="label-sm">Preview in font</p>
                <SelectInput name="preview-font" label="Preview in font" :options="fontOptions" @change="setFont"></SelectInput>
            </div>
            <div class="control" v-if="texts.length > 1">
                <p class="label-sm">Text</p>
                <SelectInput name="preview-text" label="Text in the preview" :options="textOptions" @change="setText"></SelectInput>
            </div>
        </div>
        <SubDmd v-if="picture" class="display" :image="picture.plane" :isEnabled="true" :label="label"></SubDmd>
        <p v-if="picture" class="body-sm note">{{ note }}</p>
    </div>
</template>

<script>
import SelectInput from '../inputs/SelectInput.vue';
import SubDmd from '../../dmd/SubDmd.vue';
import store from "../../../stores/store.js";
import { useMainStore } from '../../../stores/mainStore.js';

const MainStore = useMainStore(store);

// Shows a text in one of the game's fonts. The ROM doesn't say which font
// the game uses for a text, so the user chooses it.
export default {
    name: 'TextPreview',
    components: {
        SelectInput,
        SubDmd
    },
    props: {
        // [{ name, text }], with the codes in the text (\xC5)
        texts: Array
    },
    data() {
        const fonts = MainStore.textFonts();
        return {
            fonts,
            font: fonts[0].table,
            name: ''
        }
    },
    computed: {
        fontOptions() {
            return this.fonts.map(({ table, height }) => ({ value: table, label: `Table ${table}, ${height} dots high`, selected: table === this.font }));
        },
        textOptions() {
            return this.texts.map(({ name }) => ({ value: name, label: name, selected: name === this.chosen.name }));
        },
        chosen() {
            return this.texts.find(({ name }) => name === this.name) ?? this.texts[0];
        },
        picture() {
            return this.chosen ? MainStore.textPicture(this.font, this.chosen.text) : null;
        },
        label() {
            return `${this.chosen.name === 'Text' ? 'The text' : `The text in ${this.chosen.name}`} in the font of table ${this.font}`;
        },
        note() {
            const { width, height, missing } = this.picture;
            const notes = [`${width} dots wide.`];
            if (width > 128 || height > 32) {
                notes[0] = `${width} dots wide and ${height} high: more than the display, which has 128 and 32.`;
            }
            if (missing.length > 0) {
                notes.push(`The font doesn't have ${missing.join(' ')} (a dotted box here).`);
            }
            notes.push('The ROM doesn\'t say which font the game uses. Values (%) are filled in by the game.');
            return notes.join(' ');
        }
    },
    methods: {
        setFont({ value }) {
            this.font = Number(value);
        },
        setText({ value }) {
            this.name = value;
        }
    }
}
</script>

<style scoped>
.preview {
    margin-top: var(--space-md);
}
.controls {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-md);
    margin-bottom: var(--space-sm);
}
.control {
    width: 24rem;
}
.display {
    max-width: 51.2rem;
}
.note {
    color: var(--grey8);
    margin-top: var(--space-xs);
}
</style>
