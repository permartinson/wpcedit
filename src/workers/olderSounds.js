// Reads and plays the sounds of games from before DCS without stopping the
// page. See helpers/olderSoundsWorker.js.
import { readOlderSounds } from '../helpers/olderSounds.js';

let sounds = null;
// What was asked for last. The next waits for it, because some of it changes
// the sounds for a while.
let last = Promise.resolve();

self.onmessage = ({ data }) => {
    last = last.then(() => run(data));
};

async function run(data) {
    try {
        if (data.files) {
            sounds = readOlderSounds(data.files, data.changes);
            return;
        }
        if (data.changes) {
            sounds.setChanges(data.changes);
            return;
        }
        const result = await sounds[data.method](...data.args);
        self.postMessage({ result });
    } catch (error) {
        self.postMessage({ error: error.message });
    }
}
