// Encodes sounds without stopping the page, since it can take many seconds.
// See helpers/soundEncoder.js.
import { DCSExplorer } from 'dcsexplorer';

let rom = null;

self.onmessage = ({ data }) => {
    if (data.files) {
        rom = DCSExplorer.load(data.files);
        return;
    }
    const { index, samples, options } = data;
    try {
        const { bytes, highCut, samples: result, address, level } = rom.sounds.encode(index, samples, options);
        self.postMessage({ sound: { bytes, highCut, samples: result, address, level } });
    } catch (error) {
        self.postMessage({ error: error.message });
    }
};
