// Plays one sound at a time. `playing` is the key that the sound was started
// with, or null, and can be used in templates.
import { reactive } from 'vue';
import { playStream } from './soundStream.js';

export function createSoundPlayer() {
    // Stops what is playing, or on its way to
    let stopCurrent = null;

    const player = reactive({
        playing: null,
        // `wav` is a WAV file as a Uint8Array
        async play(key, wav) {
            player.stop();
            const url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
            const audio = new Audio(url);
            const stopThis = () => {
                audio.pause();
                URL.revokeObjectURL(url);
            };
            stopCurrent = stopThis;
            player.playing = key;
            const ended = () => {
                if (stopCurrent === stopThis) {
                    player.stop();
                }
            };
            audio.addEventListener('ended', ended);
            try {
                await audio.play();
            } catch (error) {
                ended();
                // It is also thrown when another sound is started at once
                if (error.name !== 'AbortError') {
                    throw error;
                }
            }
        },
        // Plays a sound while it is made. `source` is as in soundStream.js.
        // Resolves to true when there is something to hear, to false if there is
        // nothing, and to undefined if it was stopped before that. `onError`
        // gets what fails later: then it has stopped.
        async playWhileMade(key, source, onError) {
            player.stop();
            const stream = playStream(source, {
                onEnd: () => player.stop(),
                onError: (error) => {
                    player.stop();
                    onError(error);
                },
            });
            stopCurrent = stream.stop;
            // Already now, so that it can be stopped with the same button
            player.playing = key;
            let isStarted = false;
            try {
                isStarted = await stream.started;
            } finally {
                if (!isStarted && stopCurrent === stream.stop) {
                    player.stop();
                }
            }
            return isStarted;
        },
        stop() {
            const stop = stopCurrent;
            stopCurrent = null;
            player.playing = null;
            stop?.();
        },
    });
    return player;
}
