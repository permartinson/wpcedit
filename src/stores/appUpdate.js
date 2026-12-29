// New versions of the app. The service worker (registerServiceWorker.js) fetches
// a new version while the old one is used, and the new one waits until the user
// wants to change.
import { ref } from 'vue';
import { allSaved } from './cache.js';

export const hasNewVersion = ref(false);

let waiting = null;
let isUpdating = false;

const reload = () => window.location.reload();

// Call when a new version has been fetched
export function newVersionIsReady(registration) {
    waiting = registration.waiting;
    hasNewVersion.value = true;
}

// Call when another version has taken over: this page asked for it, or another
// tab did. Then this page is still the old version until it is loaded again.
export function versionHasChanged() {
    if (isUpdating) {
        reload();
        return;
    }
    waiting = null;
    hasNewVersion.value = true;
}

// The page is loaded again, and the ROM and the changes are opened from the browser
export async function useNewVersion() {
    await allSaved();
    if (!waiting) {
        reload();
        return;
    }
    isUpdating = true;
    waiting.postMessage({ type: 'SKIP_WAITING' });
}
