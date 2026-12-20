// Ask dosis: the plain-words summary the assistant reads, and the small set of changes it may propose.
// Nothing in here saves by itself. A change is checked first, shown to the person, and only applied after their yes.
import * as L from './logic.js';

const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const PILL_RE = /^(\d+)?\s*(½)?\s*(tablet|capsule|caplet)s?$/i;
const newId = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(16).padStart(2, '0')).join('');
const longDay = ymd => { const [, m, d] = ymd.split('-').map(Number); return `${DAY_LONG[L.weekdayOf(ymd)]} ${d} ${L.MONTHS[m - 1]}`; };
const shortDay = ymd => { const [, m, d] = ymd.split('-').map(Number); return `${L.DAY_SHORT[L.weekdayOf(ymd)]} ${d} ${L.MONTHS_SHORT[m - 1]}`; };
const dayWord = (ymd, today) => ymd === today ? 'today' : ymd === L.addDays(today, -1) ? 'yesterday' : shortDay(ymd);

function pillNum(s) {
  const m = String(s || '').trim().match(PILL_RE);
  if (!m || (!m[1] && !m[2])) return null;
  return { n: Number(m[1] || 0) + (m[2] ? 0.5 : 0), kind: m[3].toLowerCase() };
}
function pillText(n, kind) {
  const w = Math.floor(n), h = n - w >= 0.5;
  return `${(w ? String(w) : '') + (h ? '½' : '') || '0'} ${kind}${n > 1 ? 's' : ''}`;
}
function repeatWords(inj) {
  const r = inj.repeat || {};
  if (r.type === 'every') return Number(r.n) === 1 ? 'every day' : `every ${r.n} days (counted from ${r.start || 'today'})`;
  const days = (r.days || []).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  if (days.length === 7) return 'every day';
  return days.length ? 'every ' + days.map(d => DAY_LONG[d]).join(', ') : 'no days picked';
}
function repeatShort(r, today) {
  if (!r) return '';
  if (r.type === 'every') {
    const n = Math.max(1, Number(r.n) || 1);
    const from = r.start && r.start > today ? ` from ${shortDay(r.start)}` : '';
    return (n === 1 ? 'Every day' : n === 2 ? 'Every other day' : `Every ${n} days`) + from;
  }
  return L.repeatText({ repeat: r });
}

// What the assistant is told about this phone's list. Plain text, no more than it needs.
export function contextText(state, n) {
  const s = state.settings || {};
  const t = n.ymd;
  const out = [];
  out.push(`TODAY: ${longDay(t)} (${t}). Time now ${L.fromMin(n.min)}. Tomorrow is ${longDay(L.addDays(t, 1))} (${L.addDays(t, 1)}).`);
  const next = []; for (let i = 1; i <= 7; i++) { const d = L.addDays(t, i); next.push(`${DAY_LONG[L.weekdayOf(d)]} ${d}`); }
  out.push(`NEXT 7 DAYS: ${next.join(', ')}.`);
  const name = ((state.profile || {}).name || '').trim().split(/\s+/)[0];
  if (name) out.push(`PERSON'S FIRST NAME: ${name}`);
  out.push(`TABLET TIMES (all tablets of one moment are taken together): ${L.MOMENTS.map(m => `${m} ${s[m] || '-'}`).join(', ')}`);
  const live = x => !x.paused && L.isActiveOn(x, t);
  const pills = state.pills || [], injs = state.injections || [];
  out.push('TABLETS:');
  for (const p of pills.filter(live)) out.push(`- id ${p.id} | ${p.name} | ${p.amount || '1 tablet'} each time | moments: ${L.MOMENTS.filter(m => L.momentsOf(p).includes(m)).join(', ')}`);
  if (!pills.some(live)) out.push('- none');
  out.push('TABLETS BY MOMENT (exactly what is taken when; a moment not listed for a tablet means it is NOT taken then):');
  for (const m of L.MOMENTS) { const at = pills.filter(live).filter(p => L.momentsOf(p).includes(m)); out.push(`- ${m} ${s[m] || '-'}: ${at.length ? at.map(p => `${p.name} (${p.amount || '1 tablet'})`).join(', ') : 'no tablets'}`); }
  out.push('INJECTIONS:');
  for (const x of injs.filter(live)) out.push(`- id ${x.id} | ${x.name} | ${L.fmtAmount(x)} | at ${x.time || '20:00'} | ${repeatWords(x)}`);
  if (!injs.some(live)) out.push('- none');
  const off = [...pills, ...injs].filter(x => !live(x));
  if (off.length) { out.push('PAUSED OR FINISHED (not reminding now):'); for (const x of off) out.push(`- id ${x.id} | ${x.name}`); }
  out.push("TODAY'S LIST:");
  const items = L.itemsFor(state, t);
  for (const i of items) out.push(`- key ${i.key} | ${i.name} | ${i.eff} | ${i.takenAt ? 'taken ' + i.takenAt : 'not taken yet'}`);
  if (!items.length) out.push('- nothing today');
  const rs = ((state.health || {}).readings || []).slice().sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const w = rs.find(r => r.weight), b = rs.find(r => r.sys);
  const unit = (w && w.unit) || s.weightUnit || 'lb';
  out.push(`WEIGHT: unit ${unit}. ${w ? `Last: ${w.weight} ${w.unit || unit} on ${w.date}` : 'No reading yet'}.`);
  out.push(`BLOOD PRESSURE: ${b ? `Last: ${b.sys}/${b.dia}${b.pulse ? ' pulse ' + b.pulse : ''} on ${b.date}` : 'No reading yet'}.`);
  return out.join('\n');
}

const num = v => (typeof v === 'number' && isFinite(v)) ? v : (typeof v === 'string' && v.trim() !== '' && isFinite(Number(v))) ? Number(v) : null;
const dateOr = (v, today) => (typeof v === 'string' && YMD_RE.test(v) && v <= today && v >= L.addDays(today, -366)) ? v : today;
const findMed = (state, id) => {
  const inj = (state.injections || []).find(x => x.id === id);
  if (inj) return { med: inj, kind: 'inj' };
  const pill = (state.pills || []).find(x => x.id === id);
  return pill ? { med: pill, kind: 'pill' } : null;
};

// Checks what the assistant proposed against the real list. Returns the clean changes and one line each for the
// "Shall I save this?" card. Anything that does not fit is dropped and named in `bad`.
export function checkActions(state, actions, n) {
  const today = n.ymd, s = state.settings || {};
  const ok = [], lines = [], bad = [];
  // Two changes to the same medicine in one breath ("move it to Tuesday, then every other day") count as one: the later words win
  const list = [];
  for (const a of Array.isArray(actions) ? actions.slice(0, 8) : []) {
    if (!a || typeof a !== 'object') continue;
    const prev = (a.do === 'injection' || a.do === 'tablet') ? list.find(x => x.do === a.do && x.id === a.id) : null;
    if (!prev) { list.push({ ...a }); continue; }
    if (a.every != null) delete prev.days;
    if (Array.isArray(a.days) && a.days.length) { delete prev.every; delete prev.start; }
    for (const [k, v] of Object.entries(a)) if (v != null && v !== '' && !(Array.isArray(v) && !v.length)) prev[k] = v;
  }
  for (const a of list.slice(0, 6)) {
    if (!a || typeof a !== 'object') continue;
    const kind = String(a.do || '');
    if (kind === 'weight') {
      const v = num(a.value), unit = a.unit === 'kg' || a.unit === 'lb' ? a.unit : (s.weightUnit || 'lb');
      if (!(v > 20 && v < 700)) { bad.push('weight'); continue; }
      const date = dateOr(a.date, today), value = Math.round(v * 10) / 10;
      ok.push({ do: 'weight', value, unit, date });
      lines.push({ title: 'Weight', sub: dayWord(date, today), to: `${value} ${unit}` });
    } else if (kind === 'bp') {
      const sys = num(a.sys), dia = num(a.dia), pulse = num(a.pulse);
      if (!(sys >= 60 && sys <= 260 && dia >= 30 && dia <= 160)) { bad.push('blood pressure'); continue; }
      const date = dateOr(a.date, today), p = pulse >= 20 && pulse <= 250 ? Math.round(pulse) : null;
      ok.push({ do: 'bp', sys: Math.round(sys), dia: Math.round(dia), pulse: p, date });
      lines.push({ title: 'Blood pressure', sub: dayWord(date, today), to: `${Math.round(sys)}/${Math.round(dia)}${p ? ' · pulse ' + p : ''}` });
    } else if (kind === 'moment_time') {
      if (!L.MOMENTS.includes(a.moment) || !TIME_RE.test(a.time || '')) { bad.push('time'); continue; }
      if (s[a.moment] === a.time) continue;
      ok.push({ do: 'moment_time', moment: a.moment, time: a.time });
      lines.push({ title: `${L.MOMENT_LABEL[a.moment]} tablets`, sub: 'every day', from: s[a.moment], to: a.time });
    } else if (kind === 'tablet') {
      const p = (state.pills || []).find(x => x.id === a.id);
      if (!p) { bad.push('tablet'); continue; }
      const c = { do: 'tablet', id: p.id };
      if (Array.isArray(a.moments) && a.moments.length) {
        const ms = L.MOMENTS.filter(m => a.moments.includes(m)), old = L.MOMENTS.filter(m => L.momentsOf(p).includes(m));
        if (ms.length && ms.join() !== old.join()) {
          c.moments = ms;
          lines.push({ title: p.name, sub: 'when', from: old.map(m => L.MOMENT_LABEL[m]).join(', '), to: ms.map(m => L.MOMENT_LABEL[m]).join(', ') });
        }
      }
      const amt = num(a.amount);
      if (amt !== null) {
        const cur = pillNum(p.amount), nn = Math.round(amt * 2) / 2;
        if (!(nn >= 0.5 && nn <= 10)) { bad.push('amount'); continue; }
        const text = pillText(nn, cur ? cur.kind : 'tablet');
        if (text !== p.amount) { c.amount = text; lines.push({ title: p.name, sub: 'each time', from: p.amount || '', to: text }); }
      }
      if (c.moments || c.amount) ok.push(c);
    } else if (kind === 'injection') {
      const x = (state.injections || []).find(i => i.id === a.id);
      if (!x) { bad.push('injection'); continue; }
      const c = { do: 'injection', id: x.id };
      if (a.time != null && a.time !== '') {
        if (!TIME_RE.test(a.time)) { bad.push('time'); continue; }
        if (a.time !== x.time) { c.time = a.time; lines.push({ title: x.name, sub: 'time', from: x.time || '20:00', to: a.time }); }
      }
      const every = num(a.every);
      let rep = null;
      if (every !== null && every >= 1) {
        const k = Math.round(every);
        if (k > 30) { bad.push('days'); continue; }
        const start = (typeof a.start === 'string' && YMD_RE.test(a.start) && a.start >= L.addDays(today, -60) && a.start <= L.addDays(today, 60)) ? a.start : today;
        rep = { type: 'every', n: k, start };
      } else if (Array.isArray(a.days) && a.days.length) {
        const days = [...new Set(a.days.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))];
        if (!days.length) { bad.push('days'); continue; }
        rep = { type: 'weekly', days };
      }
      if (rep) {
        const from = repeatShort(x.repeat, today), to = repeatShort(rep, today);
        const same = from === to && (rep.type !== 'every' || (x.repeat || {}).start === rep.start);
        if (!same) { c.repeat = rep; lines.push({ title: x.name, sub: 'days', from, to }); }
      }
      const amt = num(a.amount);
      if (amt !== null) {
        const nn = x.unit === 'units' ? Math.round(amt) : Math.round(amt * 100) / 100;
        if (!(nn > 0) || (x.unit !== 'units' && nn > 5) || (x.unit === 'units' && nn > 300)) { bad.push('dose'); continue; }
        if (nn !== Number(x.amount)) { c.amount = nn; lines.push({ title: x.name, sub: 'dose', from: L.fmtAmount(x), to: L.fmtAmount({ ...x, amount: nn }) }); }
      }
      if (c.time || c.repeat || c.amount != null) ok.push(c);
    } else if (kind === 'pause' || kind === 'resume') {
      const f = findMed(state, a.id);
      if (!f) { bad.push('medicine'); continue; }
      const info = L.courseInfo(f.med, today), isOn = !f.med.paused && !(info && info.done);
      if ((kind === 'pause') !== isOn) continue;
      ok.push({ do: kind, id: f.med.id });
      lines.push({ title: f.med.name, sub: 'reminders', from: isOn ? 'On' : 'Paused', to: isOn ? 'Paused' : 'On' });
    } else if (kind === 'taken') {
      const date = dateOr(a.date, today), undo = a.undo === true;
      const it = L.itemsFor(state, date).find(i => i.key === a.key);
      if (!it) { bad.push('item'); continue; }
      if (undo ? !it.takenAt : !!it.takenAt) continue;
      ok.push({ do: 'taken', key: it.key, date, undo });
      lines.push({ title: it.name, sub: dayWord(date, today), to: undo ? 'Not taken' : 'Taken' });
    } else if (kind === 'later') {
      const it = L.itemsFor(state, today).find(i => i.key === a.key);
      if (!it || it.takenAt || !TIME_RE.test(a.time || '')) { bad.push('reminder'); continue; }
      if (it.eff === a.time) continue;
      ok.push({ do: 'later', key: it.key, time: a.time });
      lines.push({ title: it.name, sub: 'today only', from: it.eff, to: a.time });
    } else if (kind) bad.push(kind);
  }
  return { ok, lines, bad };
}

// Applies checked changes to the list, the same way the app's own forms do. Call checkActions first.
export function applyActions(state, checked, n) {
  const today = n.ymd, yesterday = L.addDays(today, -1);
  const take = (key, ymd) => {
    state.log = state.log || {}; state.later = state.later || {};
    state.log[ymd] = state.log[ymd] || {};
    state.log[ymd][key] = ymd === today ? L.fromMin(n.min) : (state.log[ymd][key] || 'done');
    delete state.later[ymd + '|' + key];
  };
  for (const a of checked) {
    if (a.do === 'weight' || a.do === 'bp') {
      state.health = state.health || { readings: [] };
      state.health.readings = state.health.readings || [];
      const isW = a.do === 'weight';
      const unit = isW ? a.unit : (state.settings.weightUnit || 'lb');
      state.health.readings.push({ id: newId(), date: a.date, time: a.date === today ? L.fromMin(n.min) : '12:00', sys: isW ? null : a.sys, dia: isW ? null : a.dia, pulse: isW ? null : a.pulse, weight: isW ? a.value : null, unit });
      state.health.readings = state.health.readings.slice(-400);
      if (isW) state.settings.weightUnit = a.unit;
      else if (L.itemsFor(state, a.date).some(i => i.key === 'bp')) take('bp', a.date);
    } else if (a.do === 'moment_time') {
      state.settings[a.moment] = a.time;
    } else if (a.do === 'tablet') {
      const p = state.pills.find(x => x.id === a.id);
      if (!p) continue;
      if (a.moments) {
        // changing the times only changes today and later: the days before keep the old times
        const old = L.momentsOf(p);
        if (!(p.momentsHist || []).some(h => h.until === yesterday)) p.momentsHist = [...(p.momentsHist || []), { until: yesterday, moments: old }];
        p.moments = a.moments; delete p.moment;
      }
      if (a.amount) p.amount = a.amount;
    } else if (a.do === 'injection') {
      const x = state.injections.find(i => i.id === a.id);
      if (!x) continue;
      if (a.time) x.time = a.time;
      if (a.repeat) x.repeat = { ...(x.repeat || {}), ...a.repeat };
      if (a.amount != null) {
        x.history = [...(x.history || []), { date: today, from: L.fmtAmount(x), to: L.fmtAmount({ ...x, amount: a.amount }) }].slice(-20);
        x.amount = a.amount;
      }
    } else if (a.do === 'pause' || a.do === 'resume') {
      const f = findMed(state, a.id);
      if (!f) continue;
      const d = f.med, info = L.courseInfo(d, today);
      if (a.do === 'resume') {
        if (d.paused && d.until) { d.past = [...(d.past || []), [d.from || '0000-00-00', d.until]]; d.from = today; delete d.until; }
        d.paused = false; if (info && info.done) d.course.start = today;
      } else { d.paused = true; d.until = yesterday; }   // keeps the days already taken in the calendar
    } else if (a.do === 'taken') {
      if (a.undo) { if (state.log && state.log[a.date]) delete state.log[a.date][a.key]; }
      else take(a.key, a.date);
    } else if (a.do === 'later') {
      state.later = state.later || {};
      state.later[today + '|' + a.key] = a.time;
    }
  }
  return state;
}
