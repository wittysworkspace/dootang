'use strict';
/* State, server calls, and the frame around the three pages. Pages register themselves in V, sheets in SH, taps in act. */
const store0 = (k) => { try { return JSON.parse(localStorage.getItem('dt.' + k)) || {}; } catch { return {}; } };
const V = {}, SH = {}, act = {}, typed = {};
const ui = { tab: 'home', r: '3M', v: 'm', m: '', mm: '', shut: { aside: true, ...store0('shut') }, scrub: '', sheet: '', id: '' };
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem('dt.' + k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('dt.' + k, JSON.stringify(v)); return true; } catch { return false; /* storage full or blocked: the app still works online */ } } };
/** For what exists nowhere else yet. When the phone has no room, the copy of the rows goes: Google has them. */
const must = (k, v) => { if (store.set(k, v)) return; try { ['raw', 'state'].forEach((x) => localStorage.removeItem('dt.' + x)); } catch { /* blocked */ } store.set(k, v); };
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
let conn = local ? { url: '/api', token: '' } : store.get('conn');
let S = null;        // what the pages show
let T = null;        // all rows, on this phone. A change is worked out here at once, by the same code that runs in Google
let Q = [store.get('queue')].flat().filter((q) => q?.action); // changes that Google has not confirmed yet, oldest first; kept when the app is closed
let edits = 0;       // goes up with every change here, so an answer that was asked for before it is not taken
let F = null;        // the form being filled in, if any
let busy = '';       // the tap being saved; only one at a time
let settleUntil = 0; // a second tap of a double tap must not land on what has just appeared
let syncing = false, offline = '', priceFail = false;
let stuck = null;    // { why, sheet }: Google answers, but cannot take what waits now. `sheet`: something in the sheet has to be put right by hand
let refused = [].concat(store.get('refused') || []).filter((x) => x && x.id && x.q); // changes Google said no to, with all they held, until the owner has saved them again or thrown them away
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
  now: () => new Date(), id: () => newId(), faults: () => T.faults || [],
  read: (t) => (t === 'prices' ? flat : !T[t] && t !== 'log' ? [] : t === 'meta' ? Object.entries(T.meta).map(([key, value]) => ({ key, value })) : t === 'log' ? [] : T[t].map((r) => ({ ...r }))),
  write: (t, rows) => { if (t === 'meta') T.meta = Object.fromEntries(rows.map((r) => [r.key, r.value])); else if (t !== 'log' && t !== 'prices') T[t] = rows; }
};
const here = (req) => Engine.Service(io).handle(req);
/** Takes the rows as Google has them. */
function adopt(raw) {
  const upto = raw.upto || ''; T = keepLost(raw); T.upto = upto; flat = Object.entries(T.prices).flatMap(([symbol, days]) => Object.entries(days).map(([day, close]) => ({ symbol, day, close })));
  S = null; take(here({ action: 'snapshot' }).state); later();
}
/** Google may run older code that has no place for something this app stores, such as the kind of a job. What its answer leaves out stays on this phone,
    and is sent again as soon as the code there can store it. Without this every new field would have to be filled in twice. */
const KEEP = ['kind', 'tax', 'proj'];
function keepLost(raw) {
  const held = store.get('held') || {}, before = new Map((T?.jobs || []).map((j) => [j.id, j])), knows = vnum(raw.v) >= vnum(NEED); let any = false;
  (raw.jobs || []).forEach((j) => {
    const h = held[j.id] || {}, o = before.get(j.id); KEEP.forEach((k) => { if (o && o[k] && !(k in j)) h[k] = o[k]; if (h[k]) { if (j[k]) delete h[k]; else j[k] = h[k]; } });
    if (knows && (h.kind || h.tax)) { Q.push({ action: 'jobSave', id: j.id, ...(h.kind ? { kind: h.kind } : {}), ...(h.tax ? { tax: true } : {}), rid: newId(), t: Date.now(), quiet: true }); any = true; Object.keys(h).forEach((k) => delete h[k]); }
    if (Object.keys(h).length) held[j.id] = h; else delete held[j.id];
  });
  store.set('held', held); if (any) { edits++; keepQ(); setTimeout(push, 50); }
  if (!raw.projects && T?.projects) raw.projects = T.projects;
  return raw;
}
/** Written to the phone after the screen has been drawn. */
const later = () => { clearTimeout(saving); saving = setTimeout(() => { if (T) store.set('raw', T); }, 300); };
const keepQ = () => must('queue', Q);
/** The rows as they were stored, and on them what was changed after that: the change is written at once, the rows a moment later or, on a full phone, not at all. `upto` is the last change that is in them. */
function restore(raw) {
  const upto = raw.upto; adopt(raw); if (upto === undefined) { T.upto = Q.length ? Q[Q.length - 1].rid : ''; return; } // rows from before this was written down hold everything
  Q.slice(Q.findIndex((q) => q.rid === upto) + 1).forEach((q) => { try { const r = here(JSON.parse(JSON.stringify(q))); S = null; take(r.state); T.upto = q.rid; } catch { /* Google will say what is wrong with it */ } });
}

let sending = null, again = 0, retry = 0;
/** Sends what waits, one by one and in order. Every change carries its own id, so sending it twice does it once. */
const push = () => { if (sending) return sending; if (!Q.length || !conn) return Promise.resolve(); sending = pushAll().finally(() => { sending = null; draw(); }); draw(); return sending; };
async function pushAll() {
  const c = conn; let got = false; clearTimeout(again);
  while (Q.length && conn === c) {
    const q = Q[0], n = edits; let r;
    // Word for word the same at every try: from that Google knows a change it has already stored when its answer was lost.
    try { r = await api(q.action, { ...q, n: undefined, since: undefined, want: Q.length === 1 ? 'raw' : '', quiet: Q.length > 1 }, 240e3); } catch (e) {
      if (conn !== c) return;
      // No connection, Google is busy or over its limit, or the sheet cannot be read: nothing is wrong with the change. It stays and is tried again, however long that takes.
      if (await waits(e, q)) { if (conn !== c) return; offline = e.said ? '' : e.message; stuck = e.said && (retry || inSheet(e.message)) ? { why: e.message, sheet: inSheet(e.message) } : null; retry = Math.min(e.said ? 600 : 60, (retry || 3) * 2); again = setTimeout(push, retry * 1e3); keepQ(); draw(); return; }
      if (conn !== c) return; refuse(q, e.message === e.raw ? e.message : 'ลองส่งหลายครั้งแล้ว Google ยังรับรายการนี้ไม่ได้');
    }
    // Money that may be this job's came in at Google meanwhile. The job stays open there, and the owner is asked again.
    if (r?.ask && conn === c) refuse(q, 'มีเงินเข้าที่อาจเป็นของงานนี้ เลือกอีกครั้งว่าได้รับเท่าไหร่', r.money || []);
    Q.shift(); keepQ(); retry = 0; offline = ''; stuck = null; got = false;
    if (r?.raw && !Q.length && n === edits) { adopt(r.raw); got = true; }
  }
  if (!got && !Q.length && conn === c) { const n = edits, r = await api('snapshot', { want: 'raw' }).catch(() => null); if (r?.raw && !Q.length && n === edits) adopt(r.raw); }
}
const inSheet = (why) => /Google Sheet|แท็บ|หัวคอลัมน์|คอลัมน์/.test(why);
/** Whether a failure says nothing about the change itself. Only a refusal in the app's own words is one. */
async function waits(e, q) {
  if (!e.said || e.wait || inSheet(e.message) || /รอสักครู่|ครั้งเกินไป|เกินเวลา|โควต|เซิร์ฟเวอร์|บริการ/.test(e.message)) return true; // the last ones are Google's own, when it speaks Thai
  if (e.message === e.raw) return false; q.n = (q.n || 0) + 1; q.since = q.since || Date.now();
  // One change that always fails must not hold up the others for good. A limit or a bad moment of Google's is over in a day; any other fault is the change's own, if the rest works meanwhile.
  const passing = /service|quota|limit|rate|too (many|often)|tim(e|ed) ?out|exceeded|unavailable|try again|server|lock|HTTP/i.test(e.raw); if (q.n < 6 || (passing && (q.n < 20 || Date.now() - q.since < 36 * 36e5))) return true;
  return !(await api('snapshot', { quiet: true }).then(() => true, () => false));
}
/** Google said no. What it was goes to a list of its own, so that it can be put right and saved again. */
function refuse(q, why, ask) {
  if (q.quiet) return; const t = { job: 'jobs', money: 'money', proj: 'projects' }[(/^(job|money|proj)/.exec(q.action) || [])[1]];
  // A later change of a row that was never accepted belongs to the first one.
  const had = t && refused.find((x) => x.q.id === q.id && x.row && /^(job|money|proj)/.test(x.q.action) && x.q.action.slice(0, 3) === q.action.slice(0, 3));
  if (had) had.q = { ...had.q, ...q, action: had.q.action }; else refused.push({ id: q.rid || newId(), t: Date.now(), why, q, row: (t && T && T[t].find((r) => r.id === q.id)) || null, ...(ask ? { ask } : {}) }); must('refused', refused);
  say('มีรายการที่บันทึกไม่ได้', null, 'ask', ['refused:1', 'ดู']);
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
  if (!r.ok) { if (r.error === 'auth') { disconnect('TOKEN ไม่ถูกต้อง ใส่ใหม่อีกครั้ง'); throw new Error('TOKEN ไม่ถูกต้อง'); } throw Object.assign(new Error(plain(r.error)), { said: true, raw: String(r.error), wait: !!r.wait }); }
  if (r.state && !T) take(r.state);
  return r;
}
/** A failure in words. Technical text from a price source or from Google says nothing to the owner. */
const plain = (e) => (/key ของ ก\.ล\.ต/.test(e) ? 'ยังดึงราคากองทุนไม่ได้' : /HTTP 429/.test(e) ? 'ถามราคาถี่เกินไป รอสักพักแล้วจะลองใหม่เอง' : /[ก-๙]/.test(e) && !/HTTP|Error:/.test(e) ? e : 'ต่อแหล่งข้อมูลไม่ได้ จะลองใหม่เอง');
/** What an update brought, in one line: the owner asked for it and wants to see that something happened. */
function brought(was) {
  const more = S.money.filter((m) => !was.ids.has(m.id)).length, now = S.folio.total?.mv, d = now === undefined || was.mv === undefined ? 0 : now - was.mv;
  return [more ? `มีรายการใหม่ ${more} รายการ` : '', Math.abs(d) >= .01 ? `พอร์ต ${sg(d, 2)}${baht(d)}` : ''].filter(Boolean).join(' · ');
}
const mark = () => ({ mv: S?.folio.total?.mv, ids: new Set((S?.money || []).map((m) => m.id)) });
/** The least Google must be running for what this app asks of it. A newer app alone needs no new code there. */
/** What the code at Google can do. A part of a payment is offered only when it knows it: older code would close the job, or write the whole price on top. */
const can = (action) => !!T?.can?.includes(action);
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
    if (Q.length) { await push(); if (Q.length) throw offline ? new Error(offline) : Object.assign(new Error(stuck ? stuck.why : 'ยังส่งไม่ครบ จะส่งต่อเอง'), { held: true }); }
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
    offline = ''; stuck = null; priceFail = false; if (asked) { okUntil = Date.now() + 1500; setTimeout(draw, 1550); if (free()) say(brought(asked) || (asked.tab !== 'home' ? 'ไม่มีรายการใหม่' : S.market.open ? 'ราคายังเท่าเดิม' : 'ราคาล่าสุดแล้ว ตลาดปิดอยู่'), null, 'ok news'); }
  } catch (e) { if (conn !== c) { draw(); return; } if (e.held) offline = ''; else if (S && e.said && inSheet(e.message)) stuck = { why: e.message, sheet: true }; else if (S && e.said) priceFail = true; else offline = e.message;
    // The line at the top of the page says it already; only over the settings it cannot be seen.
    if (asked && free() && (ui.sheet || !(offline || stuck))) oops(e.message); later = ''; }
  asked = null; syncing = false; draw();
  if (later) try { const was = mark(); await pull('refresh', 240e3, { only: later }); const more = brought({ ...was, mv: undefined }); if (more && free()) say(more, null, 'ok news'); draw(); } catch { /* the next time brings it */ }
}
/** Saves one thing. `key` is the tapped button's data-a, so that button can show it is working. */
async function write(key, action, data, ms) {
  if (T) {
    const req = { ...data, action, rid: data.rid || newId(), t: Date.now() }; let r;
    try { r = here(JSON.parse(JSON.stringify(req))); } catch (e) { return { err: plain(e.message) }; }
    // A question first: nothing has changed yet.
    if (r.ask) return { r };
    edits++; Q.push(req); keepQ(); T.upto = req.rid; S = null; take(r.state); later(); settleUntil = Date.now() + 350; setTimeout(push, 50);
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
async function tap(key, action, data, kind, said) {
  const { r, err, gone } = await write(key, action, { ...data, rid: tries[key] = tries[key] || newId() }); if (gone) { draw(); return; }
  if (r?.ask) { asked1(data, r.money); draw(); return; }
  if (r) { if (ui.sheet !== 'asks') ui.sheet = ''; say(said ? said(r.message) : r.message, r.undo, kind); } else oops(err); draw();
}
/** Opens the question which money it was: for a job, or for rounds of one project. */
function asked1(q, money) {
  const j = findJ(q.id), L = (q.ids || []).map(findJ).filter((x) => x && !x.paid); if (j && !j.paid) { F = closing(j.id); ui.sheet = 'close'; } else if (L.length && findP(L[0].proj)) { act.pay(L[0].proj); owedLaps().forEach((x) => { F.off[x.id] = !q.ids.includes(x.id); }); } else return false;
  F.money = money; return true;
}
/** Saves the open form. When it fails, the form comes back with everything still in it. */
async function submit(action, data, ms, key = 'save:1') {
  const f = F, sheet = ui.sheet, ids = f.scope ? tries : f.ids = f.ids || {}, k = (f.scope || '') + action; f.err = '';
  // A new row already carries its own id.
  const { r, err, gone } = await write(key, action, /^(job|money)Add$/.test(action) ? data : { ...data, rid: ids[k] = ids[k] || newId() }, ms);
  if (gone) { draw(); return null; } // disconnected, or the key was refused: the setup form is on screen now
  // Money that fits came in meanwhile. Nothing is saved yet; the owner says whether it is this.
  if (r && r.ask) { F = f; Object.assign(f, { money: r.money, none: false }); ui.sheet = f.kind === 'pay' ? 'pay' : 'close'; draw(); return null; }
  if (r) { finished(f); if (F === f && ui.sheet === sheet) ui.sheet = ''; } else { f.err = err; if (!ui.sheet) { F = f; ui.sheet = sheet; } else if (F !== f) oops(lost(f, err)); }
  draw(); return r;
}
/** The form is gone because another one was opened meanwhile, so the message names what it was. */
const lost = (f, err) => { const what = { job: f.name, proj: f.name, lap: 'รอบงาน', pay: 'รับเงิน', money: `${f.name || f.cat} ${baht(+f.amt)}`, plan: 'แผน DCA', round: 'รายการซื้อ ' + monthName(f.month || S.today), dime: 'รายการจาก Dime', set: 'ตั้งค่า', close: findJ(f.id)?.title }[f.kind] || 'รายการก่อนหน้า'; return /ลองอีกครั้ง/.test(err) ? `"${what}" อาจยังไม่ได้บันทึก ดูในรายการก่อนเพิ่มใหม่` : `"${what}" ไม่ได้บันทึก ${err}`; };
/** Same id on every retry of one form, so a lost answer cannot create a second row. */
const newId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- pieces used everywhere ---------- */
/** The phone answers a finger on a real switch with a tick that can be felt; there is no other way for a web app. The tap itself goes to the button below it. */
const HX = bounce ? '<input type="checkbox" switch class="hx" tabindex="-1" aria-hidden="true">' : '';
const PAGES = { home: 'พอร์ต', jobs: 'งาน', cash: 'รับจ่าย' };
/** The first row of a page. The same buttons sit in the compact bar that stays at the top after scrolling. */
/** The one sign that prices are on their way. What is being saved needs none: it is already on the screen. */
/** Only when the owner asked, or when what is shown is hours old: otherwise new figures simply roll into place. */
const ring = () => (syncing && (asked || !S?.refresh || Date.now() - Date.parse(S.refresh.at) > 3 * 36e5) ? '<i class="sy" role="status" aria-label="กำลังอัปเดต"></i>' : Date.now() < okUntil ? `<i class="sy2" aria-hidden="true">${IC.check}</i>` : '');
const icons = () => [`<button data-a="settings:1" aria-label="ตั้งค่า">${IC.set}</button>`, ui.tab === 'home' ? `<button data-a="dime:1" aria-label="เพิ่มรายการจาก Dime">${IC.inbox}</button>` : ui.tab === 'cash' && S.money.length ? `<button data-a="find:1" aria-label="ค้นหารายการ">${IC.find}</button>` : '<span></span>'];
/** The blue bar at the top never leaves: only its words change. Below it a page begins with this line, when there is no connection. */
const top0 = (page) => { const [a, b] = S && PAGES[page] ? icons() : ['<span></span>', '<span></span>']; return `${a}<h1><span>${PAGES[page] || (page === 'wait' ? PAGES.home : 'DooTang')}${S ? ring() : ''}</span></h1>${b}`; };
const hd = () => `${offline ? `<p class="off" role="status">ออฟไลน์อยู่${Q.length ? ` รอส่ง ${Q.length} รายการ` : S.refresh ? ` ข้อมูลเมื่อ ${clock(S.refresh.at)}` : ''}<button data-a="sync:1" ${syncing ? 'disabled' : ''}>${syncing ? 'กำลังโหลด' : 'ลองใหม่'}</button></p>` : stuck ? `<p class="off" role="status">${stuck.sheet ? 'Google Sheet มีช่องที่ต้องแก้' : 'Google ยังไม่ว่าง'}${Q.length ? ` รอส่ง ${Q.length} รายการ` : ''}<button data-a="settings:1">ดู</button></p>` : S.faults?.length ? `<p class="off" role="status">อ่านไม่ได้ ${S.faults.length} ช่องใน Google Sheet<button data-a="settings:1">ดู</button></p>` : ''}${refused.length ? `<p class="off" role="status">มี ${refused.length} รายการที่บันทึกไม่ได้<button data-a="refused:1">ดู</button></p>` : ''}`;
const sec = (k, title, right = '') => `<div class="t ${ui.shut[k] ? 'shut' : ''}" data-key="t-${k}"><h2><button data-a="shut:${k}" aria-expanded="${!ui.shut[k]}">${title}</button></h2>${right}</div>`;
/** A button that saves: blocked while anything is being saved, and says so when it is the one. */
/** `name`: what VoiceOver reads when the word on the button is not enough. */
const wb = (cls, a, text, off, name) => `<button class="${cls}" ${name ? `aria-label="${esc(name)}"` : ''} data-w data-a="${esc(a)}" ${busy || off ? 'disabled' : ''} ${busy === a ? 'aria-busy="true"' : ''}>${busy === a ? 'กำลังบันทึก' : text}</button>`;
/** The save button before everything is there: it stays pressable and shows what is missing. */
const errLine = () => (F && F.err ? `<p class="er" role="alert">${esc(F.err)}</p>` : '');
/** One line that needs attention, with a button. */
const note = (text, a, label, off) => `<div class="box nb"><p>${text}</p>${a ? `<button class="lk" data-a="${a}" ${off ? 'disabled' : ''}>${label}</button>` : ''}</div>`;

let toastTimer, undo = null;
const TICK = '<svg class="tk" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11"/><path d="m7.2 12.4 3.2 3.2 6.4-6.8"/></svg>';
/** Says what was done, with undo when there is something to undo. `kind`: 'got' for money received, 'err' for what did not work, 'ask' with another button: `more` is [what it does, its word]. */
function say(text, back, kind = 'ok', more = null) {
  const has = back && (back.meta || (back.rows || []).length || Object.values(back.added || {}).some((l) => l.length));
  undo = has ? back : null; $('#to')?.remove();
  const e = document.createElement('div'); e.id = 'to'; e.className = kind; e.born = performance.now(); e.setAttribute('role', kind === 'err' ? 'alert' : 'status'); e.innerHTML = `${kind === 'err' || kind === 'ask' ? '' : TICK}<span>${esc(text)}</span>${has ? '<button data-a="undo:1">เลิกทำ</button>' : more ? `<button data-a="${esc(more[0])}">${more[1]}</button>` : ''}`;
  document.body.append(e); clearTimeout(toastTimer); toastTimer = setTimeout(() => { e.classList.add('bye'); setTimeout(() => e.remove(), 200); }, has || more ? 5000 : 3000);
}
const oops = (text) => say(text, null, 'err');

/* ---------- drawing ---------- */
const TABS = [['home', 'chart-line'], ['jobs', 'briefcase'], ['cash', 'wallet']];
let shown = '', opener = '', drawn = '';
const inForm = () => !!document.activeElement?.matches('.sh :is(input:not(.hx), textarea)');
/** Chips and days that scroll sideways start at the chosen one; after that they stay where the owner left them, unless another one is chosen that cannot be seen. */
const rowsAt = () => document.querySelectorAll('[data-k]').forEach((e) => { if (!e.clientWidth) return; const o = e.querySelector('.on'), a = o?.dataset.a, was = e.on0; e.on0 = a; if (e.at && (a === was || !o || (o.offsetLeft >= e.scrollLeft && o.offsetLeft + o.offsetWidth <= e.scrollLeft + e.clientWidth))) return; e.at = true; if (o) e.scrollLeft = o.offsetLeft - e.clientWidth / 2 + o.offsetWidth / 2; });
/** Brings the screen in line with S, F and ui. Only what differs is touched. */
/** The opening picture goes when there is something to show. It stays long enough for the logo to finish its line, counted from the moment it could be seen. */
let opened = false;
function unveil() {
  if (opened) return; opened = true; const e = $('#sp'); if (!e) return;
  setTimeout(() => { e.classList.add('bye'); document.documentElement.classList.remove('op'); wipe($('#ch svg'), 900, 120); setTimeout(() => e.remove(), 320); }, Math.max(0, (window.shown0 || 0) + (still.matches ? 300 : (window.quick ? 640 : 820) + (window.was ? 140 : 0)) - performance.now()));
}
/* The three pages stay in place, ready, one beside the other; a tab only shows another one, where it was left. Building a page anew at every tap is what made
   the screen flash white. Each remembers what it was built from (`sig`), and is only built again when that changed. */
const pageOf0 = (p) => $('#p-' + p) || $('#app').appendChild(Object.assign(document.createElement('div'), { id: 'p-' + p, className: 'pg', hidden: true, innerHTML: '<div class="pi"></div>' }));
const viewOf = () => [ui.m, ui.v, ui.r, ui.who, ui.mm, ui.allPaid, ui.allUnread, JSON.stringify(ui.shut), innerWidth].join();
const sigOf = () => [stamp, syncing, offline, stuck && stuck.why, refused.length, Q.length, busy, okUntil > Date.now(), priceFail, bkk().slice(0, 10), JSON.stringify(older[ui.mm] ? [older[ui.mm].wait, older[ui.mm].err, older[ui.mm].at] : 0), viewOf()].join('|');
function build(p) { const e = pageOf0(p), sig = sigOf(); if (e.sig === sig) return false; e.sig = sig; morph(e.firstChild, V[p]()); return true; }
let ahead = 0, seenStamp = 0, seenView = '';
/** The pages behind are made ready while nothing else happens, one at a time. */
function prepare() {
  clearTimeout(ahead); ahead = setTimeout(() => { if (!S || !conn || (grip && grip.on) || ui.sheet) return; if ($('#sp')) { prepare(); return; } const p = TABS.map(([k]) => k).find((k) => k !== shown && pageOf0(k).sig !== sigOf()); if (p) { build(p); prepare(); } }, 260);
}
/** A sheet is open. The page behind needs nothing: it stands in its own frame. The phone may have pushed the document up for its keyboard; it goes back. */
const locked = () => document.body.classList.contains('lock');
function lock(on) { if (locked() === on) return; document.body.classList.toggle('lock', on); document.documentElement.classList.toggle('dim', on); if (!on && scrollY) scrollTo(0, 0); }
function draw() {
  if (inHand()) return; late = false; if (S || !conn || offline || busy === 'connect:1') unveil();
  const held = document.activeElement?.closest?.('[data-a]')?.dataset.a, nav = $('#nav'), page = conn && S ? ui.tab : conn && busy !== 'connect:1' ? 'wait' : 'setup', same = page === shown, e = pageOf0(page), app = $('#app');
  const lone = page === 'wait' || page === 'setup', wasLocked = locked(), folding = ui.fold; ui.fold = null;
  if (lone) {
    morph(e.firstChild, V[page]()); morph($('#bar'), top0(page)); if (!same) [...app.children].forEach((x) => { if (x !== e) x.remove(); }); e.hidden = false;
    shown = page; nav.hidden = true; hideSheet(false, true); ui.sheet = ''; app.inert = $('#bar').inert = false; lock(false); return;
  }
  // Rows slide to their new place only when something came, went or changed its place. Another month or another client is simply there.
  const settle = same && !folding && seenStamp !== stamp && seenView === viewOf() && !ui.sheet, was = settle ? places() : null; 
  // The row that is being read stays under the eyes when something comes in above it.
  const read = same && !folding && !turning && seenStamp !== stamp && seenView === viewOf() && live().scrollTop > 40 ? anchors() : []; seenStamp = stamp; seenView = viewOf();
  // Behind an open sheet the page is only built again when something on it changed, so that typing stays light.
  build(page); const stay = read.find(([x]) => x.isConnected); if (stay) { const d = stay[0].getBoundingClientRect().top - stay[1]; if (Math.abs(d) > .5) live().scrollTop += d; }
  if (!same) { ['wait', 'setup'].forEach((k) => $('#p-' + k)?.remove()); [...app.children].forEach((x) => { x.hidden = x !== e; }); }
  if (folding) fold(folding);
  shown = page; morph($('#bar'), top0(page));
  const todo = { jobs: asks().length, cash: unread().length + bigOuts().length }, at = TABS.findIndex(([k]) => k === page); nav.hidden = false;
  morph(nav, `<i class="pill" style="transform:translateX(${at * 100}%)"></i>` + TABS.map(([k, i]) => `<button class="${k === page ? 'on' : ''}" ${k === page ? 'aria-current="page"' : ''} data-a="tab:${k}"><span>${IC[i]}${todo[k] ? `<em aria-label="${todo[k]} รายการรอตรวจสอบ">${todo[k]}</em>` : ''}</span>${PAGES[k]}</button>`).join(''));
  const open = drawSheet(), closed = !open && wasLocked;
  if (open && !wasLocked) opener = held;
  app.inert = nav.inert = $('#bar').inert = open;
  lock(open);
  rowsAt(); if (settle && !turning) resettle(was); roll(); turned(); barOn(); if (page === 'cash') loadMonth(monthOn()); prepare();
  // Put VoiceOver and the keyboard back where they were, when their button was replaced.
  const back = closed ? opener : held; if (back && !document.activeElement.closest('[data-a],input,textarea')) [...document.querySelectorAll('[data-a]')].find((e) => e.dataset.a === back && !e.closest('[inert],[hidden]'))?.focus({ preventScroll: true });
}
/** A sheet with a way back is one step deeper than the one it came from. */
let deep0 = 0; const deep = (s) => (/>กลับ</.test(s.left || '') ? 1 : 0);
function drawSheet() {
  forms(); const s = ui.sheet && SH[ui.sheet](), loose = ui.loose; ui.loose = false; if (!s) { ui.sheet = ''; hideSheet(loose); return false; }
  const to = $('#to'), next = showSheet(s.as || ui.sheet, s.title, `<div class="gb"></div><header class="h">${s.left || '<span></span>'}<h2 class="${s.seg ? 'vh' : ''}">${esc(s.title)}</h2>${s.seg || ''}<button class="cl" data-a="close:1" aria-label="ปิด"><i>${IC.x}</i></button></header>${s.top ? `<div class="tp">${s.top}</div>` : ''}<div class="bd">${front && front.f === F && F.kept ? keptLine() : ''}${s.body}</div><div class="ft">${s.foot || ''}</div>`, s.rec, s.tall, deep(s) - deep0); deep0 = deep(s);
  // What was said belongs to the page before; only words of this very moment go along.
  if (next && to && (to.classList.contains('news') || performance.now() - to.born > 300)) to.remove();
  if (next) { settleUntil = Math.max(settleUntil, Date.now() + 500); $('.in:not(.old) .bd').scrollTop = 0; $('.in:not(.old) .cl').focus({ preventScroll: true }); }
  return true;
}

/* ---------- forms that were closed before they were saved ---------- */
/** The sheets with something to fill in, and what in them is the owner's. */
const FORMS = { recjob: 'job', close: 'job', recproj: 'proj', join: 'proj', recmoney: 'money', lap: 'lap', pay: 'pay', rest: 'pay', dime: 'dime', plan: 'plan', round: 'round', settings: 'set' };
const FIELDS = { job: 'name client type date paidAt st tax amt', proj: 'name client type unit tax amt done start jobs', money: 'dir cat name date amt', lap: 'dates amt', pay: 'off paidAt', dime: 'text', plan: 'budget more day' };
const FNAME = { job: 'งาน', proj: 'โปรเจกต์', money: 'รายการ', lap: 'รอบงาน', pay: 'การรับเงิน', dime: 'รายการจาก Dime', plan: 'แผน DCA', round: 'รายการซื้อ' };
const formSig = (f) => JSON.stringify(f.kind === 'round' ? f.rows.map((r) => r.amt) : [...FIELDS[f.kind].split(' ').map((k) => f[k]), ...(f.list || []).map((s) => f['t:' + s.symbol])]);
/** One place for each thing: a new job, a new row, and every row that was opened. */
const formKey = (f) => (f.inboxId ? 'in:' + f.inboxId : /^(job|proj)$/.test(f.kind) && !f.id ? 'work' : `${f.kind}:${f.id || f.proj || f.month || ''}`);
let drafts = Object.fromEntries(Object.entries(store.get('drafts') || {}).filter(([, d]) => d && d.f && d.sheet)), front = null; // `front`: the form on the screen, { f, sheet }
Object.keys(drafts).forEach((k) => { if (Date.now() - drafts[k].t > 2 * 864e5) delete drafts[k]; });
const dropDraft = (k) => { if (drafts[k]) { delete drafts[k]; store.set('drafts', drafts); } };
/** Saved, or replaced by another form that holds the same: nothing of it is left to keep. */
function finished(f) { f.saved = true; if (FNAME[f.kind]) dropDraft(formKey(f)); if (f.redo) { refused = refused.filter((x) => x.id !== f.redo); must('refused', refused); } }
/** Puts away what was typed. True when there is something the owner would miss. */
function stash() {
  const p = front; front = null; if (!p || p.f.saved) return false; const f = p.f; if (f.kind === 'set') { ownNameNow(f); return false; }
  const k = formKey(f); if (formSig(f) === f.base) { dropDraft(k); return false; }
  drafts[k] = { t: Date.now(), sheet: p.sheet, f }; must('drafts', drafts); return k;
}
/** A form from an earlier version lacks what came later. */
const whole1 = (f) => { if (f.kind === 'job') f.dated = blankJob({}).dated; if (f.kind === 'proj') { f.start = f.start || today(); f.jobs = f.jobs || []; } };
function revive(d) { const f = d.f; whole1(f); f.err = ''; return f; }
/** Before a sheet is drawn: the form that left the screen is kept, and one that was left before comes back. The plan, opened from another form, goes back to it. */
function forms() {
  const on = !!F && FORMS[ui.sheet] === F.kind; if (front && (!on || front.f !== F)) { const f = front.f, over = on && F.back === f, k = over ? (front = null, false) : stash(); if (k && S) say(`${FNAME[f.kind].replace(/\w$/, '$& ')}ยังไม่ได้บันทึก`, null, 'ask', ['goon:' + k, 'ทำต่อ']); }
  if (!on || front) return;
  if (F.base === undefined && F.kind !== 'set') {
    F.base = formSig(F); const k = formKey(F), d = drafts[k];
    // An edit goes on only while the row is still what it was when the edit began.
    if (d && (F.id || F.kind === 'plan') && d.f.base !== F.base) dropDraft(k);
    else if (d) { const old = F; F = revive(d); F.q0 = old.q0; if (old.old) F.old = old.old; if (old.back) Object.assign(F, { back: old.back, from: old.from, list: old.list }); F.kept = true; ui.sheet = d.sheet; }
  }
  front = { f: F, sheet: ({ close: 'recjob', rest: 'pay', join: 'recproj' })[ui.sheet] || ui.sheet };
}
const keptLine = () => `<div class="kpt" data-key="kpt"><span>${F.id ? 'แก้ค้างไว้ ยังไม่ได้บันทึก' : 'ทำค้างไว้ ยังไม่ได้บันทึก'}</span><button class="lk" data-a="fresh:1">${F.id || F.kind === 'plan' ? 'ใช้ค่าเดิม' : 'เริ่มใหม่'}</button></div>`;
act.goon = (k) => { const d = drafts[k]; $('#to')?.remove(); if (!d) return; F = revive(d); F.kept = false; ui.sheet = d.sheet; };
act.fresh = () => {
  const f = F; finished(f); const open = { job: 'editjob', money: 'money', proj: 'editproj' }[f.kind];
  if (f.inboxId && S.inbox.some((x) => x.id === f.inboxId)) act.open(f.inboxId); else if (f.id) act[open](f.id); else if (f.kind === 'plan') { F = f.back; act.plan(f.from); } else if (f.kind === 'round') { const r = [...S.rounds, ...S.skipped].find((x) => x.month === f.month); if (r) openRound(r, f.again); else ui.sheet = ''; }
  else ({ job: act.newjob, proj: act.newjob, money: act.newmoney, dime: () => act.dime('', ''), lap: () => act.lap(f.proj), pay: () => act.pay(f.proj) })[f.kind]();
};
/* What Google refused: what it was, why, and a way to put it right. */
const REDO = /^(job|money|proj)(Add|Save)$|^lapAdd$|^planSave$|^ingest$/;
function wasFor({ q, row }) {
  const r = { ...row, ...q }, who = r.who || r.note || r.category || '', p = findP(q.proj);
  return { job: `งาน ${r.title || ''}${r.amount ? ' ' + baht(+r.amount) : ''}`, money: `${who} ${r.amount ? baht(+r.amount) : ''}`, proj: `โปรเจกต์ ${r.title || ''}`, lapAdd: `เพิ่ม ${(q.dates || []).length} ${p ? p.unit + ' ' + p.title : 'รอบงาน'}`, lapPaid: 'รับเงินของโปรเจกต์', join: `เลือกงานเข้าโปรเจกต์ ${p ? p.title : ''}`, part: `รับเงินบางส่วน ${r.amount ? baht(+r.amount) : ''}`, planSave: 'แผน DCA', planBuy: 'ซื้อ DCA', planSkip: 'ไม่ได้ซื้อ DCA', ingest: 'รายการจาก Dime', sort: `ย้าย ${q.who} ไปหมวด${catN(q.category || '')}`, match: 'จับคู่เงินเข้ากับงาน', remove: 'ลบรายการ', restore: 'เลิกทำ', settingsSave: 'ตั้งค่า' }[(/^(job|money|proj)(Add|Save)$/.exec(q.action) || [])[1] || q.action] || 'รายการ';
}
SH.refused = () => (!refused.length ? null : { title: 'ที่บันทึกไม่ได้', body: `<p class="nt tip">Google ไม่รับรายการเหล่านี้ ข้อมูลยังอยู่ครบ แก้แล้วบันทึกใหม่ได้</p>${refused.map((x) => `<div class="box rf" data-key="rf-${esc(x.id)}"><b>${esc(wasFor(x))}</b><p>${esc(x.why)}</p><div class="bs"><button class="bt no" data-a="forget:${esc(x.id)}">ทิ้ง</button><button class="bt" data-a="redo:${esc(x.id)}">${x.ask ? 'เลือกอีกครั้ง' : REDO.test(x.q.action) ? 'เปิดแก้' : 'ลองอีกครั้ง'}</button></div></div>`).join('')}` });
act.refused = () => { $('#to')?.remove(); ui.sheet = 'refused'; };
act.forget = (id) => { refused = refused.filter((x) => x.id !== id); must('refused', refused); };
act.redo = (id) => {
  const x = refused.find((r) => r.id === id); if (!x) return; const { q } = x, r = { ...x.row, ...q }, amt = r.amount ? String(r.amount) : '', open = findJ(q.id);
  if (x.ask && asked1(q, x.ask)) { if (q.paidAt) F.paidAt = q.paidAt; F.redo = id; return; }
  if (/^job/.test(q.action)) {
    const st = r.paid ? 'paid' : r.done === 'doing' ? 'doing' : r.done === true || r.done === '1' ? 'owed' : 'todo', there = findJ(q.id); if (there) { act.editjob(q.id); F.base = formSig(F); } else { F = blankJob({}); F.base = formSig(F); }
    Object.assign(F, { name: r.title || F.name, client: r.client || '', type: r.kind || '', date: r.date || F.date, paidAt: r.paidAt || F.paidAt, tax: !!r.tax, amt, st, stOwn: true, note: r.note || '' }); ui.sheet = 'recjob';
  } else if (/^money/.test(q.action)) {
    const there = S.money.some((m) => m.id === q.id); if (there) act.money(q.id); else F = blankMoney(); F.base = formSig(F);
    Object.assign(F, { dir: r.direction || F.dir, cat: r.category || F.cat, name: r.who || r.note || '', date: q.date || (r.at || F.date).slice(0, 10), amt, pad: false }); ui.sheet = 'recmoney';
  } else if (/^proj/.test(q.action)) { const there = findP(q.id); F = blankProj(there ? { id: q.id } : {}); F.base = ''; Object.assign(F, { name: r.title || '', client: r.client || '', type: r.kind || '', unit: ['คิว', 'เดือน', 'งวด'].includes(r.unit) ? r.unit : 'คิว', amt: r.rate ? String(r.rate) : '', tax: !!r.tax, done: !!r.done, start: r.start || (r.at || today()).slice(0, 10), jobs: q.add || [] }); ui.sheet = 'recproj'; }
  else if (q.action === 'lapAdd' && findP(q.proj)) { act.lap(q.proj); F.base = formSig(F); Object.assign(F, { dates: q.dates, amt }); }
  else if (q.action === 'planSave') { act.plan(''); F.base = formSig(F); Object.assign(F, { budget: commas(q.budget), more: q.more ? commas(q.more) : '', day: String(q.day) }); F.list.forEach((s) => { F['t:' + s.symbol] = q.targets[s.symbol] ? String(q.targets[s.symbol]) : ''; }); }
  else if (q.action === 'ingest') { act.dime(q.text || '', q.inboxId || 'x'); F.inboxId = ''; F.base = ''; }
  else { const { action, rid, t, n, want, ...data } = q; write('redo:' + id, action, data).then(({ r: ok, err }) => { if (ok) { act.forget(id); if (!refused.length) ui.sheet = ''; say(ok.message, ok.undo); } else oops(err); draw(); }); return; }
  F.redo = id;
};

/* ---------- taps ---------- */
Object.assign(act, {
  shut: (v) => { ui.fold = folded(v); ui.shut[v] = !ui.shut[v]; store.set('shut', ui.shut); }, tab: (v) => { if (ui.tab === v) live().scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' }); ui.tab = v; }, close: () => { ui.sheet = ''; ui.loose = true; }, sync: () => { sync(true); },
  undo: async () => { const u = undo; $('#to')?.remove(); if (!u) return; const { r, err, gone } = await write('undo:1', 'restore', u); if (gone) { draw(); return; } if (r) say(r.message); else say(err, u, 'err'); if (r && F) F.err = ''; if (r && F?.kind === 'round') F.saved = true; if (r && (u.added?.trades || u.meta?.skips) && ui.sheet === 'round' && S.rounds.length) openRound(S.rounds[0]); draw(); }
});
/** Keys answer the moment they are touched, like the phone's own: with two thumbs the next key goes down before the last one is up. */
// The title takes the page back to its top.
$('#bar').addEventListener('click', (e) => { if (!e.target.closest('button') && live()) live().scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' }); });
let keyAt = -1e4;
document.addEventListener('pointerdown', (e) => { const b = e.target.closest('.kp [data-a]'); if (!b || e.button) return; keyAt = e.timeStamp; press1(b); });
document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b || b.disabled || (b.closest('.kp') && e.timeStamp - keyAt < 1500)) return; press1(b); });
function press1(b) {
  if (b.dataset.w !== undefined && (busy || Date.now() < settleUntil)) return;
  const [k, ...v] = b.dataset.a.split(':'); act[k](v.join(':')); draw();
  if (ui.shake) { shake($(ui.shake)); ui.shake = ''; }
  if (ui.bump) { bump($(ui.bump)); ui.bump = ''; }
  if (ui.focus) { $(ui.focus)?.focus({ preventScroll: true }); ui.focus = ''; }
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.sheet) { act.close(); draw(); } });
// Text fields write into the form by name, without a redraw, so the keyboard stays up.
document.addEventListener('input', (e) => { const k = e.target.dataset.f; if (k && F && e.target.type !== 'date') { F[k] = e.target.value; typed[F.kind]?.(k); } });
document.addEventListener('change', (e) => { const k = e.target.dataset.d; if (k && F && e.target.value) { F[k] = e.target.max && e.target.value > e.target.max ? e.target.max : e.target.value; if (k === 'start') F.startOwn = true; F.dated?.(); draw(); } });

// iPhones show pressed states only on a page that listens for touches.
document.addEventListener('touchstart', () => {}, { passive: true });

/* ---------- phone keyboard: keep the sheet above it, and hide our own keypad while it is up ---------- */
let wide = innerWidth;
addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; draw(); } });
/* A sheet with fields is as tall as the screen from the start, so nothing about it changes when the keyboard comes up over its lower end. Only the room to
   scroll grows, and the field is brought above the keyboard. */
const thumb = matchMedia('(pointer: coarse)'), root = document.documentElement.style;
let kbWas = 0, kbLate = 0, kbUp = false;
const kbNow = () => { const v = window.visualViewport, n = v && v.scale <= 1.01 ? innerHeight - v.height : 0; return n > 80 ? Math.round(n) : 0; };
/** The phone may still push the whole view up to show the field. The sheet then goes down by as much, so that it stands still. */
function fit() {
  const v = window.visualViewport, el = $('.sh'); if (!v || v.scale > 1.01) return; const on = !!el && el.classList.contains('typing'), kb = kbNow(); if (kb) kbWas = kb;
  root.setProperty('--pan', el && kb ? Math.round(v.offsetTop) + 'px' : '0px'); if (on && kb) { root.setProperty('--kb', kb + 'px'); reveal(); }
  // Put away with the phone's own key: the field keeps the focus, and nothing else would tell that the typing is over.
  if (kbUp && !kb) { if (inForm()) document.activeElement.blur(); typingOff(); } kbUp = !!kb;
}
/** Scrolls the middle of the sheet just enough for the field to be seen above the keyboard. */
function reveal() {
  const a = document.activeElement, bd = a?.closest?.('.bd'), sheet = $('.sh'); if (!bd) return; const r = a.getBoundingClientRect(), b = bd.getBoundingClientRect(), ft = sheet.classList.contains('calm') ? 0 : $('.in:not(.old) .ft', sheet).offsetHeight;
  const low = Math.min(b.bottom, innerHeight + (window.visualViewport?.offsetTop || 0) - (parseFloat(root.getPropertyValue('--kb')) || 0) - ft) - 16;
  if (r.bottom > low) bd.scrollBy({ top: r.bottom - low, behavior: still.matches ? 'auto' : 'smooth' }); else if (r.top < b.top + 8) bd.scrollBy({ top: r.top - b.top - 8, behavior: 'auto' });
}
function typingOn() {
  const el = $('.sh'); if (!el || !thumb.matches) return; if (!el.classList.contains('typing')) { root.setProperty('--kb', (kbNow() || kbWas || Math.round(innerHeight * .4)) + 'px'); el.classList.add('typing'); } reveal();
  // A keyboard of its own is connected: nothing comes up, and everything stays usable.
  clearTimeout(kbLate); kbLate = setTimeout(() => { if (!kbNow()) typingOff(); }, 900);
}
function typingOff() {
  clearTimeout(kbLate); root.setProperty('--kb', '0px'); root.setProperty('--pan', '0px'); $('.sh')?.classList.remove('typing');
}
window.visualViewport?.addEventListener('resize', fit); window.visualViewport?.addEventListener('scroll', fit);
document.addEventListener('focusin', () => { if (inForm() && document.activeElement.type !== 'date') typingOn(); });
/* The phone moves the page to a field that is touched. Given the focus here instead, it does not. */
let press = null;
$('#sheet').addEventListener('touchstart', (e) => { const t = e.touches[0]; press = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
$('#sheet').addEventListener('touchend', (e) => {
  const t = e.changedTouches[0], p = press; press = null; if (!p || !e.cancelable || block || Math.hypot(t.clientX - p.x, t.clientY - p.y) > 8) return;
  const f = e.target.closest?.('.sh textarea, .sh input:not(.hx), .sh label.fr'), el = f?.tagName === 'LABEL' ? $('input', f) : f; if (!el || el.type === 'date' || el === document.activeElement) return;
  e.preventDefault(); el.focus({ preventScroll: true }); try { el.setSelectionRange(el.value.length, el.value.length); } catch { /* not a text field */ }
}, { passive: false });
// Names are one line in a field that may grow; the return key is done.
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('textarea.one')) { e.preventDefault(); e.target.blur(); } });
// Only here, and late on purpose: a tap on a button moves focus first, and the button must not move from under the finger.
document.addEventListener('focusout', () => setTimeout(() => { if (!inForm()) typingOff(); }, 120));

/* ---------- start, called by the last file ---------- */
function disconnect(why) {
  const url = why && conn ? conn.url : ''; if (why) stash(); else { Q = []; refused = []; drafts = {}; } front = stuck = null; conn = S = T = null; edits++; clearTimeout(again); clearTimeout(saving); busy = ''; offline = ''; syncing = priceFail = false; tries = {}; undo = null; $('#to')?.remove(); Object.keys(older).forEach((m) => delete older[m]); ui.sheet = ''; [...$('#app').children].forEach((x) => x.remove()); shown = ''; ui.tab = 'home'; F = { kind: 'setup', url: url === '/api' ? '' : url, token: '', err: why || '' };
  try { Object.keys(localStorage).filter((k) => k.startsWith('dt.') && k !== 'dt.pic' && !(why && /^dt\.(queue|refused|drafts)$/.test(k))).forEach((k) => localStorage.removeItem(k)); } catch { /* nothing stored */ }
}
/** The phone may end an app that was put aside. It comes back where it was, with a form that was being filled in. */
const DRAFT = { recjob: 'job', recproj: 'proj', recmoney: 'money', dime: 'dime', lap: 'lap', pay: 'pay' };
function keepView() {
  if (!S || !conn) return; if (F?.kind === 'set' && ui.sheet === 'settings') ownNameNow(F); const sheet = ({ close: 'recjob', rest: 'pay', join: 'recproj' })[ui.sheet] || ui.sheet, form = F && DRAFT[sheet] === F.kind;
  store.set('seen', Date.now()); store.set('view', { t: Date.now(), tab: ui.tab, y: at(), ...(form ? { sheet, F } : {}) });
}
/** Gives how far the page was scrolled. What is stored is taken away first, so that something wrong in it can spoil only one opening. */
function lastView() {
  const w = store.get('view'); store.set('view', null); if (!w || !PAGES[w.tab]) return 0; const old = Date.now() - w.t, soon = old < 18e5; if (soon) ui.tab = w.tab;
  if (w.F && DRAFT[w.sheet] === w.F.kind && old < 12 * 36e5) { F = w.F; ui.sheet = w.sheet; whole1(F); ui.tab = w.tab; try { SH[ui.sheet](); } catch { F = null; ui.sheet = ''; } }
  return soon ? w.y || 0 : 0;
}
function start() {
  if (!conn) F = { kind: 'setup', url: '', token: '', err: '' };
  // Last saved data first, so the page is there before the network answers.
  try { const raw = conn && store.get('raw'); if (raw) restore(raw); else { S = conn && store.get('state'); if (S) derive(); } } catch { S = T = null; }
  const y = S ? lastView() : 0; draw(); if (y) live().scrollTop = y; sync();
  // After a night put aside "today" is another day, also before Google has answered.
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (T && S && S.today !== bkk().slice(0, 10)) { S = null; take(here({ action: 'snapshot' }).state); draw(); } if (!ui.sheet) sync(); });
  if (conn) navigator.storage?.persist?.().catch(() => {}); // asks the phone not to clear what is kept here
  addEventListener('online', () => sync());
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (T) { clearTimeout(saving); store.set('raw', T); } keepView(); } });
  addEventListener('pagehide', keepView);
  setInterval(() => { if (!document.hidden && !ui.sheet && S && !offline && S.today !== bkk().slice(0, 10)) sync(); }, 60e3); // a new day began with the app open
  if ('serviceWorker' in navigator && !local) {
    const sw = navigator.serviceWorker, first = !sw.controller; let next = false;
    sw.register('sw.js').then((r) => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {}); // without it the app still works online
    // A new version is in place: used at once right after opening, otherwise the next time the app is put away.
    sw.addEventListener('controllerchange', () => { if (first) return; if (performance.now() < 8e3 && !ui.sheet) { keepView(); location.reload(); } else next = true; });
    document.addEventListener('visibilitychange', () => { if (document.hidden && next && !ui.sheet) location.reload(); });
  }
}
