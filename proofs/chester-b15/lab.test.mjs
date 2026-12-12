import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { lab } from './serve.mjs';
import { wire } from './worker.mjs';
import { PREFIX } from './proof.mjs';

test('real loopback launcher and manifest are no-store; no static model, shell or edit endpoint', async t => {
  const server = lab().listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const root = 'http://127.0.0.1:' + server.address().port + '/b15-proof/';
  const launch = await fetch(root);
  assert.equal(launch.headers.get('Cache-Control'), 'no-store');
  assert.match(await launch.text(), /demo.start/);
  const manifest = await (await fetch(root + 'manifest.webmanifest')).json();
  assert.equal(manifest.scope, './');
  assert.equal(manifest.start_url, './shell');
  for (const item of ['worker.mjs', 'proof.mjs', 'storage.mjs', 'shell.mjs']) {
    const response = await fetch(root + item);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
  }
  for (const item of ['shell', 'fixture', 'edit']) assert.equal((await fetch(root + item)).status, 404);
  assert.equal((await fetch(root, { method: 'POST' })).status, 404);
});

// Small controlled event stand-ins, not a browser. Exercise the actual worker,
// cache adapter, and transaction callbacks rather than just the policy.
function fakeBrowser() {
  const root = 'http://127.0.0.1:38415/b15-proof/';
  const events = {}, notifications = [];
  const stores = new Map([['other-db', 'preserved']]);
  const caches = new Map([['unrelated-cache', 'preserved']]);
  const scope = {
    registration: { scope: root },
    navigator: { onLine: true, locks: { request: (_, fn) => fn() } },
    addEventListener: (name, handler) => { events[name] = handler; },
    clients: { matchAll: async () => [root, root + 'shell'].map(url =>
      ({ url, postMessage: msg => notifications.push([url, msg]) })) },
    caches: {
      keys: async () => [...caches.keys()],
      has: async key => caches.has(key),
      delete: async key => caches.delete(key),
      async open(key) {
        if (!caches.has(key)) caches.set(key, new Map());
        const entries = caches.get(key);
        return {
          put: async (url, response) => entries.set(url, await response.text()),
          match: async url => entries.has(url) ? new Response(entries.get(url)) : undefined,
        };
      },
    },
    indexedDB: {
      databases: async () => [...stores.keys()].map(name => ({ name })),
      deleteDatabase(name) {
        const req = {};
        queueMicrotask(() => { stores.delete(name); req.onsuccess(); });
        return req;
      },
      open(name) {
        const req = { result: {
          close() {},
          createObjectStore() { stores.set(name, new Map()); },
          transaction() {
            const tx = { objectStore: () => ({
              get: key => ({ result: structuredClone(stores.get(name).get(key)) }),
              put: (value, key) => { stores.get(name).set(key, structuredClone(value)); return {}; },
              clear: () => { stores.get(name).clear(); return {}; },
            }) };
            queueMicrotask(() => tx.oncomplete());
            return tx;
          },
        } };
        queueMicrotask(() => {
          if (!stores.has(name)) req.onupgradeneeded();
          req.onsuccess();
        });
        return req;
      },
    },
  };
  wire(scope);
  function navigate(suffix = 'shell') {
    let result;
    events.fetch({
      request: { method: 'GET', mode: 'navigate', url: root + suffix },
      respondWith: promise => { result = promise; },
    });
    return result;
  }
  async function send(data, path = 'shell') {
    let result, done;
    events.message({
      data, source: { url: root + path }, ports: [{ postMessage: msg => { result = msg; } }],
      waitUntil: promise => { done = promise; },
    });
    await done;
    return result;
  }
  function checkClean() {
    assert.deepEqual([...stores], [['other-db', 'preserved']]);
    assert.deepEqual([...caches], [['unrelated-cache', 'preserved']]);
  }
  return { scope, send, stores, caches, root, navigate, notifications, checkClean };
}

test('controlled worker: signed-out shell refused; unrelated requests left alone', async () => {
  const b = fakeBrowser();
  assert.equal((await b.navigate()).status, 403);
  for (const name of ['', 'fixture', 'other', 'shell?copy']) assert.equal(b.navigate(name), undefined);
  assert.equal((await b.send('start')).ok, false);
  b.scope.navigator.onLine = false;
  assert.equal((await b.send('start', '')).ok, false);
  b.checkClean();
});

test('controlled worker: offline shell, edit, update, sign-out across tabs, no reopening', async () => {
  const b = fakeBrowser();
  const open = await b.send('start', '');
  assert.equal(open.widthMm, 600);
  assert.equal('shell' in open, false);
  b.scope.navigator.onLine = false;
  const page = await b.navigate();
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Offline · edits stay here/);
  assert.deepEqual([...b.caches.get(PREFIX + '1').keys()], [b.root + 'shell', b.root + 'fixture']);
  assert.equal((await b.send('edit')).localOnly, 1);
  assert.deepEqual(b.stores.get(PREFIX + 'local').get(1).edits, [10]);
  assert.equal((await b.send('offer')).updateAvailable, true);
  assert.equal((await b.send('update')).version, 2);
  assert.equal(b.caches.has(PREFIX + '1'), false);
  assert.equal((await b.send('open')).widthMm, 610);
  await b.send('stop');
  b.checkClean();
  assert.deepEqual(b.notifications, [[b.root, 'closed'], [b.root + 'shell', 'closed']]);
  assert.equal((await b.navigate()).status, 403);
  assert.equal((await b.send('open')).ok, false);
  assert.equal((await b.send('edit')).ok, false);
  b.checkClean();
});

test('readout: offline banner, local edit, version prompt and immediate cross-tab lock', async () => {
  const { runInNewContext } = await import('node:vm');
  const b = fakeBrowser();
  await b.send('start', '');
  const html = await (await b.navigate()).text();
  const script = html.match(/<script type="module">([\s\S]+)<\/script>/)[1];
  const fields = { state: {}, network: {} };
  const window = {}, ui = {};
  const active = { async postMessage(action, [port]) { port.postMessage(await b.send(action)); } };
  const navigator = { onLine: false, serviceWorker: {
    ready: Promise.resolve({ active }),
    addEventListener(type, fn) { ui[type] = fn; },
  } };
  const document = {
    getElementById: id => fields[id],
    addEventListener(type, fn) { ui[type] = fn; },
  };
  await runInNewContext(script, {
    document, navigator, window, addEventListener: () => {}, MessageChannel,
    setTimeout: (...args) => setTimeout(...args).unref(), clearTimeout,
  });
  assert.match(fields.network.textContent, /Offline/);
  assert.match(fields.state.textContent, /600 mm/);
  await window.demo.edit();
  assert.match(fields.state.textContent, /610 mm/);
  await window.demo.offer();
  assert.match(fields.state.textContent, /Update available/);
  await b.send('stop', '');
  ui.message({ data: b.notifications.at(-1)[1] });
  assert.equal(fields.state.textContent, 'Locked');
  await ui.visibilitychange();
  assert.equal(fields.state.textContent, 'Locked');
  b.checkClean();
});
