// dosis · medicine info cards. Tap a medicine's name to read what it is, in plain words.
const KEY = localStorage.getItem('dosis.key') || '';
let meds = [];

function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fromState(st) {
  if (!st) return;
  meds = [...(st.injections || []), ...(st.pills || [])].filter(m => m && m.about && m.name);
  mark();
}
function loadLocal() { try { fromState(JSON.parse(localStorage.getItem('dosis.state') || 'null')); } catch (_) {} }
async function loadServer() {
  if (!/^[a-f0-9]{64}$/.test(KEY)) return;
  try {
    const r = await fetch('/api/state', { headers: { 'X-Dosis-Key': KEY } });
    if (r.ok) { const j = await r.json(); if (j.state) fromState(j.state); }
  } catch (_) {}
}
const find = name => meds.find(m => m.name.trim().toLowerCase() === String(name || '').trim().toLowerCase());

const style = document.createElement('style');
style.textContent = `
.dz-has { cursor: pointer; }
.dz-tail { white-space: nowrap; }
.dz-i { display: inline-block; width: 18px; height: 18px; margin-left: 6px; vertical-align: -0.16em; flex-shrink: 0; opacity: .55; }
.hero .dz-i { opacity: .7; }
.dz-scrim { position: fixed; inset: 0; background: rgba(5,5,7,.55); z-index: 60; display: flex; align-items: flex-end; justify-content: center; }
.dz-sheet { width: 100%; max-width: 560px; max-height: 92vh; overflow-y: auto; -webkit-overflow-scrolling: touch; background: #FFF; border-radius: 32px 32px 0 0; padding: 12px 22px calc(env(safe-area-inset-bottom, 0px) + 28px); box-sizing: border-box; font-family: inherit; color: #0B0B0F; }
.dz-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; }
.dz-grab { width: 36px; height: 5px; border-radius: 3px; background: #D1D1D6; margin: 0 auto 10px; }
.dz-done { border: none; background: #F5F5F7; color: #0B0B0F; font-size: 15px; font-weight: 600; height: 34px; padding: 0 16px; border-radius: 17px; font-family: inherit; margin-left: auto; }
.dz-name { margin: 0; font-size: 30px; font-weight: 700; letter-spacing: -.02em; }
.dz-gen { margin: 4px 0 0; font-size: 15px; color: #6E6E73; }
.dz-tag { display: inline-flex; align-items: center; gap: 8px; margin-top: 14px; background: #F5F5F7; border-radius: 14px; padding: 6px 12px; font-size: 13px; font-weight: 600; }
.dz-dot { width: 8px; height: 8px; border-radius: 4px; background: #8E8E93; }
.dz-dot.ok { background: #8DB800; }
.dz-sec { margin-top: 24px; }
.dz-sec h3 { margin: 0 0 6px; font-size: 13px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: #6E6E73; }
.dz-sec p { margin: 0; font-size: 16px; line-height: 1.55; }
.dz-sec.alert { background: #F5F5F7; border-radius: 18px; padding: 16px; }
.dz-foot { margin: 28px 0 0; font-size: 13px; color: #8E8E93; text-align: center; line-height: 1.5; }
`;
document.head.appendChild(style);

const ICON = '<svg class="dz-i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><line x1="12" y1="11" x2="12" y2="16.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="7.8" r="1.2" fill="currentColor"/></svg>';
const SELECTOR = '.hero .name, .row-title, .grow .main > span:first-child, .pill-line > span:not(.amt)';

let marking = false;
function mark() {
  if (marking) return;
  marking = true;
  for (const el of document.querySelectorAll(SELECTOR)) {
    if (el.dataset.dz) continue;
    const m = find(el.textContent);
    if (!m) continue;
    el.dataset.dz = '1';
    el.classList.add('dz-has');
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', 'About ' + m.name);
    // keep the icon on the same line as the last word, so a long name wraps with it
    const t = el.lastChild;
    if (t && t.nodeType === 3 && t.nodeValue.trim()) {
      const v = t.nodeValue.replace(/\s+$/, ''), k = v.lastIndexOf(' ') + 1;
      t.nodeValue = v.slice(0, k);
      const w = document.createElement('span');
      w.className = 'dz-tail'; w.textContent = v.slice(k); w.insertAdjacentHTML('beforeend', ICON);
      el.appendChild(w);
    } else el.insertAdjacentHTML('beforeend', ICON);
  }
  marking = false;
}

function open(m) {
  const a = m.about || {};
  const ok = /fda approved/i.test(a.tag || '') && !/not fda/i.test(a.tag || '');
  const secs = (a.sections || []).map(([t, p]) => `<div class="dz-sec${/right away/i.test(t) ? ' alert' : ''}"><h3>${esc(t)}</h3><p>${esc(p)}</p></div>`).join('');
  const wrap = document.createElement('div');
  wrap.className = 'dz-scrim';
  wrap.innerHTML = `<div class="dz-sheet" role="dialog" aria-modal="true" aria-label="About ${esc(m.name)}">
    <div class="dz-grab"></div>
    <div class="dz-top"><button class="dz-done" data-dz-close="1">Done</button></div>
    <h2 class="dz-name">${esc(m.name)}</h2>
    ${a.generic ? `<p class="dz-gen">${esc(a.generic)}</p>` : ''}
    ${a.tag ? `<span class="dz-tag"><span class="dz-dot${ok ? ' ok' : ''}"></span>${esc(a.tag)}</span>` : ''}
    ${secs}
    <p class="dz-foot">A plain-language summary, not medical advice. Your doctor's instructions always come first.</p>
  </div>`;
  wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-dz-close]')) wrap.remove(); });
  document.body.appendChild(wrap);
}

window.addEventListener('click', e => {
  const el = e.target.closest && e.target.closest('[data-dz]');
  if (!el) return;
  const m = find(el.textContent);
  if (!m) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  open(m);
}, true);

new MutationObserver(() => mark()).observe(document.getElementById('app'), { childList: true, subtree: true });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') loadServer(); });
loadLocal();
loadServer();
