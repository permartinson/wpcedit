// Runs the methods of readOlderSounds() in olderSounds.js in a worker, one at
// a time. `files` are the sound ROMs, as Uint8Arrays, and `changes` the changes
// to them, as in olderChanges.js.
export function createOlderSounds(files, changes = []) {
    let worker = null;
    let cancel = null;

    const start = () => {
        worker = new Worker(new URL('../workers/olderSounds.js', import.meta.url), { type: 'module' });
        worker.postMessage({ files, changes });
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
        // Makes other changes, for what is run from now on
        setChanges(wanted) {
            changes = wanted;
            worker?.postMessage({ changes });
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
