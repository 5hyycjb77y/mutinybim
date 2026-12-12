# B15 · Synthetic offline lab

**Scratch proof only.** No app changes, real identity, Chester data, production routes, Access, or deployment. The only model is a fictitious 600 mm box. The console is a lab instrument, not a proposed product screen.

## Run without installing anything

Use Node 22+ in this directory: `node --test *.test.mjs`. Run `node serve.mjs` to try the manual steps below in a disposable modern browser profile. The host listens only on 127.0.0.1:38415. Use exactly **http://127.0.0.1:38415/b15-proof/**, not a real site. The worker is scoped to that local subdirectory. The browser needs module service workers, Web Locks, CacheStorage and IndexedDB with databases(). The landing page and HTTP assets are no-store.

1. Open the lab. Before starting, expect no proof cache or DB. From this tab's console run `demo.start()` online. This flips a **mock switch only**, for 60 seconds. The new shell shows v1 and 600 mm. Open the same shell URL in another tab.
2. Switch the first tab to offline using browser developer tools. `demo.edit()` adds 10 mm. Reload normally (do not bypass the worker). Expect 610 mm, one local edit and no submission. The synthetic baked model remains 600 mm; drafts live only in the lab's local IndexedDB.
3. `demo.offer()` simulates a release announcement. Expect **Update available** without a silent switch. `demo.update()` reloads v2, keeping the draft and original deadline. This tests content versioning, not a service worker rollout or browser installability.
4. `demo.stop()` discards the visit and edits, clears only this lab's CacheStorage versions and database, and tells open lab windows to blank. On reload the shell must say **Locked**. Revisit the landing page online for a fresh 600 mm box. Repeat and wait one minute for expiry. Quit the disposable profile when done. The synthetic worker registration itself is browser-managed; stopping clears its data, not the registration.

## What the evidence means

Only a mock visit can write the generated shell and box. No network responses are cached. The worker handles exactly one navigation URL and never forwards edits. An exclusive browser lock serializes reads, fills, edits and purges; a stop also cancels pending replies in the same worker. Receipts are checked against the deadline before return. Expiry cleanup occurs on the next check, including the active page timer or resumed/next visit. A suspended browser cannot promise physical deletion at the deadline. A storage failure is not proof of erasure; retry stop or discard the test profile.

The tests use an actual Node loopback host plus controlled browser event, cache, database and console stand-ins. They are **not** evidence of real browser rendering, installed PWA behaviour, remote revocation or production security. Remote sign-out cannot be detected offline. A local clock and a mock switch are not an authority. In a future real design, the production Access flow must remain authoritative, outside any offline cache or fallback. This demo never talks to it. Do not apply the mock switch to real data or ship this folder.
