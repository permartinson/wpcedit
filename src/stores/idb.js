// Borrowed from https://javascript.plainenglish.io/vue-3-with-vuex-for-simple-caching-with-indexeddb-aec46e9df9de
import { openDB } from 'idb';
const dbPromise = openDB('wpcEdit', 1, {
    upgrade(db) {
        db.createObjectStore('keyval');
    },
});
// Each use of it tells about the error
dbPromise.catch(() => {});

async function get(key) {
    return (await dbPromise).get('keyval', key);
}

async function set(key, val) {
    return (await dbPromise).put('keyval', val, key);
}

export { get, set };
