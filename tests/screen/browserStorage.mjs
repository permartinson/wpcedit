// Reads and writes what the app keeps in IndexedDB (src/stores/idb.js)
const run = (page, mode, key, value) => page.evaluate(({ mode, key, value }) => new Promise((resolve, reject) => {
  const opening = indexedDB.open('wpcEdit', 1);
  opening.onerror = () => reject(opening.error);
  opening.onsuccess = () => {
    const db = opening.result;
    const values = db.transaction('keyval', mode).objectStore('keyval');
    const request = mode === 'readonly' ? values.get(key) : values.put(value, key);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      db.close();
      resolve(mode === 'readonly' ? request.result : null);
    };
  };
}), { mode, key, value });

export const readSaved = (page, key) => run(page, 'readonly', key);
export const writeSaved = (page, key, value) => run(page, 'readwrite', key, value);
