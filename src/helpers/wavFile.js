const headerSize = 44;
const pcm = 1;
const bytesPerSample = 2;

// A WAV file with one channel and 16 bits, from an Int16Array
export function wavFile(samples, sampleRate) {
    const file = new Uint8Array(headerSize + samples.length * bytesPerSample);
    const view = new DataView(file.buffer);
    const text = (position, letters) => [...letters].forEach((letter, i) => view.setUint8(position + i, letter.charCodeAt(0)));
    text(0, 'RIFF');
    view.setUint32(4, file.length - 8, true);
    text(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, pcm, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * bytesPerSample, true);
    view.setUint16(32, bytesPerSample, true);
    view.setUint16(34, 8 * bytesPerSample, true);
    text(36, 'data');
    view.setUint32(40, file.length - headerSize, true);
    samples.forEach((sample, i) => view.setInt16(headerSize + i * bytesPerSample, sample, true));
    return file;
}
