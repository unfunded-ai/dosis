// dosis bell · rings the phones of people who use Dosis as a download from unfunded.ai (Cloudflare Worker + D1).
// The bell is told WHEN reminders are due and whether today's are ticked. Never a name, a medicine, a dose or a reading:
// strip.js keeps only the timing fields, also when a phone sends more.
import { itemsFor, nowIn, toMin, notifyPrefs, backupDue, BACKUP_TIME, addDays } from './logic.js';
import { sendPush, publicKeyOf } from './webpush.js';
import { strip } from './strip.js';

const APP = '/dosis/app/';                        // where a tapped reminder opens (on the phone's own copy)
const ORIGINS = ['https://unfunded.ai'];          // the only web page that may talk to the bell
const KEY_RE = /^[a-f0-9]{64}$/;
const MAX_BODY = 20000;                           // a stripped list is a few hundred bytes
const MAX_PHONES = 5000;                          // the free plan's room; new phones are refused beyond this
const BATCH = 15;                                 // phones looked at per minute (free plan limits)
const LATE = 14;                                  // minutes a reminder may run late in a busy minute before it is skipped
const ROUNDS = 2;                                 // one reminder at the time, one an hour later, then it stops
const WAKE = 180;                                 // every phone is looked at again within this many minutes
const KEEP_DAYS = 120;                            // a phone that has not opened Dosis this long is forgotten

function cors(request, env) {
  const o = request.headers.get('Origin') || '';
  const ok = ORIGINS.includes(o) || (env.DEV === '1' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o));
  return ok ? { 'Access-Control-Allow-Origin': o, Vary: 'Origin', 'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, X-Dosis-Key', 'Access-Control-Max-Age': '86400' } : {};
}

const READY = new WeakSet();
async function ensureSchema(env) {
  if (READY.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, state TEXT, sub TEXT, sent TEXT, updated INTEGER, due INTEGER)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS devices_due ON devices (due)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS config (k TEXT PRIMARY KEY, v TEXT)')
  ]);
  READY.add(env.DB);
}
async function deviceId(key) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('dosis:' + key));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// The bell makes its own key pair the first time it runs and keeps it in its database. Keys set by hand (secrets) win.
const OWN_KEYS = new WeakMap();
async function reminderKeys(env) {
  if (env.VAPID_PRIVATE) return env;
  if (OWN_KEYS.has(env.DB)) return OWN_KEYS.get(env.DB);
  let row = await env.DB.prepare("SELECT v FROM config WHERE k = 'reminder-key'").first();
  if (!row) {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const j = await crypto.subtle.exportKey('jwk', pair.privateKey);
    await env.DB.prepare("INSERT OR IGNORE INTO config (k, v) VALUES ('reminder-key', ?)").bind(JSON.stringify({ kty: j.kty, crv: j.crv, x: j.x, y: j.y, d: j.d })).run();
    row = await env.DB.prepare("SELECT v FROM config WHERE k = 'reminder-key'").first();
  }
  const mine = { VAPID_PRIVATE: row.v, CONTACT_EMAIL: env.CONTACT_EMAIL };
  OWN_KEYS.set(env.DB, mine);
  return mine;
}

const minuteNow = () => Math.floor(Date.now() / 60000);

/** The next minute (counted from 1970) at which this phone needs a look. */
export function nextWake(state, now, M) {
  let first = WAKE;
  const add = (off, t) => { for (const r of [0, 60]) { const v = off * 1440 + toMin(t) + r - now.min; if (v > 0 && v < first) first = v; } };
  const prefs = notifyPrefs(state);
  for (const off of [0, 1]) {
    const ymd = off ? addDays(now.ymd, 1) : now.ymd;
    for (const it of itemsFor(state, ymd)) if (!it.takenAt && prefs[it.kind]) add(off, it.eff);
    if (backupDue(state, ymd)) add(off, BACKUP_TIME);
  }
  return M + first;
}

async function api(request, env, path) {
  const j = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', ...cors(request, env) } });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(request, env) });
  await ensureSchema(env);
  if (path === '/api/vapid' && request.method === 'GET') return j({ key: publicKeyOf(await reminderKeys(env)) });
  const key = request.headers.get('X-Dosis-Key') || '';
  if (!KEY_RE.test(key)) return j({ error: 'no key' }, 401);
  const id = await deviceId(key);
  const row = await env.DB.prepare('SELECT sub FROM devices WHERE id = ?').bind(id).first();

  if (path === '/api/subscribe' && request.method === 'POST') {
    const text = await request.text();
    if (text.length > MAX_BODY) return j({ error: 'too big' }, 413);
    let body = null; try { body = JSON.parse(text); } catch (_) {}
    const sub = body && body.subscription;
    if (!sub || typeof sub.endpoint !== 'string' || !sub.keys || typeof sub.keys.p256dh !== 'string' || typeof sub.keys.auth !== 'string') return j({ error: 'bad subscription' }, 400);
    if (!/^https:\/\/([a-z0-9.-]+\.)?(push\.apple\.com|googleapis\.com|mozilla\.com|windows\.com|mozaws\.net)\//.test(sub.endpoint)) return j({ error: 'unknown push service' }, 400);
    if (!row) {
      const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM devices').first();
      if (n && n.n >= MAX_PHONES) return j({ error: 'full' }, 503);
    }
    const keep = JSON.stringify({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } });
    await env.DB.prepare('INSERT INTO devices (id, sub, updated, due) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET sub = excluded.sub, updated = excluded.updated, due = excluded.due').bind(id, keep, Date.now(), minuteNow()).run();
    return j({ ok: true });
  }
  if (path === '/api/state' && request.method === 'PUT') {
    if (!row) return j({ error: 'turn reminders on first' }, 409);        // the bell keeps nothing for a phone it cannot ring
    const text = await request.text();
    if (text.length > MAX_BODY) return j({ error: 'too big' }, 413);
    let body = null; try { body = JSON.parse(text); } catch (_) {}
    if (!body || typeof body.state !== 'object' || !body.state) return j({ error: 'bad state' }, 400);
    await env.DB.prepare('UPDATE devices SET state = ?, updated = ?, due = ? WHERE id = ?').bind(JSON.stringify(strip(body.state)), Date.now(), minuteNow(), id).run();
    return j({ ok: true });
  }
  if (path === '/api/state' && request.method === 'GET') return j({ state: null, subscribed: !!(row && row.sub) });   // the list itself lives on the phone
  if (path === '/api/test' && request.method === 'POST') {
    if (!row || !row.sub) return j({ error: 'reminders are not turned on' }, 400);
    const status = await sendPush(JSON.parse(row.sub), { title: 'Your test reminder', body: 'Reminders are working', tag: 'test', url: APP }, await reminderKeys(env));
    return j({ ok: status < 300, status });
  }
  if (path === '/api/me' && request.method === 'DELETE') {                // forget this phone
    await env.DB.prepare('DELETE FROM devices WHERE id = ?').bind(id).run();
    return j({ ok: true });
  }
  return j({ error: 'not found' }, 404);
}

export async function tick(env) {
  await ensureSchema(env);
  const M = minuteNow();
  // Tidy up every ten minutes: sign-ups that never sent a list (after an hour), phones that no longer take reminders (after a day), phones not seen for a long time
  if (M % 10 === 3) await env.DB.prepare('DELETE FROM devices WHERE (state IS NULL AND updated < ?) OR (sub IS NULL AND updated < ?) OR updated < ?').bind(Date.now() - 3600000, Date.now() - 86400000, Date.now() - KEEP_DAYS * 86400000).run();
  const { results } = await env.DB.prepare('SELECT id, state, sub, sent FROM devices WHERE due <= ? AND sub IS NOT NULL AND state IS NOT NULL ORDER BY due LIMIT ?').bind(M, BATCH).all();
  if (!results || !results.length) return 0;
  const keys = await reminderKeys(env);
  const writes = [];
  for (const row of results) {
    try {
      const state = JSON.parse(row.state);
      const sub = JSON.parse(row.sub);
      const sent = row.sent ? JSON.parse(row.sent) : {};
      const now = nowIn(state.settings && state.settings.tz);
      const prefs = notifyPrefs(state);
      const groups = {};
      for (const it of itemsFor(state, now.ymd)) {
        if (it.takenAt || !prefs[it.kind]) continue;
        const diff = now.min - toMin(it.eff);
        if (diff < 0) continue;
        const round = Math.floor(diff / 60);
        if (round >= ROUNDS || diff - round * 60 > LATE) continue;
        const mark = `${now.ymd}|${it.key}|${it.eff}|${round}`;
        if (sent[mark]) continue;
        const g = groups[it.eff] = groups[it.eff] || { items: [], marks: [] };
        g.items.push(it); g.marks.push(mark);
      }
      let gone = false;
      for (const [eff, g] of Object.entries(groups)) {
        const status = await sendPush(sub, {
          title: `Your ${eff} reminder`, body: 'Open dosis to see it', tag: 'at:' + eff,
          silent: !g.items.some(it => prefs[it.kind + 'Sound']),
          url: `${APP}?r=${encodeURIComponent(g.items[0].key)}&d=${now.ymd}`
        }, keys);
        if (status === 404 || status === 410) { gone = true; break; }
        for (const m of g.marks) sent[m] = status || 1;
      }
      if (!gone && backupDue(state, now.ymd)) {
        const diff = now.min - toMin(BACKUP_TIME), round = Math.floor(diff / 60);
        const mark = `${now.ymd}|backup|${BACKUP_TIME}|${round}`;
        if (diff >= 0 && round < ROUNDS && diff - round * 60 <= LATE && !sent[mark]) {
          const apple = /push\.apple\.com\//.test(sub.endpoint || '');
          const status = await sendPush(sub, {
            title: 'Time to save your dosis backup',
            body: apple ? 'Open dosis, tap Settings, then Save backup. Pick Save to Files, then iCloud Drive, then Save.'
              : 'Open dosis, tap Settings, then Save backup. Keep the file somewhere safe, like Drive or your own email.',
            tag: 'backup', url: `${APP}?b=1&d=${now.ymd}`
          }, keys);
          if (status === 404 || status === 410) gone = true; else sent[mark] = status || 1;
        }
      }
      if (gone) { writes.push(env.DB.prepare('UPDATE devices SET sub = NULL, due = NULL WHERE id = ?').bind(row.id)); continue; }   // the phone no longer takes reminders
      for (const k of Object.keys(sent)) if (!k.startsWith(now.ymd)) delete sent[k];
      writes.push(env.DB.prepare('UPDATE devices SET sent = ?, due = ? WHERE id = ?').bind(JSON.stringify(sent), nextWake(state, now, M), row.id));
    } catch (e) {
      writes.push(env.DB.prepare('UPDATE devices SET due = ? WHERE id = ?').bind(M + WAKE, row.id));   // one broken row never stops the others
    }
  }
  if (writes.length) await env.DB.batch(writes);
  return results.length;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await api(request, env, url.pathname); }
      catch (e) { return new Response(JSON.stringify({ error: 'bell error' }), { status: 500, headers: { 'Content-Type': 'application/json', ...cors(request, env) } }); }
    }
    return new Response('dosis bell. It rings phones for the Dosis app at unfunded.ai/dosis. It is told when, never what.', { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' } });
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(tick(env)); }
};
