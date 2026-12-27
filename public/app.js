import * as L from './logic.js';
import * as T from './talk.js';

// ---------- small helpers ----------
const $app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(16).padStart(2, '0')).join('');
const deviceTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Los_Angeles'; } catch (_) { return 'America/Los_Angeles'; } };
const params = new URLSearchParams(location.search);
const PREVIEW = params.has('preview');

// A personal setup link (?k=...) ties a new phone to a list that was prepared for it
const LINK_KEY = /^[a-f0-9]{64}$/.test(params.get('k') || '') ? params.get('k') : null;
function getKey() {
  let k = localStorage.getItem('dosis.key');
  if (LINK_KEY && LINK_KEY !== k) {
    const s = loadCached();
    const hasMeds = s && ((s.injections || []).length || (s.pills || []).length);
    if (!/^[a-f0-9]{64}$/.test(k || '') || !hasMeds) { k = LINK_KEY; localStorage.setItem('dosis.key', k); localStorage.removeItem('dosis.state'); }
  }
  if (LINK_KEY && LINK_KEY === k) {
    const m = document.querySelector('link[rel="manifest"]');
    if (m) m.href = '/manifest.webmanifest?k=' + k;   // so Add to Home Screen keeps the link
  }
  if (!/^[a-f0-9]{64}$/.test(k || '')) {
    k = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('dosis.key', k);
  }
  return k;
}
const KEY = getKey();

async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Dosis-Key': KEY },
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  if (!res.ok) throw new Error('api ' + res.status);
  return res.json();
}

// ---------- state ----------
let state = null;
let subscribed = false;
const ui = { info: null, lab: null, tab: 'inj', day: null, restore: null, open: new Set(), edit: null, sheet: null, calMonth: null, calSel: null, calQ: '', health: false, doctor: false, bp: null, bpRange: 1, wRange: 1, talk: null };

function loadCached() {
  try { const s = JSON.parse(localStorage.getItem('dosis.state') || 'null'); if (s && s.settings) return s; } catch (_) {}
  return null;
}
let saveTimer = null;
function save() {
  state.settings.tz = deviceTz();
  state.savedAt = Date.now();
  localStorage.setItem('dosis.state', JSON.stringify(state));
  clearTimeout(saveTimer);
  saveTimer = setTimeout(pushState, 350);
}
async function pushState() {
  saveTimer = null;
  try { await api('/api/state', { method: 'PUT', body: { state } }); } catch (_) { // offline: tries again on the next change
  }
}
function pruneOld() {
  const keep = L.addDays(today(), -730);   // two years of history for the calendar
  for (const d of Object.keys(state.log || {})) if (d < keep) delete state.log[d];
  for (const k of Object.keys(state.later || {})) if (k.slice(0, 10) < L.addDays(today(), -2)) delete state.later[k];
}

function now() { return L.nowIn(deviceTz()); }
function today() { return now().ymd; }
function fmtLongDate(ymd) {
  const wd = L.weekdayOf(ymd), [, m, d] = ymd.split('-').map(Number);
  return `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][wd]} ${d} ${L.MONTHS[m - 1]}`;
}
function fmtShortDate(ymd) {
  const [, m, d] = ymd.split('-').map(Number);
  return `${L.DAY_SHORT[L.weekdayOf(ymd)]} ${d} ${L.MONTHS_SHORT[m - 1]}`;
}
function untilText(mins) {
  if (mins <= 0) return 'now';
  if (mins < 60) return `in ${mins} min`;
  const h = Math.floor(mins / 60), m = mins % 60;
  return m ? `in ${h} h ${m} min` : `in ${h} h`;
}

// ---------- icons ----------
const I = {
  check: (c = '#C8F031', s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="${c}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  chev: (c = '#8E8E93') => `<svg class="chev" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  right: () => `<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="#C7C7CC" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  pill: (c = '#0B0B0F') => `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(-35 12 12)"><rect x="3" y="8.5" width="18" height="7" rx="3.5" fill="none" stroke="${c}" stroke-width="1.8"/><line x1="12" y1="8.5" x2="12" y2="15.5" stroke="${c}" stroke-width="1.8"/></g></svg>`,
  minus: (c = '#0B0B0F', s = 24) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  plus: (c = '#FFFFFF', s = 24) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/><line x1="12" y1="5" x2="12" y2="19" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  tabInj: on => `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="${on ? 2 : 1.8}"/><circle cx="17.7" cy="6.3" r="4" fill="#FFF"/><circle cx="17.7" cy="6.3" r="2.4" fill="currentColor"/></svg>`,
  tabPill: on => `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(-35 12 12)"><rect x="3" y="8.5" width="18" height="7" rx="3.5" fill="none" stroke="currentColor" stroke-width="${on ? 2 : 1.8}"/><line x1="12" y1="8.5" x2="12" y2="15.5" stroke="currentColor" stroke-width="${on ? 2 : 1.8}"/></g></svg>`,
  tabSet: on => `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7" stroke="currentColor" stroke-width="${on ? 2 : 1.8}" stroke-linecap="round"/><line x1="4" y1="17" x2="20" y2="17" stroke="currentColor" stroke-width="${on ? 2 : 1.8}" stroke-linecap="round"/><circle cx="9" cy="7" r="2.4" fill="#FFF" stroke="currentColor" stroke-width="${on ? 2 : 1.8}"/><circle cx="15" cy="17" r="2.4" fill="#FFF" stroke="currentColor" stroke-width="${on ? 2 : 1.8}"/></svg>`,
  dinner: () => `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 2-2.5 5-2.5 7.5H17V21" fill="none" stroke="#0B0B0F" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  moon: () => `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="none" stroke="#0B0B0F" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
  clock: () => `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="#0B0B0F" stroke-width="1.8"/><path d="M12 7.5V12l3 2" fill="none" stroke="#0B0B0F" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  tabBody: on => `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-9.3-9.2C1.4 7.3 3.6 4 7 4c2 0 3.5 1.1 5 3 1.5-1.9 3-3 5-3 3.4 0 5.6 3.3 4.3 6.8C19.5 15.4 12 20 12 20z" fill="none" stroke="currentColor" stroke-width="${on ? 2 : 1.8}" stroke-linejoin="round"/></svg>`,
  tabCal: on => `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="${on ? 2 : 1.8}"/><path d="M4 10h16M9 3v4M15 3v4" fill="none" stroke="currentColor" stroke-width="${on ? 2 : 1.8}" stroke-linecap="round"/></svg>`,
  back: () => `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="#0B0B0F" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  fwd: () => `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="#0B0B0F" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  cal: () => `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3" fill="none" stroke="#0B0B0F" stroke-width="1.8"/><path d="M4 10h16M9 3v4M15 3v4" fill="none" stroke="#0B0B0F" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  ai: (s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6c.65 4.1 2.75 6.2 6.85 6.85-4.1.65-6.2 2.75-6.85 6.85-.65-4.1-2.75-6.2-6.85-6.85C7.25 12.2 9.35 10.1 10 6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M18.5 2.6c.3 1.75 1.15 2.6 2.9 2.9-1.75.3-2.6 1.15-2.9 2.9-.3-1.75-1.15-2.6-2.9-2.9 1.75-.3 2.6-1.15 2.9-2.9z" fill="currentColor"/></svg>`,
  send: (s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5.5M6 11.2l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  logoO: (ring = '#0B0B0F', halo = '#FFFFFF', dot = '#C8F031') => `<svg width="28" height="27" viewBox="0 0 32 31" aria-hidden="true" style="display:block"><circle cx="16" cy="15.5" r="12.6" fill="none" stroke="${ring}" stroke-width="4.8"/><circle cx="25.2" cy="6.3" r="6.2" fill="${halo}"/><circle cx="25.2" cy="6.3" r="4.2" fill="${dot}"/></svg>`
};

function ring(fill, num, unit) {
  const r = 82, c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, fill));
  return `<div class="ring"><svg width="96" height="96" viewBox="0 0 184 184" aria-hidden="true">
    <circle cx="92" cy="92" r="${r}" fill="none" stroke="#26262C" stroke-width="9"/>
    ${f > 0 ? `<circle cx="92" cy="92" r="${r}" fill="none" stroke="#C8F031" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 92 92)"/>` : ''}
  </svg><div class="mid"><span class="num">${num}</span><span class="unit">${unit}</span></div></div>`;
}

function toggle(act, key, on, label) {
  return `<button data-act="${act}" data-k="${key}" aria-pressed="${on}" aria-label="${label}" style="width:51px;height:31px;border-radius:16px;border:none;padding:0;position:relative;flex-shrink:0;background:${on ? '#0B0B0F' : '#E5E5EA'}"><span style="position:absolute;top:2px;${on ? 'right' : 'left'}:2px;width:27px;height:27px;border-radius:14px;background:#FFF;box-shadow:0 2px 4px rgba(0,0,0,.2)"></span></button>`;
}

function activeRow(d) {
  const info = L.courseInfo(d, today());
  const on = !d.paused && !(info && info.done);
  return `<div class="group"><div class="grow"><span>Active</span><button data-act="pause" aria-pressed="${on}" aria-label="Active" style="width:51px;height:31px;border-radius:16px;border:none;padding:0;position:relative;flex-shrink:0;background:${on ? '#0B0B0F' : '#E5E5EA'}"><span style="position:absolute;top:2px;${on ? 'right' : 'left'}:2px;width:27px;height:27px;border-radius:14px;background:#FFF;box-shadow:0 2px 4px rgba(0,0,0,.2)"></span></button></div></div>
    <p class="note" style="margin-top:-12px">${on ? 'Switch off to pause it. It moves to Paused in Settings and stops reminding you.' : 'Paused. Switch on when you need it again.'}</p>`;
}

function leftText(c) {
  const left = c.days - c.day + 1;
  return left <= 1 ? 'last day' : `${left} days left`;
}

function courseRow(d) {
  const c = d.course;
  const on = !!(c && c.days);
  let row = '';
  if (on) {
    const info = L.courseInfo(d, today());
    const sub = info.done ? 'Finished' : info.notStarted ? `Starts ${fmtShortDate(c.start)}` : `${leftText(info)[0].toUpperCase() + leftText(info).slice(1)} · ends ${fmtShortDate(info.last)}`;
    row = `<div class="grow" style="min-height:64px"><span class="main"><span style="font-weight:600">${c.days} days</span><small>${sub}</small></span>
      <span style="display:flex;gap:10px"><button class="round sm" data-act="course-days" data-d="-1" aria-label="Fewer days">${I.minus('#0B0B0F', 16)}</button><button class="round sm black" data-act="course-days" data-d="1" aria-label="More days">${I.plus('#FFF', 16)}</button></span></div>`;
  }
  return `<div class="group"><div class="grow"><span>How long</span><span class="seg small"><button class="${on ? '' : 'on'}" data-act="course" data-on="0">Ongoing</button><button class="${on ? 'on' : ''}" data-act="course" data-on="1">Number of days</button></span></div>${row}</div>`;
}

// ---------- screens ----------
const DOSIS_LOGO = "<svg viewBox=\"156.434 308.327 2925.622 937.699\" aria-hidden=\"true\" style=\"display:block;height:.763em;width:auto\"><path d=\"M1610.679 675.5A366.562 366.562 0 1 1 1397.64 462.462A151.513 151.513 0 0 0 1341.751 567.223A249.262 249.262 0 1 0 1505.918 731.39A151.513 151.513 0 0 0 1610.679 675.5Z\" fill=\"currentColor\"/><path d=\"M1595.322 580.456A102.638 102.638 0 0 1 1390.047 580.456A102.638 102.638 0 0 1 1595.322 580.456Z\" fill=\"#C8F031\"/><path d=\"M479.639 1193.546Q366.772 1193.546 299.67 1110.44Q232.568 1027.335 232.568 885.831Q232.568 744.889 299.67 661.783Q366.772 578.678 479.639 578.678Q542.529 578.678 591.101 608.438Q639.673 638.199 663.818 688.736L667.188 688.736L667.188 373.722L807.007 373.722L807.007 1184L669.995 1184L669.995 1082.364L667.749 1082.364Q643.042 1133.463 593.347 1163.504Q543.652 1193.546 479.639 1193.546ZM521.753 693.79Q454.37 693.79 415.063 745.731Q375.757 797.672 375.757 886.393Q375.757 975.675 414.783 1027.335Q453.809 1078.995 521.753 1078.995Q588.013 1078.995 627.881 1026.773Q667.749 974.552 667.749 886.393Q667.749 798.795 627.881 746.292Q588.013 693.79 521.753 693.79Z\" fill=\"currentColor\"/><path d=\"M1749.731 759.488Q1749.731 677.506 1815.991 626.969Q1882.251 576.432 1990.625 576.432Q2095.068 576.432 2160.486 627.811Q2225.903 679.19 2228.711 761.734L2098.438 761.734Q2095.068 722.989 2065.869 701.09Q2036.67 679.19 1987.817 679.19Q1941.772 679.19 1913.696 699.125Q1885.62 719.059 1885.62 751.627Q1885.62 801.041 1970.972 821.817L2077.1 845.401Q2166.382 866.178 2204.565 903.8Q2242.749 941.422 2242.749 1007.682Q2242.749 1091.91 2171.997 1143.851Q2101.245 1195.792 1988.379 1195.792Q1877.197 1195.792 1809.534 1144.974Q1741.87 1094.156 1734.57 1008.805L1872.144 1008.805Q1878.32 1049.796 1909.485 1071.695Q1940.649 1093.595 1993.433 1093.595Q2044.531 1093.595 2074.011 1074.222Q2103.491 1054.85 2103.491 1021.72Q2103.491 995.89 2085.242 980.448Q2066.992 965.006 2023.755 953.775L1915.381 928.507Q1749.731 889.762 1749.731 759.488Z\" fill=\"currentColor\"/><path d=\"M2300.895 1184L2300.895 588.785L2440.714 588.785L2440.714 1184ZM2293.033 434.928Q2293.033 402.921 2315.494 380.741Q2337.955 358.561 2370.523 358.561Q2403.092 358.561 2425.833 380.741Q2448.575 402.921 2448.575 434.928Q2448.575 466.373 2425.833 488.553Q2403.092 510.733 2370.523 510.733Q2337.955 510.733 2315.494 488.553Q2293.033 466.373 2293.033 434.928Z\" fill=\"currentColor\"/><path d=\"M2512.903 759.488Q2512.903 677.506 2579.163 626.969Q2645.423 576.432 2753.797 576.432Q2858.24 576.432 2923.658 627.811Q2989.075 679.19 2991.883 761.734L2861.609 761.734Q2858.24 722.989 2829.041 701.09Q2799.842 679.19 2750.989 679.19Q2704.944 679.19 2676.868 699.125Q2648.792 719.059 2648.792 751.627Q2648.792 801.041 2734.144 821.817L2840.271 845.401Q2929.554 866.178 2967.737 903.8Q3005.921 941.422 3005.921 1007.682Q3005.921 1091.91 2935.169 1143.851Q2864.417 1195.792 2751.551 1195.792Q2640.369 1195.792 2572.706 1144.974Q2505.042 1094.156 2497.742 1008.805L2635.315 1008.805Q2641.492 1049.796 2672.657 1071.695Q2703.821 1093.595 2756.604 1093.595Q2807.703 1093.595 2837.183 1074.222Q2866.663 1054.85 2866.663 1021.72Q2866.663 995.89 2848.414 980.448Q2830.164 965.006 2786.927 953.775L2678.553 928.507Q2512.903 889.762 2512.903 759.488Z\" fill=\"currentColor\"/></svg>";
function wordmark(px) {
  // The official logo drawing from the brand book (letters as shapes, same on every device). Same width as the old typed version.
  return `<div class="wordmark" role="img" aria-label="dosis" style="font-size:${px}px">${DOSIS_LOGO}</div>`;
}
// The big mark uses exactly the same shape as the app icon (png.js): ring r 25, line 4.8, dot at 67.7/32.3
function brandMark(px, check) {
  const tick = check ? '<path d="M41.5 50.5l6 6 11-12" fill="none" stroke="#C8F031" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>' : '';
  return `<svg width="${px}" height="${px}" viewBox="22 22 56 56" aria-hidden="true" style="display:block"><circle cx="50" cy="50" r="25" fill="none" stroke="#FFFFFF" stroke-width="4.8"/><circle cx="67.7" cy="32.3" r="8.2" fill="#0B0B0F"/><circle cx="67.7" cy="32.3" r="5.6" fill="#C8F031"/>${tick}</svg>`;
}
function header(title, date = true, ymd) {
  const d = ymd || today(), other = d !== today();
  const h1 = other ? `<div class="title-row"><h1 class="title">${title}</h1><button class="cal-today" data-act="day-today">Today</button></div>` : `<h1 class="title" style="margin-top:32px">${title}</h1>`;
  return `<div class="head"><div style="display:flex;align-items:center;justify-content:space-between;gap:12px">${wordmark(26)}<div class="head-r">${date ? `<p class="eyebrow">${esc(fmtLongDate(d))}</p>` : ''}<button class="ai-btn" data-act="talk" aria-label="Ask dosis to change something">${I.ai()}</button></div></div>${h1}</div>`;
}

// ---------- other days: swipe left for the next day, right for the day before (front page and Tablets) ----------
const DAYS_AHEAD = 365;
function viewDay() { const t = today(); return ui.day && ui.day !== t ? ui.day : t; }
function firstDay() { const t = today(); return state.since && state.since < t ? state.since : t; }
function dayWord(ymd) { return relDay(ymd) || ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][L.weekdayOf(ymd)]; }
function takenText(i, ymd) {
  if (i.takenAt) return i.takenAt === 'done' ? ' · taken' : ' · taken ' + i.takenAt;
  return ymd < today() ? ' · not taken' : '';
}

function todayCheckCard() {
  const it = L.itemsFor(state, today()).find(i => i.kind === 'bp');
  if (!it) return '';
  const r = readingOn(today());
  return `<div class="list"><p class="label">Today's check</p><button class="item row-btn" data-act="bp-open" data-ymd="${today()}">
      ${it.takenAt ? `<span class="check">${I.check()}</span>` : '<span class="dot-empty"></span>'}
      <span class="row-text"><span class="row-title">Blood pressure</span><span class="row-sub">${r ? esc(readingText(r)) : 'Tap to log it'}</span></span>
      <span class="row-time">${it.eff}</span></button></div>`;
}

// Small trend line with a soft fill underneath. With no readings it shows a faint sample wave.
function spark(vals, color, id) {
  const H = 34;
  let pts;
  if (vals.length < 2) pts = [[0, 22], [16, 16], [33, 20], [50, 11], [67, 17], [84, 9], [100, 14]];
  else {
    const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
    pts = vals.map((v, i) => [i / (vals.length - 1) * 100, 28 - (v - lo) / span * 22]);
  }
  const line = pts.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const faint = vals.length < 2;
  return `<svg class="sp" viewBox="0 0 100 ${H}" preserveAspectRatio="none" width="100%" height="${H}" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="${faint ? 0.12 : 0.3}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    <polygon points="0,${H} ${line} 100,${H}" fill="url(#${id})"/>
    <polyline points="${line}" fill="none" stroke="${color}" stroke-opacity="${faint ? 0.45 : 1}" stroke-width="2.4" ${faint ? 'stroke-dasharray="4 4"' : ''} stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
}
function healthTiles() {
  const list = readings();
  const bps = list.filter(r => r.sys), ws = list.filter(r => r.weight);
  const b = bps[0], w = ws[0];
  const check = L.itemsFor(state, today()).find(i => i.kind === 'bp' && !i.takenAt);
  const heart = '<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-9.3-9.2C1.4 7.3 3.6 4 7 4c2 0 3.5 1.1 5 3 1.5-1.9 3-3 5-3 3.4 0 5.6 3.3 4.3 6.8C19.5 15.4 12 20 12 20z" fill="#FFF"/><path d="M5 12h3.5l1.5-3 2.5 6 1.5-3H19" fill="none" stroke="#FF7A5C" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const scale = '<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="#0B0B0F" stroke-width="2"/><path d="M8.5 9.5a5 5 0 0 1 7 0" fill="none" stroke="#0B0B0F" stroke-width="2" stroke-linecap="round"/><path d="M12 9.5l1.5-1.8" stroke="#0B0B0F" stroke-width="2" stroke-linecap="round"/></svg>';
  const tile = (o) => `<button class="tile" data-act="${o.has ? 'health' : 'bp-open'}" data-kind="${o.kind}" data-mode="${o.kind}" data-ymd="${today()}">
      <span class="top"><span class="ic" style="background:${o.color}">${o.icon}</span>${o.title}</span>
      ${o.has ? `<span class="v">${o.value}</span><span class="s">${o.due ? '<b class="due">Due today</b>' : o.sub}</span>` : `<span class="add-pill" style="background:${o.color};color:${o.ink}">${I.plus(o.ink, 14)} ${o.due ? 'Due today' : 'Add reading'}</span>`}
      ${spark(o.vals, o.line, o.id)}</button>`;
  return `<div class="list"><p class="label">Health</p><div class="tiles">
    ${tile({ kind: 'bp', has: !!b, title: 'Blood pressure', icon: heart, color: '#FF7A5C', ink: '#FFFFFF', line: '#FF7A5C', id: 'spbp', due: !!check, value: b ? `${b.sys}<small>/${b.dia}</small>` : '', sub: b ? esc(L.bpCategory(b.sys, b.dia).split(' · ')[0]) + ' · ' + esc(fmtShortDate(b.date)) : '', vals: bps.slice(0, 8).reverse().map(r => r.sys) })}
    ${tile({ kind: 'w', has: !!w, title: 'Weight', icon: scale, color: '#C8F031', ink: '#0B0B0F', line: '#0B0B0F', id: 'spw', due: false, value: w ? `${w.weight}<small> ${w.unit || 'lb'}</small>` : '', sub: w ? (bmiBadge(w) || esc(fmtShortDate(w.date))) : '', vals: ws.slice(0, 8).reverse().map(r => r.weight) })}
  </div></div>`;
}

// BMI as a small gauge: grey = low, chartreuse = healthy, coral = high, with a dot where you are
// marker sits inside its own band: low 15–18.5, healthy 18.5–25, high 25–35
function bmiGauge(v, marker, low) {
  const band = (val, a, b2, x0, x1) => x0 + Math.max(0, Math.min(1, (val - a) / (b2 - a))) * (x1 - x0);
  const x = v < 18.5 ? band(v, 15, 18.5, 1, 8) : v < 25 ? band(v, 18.5, 25, 10.5, 17.5) : band(v, 25, 35, 20, 27);
  return `<svg width="28" height="12" viewBox="0 0 28 12" aria-hidden="true" style="flex-shrink:0"><rect x="0" y="4" width="8.5" height="4" rx="2" fill="${low || '#D1D1D6'}"/><rect x="9.75" y="4" width="8.5" height="4" rx="2" fill="#C8F031"/><rect x="19.5" y="4" width="8.5" height="4" rx="2" fill="#FF7A5C"/><rect x="${(x - 1.1).toFixed(1)}" y="0" width="2.2" height="12" rx="1.1" fill="${marker === '#0B0B0F' ? '#FFFFFF' : marker}"/></svg>`;
}
// Blood pressure on the European bands: optimal, normal, high normal, high
function bpGauge(sys, dia) {
  const lvl = sys >= 140 || dia >= 90 ? 3 : sys >= 130 || dia >= 85 ? 2 : sys >= 120 || dia >= 80 ? 1 : 0;
  const ranges = [[90, 120], [120, 130], [130, 140], [140, 180]];
  const [lo, hi] = ranges[lvl];
  const frac = Math.max(0.1, Math.min(0.9, (sys - lo) / (hi - lo)));
  const segW = 9.25, gap = 1.33;
  const x = lvl * (segW + gap) + frac * segW;
  const fills = ['#C8F031', '#C8F031', '#FF7A5C', '#FF7A5C'], ops = [1, 0.55, 0.55, 1];
  const segs = fills.map((f, i) => `<rect x="${(i * (segW + gap)).toFixed(2)}" y="4" width="${segW}" height="4" rx="2" fill="${f}" fill-opacity="${ops[i]}"/>`).join('');
  return `<svg width="41" height="12" viewBox="0 0 41 12" aria-hidden="true" style="flex-shrink:0">${segs}<rect x="${(x - 1.1).toFixed(1)}" y="0" width="2.2" height="12" rx="1.1" fill="#FFFFFF"/></svg>`;
}
function bmiBadge(w) {
  const b = w && L.bmi(w.weight, w.unit || 'lb', state.settings.heightIn);
  if (!b) return '';
  return `<span class="bmi">${bmiGauge(b.v, '#111111')}BMI ${b.v} · ${b.label}</span>`;
}

// The round tick: tap to mark as taken, tap again to undo a mistake
function circ(i, ymd) {
  if (ymd && ymd > today()) return `<span class="circ" style="opacity:.35" aria-hidden="true"><span class="dot-empty"></span></span>`;
  return `<button class="circ" data-act="cal-toggle" data-key="${i.key}" data-ymd="${ymd || today()}" aria-label="${i.takenAt ? 'Mark as not taken' : 'Mark as taken'}">${i.takenAt ? `<span class="check">${I.check()}</span>` : '<span class="dot-empty"></span>'}</button>`;
}

function todayPillsCard(ymd) {
  const t = today(), d = ymd || t;
  const items = L.itemsFor(state, d).filter(i => i.kind === 'pill');
  const label = d === t ? "Today's tablets" : `${dayWord(d)}'s tablets`;
  if (!items.length) return d === t || !state.pills.length ? '' : `<div class="list"><p class="label">${label}</p><p class="note" style="text-align:left;margin:6px 0 0">No tablets this day</p></div>`;
  const rows = items.map(i => `<div class="item"><div class="row-btn">${circ(i, d)}<button class="row-main" data-act="tab" data-tab="pill">
      <span class="row-text"><span class="row-title">${esc(i.name)}</span><span class="row-sub">${medCount(i.pills.length)}${d === t ? (i.takenAt ? ' · taken ' + i.takenAt : '') : takenText(i, d)}</span></span>
      <span class="row-time">${i.eff}</span></button></div></div>`).join('');
  return `<div class="list"><p class="label">${label}</p>${rows}</div>`;
}

// Compact dark card: the logo on the left, the words on the right
function emptyHero(text, sub, cta) {
  return `<div class="hero slim"><div class="slim-row">${brandMark(56)}<div><p class="name">${text}</p><p class="sub">${sub}</p></div></div>${cta ? `<button class="btn lime" style="width:100%" data-act="tab" data-tab="set">${cta}</button>` : ''}</div>`;
}
function doneHero(text, rows = '', sub) {
  return `<div class="hero slim"><div class="slim-row">${brandMark(56, true)}<div><p class="name">${text}</p><p class="sub">${sub || 'Nothing left today'}</p></div></div>${rows}</div>`;
}
// (19 Dec) "All done" only when nothing at all is left today; otherwise it names what is done and what is still to come
function leftToday(kind) { return L.itemsFor(state, now().ymd).filter(i => i.kind === kind && !i.takenAt).length; }
// Today's other injections, inside the black card: waiting ones first, then the ones already taken
function heroRows(list, narrow, ymd) {
  if (!list.length) return '';
  const d = ymd || today();
  return `<div class="hero-rows${narrow ? ' narrow' : ''}">${list.map(i => `<div class="hero-row">${circ(i, d)}
      <span class="row-text"><span class="row-title">${esc(i.name)}</span><span class="row-sub">${esc(i.detail)}${d === today() ? (i.takenAt ? ' · taken ' + i.takenAt : '') : takenText(i, d)}</span></span>
      ${i.takenAt ? '' : `<span class="row-time">${i.eff}</span>`}</div>`).join('')}</div>`;
}

// The black card for a day other than today
function otherInjHero(ymd) {
  const past = ymd < today();
  const items = L.itemsFor(state, ymd).filter(i => i.kind === 'inj');
  if (!state.injections.length) return emptyHero('No injections yet', 'Add them in Settings', 'Go to Settings');
  if (!items.length) {
    if (past) return emptyHero('No injections', 'Nothing was due this day');
    const nx = nextInjection(ymd);
    return emptyHero('No injections', nx ? `Next: ${esc(nx.item.name)} · ${fmtShortDate(nx.ymd)} ${nx.item.eff}` : 'A free day');
  }
  if (past) {
    const missed = items.filter(i => !i.takenAt).length;
    const name = !missed ? 'All done' : missed === items.length ? 'Not taken' : `${missed} of ${items.length} not taken`;
    const sub = !missed ? (items.length === 1 ? 'Taken' : 'Every injection taken') : 'Tap the circle to fix it';
    return `<div class="hero slim"><div class="slim-row">${brandMark(56, !missed)}<div><p class="name">${name}</p><p class="sub">${sub}</p></div></div>${heroRows(items, true, ymd)}</div>`;
  }
  if (items.length === 1) { const x = items[0]; return `<div class="hero slim"><div class="slim-row">${brandMark(56)}<div><p class="name">${esc(x.name)}</p><p class="sub">${esc(x.detail)} · ${x.eff}</p></div></div></div>`; }
  return `<div class="hero slim"><div class="slim-row">${brandMark(56)}<div><p class="name">${items.length} injections</p><p class="sub">Coming up</p></div></div>${heroRows(items, true, ymd)}</div>`;
}

function viewInjections() {
  const n = now();
  const day = viewDay();
  if (day !== n.ymd) return `<div class="screen front days">${header('Injections', true, day)}<div class="front-body day-pane">${otherInjHero(day)}
    ${todayPillsCard(day)}
    ${healthTiles()}
  </div></div>`;
  const items = L.itemsFor(state, n.ymd).filter(i => i.kind === 'inj');
  const pending = items.filter(i => !i.takenAt);
  const taken = items.filter(i => i.takenAt);
  let hero;
  if (!state.injections.length) hero = emptyHero('No injections yet', 'Add them in Settings', 'Go to Settings');
  else if (!items.length) { const nx = nextInjection(); hero = emptyHero('No injections today', nx ? `Next: ${esc(nx.item.name)} · ${L.daysBetween(n.ymd, nx.ymd) === 1 ? 'tomorrow' : fmtShortDate(nx.ymd)} ${nx.item.eff}` : 'A free day'); }
  else if (!pending.length) { const p = leftToday('pill'); hero = p ? doneHero('Injections done for today', heroRows(taken, true), 'Tablets still to come') : doneHero('All done for today', heroRows(taken, true)); }
  else {
    const next = pending[0];
    const mins = L.toMin(next.eff) - n.min;
    let num, unit, fill;
    ({ num, unit, fill } = countdown(mins));
    hero = `<div class="hero slim"><div class="slim-row">${ring(Math.max(fill, 0.03), num, unit)}
      <button class="slim-text" data-act="edit-inj" data-id="${next.id}" aria-label="Change dose"><p class="name">${esc(next.name)}</p><p class="sub">${esc(next.detail)} · ${next.eff}</p></button>
      <button class="btn lime slim-btn" data-act="take" data-key="${next.key}">Log it</button></div>
      ${heroRows([...pending.slice(1), ...taken])}
    </div>`;
  }
  return `<div class="screen front days">${header('Injections')}<div class="front-body day-pane">${hero}
    ${todayPillsCard()}
    ${healthTiles()}
  </div></div>`;
}

// (20 Dec) the ring: time to go, "Now" for the first 15 minutes, then how late it is
function countdown(mins) {
  const hm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  if (mins > 0) return mins < 60 ? { num: String(mins), unit: mins === 1 ? 'minute to go' : 'minutes to go', fill: 1 - mins / 720 } : { num: hm(mins), unit: 'hours to go', fill: 1 - mins / 720 };
  const late = -mins;
  if (late < 15) return { num: 'Now', unit: "it's time", fill: 1 };
  return late < 60 ? { num: String(late), unit: 'minutes late', fill: 1 } : { num: hm(late), unit: 'hours late', fill: 1 };
}
// (19 Dec) a moment of the day counts medicines, not pills: "2 capsules of Omega-3" is one medicine
function medCount(n) { return `${n} ${n === 1 ? 'medicine' : 'medicines'}`; }
function pillLines(pills, ymd) {
  const t = ymd || today();
  return pills.map(p => { const c = L.courseInfo(p, t); const left = c && !c.done && !c.notStarted ? leftText(c) : ''; return `<div class="pill-line">${I.pill('currentColor')}<span>${esc(p.name)}</span><span class="amt">${esc(p.amount || '')}${p.amount && left ? ' · ' : ''}${left}</span></div>`; }).join('');
}

// The Tablets page for a day other than today
function otherPillsView(ymd) {
  const past = ymd < today();
  const items = L.itemsFor(state, ymd).filter(i => i.kind === 'pill');
  let hero;
  if (!state.pills.length) hero = emptyHero('No tablets yet', 'Add them in Settings', 'Go to Settings');
  else if (!items.length) hero = emptyHero('No tablets', past ? 'Nothing was due this day' : 'Nothing due this day');
  else if (past) {
    const missed = items.filter(i => !i.takenAt).length;
    hero = `<div class="hero slim"><div class="slim-row">${brandMark(56, !missed)}<div><p class="name">${!missed ? 'All taken' : `${missed} of ${items.length} not taken`}</p><p class="sub">${!missed ? 'Every tablet ticked off' : 'Tap a circle below to fix it'}</p></div></div></div>`;
  } else {
    const total = items.reduce((s, i) => s + i.pills.length, 0);
    hero = `<div class="hero slim"><div class="slim-row">${brandMark(56)}<div><p class="name">Coming up</p><p class="sub">${items.length} ${items.length === 1 ? 'time' : 'times'} · ${total} ${total === 1 ? 'tablet' : 'tablets'}</p></div></div></div>`;
  }
  const rows = items.map(i => {
    const open = ui.open.has(i.key);
    return `<div class="item${open ? ' open' : ''}">
      <div class="row-btn">${circ(i, ymd)}<button class="row-main" data-act="fold" data-id="${i.key}" aria-expanded="${open}">
        <span class="row-text"><span class="row-title">${esc(i.name)}</span><span class="row-sub">${i.eff}${takenText(i, ymd)}</span></span>
        ${I.chev()}
      </button></div>
      <div class="fold-list">${pillLines(i.pills, ymd)}</div>
    </div>`;
  }).join('');
  return `<div class="screen days">${header('Tablets', true, ymd)}<div class="day-pane">${hero}${items.length ? `<div class="list"><p class="label">${esc(dayWord(ymd))}</p>${rows}</div>` : ''}</div></div>`;
}

function viewPills() {
  const n = now();
  if (viewDay() !== n.ymd) return otherPillsView(viewDay());
  const items = L.itemsFor(state, n.ymd).filter(i => i.kind === 'pill');
  const pending = items.filter(i => !i.takenAt);
  let hero;
  if (!state.pills.length) hero = emptyHero('No tablets yet', 'Add them in Settings', 'Go to Settings');
  else if (!pending.length) { const j = leftToday('inj'); hero = j ? doneHero('Tablets done for today', '', `${j === 1 ? 'An injection' : j + ' injections'} still to come`) : doneHero('All done for today'); }
  else {
    const next = pending[0];
    const mins = L.toMin(next.eff) - n.min;
    let num, unit, fill;
    ({ num, unit, fill } = countdown(mins));
    hero = `<div class="hero slim"><div class="slim-row">${ring(Math.max(fill, 0.03), num, unit)}
      <div class="slim-text"><p class="name">${esc(next.name.replace(/ tablets$/, ''))}</p><p class="sub">${medCount(next.pills.length)} · ${next.eff}</p></div>
      <button class="btn lime slim-btn" data-act="take" data-key="${next.key}">Log it</button></div>
    </div>`;
  }
  // Every moment of the day, ticked or not, in time order
  const rows = items.map(i => {
    const open = ui.open.has(i.key);
    return `<div class="item${open ? ' open' : ''}">
      <div class="row-btn">${circ(i)}<button class="row-main" data-act="fold" data-id="${i.key}" aria-expanded="${open}">
        <span class="row-text"><span class="row-title">${esc(i.name)}</span><span class="row-sub">${i.eff}${i.takenAt ? ' · taken ' + i.takenAt : ''}</span></span>
        ${I.chev()}
      </button></div>
      <div class="fold-list">${pillLines(i.pills)}</div>
    </div>`;
  }).join('');
  return `<div class="screen days">${header('Tablets')}<div class="day-pane">${hero}${items.length ? `<div class="list"><p class="label">Today</p>${rows}</div>` : ''}</div></div>`;
}

function pushSupported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }

// ---------- backup: one file kept somewhere safe (iCloud Drive on an iPhone), so a lost phone loses nothing ----------
// iPhone and iPad show "Save to Files" in their share sheet; other phones and computers get plain words instead.
const APPLE_PHONE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function backupBlock() {
  const last = state.settings.lastBackup;
  const has = (state.injections || []).length + (state.pills || []).length + ((state.health || {}).readings || []).length + ((state.body || {}).tests || []).length > 0;
  const due = has && (!last || L.daysBetween(last, today()) >= 14);   // nothing saved yet means nothing to back up: no red Due
  const r = ui.restore;
  const count = s => [(s.injections || []).length + (s.pills || []).length, ((s.health || {}).readings || []).length, ((s.body || {}).tests || []).length];
  const less = r ? ['medicines', 'readings', 'blood tests'].map((w, i) => { const a = count(state)[i], b = count(r.state)[i]; return b < a ? `${b} ${w} (this phone has ${a})` : ''; }).filter(Boolean) : [];   // a file that holds less than the phone would quietly erase the rest
  const ask = r ? `<div class="grow" style="flex-direction:column;align-items:stretch;gap:12px;padding:14px 0"><span>Replace everything on this phone with the backup from ${esc(fmtShortDate(r.savedOn))}? This can't be undone.</span>${less.length ? `<span style="color:#C0392B;font-weight:600">Careful: this file holds only ${esc(less.join(', '))}.</span>` : ''}<span class="btnrow"><button class="btn outline" data-act="restore-no" style="flex:1">Cancel</button><button class="btn black" data-act="restore-yes" style="flex:1">Restore</button></span></div>` : '';
  return `<div><p class="label" style="margin-left:4px">Backup</p><div class="group">
      <button class="grow" data-act="backup-save" style="min-height:60px"><span class="main"><span style="font-weight:600">Save backup</span><small>${last ? 'Last saved ' + esc(fmtShortDate(last)) : 'Not saved yet'}${due ? ' · <b class="due">Due</b>' : ''}</small></span>${I.right()}</button>
      <label class="grow" style="cursor:pointer"><span>Restore from backup</span>${I.right()}<input type="file" accept=".json,application/json" data-restore style="position:absolute;width:1px;height:1px;opacity:0;pointer-events:none"></label>
      ${ask}
    </div><p class="note" style="text-align:left;margin:8px 4px 0">${APPLE_PHONE ? "Tap Save backup, then Save to Files, then pick iCloud Drive and tap Save. It's safe there even if you lose your phone." : "Tap Save backup and keep the file somewhere safe, like Drive or your own email. Then it's there even if you lose your phone."} dosis reminds you every two weeks.</p></div>`;
}
async function saveBackup() {
  const day = today();
  const text = JSON.stringify({ app: 'dosis', kind: 'backup', version: 1, savedOn: day, state }, null, 1);
  const name = `dosis-backup-${day}.json`;
  const file = new File([text], name, { type: 'application/json' });
  const done = () => { state.settings.lastBackup = day; save(); render(); toast('Backup saved'); };
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); done(); }
    catch (e) { if (!e || e.name !== 'AbortError') toast('Could not save the backup'); }
    return;
  }
  // computers: a normal download
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  done();
}
function readBackup(input) {
  const f = input.files && input.files[0];
  input.value = '';
  if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const b = JSON.parse(rd.result);
      const st = b && b.app === 'dosis' && b.state;
      const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
      const plain = x => x.id == null || /^[A-Za-z0-9_-]{1,40}$/.test(String(x.id));   // ids are plain words, never markup
      const list = (x, need) => (x == null ? !need : Array.isArray(x) && x.every(e => isObj(e) && plain(e)));   // every entry must be a real entry: one broken one used to leave the app blank
      if (!isObj(st) || !isObj(st.settings) || !list(st.injections, true) || !list(st.pills, true)
        || (st.log != null && !isObj(st.log)) || (st.later != null && !isObj(st.later))
        || (st.health != null && (!isObj(st.health) || !list(st.health.readings)))
        || (st.body != null && (!isObj(st.body) || !list(st.body.tests)))) throw new Error('not a backup');
      ui.restore = { savedOn: b.savedOn || today(), state: st };
    } catch (_) { ui.restore = null; toast('That file is not a dosis backup'); }
    render();
  };
  rd.readAsText(f);
}

function viewSettings() {
  const s = state.settings;
  const timeRow = (k, label) => `<label class="grow"><span>${label}</span><input class="time-in" type="time" value="${s[k]}" data-set="${k}"></label>`;
  const t = today();
  const finished = x => { const c = L.courseInfo(x, t); return !!(c && c.done); };
  const live = x => !x.paused && !finished(x);
  const dayOf = x => { const c = L.courseInfo(x, t); return c && !c.done ? (c.notStarted ? ` · starts ${fmtShortDate(x.course.start)}` : ` · ${leftText(c)}`) : ''; };
  const docTick = (kind, x) => { const on = x.doctor !== false; return `<button class="dr-tg${on ? ' on' : ''}" data-act="doc" data-kind="${kind}" data-id="${x.id}" aria-pressed="${on}" aria-label="${on ? 'On' : 'Not on'} the doctor list">${on ? I.check('#C8F031', 14) : ''}</button>`; };
  const injRows = state.injections.filter(live).map(x => `<div class="grow drow">${docTick('inj', x)}<button class="grow-main" data-act="edit-inj" data-id="${x.id}"><span class="main"><span>${esc(x.name)}</span><small>${esc(L.fmtAmount(x))} · ${x.time} · ${esc(L.repeatText(x))}${dayOf(x)}</small></span>${I.right()}</button></div>`).join('');
  const firstMoment = p => L.MOMENTS.findIndex(m => L.momentsOf(p).includes(m));
  const pillRows = state.pills.filter(live).sort((x, y) => firstMoment(x) - firstMoment(y)).map(p => `<div class="grow drow">${docTick('pill', p)}<button class="grow-main" data-act="edit-pill" data-id="${p.id}"><span class="main"><span>${esc(p.name)}</span><small>${esc(p.amount || '')}${p.amount ? ' · ' : ''}${L.momentsText(p)}${dayOf(p)}</small></span>${I.right()}</button></div>`).join('');
  const paused = [...state.injections.filter(x => !live(x)).map(x => ['edit-inj', x, 'Injection']), ...state.pills.filter(p => !live(p)).map(p => ['edit-pill', p, 'Tablet'])];
  const pOpen = ui.open.has('paused');
  const pausedBlock = paused.length ? `<div><div class="group"><div class="${pOpen ? 'open' : ''}">
      <button class="grow fold-p" data-act="fold" data-id="paused" aria-expanded="${pOpen}" style="width:100%;border:none;background:transparent;padding:0"><span>Paused and finished · ${paused.length}</span>${pOpen ? I.chev().replace('class="chev"', 'class="chev" style="transform:rotate(180deg)"') : I.chev()}</button>
      <div class="fold-list" style="padding:0">${paused.map(([act, x, kind]) => `<button class="grow" data-act="${act}" data-id="${x.id}" style="border-top:1px solid #E5E5EA"><span class="main"><span>${esc(x.name)}</span><small>${kind} · ${finished(x) && !x.paused ? 'course finished · tap to restart' : 'tap to switch back on'}</small></span>${I.right()}</button>`).join('')}</div>
    </div></div></div>` : '';
  let rem;
  if (!pushSupported()) rem = `<div class="grow"><span>Reminders</span><span class="val">Open dosis from your Home Screen</span></div>`;
  else if (Notification.permission === 'denied') rem = `<div class="grow"><span>Reminders</span><span class="val">Blocked in ${APPLE_PHONE ? 'iPhone' : 'phone'} Settings</span></div>`;
  else if (subscribed && Notification.permission === 'granted') rem = `<div class="grow"><span>Reminders</span><span class="val">On</span></div><button class="grow" data-act="test"><span>Send a test reminder</span>${I.right()}</button>`;
  else rem = `<button class="grow add" data-act="enable-push">Turn on reminders</button>`;
  const np = L.notifyPrefs(state);
  const kindRows = (k, label) => `<div class="grow"><span>${label}</span>${toggle('notify', k, np[k], label + ' reminders')}</div>${np[k] ? `<div class="grow" style="padding-left:16px"><span style="color:#6E6E73">Sound</span>${toggle('notify', k + 'Sound', np[k + 'Sound'], label + ' sound')}</div>` : ''}`;
  const order = [1, 2, 3, 4, 5, 6, 0], bpDay = Number.isInteger(state.settings.bpDay) ? state.settings.bpDay : 0;
  const bpDayRow = np.bp ? `<div class="grow" style="padding-left:16px;min-height:60px"><span style="color:#6E6E73">Day</span><span class="chips">${order.map(i => `<button class="chip${bpDay === i ? ' on' : ''}" data-act="bp-day" data-i="${i}" aria-pressed="${bpDay === i}" aria-label="${L.DAY_SHORT[i]}">${L.DAY_LETTERS[i]}</button>`).join('')}</span></div>` : '';
  rem = kindRows('inj', 'Injections') + kindRows('pill', 'Tablets') + kindRows('bp', 'Blood pressure check') + bpDayRow + rem;
  const lastBp = readings().find(r => r.sys), lastW = readings().find(r => r.weight);
  const healthBlock = `<div><p class="label" style="margin-left:4px">Health</p><div class="group">
      <button class="grow" data-act="health" data-kind="bp"><span class="main"><span>Blood pressure</span><small>${lastBp ? `${lastBp.sys}/${lastBp.dia} · ${esc(fmtShortDate(lastBp.date))}` : 'No readings yet'}</small></span>${I.right()}</button>
      <button class="grow" data-act="health" data-kind="w"><span class="main"><span>Weight</span><small>${lastW ? `${lastW.weight} ${lastW.unit || 'lb'} · ${esc(fmtShortDate(lastW.date))}` : 'No readings yet'}</small></span>${I.right()}</button>
      <label class="grow"><span>Height</span><span class="ht"><select data-ht="ft" aria-label="Feet">${[4, 5, 6, 7].map(f => `<option value="${f}"${Math.floor((state.settings.heightIn || 0) / 12) === f ? ' selected' : ''}>${f} ft</option>`).join('')}${state.settings.heightIn ? '' : '<option value="" selected>ft</option>'}</select><select data-ht="in" aria-label="Inches">${[...Array(12).keys()].map(i => `<option value="${i}"${state.settings.heightIn && state.settings.heightIn % 12 === i ? ' selected' : ''}>${i} in</option>`).join('')}${state.settings.heightIn ? '' : '<option value="" selected>in</option>'}</select></span></label>
      <button class="grow add" data-act="bp-open" data-ymd="${today()}">${I.plus('#0B0B0F', 18)} Add a reading</button>
    </div></div>`;
  return `<div class="screen">
    ${header('Settings', false)}
    <div class="group"><button class="grow" data-act="doctor" style="min-height:60px"><span class="doc-ic">${I.check('#C8F031', 14)}</span><span class="main" style="flex:1"><span style="font-weight:600">Show my doctor</span><small>Your medicines on one clear page · the ticked ones below</small></span>${I.right()}</button></div>
    ${backupBlock()}
    <div><p class="label" style="margin-left:4px">Times</p><div class="group">${timeRow('morning', 'Morning')}${timeRow('noon', 'Noon')}${timeRow('dinner', 'Dinner')}${timeRow('bed', 'Bedtime')}</div></div>
    <div><p class="label" style="margin-left:4px">Injections</p><div class="group">${injRows}<button class="grow add" data-act="new-inj">${I.plus('#0B0B0F', 18)} Add injection</button></div></div>
    <div><p class="label" style="margin-left:4px">Tablets</p><div class="group">${pillRows}<button class="grow add" data-act="new-pill">${I.plus('#0B0B0F', 18)} Add tablet</button></div></div>
    ${pausedBlock}
    ${healthBlock}
    <div><p class="label" style="margin-left:4px">Reminders</p><div class="group">${rem}</div></div>
    <p class="note" style="text-align:left;margin:0 4px">Your list stays private to this phone.</p>
    <p class="note credit" style="text-align:left;margin:0 4px"><span>Made by</span> <a href="https://unfunded.ai/" target="_blank" rel="noopener">unfunded.ai</a></p>
  </div>`;
}

/* The credit link in the app on an iPhone or iPad Home Screen. There the phone shows an outside link in a sheet over the app.
   This hands the link to Safari instead, so the app stays as it was. Everywhere else the link opens a new tab by itself.
   iOS 17.4 and later know the address x-safari-https. If Safari did not come up, the next tap opens the link the old way. */
let creditOldWay = false;
document.addEventListener('click', e => {
  const a = e.target.closest ? e.target.closest('.credit a') : null;
  if (!a || creditOldWay || navigator.standalone !== true || typeof Promise.withResolvers !== 'function') return;
  e.preventDefault();
  let left = false;
  const gone = () => { left = true; };
  const signs = [[document, 'visibilitychange'], [window, 'pagehide'], [window, 'blur']];
  signs.forEach(([on, what]) => on.addEventListener(what, gone));
  setTimeout(() => {
    signs.forEach(([on, what]) => on.removeEventListener(what, gone));
    if (!left && !document.hidden) creditOldWay = true;
  }, 1500);
  location.href = 'x-safari-' + a.href;
}, true);

// ---------- health: blood pressure and weight ----------
function readings() { return ((state.health || {}).readings || []).slice().sort((x, y) => (y.date + y.time).localeCompare(x.date + x.time)); }
function readingOn(ymd) { return readings().find(r => r.date === ymd && r.sys); }
function readingText(r) {
  const parts = [];
  if (r.sys) parts.push(`${r.sys}/${r.dia}`);
  if (r.pulse) parts.push(`pulse ${r.pulse}`);
  if (r.weight) parts.push(`${r.weight} ${r.unit || 'lb'}`);
  return parts.join(' · ');
}
function viewBpForm() {
  const b = ui.bp, unit = b.unit, isW = b.mode === 'w';
  const f = (k, label, ph) => `<label class="bp-field"><span>${label}</span><input type="number" inputmode="${k === 'weight' ? 'decimal' : 'numeric'}" data-bp="${k}" value="${esc(b[k] || '')}" placeholder="${ph}"></label>`;
  const body = isW
    ? `<div class="bp-row">${f('weight', '', unit === 'kg' ? '80' : '180')}</div>
       <div class="seg small" style="width:120px;align-self:flex-end;margin:10px 0 18px"><button class="${unit === 'lb' ? 'on' : ''}" data-act="bp-unit" data-u="lb">lb</button><button class="${unit === 'kg' ? 'on' : ''}" data-act="bp-unit" data-u="kg">kg</button></div>`
    : `<div class="bp-row">${f('sys', 'Systolic', '120')}<span class="bp-slash">/</span>${f('dia', 'Diastolic', '80')}</div>
       <div class="bp-row" style="margin:10px 0 18px">${f('pulse', 'Pulse · optional', '70')}</div>`;
  return `<div class="scrim" data-act="bp-close"><div class="sheet" data-stop="1">
    <span class="grab"></span>
    <h2>${isW ? 'Weight' : 'Blood pressure'}</h2>
    <p class="what">${relDay(b.ymd) || fmtShortDate(b.ymd)}${isW ? '' : ' · from your monitor'}</p>
    ${body}
    <button class="btn lime" style="width:100%" data-act="bp-save">Save</button>
  </div></div>`;
}
function monthsAgo(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  const idx = y * 12 + (m - 1) - n, yy = Math.floor(idx / 12), mm = idx % 12 + 1;
  const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  return `${yy}-${String(mm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
// A clean line chart on a dark card. series: [{ pts: [[ymd, value]], color }]
function lineChart(series, from, to, guides, fromLabel, fit, band) {
  const W = 340, H = 168, L0 = 34, R0 = 10, T0 = 12, B0 = 26;
  const all = series.flatMap(s => s.pts.map(p => p[1]));
  let lo = Math.min(...all), hi = Math.max(...all);
  for (const g of guides) if (fit || (g >= lo - 15 && g <= hi + 15)) { lo = Math.min(lo, g); hi = Math.max(hi, g); }
  const pad = Math.max(hi > 20 ? 1 : 0.1, (hi - lo) * 0.12); lo -= pad; hi += pad;
  const step = [0.2, 0.5, 1, 2, 5, 10, 20, 25, 50].find(s => (hi - lo) / s <= 2) || 50;   // round numbers on the side
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  if (lo < 0 && Math.min(...all) >= 0) lo = 0;   // never draw below zero when nothing is negative
  const span = Math.max(1, L.daysBetween(from, to));
  const x = ymd => L0 + (W - L0 - R0) * Math.min(1, Math.max(0, L.daysBetween(from, ymd) / span));
  const y = v => T0 + (H - T0 - B0) * (1 - (v - lo) / (hi - lo));
  const ticks = [lo, (lo + hi) / 2, hi];
  let svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block" aria-hidden="true">`;
  for (const tv of ticks) svg += `<line x1="${L0}" x2="${W - R0}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="#26262C" stroke-width="1"/><text x="${L0 - 8}" y="${(y(tv) + 4).toFixed(1)}" fill="#8E8E93" font-size="11" text-anchor="end">${tv}</text>`;
  if (band === true) {
    for (const g of guides) if (g > lo && g < hi) svg += `<line x1="${L0}" x2="${W - R0}" y1="${y(g).toFixed(1)}" y2="${y(g).toFixed(1)}" stroke="#C8F031" stroke-opacity="0.75" stroke-width="1.2" stroke-dasharray="4 4"/>`;
  } else if (band) {
    // the normal range as a soft green zone with dashed green edges
    const bt = Math.min(band[1], hi), bb = Math.max(band[0], lo);
    if (bt > bb) {
      svg += `<rect x="${L0}" y="${y(bt).toFixed(1)}" width="${W - L0 - R0}" height="${(y(bb) - y(bt)).toFixed(1)}" fill="#C8F031" fill-opacity="0.13"/>`;
      for (const e of [band[0], band[1]]) if (e > lo && e < hi) svg += `<line x1="${L0}" x2="${W - R0}" y1="${y(e).toFixed(1)}" y2="${y(e).toFixed(1)}" stroke="#C8F031" stroke-opacity="0.75" stroke-width="1.2" stroke-dasharray="4 4"/>`;
    }
  } else for (const g of guides) if (g > lo && g < hi) svg += `<line x1="${L0}" x2="${W - R0}" y1="${y(g).toFixed(1)}" y2="${y(g).toFixed(1)}" stroke="#6E6E73" stroke-width="1" stroke-dasharray="3 4"/>`;
  for (const s of series) {
    const pts = s.pts.slice().sort((p, q) => p[0].localeCompare(q[0]));
    if (pts.length > 1) svg += `<polyline points="${pts.map(p => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ')}" fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
    const r = pts.length > 16 ? 2 : 3.5;
    for (const p of pts) svg += `<circle cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="${r}" fill="${s.color}"${r > 2 ? ' stroke="#0B0B0F" stroke-width="1.5"' : ''}/>`;
  }
  svg += `<text x="${L0}" y="${H - 6}" fill="#8E8E93" font-size="11">${fromLabel || fmtShortDate(from)}</text><text x="${W - R0}" y="${H - 6}" fill="#8E8E93" font-size="11" text-anchor="end">Today</text></svg>`;
  return svg;
}
// The healthy weight range for your height (BMI 18.5 to 25), in the unit you use
function healthyBand(unit) {
  const h = state.settings.heightIn; if (!h) return null;
  const m2 = (h * 0.0254) ** 2, f = unit === 'kg' ? 1 : 2.20462;
  return [18.5 * m2 * f, 25 * m2 * f];
}
function rangeSeg(act, cur) {
  return `<div class="seg dark">${[1, 3, 6, 12].map(n => `<button class="${cur === n ? 'on' : ''}" data-act="${act}" data-n="${n}">${n}M</button>`).join('')}</div>`;
}
function changeText(d, unit) {
  if (!d) return 'no change';
  return `${d > 0 ? 'up' : 'down'} ${Math.abs(Math.round(d * 10) / 10)}${unit}`;
}
function healthChart(kind) {
  const t = today(), list = readings();
  const periodName = n => n === 1 ? 'this month' : n === 12 ? 'this year' : `in ${n} months`;
  if (kind === 'bp') {
  // blood pressure
  const bFrom = monthsAgo(t, ui.bpRange);
  const bps = list.filter(r => r.sys && r.date >= bFrom).reverse();
  let bpCard;
  if (bps.length) {
    const lastR = bps[bps.length - 1], firstR = bps[0];
    const ch = bps.length > 1 ? `${changeText(lastR.sys - firstR.sys, '')} / ${changeText(lastR.dia - firstR.dia, '')} ${periodName(ui.bpRange)}` : 'one reading in this period';
    const cat = L.bpCategory(lastR.sys, lastR.dia);
    const bpBox = `<div class="bmi-box"><p class="kicker">LEVEL</p><p class="bmi-v lvl">${esc(cat.split(' · ')[0])}</p>${bpGauge(lastR.sys, lastR.dia)}<p class="sub">${esc(cat.split(' · ')[1] || '')}</p></div>`;
    bpCard = `<div class="hero chart"><div class="chart-top"><div><p class="kicker">BLOOD PRESSURE</p><p class="big">${lastR.sys}/${lastR.dia}</p><p class="sub">${ch}</p></div>${bpBox}</div>
      ${lineChart([{ pts: bps.map(r => [r.date, r.sys]), color: '#FF7A5C' }, { pts: bps.map(r => [r.date, r.dia]), color: '#FFFFFF' }], bFrom, t, [130, 85], '', false, true)}
      <div class="chart-keys"><span class="key"><i style="background:#FF7A5C"></i>Systolic</span><span class="key"><i style="background:#FFF"></i>Diastolic</span><span class="key"><i class="line-key"></i>Normal limit · 130/85</span></div>
      <div class="chart-foot"><span></span>${rangeSeg('bp-range', ui.bpRange)}</div></div>`;
  } else bpCard = `<div class="hero chart"><p class="kicker">BLOOD PRESSURE</p><p class="sub">No readings in this period</p><div class="chart-foot"><span></span>${rangeSeg('bp-range', ui.bpRange)}</div></div>`;
  return bpCard;
  }
  // weight, shown in the unit you use now
  const unit = state.settings.weightUnit || 'lb';
  const conv = r => { const u = r.unit || 'lb'; return u === unit ? r.weight : (unit === 'kg' ? r.weight / 2.20462 : r.weight * 2.20462); };
  const wFrom = monthsAgo(t, ui.wRange);
  const ws = list.filter(r => r.weight && r.date >= wFrom).reverse();
  let wCard;
  if (ws.length) {
    const lastW = conv(ws[ws.length - 1]), firstW = conv(ws[0]);
    const ch0 = ws.length > 1 ? `${changeText(lastW - firstW, ' ' + unit)} ${periodName(ui.wRange)}` : 'one reading in this period';
    const bm = L.bmi(lastW, unit, state.settings.heightIn);
    const ch = ch0;
    const bmiBox = bm ? `<div class="bmi-box"><p class="kicker">BMI</p><p class="bmi-v">${bm.v}</p>${bmiGauge(bm.v, '#0B0B0F', '#3A3A42')}<p class="sub">${bm.label}</p></div>` : '';
    wCard = `<div class="hero chart"><div class="chart-top"><div><p class="kicker">WEIGHT</p><p class="big">${Math.round(lastW * 10) / 10} <span style="font-size:20px;color:#A1A1A6">${unit}</span></p><p class="sub">${ch}</p></div>${bmiBox}</div>
      ${lineChart([{ pts: ws.map(r => [r.date, Math.round(conv(r) * 10) / 10]), color: '#C8F031' }], wFrom, t, [], '', false, healthyBand(unit))}
      <div class="chart-foot">${healthyBand(unit) ? `<span class="key"><i class="band-key"></i>Healthy · ${healthyBand(unit).map(v => Math.round(v)).join('–')} ${unit}</span>` : '<span></span>'}${rangeSeg('w-range', ui.wRange)}</div></div>`;
  } else wCard = `<div class="hero chart"><p class="kicker">WEIGHT</p><p class="sub">No readings in this period</p><div class="chart-foot"><span></span>${rangeSeg('w-range', ui.wRange)}</div></div>`;
  return wCard;
}

// One clean page to show a doctor: the ticked, active medicines with dose and how often
function injFreq(x) {
  const r = x.repeat || {};
  if (r.type === 'every') return Number(r.n) === 1 ? 'Every day' : `Every ${r.n} days`;
  const n = (r.days || []).length;
  return n === 7 ? 'Every day' : n === 1 ? 'Once a week' : n === 2 ? 'Twice a week' : `${n} times a week`;
}
function pillFreq(p) {
  const n = L.momentsOf(p).length;
  return `${['Once', 'Twice', '3 times', '4 times'][n - 1] || n + ' times'} a day`;
}
// What the doctor list shows: the ticked, active medicines, for the page and the PDF
function doctorData() {
  const t = today();
  const active = x => { const c = L.courseInfo(x, t); return !x.paused && !(c && c.done) && x.doctor !== false; };
  const course = x => { const c = L.courseInfo(x, t); return c && !c.done ? `${c.days}-day course, ends ${fmtShortDate(c.last)}` : ''; };
  const details = x => Array.isArray(x.contents) && x.contents.length
    ? [x.contentsLabel, ...x.contents].filter(Boolean)
    : (x.about && x.about.generic ? x.about.generic.split(' · ') : []);
  const sections = [
    { title: 'Injections', rows: state.injections.filter(active).map(x => ({ name: x.name, line: `${L.fmtAmount(x)} · ${injFreq(x)}`, extra: course(x), details: details(x) })) },
    { title: 'Tablets', rows: state.pills.filter(active).map(p => ({ name: p.name, line: `${p.amount ? p.amount + ' · ' : ''}${pillFreq(p)}`, extra: course(p), details: details(p) })) },
  ].filter(s => s.rows.length);
  // name and birth date, so the doctor's office knows whose list it is
  const pr = state.profile || {};
  const born = pr.born ? (([y, m, dd]) => `Born ${Number(dd)} ${L.MONTHS[Number(m) - 1]} ${y}`)(pr.born.split('-')) : '';
  const who = [pr.name, born].filter(Boolean).join(' · ');
  return { date: `${fmtLongDate(t)} ${t.split('-')[0]}`, who, sections };
}
function viewDoctor() {
  const t = today();
  const active = x => { const c = L.courseInfo(x, t); return !x.paused && !(c && c.done) && x.doctor !== false; };
  const course = x => { const c = L.courseInfo(x, t); return c && !c.done ? `${c.days}-day course, ends ${fmtShortDate(c.last)}` : ''; };
  // two columns: name, dose and how often on the left; the medical details on the right
  const details = x => Array.isArray(x.contents) && x.contents.length
    ? [x.contentsLabel, ...x.contents].filter(Boolean)
    : (x.about && x.about.generic ? x.about.generic.split(' · ') : []);
  const item = (x, line, extra) => `<div class="doc-row"><div class="doc-l"><p class="row-title doc-name">${esc(x.name)}</p><p class="doc-line">${esc(line)}</p>${extra ? `<p class="doc-extra">${esc(extra)}</p>` : ''}</div><div class="doc-r">${details(x).map(d => `<span>${esc(d)}</span>`).join('')}</div></div>`;
  const inj = state.injections.filter(active).map(x => item(x, `${L.fmtAmount(x)} · ${injFreq(x)}`, course(x))).join('');
  const tabs = state.pills.filter(active).map(p => item(p, `${p.amount ? p.amount + ' · ' : ''}${pillFreq(p)}`, course(p))).join('');
  const [y] = t.split('-');
  return `<div class="page"><div class="screen">
    <div class="nav"><button class="l" data-act="doctor-close">Done</button><span class="c">For your doctor</span><button class="r" data-act="doctor-share" aria-label="Share as PDF" style="display:flex;align-items:center;justify-content:flex-end;width:44px;height:44px"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#0B0B0F" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 1.8v13"/><path d="M8.6 5.2 12 1.8l3.4 3.4"/><path d="M9.2 9H8a2 2 0 0 0-2 2v9.2a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V11a2 2 0 0 0-2-2h-1.2"/></svg></button></div>
    <div><h2 class="doc-h">Current medicines</h2><p class="doc-date">${esc(fmtLongDate(t))} ${y}</p>${doctorData().who ? `<p class="doc-date" style="color:#0B0B0F;margin-top:2px">${esc(doctorData().who)}</p>` : ''}</div>
    ${inj ? `<div><p class="label">Injections</p><div class="doc-list">${inj}</div></div>` : ''}
    ${tabs ? `<div><p class="label">Tablets</p><div class="doc-list">${tabs}</div></div>` : ''}
    ${!inj && !tabs ? '<p class="note">No medicines ticked for the doctor list.</p>' : ''}
  </div></div>`;
}

// ---------- the doctor list as a PDF, to share by text or email ----------
// A small hand-made PDF (US Letter, Helvetica), so nothing extra has to load
const PDF_W = { r: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584], b: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584] };
const PDF_MAP = { 0x2013: 0x96, 0x2014: 0x97, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2026: 0x85, 0x2212: 0x2D };
function pdfBytes(str) { return [...str].map(ch => { const c = ch.codePointAt(0); return c < 128 || (c >= 160 && c < 256) ? c : PDF_MAP[c] || 0x3F; }); }
function pdfWidth(str, font, size) { return pdfBytes(str).reduce((w, c) => w + (c >= 32 && c < 127 ? PDF_W[font][c - 32] : c === 0xB7 ? 278 : c === 0xBD ? 834 : 556), 0) * size / 1000; }
function pdfWrap(str, font, size, max) {
  const out = []; let line = '';
  for (const w of String(str).split(' ')) { const t = line ? line + ' ' + w : w; if (pdfWidth(t, font, size) > max && line) { out.push(line); line = w; } else line = t; }
  if (line) out.push(line); return out;
}
function pdfStr(str) { return '(' + pdfBytes(str).map(c => c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : c < 32 || c > 126 ? '\\' + c.toString(8).padStart(3, '0') : String.fromCharCode(c)).join('') + ')'; }
function doctorPdf() {
  const d = doctorData();
  const W = 612, H = 792, M = 54, RW = 210, LW = W - 2 * M - RW - 24;
  const pages = []; let ops = [], y = 0;
  const ink = '0.043 0.043 0.059', grey = '0.431 0.431 0.451', light = '0.898 0.898 0.918';
  const text = (s, x, yy, font, size, color, right) => { const xx = right ? x - pdfWidth(s, font, size) : x; ops.push(`BT /${font === 'b' ? 'F2' : 'F1'} ${size} Tf ${color} rg ${xx.toFixed(2)} ${yy.toFixed(2)} Td ${pdfStr(s)} Tj ET`); };
  const rule = yy => ops.push(`${light} RG 0.75 w ${M} ${yy.toFixed(2)} m ${W - M} ${yy.toFixed(2)} l S`);
  const newPage = () => { if (ops.length) pages.push(ops); ops = []; y = H - M; };
  newPage();
  text('Current medicines', M, y - 22, 'b', 24, ink); y -= 44;
  text(d.date, M, y, 'r', 11, grey); y -= 34;
  if (d.who) { y += 16; text(d.who, M, y, 'r', 11, ink); y -= 34; }
  for (const sec of d.sections) {
    if (y < M + 90) newPage();
    text(sec.title.toUpperCase(), M, y, 'b', 9, grey); y -= 10;
    sec.rows.forEach((r, i) => {
      const names = pdfWrap(r.name, 'b', 13, LW), lines = pdfWrap(r.line, 'r', 11, LW), extras = r.extra ? pdfWrap(r.extra, 'r', 10, LW) : [];
      const rights = r.details.flatMap(x => pdfWrap(x, 'r', 9.5, RW));
      const leftH = names.length * 17 + lines.length * 15 + extras.length * 14, rightH = rights.length * 13;
      const h = Math.max(leftH, rightH) + 26;
      if (y - h < M + 20) newPage();
      let ly = y - 26, ry = y - 24;
      names.forEach(n => { text(n, M, ly, 'b', 13, ink); ly -= 17; });
      ly += 2; lines.forEach(l => { text(l, M, ly, 'r', 11, ink); ly -= 15; });
      extras.forEach(l => { text(l, M, ly, 'r', 10, grey); ly -= 14; });
      rights.forEach(l => { text(l, W - M, ry, 'r', 9.5, grey, true); ry -= 13; });
      y -= h;
      if (i < sec.rows.length - 1) rule(y + 6);
    });
    y -= 22;
  }
  if (!d.sections.length) text('No medicines ticked for the doctor list.', M, y, 'r', 11, grey);
  pages.push(ops);
  // footer on every page
  pages.forEach((p, i) => { ops = p; text('Made with Dosis', M, 30, 'r', 8, grey); if (pages.length > 1) text(`Page ${i + 1} of ${pages.length}`, W - M, 30, 'r', 8, grey, true); });
  // assemble the file
  const objs = [];
  const add = s => { objs.push(s); return objs.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('PAGES');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = pages.map(p => {
    const body = p.join('\n');
    const c = add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${c} 0 R >>`);
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info << /Title (Current medicines) /Producer (Dosis) >> >>\nstartxref\n${xref}\n%%EOF`;
  return new Uint8Array([...out].map(ch => ch.charCodeAt(0) & 255));
}
async function shareDoctor() {
  const t = today(), [y, m, dd] = t.split('-').map(Number);
  const name = `Medicines ${dd} ${L.MONTHS_SHORT[m - 1]} ${y}.pdf`;
  const file = new File([doctorPdf()], name, { type: 'application/pdf' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Current medicines' }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// Its own page for blood pressure ('bp') or weight ('w')
function viewHealth() {
  const kind = ui.health, isW = kind === 'w';
  const list = readings().filter(r => isW ? r.weight : r.sys);
  const line = r => isW
    ? { big: `${r.weight} ${r.unit || 'lb'}`, small: (() => { const b = L.bmi(r.weight, r.unit || 'lb', state.settings.heightIn); return b ? ` · BMI ${b.v} ${b.label}` : ''; })() }
    : { big: `${r.sys}/${r.dia}${r.pulse ? ' · pulse ' + r.pulse : ''}`, small: ' · ' + L.bpCategory(r.sys, r.dia) };
  const rows = list.map(r => { const l = line(r); return `<div class="grow" style="min-height:60px"><span class="main"><span style="font-weight:600">${esc(l.big)}</span><small>${esc(fmtShortDate(r.date))} · ${r.time}${esc(l.small)}</small></span><button class="hl-del" data-act="bp-del" data-id="${r.id}" data-kind="${kind}" aria-label="Delete this reading">${armLabel('bp-del', r.id, 'Delete')}</button></div>`; }).join('');
  return `<div class="page"><div class="screen">
    <div class="nav"><button class="l" data-act="health-close">Done</button><span class="c">${isW ? 'Weight' : 'Blood pressure'}</span><button class="r" data-act="bp-open" data-mode="${kind}" data-ymd="${today()}">Add</button></div>
    ${list.length ? healthChart(kind) : '<p class="note">No readings yet. Tap Add to log your first one.</p>'}
    ${rows ? `<div><p class="label" style="margin-left:4px">All readings</p><div class="group">${rows}</div></div>` : ''}
  </div></div>`;
}

// ---------- calendar ----------
function relDay(ymd) {
  const d = L.daysBetween(today(), ymd);
  return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d === -1 ? 'Yesterday' : '';
}
// How a past day went: 'done' (everything taken), 'miss' (something not taken), or '' (nothing due or not tracked)
function dayStatus(ymd) {
  const t = today();
  if (ymd > t || ymd < (state.since || t)) return '';
  const n = now();
  let items = L.itemsFor(state, ymd);
  if (ymd === t) { if (items.some(i => !i.takenAt)) return ''; }
  if (!items.length) return '';
  return items.every(i => i.takenAt) ? 'done' : 'miss';
}
function nextInjection(after) {
  const n = now();
  for (let k = after ? 1 : 0; k < 120; k++) {
    const ymd = L.addDays(after || n.ymd, k);
    const inj = L.itemsFor(state, ymd).filter(i => i.kind === 'inj' && !i.takenAt && (k > 0 || L.toMin(i.eff) >= n.min - 180));
    if (inj.length) return { ymd, item: inj[0] };
  }
  return null;
}
function viewCalendar() {
  const t = today();
  const sel = ui.calSel || t;
  const month = ui.calMonth || t.slice(0, 7);
  const first = month + '-01';
  const [y, m] = month.split('-').map(Number);
  const nextFirst = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const days = L.daysBetween(first, nextFirst);
  const offset = (L.weekdayOf(first) + 6) % 7;
  const injDay = ymd => L.itemsFor(state, ymd).some(i => i.kind === 'inj');
  let cells = '';
  for (let i = 0; i < offset; i++) cells += '<span></span>';
  for (let d = 1; d <= days; d++) {
    const ymd = `${month}-${String(d).padStart(2, '0')}`;
    const cls = ['cal-day', dayStatus(ymd), ymd === t ? 'today' : '', ymd === sel ? 'sel' : '', ymd < (state.since || t) ? 'before' : ''].filter(Boolean).join(' ');
    cells += `<button class="${cls}" data-act="cal-day" data-ymd="${ymd}" aria-label="${fmtLongDate(ymd)}"><span class="n">${d}</span><span class="d"${injDay(ymd) ? '' : ' style="visibility:hidden"'}></span></button>`;
  }
  const dow = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<span class="cal-dow">${x}</span>`).join('');

  // the picked day
  const items = L.itemsFor(state, sel);
  const past = sel <= t, tracked = sel >= (state.since || t);
  const rows = items.map(i => {
    const open = ui.open.has('cal:' + i.key);
    const taken = i.takenAt ? (i.takenAt === 'done' ? 'taken' : 'taken ' + i.takenAt) : '';
    const rd = i.kind === 'bp' ? readingOn(sel) : null;
    const sub = i.kind === 'inj' ? esc(i.detail) : i.kind === 'bp' ? (rd ? esc(readingText(rd)) : 'Weekly check') : `${medCount(i.pills.length)}`;
    const status = taken ? ' · ' + taken : (past && tracked && (sel < t || L.toMin(i.eff) < now().min) ? ' · not taken' : '');
    const mark = i.takenAt ? `<span class="check">${I.check()}</span>` : '<span class="dot-empty"></span>';
    const markBtn = past && tracked ? `<button data-act="cal-toggle" data-key="${i.key}" data-ymd="${sel}" aria-label="${i.takenAt ? 'Mark as not taken' : 'Mark as taken'}" style="display:flex;border:none;background:transparent;padding:0;flex-shrink:0">${mark}</button>` : `<span style="display:flex;opacity:.35;flex-shrink:0">${mark}</span>`;
    return `<div class="item${open ? ' open' : ''}"><div class="row-btn" style="cursor:default">${markBtn}
      <button data-act="${i.kind === 'bp' ? 'bp-open' : 'fold'}" data-ymd="${sel}" data-id="cal:${i.key}" ${i.kind === 'inj' || (i.kind === 'bp' && !(past && tracked)) ? 'disabled' : ''} style="flex:1;display:flex;align-items:center;gap:14px;border:none;background:transparent;padding:0;text-align:left;color:inherit;min-height:64px">
        <span class="row-text"><span class="row-title">${esc(i.name)}</span><span class="row-sub">${sub}${status}</span></span>
        <span class="row-time">${i.eff}</span>${i.kind === 'pill' ? I.chev() : ''}</button></div>
      ${i.kind === 'pill' ? `<div class="fold-list">${pillLines(i.pills, sel)}</div>` : ''}</div>`;
  }).join('');
  const rel = relDay(sel);
  // today's list lives on the front and Tablets pages; the calendar only shows a day you tap
  const dayBlock = sel === t ? '' : `<div class="list"><p class="label">${rel ? rel + ' · ' : ''}${esc(fmtLongDate(sel))}</p>${rows || '<p class="note" style="text-align:left;margin:6px 0 0">Nothing scheduled</p>'}${past && tracked && items.length ? '<p class="note" style="text-align:left;margin-top:10px">Tap a circle to mark it as taken or not taken.</p>' : ''}</div>`;

  // this month, so far
  const since = state.since || t;
  let done = 0, total = 0;
  for (let d = 1; d <= days; d++) {
    const ymd = `${month}-${String(d).padStart(2, '0')}`;
    if (ymd < since || ymd > t) continue;
    const st = dayStatus(ymd);
    if (st) { total++; if (st === 'done') done++; }
  }
  const monthName = L.MONTHS[m - 1];
  const summary = total ? `<div class="group"><div class="grow"><span>${monthName} so far</span><span class="val">${done} of ${total} days complete</span></div></div>` : '';

  const searchBox = `<label class="search"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="#8E8E93" stroke-width="2"/><path d="M16 16l4 4" stroke="#8E8E93" stroke-width="2" stroke-linecap="round"/></svg><input type="search" data-calq value="${esc(ui.calQ)}" placeholder="Search medicines" autocomplete="off" enterkeyhint="search">${ui.calQ ? '<button class="search-x" data-act="cal-clear" aria-label="Clear search">×</button>' : ''}</label>`;
  if (ui.calQ.trim()) return `<div class="screen">${header('Calendar')}${searchBox}<div id="cal-body">${calSearch(ui.calQ)}</div></div>`;
  return `<div class="screen">${header('Calendar')}${searchBox}
    <div id="cal-body">
    <div>
      <div class="cal-head"><span class="m">${monthName} ${y}</span><span style="display:flex;gap:8px">${month !== t.slice(0, 7) || sel !== t ? '<button class="cal-today" data-act="cal-today">Today</button>' : ''}<button class="round sm cal-nav" data-act="cal-month" data-d="-1" aria-label="Previous month">${I.back()}</button><button class="round sm cal-nav" data-act="cal-month" data-d="1" aria-label="Next month">${I.fwd()}</button></span></div>
      <div class="cal-grid">${dow}${cells}</div>
      <p class="cal-legend"><span><i class="lg done"></i>All taken</span><span><i class="lg miss"></i>Something missed</span><span><i class="lg inj"></i>Injection day</span></p>
    </div>
    ${dayBlock}
    ${summary}
    </div>
  </div>`;
}

// Search every medicine, also paused and finished ones, and show when it was taken
function takenDays(med, isInj) {
  const out = [];
  const c = med.course;
  for (const d of Object.keys(state.log || {}).sort().reverse()) {
    if (c && c.days && c.start && (d < c.start || L.daysBetween(c.start, d) >= c.days)) continue;
    if (!L.onDuty(med, d)) continue;
    const lg = state.log[d] || {};
    if (isInj ? lg['inj:' + med.id] : L.momentsOf(med, d).some(m => lg['pill:' + m])) out.push(d);
  }
  return out;
}
function calSearch(q) {
  const s = q.trim().toLowerCase();
  const meds = [...state.injections.map(m => [m, true]), ...state.pills.map(m => [m, false])]
    .filter(([m]) => [m.name, m.about && m.about.generic, m.about && m.about.tag].some(v => (v || '').toLowerCase().includes(s)));
  if (!meds.length) return `<p class="note" style="text-align:left">No medicine matches “${esc(q.trim())}”.</p>`;
  const t = today();
  return `<div class="list"><p class="label">${meds.length} ${meds.length === 1 ? 'result' : 'results'}</p>${meds.map(([m, isInj]) => {
    const c = L.courseInfo(m, t);
    const status = m.paused ? 'Paused' : c ? (c.done ? `Course finished · ${fmtShortDate(m.course.start)} to ${fmtShortDate(c.last)}` : c.notStarted ? `Starts ${fmtShortDate(m.course.start)}` : `Course · ${(c.days - c.day + 1) <= 1 ? 'last day' : (c.days - c.day + 1) + ' days left'}`) : 'Active';
    const dose = isInj ? L.fmtAmount(m) : (m.amount || '');
    const days = takenDays(m, isInj);
    const chips = days.slice(0, 8).map(d => `<button class="chip-d" data-act="cal-day" data-ymd="${d}">${fmtShortDate(d)}</button>`).join('');
    return `<div class="item" style="padding:12px 0">
      <p class="row-title" style="margin:0">${esc(m.name)}</p>
      <p class="row-sub" style="margin:2px 0 0">${isInj ? 'Injection' : 'Tablet'}${dose ? ' · ' + esc(dose) : ''} · ${esc(status)}</p>
      <p class="row-sub" style="margin:2px 0 8px">${days.length ? `Last taken ${fmtShortDate(days[0])} · ${days.length} ${days.length === 1 ? 'day' : 'days'} logged` : 'Nothing logged yet'}</p>
      ${chips ? `<div class="chips-d">${chips}</div>` : ''}
    </div>`;
  }).join('')}</div>`;
}

function tabbar() {
  const t = (id, label, icon) => `<button class="tab${ui.tab === id ? ' on' : ''}" data-act="tab" data-tab="${id}">${icon(ui.tab === id)}<span>${label}</span></button>`;
  return `<nav class="tabbar"><div class="tabbar-in" style="grid-template-columns:repeat(5,minmax(0,1fr))">${t('inj', 'Injections', I.tabInj)}${t('pill', 'Tablets', I.tabPill)}${t('cal', 'Calendar', I.tabCal)}${t('body', 'Body', I.tabBody)}${t('set', 'Settings', I.tabSet)}</div></nav>`;
}

// ---------- edit pages ----------
function nextEvery(r) {
  const t = today(), n = Math.max(1, r.n);
  const d = L.daysBetween(r.start, t);
  if (d < 0) return { todayToo: false, next: r.start };
  const k = n - (d % n);
  return { todayToo: d % n === 0, next: L.addDays(t, k) };
}

function viewEditInj() {
  const e = ui.edit, d = e.draft;
  const isMl = d.unit !== 'units';
  const r = d.repeat;
  let repeatRow;
  if (r.type === 'every') {
    const nx = nextEvery(r);
    repeatRow = `<div class="grow" style="min-height:64px"><span class="main"><span style="font-weight:600">${r.n === 1 ? 'Every day' : `Every ${r.n} days`}</span><small>${nx.todayToo ? 'Today, then ' : 'Next: '}${fmtShortDate(nx.next)}</small></span>
      <span style="display:flex;gap:10px"><button class="round sm" data-act="every" data-d="-1" aria-label="Fewer days between">${I.minus('#0B0B0F', 16)}</button><button class="round sm black" data-act="every" data-d="1" aria-label="More days between">${I.plus('#FFF', 16)}</button></span></div>`;
  } else {
    const order = [1, 2, 3, 4, 5, 6, 0];
    repeatRow = `<div class="grow" style="min-height:64px"><span>Days</span><span class="chips">${order.map(i => `<button class="chip${r.days.includes(i) ? ' on' : ''}" data-act="day" data-i="${i}" aria-pressed="${r.days.includes(i)}" aria-label="${L.DAY_SHORT[i]}">${L.DAY_LETTERS[i]}</button>`).join('')}</span></div>`;
  }
  const last = (d.history || []).slice(-1)[0];
  return `<div class="page"><div class="screen">
    <div class="nav"><button class="l" data-act="cancel">Cancel</button><span class="c">${e.isNew ? 'New injection' : 'Change dose'}</span><button class="r" data-act="save-inj">Save</button></div>
    <input class="big-name" data-field="name" value="${esc(d.name)}" placeholder="Medicine name" aria-label="Medicine name" autocomplete="off">
    <div class="amount">
      <div class="value"><b${d.amount ? '' : ' class="unset"'}>${isMl ? Number(d.amount).toFixed(2) : Number(d.amount)}</b><span>${isMl ? 'ml' : 'units'}</span></div>
      <div class="seg" style="width:200px"><button class="${isMl ? 'on' : ''}" data-act="unit" data-u="ml">ml</button><button class="${isMl ? '' : 'on'}" data-act="unit" data-u="units">units</button></div>
      <div class="stepper">
        <button class="round" data-act="amt" data-d="-1" aria-label="Lower dose">${I.minus()}</button>
        <span class="step-text">${d.amount ? `Steps of ${isMl ? '0.05' : '1'}` : 'Set your dose'}</span>
        <button class="round black" data-act="amt" data-d="1" aria-label="Raise dose">${I.plus()}</button>
      </div>
    </div>
    <div class="group">
      <label class="grow"><span>Where</span><input class="text-in" data-field="site" value="${esc(d.site || '')}" placeholder="e.g. glute" autocomplete="off"></label>
      <label class="grow"><span>Time</span><input class="time-in" type="time" value="${d.time}" data-field="time"></label>
      <div class="grow"><span>Repeats</span><span class="seg small"><button class="${r.type === 'weekly' ? 'on' : ''}" data-act="rep" data-t="weekly">Pick days</button><button class="${r.type === 'every' ? 'on' : ''}" data-act="rep" data-t="every">Every few days</button></span></div>
      ${repeatRow}
    </div>
    ${courseRow(d)}
    ${last ? `<p class="note">Last change: ${esc(last.from)} to ${esc(last.to)} on ${esc(fmtShortDate(last.date))}</p>` : ''}
    ${activeRow(d)}
    ${e.isNew ? '' : `<button class="danger" data-act="del-inj">${armLabel('del-inj', '', 'Delete this injection')}</button>`}
  </div></div>`;
}

// tablet amount: a number in halves plus the kind, stored as text like "1 tablet", "½ tablet", "2 capsules"
const PILL_KINDS = ['tablet', 'capsule', 'caplet'];
function parsePillAmount(s) {
  const m = String(s || '').trim().match(/^(\d+)?\s*(½)?\s*(tablet|capsule|caplet)s?$/i);
  if (!m || (!m[1] && !m[2])) return null;
  return { n: Number(m[1] || 0) + (m[2] ? 0.5 : 0), kind: m[3].toLowerCase() };
}
function fmtPillNum(n) { const w = Math.floor(n), h = n - w >= 0.5; return (w ? String(w) : '') + (h ? '½' : '') || '0'; }
function pillAmountText(n, kind) { return `${fmtPillNum(n)} ${kind}${n > 1 ? 's' : ''}`; }

function viewEditPill() {
  const e = ui.edit, d = e.draft, n = d.pillN, kind = d.pillKind;
  return `<div class="page"><div class="screen">
    <div class="nav"><button class="l" data-act="cancel">Cancel</button><span class="c">${e.isNew ? 'New tablet' : 'Tablet'}</span><button class="r" data-act="save-pill">Save</button></div>
    <div><p class="label" style="margin-left:4px">Name</p>
      <div class="group"><input class="text-in" data-field="name" value="${esc(d.name)}" placeholder="Type the name, for example Vitamin D" aria-label="Tablet name" autocomplete="off" style="text-align:left;min-height:52px;font-size:17px"></div>
    </div>
    <div class="group">
      <div class="grow"><span>How many</span><span class="seg small">${PILL_KINDS.map(k => `<button class="${k === kind ? 'on' : ''}" data-act="pill-kind" data-k="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</span></div>
      <div class="grow" style="min-height:64px"><span class="main"><span style="font-weight:600">${d.pillKeep ? esc(d.amount) : pillAmountText(n, kind)}</span><small>Each time</small></span>
        <span style="display:flex;gap:10px"><button class="round sm" data-act="pill-n" data-d="-1" aria-label="Fewer">${I.minus('#0B0B0F', 16)}</button><button class="round sm black" data-act="pill-n" data-d="1" aria-label="More">${I.plus('#FFF', 16)}</button></span></div>
    </div>
    <div><p class="label" style="margin-left:4px">When · tap all that apply</p>
      <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px">${L.MOMENTS.map(m => { const on = d.moments.includes(m); return `<button data-act="moment" data-m="${m}" aria-pressed="${on}" style="height:52px;border-radius:14px;border:none;font-family:inherit;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;background:${on ? '#0B0B0F' : '#F5F5F7'};color:${on ? '#FFF' : '#0B0B0F'}"><span style="font-size:14px;font-weight:600">${L.MOMENT_LABEL[m]}</span><span style="font-size:12px;opacity:.7">${state.settings[m]}</span></button>`; }).join('')}</div>
    </div>
    <p class="note">${['Once a day', 'Twice a day', 'Three times a day', 'Four times a day'][d.moments.length - 1]}, together with your other tablets at those times</p>
    ${courseRow(d)}
    ${activeRow(d)}
    ${e.isNew ? '' : `<button class="danger" data-act="del-pill">${armLabel('del-pill', '', 'Delete this tablet')}</button>`}
  </div></div>`;
}

// ---------- reminder sheet ----------
function viewSheet() {
  const { key, ymd } = ui.sheet;
  if (key === 'bp') { ui.sheet = null; openBp(ymd); return ''; }
  const item = L.itemsFor(state, ymd).find(i => i.key === key);
  if (!item) { ui.sheet = null; return ''; }
  const n = now();
  const s = state.settings;
  const plusHour = L.fromMin(Math.ceil((n.min + 60) / 5) * 5);
  const opts = [];
  if (ymd === n.ymd && L.toMin(s.dinner) > n.min) opts.push(['dinner', I.dinner(), 'At dinner', s.dinner]);
  if (ymd === n.ymd && L.toMin(s.bed) > n.min) opts.push(['bed', I.moon(), 'Before bed', s.bed]);
  if (n.min + 60 < 1440) opts.push(['hour', I.clock(), 'In 1 hour', plusHour]);
  const what = item.kind === 'inj' ? `${esc(item.name)} · ${esc(item.detail)}` : esc(item.name);
  return `<div class="scrim" data-act="close-sheet"><div class="sheet" data-stop="1">
    <span class="grab"></span>
    <h2>Your ${item.eff} reminder</h2>
    <p class="what">${what}</p>
    ${item.kind === 'pill' ? `<div style="margin:-6px 0 14px">${pillLines(item.pills)}</div>` : ''}
    ${item.takenAt ? `<p class="quiet" style="margin-bottom:12px">Done at ${item.takenAt}</p>` : `<button class="btn lime" style="width:100%;margin-bottom:8px" data-act="take" data-key="${item.key}" data-ymd="${ymd}">Done</button>`}
    ${item.takenAt ? '' : `<p class="label" style="margin:14px 0 0">Remind me later</p>
    ${opts.map(o => `<button class="later-row" data-act="later" data-t="${o[3]}"><span class="ic">${o[1]}</span><span class="t">${o[2]}</span><span class="v">${o[3]}</span></button>`).join('')}
    <label class="later-row"><span class="ic">${I.cal()}</span><span class="t">Pick a time</span><input class="time-in" type="time" data-pick="1" value="${plusHour}" style="background:#F5F5F7"></label>`}
  </div></div>`;
}

// ---------- install guide (iPhone/iPad Safari, not yet on the Home Screen) ----------
function isIOS() { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
function isStandalone() { return window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; }

function viewInstall() {
  return `<div class="install">
    <div class="wordmark" role="img" aria-label="dosis">${DOSIS_LOGO}</div>
    <p class="quiet" style="font-size:17px;color:#0B0B0F">Add dosis to your Home Screen, so it works like an app and can remind you.</p>
    <ol><li>Tap the <b>Share</b> button in Safari</li><li>Tap <b>Add to Home Screen</b></li><li>Open <b>dosis</b> from your Home Screen</li></ol>
  </div>`;
}

// ---------- render ----------
// ---------- body: lab results and how things are going ----------
// Where a value sits: grey = below normal, chartreuse = normal, coral = above normal, with a mark where you are
function bandGauge(v, lo, hi, min, max) {
  const band = (val, a, b2, x0, x1) => x0 + Math.max(0, Math.min(1, (val - a) / (b2 - a || 1))) * (x1 - x0);
  const x = v < lo ? band(v, min, lo, 1, 8) : v <= hi ? band(v, lo, hi, 10.5, 17.5) : band(v, hi, max, 20, 27);
  return `<svg width="28" height="12" viewBox="0 0 28 12" aria-hidden="true" style="flex-shrink:0"><rect x="0" y="4" width="8.5" height="4" rx="2" fill="#D1D1D6"/><rect x="9.75" y="4" width="8.5" height="4" rx="2" fill="#C8F031"/><rect x="19.5" y="4" width="8.5" height="4" rx="2" fill="#FF7A5C"/><rect x="${(x - 1.1).toFixed(1)}" y="0" width="2.2" height="12" rx="1.1" fill="#111111"/></svg>`;
}
// The same three-part bar, faded and without a marker, for a test that has no result yet
function emptyGauge() { return `<svg width="28" height="12" viewBox="0 0 28 12" aria-hidden="true" style="flex-shrink:0;opacity:.35"><rect x="0" y="4" width="8.5" height="4" rx="2" fill="#D1D1D6"/><rect x="9.75" y="4" width="8.5" height="4" rx="2" fill="#C8F031"/><rect x="19.5" y="4" width="8.5" height="4" rx="2" fill="#FF7A5C"/></svg>`; }
function fmtMonthYear(ymd) { const [y, m] = ymd.split('-').map(Number); return `${L.MONTHS_SHORT[m - 1]} ${y}`; }
function fmtFullDate(ymd) { const [y, m, d] = ymd.split('-').map(Number); return `${d} ${L.MONTHS_SHORT[m - 1]} ${y}`; }
// Show every result of a test with the same number of decimals (5.0, not 5)
function labNum(x, v) { const d = Math.max(0, ...x.hist.map(h => (String(h[1]).split('.')[1] || '').length)); return Number(v).toFixed(d); }
function allTests() { return (state.body || {}).tests || []; }
function bodyTests() { return allTests().filter(x => (x.hist || []).length); }
function monthsSince(ym) { const [y, m] = ym.slice(0, 7).split('-').map(Number); const [ty, tm] = today().split('-').map(Number); return (ty - y) * 12 + (tm - m); }
// Share of tablet moments ticked in the last 30 days
function tabletShare() {
  let due = 0, done = 0;
  for (let k = 1; k <= 30; k++) {
    const d = L.addDays(today(), -k);
    if (d < (state.since || today())) break;
    for (const i of L.itemsFor(state, d)) if (i.kind === 'pill') { due++; if (i.takenAt) done++; }
  }
  return due ? Math.round(done / due * 100) : null;
}
function viewBody() {
  const b = state.body || {};
  const list = readings();
  const bp = list.find(r => r.sys);
  const tiles = {};
  const add = (sec, html) => { (tiles[sec] = tiles[sec] || []).push(html); };
  let good = 0, watch = 0, n = 0;
  const tile = o => { n++; return `<button class="tile" data-act="${o.act}" data-id="${o.id || ''}" data-kind="${o.kind || ''}">
      <span class="top tile-head"><span>${esc(o.title)}</span>${o.lv ? `<span class="sum-dot ${o.lv}" aria-label="${o.lv === 'good' ? 'Good' : o.lv === 'act' ? 'Act on' : 'Watch'}"></span>` : ''}</span>
      <span class="v">${o.v}${o.u ? `<small> ${esc(o.u)}</small>` : ''}</span>
      <span class="s"><span class="bmi">${o.g}${esc(o.lbl)}</span></span>
      <span class="s">${esc(o.note || '')}</span>
      ${o.vals.length > 1 ? spark(o.vals, o.ok ? '#0B0B0F' : '#FF7A5C', 'bd' + n) : ''}</button>`; };
  if (bp) {
    const cat = L.bpCategory(bp.sys, bp.dia).split(' · ')[0], ok = /^(Optimal|Normal)$/.test(cat);
    ok ? good++ : watch++;
    add('Heart', tile({ act: 'health', kind: 'bp', title: 'Blood pressure', v: `${bp.sys}<small>/${bp.dia}</small>`, g: bandGauge(bp.sys, 90, 129, 80, 160), lbl: cat, note: fmtShortDate(bp.date), ok, lv: ok ? 'good' : 'watch', vals: list.filter(r => r.sys).slice(0, 8).reverse().map(r => r.sys) }));
  }
  else if (allTests().length) add('Heart', tile({ act: 'health', kind: 'bp', title: 'Blood pressure', v: '–', g: emptyGauge(), lbl: 'No reading yet', note: 'Normal under 130/85', ok: true, vals: [] }));
  for (const x of allTests()) {
    if (!(x.hist || []).length) { add(x.sec, tile({ act: 'lab', id: x.id, title: x.title, v: '–', u: '', g: emptyGauge(), lbl: 'No result yet', note: 'Normal ' + (x.rangeText || `${x.lo}–${x.hi}`), ok: true, vals: [] })); continue; }
    const last = x.hist[x.hist.length - 1][1];
    x.ok ? good++ : watch++;
    add(x.sec, tile({ act: 'lab', id: x.id, title: x.title, v: esc(labNum(x, last)), u: x.unit, g: bandGauge(last, x.lo, x.hi, x.min, x.max), lbl: x.verdict, note: x.note, ok: x.ok, lv: x.level || (x.ok ? 'good' : 'watch'), vals: x.hist.map(h => h[1]) }));
  }
  const order = ['Heart', 'Sugar', 'Sugar and weight', 'Kidneys and salts', 'Blood', 'Other'];
  const secs = [...order, ...Object.keys(tiles).filter(k => !order.includes(k))].filter(k => tiles[k]).map(k => `<div class="list"><p class="label">${esc(k)}</p><div class="tiles">${tiles[k].join('')}</div></div>`).join('');
  const row = (a, c, v) => `<div class="grow"><span class="main"><span style="font-weight:600">${esc(a)}</span>${c ? `<small>${esc(c)}</small>` : ''}</span><span class="val" style="white-space:nowrap">${esc(v)}</span></div>`;
  const life = [];
  for (const l of b.life || []) if (l.since) {
    // full months, then the exact number of days in brackets when a day is known: 17 months (541 days)
    const day = l.since.length > 7, m = monthsSince(l.since) - (day && Number(today().slice(8, 10)) < Number(l.since.slice(8, 10)) ? 1 : 0);
    const days = day ? L.daysBetween(l.since, today()) : null;
    const since = 'Since ' + (day ? Number(l.since.slice(8, 10)) + ' ' : '') + L.MONTHS[Number(l.since.slice(5, 7)) - 1] + ' ' + l.since.slice(0, 4);
    life.push(row(l.title, since, `${m >= 1 ? `${m} ${m === 1 ? 'month' : 'months'}` : 'This month'}${days !== null ? ` (${days} ${days === 1 ? 'day' : 'days'})` : ''}`));
  }
  // Surgery and procedures, newest first. A date can be a year, a month (YYYY-MM) or a day
  const pdate = d => d.length === 4 ? d : d.length === 7 ? fmtMonthYear(d + '-01') : fmtFullDate(d);
  const plist = (b.procedures || []).slice().sort((x, y) => y.date.localeCompare(x.date));
  const pOpen = ui.open.has('procs');
  // An accordion, closed by default, built like Settings' "Paused and finished"
  const procs = `<div class="group"><div class="${pOpen ? 'open' : ''}">
      <button class="grow fold-p" data-act="fold" data-id="procs" aria-expanded="${pOpen}" style="width:100%;border:none;background:transparent;padding:0;color:inherit"><span style="font-weight:600">Surgery &amp; procedures</span><span style="display:flex;align-items:center;gap:8px"><span class="val">${plist.length}</span>${pOpen ? I.chev().replace('class="chev"', 'class="chev" style="transform:rotate(180deg)"') : I.chev()}</span></button>
      <div class="fold-list" style="padding:0">${plist.map(p => `<div class="grow" style="border-top:1px solid #E5E5EA;border-bottom:none"><span class="main"><span style="font-weight:600">${esc(p.title)}</span>${p.sub ? `<small>${esc(p.sub)}</small>` : ''}</span><span class="val" style="white-space:nowrap">${esc(pdate(p.date))}</span></div>`).join('') || '<div class="grow" style="border-top:1px solid #E5E5EA;border-bottom:none"><span class="main"><small>Nothing added yet</small></span></div>'}</div>
    </div></div>`;
  const share = tabletShare();
  if (share !== null) life.push(row('Tablets taken', 'Last 30 days', share + '%'));
  // Coming up: a row with more to read opens its own page
  const crow = (c, i) => { const v = c.date ? `${relDay(c.date) || fmtShortDate(c.date)}${c.time ? ' ' + c.time : ''}` : (c.val || '');
    return c.info ? `<button class="grow" data-act="info" data-id="${i}" style="width:100%;border-left:none;border-right:none;border-top:none;background:transparent;padding:0;text-align:left;color:inherit"><span class="main"><span style="font-weight:600">${esc(c.title)}</span>${c.sub ? `<small>${esc(c.sub)}</small>` : ''}</span><span style="display:flex;align-items:center;gap:8px"><span class="val" style="white-space:nowrap">${esc(v)}</span>${I.right()}</span></button>` : row(c.title, c.sub, v); };
  const coming = (b.coming || []).map((c, i) => [c, i]).filter(([c]) => !c.date || c.date >= today()).map(([c, i]) => crow(c, i)).join('');
  const total = good + watch;
  const hero = !total || !bodyTests().length ? emptyHero('Nothing here yet', 'Results appear here later')
    : `<div class="hero slim"><div class="slim-row">${brandMark(56, !watch)}<div><p class="name">${!watch ? 'All looking good' : watch <= good ? 'Mostly on track' : 'Some things to watch'}</p><p class="sub">${good} normal · ${watch} to watch</p></div></div></div>`;
  return `<div class="screen">${header('Body')}${hero}
    ${life.length ? `<div class="list"><p class="label">Your life</p><div class="group">${life.join('')}</div></div>` : ''}
    ${procs}
    ${secs}
    ${healthSummary(b)}
    <div class="list"><p class="label">Coming up</p><div class="group">${coming || '<div class="grow"><span class="main"><small>Nothing planned yet</small></span></div>'}</div></div>
  </div>`;
}
// The grade as a horizontal 1 to 10 bar: ten segments, lit up to the score
function scoreBar(score, word, label, avg, avgLabel, avgNote) {
  const segs = Array.from({ length: 10 }, (_, i) => { const n = i + 1, part = Math.max(0, Math.min(1, score - i));
    return `<span class="sum-seg${n === Math.ceil(score) ? ' now' : ''}"><span style="width:${part * 100}%"></span></span>`; }).join('');
  return `<div class="sum-score"><p class="sum-num">${score}<small> / 10</small></p><p class="sum-word">${esc(word)}</p></div>
    <div class="sum-barwrap"><div class="sum-bar">${segs}</div>${avg ? `<span class="sum-avg" style="left:calc(${avg * 10}% - 2px)"></span>` : ''}</div>
    <div class="sum-ends"><span>1</span><span>${esc(label || '')}</span><span>10</span></div>
    ${avg ? `<div class="sum-key"><span><i class="you"></i>You · ${score}</span><span><i class="avg"></i>${esc(avgLabel || 'Average')} · ${avg}</span></div>${avgNote ? `<p class="sum-avgnote">${esc(avgNote)}</p>` : ''}` : ''}`;
}
// Claude's health summary: an accordion above Coming up, written from the record (state.body.summary)
function healthSummary(b) {
  const sm = b.summary, open = ui.open.has('sum');
  const chev = open ? I.chev().replace('class="chev"', 'class="chev" style="transform:rotate(180deg)"') : I.chev();
  const head = `<div class="group"><button class="grow" data-act="fold" data-id="sum" aria-expanded="${open}" style="width:100%;border:none;background:transparent;padding:0;color:inherit"><span class="main"><span style="font-weight:600">Claude's health summary</span><small>${sm ? 'Written ' + esc(fmtShortDate(sm.written)) : 'Not enough data yet'}</small></span><span style="display:flex;align-items:center;gap:8px"><span class="val">${sm ? (sm.score ? sm.score + '/10' : esc(sm.verdict.word)) : '–'}</span>${chev}</span></button></div>`;
  if (!open) return `<div class="list">${head}</div>`;
  if (!sm) return `<div class="list">${head}<div class="sum-empty"><p class="sum-h">Not enough data yet</p><p>Claude writes this summary once your test results are in. It looks at your tests, your medicines and your age, and explains it all in plain words.</p></div></div>`;
  const dot = st => `<span class="sum-dot ${st}"></span>`;
  const areas = sm.areas.map(([t, st]) => `<span class="sum-area">${dot(st)}${esc(t)}</span>`).join('');
  const points = (list, st) => list.map(([t, p, lv]) => `<div class="sum-pt">${dot(lv || st)}<div><p class="sum-t">${esc(t)}</p><p>${esc(p)}</p></div></div>`).join('');
  const moves = sm.next.map(([t, p], i) => `<div class="sum-move"><span class="sum-n">${i + 1}</span><div><p class="sum-t">${esc(t)}</p><p>${esc(p)}</p></div></div>`).join('');
  const mark = st => st === 'done' ? '<span class="sum-ck done"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="#0B0B0F" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' : `<span class="sum-ck ${st}"></span>`;
  const checks = sm.checks.map(c => `<div class="sum-check">${mark(c.st)}<span class="sum-ct">${esc(c.t)}</span><span class="sum-cv ${c.st}">${esc(c.v)}</span></div>`).join('');
  return `<div class="list">${head}
    <div class="sum">
      <div class="hero sum-hero"><p class="kicker">OVERALL</p>${sm.score ? scoreBar(sm.score, sm.verdict.word, sm.scoreFor, sm.avg, sm.avgLabel, sm.avgNote) : `<p class="big">${esc(sm.verdict.word)}</p>`}<p class="sub">${esc(sm.verdict.line)}</p><div class="sum-areas">${areas}</div><div class="sum-legend"><span>${dot('good')}Good</span><span>${dot('watch')}Watch</span><span>${dot('act')}Act on</span></div></div>
      <div class="sum-card"><p class="sum-h">Going well</p>${points(sm.good, 'good')}</div>
      <div class="sum-card"><p class="sum-h">Keep an eye on</p>${points(sm.watch, 'watch')}</div>
      <div class="sum-card dark"><p class="sum-h">Your next 3 moves</p>${moves}</div>
      <div class="sum-card"><p class="sum-h">${esc(sm.checksTitle)}</p>${checks}</div>
      <p class="sum-foot">${esc(sm.foot)}</p>
    </div></div>`;
}
// One test on its own page: the trend, what it is, what your number means, what you can do
function viewLab() {
  const x = allTests().find(t => t.id === ui.lab);
  if (!x) { ui.lab = null; return ''; }
  if (!(x.hist || []).length) {
    const sec0 = (h, p) => `<div class="lab-sec"><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`;
    return `<div class="page"><div class="screen">
    <div class="nav"><button class="l" data-act="lab-close">Done</button><span class="c">${esc(x.title)}</span><span class="r"></span></div>
    <div class="hero chart"><div class="chart-top"><div><p class="kicker">${esc(x.title.toUpperCase())}</p><p class="big">–</p><p class="sub">No result yet</p></div><div class="bmi-box"><p class="kicker">NORMAL</p><p class="bmi-v lvl">${esc(x.rangeText || `${x.lo}–${x.hi}`)}${x.unit && x.unit !== 'LDL' ? ' ' + esc(x.unit) : ''}</p></div></div></div>
    <div>${sec0('What it is', x.what)}${sec0('Your number', 'No result yet. When your results come in from your doctor, Claude adds them here, with a chart and notes on what you can do.')}</div>
  </div></div>`;
  }
  const t = today(), last = x.hist[x.hist.length - 1];
  const from = x.hist.length > 1 ? x.hist[0][0] : L.addDays(last[0], -365);
  const color = x.ok ? '#C8F031' : '#FF7A5C';
  const range = x.rangeText || `${x.lo}–${x.hi}`;
  const box = `<div class="bmi-box"><p class="kicker">LEVEL</p><p class="bmi-v lvl">${esc(x.verdict)}</p>${bandGauge(last[1], x.lo, x.hi, x.min, x.max).replace('#111111', '#FFFFFF').replace('fill="#D1D1D6"', 'fill="#3A3A42"')}<p class="sub">Normal ${esc(range)}</p></div>`;
  const card = `<div class="hero chart"><div class="chart-top"><div><p class="kicker">${esc(x.title.toUpperCase())}</p><p class="big">${esc(labNum(x, last[1]))}${x.unit ? ` <span style="font-size:20px;color:#A1A1A6">${esc(x.unit)}</span>` : ''}</p><p class="sub">Last test ${esc(fmtFullDate(last[0]))}</p></div>${box}</div>
    ${lineChart([{ pts: x.hist.map(h => [h[0], h[1]]), color }], from, t, [x.lo, x.hi].filter(v => v > 0), fmtMonthYear(from), true, [x.lo, x.hi])}
    <div class="chart-foot"><span class="key"><i class="band-key"></i>Normal range · ${esc(range)}${x.unit && x.unit !== 'LDL' ? ' ' + esc(x.unit) : ''}</span><span></span></div></div>`;
  const sec = (h, p, cls, foot) => p ? `<div class="lab-sec${cls ? ' ' + cls : ''}"><h3>${esc(h)}</h3><p>${esc(p)}</p>${foot ? `<p class="lab-for">${esc(foot)}</p>` : ''}</div>` : '';
  const forDate = x.noteFor || last[0];
  const rows = x.hist.slice().reverse().map(h => `<div class="grow"><span style="font-weight:600">${esc(labNum(x, h[1]))}${x.unit ? ' ' + esc(x.unit) : ''}</span><span class="val">${esc(fmtFullDate(h[0]))}</span></div>`).join('');
  return `<div class="page"><div class="screen">
    <div class="nav"><button class="l" data-act="lab-close">Done</button><span class="c">${esc(x.title)}</span><span class="r"></span></div>
    ${card}
    <div>${sec('What it is', x.what)}${sec('Your number', x.means)}${sec("What you can do · Claude's notes", x.help, 'alert', `Written for your ${fmtFullDate(forDate)} result${forDate < last[0] ? ' · ask Claude to refresh' : ''}`)}</div>
    <div><p class="label" style="margin-left:4px">All results</p><div class="group">${rows}</div></div>
  </div></div>`;
}

// A plain-words page for an item under Coming up (for example the vaccines that are due)
function viewInfo() {
  const c = ((state.body || {}).coming || [])[ui.info];
  if (!c || !c.info) { ui.info = null; return ''; }
  const secs = (c.info.sections || []).map(([h, p], i, all) => `<div class="lab-sec${/claude/i.test(h) ? ' alert' : ''}"><h3>${esc(h)}</h3><p>${esc(p)}</p>${/claude/i.test(h) && c.info.noteFor ? `<p class="lab-for">Written ${esc(fmtFullDate(c.info.noteFor))}</p>` : ''}</div>`).join('');
  return `<div class="page"><div class="screen">
    <div class="nav"><button class="l" data-act="info-close">Done</button><span class="c">${esc(c.title)}</span><span class="r"></span></div>
    <div>${secs}</div>
  </div></div>`;
}
function render() {
  if (isIOS() && !isStandalone() && !PREVIEW) { $app.innerHTML = viewInstall(); return; }
  if (!state) { $app.innerHTML = ''; return; }
  let html = ui.tab === 'inj' ? viewInjections() : ui.tab === 'pill' ? viewPills() : ui.tab === 'cal' ? viewCalendar() : ui.tab === 'body' ? viewBody() : viewSettings();
  html += tabbar() + '<div class="statusbar"></div>';
  if (ui.edit) html += ui.edit.type === 'inj' ? viewEditInj() : viewEditPill();
  if (ui.health) html += viewHealth();
  if (ui.lab) html += viewLab();
  if (ui.info !== null) html += viewInfo();
  if (ui.doctor) html += viewDoctor();
  if (ui.sheet) html += viewSheet();
  if (ui.bp) html += viewBpForm();
  if (ui.talk) html += viewTalk();
  const page = document.querySelector('.page');
  const scroll = page ? page.scrollTop : null;
  $app.innerHTML = html;
  if (scroll !== null) { const p = document.querySelector('.page'); if (p) p.scrollTop = scroll; }
  if (ui.talk) talkShown();
}

let toastTimer = null;
function toast(msg) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = msg;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 2600);
}

// ---------- actions ----------
function openBp(ymd, mode) {
  const prev = readings().find(r => r.weight);
  ui.bp = { mode: mode === 'w' ? 'w' : 'bp', ymd: ymd || today(), sys: '', dia: '', pulse: '', weight: '', unit: (prev && prev.unit) || state.settings.weightUnit || 'lb' };
}

function markTaken(key, ymd) {
  const n = now();
  ymd = ymd || n.ymd;
  state.log[ymd] = state.log[ymd] || {};
  state.log[ymd][key] = ymd === n.ymd ? L.fromMin(n.min) : (state.log[ymd][key] || 'done');
  delete state.later[ymd + '|' + key];
  save();
}

function startEditInj(id) {
  const x = state.injections.find(i => i.id === id);
  const t = today();
  const draft = x ? JSON.parse(JSON.stringify(x)) : { id: uid(), name: '', amount: 0, unit: 'ml', time: '20:00', repeat: { type: 'weekly', days: [] }, history: [] };   // no dose and no day yet: testers took a filled-in dose for their own
  if (!draft.repeat) draft.repeat = { type: 'weekly', days: [] };
  if (!draft.repeat.days) draft.repeat.days = [];
  if (!draft.repeat.n) draft.repeat.n = 2;
  if (!draft.repeat.start) draft.repeat.start = t;
  ui.edit = { type: 'inj', isNew: !x, draft, orig: x ? { amount: x.amount, unit: x.unit } : null };
}
function startEditPill(id) {
  const x = state.pills.find(p => p.id === id);
  const draft = x ? { ...x } : { id: uid(), name: '', amount: '1 tablet', moments: ['morning'] };
  draft.moments = [...L.momentsOf(draft)];
  delete draft.moment;
  const a = parsePillAmount(draft.amount);
  draft.pillN = a ? a.n : 1; draft.pillKind = a ? a.kind : 'tablet';
  draft.pillKeep = !a && !!(draft.amount || '').trim(); // an amount written some other way stays as it is until changed
  ui.edit = { type: 'pill', isNew: !x, draft };
}

function saveInj() {
  const e = ui.edit, d = e.draft;
  d.name = (d.name || '').trim();
  if (!d.name) { toast('Type the name first'); const f = document.querySelector('[data-field="name"]'); if (f) f.focus(); return false; }
  if (!(d.amount > 0)) { toast('Set your dose with + and −'); return false; }
  if (d.repeat.type === 'weekly' && !d.repeat.days.length) { toast('Tap the days you take it'); return false; }
  if (e.orig && (e.orig.amount !== d.amount || e.orig.unit !== d.unit)) {
    d.history = d.history || [];
    d.history.push({ date: today(), from: L.fmtAmount(e.orig), to: L.fmtAmount(d) });
    d.history = d.history.slice(-20);
  }
  const i = state.injections.findIndex(x => x.id === d.id);
  if (i >= 0) state.injections[i] = d; else state.injections.push(d);
  save();
  return true;
}
function savePill() {
  const d = ui.edit.draft;
  d.name = (d.name || '').trim();
  if (!d.name) { toast('Type the name first'); const f = document.querySelector('[data-field="name"]'); if (f) f.focus(); return false; }
  d.amount = d.pillKeep ? (d.amount || '').trim() : pillAmountText(d.pillN, d.pillKind);
  delete d.pillN; delete d.pillKind; delete d.pillKeep;
  const i = state.pills.findIndex(x => x.id === d.id);
  // changing the times only changes today and later: the days before keep the old times
  if (i >= 0) {
    const old = L.momentsOf(state.pills[i]), y = L.addDays(today(), -1);
    const same = old.length === d.moments.length && old.every(m => d.moments.includes(m));
    if (!same && !(d.momentsHist || []).some(h => h.until === y)) d.momentsHist = [...(d.momentsHist || []), { until: y, moments: old }];
  }
  if (i >= 0) state.pills[i] = d; else state.pills.push(d);
  save();
  return true;
}

async function enablePush() {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast('Reminders are off. You can turn them on in Settings.'); render(); return; }
    await subscribePush();
    toast('Reminders are on');
  } catch (err) {
    toast('Could not turn on reminders. Check your connection and try again.');
  }
  render();
}
async function subscribePush() {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { key } = await api('/api/vapid');
    const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((key.length + 3) % 4)), c => c.charCodeAt(0));
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
  }
  await api('/api/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } });
  subscribed = true;
}

function openFromUrl(url) {
  try {
    const u = new URL(url, location.origin);
    const r = u.searchParams.get('r'), d = u.searchParams.get('d');
    if (r && /^\d{4}-\d{2}-\d{2}$/.test(d || '')) {
      // A tapped reminder opens the front page, which shows everything
      ui.edit = null; ui.sheet = null; ui.health = false; ui.doctor = false; ui.bp = null;
      ui.tab = 'inj'; ui.day = null;
    }
    if (u.searchParams.get('b')) {
      // The backup reminder opens Settings, where Save backup is near the top
      ui.edit = null; ui.sheet = null; ui.health = false; ui.doctor = false; ui.bp = null; ui.talk = null;
      ui.tab = 'set'; ui.day = null;
    }
  } catch (_) {}
}

document.addEventListener('click', async ev => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  if ((el.dataset.act === 'close-sheet' || el.dataset.act === 'bp-close' || el.dataset.act === 'talk-close') && ev.target.closest('[data-stop]')) return;
  const a = el.dataset.act;
  const e = ui.edit;
  if (a !== 'del-inj' && a !== 'del-pill' && a !== 'bp-del') ui.armed = null;   // any other tap disarms a delete
  switch (a) {
    case 'talk': openTalk(); break;
    case 'talk-close': closeTalk(); break;
    case 'talk-save': talkSave(); return;
    case 'talk-no': talkNo(); return;
    case 'talk-undo': talkUndo(); return;
    case 'talk-ex': { const inp = document.querySelector('.talk-in'); if (inp && ui.talk) { inp.value = ui.talk.typed = el.textContent; inp.focus(); } return; }   // (20 Dec) an example fills the box
    case 'tab': {
      const to = el.dataset.tab;
      // tapping the page you are on, or leaving the day pages, brings you back to today
      if (to === ui.tab || (to !== 'inj' && to !== 'pill')) ui.day = null;
      ui.tab = to; ui.open.clear(); window.scrollTo(0, 0); break;
    }
    case 'day-today': ui.day = null; ui.open.clear(); window.scrollTo(0, 0); break;
    case 'backup-save': saveBackup(); return;
    case 'restore-no': ui.restore = null; break;
    case 'restore-yes': {
      const st = ui.restore && ui.restore.state;
      ui.restore = null;
      if (!st) break;
      st.log = st.log || {}; st.later = st.later || {};
      st.settings.lastBackup = st.settings.lastBackup || today();
      state = st; save();
      ui.tab = 'inj'; ui.day = null; ui.open.clear(); window.scrollTo(0, 0);
      toast('Everything is back');
      break;
    }
    case 'fold': { const id = el.dataset.id; ui.open.has(id) ? ui.open.delete(id) : ui.open.add(id); break; }
    case 'take': {
      markTaken(el.dataset.key, el.dataset.ymd);
      ui.open.clear();
      if (ui.sheet) { ui.sheet = null; toast('Done'); }
      break;
    }
    case 'later': {
      const { key, ymd } = ui.sheet;
      state.later[ymd + '|' + key] = el.dataset.t;
      save(); ui.sheet = null; toast(`I'll remind you at ${el.dataset.t}`);
      break;
    }
    case 'close-sheet': ui.sheet = null; break;
    case 'edit-inj': startEditInj(el.dataset.id); break;
    case 'new-inj': startEditInj(null); break;
    case 'edit-pill': startEditPill(el.dataset.id); break;
    case 'new-pill': startEditPill(null); break;
    case 'cancel': ui.edit = null; break;
    case 'save-inj': if (saveInj()) ui.edit = null; break;
    case 'save-pill': if (savePill()) ui.edit = null; break;
    case 'del-inj':
      if (confirmDelete(el)) { state.injections = state.injections.filter(x => x.id !== e.draft.id); save(); ui.edit = null; }
      break;
    case 'del-pill':
      if (confirmDelete(el)) { state.pills = state.pills.filter(x => x.id !== e.draft.id); save(); ui.edit = null; }
      break;
    case 'unit': {
      const u = el.dataset.u;
      if (u !== e.draft.unit) { e.draft.unit = u; e.draft.amount = !e.draft.amount ? 0 : u === 'units' ? Math.max(1, Math.round(e.draft.amount)) : Math.min(e.draft.amount, 5); if (u === 'ml' && e.draft.amount > 5) e.draft.amount = 0.5; }
      break;
    }
    case 'amt': {
      const dlt = Number(el.dataset.d);
      if (e.draft.unit === 'units') e.draft.amount = Math.max(0, Math.round(e.draft.amount) + dlt);
      else e.draft.amount = Math.max(0, Math.round((e.draft.amount + dlt * 0.05) * 100) / 100);
      break;
    }
    case 'rep': e.draft.repeat.type = el.dataset.t; if (el.dataset.t === 'every') e.draft.repeat.start = e.draft.repeat.start || today(); break;
    case 'every': e.draft.repeat.n = Math.min(30, Math.max(1, e.draft.repeat.n + Number(el.dataset.d))); break;
    case 'day': {
      const i = Number(el.dataset.i), days = e.draft.repeat.days;
      e.draft.repeat.days = days.includes(i) ? days.filter(x => x !== i) : [...days, i];
      break;
    }
    case 'pill-n': e.draft.pillN = Math.min(10, Math.max(0.5, e.draft.pillN + Number(el.dataset.d) * 0.5)); e.draft.pillKeep = false; break;
    case 'pill-kind': e.draft.pillKind = el.dataset.k; e.draft.pillKeep = false; break;
    case 'moment': {
      const m = el.dataset.m, ms = e.draft.moments;
      if (ms.includes(m)) { if (ms.length > 1) e.draft.moments = ms.filter(x => x !== m); else toast('Pick at least one time'); }
      else e.draft.moments = L.MOMENTS.filter(x => ms.includes(x) || x === m);
      break;
    }
    case 'pause': {
      const info = L.courseInfo(e.draft, today());
      const dr = e.draft;
      if (dr.paused || (info && info.done)) {
        if (dr.paused && dr.until) { dr.past = [...(dr.past || []), [dr.from || '0000-00-00', dr.until]]; dr.from = today(); delete dr.until; }
        dr.paused = false; if (info && info.done) dr.course.start = today();
      }
      else { dr.paused = true; dr.until = L.addDays(today(), -1); }   // keeps the days already taken in the calendar
      break;
    }
    case 'course':
      if (el.dataset.on === '1') { if (!e.draft.course || !e.draft.course.days) e.draft.course = { days: 7, start: today() }; }
      else delete e.draft.course;
      break;
    case 'course-days': e.draft.course.days = Math.min(90, Math.max(1, e.draft.course.days + Number(el.dataset.d))); break;
    case 'doctor': ui.doctor = true; break;
    case 'doctor-close': ui.doctor = false; break;
    case 'doctor-share': shareDoctor(); return;
    case 'doc': {
      const list = el.dataset.kind === 'inj' ? state.injections : state.pills;
      const x = list.find(m => m.id === el.dataset.id);
      if (x) { x.doctor = x.doctor === false; save(); }
      break;
    }
    case 'health': ui.health = el.dataset.kind === 'w' ? 'w' : 'bp'; break;
    case 'bp-range': ui.bpRange = Number(el.dataset.n); break;
    case 'w-range': ui.wRange = Number(el.dataset.n); break;
    case 'health-close': ui.health = false; break;
    case 'lab': ui.lab = el.dataset.id; break;
    case 'lab-close': ui.lab = null; break;
    case 'info': ui.info = Number(el.dataset.id); break;
    case 'info-close': ui.info = null; break;
    case 'bp-open': openBp(el.dataset.ymd, el.dataset.mode); break;
    case 'bp-close': ui.bp = null; break;
    case 'bp-unit': ui.bp.unit = el.dataset.u; break;
    case 'bp-day': state.settings.bpDay = Number(el.dataset.i); save(); break;
    case 'bp-del':
      if (confirmDelete(el)) {
        const r = state.health.readings.find(x => x.id === el.dataset.id);
        if (r) { if (el.dataset.kind === 'w') r.weight = null; else { r.sys = r.dia = r.pulse = null; } }
        state.health.readings = state.health.readings.filter(x => x.sys || x.weight);
        save();
      }
      break;   // (19 Dec) the first tap now redraws too, so the reading shows "Tap again to delete"
    case 'bp-save': {
      const b = ui.bp, num = v => (v === '' || v == null) ? null : Number(v), isW = b.mode === 'w';
      const sys = isW ? null : num(b.sys), dia = isW ? null : num(b.dia), pulse = isW ? null : num(b.pulse), weight = isW ? num(b.weight) : null;
      const hasBp = sys !== null || dia !== null;
      if (!isW && !(Number.isInteger(sys) && Number.isInteger(dia) && sys >= 60 && sys <= 260 && dia >= 30 && dia <= 160 && dia < sys)) { toast(sys !== null && dia !== null && dia >= sys ? 'Systolic must be higher than diastolic' : 'Check systolic and diastolic'); return; }
      if (!isW && pulse !== null && !(pulse >= 30 && pulse <= 220)) { toast('Pulse should be between 30 and 220'); return; }
      if (isW && !(weight > 20 && weight < 700)) { toast('Check the weight'); return; }
      const n = now();
      state.health = state.health || { readings: [] };
      state.health.readings = state.health.readings || [];
      state.health.readings.push({ id: uid(), date: b.ymd, time: b.ymd === n.ymd ? L.fromMin(n.min) : '12:00', sys: hasBp ? sys : null, dia: hasBp ? dia : null, pulse: hasBp ? pulse : null, weight, unit: b.unit });
      state.health.readings = state.health.readings.slice(-400);
      if (isW) state.settings.weightUnit = b.unit;
      if (hasBp && L.itemsFor(state, b.ymd).some(i => i.key === 'bp')) markTaken('bp', b.ymd); else save();
      ui.bp = null;
      toast(hasBp ? `Saved · ${L.bpCategory(sys, dia)}` : 'Saved');
      break;
    }
    case 'cal-day': ui.calSel = el.dataset.ymd; ui.calMonth = el.dataset.ymd.slice(0, 7); ui.tab = 'cal'; ui.calQ = ''; break;
    case 'cal-clear': ui.calQ = ''; break;
    case 'cal-today': ui.calSel = today(); ui.calMonth = today().slice(0, 7); break;
    case 'cal-month': {
      const [cy, cm] = (ui.calMonth || today().slice(0, 7)).split('-').map(Number);
      const idx = cy * 12 + (cm - 1) + Number(el.dataset.d);
      ui.calMonth = `${Math.floor(idx / 12)}-${String(idx % 12 + 1).padStart(2, '0')}`;
      break;
    }
    case 'cal-toggle': {
      const { key, ymd } = el.dataset;
      const lg = state.log[ymd] = state.log[ymd] || {};
      if (lg[key]) { delete lg[key]; save(); if (ymd === today()) toast('Marked as not taken'); }
      else markTaken(key, ymd);
      break;
    }
    case 'notify': {
      const n = L.notifyPrefs(state), k = el.dataset.k;
      n[k] = !n[k];
      state.settings.notify = n; save();
      break;
    }
    case 'enable-push': enablePush(); return;
    case 'test':
      try { const r = await api('/api/test', { method: 'POST' }); toast(r.ok ? 'Test sent. It arrives in a few seconds.' : 'Could not send. Turn reminders off and on again.'); }
      catch (_) { toast('Could not send the test'); }
      return;
  }
  render();
});

// Swipe left for the next day, right for the day before (front page and Tablets)
let swipe = null;
function canSwipeDays() {
  return (ui.tab === 'inj' || ui.tab === 'pill') && !ui.edit && !ui.sheet && !ui.health && !ui.lab && ui.info === null && !ui.doctor && !ui.bp && !ui.talk;
}
function dayAllowed(dir) {
  const d = L.addDays(viewDay(), dir);
  return d >= firstDay() && d <= L.addDays(today(), DAYS_AHEAD);
}
document.addEventListener('touchstart', ev => {
  swipe = null;
  if (!canSwipeDays() || ev.touches.length !== 1) return;
  // anywhere on the page counts, also the empty space below a short list
  const pane = ev.target.closest('.screen.days') && document.querySelector('.day-pane');
  if (!pane || ev.target.closest('input, select, textarea, .head')) return;
  swipe = { pane, x0: ev.touches[0].clientX, y0: ev.touches[0].clientY, t0: Date.now(), dx: 0, lock: null };
}, { passive: true });
document.addEventListener('touchmove', ev => {
  if (!swipe) return;
  const dx = ev.touches[0].clientX - swipe.x0, dy = ev.touches[0].clientY - swipe.y0;
  if (!swipe.lock) {
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
    swipe.lock = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
    if (swipe.lock === 'y') { swipe = null; return; }
    swipe.pane.style.transition = 'none';
  }
  ev.preventDefault();
  // at the first or last day it only gives a little, like a rubber band
  swipe.dx = dayAllowed(dx < 0 ? 1 : -1) ? dx : dx * 0.25;
  swipe.pane.style.transform = `translateX(${swipe.dx}px)`;
}, { passive: false });
function swipeEnd() {
  if (!swipe || swipe.lock !== 'x') { swipe = null; return; }
  const { pane, dx, t0 } = swipe; swipe = null;
  const w = pane.offsetWidth || window.innerWidth, dir = dx < 0 ? 1 : -1;
  const go = dayAllowed(dir) && (Math.abs(dx) > w * 0.22 || (Math.abs(dx) > 40 && Math.abs(dx) / Math.max(1, Date.now() - t0) > 0.45));
  if (!go) { pane.style.transition = 'transform .2s ease'; pane.style.transform = ''; return; }
  pane.style.transition = 'transform .16s ease-in';
  pane.style.transform = `translateX(${dir > 0 ? -w : w}px)`;
  setTimeout(() => {
    const d = L.addDays(viewDay(), dir);
    ui.day = d === today() ? null : d; ui.open.clear();
    render(); window.scrollTo(0, 0);
    const np = document.querySelector('.day-pane');
    if (!np) return;
    np.style.transition = 'none';
    np.style.transform = `translateX(${dir > 0 ? w : -w}px)`;
    np.getBoundingClientRect();
    np.style.transition = 'transform .22s ease-out';
    np.style.transform = '';
  }, 160);
}
document.addEventListener('touchend', swipeEnd);
document.addEventListener('touchcancel', swipeEnd);

// Swipe a sheet down to close it, like the handle suggests
let drag = null;
document.addEventListener('touchstart', ev => {
  const sh = ev.target.closest('.sheet');
  if (!sh || ev.target.closest('input') || ev.target.closest('.talk-log')) return;
  drag = { sh, y0: ev.touches[0].clientY, t0: Date.now(), dy: 0 };
  sh.style.transition = 'none';
}, { passive: true });
document.addEventListener('touchmove', ev => {
  if (!drag) return;
  drag.dy = Math.max(0, ev.touches[0].clientY - drag.y0);
  drag.sh.style.transform = drag.dy ? `translateY(${drag.dy}px)` : '';
  if (drag.dy > 0) ev.preventDefault();
}, { passive: false });
document.addEventListener('touchend', () => {
  if (!drag) return;
  const { sh, dy, t0 } = drag; drag = null;
  const fast = dy > 40 && dy / Math.max(1, Date.now() - t0) > 0.5;
  sh.style.transition = 'transform .22s ease';
  if (dy > 110 || fast) {
    sh.style.transform = 'translateY(110%)';
    setTimeout(() => { ui.sheet = null; ui.bp = null; closeTalk(); render(); }, 200);
  } else sh.style.transform = '';
});

// Deleting asks for a second tap on the same button
// (19 Dec) the screen is redrawn after every tap, so which button is armed is kept in ui.armed, not on the button
function armKey(el) { return el.dataset.act + '|' + (el.dataset.id || ''); }
function armLabel(act, id, label) { return ui.armed === act + '|' + (id || '') ? 'Tap again to delete' : label; }
function confirmDelete(el) {
  const k = armKey(el);
  if (ui.armed === k) { ui.armed = null; return true; }
  ui.armed = k;
  clearTimeout(confirmDelete.t);
  confirmDelete.t = setTimeout(() => { if (ui.armed === k) { ui.armed = null; render(); } }, 3000);
  return false;
}

document.addEventListener('input', ev => {
  const el = ev.target;
  if (el.dataset.bp && ui.bp) { ui.bp[el.dataset.bp] = el.value; return; }
  if (el.hasAttribute('data-talk') && ui.talk) { ui.talk.typed = el.value; return; }
  if (el.hasAttribute('data-calq')) {
    const had = !!ui.calQ.trim();
    ui.calQ = el.value;
    if (had !== !!ui.calQ.trim()) { render(); const i = document.querySelector('[data-calq]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
    else if (ui.calQ.trim()) document.getElementById('cal-body').innerHTML = calSearch(ui.calQ);
    return;
  }
  if (el.dataset.field && ui.edit && el.type !== 'time') ui.edit.draft[el.dataset.field] = el.value;
});
document.addEventListener('change', ev => {
  const el = ev.target;
  if (el.hasAttribute('data-restore')) { readBackup(el); return; }
  if (el.dataset.ht) {
    const sel = document.querySelectorAll('select[data-ht]');
    const ft = Number(sel[0].value), inch = Number(sel[1].value);
    if (sel[0].value !== '' && sel[1].value !== '') { state.settings.heightIn = ft * 12 + inch; save(); render(); }
    return;
  }
  if (el.dataset.set) {
    if (/^\d{2}:\d{2}$/.test(el.value)) { state.settings[el.dataset.set] = el.value; save(); }
    return;
  }
  if (el.dataset.field === 'time' && ui.edit) {
    if (/^\d{2}:\d{2}$/.test(el.value)) ui.edit.draft.time = el.value;
    return;
  }
  if (el.dataset.pick && ui.sheet && /^\d{2}:\d{2}$/.test(el.value)) {
    const { key, ymd } = ui.sheet;
    state.later[ymd + '|' + key] = el.value;
    save(); ui.sheet = null; toast(`I'll remind you at ${el.value}`); render();
  }
});


// ---------- ask dosis ----------
// Tap the AI symbol, type what you want changed, and dosis answers in writing. It shows what it understood and
// saves only after a yes or a tap on Save (ticking something off as taken is the one thing it does right away, with an Undo).
const talkPlain = s => String(s).toLowerCase().replace(/['’]/g, '').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
const TALK_YES = /^(yes|yeah|yep|yup|ja|ok|okay|sure|correct|right|exactly|perfect|accept|confirm|approve|approved|save it|save that|save|do it|go ahead|sounds good|looks good|that is right|thats right|that is correct|thats correct|please do)( (yes|please|thanks|thank you|save it|save that|save|do it|go ahead|that is right|thats right|that is correct|thats correct|correct|sounds good|looks good|it is))*$/;
const TALK_NO = /^(no|nope|nah|nej|cancel|stop|dont|do not|never mind|nevermind|not now|forget it|leave it)( (no|thanks|thank you|please|dont save|do not save|dont save it|leave it|cancel|cancel it|forget it|not now|stop))*$/;
function talkLines(lines) {
  return lines.map(l => `<div class="talk-line${((l.from || '') + l.to).length > 20 ? ' wide' : ''}"><span class="l"><span class="t">${esc(l.title)}</span><span class="s">${esc(l.sub || '')}</span></span>
    <span class="r">${l.from ? `<span class="from">${esc(l.from)}</span><span class="arrow">→</span>` : ''}<span class="to">${esc(l.to)}</span></span></div>`).join('');
}
function talkLog() {
  const t = ui.talk;
  const hints = t.msgs.length === 1 ? `<div class="talk-hints"><p>You can type things like</p>${['I weighed 180 this morning', 'Move my Monday injection to Tuesday', 'What do I take at dinner?'].map(x => `<button type="button" class="talk-ex" data-act="talk-ex">${x}</button>`).join('')}</div>` : '';
  return t.msgs.map(m => `<p class="talk-msg ${m.who}">${esc(m.text)}</p>`).join('') + hints;
}
function talkCard() {
  const t = ui.talk;
  if (t.pending) return `<div class="hero slim talk-card">${talkLines(t.pending.lines)}<div class="btnrow"><button type="button" class="btn lime" data-act="talk-save">Save</button><button type="button" class="btn dark" data-act="talk-no">Not now</button></div></div>`;
  if (t.saved) return `<div class="hero slim talk-card">${talkLines(t.saved.lines)}<div class="talk-done"><span class="ok">${I.check('#C8F031', 16)} Saved</span><button type="button" data-act="talk-undo">Undo</button></div></div>`;
  return '';
}
const talkSendIcon = () => ui.talk.busy ? '<span class="talk-dots"><i></i><i></i><i></i></span>' : I.send();
const talkPlace = () => ui.talk.busy ? 'Thinking…' : ui.talk.pending ? 'Type yes, or what to change' : 'Type what you want changed';
function viewTalk() {
  const t = ui.talk;
  return `<div class="scrim talk-scrim" data-act="talk-close"><div class="sheet talk" data-stop="1">
    <span class="grab"></span>
    <div class="talk-log" id="talk-log">${talkLog()}</div>
    <div id="talk-card">${talkCard()}</div>
    <form class="talk-bar" data-talkform="1">
      <input class="talk-in" data-talk="1" type="text" enterkeyhint="send" autocomplete="off" autocapitalize="sentences" value="${esc(t.typed)}" placeholder="${talkPlace()}" aria-label="Type to dosis">
      <button type="submit" class="talk-send" aria-label="Send">${talkSendIcon()}</button>
    </form>
  </div></div>`;
}
function talkScroll() { const l = document.getElementById('talk-log'); if (l) l.scrollTop = l.scrollHeight; }
// Keeps the sheet sitting right on top of the iPhone keyboard
function talkFit() {
  const sc = document.querySelector('.talk-scrim'), vv = window.visualViewport;
  if (!sc) return;
  if (vv) { sc.style.top = vv.offsetTop + 'px'; sc.style.bottom = 'auto'; sc.style.height = vv.height + 'px'; }
  talkScroll();
}
if (window.visualViewport) { window.visualViewport.addEventListener('resize', talkFit); window.visualViewport.addEventListener('scroll', talkFit); }
// Runs after the screen has been drawn with the sheet open: the first time, the cursor goes straight into the text field
function talkShown() {
  const t = ui.talk;
  talkFit();
  if (t.fresh) { t.fresh = false; const inp = document.querySelector('.talk-in'); if (inp) inp.focus(); }
}
// Updates the open sheet in place, so the text field keeps its place and the keyboard stays up
function talkPaint() {
  const t = ui.talk, log = document.getElementById('talk-log');
  if (!t) return;
  if (!log) { render(); return; }
  log.innerHTML = talkLog();
  document.getElementById('talk-card').innerHTML = talkCard();
  document.querySelector('.talk-send').innerHTML = talkSendIcon();
  const inp = document.querySelector('.talk-in');
  inp.placeholder = talkPlace();
  if (inp.value !== t.typed) inp.value = t.typed;
  talkScroll();
}
function talkSay(text) { if (ui.talk && text) ui.talk.msgs.push({ who: 'dosis', text }); }
function openTalk() {
  if (ui.talk) return;
  const name = (((state.profile || {}).name || '').trim().split(/\s+/)[0]) || '';
  ui.talk = { turn: 0, busy: false, fresh: true, msgs: [{ who: 'dosis', text: `Hi${name ? ' ' + name : ''}. What would you like to change?` }], pending: null, saved: null, typed: '' };
}
function closeTalk() { ui.talk = null; }
// Saves what is waiting, after checking it once more against the list as it is right now
function talkApply(raw) {
  const t = ui.talk, n = now();
  const c = T.checkActions(state, raw, n);
  if (!c.ok.length) return null;
  const before = JSON.stringify(state);
  T.applyActions(state, c.ok, n);
  save();
  t.saved = { lines: c.lines, before };
  t.pending = null;
  return c;
}
function talkSave() {
  const t = ui.talk;
  if (!t || !t.pending) return;
  t.turn++; t.busy = false;
  talkSay(talkApply(t.pending.raw) ? 'Saved.' : 'That no longer fits your list, so I left it as it was.');
  t.pending = null;
  talkPaint();
}
function talkNo() {
  const t = ui.talk;
  if (!t || !t.pending) return;
  t.turn++; t.busy = false; t.pending = null;
  talkSay('Okay, I left it as it was.');
  talkPaint();
}
function talkUndo() {
  const t = ui.talk;
  if (!t || !t.saved) return;
  try { state = JSON.parse(t.saved.before); save(); } catch (_) { return; }
  t.saved = null;
  talkSay('Undone. It is back the way it was.');
  talkPaint();
}
async function talkSend(text) {
  const t = ui.talk;
  if (!t || t.busy) return;
  const turn = ++t.turn;
  const history = t.msgs.slice(-8).map(m => ({ who: m.who, text: m.text }));
  t.msgs.push({ who: 'you', text });
  // A plain yes or no to the card that is showing never needs the AI: it is done at once
  if (t.pending) {
    const plain = talkPlain(text);
    if (TALK_YES.test(plain)) { talkSave(); return; }
    if (TALK_NO.test(plain)) { talkNo(); return; }
  }
  t.saved = null;
  t.busy = true; talkPaint();
  const n = now();
  let res = null, fail = '';
  try {
    res = await api('/api/talk', { method: 'POST', body: { text, ctx: T.contextText(state, n), history, pending: t.pending ? t.pending.raw : null } });
  } catch (err) {
    const code = String(err && err.message).replace('api ', '');
    fail = code === '429' ? 'I have done all I can for today. I am back tomorrow, and everything still works by hand.'
      : code === '503' ? 'This is not switched on for this copy of dosis yet.'
      : 'I could not reach the server. Check your connection and try again.';
  }
  if (ui.talk !== t || t.turn !== turn) return;
  t.busy = false;
  if (!res) { talkSay(fail); talkPaint(); return; }
  let say = res.say || '';
  if (res.decision === 'propose') {
    const c = T.checkActions(state, res.actions, n);
    if (c.ok.length) t.pending = { raw: res.actions, lines: c.lines };
    else { t.pending = null; say = c.bad.length ? 'I could not match that to your list. Could you put it another way?' : 'That is already how it is set.'; }
  } else if (res.decision === 'now') {
    const c = T.checkActions(state, res.actions, n);
    if (c.ok.length) talkApply(res.actions);
    else say = c.bad.length ? 'I could not find that on today\'s list.' : 'That one is already ticked off.';
  } else if (res.decision === 'confirm' && t.pending) {
    if (!talkApply(t.pending.raw)) { t.pending = null; say = 'That no longer fits your list, so I left it as it was.'; }
  } else if (res.decision === 'cancel') {
    t.pending = null;
  }
  talkSay(say || 'Okay.');
  talkPaint();
}
document.addEventListener('submit', ev => {
  if (!ev.target.matches('[data-talkform]')) return;
  ev.preventDefault();
  const t = ui.talk;
  if (!t || t.busy) return;
  const text = (t.typed || '').trim();
  if (!text) return;
  t.typed = '';
  const inp = document.querySelector('.talk-in'); if (inp) inp.value = '';
  talkSend(text.slice(0, 500));
});
// Tapping Send, Save, Not now or Undo must not put the keyboard away
document.addEventListener('mousedown', ev => { if (ui.talk && ev.target.closest && ev.target.closest('.talk-send, .talk-card button')) ev.preventDefault(); });

// ---------- start ----------
async function start() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('message', ev => {
      if (ev.data && ev.data.type === 'open') { openFromUrl(ev.data.url); render(); }
    });
  }
  // Reminders are on by default: the first tap in the app asks the iPhone for permission (iOS needs a tap for that)
  const askOnce = () => {
    document.removeEventListener('click', askOnce, true);
    if (pushSupported() && isStandalone() && Notification.permission === 'default') enablePush();
  };
  document.addEventListener('click', askOnce, true);
  state = loadCached();
  openFromUrl(location.href);
  if (params.has('r') || params.has('b') || (params.has('k') && isStandalone())) history.replaceState(null, '', '/' + (PREVIEW ? '?preview' : ''));
  render();
  try {
    const res = await api('/api/state');
    subscribed = !!res.subscribed;
    const local = state;
    if (res.state && res.state.settings && (!local || (res.state.savedAt || 0) >= (local.savedAt || 0))) state = res.state;
    else { state = local || L.defaultState(); save(); }
  } catch (_) {
    state = state || L.defaultState();
  }
  state.log = state.log || {}; state.later = state.later || {};
  state.injections = state.injections || []; state.pills = state.pills || [];
  if (!state.settings.bpFrom) state.settings.bpFrom = today();   // the weekly check starts the day it was added
  if (!state.settings.backupFrom) { state.settings.backupFrom = today(); save(); }   // the backup reminder counts two weeks from here
  if (!state.since) { const logged = Object.keys(state.log).sort()[0]; state.since = logged && logged < today() ? logged : today(); }
  pruneOld();
  localStorage.setItem('dosis.state', JSON.stringify(state));
  if (pushSupported() && Notification.permission === 'granted' && isStandalone()) subscribePush().catch(() => {});
  render();
}

let hiddenAt = 0;
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') { hiddenAt = Date.now(); return; }
  if (hiddenAt && Date.now() - hiddenAt > 5 * 60000) ui.day = null;
  if (!ui.edit && saveTimer === null) {
    try {
      const res = await api('/api/state');
      subscribed = !!res.subscribed;
      if (res.state && res.state.settings && (res.state.savedAt || 0) > (state.savedAt || 0)) state = res.state;
    } catch (_) {}
  }
  render();
});
setInterval(() => { const f = document.activeElement; if (!ui.edit && !ui.sheet && !ui.bp && !ui.talk && !ui.calQ && document.visibilityState === 'visible' && !(f && f.tagName === 'INPUT')) render(); }, 30000);

start();
