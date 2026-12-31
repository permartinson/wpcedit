// Runs the methods of readOlderSounds() in olderSounds.js in a worker, one at
// a time. `files` are the sound ROMs, as Uint8Arrays, and `changes` the changes
// to them, as in olderChanges.js.
import { SAMPLE_RATE } from 'pin2151explorer';

export function createOlderSounds(files, changes = []) {
    let worker = null;
    let lastId = 0;
    // The question that has no answer yet: { id, isShort, resolve, reject }
    let waiting = null;
    // What is played a little at a time, from stream()
    let stream = null;

    const start = () => {
        worker = new Worker(new URL('../workers/olderSounds.js', import.meta.url), { type: 'module' });
        worker.postMessage({ files, changes });
        worker.onmessage = ({ data }) => {
            // An answer that nobody waits for any longer
            if (data.id !== waiting?.id) {
                return;
            }
            const { resolve, reject } = waiting;
            waiting = null;
            if (data.error) {
                reject(new Error(data.error));
            } else {
                resolve(data.result);
            }
        };
        worker.onerror = (event) => {
            const failed = waiting;
            waiting = null;
            stream = null;
            terminate();
            failed?.reject(new Error(event.message || 'The worker could not start.'));
        };
    };
    const terminate = () => {
        worker?.terminate();
        worker = null;
    };
    const send = (message) => {
        if (!worker) {
            start();
        }
        worker.postMessage(message);
    };
    // `isShort` is for a question that can be left to finish
    const ask = (question, isShort) => new Promise((resolve, reject) => {
        lastId++;
        waiting = { id: lastId, isShort, resolve, reject };
        send({ ...question, id: lastId });
    });

    return {
        // Resolves to what the method returns, or to undefined if it was
        // stopped. What is running already is stopped.
        run(method, ...args) {
            this.stop();
            return ask({ method, args }, false);
        },
        // For a method that gives samples a little at a time. Returns a source
        // for playWhileMade() in soundPlayer.js.
        stream(method, ...args) {
            this.stop();
            const opened = { method, args };
            stream = opened;
            send({ open: opened });
            return {
                sampleRate: SAMPLE_RATE,
                next: async () => (stream === opened ? ask({ next: true }, true) : undefined),
                close: () => {
                    if (stream === opened) {
                        this.stop();
                    }
                },
            };
        },
        // Makes other changes, for what is run from now on
        setChanges(wanted) {
            changes = wanted;
            worker?.postMessage({ changes });
        },
        // Stops at once. A worker can't be interrupted, so it is replaced,
        // unless it is soon ready anyway.
        stop() {
            const stopped = waiting;
            waiting = null;
            if (stopped && !stopped.isShort) {
                terminate();
            } else if (stream) {
                worker?.postMessage({ close: true });
            }
            stream = null;
            stopped?.resolve(undefined);
        },
        close() {
            this.stop();
            terminate();
        },
    };
}
