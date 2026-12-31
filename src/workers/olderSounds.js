// Reads and plays the sounds of games from before DCS without stopping the
// page. See helpers/olderSoundsWorker.js.
import { readOlderSounds } from '../helpers/olderSounds.js';

let sounds = null;
// The samples that are asked for a little at a time, or null
let chunks = null;
// What was asked for last. The next waits for it, because some of it changes
// the sounds for a while.
let last = Promise.resolve();

self.onmessage = ({ data }) => {
    last = last.then(() => run(data));
};

async function run({ id, files, changes, open, next, method, args }) {
    try {
        if (next) {
            const samples = chunks?.next().value ?? null;
            self.postMessage({ id, result: samples }, samples ? [samples.buffer] : []);
            return;
        }
        // Anything else ends them, and what they have changed is put back
        chunks?.return();
        chunks = null;
        if (files) {
            sounds = readOlderSounds(files, changes);
        } else if (changes) {
            sounds.setChanges(changes);
        } else if (open) {
            chunks = sounds[open.method](...open.args);
        } else if (method) {
            self.postMessage({ id, result: await sounds[method](...args) });
        }
    } catch (error) {
        self.postMessage({ id, error: error.message });
    }
}
