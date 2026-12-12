// The shell contains no session, model, edit, or user-supplied value.
export function shell(version = 0) {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <link rel="manifest" href="manifest.webmanifest">
  <title>Synthetic offline lab</title>
  <style>main{max-width:46ch;margin:6vh auto;padding:0 1rem;overflow-wrap:anywhere}
  pre{white-space:pre-wrap}hr{margin:2rem 0}</style>
  <main><h1>Synthetic offline lab</h1>
  <p>Loopback only · No account · No uploads</p>
  <p id="network"></p><pre role="status" id="state">Locked</pre><hr>
  <p>In this tab's console:</p><pre>${version === 0 ? 'demo.start()   Mock sign-in for one minute' : 'demo.edit()    Add 10 mm locally\ndemo.offer()   Simulate a new version\ndemo.update()  Accept the update'}
demo.stop()    Clear both stores and sign out</pre>
  <p>Sign-out and expiry discard local edits. This mock cannot detect a remote sign-out while offline.</p>
  </main><script type="module">(${client.toString()})(${version});</script></html>`;
}

async function client(version) {
  const state = document.getElementById('state');
  const net = document.getElementById('network');
  const sw = navigator.serviceWorker;
  let serial = 0, timer;
  function close(text = 'Locked') {
    serial++;
    clearTimeout(timer);
    state.textContent = text;
  }
  function network() {
    net.textContent = navigator.onLine ? 'Online · no sync' : 'Offline · edits stay here';
  }
  network();
  for (const name of ['online', 'offline']) addEventListener(name, network);
  if (!sw) return close('Requires a browser supporting service workers');
  sw.addEventListener('message', event => {
    if (event.data === 'closed') close();
  });
  addEventListener('pagehide', () => close());
  try {
    if (!version) await sw.register('./worker.mjs', { type: 'module', scope: './' });
    await sw.ready;
  } catch { return close('Demo worker unavailable'); }
  async function request(action) {
    close(action === 'stop' ? 'Clearing…' : 'Checking…');
    const ticket = serial;
    try {
      const registration = await sw.ready;
      const { port1, port2 } = new MessageChannel();
      const reply = await new Promise((resolve, reject) => {
        const id = setTimeout(() => reject(Error('Timeout')), 5000);
        port1.onmessage = ({ data }) => { clearTimeout(id); port1.close(); resolve(data); };
        registration.active.postMessage(action, [port2]);
      });
      if (reply.error) return close('Storage error. Retry demo.stop() before leaving.');
      if (ticket !== serial) return;
      if (!reply.ok || reply.until <= Date.now()) return close();
      if (!version) { location.assign('./shell'); return; }
      if (reply.version !== version) { location.reload(); return; }
      state.textContent = [
        'Mock signed in · v' + version + ' · until ' + new Date(reply.until).toLocaleTimeString(),
        'DEMO-BOX · ' + reply.widthMm + ' mm',
        reply.localOnly + ' edits saved locally · never submitted',
        reply.updateAvailable ? 'Update available · demo.update() to accept' : '',
      ].join('\n');
      timer = setTimeout(() => request('open'), Math.max(0, reply.until - Date.now()));
    } catch { close('Locked · check storage and retry demo.stop()'); }
  }
  window.demo = { stop: () => request('stop') };
  if (!version) {
    window.demo.start = () => request('start');
    return close('Signed out · ready for demo.start()');
  }
  for (const name of ['edit', 'offer', 'update']) window.demo[name] = () => request(name);
  addEventListener('pageshow', () => request('open'));
  document.addEventListener('visibilitychange', () => document.hidden ? close() : request('open'));
  await request('open');
}
