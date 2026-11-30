<template>
    <BaseModal :show="show" labelledBy="import-strings-title" @close="cancel">
        <ModalHeader
            :stepBtns="false"
            :closeBtn="true"
            :title="fileName || 'Import strings'"
            titleId="import-strings-title"
            @close="cancel">
        </ModalHeader>
        <div class="modal-body" v-if="show">
            <div v-if="busy" class="busy">
                <p id="import-busy" class="body-sm" role="status">{{ busy }}</p>
                <div class="progress" role="progressbar" aria-labelledby="import-busy" aria-valuemin="0" :aria-valuemax="progress.total || 1" :aria-valuenow="progress.done">
                    <div class="progress-fill" :style="{ width: `${progress.total ? 100 * progress.done / progress.total : 0}%` }"></div>
                </div>
                <p class="label-sm progress-text">{{ progress.total ? `${progress.done} of ${progress.total} ${progress.what}` : '' }}&nbsp;</p>
            </div>
            <p v-else-if="error" class="body-sm error" role="alert">{{ error }}</p>
            <template v-else-if="report">
                <p v-if="report.otherRom" class="body-sm warning" role="alert"><strong>This file was exported from another ROM,</strong> or another version of this one. The strings are found by their place in the tables, which may not be the same here. Look through the result before you save the ROM.</p>
                <h3 class="label-md heading">What the import does</h3>
                <ul class="body-sm summary">
                    <li v-if="report.inPlace > 0">{{ count(report.inPlace, 'string gets', 'strings get') }} a new text in the place {{ report.inPlace == 1 ? 'it has' : 'they have' }}.</li>
                    <li v-if="report.moved > 0">{{ count(report.moved, 'string gets', 'strings get') }} a longer text, or a text of {{ report.moved == 1 ? 'its' : 'their' }} own, written in free space: {{ spaceText }}.</li>
                    <li v-if="report.split > 0">{{ count(report.split, 'text is', 'texts are') }} shared by several strings that get different texts. The strings that change get the new text in free space, and the others keep the text they have.</li>
                    <li v-if="report.upperCased > 0">{{ count(report.upperCased, 'text was', 'texts were') }} changed to upper case, like the strings they replace.</li>
                    <li>{{ count(report.unchanged, 'string is', 'strings are') }} the same as now.</li>
                    <li v-if="report.changes.length == 0">There is nothing to import.</li>
                </ul>
                <template v-if="report.errors.length > 0">
                    <h3 class="label-md heading">{{ count(report.errors.length, 'string is', 'strings are') }} left out</h3>
                    <div class="errors" tabindex="0" role="region" aria-label="Strings left out">
                        <table class="string-table">
                            <thead>
                                <tr>
                                    <th scope="col" class="label-sm key">Key</th>
                                    <th scope="col" class="label-sm text">Text in the file</th>
                                    <th scope="col" class="label-sm">Why</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="(item, index) in shownErrors" :key="index">
                                    <td class="body-sm mono key">{{ item.key }}</td>
                                    <td class="body-sm mono text">{{ item.text }}</td>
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

// The errors shown in the list; the rest are counted
const errorsShown = 100;

// Lets the next frame be drawn, so that "Reading the file" shows before
// the work starts
const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 20));

// Imports the strings of a JSON file (as "Export all as JSON" writes it).
// It first shows what the import would do, and nothing changes until
// Import is pressed. The import is one change, so one Undo takes it back.
export default {
    name: 'ImportStringsDialog',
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
            // How far the check or the import has come
            progress: { done: 0, total: 0, what: '' }
        }
    },
    computed: {
        show() {
            return this.file != null;
        },
        fileName() {
            return this.file?.name ?? '';
        },
        canImport() {
            return !this.busy && !this.error && this.report !== null && this.report.changes.length > 0;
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
        count(number, one, many) {
            return `${number} ${number == 1 ? one : many}`;
        },
        setProgress(done, total, what = '') {
            this.progress = { done, total, what };
        },
        async check(file) {
            this.report = null;
            this.error = '';
            this.importError = '';
            this.progress = { done: 0, total: 0, what: '' };
            this.busy = 'Reading the file…';
            await nextFrame();
            let json;
            try {
                json = JSON.parse(await file.text());
            } catch {
                this.busy = '';
                this.error = 'The file could not be read as JSON.';
                return;
            }
            this.busy = 'Checking what the import will do…';
            let report;
            try {
                report = await MainStore.prepareImport(json, this.setProgress);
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
        },
        async doImport() {
            this.progress = { done: 0, total: 0, what: '' };
            this.busy = 'Importing…';
            await nextFrame();
            let result;
            try {
                result = await MainStore.importStrings(this.report, this.setProgress);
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
.mono {
    font-family: ui-monospace, Menlo, Consolas, monospace;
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
.progress {
    height: 3rem;
    margin-top: var(--space-sm);
    background: var(--grey3);
    border-radius: var(--radius-xs);
    overflow: hidden;
}
.progress-fill {
    height: 100%;
    background: var(--accent);
    transition: width 0.2s;
}
@media (prefers-reduced-motion: reduce) {
    .progress-fill {
        transition: none;
    }
}
.progress-text {
    margin-top: var(--space-xs);
    color: var(--grey9);
}
/* Like the tables in the Strings view. Key and text on one line each;
   the reason takes the room that is left. */
.string-table {
    width: 100%;
    border-collapse: collapse;
}
.string-table th {
    text-align: left;
    font-weight: 700;
    color: var(--grey8);
    padding: var(--space-xs) var(--space-sm);
    border-bottom: 1px solid var(--grey7);
}
.string-table td {
    padding: var(--space-sm);
    border-bottom: 1px solid var(--grey4);
    vertical-align: top;
    color: var(--grey10);
}
.string-table .key,
.string-table .text {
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
