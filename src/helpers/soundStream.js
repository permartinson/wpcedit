// Plays a sound while it is made. It asks for a little at a time, so it starts
// long before everything is ready, and only the next seconds are in memory.
import workletUrl from '../worklets/samplePlayer.js?url&no-inline';

// How many chunks it asks for at first, and each time one has been played.
// More than one, so that it gets ahead, but few, because some are made without
// a worker and the page stops meanwhile.
const atFirst = 4;
const eachTime = 2;
// How many chunks can wait to be played. With a quarter of a second in each, a
// computer that is busy for some seconds isn't heard.
const mostWaiting = 40;

// `source` is { sampleRate, next, close }. next() gives the next samples as an
// Int16Array, or null after the last, or undefined if it was stopped. It can
// give a promise. close() is called when nothing more is needed. `onEnd` is
// called when all has been heard, and `onError` if something fails after the
// start. Returns { started, stop }: `started` resolves to true when there is
// something to hear, or to false if there is nothing.
export function playStream(source, { onEnd, onError }) {
    // Made at once, because browsers only allow sound right after a click
    const context = new AudioContext({ sampleRate: source.sampleRate });
    // It never starts if it is closed first, and then nothing is wrong
    context.resume().catch(() => {});
    let node = null;
    let isStopped = false;
    let isAsking = false;
    let wanted = atFirst;
    let waiting = 0;

    function stop() {
        if (!isStopped) {
            isStopped = true;
            source.close();
            context.close();
        }
    }

    // Something that was stopped can still fail, and nobody needs to know
    function fail(error) {
        if (!isStopped) {
            stop();
            onError(error);
        }
    }

    function send(chunk) {
        if (chunk) {
            waiting++;
            node.port.postMessage(chunk, [chunk.buffer]);
        } else {
            node.port.postMessage(null);
        }
    }

    async function askForMore() {
        if (isAsking) {
            return;
        }
        isAsking = true;
        while (wanted > 0 && waiting < mostWaiting) {
            wanted--;
            const chunk = await source.next();
            if (isStopped) {
                return;
            }
            send(chunk);
            if (!chunk) {
                return; // and it never asks again
            }
        }
        wanted = 0;
        isAsking = false;
    }

    function hear({ data }) {
        if (data === 'ended') {
            // The last samples are still on their way to the loudspeakers
            const delay = (context.baseLatency ?? 0) + (context.outputLatency ?? 0);
            setTimeout(() => {
                if (!isStopped) {
                    stop();
                    onEnd();
                }
            }, delay * 1000);
            return;
        }
        waiting--;
        wanted += eachTime;
        askForMore().catch(fail);
    }

    async function start() {
        try {
            const [chunk] = await Promise.all([source.next(), context.audioWorklet.addModule(workletUrl)]);
            if (isStopped) {
                return undefined;
            }
            if (!chunk) {
                stop();
                return false;
            }
            node = new AudioWorkletNode(context, 'sample-player', { numberOfInputs: 0, outputChannelCount: [1] });
            node.port.onmessage = hear;
            node.connect(context.destination);
            send(chunk);
            askForMore().catch(fail);
            return true;
        } catch (error) {
            if (isStopped) {
                return undefined;
            }
            stop();
            throw error;
        }
    }

    return { started: start(), stop };
}
