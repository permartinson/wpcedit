// Runs the methods of readOlderSounds() in olderSounds.js in a worker, one at
// a time. `files` are the sound ROMs, as Uint8Arrays.
export function createOlderSounds(files) {
    let worker = null;
    let cancel = null;

    const start = () => {
        worker = new Worker(new URL('../workers/olderSounds.js', import.meta.url), { type: 'module' });
        worker.postMessage({ files });
    };

    return {
        // Resolves to what the method returns, or to undefined if it was
        // stopped. What is running already is stopped.
        run(method, ...args) {
            this.stop();
            if (!worker) {
                start();
            }
            return new Promise((resolve, reject) => {
                cancel = () => resolve(undefined);
                worker.onmessage = ({ data }) => {
                    cancel = null;
                    if (data.error) {
                        reject(new Error(data.error));
                    } else {
                        resolve(data.result);
                    }
                };
                worker.onerror = (event) => {
                    this.stop();
                    reject(new Error(event.message || 'The worker could not start.'));
                };
                worker.postMessage({ method, args });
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
