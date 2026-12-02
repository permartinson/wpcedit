// The line under the display of the image windows: where the image is,
// its encoding (full frames) and how many bytes it takes, and the same
// before the changes if they have changed it. `info` is
// MainStore.imageInfo(): { now, before }.
import { toHex } from './formatting.js';

function describe({ address, size, encoding }) {
    const parts = [];
    if (encoding !== null && encoding !== undefined) {
        parts.push(`encoding ${toHex(encoding)}`);
    }
    parts.push(`${size} ${size == 1 ? 'byte' : 'bytes'} at ${toHex(address, 6)}`);
    return parts.join(', ');
}

export function imageInfoText({ now, before }) {
    if (!now) {
        return '';
    }
    const text = describe(now);
    const same = before && before.address === now.address && before.size === now.size && before.encoding === now.encoding;
    if (!before || same) {
        return text.charAt(0).toUpperCase() + text.slice(1) + '.';
    }
    return `Now ${text}. Before the changes: ${describe(before)}.`;
}
