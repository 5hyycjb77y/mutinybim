import { PREFIX } from './proof.mjs';

const DB = PREFIX + 'local';
const STORE = 'visit';
const RECORD = 1;

// One short transaction per connection. No tab holds a handle across sign-out.
function visit(factory, value, write) {
  return new Promise((resolve, reject) => {
    const opening = factory.open(DB, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      db.onversionchange = () => db.close();
      try {
        const tx = db.transaction(STORE, write ? 'readwrite' : 'readonly');
        const rows = tx.objectStore(STORE);
        const operation = !write ? rows.get(RECORD)
          : value ? rows.put(value, RECORD) : rows.clear();
        tx.oncomplete = () => { db.close(); resolve(operation.result); };
        tx.onabort = () => { db.close(); reject(tx.error || Error('Aborted')); };
      } catch (error) { db.close(); reject(error); }
    };
  });
}

export function browserIo(scope) {
  const { indexedDB, caches, clients } = scope;
  const root = scope.registration.scope;
  const dbExists = async () => (await indexedDB.databases()).some(db => db.name === DB);
  const url = key => root + key;
  return {
    now: Date.now,
    lock: fn => scope.navigator.locks.request(DB, fn),
    load: async () => await dbExists() ? visit(indexedDB, null, false) : undefined,
    save: value => visit(indexedDB, value, true),
    async drop() {
      if (!await dbExists()) return;
      // Invalidate the local switch and draft first, even if deletion is blocked.
      await visit(indexedDB, null, true);
      await new Promise((resolve, reject) => {
        const req = indexedDB.deleteDatabase(DB);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(Error('Pending removal'));
      });
    },
    keys: () => caches.keys(),
    remove: key => caches.delete(key),
    async put(key, { shell, model }) {
      const bucket = await caches.open(key);
      await bucket.put(url('shell'), new Response(shell));
      await bucket.put(url('fixture'), new Response(model));
    },
    async read(key) {
      if (!await caches.has(key)) return;
      const bucket = await caches.open(key);
      const html = await bucket.match(url('shell'));
      const box = await bucket.match(url('fixture'));
      if (html && box) return { shell: await html.text(), model: await box.text() };
    },
    async publish(message) {
      const tabs = await clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const tab of tabs) if (tab.url.startsWith(root)) tab.postMessage(message);
    },
  };
}
