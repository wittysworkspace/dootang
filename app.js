'use strict';
/* State, server calls, and the frame around the three pages. Pages register themselves in V, sheets in SH, taps in act. */
const V = {}, SH = {}, act = {}, typed = {};
const ui = { tab: 'home', r: '3M', v: 'm', m: '', mm: '', shut: { aside: true }, scrub: '', sheet: '', id: '', sy: {} };
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem('dt.' + k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('dt.' + k, JSON.stringify(v)); } catch { /* storage full or blocked: the app still works online */ } } };
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
let conn = local ? { url: '/api', token: '' } : store.get('conn');
let S = null;        // everything the server knows
let F = null;        // the form being filled in, if any
let busy = '';       // the tap being saved; only one at a time
let settleUntil = 0; // a second tap of a double tap must not land on what appeared after saving
let syncing = false, offline = '', priceFail = false;
let tries = {};      // one id per unanswered tap, so tapping again repeats it instead of doing it twice

/* ---------- server ---------- */
function take(state) {
  // Two answers can overtake each other. The server's clock says which one is newer.
  if (S && state.now < S.now) return;
  S = state; tries = {}; store.set('state', S); derive();
}
async function api(action, data = {}, ms = 45e3) {
  const c = conn, stop = new AbortController(), timer = setTimeout(() => stop.abort(), ms); let r;
  try {
    // text/plain avoids a CORS preflight, which Apps Script cannot answer.
    r = await fetch(c.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...data, action, token: c.token }), signal: stop.signal });
    r = await r.json();
  } catch { r = null; } finally { clearTimeout(timer); }
  // Disconnected or connected elsewhere while waiting: this answer is about data that must no longer be here.
  if (conn !== c) throw new Error('');
  if (!r) throw new Error('ต่ออินเทอร์เน็ตหรือหลังบ้านไม่ได้ ลองอีกครั้ง');
  if (!r.ok) { if (r.error === 'auth') { disconnect('รหัสเชื่อมต่อไม่ถูกต้อง ใส่ใหม่อีกครั้ง'); throw new Error('รหัสเชื่อมต่อไม่ถูกต้อง'); } throw new Error(plain(r.error)); }
  if (r.state) take(r.state);
  return r;
}
/** A failure in words. Technical text from a price source or from Google says nothing to the owner. */
const plain = (e) => (/HTTP 429/.test(e) ? 'ถามราคาถี่เกินไป รอสักพักแล้วจะลองใหม่เอง' : /[ก-๙]/.test(e) && !/HTTP|Error:/.test(e) ? e : 'ต่อแหล่งข้อมูลไม่ได้ จะลองใหม่เอง');
/** `force` true comes from a button, 'pull' from pulling the page down, which has its own place to answer. */
async function sync(force) {
  if (syncing || !conn) return;
  const c = conn; syncing = true; if (force) draw();
  let fresh = false, bad = '';
  try {
    await api('snapshot'); fresh = true; offline = '';
    const age = S.refresh ? Date.now() - Date.parse(S.refresh.at) : Infinity;
    if (force || age > (S.market.open || S.live ? 10 : 180) * 60e3) { draw(); await api('refresh', {}, 240e3); }
    priceFail = false; if (force === true) say('อัปเดตแล้ว');
  } catch (e) { if (conn !== c) return; if (fresh) priceFail = true; else offline = e.message; bad = e.message; if (force) oops(e.message); }
  syncing = false; draw(); return bad;
}
/** Saves one thing. `key` is the tapped button's data-a, so that button can show it is working. */
async function write(key, action, data, ms) {
  if (busy) return { err: 'กำลังบันทึกอยู่' };
  const c = conn; busy = key; draw(); let r = null, err = '';
  try { r = await api(action, data, ms); offline = ''; settleUntil = Date.now() + 450; } catch (e) { err = e.message; }
  if (conn !== c) return { err: '', gone: true };
  busy = ''; if (/ถูกลบ/.test(err)) sync(); // deleted on another device: show what is there now
  return { r, err };
}
/** A change made with one tap outside a form. `kind` 'got' is money received. */
async function tap(key, action, data, kind) {
  const { r, err, gone } = await write(key, action, { ...data, rid: tries[key] = tries[key] || newId() }); if (gone) { draw(); return; }
  if (r) { ui.sheet = ''; say(r.message, r.undo, kind); } else oops(err); draw();
}
/** Saves the open form. When it fails, the form comes back with everything still in it. */
async function submit(action, data, ms, key = 'save:1') {
  const f = F, sheet = ui.sheet, ids = f.scope ? tries : f.ids = f.ids || {}, k = (f.scope || '') + action; f.err = '';
  // A new row already carries its own id.
  const { r, err, gone } = await write(key, action, /Add$/.test(action) ? data : { ...data, rid: ids[k] = ids[k] || newId() }, ms);
  if (gone) { draw(); return null; } // disconnected, or the key was refused: the setup form is on screen now
  // Money that fits came in meanwhile. Nothing is saved yet; the owner says whether it is this.
  if (r && r.ask) { F = f; ui.sheet = 'close'; draw(); return null; }
  if (r) { if (F === f && ui.sheet === sheet) ui.sheet = ''; } else { f.err = err; if (!ui.sheet) { F = f; ui.sheet = sheet; } else if (F !== f) oops(lost(f, err)); }
  draw(); return r;
}
/** The form is gone because another one was opened meanwhile, so the message names what it was. */
const lost = (f, err) => { const what = { job: f.name, money: `${f.name || f.cat} ${baht(+f.amt)}`, plan: 'แผนซื้อ', round: 'รายการซื้อ ' + monthName(f.month || S.today), dime: 'รายการจาก Dime', set: 'ตั้งค่า', close: findJ(f.id)?.title }[f.kind] || 'รายการก่อนหน้า'; return /ลองอีกครั้ง/.test(err) ? `"${what}" อาจยังไม่ได้บันทึก ดูในรายการก่อนจดใหม่` : `"${what}" ไม่ได้บันทึก ${err}`; };
/** Same id on every retry of one form, so a lost answer cannot create a second row. */
const newId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- pieces used everywhere ---------- */
const PAGES = { home: 'พอร์ต', jobs: 'งาน', cash: 'รับจ่าย' };
/** The first row of a page. The same buttons sit in the compact bar that stays at the top after scrolling. */
const icons = () => [`<button data-a="settings:1" aria-label="ตั้งค่า">${IC.set}</button>`, ui.tab === 'home' ? `<button data-a="dime:1" aria-label="เพิ่มรายการจาก Dime">${IC.inbox}</button>` : '<span></span>'];
const hd = () => { const [a, b] = icons(); return `<div class="hd">${a}<h1>${PAGES[ui.tab]}</h1>${b}</div>${offline ? `<p class="off" role="status">ออฟไลน์ ข้อมูลเมื่อ ${clock(S.now)}<button data-a="sync:1" ${syncing ? 'disabled' : ''}>${syncing ? 'กำลังลอง' : 'ลองใหม่'}</button></p>` : ''}`; };
const sec = (k, title, right = '') => `<div class="t ${ui.shut[k] ? 'shut' : ''}" data-key="t-${k}"><button data-a="shut:${k}" aria-expanded="${!ui.shut[k]}">${title}</button>${right}</div>`;
/** A button that saves: blocked while anything is being saved, and says so when it is the one. */
const wb = (cls, a, text, off) => `<button class="${cls}" data-w data-a="${esc(a)}" ${busy || off ? 'disabled' : ''} ${busy === a ? 'aria-busy="true"' : ''}>${busy === a ? 'กำลังบันทึก' : text}</button>`;
const errLine = () => (F && F.err ? `<p class="er" role="alert">${esc(F.err)}</p>` : '');
/** One line that needs attention, with a button. */
const note = (text, a, label, off) => `<div class="box nb"><p>${text}</p>${a ? `<button class="lk" data-a="${a}" ${off ? 'disabled' : ''}>${label}</button>` : ''}</div>`;

let toastTimer, undo = null;
const TICK = '<svg class="tk" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11"/><path d="m7.2 12.4 3.2 3.2 6.4-6.8"/></svg>';
/** Says what was done, with undo when there is something to undo. `kind`: 'got' for money received, 'err' for what did not work. */
function say(text, back, kind = 'ok') {
  const has = back && (back.meta || (back.rows || []).length || Object.values(back.added || {}).some((l) => l.length));
  undo = has ? back : null; $('#to')?.remove();
  const e = document.createElement('div'); e.id = 'to'; e.className = kind; e.setAttribute('role', kind === 'err' ? 'alert' : 'status'); e.innerHTML = `${kind === 'err' ? '' : TICK}<span>${esc(text)}</span>${has ? '<button data-a="undo:1">เลิกทำ</button>' : ''}`;
  document.body.append(e); clearTimeout(toastTimer); toastTimer = setTimeout(() => { e.classList.add('bye'); setTimeout(() => e.remove(), 200); }, has ? 7000 : 3500);
}
const oops = (text) => say(text, null, 'err');

/* ---------- drawing ---------- */
const TABS = [['home', 'chart-line'], ['jobs', 'briefcase'], ['cash', 'wallet']];
let shown = '', lockY = 0, opener = '';
const inForm = () => !!document.activeElement?.closest('.sh') && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
/** Chips and days that scroll sideways start at the chosen one; after that they stay where the owner left them. */
const rowsAt = () => document.querySelectorAll('[data-k]').forEach((e) => { if (e.at) return; e.at = true; const o = e.querySelector('.on'); if (o) e.scrollLeft = o.offsetLeft - e.clientWidth / 2 + o.offsetWidth / 2; });
/** Brings the screen in line with S, F and ui. Only what differs is touched. */
function draw() {
  if (inHand()) return; late = false;
  const held = document.activeElement?.closest?.('[data-a]')?.dataset.a, app = $('#app'), nav = $('#nav'), page = conn && S ? ui.tab : conn ? 'wait' : 'setup', same = page === shown;
  if (page === 'wait' || page === 'setup') {
    if (same) morph(app, V[page]()); else app.innerHTML = V[page]();
    shown = page; nav.hidden = true; hideSheet(false, true); ui.sheet = ''; app.inert = false; document.body.classList.remove('lock'); barOn(); return;
  }
  const from = document.body.classList.contains('lock') ? lockY : scrollY, was = same ? places() : null;
  if (same) morph(app, V[page]());
  else { if (V[shown]) ui.sy[shown] = from; app.innerHTML = V[page](); if (shown && shown !== 'wait') fade(app, .5, 110); lockY = ui.sy[page] || 0; }
  shown = page;
  const [a, b] = icons(); morph($('#bar'), `${a}<b>${PAGES[page]}</b>${b}`);
  const todo = { jobs: asks().length, cash: unread().length }, at = TABS.findIndex(([k]) => k === page); nav.hidden = false;
  morph(nav, `<i class="pill" style="transform:translateX(${at * 100}%)"></i>` + TABS.map(([k, i]) => `<button class="${k === page ? 'on' : ''}" ${k === page ? 'aria-current="page"' : ''} data-a="tab:${k}"><span>${IC[i]}${todo[k] ? `<em aria-label="รอคุณ ${todo[k]} เรื่อง">${todo[k]}</em>` : ''}</span>${PAGES[k]}</button>`).join(''));
  const open = drawSheet(), locked = document.body.classList.contains('lock'), closed = !open && locked;
  if (open && !locked) { lockY = same ? from : lockY; opener = held; }
  document.body.classList.toggle('lock', open); app.inert = nav.inert = $('#bar').inert = open;
  const y = same && !closed && !open ? scrollY : lockY; if (scrollY !== y) scrollTo(0, y);
  rowsAt(); if (same && !turning) resettle(was); turned(); barOn(); if (page === 'cash') loadMonth(monthOn());
  // Put VoiceOver and the keyboard back where they were, when their button was replaced.
  const back = closed ? opener : held; if (back && !document.activeElement.closest('[data-a],input,textarea')) [...document.querySelectorAll('[data-a]')].find((e) => e.dataset.a === back && !e.closest('[inert]'))?.focus({ preventScroll: true });
}
function drawSheet() {
  const s = ui.sheet && SH[ui.sheet](), loose = ui.loose; ui.loose = false; if (!s) { ui.sheet = ''; hideSheet(loose); return false; }
  const next = showSheet(ui.sheet, s.title, `<div class="gb"></div><header class="h">${s.left || '<span></span>'}<h2>${esc(s.title)}</h2><button class="cl" data-a="close:1" aria-label="ปิด"><i>${IC.x}</i></button></header><div class="bd">${s.body}</div><div class="ft">${s.foot || ''}</div>`, s.rec);
  if (next) { $('.in:not(.old) .bd').scrollTop = 0; $('.in:not(.old) .cl').focus({ preventScroll: true }); }
  return true;
}

/* ---------- taps ---------- */
Object.assign(act, {
  shut: (v) => { ui.shut[v] = !ui.shut[v]; }, tab: (v) => { if (ui.tab === v) scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' }); ui.tab = v; }, close: () => { ui.sheet = ''; ui.loose = true; }, sync: () => { sync(true); },
  undo: async () => { const u = undo; $('#to')?.remove(); if (!u) return; const { r, err, gone } = await write('undo:1', 'restore', u); if (gone) { draw(); return; } if (r) say(r.message); else say(err, u, 'err'); if (r && F) F.err = ''; if (r && (u.added?.trades || u.meta?.skips) && ui.sheet === 'round' && S.rounds.length) openRound(S.rounds[0]); draw(); }
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  if (b.dataset.w !== undefined && (busy || Date.now() < settleUntil)) return;
  const [k, ...v] = b.dataset.a.split(':'); act[k](v.join(':')); draw();
  if (ui.shake) { shake($(ui.shake)); ui.shake = ''; }
  if (ui.focus) { $(ui.focus)?.focus(); ui.focus = ''; }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.sheet) { act.close(); draw(); } });
// Text fields write into the form by name, without a redraw, so the keyboard stays up.
document.addEventListener('input', (e) => { const k = e.target.dataset.f; if (k && F && e.target.type !== 'date') { F[k] = e.target.value; typed[F.kind]?.(k); } });
document.addEventListener('change', (e) => { const k = e.target.dataset.d; if (k && F && e.target.value) { F[k] = e.target.max && e.target.value > e.target.max ? e.target.max : e.target.value; F.dated?.(); draw(); } });

// iPhones show pressed states only on a page that listens for touches.
document.addEventListener('touchstart', () => {}, { passive: true });

/* ---------- phone keyboard: keep the sheet above it, and hide our own keypad while it is up ---------- */
let wide = innerWidth;
addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; draw(); } });
function fit() {
  const v = window.visualViewport; if (!v || v.scale > 1.01) return;
  const kb = innerHeight - v.height - v.offsetTop, st = document.documentElement.style;
  st.setProperty('--kb', kb > 80 ? kb + 'px' : '0px'); st.setProperty('--vh', v.height + 'px');
}
window.visualViewport?.addEventListener('resize', fit); window.visualViewport?.addEventListener('scroll', fit);
document.addEventListener('focusin', () => { if (inForm() && document.activeElement.type !== 'date') $('.sh')?.classList.add('typing'); });
// Only here, and late on purpose: a tap on a button moves focus first, and the button must not move from under the finger.
document.addEventListener('focusout', () => setTimeout(() => { if (!inForm()) $('.sh')?.classList.remove('typing'); }, 250));

/* ---------- start, called by the last file ---------- */
function disconnect(why) {
  conn = S = null; busy = ''; offline = ''; ui.sy = {}; syncing = priceFail = false; tries = {}; undo = null; $('#to')?.remove(); Object.keys(older).forEach((m) => delete older[m]); ui.sheet = ''; ui.tab = 'home'; F = { kind: 'setup', url: '', token: '', err: why || '' };
  try { Object.keys(localStorage).filter((k) => k.startsWith('dt.')).forEach((k) => localStorage.removeItem(k)); } catch { /* nothing stored */ }
}
function start() {
  if (location.hash.startsWith('#setup=')) {
    try { const c = JSON.parse(atob(location.hash.slice(7))); if (/^https:\/\/script\.google\.com\//.test(c.url) && c.token) { if (!conn || conn.url !== c.url) store.set('state', null); conn = { url: c.url, token: c.token }; store.set('conn', conn); } } catch { /* falls through to the setup form */ }
    history.replaceState(null, '', location.pathname);
  }
  if (!conn) F = { kind: 'setup', url: '', token: '', err: '' };
  // Last saved data first, so the page is there before the network answers.
  try { S = conn && store.get('state'); if (S) derive(); } catch { S = null; }
  draw(); sync();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !ui.sheet) sync(); });
  addEventListener('online', () => sync());
  setInterval(() => { if (!document.hidden && !ui.sheet && S && !offline && S.today !== bkk().slice(0, 10)) sync(); }, 60e3); // a new day began with the app open
  if ('serviceWorker' in navigator && !local) navigator.serviceWorker.register('sw.js').catch(() => {}); // without it the app still works online
}
