// Encodes one sound at a time in a worker. `files` are the sound ROMs as they
// were loaded, as Uint8Arrays.
import { EncodedSound } from 'dcsexplorer';

export function createSoundEncoder(files) {
    let worker = null;
    let cancel = null;

    const start = () => {
        worker = new Worker(new URL('../workers/soundEncoder.js', import.meta.url), { type: 'module' });
        worker.postMessage({ files });
    };

    return {
        // Resolves to an EncodedSound, or to null if it was stopped. Rejects
        // with a text for the user if the sound can't be encoded.
        encode(index, samples, options) {
            this.stop();
            if (!worker) {
                start();
            }
            return new Promise((resolve, reject) => {
                cancel = () => resolve(null);
                worker.onmessage = ({ data }) => {
                    cancel = null;
                    if (data.error) {
                        reject(new Error(data.error));
                    } else {
                        resolve(new EncodedSound(data.sound));
                    }
                };
                worker.onerror = (event) => {
                    this.stop();
                    reject(new Error(event.message || 'The encoder could not start.'));
                };
                worker.postMessage({ index, samples, options });
            });
        },
        // Stops at once. A worker can't be interrupted, so it is replaced.
        stop() {
            if (cancel) {
                worker.terminate();
                worker = null;
                cancel();
                cancel = null;
            }
        },
        close() {
            this.stop();
            worker?.terminate();
            worker = null;
        },
    };
}
