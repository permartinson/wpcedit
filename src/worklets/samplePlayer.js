// Plays samples that come a little at a time, without gaps between them. Runs
// where the browser makes the sound, so that a busy page isn't heard. See
// helpers/soundPlayer.js.

// It waits for this many seconds before it starts, and if the samples run out
const startAfter = 0.4;
// From 16 bits to the numbers from -1 to 1 that the browser wants
const scale = 1 / 0x8000;

class SamplePlayer extends AudioWorkletProcessor {
    constructor() {
        super();
        this.chunks = [];
        // The next sample in the first chunk
        this.position = 0;
        this.samplesLeft = 0;
        this.hasAll = false;
        this.isPlaying = false;
        // Gets each chunk as an Int16Array, and then null
        this.port.onmessage = ({ data }) => {
            if (data) {
                this.chunks.push(data);
                this.samplesLeft += data.length;
            } else {
                this.hasAll = true;
            }
        };
    }

    process(inputs, [[output]]) {
        if (this.hasAll || this.samplesLeft >= startAfter * sampleRate) {
            this.isPlaying = true;
        }
        for (let i = 0; this.isPlaying && i < output.length; i++) {
            output[i] = this.next() * scale;
        }
        const isOver = this.hasAll && this.samplesLeft === 0;
        if (isOver) {
            this.port.postMessage('ended');
        }
        return !isOver;
    }

    next() {
        if (this.samplesLeft === 0) {
            this.isPlaying = false;
            return 0;
        }
        const [chunk] = this.chunks;
        const sample = chunk[this.position++];
        this.samplesLeft--;
        if (this.position === chunk.length) {
            this.chunks.shift();
            this.position = 0;
            this.port.postMessage('played');
        }
        return sample;
    }
}

registerProcessor('sample-player', SamplePlayer);
