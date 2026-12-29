// What the app keeps in the browser (idb.js), and whether that works. The
// storage can be full, or turned off, and then the user has to know: the work
// is gone when the page is closed.
import { computed, reactive } from 'vue';
import { get, set as write } from './idb.js';

// The keys whose last value couldn't be saved
const failed = reactive(new Set());
export const hasStorageProblem = computed(() => failed.size > 0);

let lastSaved = Promise.resolve();

async function save(key, value) {
    try {
        await write(key, value);
        failed.delete(key);
    } catch (error) {
        console.warn(`${key} could not be saved in the browser. ${error.message}`);
        failed.add(key);
    }
}

function set(key, value) {
    lastSaved = Promise.all([lastSaved, save(key, value)]);
}

// Resolves when everything so far is saved, or has failed
const allSaved = () => lastSaved;

export { allSaved, get, set };
