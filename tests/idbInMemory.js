// Takes the place of src/stores/idb.js: the store caches the ROM in IndexedDB,
// and the tests keep it in memory instead.
const values = new Map();
export const get = async (key) => values.get(key);
export const set = async (key, value) => { values.set(key, value); };
