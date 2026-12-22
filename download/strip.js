// What the reminder bell may know about a list: when reminders are due and whether they are ticked. Nothing else.
// The same file runs on the phone (before anything is sent) and in the bell (before anything is kept).
import { addDays } from './logic.js';

const MOMENTS = ['morning', 'noon', 'dinner', 'bed'];
const T = v => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
const D = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const itemKey = k => k === 'bp' || /^pill:(morning|noon|dinner|bed)$/.test(k) || (k.startsWith('inj:') && ID_RE.test(k.slice(4)));
const moments = a => (Array.isArray(a) ? a.filter(x => MOMENTS.includes(x)).slice(0, 4) : []);

function stripMed(m, isInj, cut) {
  if (!m || typeof m !== 'object') return null;
  const o = {};
  if (isInj) {
    if (typeof m.id !== 'string' || !ID_RE.test(m.id)) return null;
    o.id = m.id;
    if (T(m.time)) o.time = m.time;
    const r = m.repeat;
    if (r && typeof r === 'object') {
      if (r.type === 'every') { o.repeat = { type: 'every', n: Math.max(1, Math.min(366, Math.floor(Number(r.n)) || 1)) }; if (D(r.start)) o.repeat.start = r.start; }
      else o.repeat = { type: 'weekly', days: (Array.isArray(r.days) ? r.days : []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6).slice(0, 7) };
    }
  } else {
    const ms = moments(m.moments);
    if (ms.length) o.moments = ms;
    if (MOMENTS.includes(m.moment)) o.moment = m.moment;
    if (Array.isArray(m.momentsHist)) {
      const h = m.momentsHist.slice(-20).filter(x => x && D(x.until) && x.until >= cut && moments(x.moments).length).map(x => ({ until: x.until, moments: moments(x.moments) }));
      if (h.length) o.momentsHist = h;
    }
  }
  const c = m.course;
  if (c && typeof c === 'object' && D(c.start) && Number(c.days) > 0) o.course = { days: Math.min(3660, Math.floor(Number(c.days))), start: c.start };
  if (Array.isArray(m.past)) { const p = m.past.slice(-20).filter(x => Array.isArray(x) && D(x[0]) && D(x[1]) && x[1] >= cut).map(x => [x[0], x[1]]); if (p.length) o.past = p; }
  if (D(m.from)) o.from = m.from;
  if (m.paused) o.paused = true;
  if (D(m.until)) o.until = m.until;
  return o;
}

/** Everything the bell may know about a list. The same function runs on the phone (local.js) before anything is sent. */
export function strip(s) {
  const out = { v: 1, settings: {}, injections: [], pills: [], log: {}, later: {} };
  if (!s || typeof s !== 'object') return out;
  const st = s.settings && typeof s.settings === 'object' ? s.settings : {};
  for (const k of MOMENTS) if (T(st[k])) out.settings[k] = st[k];
  if (typeof st.tz === 'string' && /^[A-Za-z0-9_+\-\/]{1,64}$/.test(st.tz)) { try { new Intl.DateTimeFormat('en-US', { timeZone: st.tz }); out.settings.tz = st.tz; } catch (_) { /* not a real time zone: left out */ } }
  if (st.notify && typeof st.notify === 'object') {
    const n = {};
    for (const k of ['inj', 'injSound', 'pill', 'pillSound', 'bp', 'bpSound']) if (st.notify[k] === false) n[k] = false;
    if (Object.keys(n).length) out.settings.notify = n;
  }
  for (const k of ['bpFrom', 'lastBackup', 'backupFrom']) if (D(st[k])) out.settings[k] = st[k];
  if (Number.isInteger(st.bpDay) && st.bpDay >= 0 && st.bpDay <= 6) out.settings.bpDay = st.bpDay;
  const cut = addDays(new Date().toISOString().slice(0, 10), -3);   // older stretches and older times say nothing about today's reminders, so they are not passed on
  out.injections = (Array.isArray(s.injections) ? s.injections : []).slice(0, 60).map(m => stripMed(m, true, cut)).filter(Boolean);
  out.pills = (Array.isArray(s.pills) ? s.pills : []).slice(0, 200).map(m => stripMed(m, false, cut)).filter(Boolean);
  // Ticks and "later" times: the last three days are enough to know what is still open today
  const log = s.log && typeof s.log === 'object' ? s.log : {};
  for (const d of Object.keys(log).filter(D).sort().slice(-3)) {
    const o = {};
    for (const [k, v] of Object.entries(log[d] && typeof log[d] === 'object' ? log[d] : {})) if (itemKey(k) && v) o[k] = 1;
    if (Object.keys(o).length) out.log[d] = o;
  }
  const later = s.later && typeof s.later === 'object' ? s.later : {};
  const lk = Object.keys(later).filter(k => D(k.slice(0, 10)) && k[10] === '|' && itemKey(k.slice(11)) && T(later[k])).sort().slice(-40);
  const newest = lk.length ? lk[lk.length - 1].slice(0, 10) : '';
  for (const k of lk) if (k.slice(0, 10) >= addDays(newest, -2)) out.later[k] = later[k];
  return out;
}
