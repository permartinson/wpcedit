// Plays one sound at a time. `playing` is the key that the sound was started
// with, or null, and can be used in templates.
import { reactive } from 'vue';

export function createSoundPlayer() {
    let audio = null;
    let url = null;

    const player = reactive({
        playing: null,
        // `wav` is a WAV file as a Uint8Array
        async play(key, wav) {
            player.stop();
            url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
            const started = new Audio(url);
            audio = started;
            player.playing = key;
            const ended = () => {
                if (audio === started) {
                    player.stop();
                }
            };
            started.addEventListener('ended', ended);
            try {
                await started.play();
            } catch (error) {
                ended();
                // It is also thrown when another sound is started at once
                if (error.name !== 'AbortError') {
                    throw error;
                }
            }
        },
        stop() {
            audio?.pause();
            audio = null;
            if (url) {
                URL.revokeObjectURL(url);
            }
            url = null;
            player.playing = null;
        },
    });
    return player;
}
