// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { createProof, PREFIX, TTL } from './proof.mjs';
import { shell } from './shell.mjs';

function memory() {
  let state, tick = 10_000, queue = Promise.resolve(), labFills = 0;
  const tabs = new Set();
  const buckets = new Map([['other-cache', { sample: 1 }]]);
  const io = {
    now: () => tick,
    lock(fn) {
      const turn = queue.then(fn);
      queue = turn.catch(() => {});
      return turn;
    },
    publish: async data => { for (const tab of tabs) tab({ data }); },
    load: async () => structuredClone(state),
    save: async next => { state = structuredClone(next); },
    drop: async () => { state = undefined; },
    keys: async () => [...buckets.keys()],
    put: async (key, bundle) => {
      labFills++;
      buckets.set(key, structuredClone(bundle));
    },
    read: async key => structuredClone(buckets.get(key)),
    remove: async key => { buckets.delete(key); },
  };
  return {
    io, tabs, buckets, at: t => { tick = t; }, labFills: () => labFills,
    proof: createProof(io),
    assertWiped() {
      assert.equal(state, undefined);
      assert.deepEqual([...buckets], [['other-cache', { sample: 1 }]]);
    },
  };
}

function pauseOnce(io, method, applies) {
  const entered = Promise.withResolvers(), finish = Promise.withResolvers();
  const inner = io[method];
  let paused = false;
  io[method] = async (...args) => {
    if (!paused && applies(...args)) {
      paused = true;
      entered.resolve();
      await finish.promise;
    }
    return inner(...args);
  };
  return { entered: entered.promise, finish: finish.resolve };
}

async function setupReadout(b) {
  const source = shell(1).match(/<script type="module">([\s\S]+)<\/script>/)[1];
  const state = {}, network = {}, window = {}, events = new Map();
  const timer = new Map();
  let nextTimer = 0, held;
  const active = {
    async postMessage(action, [port]) {
      const value = await b.proof.run(action);
      const reply = value ? { ok: true, ...value } : { ok: false };
      if (held?.action === action) {
        const awaitDelivery = held;
        held = undefined;
        awaitDelivery.resolve(() => port.postMessage(reply));
      } else port.postMessage(reply);
    },
  };
  function Channel() {
    this.port1 = { close() {} };
    this.port2 = { postMessage: data => queueMicrotask(() => this.port1.onmessage({ data })) };
  }
  await runInNewContext(source, {
    window, MessageChannel: Channel,
    // The real readout still formats the date; keep the real Date constructor.
    Date: class extends Date { static now() { return b.io.now(); } },
    location: { reload() { throw Error('Unexpected reload'); } },
    navigator: { onLine: false, serviceWorker: {
      ready: Promise.resolve({ active }),
      addEventListener(type, fn) { if (type === 'message') b.tabs.add(fn); },
    } },
    document: {
      hidden: false,
      getElementById: id => id === 'state' ? state : network,
      addEventListener: (type, fn) => events.set(type, fn),
    },
    addEventListener: (type, fn) => events.set(type, fn),
    setTimeout(fn, delay) { const id = ++nextTimer; timer.set(id, { fn, delay }); return id; },
    clearTimeout: id => timer.delete(id),
  });
  return { state, window, events, delayNext(action) {
    const { resolve, promise } = Promise.withResolvers();
    held = { action, resolve };
    return promise;
  } };
}

test('both ordinary tab readouts blank after local sign-out, including an already-sent open result', async () => {
  const b = memory();
  assert.equal(await b.proof.run('open'), null);
  assert.equal(await b.proof.run('edit'), null);
  assert.equal(b.labFills(), 0);
  b.assertWiped();

  await b.proof.run('start');
  const first = await setupReadout(b), second = await setupReadout(b);
  await first.window.demo.edit();
  await second.events.get('visibilitychange')();
  assert.match(first.state.textContent, /610 mm/);
  assert.match(second.state.textContent, /610 mm/);

  const held = second.delayNext('open');
  const refresh = second.events.get('visibilitychange')();
  const deliver = await held;
  await first.window.demo.stop();
  assert.equal(first.state.textContent, 'Locked');
  assert.equal(second.state.textContent, 'Locked');
  b.assertWiped();
  deliver();
  await refresh;
  assert.equal(second.state.textContent, 'Locked');
  await second.events.get('visibilitychange')();
  assert.equal(second.state.textContent, 'Locked');
  assert.equal(b.labFills(), 1);
});

test('an in-progress mock update cannot restore either cache after stop', async () => {
  const b = memory();
  const replacement = createProof(b.io);
  await b.proof.run('start');
  await b.proof.run('edit');
  await b.proof.run('offer');
  const fill = pauseOnce(b.io, 'put', key => key === PREFIX + '2');
  const updating = b.proof.run('update');
  await fill.entered;
  const stopping = b.proof.run('stop');
  const reopening = replacement.run('open');
  fill.finish();
  assert.deepEqual(await Promise.all([updating, stopping, reopening]), [null, null, null]);
  b.assertWiped();
  const fresh = await b.proof.run('start');
  assert.equal(fresh.widthMm, 600);
  assert.equal(fresh.localOnly, 0);
  assert.equal(fresh.version, 1);
});

test('repeat start does not extend the bounded visit; reaching the exact deadline is a wipe', async () => {
  const b = memory();
  const start = await b.proof.run('start');
  assert.equal(start.until, b.io.now() + TTL);
  b.at(start.until - 1);
  assert.equal((await b.proof.run('start')).until, start.until);
  assert.equal((await b.proof.run('open')).until, start.until);
  assert.equal(b.labFills(), 1);
  b.at(start.until);
  assert.equal(await b.proof.run('open'), null);
  assert.equal(await b.proof.run('update'), null);
  b.assertWiped();
});

test('a mock cache fill completing exactly at expiry returns no shell and does not persist', async () => {
  const b = memory();
  const start = b.io.now();
  const fill = pauseOnce(b.io, 'put', key => key === PREFIX + '1');
  const starting = b.proof.run('start');
  await fill.entered;
  b.at(start + TTL);
  fill.finish();
  assert.equal(await starting, null);
  b.assertWiped();
  assert.equal(await b.proof.run('open'), null);
});
