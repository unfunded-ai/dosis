// dosis · reminder server (Cloudflare Worker + D1)
import { itemsFor, nowIn, toMin, notifyPrefs, backupDue, BACKUP_TIME } from './logic.js';
import { makeIcon } from './png.js';
import { sendPush, publicKeyOf } from './webpush.js';
import { talkApi } from './assistant.js';
import { ASSETS } from './assets.js';

const KEY_RE = /^[a-f0-9]{64}$/;
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
});

async function ensureSchema(env) {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY, state TEXT, sub TEXT, sent TEXT, updated INTEGER)`).run();
}
async function deviceId(key) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('dosis:' + key));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// The reminder keys. If none were set as secrets, dosis makes its own pair the first time it runs and keeps it
// in its database, so the one-button install needs no computer. Keys set by hand (the secrets) always win.
let OWN_KEYS = null;
async function reminderKeys(env) {
  if (env.VAPID_PRIVATE) return env;
  if (OWN_KEYS) return OWN_KEYS;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS config (k TEXT PRIMARY KEY, v TEXT)').run();
  let row = await env.DB.prepare("SELECT v FROM config WHERE k = 'reminder-key'").first();
  if (!row) {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const j = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const made = JSON.stringify({ kty: j.kty, crv: j.crv, x: j.x, y: j.y, d: j.d });
    await env.DB.prepare("INSERT OR IGNORE INTO config (k, v) VALUES ('reminder-key', ?)").bind(made).run();
    row = await env.DB.prepare("SELECT v FROM config WHERE k = 'reminder-key'").first();   // if two phones arrive at once, the first saved pair is the one both use
  }
  OWN_KEYS = { VAPID_PRIVATE: row.v, CONTACT_EMAIL: env.CONTACT_EMAIL };
  return OWN_KEYS;
}

const ICONS = {};
async function serveIcon(path) {
  const m = path.match(/^\/icon-(180|192)\.png$/);
  if (!m) return null;
  const size = Number(m[1]);
  ICONS[size] = ICONS[size] || await makeIcon(size);
  return new Response(ICONS[size], { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' } });
}

function serveAsset(path) {
  if (path === '/' || path === '/index.html') path = '/index.html';
  const a = ASSETS[path];
  if (!a) return null;
  const body = a.body;
  const headers = { 'Content-Type': a.type, 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' };
  headers['Cache-Control'] = 'no-cache'; // always check for a new version, so changes show up on the next open
  if (path === '/index.html') {
    headers['Content-Security-Policy'] = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'";
    headers['Referrer-Policy'] = 'no-referrer';
  }
  return new Response(body, { headers });
}

async function api(request, env, path) {
  await ensureSchema(env);
  if (path === '/api/vapid') return json({ key: publicKeyOf(await reminderKeys(env)) });
  const key = request.headers.get('X-Dosis-Key') || '';
  if (!KEY_RE.test(key)) return json({ error: 'no key' }, 401);
  const id = await deviceId(key);
  const row = await env.DB.prepare('SELECT state, sub FROM devices WHERE id = ?').bind(id).first();

  if (path === '/api/talk') return talkApi(request, env, path, row);

  if (path === '/api/state' && request.method === 'GET') {
    return json({ state: row && row.state ? JSON.parse(row.state) : null, subscribed: !!(row && row.sub) });
  }
  if (path === '/api/state' && request.method === 'PUT') {
    const body = await request.json();
    if (!body || typeof body.state !== 'object') return json({ error: 'bad state' }, 400);
    const text = JSON.stringify(body.state);
    if (text.length > 200000) return json({ error: 'too big' }, 413);
    await env.DB.prepare(`INSERT INTO devices (id, state, updated) VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET state = excluded.state, updated = excluded.updated`).bind(id, text, Date.now()).run();
    return json({ ok: true });
  }
  if (path === '/api/subscribe' && request.method === 'POST') {
    const body = await request.json();
    const sub = body && body.subscription;
    if (!sub || typeof sub.endpoint !== 'string' || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) return json({ error: 'bad subscription' }, 400);
    if (!/^https:\/\/([a-z0-9.-]+\.)?(push\.apple\.com|googleapis\.com|mozilla\.com|windows\.com|mozaws\.net)\//.test(sub.endpoint)) return json({ error: 'unknown push service' }, 400);
    await env.DB.prepare(`INSERT INTO devices (id, sub, updated) VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET sub = excluded.sub, updated = excluded.updated`).bind(id, JSON.stringify(sub), Date.now()).run();
    return json({ ok: true });
  }
  if (path === '/api/test' && request.method === 'POST') {
    if (!row || !row.sub) return json({ error: 'reminders are not turned on' }, 400);
    const status = await sendPush(JSON.parse(row.sub), { title: 'Your test reminder', body: 'Reminders are working', tag: 'test', url: '/' }, await reminderKeys(env));
    return json({ ok: status < 300, status });
  }
  return json({ error: 'not found' }, 404);
}

// Runs every minute. At most TWO reminders per time: one at the due time, one an hour later, then it stops.
// Things due at the same time (morning tablets and the blood pressure check) share ONE reminder.
// Anything ticked off is never reminded again.
const ROUNDS = 2;
async function tick(env) {
  await ensureSchema(env);
  const { results } = await env.DB.prepare('SELECT id, state, sub, sent FROM devices WHERE sub IS NOT NULL AND state IS NOT NULL').all();
  const keys = await reminderKeys(env);
  for (const row of results || []) {
    try {
      const state = JSON.parse(row.state);
      const sub = JSON.parse(row.sub);
      const sent = row.sent ? JSON.parse(row.sent) : {};
      const now = nowIn(state.settings && state.settings.tz);
      let changed = false;
      const prefs = notifyPrefs(state);
      const groups = {};
      for (const it of itemsFor(state, now.ymd)) {
        if (it.takenAt) continue;
        if (!prefs[it.kind]) continue;                 // reminders switched off for this kind
        const diff = now.min - toMin(it.eff);
        if (diff < 0) continue;
        const round = Math.floor(diff / 60);
        if (round >= ROUNDS) continue;                  // never more than two
        if (diff - round * 60 > 4) continue;            // only in the first few minutes of each hour mark
        const mark = `${now.ymd}|${it.key}|${it.eff}|${round}`;
        if (sent[mark]) continue;
        const g = groups[it.eff] = groups[it.eff] || { items: [], marks: [] };
        g.items.push(it); g.marks.push(mark);
      }
      let gone = false;
      for (const [eff, g] of Object.entries(groups)) {
        const status = await sendPush(sub, {
          title: `Your ${eff} reminder`,
          body: 'Open dosis to see it',
          tag: 'at:' + eff,                              // a second reminder replaces the first instead of stacking
          silent: !g.items.some(it => prefs[it.kind + 'Sound']),
          url: `/?r=${encodeURIComponent(g.items[0].key)}&d=${now.ymd}`
        }, keys);
        if (status === 404 || status === 410) {
          await env.DB.prepare('UPDATE devices SET sub = NULL WHERE id = ?').bind(row.id).run();
          gone = true;
          break;
        }
        for (const m of g.marks) sent[m] = status || 1; // the answer from Apple or Google (201 = delivered), kept so a failure can be seen
        changed = true;
      }
      if (gone) continue;
      // Every two weeks: one reminder to save a backup file (and one more an hour later), with the steps in it
      if (backupDue(state, now.ymd)) {
        const diff = now.min - toMin(BACKUP_TIME), round = Math.floor(diff / 60);
        const mark = `${now.ymd}|backup|${BACKUP_TIME}|${round}`;
        if (diff >= 0 && round < ROUNDS && diff - round * 60 <= 4 && !sent[mark]) {
          const apple = /push\.apple\.com\//.test(sub.endpoint || '');   // an iPhone or iPad: name the steps it shows
          const status = await sendPush(sub, {
            title: 'Time to save your dosis backup',
            body: apple ? 'Open dosis, tap Settings, then Save backup. Pick Save to Files, then iCloud Drive, then Save.'
              : 'Open dosis, tap Settings, then Save backup. Keep the file somewhere safe, like Drive or your own email.',
            tag: 'backup',
            url: `/?b=1&d=${now.ymd}`
          }, keys);
          if (status === 404 || status === 410) { await env.DB.prepare('UPDATE devices SET sub = NULL WHERE id = ?').bind(row.id).run(); continue; }
          sent[mark] = status || 1;
          changed = true;
        }
      }
      if (changed) {
        for (const k of Object.keys(sent)) if (!k.startsWith(now.ymd)) delete sent[k];
        await env.DB.prepare('UPDATE devices SET sent = ? WHERE id = ?').bind(JSON.stringify(sent), row.id).run();
      }
    } catch (e) {
      console.log('tick error', row.id.slice(0, 8), String(e));
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await api(request, env, url.pathname); }
      catch (e) { return json({ error: 'server error' }, 500); }
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Not allowed', { status: 405 });
    if (url.pathname === '/manifest.webmanifest' && KEY_RE.test(url.searchParams.get('k') || '')) {
      const m = JSON.parse(ASSETS['/manifest.webmanifest'].body);
      m.start_url = '/?k=' + url.searchParams.get('k');
      return new Response(JSON.stringify(m), { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
    }
    return (await serveIcon(url.pathname)) || serveAsset(url.pathname) || serveAsset('/index.html');
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(tick(env));
    ctx.waitUntil(dailyBackup(env));
  }
};

// A full copy of everyone's data once a day, kept for 90 days, so nothing can ever be lost
// by a bad save or a lost phone. Only rows with real data are copied (not empty test rows).
async function dailyBackup(env) {
  try {
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS backups (day TEXT, id TEXT, state TEXT, PRIMARY KEY (day, id))').run();
    const day = new Date().toISOString().slice(0, 10);
    if (await env.DB.prepare('SELECT 1 FROM backups WHERE day = ? LIMIT 1').bind(day).first()) return;
    await env.DB.prepare("INSERT OR IGNORE INTO backups (day, id, state) SELECT ?, id, state FROM devices WHERE state IS NOT NULL AND length(state) > 2000").bind(day).run();
    const old = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
    await env.DB.prepare('DELETE FROM backups WHERE day < ?').bind(old).run();
  } catch (e) { console.log('backup failed', e && e.message); }
}

export { tick };
