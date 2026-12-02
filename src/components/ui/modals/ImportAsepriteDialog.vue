<template>
    <BaseModal :show="show" labelledBy="import-aseprite-title" @close="cancel">
        <ModalHeader
            :stepBtns="false"
            :closeBtn="true"
            :title="fileName || 'Import Aseprite file'"
            titleId="import-aseprite-title"
            @close="cancel">
        </ModalHeader>
        <div class="modal-body" v-if="show">
            <template v-if="startShown">
                <div class="start">
                    <label for="import-aseprite-start" class="label-md">Import to image</label>
                    <input id="import-aseprite-start" class="start-input body-sm" type="number" min="0" :max="maxStart" step="1"
                        v-model.number="start" :disabled="busy !== ''" aria-describedby="import-aseprite-where"
                        @change="changeStart" @keydown.enter.prevent="changeStart">
                </div>
                <p id="import-aseprite-where" class="body-sm where">{{ whereText }}</p>
            </template>
            <div v-if="busy" class="busy">
                <p id="import-aseprite-busy" class="body-sm" role="status">{{ busy }}</p>
            </div>
            <p v-else-if="error" class="body-sm error" role="alert">{{ error }}</p>
            <template v-else-if="report">
                <p v-if="report.otherRom" class="body-sm warning" role="alert"><strong>This file was exported from another ROM<template v-if="report.romName"> ({{ report.romName }})</template>,</strong> or another version of this one. The images are found by their numbers, which may not be the same images here. Look through the result before you save the ROM.</p>
                <h3 class="label-md heading">What the import does</h3>
                <ul class="body-sm summary">
                    <li v-if="report.inPlace > 0">{{ count(report.inPlace, `${noun} gets`, `${nouns} get`) }} new pixels in the place {{ report.inPlace == 1 ? 'it has' : 'they have' }}.</li>
                    <li v-if="report.moved > 0">{{ count(report.moved, `${noun} is`, `${nouns} are`) }} written in free space, because {{ report.moved == 1 ? 'it' : 'they' }} didn't fit where {{ report.moved == 1 ? 'it is' : 'they are' }}, or {{ report.moved == 1 ? 'shares its place' : 'share their place' }} with {{ nouns }} that don't change: {{ spaceText }}.</li>
                    <li v-if="report.transparentOff > 0">{{ count(report.transparentOff, `${noun} has`, `${nouns} have`) }} transparent pixels, but {{ report.transparentOff == 1 ? 'it skips' : 'they skip' }} nothing in the ROM, so those pixels become off.</li>
                    <li v-if="report.partlyTransparent > 0">{{ count(report.partlyTransparent, 'group', 'groups') }} of 8 pixels in a row {{ report.partlyTransparent == 1 ? 'is' : 'are' }} only partly transparent. An image skips whole groups, so the transparent pixels in {{ report.partlyTransparent == 1 ? 'it' : 'them' }} become off.</li>
                    <li>{{ count(report.unchanged, `${noun} is`, `${nouns} are`) }} the same as now.</li>
                    <li v-if="report.changes.length == 0">There is nothing to import.</li>
                </ul>
                <template v-if="report.errors.length > 0">
                    <h3 class="label-md heading">{{ count(report.errors.length, 'problem', 'problems') }}: left out</h3>
                    <div class="errors" tabindex="0" role="region" aria-label="Left out">
                        <table class="error-table">
                            <thead>
                                <tr>
                                    <th scope="col" class="label-sm what">What</th>
                                    <th scope="col" class="label-sm">Why</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="(item, index) in shownErrors" :key="index">
                                    <td class="body-sm what">{{ item.what }}</td>
                                    <td class="body-sm">{{ item.msg }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                    <p v-if="report.errors.length > shownErrors.length" class="body-sm more">And {{ report.errors.length - shownErrors.length }} more.</p>
                </template>
                <p v-if="importError" class="body-sm error" role="alert">{{ importError }}</p>
            </template>
        </div>
        <ModalFooter>
            <div class="button-container">
                <StandardButton v-if="canImport" @click="doImport" size="small" type="primary" class="import-btn">Start import</StandardButton>
                <StandardButton @click="cancel" size="small">Cancel</StandardButton>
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
import { toHex } from '../../../helpers/formatting.js';

const MainStore = useMainStore(store);

const count = (number, one, many) => `${number} ${number == 1 ? one : many}`;

// The problems shown in the list; the rest are counted
const errorsShown = 100;

// Lets the next frame be drawn, so that "Reading the file" shows before
// the work starts
const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 20));

// Imports an Aseprite file from the export (phase F.3). It first shows what
// the import would do, and nothing changes until Start import is pressed.
// The import is one change, so one Undo takes it back.
export default {
    name: 'ImportAsepriteDialog',
    components: {
        BaseModal,
        ModalHeader,
        ModalFooter,
        StandardButton
    },
    props: {
        // The chosen file (a File), or null when the window is closed
        file: Object
    },
    emits: ['close'],
    data() {
        return {
            busy: '',
            error: '',
            importError: '',
            report: null,
            // The image the first frame goes to (full frame files)
            start: 0,
            // The full frame file's own number for it, or null
            fileStart: null,
            // What the last check had: the kind of file and its frames
            known: null
        }
    },
    computed: {
        show() {
            return this.file != null;
        },
        fileName() {
            return this.file?.name ?? '';
        },
        noun() {
            return this.report?.kind === 'font' ? 'glyph' : 'image';
        },
        nouns() {
            return `${this.noun}s`;
        },
        canImport() {
            return !this.busy && !this.error && this.report !== null && this.report.changes.length > 0;
        },
        // The number can be chosen once a full frame file has been read
        startShown() {
            return this.known?.kind === 'fullFrame';
        },
        maxStart() {
            return Math.max(0, (this.known?.imageCount ?? 1) - 1);
        },
        // Which images the frames go to
        whereText() {
            const known = this.known;
            if (!known) {
                return '';
            }
            const step = known.shades === 4 ? 2 : 1;
            const last = known.start + known.frames * step - 1;
            const images = known.frames * step == 1 ? `image ${known.start}` : `images ${known.start} to ${last}`;
            if (known.fileStart === null) {
                return `The file has no image numbers from WPC Edit, so choose where the first frame goes. The ${count(known.frames, 'frame goes', 'frames go')} to ${images}${step == 2 ? ', each frame to an image and the blend image after it' : ''}.`;
            }
            if (known.start === known.fileStart) {
                return `Each frame goes to the image it was exported from (${images}). Choose another number to put the frames on other images, one after the other.`;
            }
            return `The ${count(known.frames, 'frame goes', 'frames go')} to ${images}, one after the other${step == 2 ? ', each frame to an image and the blend image after it' : ''}. The file was exported from image ${known.fileStart}.`;
        },
        shownErrors() {
            return this.report.errors.slice(0, errorsShown);
        },
        spaceText() {
            return this.report.pages.map(({ page, bytes }) => `${bytes} bytes in page ${toHex(page, 2)}`).join(', ');
        }
    },
    watch: {
        file: {
            immediate: true,
            handler(file) {
                if (file) {
                    this.check(file);
                }
            }
        }
    },
    methods: {
        count,
        changeStart() {
            const start = Math.min(Math.max(0, Math.trunc(Number(this.start) || 0)), this.maxStart);
            this.start = start;
            if (this.busy || !this.known || start === this.known.start) {
                return;
            }
            this.check(this.file, start);
        },
        async check(file, start = null) {
            if (start === null) {
                this.known = null;
            }
            this.report = null;
            this.error = '';
            this.importError = '';
            this.busy = 'Reading the file…';
            await nextFrame();
            let report;
            try {
                report = await MainStore.prepareAsepriteImport(new Uint8Array(await file.arrayBuffer()), { start });
            } catch (error) {
                report = { error: `The file could not be checked: ${error.message}` };
            }
            if (file !== this.file) {
                return; // the window was closed, or another file chosen
            }
            this.busy = '';
            if (report.error) {
                this.error = report.error;
                return;
            }
            this.report = report;
            if (report.kind === 'fullFrame') {
                this.known = { kind: report.kind, start: report.start, fileStart: report.fileStart, frames: report.frames, shades: report.shades, imageCount: report.imageCount };
                this.start = report.start;
            } else {
                this.known = null;
            }
        },
        async doImport() {
            this.busy = 'Importing…';
            await nextFrame();
            let result;
            try {
                result = await MainStore.importChanges(this.report);
            } catch (error) {
                result = { error: true, msg: error.message };
            }
            this.busy = '';
            if (result.error) {
                this.importError = result.msg;
                return;
            }
            this.$emit('close');
        },
        cancel() {
            if (this.busy === 'Importing…') {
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
    max-width: 96rem;
}
.heading {
    margin: var(--space-lg) 0 var(--space-sm);
}
.heading:first-child,
.warning + .heading {
    margin-top: var(--space-sm);
}
.summary {
    margin: 0;
    padding-left: 2rem;
    color: var(--grey10);
}
.summary li {
    margin-bottom: var(--space-sm);
}
.warning {
    color: var(--grey10);
    border-left: 3px solid var(--accent);
    padding-left: var(--space-sm);
    margin: var(--space-sm) 0 var(--space-md);
}
.errors {
    max-height: 32rem;
    overflow: auto;
}
.errors:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
}
.busy {
    margin-top: var(--space-sm);
}
.start label {
    margin: 0;
}
.start {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    margin-top: var(--space-sm);
}
.start-input {
    /* As NumeralInput (the range field), small */
    font-family: inherit;
    width: 8rem;
    height: 3.2rem;
    font-size: var(--text-sm);
    font-weight: 700;
    padding: 0 var(--space-sm);
    color: var(--grey9);
    background: var(--grey5);
    box-sizing: border-box;
    border: 1px solid var(--grey8);
    border-radius: var(--radius-xs);
    text-align: center;
}
.start-input:hover {
    background: var(--grey4);
}
.start-input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
}
.where {
    color: var(--grey10);
    margin: var(--space-xs) 0 var(--space-sm);
}
/* Like the tables in the Strings view. What on one line; the reason
   takes the room that is left. */
.error-table {
    width: 100%;
    border-collapse: collapse;
}
.error-table th {
    text-align: left;
    font-weight: 700;
    color: var(--grey8);
    padding: var(--space-xs) var(--space-sm);
    border-bottom: 1px solid var(--grey7);
}
.error-table td {
    padding: var(--space-sm);
    border-bottom: 1px solid var(--grey4);
    vertical-align: top;
    color: var(--grey10);
}
.error-table .what {
    width: 1%;
    white-space: nowrap;
}
.more {
    color: var(--grey8);
    margin-top: var(--space-xs);
}
.error {
    color: var(--accent);
    font-weight: 700;
    margin-top: var(--space-sm);
}
.button-container {
    display: flex;
    flex-direction: row;
    justify-content: flex-start;
}
.import-btn {
    margin-right: var(--space-md);
}
</style>
