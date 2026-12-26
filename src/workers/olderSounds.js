// Reads and plays the sounds of games from before DCS without stopping the
// page. See helpers/olderSoundsWorker.js.
import { readOlderSounds } from '../helpers/olderSounds.js';

let sounds = null;

self.onmessage = async ({ data }) => {
    try {
        if (data.files) {
            sounds = readOlderSounds(data.files);
            return;
        }
        const result = await sounds[data.method](...data.args);
        self.postMessage({ result });
    } catch (error) {
        self.postMessage({ error: error.message });
    }
};
