import { shell } from './shell.mjs';

export const TTL = 60_000;
export const PREFIX = 'chester-b15-proof-';
const model = JSON.stringify({ id: 'DEMO-BOX', widthMm: 600 });
const payload = version => ({ shell: shell(version), model });
const valid = (s, now) => s && Number.isSafeInteger(s.since) && s.since <= now
  && s.until === s.since + TTL && now < s.until && (s.version === 1 || s.version === 2)
  && Array.isArray(s.edits) && s.edits.every(n => n === 10);

// A synthetic local switch, not an identity or a test of any external account.
// All operations (including reads) take the same cross-context lock.
export function createProof(io) {
  let epoch = 0;
  const owned = async () => (await io.keys()).filter(k => k.startsWith(PREFIX));
  async function clear() {
    // Wait for *all* removals before releasing the lock, even on partial failure.
    const results = await Promise.allSettled([
      io.publish('closed'), io.drop(),
      (async () => {
        const removed = await Promise.allSettled((await owned()).map(k => io.remove(k)));
        if (removed.some(r => r.status !== 'fulfilled')) throw Error('Cache wipe incomplete');
      })(),
    ]);
    if (results.some(r => r.status !== 'fulfilled')) throw Error('Wipe incomplete; retry stop');
    return null;
  }
  function run(command) {
    if (command === 'stop') epoch++;
    const requested = epoch;
    return io.lock(async () => {
      if (command === 'stop') return clear();
      if (requested !== epoch) return null;
      try {
        let s = await io.load();
        if (!valid(s, io.now())) {
          if (s || (await owned()).length) await clear();
          if (command !== 'start' || requested !== epoch) return null;
          const since = io.now();
          s = { since, until: since + TTL, version: 1, edits: [], offered: false };
          await io.save(s);
          if (!valid(s, io.now()) || requested !== epoch) return clear();
          await io.put(PREFIX + '1', payload(1));
        }
        if (!valid(s, io.now()) || requested !== epoch) return clear();
        const data = await io.read(PREFIX + s.version);
        if (!data?.shell || data.model !== model || !valid(s, io.now()) || requested !== epoch) return clear();

        switch (command) {
          case 'open':
          case 'start': break; // start again is not a renewal
          case 'edit': s.edits.push(10); await io.save(s); break;
          case 'offer':
            if (s.version === 1) { s.offered = true; await io.save(s); }
            break;
          case 'update':
            if (!s.offered || s.version !== 1) break;
            await io.put(PREFIX + '2', payload(2));
            s.version = 2;
            s.offered = false;
            await io.save(s);
            await io.remove(PREFIX + '1');
            break;
          default: return null;
        }
        if (!valid(s, io.now()) || requested !== epoch) return clear();
        const current = command === 'update' ? await io.read(PREFIX + s.version) : data;
        if (!current?.shell || current.model !== model || !valid(s, io.now()) || requested !== epoch) return clear();
        return {
          shell: current.shell, version: s.version, until: s.until, updateAvailable: s.offered,
          widthMm: JSON.parse(current.model).widthMm + 10 * s.edits.length, localOnly: s.edits.length,
        };
      } catch (error) {
        await clear();
        throw error;
      }
    });
  }
  return { run };
}
