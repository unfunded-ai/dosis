// Dosis as a download from unfunded.ai. Everything you enter stays on this phone.
// The app (app.js, the same file as the open code on GitHub) believes it talks to its own server. This file answers instead:
//   · the list is read from and kept in the phone's own storage
//   · only the reminder bell is asked for help, and it gets strip(list): times and ticks, never a name, a medicine, a dose or a reading
import { strip } from './strip.js';

const DEV = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
const BELL = DEV ? 'http://' + location.hostname + ':8788' : 'https://bell.unfunded.ai';
const realFetch = window.fetch.bind(window);
const reply = (obj, status = 200) => Promise.resolve(new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } }));
const local = () => { try { return JSON.parse(localStorage.getItem('dosis.state') || 'null'); } catch (_) { return null; } };
const bellOn = () => localStorage.getItem('dosis.bell') === '1';
const head = key => ({ 'Content-Type': 'application/json', 'X-Dosis-Key': key });

let told = '';
async function tellBell(state, key) {
  if (!bellOn() || !state || !key) return;
  const body = JSON.stringify({ state: strip(state) });
  if (body === told) return;                      // nothing about the times changed
  try {
    const r = await realFetch(BELL + '/api/state', { method: 'PUT', headers: head(key), body });
    if (r.ok) told = body;
    else if (r.status === 409) localStorage.removeItem('dosis.bell');   // the bell no longer knows this phone: the app switches reminders on again the next time it opens
  } catch (_) { /* no connection: sent again at the next change or the next time the app opens */ }
}

window.fetch = function (input, opts = {}) {
  let path = '';
  try { path = new URL(typeof input === 'string' ? input : input.url, location.href).pathname; } catch (_) {}
  if (path.indexOf('/api/') !== 0) return realFetch(input, opts);
  const method = (opts.method || 'GET').toUpperCase();
  const key = (opts.headers || {})['X-Dosis-Key'] || localStorage.getItem('dosis.key') || '';
  if (path === '/api/state' && method === 'GET') { const s = local(); tellBell(s, key); return reply({ state: s, subscribed: bellOn() }); }
  if (path === '/api/state' && method === 'PUT') {
    let s = null; try { s = JSON.parse(opts.body).state; } catch (_) {}
    tellBell(s, key);                              // the app has already saved the list on the phone itself
    return reply({ ok: true });
  }
  if (path === '/api/vapid') return realFetch(BELL + '/api/vapid');
  if (path === '/api/subscribe') {
    return realFetch(BELL + '/api/subscribe', { method: 'POST', headers: head(key), body: opts.body }).then(r => {
      if (r.ok) { if (!bellOn()) told = ''; localStorage.setItem('dosis.bell', '1'); tellBell(local(), key); }
      return r;
    });
  }
  if (path === '/api/test') return tellBell(local(), key).then(() => realFetch(BELL + '/api/test', { method: 'POST', headers: head(key) }));
  if (path === '/api/talk') return reply({ error: 'no-ai' }, 503);   // this version has no "ask dosis"
  return reply({ error: 'not found' }, 404);
};

// The app lives in a folder of the website, not at its front door
// (and it takes no setup links: an address with ?k= is cleaned before the app reads it)
if (/[?&]k=/.test(location.search)) { const u = new URL(location.href); u.searchParams.delete('k'); window.history.replaceState(null, '', u.pathname + u.search); }
if (navigator.serviceWorker) {
  const register = navigator.serviceWorker.register.bind(navigator.serviceWorker);
  navigator.serviceWorker.register = () => register('sw.js', { scope: './' });
}
const replaceState = history.replaceState.bind(history);
history.replaceState = (data, title, url) => replaceState(data, title, typeof url === 'string' && (url === '/' || url.indexOf('/?') === 0) ? location.pathname + url.slice(1) : url);

// No "ask dosis" symbol in this version
const css = document.createElement('style');
css.textContent = '[data-act="talk"]{display:none!important}';
document.head.appendChild(css);

// Ask the phone never to clear Dosis by itself
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
