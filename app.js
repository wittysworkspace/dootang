'use strict';
/* State, server calls, and the frame around the three pages. Pages register themselves in V, sheets in SH, taps in act. */
const store0 = (k) => { try { return JSON.parse(localStorage.getItem('dt.' + k)) || {}; } catch { return {}; } };
const V = {}, SH = {}, act = {}, typed = {};
const ui = { tab: 'home', r: '3M', v: 'm', m: '', mm: '', shut: { aside: true, ...store0('shut') }, scrub: '', sheet: '', id: '', sy: {} };
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem('dt.' + k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('dt.' + k, JSON.stringify(v)); } catch { /* storage full or blocked: the app still works online */ } } };
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
let conn = local ? { url: '/api', token: '' } : store.get('conn');
let S = null;        // what the pages show
let T = null;        // all rows, on this phone. A change is worked out here at once, by the same code that runs in Google
let Q = store.get('queue') || []; // changes that Google has not confirmed yet, oldest first; kept when the app is closed
let edits = 0;       // goes up with every change here, so an answer that was asked for before it is not taken
let F = null;        // the form being filled in, if any
let busy = '';       // the tap being saved; only one at a time
let settleUntil = 0; // a second tap of a double tap must not land on what appeared after saving
let syncing = false, offline = '', priceFail = false;
let tries = {};      // one id per unanswered tap, so tapping again repeats it instead of doing it twice

/* ---------- server ---------- */
function take(state) {
  // Two answers can overtake each other. The server's clock says which one is newer.
  if (S && state.now < S.now) return;
  S = state; tries = {}; if (!T) store.set('state', S); derive();
}

/* ---------- the rows on this phone ---------- */
let flat = [], saving = 0;
const io = {
  now: () => new Date(), id: () => newId(),
  read: (t) => (t === 'prices' ? flat : !T[t] && t !== 'log' ? [] : t === 'meta' ? Object.entries(T.meta).map(([key, value]) => ({ key, value })) : t === 'log' ? [] : T[t].map((r) => ({ ...r }))),
  write: (t, rows) => { if (t === 'meta') T.meta = Object.fromEntries(rows.map((r) => [r.key, r.value])); else if (t !== 'log' && t !== 'prices') T[t] = rows; }
};
const here = (req) => Engine.Service(io).handle(req);
/** Takes the rows as Google has them. */
function adopt(raw) {
  T = raw; flat = Object.entries(T.prices).flatMap(([symbol, days]) => Object.entries(days).map(([day, close]) => ({ symbol, day, close })));
  S = null; take(here({ action: 'snapshot' }).state); later();
}
/** Written to the phone after the screen has been drawn. */
const later = () => { clearTimeout(saving); saving = setTimeout(() => { if (T) store.set('raw', T); }, 300); };
const keepQ = () => store.set('queue', Q);

let sending = null, again = 0, retry = 0;
/** Sends what waits, one by one and in order. Every change carries its own id, so sending it twice does it once. */
const push = () => { if (sending) return sending; if (!Q.length || !conn) return Promise.resolve(); sending = pushAll().finally(() => { sending = null; draw(); }); draw(); return sending; };
async function pushAll() {
  const c = conn; let got = false; clearTimeout(again);
  while (Q.length && conn === c) {
    const q = Q[0], n = edits; let r;
    try { r = await api(q.action, { ...q, ...(Q.length === 1 ? { want: 'raw' } : { quiet: true }) }, 240e3); } catch (e) {
      if (conn !== c) return;
      // No connection, or Google is busy: it stays and is tried again. A refusal is told, and the change is taken back below.
      if (!e.said || (/รอสักครู่|ต่อแหล่งข้อมูล/.test(e.message) && (q.n = (q.n || 0) + 1) < 6)) { offline = e.said ? '' : e.message; retry = Math.min(60, (retry || 3) * 2); again = setTimeout(push, retry * 1e3); keepQ(); draw(); return; }
      oops(`บันทึกขึ้น Google ไม่สำเร็จ: ${e.message}`);
    }
    Q.shift(); keepQ(); retry = 0; offline = ''; got = false;
    if (r?.raw && !Q.length && n === edits) { adopt(r.raw); got = true; }
  }
  if (!got && !Q.length && conn === c) { const n = edits, r = await api('snapshot', { want: 'raw' }).catch(() => null); if (r?.raw && !Q.length && n === edits) adopt(r.raw); }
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
  if (!r) throw new Error('เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง');
  if (!r.ok) { if (r.error === 'auth') { disconnect('รหัสเชื่อมต่อไม่ถูกต้อง กรุณาใส่ใหม่'); throw new Error('รหัสเชื่อมต่อไม่ถูกต้อง'); } throw Object.assign(new Error(plain(r.error)), { said: true }); }
  if (r.state && !T) take(r.state);
  return r;
}
/** A failure in words. Technical text from a price source or from Google says nothing to the owner. */
const plain = (e) => (/HTTP 429/.test(e) ? 'ถามราคาถี่เกินไป รอสักพักแล้วจะลองใหม่เอง' : /[ก-๙]/.test(e) && !/HTTP|Error:/.test(e) ? e : 'ต่อแหล่งข้อมูลไม่ได้ จะลองใหม่เอง');
/** What an update brought, in one line: the owner asked for it and wants to see that something happened. */
function brought(was) {
  const more = S.money.filter((m) => !was.ids.has(m.id)).length, now = S.folio.total?.mv, d = now === undefined || was.mv === undefined ? 0 : now - was.mv;
  return [more ? `มีรายการใหม่ ${more} รายการ` : '', Math.abs(d) >= .01 ? `พอร์ต ${sg(d, 2)}${baht(d)}` : ''].filter(Boolean).join(' · ');
}
const mark = () => ({ mv: S?.folio.total?.mv, ids: new Set((S?.money || []).map((m) => m.id)) });
/** The least Google must be running for what this app asks of it. A newer app alone needs no new code there. */
const NEED = '0.0.2', vnum = (v) => (/(\d+)\.(\d+)\.(\d+)/.exec(v || '') || [0, 0, 0, 0]).slice(1).reduce((n, x) => n * 1e3 + +x, 0), current = () => vnum(T?.v) >= vnum(NEED);
let okUntil = 0; // for a moment the ring turns into a tick
/** A message never covers a form that is being filled in. */
const free = () => !ui.sheet || ui.sheet === 'settings';
let asked = null; // the owner is waiting for an answer: what was on the screen when they asked
/** `force`: the owner asked for it, by pulling the page down or with a button. What the page in front shows comes first, the rest follows quietly. */
async function sync(force) {
  if (!conn) return; if (force && S) { asked = asked || { ...mark(), tab: ui.tab }; if (syncing) draw(); }
  if (syncing) return;
  const c = conn; syncing = true; draw();
  let later = ''; const pull = async (action, ms, more) => { const n = edits, r = await api(action, { want: 'raw', ...more }, ms); if (conn !== c) throw new Error(''); if (r.raw && !Q.length && n === edits) adopt(r.raw); };
  try {
    if (Q.length) { await push(); if (Q.length) throw new Error(offline || 'ยังส่งข้อมูลไม่ครบ'); }
    const age = () => (S?.refresh ? Date.now() - Date.parse(S.refresh.at) : Infinity), moving = () => S.market.open || S.live;
    // With the market closed, prices of the last hour are the latest there are: Google need not fetch them again.
    const old = () => !!S && age() > (asked ? (moving() ? 0 : 60) : moving() ? 10 : 180) * 60e3;
    if (asked && asked.tab !== 'home' && current()) { await pull('refresh', 240e3, { only: 'mail' }); later = old() ? 'prices' : ''; } else {
      // One question to Google instead of two when it is clear that the prices are wanted.
      if (!old()) await pull('snapshot');
      // An older version in Google does everything at once and does not know the two parts.
      const parts = current(); later = parts ? 'mail' : '';
      if (old()) await pull('refresh', parts ? 120e3 : 240e3, parts ? { only: 'prices' } : {});
    }
    offline = ''; priceFail = false; if (asked) { okUntil = Date.now() + 1500; setTimeout(draw, 1550); if (free()) say(brought(asked) || (asked.tab !== 'home' ? 'ไม่มีรายการใหม่' : S.market.open ? 'ราคายังเท่าเดิม' : 'ราคาล่าสุดแล้ว ตลาดปิดอยู่')); }
  } catch (e) { if (conn !== c) return; if (S && e.said) priceFail = true; else offline = e.message; if (asked && free()) oops(e.message); later = ''; }
  asked = null; syncing = false; draw();
  if (later) try { const was = mark(); await pull('refresh', 240e3, { only: later }); const more = brought({ ...was, mv: undefined }); if (more && free()) say(more); draw(); } catch { /* the next time brings it */ }
}
/** Saves one thing. `key` is the tapped button's data-a, so that button can show it is working. */
async function write(key, action, data, ms) {
  if (T) {
    const req = { ...data, action, rid: data.rid || newId(), t: Date.now() }; let r;
    try { r = here(JSON.parse(JSON.stringify(req))); } catch (e) { return { err: plain(e.message) }; }
    // A question first: nothing has changed yet.
    if (r.ask) return { r };
    edits++; Q.push(req); keepQ(); S = null; take(r.state); later(); settleUntil = Date.now() + 350; setTimeout(push, 50);
    return { r };
  }
  if (busy) return { err: 'กำลังบันทึกอยู่ รอสักครู่' };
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
  const { r, err, gone } = await write(key, action, /^(job|money)Add$/.test(action) ? data : { ...data, rid: ids[k] = ids[k] || newId() }, ms);
  if (gone) { draw(); return null; } // disconnected, or the key was refused: the setup form is on screen now
  // Money that fits came in meanwhile. Nothing is saved yet; the owner says whether it is this.
  if (r && r.ask) { F = f; ui.sheet = 'close'; draw(); return null; }
  if (r) { if (F === f && ui.sheet === sheet) ui.sheet = ''; } else { f.err = err; if (!ui.sheet) { F = f; ui.sheet = sheet; } else if (F !== f) oops(lost(f, err)); }
  draw(); return r;
}
/** The form is gone because another one was opened meanwhile, so the message names what it was. */
const lost = (f, err) => { const what = { job: f.name, proj: f.name, lap: 'รอบงาน', pay: 'รับเงิน', money: `${f.name || f.cat} ${baht(+f.amt)}`, plan: 'แผน DCA', round: 'รายการซื้อ ' + monthName(f.month || S.today), dime: 'รายการจาก Dime', set: 'ตั้งค่า', close: findJ(f.id)?.title }[f.kind] || 'รายการก่อนหน้า'; return /ลองอีกครั้ง/.test(err) ? `"${what}" อาจยังไม่ได้บันทึก ดูในรายการก่อนเพิ่มใหม่` : `"${what}" ไม่ได้บันทึก ${err}`; };
/** Same id on every retry of one form, so a lost answer cannot create a second row. */
const newId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- pieces used everywhere ---------- */
const PAGES = { home: 'พอร์ต', jobs: 'งาน', cash: 'รับจ่าย' };
/** The first row of a page. The same buttons sit in the compact bar that stays at the top after scrolling. */
/** The one sign that prices are on their way. What is being saved needs none: it is already on the screen. */
/** Only when the owner asked, or when what is shown is hours old: otherwise new figures simply roll into place. */
const ring = () => (syncing && (asked || !S?.refresh || Date.now() - Date.parse(S.refresh.at) > 3 * 36e5) ? '<i class="sy" role="status" aria-label="กำลังอัปเดต"></i>' : Date.now() < okUntil ? `<i class="sy2" aria-hidden="true">${IC.check}</i>` : '');
const icons = () => [`<button data-a="settings:1" aria-label="ตั้งค่า">${IC.set}</button>`, ui.tab === 'home' ? `<button data-a="dime:1" aria-label="เพิ่มรายการจาก Dime">${IC.inbox}</button>` : '<span></span>'];
const hd = () => { const [a, b] = icons(); return `<div class="hd">${a}<h1><span>${PAGES[ui.tab]}${ring()}</span></h1>${b}</div>${offline ? `<p class="off" role="status">ออฟไลน์อยู่${Q.length ? ` รอส่ง ${Q.length} รายการ` : S.refresh ? ` ข้อมูลเมื่อ ${clock(S.refresh.at)}` : ''}<button data-a="sync:1" ${syncing ? 'disabled' : ''}>${syncing ? 'กำลังโหลด' : 'ลองใหม่'}</button></p>` : ''}`; };
const sec = (k, title, right = '') => `<div class="t ${ui.shut[k] ? 'shut' : ''}" data-key="t-${k}"><button data-a="shut:${k}" aria-expanded="${!ui.shut[k]}">${title}</button>${right}</div>`;
/** A button that saves: blocked while anything is being saved, and says so when it is the one. */
const wb = (cls, a, text, off) => `<button class="${cls}" data-w data-a="${esc(a)}" ${busy || off ? 'disabled' : ''} ${busy === a ? 'aria-busy="true"' : ''}>${busy === a ? 'กำลังบันทึก' : text}</button>`;
/** The save button before everything is there: it stays pressable and shows what is missing. */
const errLine = () => (F && F.err ? `<p class="er" role="alert">${esc(F.err)}</p>` : '');
/** One line that needs attention, with a button. */
const note = (text, a, label, off) => `<div class="box nb"><p>${text}</p>${a ? `<button class="lk" data-a="${a}" ${off ? 'disabled' : ''}>${label}</button>` : ''}</div>`;

let toastTimer, undo = null;
const TICK = '<svg class="tk" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11"/><path d="m7.2 12.4 3.2 3.2 6.4-6.8"/></svg>';
/** Says what was done, with undo when there is something to undo. `kind`: 'got' for money received, 'err' for what did not work. */
function say(text, back, kind = 'ok') {
  const has = back && (back.meta || (back.rows || []).length || Object.values(back.added || {}).some((l) => l.length));
  undo = has ? back : null; $('#to')?.remove();
  const e = document.createElement('div'); e.id = 'to'; e.className = kind; e.born = performance.now(); e.setAttribute('role', kind === 'err' ? 'alert' : 'status'); e.innerHTML = `${kind === 'err' ? '' : TICK}<span>${esc(text)}</span>${has ? '<button data-a="undo:1">เลิกทำ</button>' : ''}`;
  document.body.append(e); clearTimeout(toastTimer); toastTimer = setTimeout(() => { e.classList.add('bye'); setTimeout(() => e.remove(), 200); }, has ? 5000 : 3000);
}
const oops = (text) => say(text, null, 'err');

/* ---------- drawing ---------- */
const TABS = [['home', 'chart-line'], ['jobs', 'briefcase'], ['cash', 'wallet']];
let shown = '', lockY = 0, opener = '', drawn = '';
const inForm = () => !!document.activeElement?.closest('.sh') && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
/** Chips and days that scroll sideways start at the chosen one; after that they stay where the owner left them. */
const rowsAt = () => document.querySelectorAll('[data-k]').forEach((e) => { if (e.at) return; e.at = true; const o = e.querySelector('.on'); if (o) e.scrollLeft = o.offsetLeft - e.clientWidth / 2 + o.offsetWidth / 2; });
/** Brings the screen in line with S, F and ui. Only what differs is touched. */
/** The opening picture goes when there is something to show. It stays long enough for the logo to finish its line. */
let opened = false;
function unveil() {
  if (opened) return; opened = true; const e = $('#sp'); if (!e) return;
  setTimeout(() => { e.classList.add('go'); document.documentElement.classList.remove('op'); arrive(0, true); setTimeout(() => e.remove(), 380); }, Math.max(0, (still.matches ? 300 : 950) - performance.now()));
}
function draw() {
  if (inHand()) return; late = false; if (S || !conn || offline) unveil();
  const held = document.activeElement?.closest?.('[data-a]')?.dataset.a, app = $('#app'), nav = $('#nav'), page = conn && S ? ui.tab : conn ? 'wait' : 'setup', same = page === shown;
  if (page === 'wait' || page === 'setup') {
    if (same) morph(app, V[page]()); else app.innerHTML = V[page]();
    shown = page; nav.hidden = true; hideSheet(false, true); ui.sheet = ''; app.inert = false; document.body.classList.remove('lock'); barOn(); return;
  }
  const lockedNow = document.body.classList.contains('lock'), from = lockedNow ? lockY : scrollY, folding = ui.fold; ui.fold = null;
  // Behind an open sheet the page is only built again when something on it changed, so that typing stays light.
  const sig = [stamp, syncing, offline, okUntil > Date.now(), ui.m, ui.v, ui.r, ui.who, ui.mm, JSON.stringify(ui.shut)].join(), skip = same && lockedNow && ui.sheet && sig === drawn, was = same && !folding && !skip ? places() : null, dir = same ? 0 : Math.sign(TABS.findIndex(([k]) => k === page) - TABS.findIndex(([k]) => k === shown)); drawn = sig;
  if (same) { if (!skip) morph(app, V[page]()); } else { if (V[shown]) ui.sy[shown] = from; app.innerHTML = V[page](); lockY = ui.sy[page] || 0; }
  if (folding) fold(folding); const came = !same && shown && shown !== 'wait' && shown !== 'setup';
  shown = page;
  const [a, b] = icons(); morph($('#bar'), `${a}<b><span>${PAGES[page]}${ring() || (offline ? '<i class="ofl">ออฟไลน์</i>' : '')}</span></b>${b}`);
  const todo = { jobs: asks().length, cash: unread().length + bigOuts().length }, at = TABS.findIndex(([k]) => k === page); nav.hidden = false;
  morph(nav, `<i class="pill" style="transform:translateX(${at * 100}%)"></i>` + TABS.map(([k, i]) => `<button class="${k === page ? 'on' : ''}" ${k === page ? 'aria-current="page"' : ''} data-a="tab:${k}"><span>${IC[i]}${todo[k] ? `<em aria-label="${todo[k]} รายการรอตรวจสอบ">${todo[k]}</em>` : ''}</span>${PAGES[k]}</button>`).join(''));
  const open = drawSheet(), locked = document.body.classList.contains('lock'), closed = !open && locked;
  if (open && !locked) { lockY = same ? from : lockY; opener = held; }
  document.documentElement.style.setProperty('--y', open ? lockY + 'px' : '0px'); document.body.classList.toggle('lock', open); app.inert = nav.inert = $('#bar').inert = open;
  const y = open ? 0 : same && !closed ? scrollY : lockY; if (scrollY !== y) scrollTo(0, y);
  rowsAt(); if (same && !turning) resettle(was); if (came) arrive(dir); roll(); turned(); barOn(); if (page === 'cash') loadMonth(monthOn());
  // Put VoiceOver and the keyboard back where they were, when their button was replaced.
  const back = closed ? opener : held; if (back && !document.activeElement.closest('[data-a],input,textarea')) [...document.querySelectorAll('[data-a]')].find((e) => e.dataset.a === back && !e.closest('[inert]'))?.focus({ preventScroll: true });
}
function drawSheet() {
  const s = ui.sheet && SH[ui.sheet](), loose = ui.loose; ui.loose = false; if (!s) { ui.sheet = ''; hideSheet(loose); return false; }
  const to = $('#to'), next = showSheet(s.as || ui.sheet, s.title, `<div class="gb"></div><header class="h">${s.left || '<span></span>'}<h2>${esc(s.title)}</h2><button class="cl" data-a="close:1" aria-label="ปิด"><i>${IC.x}</i></button></header><div class="bd">${s.body}</div><div class="ft">${s.foot || ''}</div>`, s.rec);
  // What was said belongs to the page before; only words of this very moment go along.
  if (next && to && performance.now() - to.born > 300) to.remove();
  if (next) { $('.in:not(.old) .bd').scrollTop = 0; $('.in:not(.old) .cl').focus({ preventScroll: true }); }
  return true;
}

/* ---------- taps ---------- */
Object.assign(act, {
  shut: (v) => { const e = $(`[data-key="t-${v}"]`)?.nextElementSibling; ui.fold = { k: v, h: e ? e.getBoundingClientRect().height : 0 }; ui.shut[v] = !ui.shut[v]; store.set('shut', ui.shut); }, tab: (v) => { if (ui.tab === v) scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' }); ui.tab = v; }, close: () => { ui.sheet = ''; ui.loose = true; }, sync: () => { sync(true); },
  undo: async () => { const u = undo; $('#to')?.remove(); if (!u) return; const { r, err, gone } = await write('undo:1', 'restore', u); if (gone) { draw(); return; } if (r) say(r.message); else say(err, u, 'err'); if (r && F) F.err = ''; if (r && (u.added?.trades || u.meta?.skips) && ui.sheet === 'round' && S.rounds.length) openRound(S.rounds[0]); draw(); }
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  if (b.dataset.w !== undefined && (busy || Date.now() < settleUntil)) return;
  const [k, ...v] = b.dataset.a.split(':'); act[k](v.join(':')); draw();
  if (ui.shake) { shake($(ui.shake)); ui.shake = ''; }
  if (ui.bump) { bump($(ui.bump)); ui.bump = ''; }
  if (ui.focus) { $(ui.focus)?.focus({ preventScroll: true }); ui.focus = ''; }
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
/* The sheet does not chase the keyboard. As soon as a field is touched it rises to the top in one movement and stays there; the keyboard comes up over its
   lower end, and only the room for the content gets smaller. Nothing of the page shows between the two. */
const thumb = matchMedia('(pointer: coarse)'), root = document.documentElement.style;
let kbWas = 0, kbLate = 0;
const kbNow = () => { const v = window.visualViewport, n = v && v.scale <= 1.01 ? innerHeight - v.height : 0; return n > 80 ? Math.round(n) : 0; };
/** The phone may still push the whole view up to show the field. The sheet then goes down by as much, so that it stands still. */
function fit() {
  const v = window.visualViewport, el = $('.sh'); if (!v || v.scale > 1.01) return; const on = !!el && el.classList.contains('typing'), kb = kbNow(); if (kb) kbWas = kb;
  root.setProperty('--pan', el ? Math.round(v.offsetTop) + 'px' : '0px'); if (on && kb) root.setProperty('--kb', kb + 'px'); if (on && kb) reveal();
}
/** Scrolls the middle of the sheet just enough for the field to be seen above the keyboard. */
function reveal() {
  const a = document.activeElement, bd = a?.closest?.('.bd'); if (!bd) return; const r = a.getBoundingClientRect(), b = bd.getBoundingClientRect(), low = b.bottom - 20;
  if (r.bottom > low) bd.scrollTop += r.bottom - low; else if (r.top < b.top + 8) bd.scrollTop -= b.top + 8 - r.top;
}
function typingOn() {
  const el = $('.sh'); if (!el || !thumb.matches) return; if (el.classList.contains('typing')) { reveal(); return; }
  const h = el.offsetHeight; root.setProperty('--kb', (kbNow() || kbWas || Math.round(innerHeight * .42)) + 'px'); el.style.height = ''; el.classList.add('typing'); reveal(); grow(el, h);
  // A keyboard of its own is connected: nothing comes up, and everything stays usable.
  clearTimeout(kbLate); kbLate = setTimeout(() => { if (!kbNow()) typingOff(); }, 900);
}
function typingOff() {
  clearTimeout(kbLate); const el = $('.sh'); root.setProperty('--kb', '0px'); root.setProperty('--pan', '0px'); if (el?.classList.contains('typing')) { const h = el.offsetHeight; el.style.height = ''; el.classList.remove('typing'); grow(el, h); }
  if (document.body.classList.contains('lock') && scrollY) scrollTo(0, 0); // the phone sometimes leaves the page pushed up
}
window.visualViewport?.addEventListener('resize', fit); window.visualViewport?.addEventListener('scroll', fit);
document.addEventListener('focusin', () => { if (inForm() && document.activeElement.type !== 'date') typingOn(); });
/* The phone moves the page to a field that is touched. Given the focus here instead, it does not. */
let press = null;
document.addEventListener('touchstart', (e) => { const t = e.touches[0]; press = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
document.addEventListener('touchend', (e) => {
  const t = e.changedTouches[0], p = press; press = null; if (!p || !e.cancelable || block || Math.hypot(t.clientX - p.x, t.clientY - p.y) > 8) return;
  const f = e.target.closest?.('.sh textarea, .sh input, .sh label.fr'), el = f?.tagName === 'LABEL' ? $('input', f) : f; if (!el || el.type === 'date' || el === document.activeElement) return;
  e.preventDefault(); el.focus({ preventScroll: true }); try { el.setSelectionRange(el.value.length, el.value.length); } catch { /* not a text field */ }
}, { passive: false });
// Names are one line in a field that may grow; the return key is done.
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('textarea.one')) { e.preventDefault(); e.target.blur(); } });
// Only here, and late on purpose: a tap on a button moves focus first, and the button must not move from under the finger.
document.addEventListener('focusout', () => setTimeout(() => { if (!inForm()) typingOff(); }, 120));

/* ---------- start, called by the last file ---------- */
function disconnect(why) {
  if (!why) Q = []; conn = S = T = null; edits++; clearTimeout(again); clearTimeout(saving); busy = ''; offline = ''; ui.sy = {}; syncing = priceFail = false; tries = {}; undo = null; $('#to')?.remove(); Object.keys(older).forEach((m) => delete older[m]); ui.sheet = ''; ui.tab = 'home'; F = { kind: 'setup', url: '', token: '', err: why || '' };
  try { Object.keys(localStorage).filter((k) => k.startsWith('dt.') && !(why && k === 'dt.queue')).forEach((k) => localStorage.removeItem(k)); } catch { /* nothing stored */ }
}
function start() {
  if (location.hash.startsWith('#setup=')) {
    try { const c = JSON.parse(atob(location.hash.slice(7))); if (/^https:\/\/script\.google\.com\//.test(c.url) && c.token) { if (!conn || conn.url !== c.url) store.set('state', null); conn = { url: c.url, token: c.token }; store.set('conn', conn); } } catch { /* falls through to the setup form */ }
    history.replaceState(null, '', location.pathname);
  }
  if (!conn) F = { kind: 'setup', url: '', token: '', err: '' };
  // Last saved data first, so the page is there before the network answers.
  try { const raw = conn && store.get('raw'); if (raw) adopt(raw); else { S = conn && store.get('state'); if (S) derive(); } } catch { S = T = null; }
  draw(); sync();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !ui.sheet) sync(); });
  addEventListener('online', () => sync());
  document.addEventListener('visibilitychange', () => { if (document.hidden && T) { clearTimeout(saving); store.set('raw', T); } });
  setInterval(() => { if (!document.hidden && !ui.sheet && S && !offline && S.today !== bkk().slice(0, 10)) sync(); }, 60e3); // a new day began with the app open
  if ('serviceWorker' in navigator && !local) {
    const sw = navigator.serviceWorker, first = !sw.controller; let next = false;
    sw.register('sw.js').then((r) => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {}); // without it the app still works online
    // A new version is in place: used at once right after opening, otherwise the next time the app is put away.
    sw.addEventListener('controllerchange', () => { if (first) return; if (performance.now() < 8e3 && !ui.sheet) location.reload(); else next = true; });
    document.addEventListener('visibilitychange', () => { if (document.hidden && next && !ui.sheet) location.reload(); });
  }
}
