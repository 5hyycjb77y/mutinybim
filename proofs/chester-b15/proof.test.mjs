import test from 'node:test';
import assert from 'node:assert/strict';
import { createProof, TTL, PREFIX } from './proof.mjs';

// Independent memory adapters implement the same contract as the browser drivers.
// Two clients + a replacement worker share only the lock, clock, cache and fake DB.
function bench() {
  const buckets = new Map([['unrelated', 'leave me alone']]);
  const events = [];
  let tick = 500, tail = Promise.resolve(), state, puts = 0;
  const io = {
    now: () => tick,
    lock: fn => {
      const next = tail.then(fn);
      tail = next.catch(() => undefined);
      return next;
    },
    publish: async reason => { events.push(reason); },
    load: async () => structuredClone(state),
    save: async value => { state = structuredClone(value); },
    drop: async () => { state = undefined; },
    put: async (key, bundle) => {
      assert.ok(state?.until > tick, 'no anonymous or post-expiry fills');
      puts++;
      buckets.set(key, structuredClone(bundle));
    },
    read: async key => structuredClone(buckets.get(key)),
    remove: async key => { buckets.delete(key); },
    keys: async () => [...buckets.keys()],
  };
  return {
    io, buckets, events, worker: () => createProof(io), puts: () => puts,
    elapsed: n => { tick += n; },
    empty() {
      assert.equal(state, undefined);
      assert.deepEqual([...buckets], [['unrelated', 'leave me alone']]);
    },
  };
}

test('anonymous reads, writes and updates cannot prime a cache', async () => {
  const b = bench(), w = b.worker();
  for (const command of ['open', 'edit', 'offer', 'update', 'unknown']) {
    assert.equal(await w.run(command), null);
  }
  b.empty();
  assert.equal(b.puts(), 0);
});

test('only fixture shell + model cached; local draft reopens without a network adapter', async () => {
  const b = bench(), w = b.worker();
  await w.run('start');
  const bundle = b.buckets.get(PREFIX + '1');
  assert.deepEqual(Object.keys(bundle).sort(), ['model', 'shell']);
  assert.match(bundle.shell, /Synthetic offline lab/);
  assert.deepEqual(JSON.parse(bundle.model), { id: 'DEMO-BOX', widthMm: 600 });
  await w.run('edit');
  const after = await b.worker().run('open');
  assert.equal(after.widthMm, 610);
  assert.equal(after.localOnly, 1);
  assert.equal(JSON.parse(bundle.model).widthMm, 600);
  assert.equal(b.puts(), 1);
});

test('prompt before upgrade; swap versions, preserving the bounded local queue', async () => {
  const b = bench(), w = b.worker();
  const start = await w.run('start');
  assert.equal((await w.run('update')).version, 1);
  await w.run('edit');
  b.elapsed(50);
  assert.equal((await w.run('offer')).updateAvailable, true);
  assert.equal((await b.worker().run('open')).version, 1);
  assert.equal(b.puts(), 1);
  const after = await w.run('update');
  assert.equal(after.version, 2);
  assert.equal(after.updateAvailable, false);
  assert.equal(after.widthMm, 610);
  assert.equal(after.until, start.until);
  assert.deepEqual([...b.buckets.keys()], ['unrelated', PREFIX + '2']);
});

test('sign-out clears other tab, both stores, even old versions; no replay into next visit', async () => {
  const b = bench(), one = b.worker(), two = b.worker();
  await one.run('start');
  assert.equal((await two.run('edit')).widthMm, 610);
  b.buckets.set(PREFIX + 'old', {});
  await one.run('stop');
  assert.equal(b.events.at(-1), 'closed');
  b.empty();
  assert.equal(await two.run('open'), null);
  assert.equal(await two.run('edit'), null);
  assert.equal(await b.worker().run('open'), null);
  const fresh = await one.run('start');
  assert.equal(fresh.widthMm, 600);
  assert.equal(fresh.localOnly, 0);
});

test('deadline equality and clock rollback fail closed and wipe on next access', async () => {
  for (const n of [TTL, TTL + 1, -1]) {
    const b = bench(), w = b.worker();
    await w.run('start');
    b.elapsed(n);
    assert.equal(await b.worker().run('open'), null);
    b.empty();
    assert.equal(b.events.at(-1), 'closed');
  }
});

test('sign-out during fill cannot return data or leave a delayed cache write', async () => {
  const b = bench(), w = b.worker(), wait = Promise.withResolvers(), entered = Promise.withResolvers();
  const put = b.io.put;
  b.io.put = async (...args) => {
    entered.resolve();
    await wait.promise;
    await put(...args);
  };
  const filling = w.run('start');
  await entered.promise;
  const out = w.run('stop');
  const stale = b.worker().run('open');
  wait.resolve();
  assert.deepEqual(await Promise.all([filling, out, stale]), [null, null, null]);
  b.empty();
});

test('a delayed read past expiry reveals nothing', async () => {
  const b = bench(), w = b.worker();
  await w.run('start');
  const read = b.io.read;
  b.io.read = key => { b.elapsed(TTL); return read(key); };
  assert.equal(await w.run('open'), null);
  b.empty();
});

test('eviction or a partial fill fails closed; no orphaned record', async () => {
  const b = bench(), w = b.worker();
  await w.run('start');
  b.buckets.delete(PREFIX + '1');
  assert.equal(await w.run('open'), null);
  b.empty();
  b.io.put = async () => { throw Error('synthetic quota'); };
  await assert.rejects(w.run('start'), /synthetic quota/);
  b.empty();
});

test('sign-out reports a cleanup failure, attempts both stores, and permits retry', async () => {
  const b = bench(), w = b.worker();
  await w.run('start');
  const remove = b.io.remove;
  b.io.remove = async () => { throw Error('cleanup failed'); };
  await assert.rejects(w.run('stop'));
  assert.equal(await b.io.load(), undefined);
  b.io.remove = remove;
  assert.equal(await b.worker().run('open'), null);
  b.empty();
});
