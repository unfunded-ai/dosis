// Shared schedule logic. Used by the app (in the browser) and by the reminder server.

export const MOMENTS = ['morning', 'noon', 'dinner', 'bed'];
export const MOMENT_LABEL = { morning: 'Morning', noon: 'Noon', dinner: 'Dinner', bed: 'Bedtime' };
export const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function defaultState() {
  return {
    v: 1,
    settings: { morning: '07:00', noon: '12:00', dinner: '18:00', bed: '20:30', tz: 'America/Los_Angeles' },
    injections: [],
    pills: [],
    log: {},
    later: {}
  };
}

export function toMin(hhmm) {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}
export function fromMin(min) {
  min = ((min % 1440) + 1440) % 1440;
  const h = Math.floor(min / 60), m = min % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

// ymd "2026-12-07" helpers (calendar dates, no time zone involved)
export function ymdToUTC(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
export function addDays(ymd, n) {
  const t = new Date(ymdToUTC(ymd) + n * 86400000);
  return t.toISOString().slice(0, 10);
}
export function daysBetween(a, b) {
  return Math.round((ymdToUTC(b) - ymdToUTC(a)) / 86400000);
}
export function weekdayOf(ymd) {
  return new Date(ymdToUTC(ymd)).getUTCDay();
}

// The current date and minute of the day in a given time zone
export function nowIn(tz, date = new Date()) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz || 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  const p = Object.fromEntries(f.formatToParts(date).map(x => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}

export function occursOn(inj, ymd) {
  const r = inj.repeat || { type: 'weekly', days: [] };
  if (r.type === 'every') {
    const n = Math.max(1, Number(r.n) || 1);
    const d = daysBetween(r.start || ymd, ymd);
    return d >= 0 && d % n === 0;
  }
  return (r.days || []).includes(weekdayOf(ymd));
}

// Which moments a tablet belongs to. If its times were changed, earlier days keep the old times (momentsHist)
export function momentsOf(p, ymd) {
  if (ymd && Array.isArray(p.momentsHist)) {
    const h = p.momentsHist.slice().sort((a, b) => a.until.localeCompare(b.until)).find(x => ymd <= x.until);
    if (h && h.moments && h.moments.length) return h.moments;
  }
  return Array.isArray(p.moments) && p.moments.length ? p.moments : [p.moment || 'morning'];
}
export function momentsText(p) {
  const ms = MOMENTS.filter(m => momentsOf(p).includes(m));
  return ms.map(m => MOMENT_LABEL[m]).join(', ');
}

// Courses: a medicine taken for a set number of days (antibiotics)
export function courseInfo(med, ymd) {
  const c = med.course;
  if (!c || !c.days || !c.start) return null;
  const d = daysBetween(c.start, ymd);
  return { day: d + 1, days: c.days, done: d >= c.days, notStarted: d < 0, last: addDays(c.start, c.days - 1) };
}
// Was the medicine on the schedule that day, whether or not it is paused now?
// from = first day, until = last day before a pause, past = earlier [from, until] stretches
export function onDuty(med, ymd) {
  if ((med.past || []).some(([a, b]) => ymd >= a && ymd <= b)) return true;
  if (med.from && ymd < med.from) return false;
  if (med.paused) return !!(med.until && ymd <= med.until);
  return true;
}
export function isActiveOn(med, ymd) {
  if (!onDuty(med, ymd)) return false;
  const c = courseInfo(med, ymd);
  return !c || (!c.done && !c.notStarted);
}

// Reminder choices per kind (missing means on, with sound)
export function notifyPrefs(state) {
  const n = (state.settings || {}).notify || {};
  const on = v => v !== false;
  return { inj: on(n.inj), injSound: on(n.injSound), pill: on(n.pill), pillSound: on(n.pillSound), bp: on(n.bp), bpSound: on(n.bpSound) };
}

// Backup reminder: every two weeks, counted from the last saved backup (or from the day the reminder started)
export const BACKUP_TIME = '10:00';
export function backupDue(state, ymd) {
  const s = state.settings || {};
  const from = s.lastBackup || s.backupFrom;
  if (!from || ymd < from) return false;
  const d = daysBetween(from, ymd);
  return s.lastBackup ? d >= 14 && d % 14 === 0 : d % 14 === 0;
}

export function fmtAmount(inj) {
  if (inj.unit === 'units') return `${Number(inj.amount) || 0} units`;
  return `${(Number(inj.amount) || 0).toFixed(2)} ml`;
}

// Everything due on a given day, sorted by time
export function itemsFor(state, ymd) {
  const items = [];
  for (const inj of state.injections || []) {
    if (!isActiveOn(inj, ymd) || !occursOn(inj, ymd)) continue;
    items.push({ key: 'inj:' + inj.id, kind: 'inj', id: inj.id, name: inj.name || 'Injection', detail: fmtAmount(inj) + (inj.site ? ' · ' + inj.site : ''), time: inj.time || '20:00' });
  }
  for (const m of MOMENTS) {
    const pills = (state.pills || []).filter(p => momentsOf(p, ymd).includes(m) && isActiveOn(p, ymd));
    if (!pills.length) continue;
    items.push({ key: 'pill:' + m, kind: 'pill', moment: m, name: MOMENT_LABEL[m] + ' tablets', pills, time: (state.settings || {})[m] || '12:00' });
  }
  // Weekly blood pressure check (on by default, Sunday at the morning time)
  const s = state.settings || {};
  if (notifyPrefs(state).bp && ymd >= (s.bpFrom || '0000-00-00') && weekdayOf(ymd) === (Number.isInteger(s.bpDay) ? s.bpDay : 0)) {
    items.push({ key: 'bp', kind: 'bp', name: 'Blood pressure', detail: 'Weekly check', time: s.morning || '07:00' });
  }
  for (const it of items) {
    it.eff = (state.later || {})[ymd + '|' + it.key] || it.time;
    it.takenAt = ((state.log || {})[ymd] || {})[it.key] || null;
  }
  items.sort((a, b) => toMin(a.eff) - toMin(b.eff));
  return items;
}

// Blood pressure categories from the European Society of Cardiology (ESC/ESH 2018)
export function bpCategory(sys, dia) {
  if (sys > 180 || dia > 120) return 'Very high · call your doctor now';
  if (sys >= 180 || dia >= 110) return 'High · grade 3';
  if (sys >= 160 || dia >= 100) return 'High · grade 2';
  if (sys >= 140 || dia >= 90) return 'High · grade 1';
  if (sys >= 130 || dia >= 85) return 'High normal';
  if (sys >= 120 || dia >= 80) return 'Normal';
  return 'Optimal';
}

// Body mass index from weight and height (inches), with the WHO bands in plain words
export function bmi(weight, unit, heightIn) {
  if (!weight || !heightIn) return null;
  const kg = unit === 'kg' ? weight : weight / 2.20462;
  const m = heightIn * 0.0254;
  const raw = kg / (m * m), v = Math.round(raw * 10) / 10;
  const label = raw < 18.5 ? 'Low' : raw < 25 ? 'Healthy' : raw < 30 ? 'High' : 'Very high';   // (20 Dec) judged before rounding, so it agrees with the healthy band
  return { v, label };
}

export function repeatText(inj) {
  const r = inj.repeat || {};
  if (r.type === 'every') return Number(r.n) === 1 ? 'Every day' : `Every ${r.n} days`;
  const days = (r.days || []).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  if (days.length === 7) return 'Every day';
  if (!days.length) return 'No days picked';
  return days.map(d => DAY_SHORT[d]).join(', ');
}
