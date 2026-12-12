import { createProof } from './proof.mjs';
import { browserIo } from './storage.mjs';

// Only the loopback fixture host can run the proof. No install-time cache.
export function wire(scope) {
  const root = scope.registration.scope;
  if (!/^http:\/\/127\.0\.0\.1:\d+\/b15-proof\/$/.test(root)) throw Error('Loopback lab only');
  const proof = createProof(browserIo(scope));
  scope.addEventListener('activate', event => event.waitUntil(scope.clients.claim()));
  scope.addEventListener('fetch', event => {
    const r = event.request;
    if (r.method !== 'GET' || r.mode !== 'navigate' || r.url !== root + 'shell') return;
    event.respondWith((async () => {
      const state = await proof.run('open').catch(() => null);
      return new Response(state?.shell || 'Locked. Reopen the online demo to start again.', {
        status: state ? 200 : 403,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    })());
  });
  scope.addEventListener('message', event => {
    const reply = event.ports[0];
    const launch = event.source?.url === root;
    const lab = event.source?.url === root + 'shell';
    if (!reply || !(launch || lab)) return;
    if (event.data === 'start' && (!launch || !scope.navigator.onLine)) { reply.postMessage({ ok: false }); return; }
    event.waitUntil((async () => {
      try {
        const state = await proof.run(event.data);
        if (!state) return reply.postMessage({ ok: false });
        const { version, widthMm, localOnly, updateAvailable, until } = state;
        reply.postMessage({ ok: true, version, widthMm, localOnly, updateAvailable, until });
      } catch { reply.postMessage({ error: true }); }
    })());
  });
}
if (typeof self !== 'undefined' && self.registration) wire(self);
