'use strict';
/* งาน and รับจ่าย. Recording is by tapping: every value is on screen before it is saved, and can be changed later. */
const EM = { 'อาหาร': ['🍜', '#fdeedd', '#f0923e'], 'เดินทาง': ['🚕', '#fdf3cf', '#e3b325'], 'อุปกรณ์/ซอฟต์แวร์': ['💻', '#e6ecfb', '#5b8def'], 'ที่อยู่/บิล': ['🧾', '#e8f3ea', '#59b56a'], 'ช้อปปิ้ง': ['🛍️', '#fbe4f1', '#e36bab'], 'บันเทิง': ['🍿', '#fde6e2', '#ea6a55'], 'อื่นๆ': ['📦', '#eef1f7', '#8f9ab0'], 'ลงทุน': ['📈', '#e2f4ea'], 'ย้ายเงินตัวเอง': ['🔁', '#e8edf7'], 'รายรับ': ['💰', '#e2f4ea'], 'ค่างาน': ['💼', '#e2f4ea'] };
const CATS = { out: ['อาหาร', 'เดินทาง', 'อุปกรณ์/ซอฟต์แวร์', 'ที่อยู่/บิล', 'ช้อปปิ้ง', 'บันเทิง', 'ลงทุน', 'ย้ายเงินตัวเอง', 'อื่นๆ'], in: ['รายรับ', 'ค่างาน', 'ย้ายเงินตัวเอง', 'ลงทุน'] };
const SHORT = { 'อุปกรณ์/ซอฟต์แวร์': 'อุปกรณ์', 'ย้ายเงินตัวเอง': 'ย้ายเงิน' };
const em = ([e, h]) => `<span class="em" style="--h:${h}">${e}</span>`, emC = (c) => em(EM[c] || EM['อื่นๆ']);
const TY = [['ตัดต่อ', '✂️'], ['ถ่ายงาน', '📷'], ['ทำซับ', '💬'], ['ถ่าย MV', '🎬'], ['ทำกราฟิก', '🎨']];
const emJ = (t) => em(/แต่ง/.test(t) ? ['💍', '#fbe4f1'] : /MV/i.test(t) ? ['🎬', '#e6ecfb'] : /ซับ/.test(t) ? ['💬', '#e2f4ea'] : /กราฟิก/.test(t) ? ['🎨', '#fdf3cf'] : /ตัด|วิดีโอ/.test(t) ? ['✂️', '#fde6e2'] : /ถ่าย/.test(t) ? ['📷', '#e8edf7'] : ['💼', '#eef1f7']);
const when = (d) => (d.slice(0, 10) === S.today ? 'วันนี้' : d.slice(0, 10) === add(S.today, -1) ? 'เมื่อวาน' : wdm(d));

/* ---------- jobs ---------- */
const by = (state) => S.jobs.filter((j) => j.state === state), findJ = (id) => S.jobs.find((j) => j.id === id);
const owed = () => by('unpaid').sort((a, b) => b.age - a.age), todo = () => by('todo').sort((a, b) => (a.date < b.date ? -1 : 1));
const paidOn = (j) => j.paidAt || j.date, paid = () => by('paid').sort((a, b) => (paidOn(a) < paidOn(b) ? 1 : -1));
const price = (j) => (j.amount ? cur(j.amount) : '<span class="ask">ใส่ราคา</span>');
const from = (j) => ({ calendar: 'จากปฏิทิน', mail: 'จากอีเมล' }[j.source] || ''), forWho = (j) => (j.client && !j.title.includes(j.client) ? j.client : '');
const jr = (j, sub, a = 'job:' + j.id) => `<button class="r" ${/^yes/.test(a) ? `data-w ${busy ? 'disabled' : ''}` : ''} data-a="${esc(a)}">${emJ(j.title)}<span><b>${esc(j.title)}</b><small>${[esc(forWho(j)), sub, from(j)].filter(Boolean).join(' ')}</small></span><b>${busy === a ? 'กำลังบันทึก' : price(j)}</b></button>`;
const waitText = (j) => `<span class="${j.age > 30 ? 'dn' : ''}">${j.age > 0 ? `รอมา ${j.age} วัน` : 'เสร็จวันนี้'}</span>`;
const dueText = (j) => { const n = days(j.date, S.today); return n < 0 ? `<span class="dn">เลยวันมา ${-n} วัน</span>` : when(j.date) + (n ? ` อีก ${n} วัน` : ''); };
const isWork = (x) => x.source === 'line' || x.source === 'quote', waiting = () => S.inbox.filter(isWork), unread = () => S.inbox.filter((x) => !isWork(x) && !x.skip), passed = () => S.inbox.filter((x) => x.skip);

/** A question for the owner. "Yes" is tinted and "no" is plain: solid blue is only for the page's own main button. */
const qa = (key, title, side, body, no, yes) => `<div class="qa" data-key="${esc(key)}"><header><b>${title}</b><span>${side}</span></header>${body}<div class="bs">${no}${yes}</div></div>`;
/** Money that came in and may belong to a job. */
function matchCard(m) {
  const one = m.jobs.length === 1, j = m.jobs[0];
  // A job closed by hand already has its income written down; the bank's row then takes its place.
  const ask = !one ? 'เป็นค่างานไหน แตะงานที่ใช่' : j.closed ? 'น่าจะเป็นเงินที่จดไว้ตอนปิดงานนี้' : j.withheld ? 'น่าจะเป็นค่างานนี้ที่หัก ณ ที่จ่าย 3%' : 'น่าจะเป็นค่างานนี้';
  const sub = (x) => (x.closed ? `จดไว้แล้ว ${whole(x.closed)}` : '');
  return qa('m-' + m.moneyId, `เงินเข้า ${whole(m.amount)}`, when(m.at), `<p>${m.who ? esc(m.who) + ' ' : ''}${ask}</p><div class="in1">${m.jobs.map((x) => jr(findJ(x.id) || { ...x, source: '' }, sub(x), one ? 'job:' + x.id : `yes:${m.moneyId}:${x.id}`)).join('')}</div>`,
    wb('bt no', 'no:' + m.moneyId, one ? 'ไม่ใช่' : 'ไม่ใช่ทั้งหมด'), one ? wb('bt', `yes:${m.moneyId}:${j.id}`, j.closed ? 'ใช่ ก้อนเดียวกัน' : 'ใช่ ปิดงาน') : '');
}
/** Text shared from LINE, or a quote that was mailed: what was found first, the text itself below. It becomes a job only after the owner opens and saves it. */
const lineCard = (x) => {
  const q = x.source === 'quote', f = x.found || {}, facts = [f.client, f.date ? dm(f.date) : ''].filter(Boolean).map(esc).join(' ');
  return qa('i-' + x.id, esc(f.title || 'ข้อความงานจาก LINE'), f.amount ? whole(f.amount) : when(x.at), `${facts ? `<p>${facts}</p>` : ''}<p class="${q ? '' : 'cut'}">${q ? 'ใบเสนอราคาที่ส่งไป ลูกค้ายังไม่ยืนยัน จึงยังไม่นับเป็นงาน' : esc(x.text)}</p>`,
    wb('bt no', 'drop:' + x.id, q ? 'ไม่ได้งานนี้' : 'ไม่ใช่งาน'), `<button class="bt" data-a="open:${esc(x.id)}">${q ? 'ได้งานแล้ว' : 'เปิดเป็นงาน'}</button>`);
};
const asks = () => [...S.matches.map((m) => () => matchCard(m)), ...waiting().map((x) => () => lineCard(x))];
/** Only the first question is open. The others wait behind it, and the edge below says how many. */
function askList() {
  const L = asks(), n = L.length; if (!n) return '';
  return `<div class="qs">${(ui.allAsk ? L : L.slice(0, 1)).map((f) => f()).join('')}${n > 1 ? `<button class="more ${ui.allAsk ? 'up1' : 'back'}" data-a="allask:1" data-key="allask">${ui.allAsk ? 'ย่อ' : `รอคุณอีก ${n - 1} เรื่อง`}${IC.down}</button>` : ''}</div>`;
}

const CAP = 8;
/** The client being looked at, for waiting, coming and paid jobs alike. */
const picked = () => (S.jobs.some((j) => j.client === ui.who) ? ui.who : ''), mine = (l) => { const p = picked(); return p ? l.filter((j) => j.client === p) : l; };
function paidList() {
  const every = paid(), pick = picked(), L = mine(every), some = ui.allPaid || pick ? L : L.slice(0, CAP), year = S.today.slice(0, 4);
  if (!L.length) return '';
  const months = [...new Set(some.map((j) => paidOn(j).slice(0, 7)))];
  return sec('paid', 'ได้เงินแล้ว', `<span>${pick ? 'รวม ' + whole(total(L)) : 'ปีนี้ ' + whole(total(L.filter((j) => paidOn(j).startsWith(year))))}</span>`) + `<div>${months.map((m) => { const all = L.filter((j) => paidOn(j).startsWith(m)); return `<p class="dy two"><span>${monthName(m)}</span><span>${all.length} งาน ${whole(total(all))}</span></p><div class="ls">${some.filter((j) => paidOn(j).startsWith(m)).map((j) => jr(j, wdm(paidOn(j)))).join('')}</div>`; }).join('')}${L.length > some.length ? `<button class="more" data-a="allpaid:1">ดูทั้งหมด ${L.length} งาน${IC.down}</button>` : ''}</div>`;
}
V.jobs = () => {
  const O = owed(), T = todo(), none = O.filter((j) => !j.amount).length, who = clients(), pick = picked(), o = mine(O), t = mine(T);
  const sub = [O.length ? `${O.length} งาน` : 'ไม่มีงานค้างเงิน', O.length && O[0].age > 0 ? `รอนานสุด ${O[0].age} วัน` : '', none ? `ยังไม่ใส่ราคา ${none} งาน` : ''].filter(Boolean).join(' ');
  return `${hd()}<section class="card"><div id="hero" class="${S.jobs.length ? '' : 'em0'}">${S.jobs.length ? `<p>ลูกค้ายังไม่จ่าย</p><strong class="k" data-v="${total(O)}">${cur(total(O))}</strong><p>${sub}</p>` : '<strong class="k">ยังไม่มีงาน</strong><p>งานที่ทำแล้วรอเงิน และงานที่จะถึง จะอยู่ตรงนี้</p>'}</div><button class="go" data-a="newjob:1">จดงาน</button></section>
  ${askList()}
  ${who.length > 1 ? `<div class="cs wh" data-k="who">${chip(!pick, 'who:', 'ทุกคน')}${who.map((c) => chip(c === pick, 'who:' + c, esc(c))).join('')}</div>` : ''}
  ${o.length ? sec('owed', 'รอเงินอยู่', pick ? `<span>${whole(total(o))}</span>` : '') + `<div class="ls">${o.map((j) => jr(j, waitText(j))).join('')}</div>` : pick ? `<p class="nt">${esc(pick)} ไม่มีงานค้างเงิน</p>` : ''}
  ${t.length ? sec('todo', 'งานที่จะถึง', `<span>${whole(total(t))}</span>`) + `<div class="ls">${t.map((j) => jr(j, dueText(j))).join('')}</div>` : ''}
  ${paidList()}`;
};
SH.job = () => {
  const j = findJ(ui.id); if (!j) return null;
  const done = j.state !== 'todo', st = (ok, t, s) => `<div class="st ${ok ? '' : 'o'}"><i>${ok ? IC.check : ''}</i><span>${t}</span><span>${s}</span></div>`;
  return { title: j.title, left: `<button class="lk" data-a="editjob:${esc(j.id)}">แก้ไข</button>`,
    body: `<div class="sm"><strong>${j.amount ? exact(j.amount) : `<button class="ask" data-a="editjob:${esc(j.id)}">ใส่ราคา</button>`}</strong>${j.title.length > 24 ? `<p>${esc(j.title)}</p>` : from(j) ? `<p>${from(j)}</p>` : ''}</div><div class="box">${st(true, 'รับงาน', esc(j.client))}${st(done, 'ทำเสร็จ', done ? dm(j.date) : dueText(j))}${st(j.paid, 'ได้เงิน', j.paid ? dm(paidOn(j)) + (j.got && j.got !== j.amount ? ' ได้จริง ' + baht(j.got) : '') : done ? waitText(j) : '')}</div>${j.note ? `<p class="src">${esc(j.note)}</p>` : ''}`,
    foot: `<div class="bs">${j.paid ? `<button class="bt" data-a="again:${esc(j.id)}">จดงานแบบนี้อีก</button>` : done ? `<button class="bt" data-a="chase:${esc(j.id)}">ทวงทาง LINE</button><button class="bt a" data-a="paid:${esc(j.id)}">ได้เงินแล้ว</button>` : wb('bt a', 'done:' + j.id, 'ทำเสร็จแล้ว')}</div>` };
};
/** Income that is already on record and may be this job's: the whole price or 3% less, not older than 45 days before the job. The client's own name first. */
const payments = (price, date, client) => S.free.filter((m) => price > 0 && (Math.abs(price - m.amount) <= .5 || Math.abs(price * .97 - m.amount) <= 1) && days(m.at, date) > -45 && days(m.at, S.today) <= 0)
  .sort((a, b) => !!client && (String(b.who).includes(client) - String(a.who).includes(client)) || (a.at < b.at ? 1 : -1));
/** One question when a job is closed, from the job itself or from its form. */
SH.close = () => {
  const form = F.kind === 'job', j = form ? { title: F.name.trim(), client: F.client.trim(), amount: +F.amt, date: F.date } : findJ(F.id); if (!j || (!form && j.paid)) return null;
  const L = payments(j.amount, j.date, j.client), tax = Math.round(j.amount * 97) / 100;
  const row = (k, name, why, n) => `<button class="r" data-w ${busy ? 'disabled' : ''} data-a="${esc(k)}"><span><b>${name}</b><small>${why}</small></span><b>${busy === k ? 'กำลังบันทึก' : exact(n)}</b></button>`;
  return { title: 'ได้เงินเท่าไหร่', left: `<button class="lk" data-a="${form ? 'backform:1' : 'job:' + esc(j.id)}">กลับ</button>`,
    body: `<p class="q2">${esc(j.title)}</p>${L.length ? `<h3>เงินที่เข้ามาแล้ว</h3><div class="box tr">${L.map((m) => row('got:' + m.id, esc(m.who || 'เงินเข้า'), when(m.at) + yearOf(m.at) + (Math.abs(j.amount - m.amount) > .5 ? ' หัก ณ ที่จ่าย 3%' : ''), m.amount)).join('')}</div><h3>ไม่มีก้อนที่ใช่ จดรายรับใหม่</h3>` : ''}
    <div class="box tr">${row('got:full', 'เต็มจำนวน', 'ได้ครบตามราคา', j.amount)}${row('got:tax', 'หัก ณ ที่จ่าย 3%', 'ลูกค้าหักไว้ ' + baht(Math.round((j.amount - tax) * 100) / 100), tax)}</div>`,
    foot: errLine() };
};
const copyChase = (id) => { const bad = () => say('คัดลอกไม่ได้ ลองกดอีกครั้ง'), ok = () => say('คัดลอกแล้ว วางใน LINE ได้เลย'), text = chaseText(findJ(id)), old = () => { const t = document.createElement('textarea'); t.value = text; $('.sh').append(t); t.select(); const did = document.execCommand('copy'); t.remove(); did ? ok() : bad(); }, c = navigator.clipboard; c ? c.writeText(text).then(ok, old) : old(); };
const chaseText = (j) => `สวัสดีครับ ขออนุญาตติดตามค่างาน "${j.title}"${j.amount ? ` ยอด ${baht(j.amount)}` : ''} ครับ ถ้าโอนแล้วรบกวนส่งสลิปให้ด้วยนะครับ ขอบคุณครับ`;

/* ---------- money ---------- */
const nameKey = (x) => (x.source === 'job' ? 'note' : x.who || !x.note ? 'who' : 'note'), nameOf = (x) => x[nameKey(x)] || (x.direction === 'in' ? 'เงินเข้า' : x.category);
const monthNow = () => S.today.slice(0, 7), monthOn = () => ui.mm || monthNow();
/** Moving money between own accounts is not income or spending; investing is shown on its own. */
const flow = (x) => (x.category === 'ย้ายเงินตัวเอง' ? 0 : x.direction === 'in' ? x.amount : -x.amount);
function sums(M) {
  const o = { i: 0, o: 0, inv: 0, left: 0 }, cats = {};
  M.forEach((x) => { const v = flow(x); o.left += v; if (!v) return; if (x.category === 'ลงทุน') o.inv -= v; else if (v > 0) o.i += v; else { o.o -= v; cats[x.category] = (cats[x.category] || 0) - v; } });
  // Whole baht on this page. What is left comes from the rounded amounts, so the sum on the screen always works out.
  ['i', 'o', 'inv'].forEach((k) => { o[k] = Math.round(o[k]); }); o.left = o.i - o.o - o.inv;
  return { ...o, cats: Object.entries(cats).sort((a, b) => b[1] - a[1]) };
}
/* Tones of the header, because the colours of the categories below mean something else. Green is what stays. */
const C3 = { o: '#2c65c6', inv: '#9dbcee', left: '#59c463' };
/** Where the month's income went: one bar, and the same three amounts under it. */
function split(c) {
  if (c.i <= 0) return '';
  const over = c.left < 0, back = c.inv < 0, all = over ? c.o + Math.max(0, c.inv) : c.i + (back ? -c.inv : 0);
  const part = (v, k) => (v > 0 ? `<i style="flex-grow:${(v / all).toFixed(4)};background:${C3[k]}"></i>` : ''), col = (k, name, n) => `<div><span><i style="background:${k}"></i>${name}</span><b>${whole(n)}</b></div>`;
  return `<div class="spl"><div class="pts">${part(c.o, 'o')}${part(c.inv, 'inv')}${over ? `<u style="left:${(c.i + (back ? -c.inv : 0)) / all * 100}%"></u>` : part(c.left, 'left')}</div><div class="cols">${col(C3.o, 'ใช้', c.o)}${col(back ? '#c4ccdb' : C3.inv, back ? 'ถอนลงทุน' : 'ลงทุน', Math.abs(c.inv))}${over ? col('var(--dn)', 'เกินรายรับ', -c.left) : col(C3.left, 'เหลือ', c.left)}</div></div>`;
}
/** Months older than the server sends each time are fetched when opened, and again after anything changed. */
const older = {}, moneyOf = (m) => (m >= S.moneyFrom ? S.money.filter((x) => x.at.startsWith(m)) : older[m]?.rows), findM = (id) => S.money.concat(...Object.values(older).map((o) => o.rows || [])).find((x) => x.id === id);
async function loadMonth(m) {
  const o = older[m]; if (m >= S.moneyFrom || (o && (o.wait || o.at === stamp))) return;
  const n = older[m] = { ...o, at: stamp, wait: true, err: false };
  try { n.rows = (await api('month', { month: m })).money; } catch { n.err = true; }
  n.wait = false; if (S && ui.tab === 'cash' && monthOn() === m) draw();
}
V.cash = () => {
  const m = monthOn(), got = moneyOf(m), M = got || [], any = S.money.length || (S.moneyFirst || m) < m || m < monthNow(), c = sums(M), ds = [...new Set(M.map((x) => x.at.slice(0, 10)))], first = S.moneyFirst || (S.money.length ? S.money[S.money.length - 1].at.slice(0, 7) : m), U = unread(), more = U.length - 3, A = passed();
  const wait = !got && (older[m]?.err ? '<p class="nt">โหลดเดือนนี้ไม่ได้</p><div class="bs pg"><button class="bt" data-a="mm:0">ลองใหม่</button></div>' : '<p class="nt">กำลังโหลด</p>');
  const row = (x) => { const n = nameOf(x), t = ['slip', 'bank', 'mail'].includes(x.source) || x.seen ? x.at.slice(11, 16) : ''; return `<button class="r" data-a="money:${esc(x.id)}">${emC(x.category)}<span><b class="one">${esc(n)}</b><small>${[n === x.category ? '' : esc(x.category), t].filter(Boolean).join(' ')}</small></span><b class="${x.direction === 'in' ? 'up' : ''}">${x.direction === 'in' ? '+' : '−'}${cur(x.amount)}</b></button>`; };
  // Without income "left" would only repeat what was spent.
  const none = c.i <= 0 && c.inv >= 0, [name, n] = none ? ['ใช้ไป', c.o] : c.left < 0 ? ['เกินรายรับ', -c.left] : ['เหลือ', c.left], shownCats = rounded(c.cats.map(([, v]) => v));
  return `${hd()}<section class="card"><div id="hero" class="${any ? '' : 'em0'}">${any ? `<div class="mn"><button data-a="mm:-1" ${m <= first ? 'disabled' : ''} aria-label="เดือนก่อนหน้า">${IC.left}</button><p data-v="${m}">${monthName(m)} ${name}</p><button data-a="mm:1" ${m >= monthNow() ? 'disabled' : ''} aria-label="เดือนถัดไป">${IC.right}</button></div><strong class="k ${!none && c.left < 0 ? 'dn' : ''}" data-v="${m}${Math.round(n)}">${wait ? '<span class="sk"></span>' : cur(n)}</strong><p>${wait ? '&nbsp;' : none ? (c.inv > 0 ? `ลงทุน ${whole(c.inv)}` : 'ยังไม่มีรายรับ') : `${c.left < 0 ? '' : 'จาก'}รายรับ ${whole(c.i)}`}</p>` : '<strong class="k">ยังไม่มีรายการ</strong><p>รายรับ รายจ่าย และยอดที่เหลือ จะอยู่ตรงนี้</p>'}</div>${wait ? '' : split(c)}<button class="go" data-a="newmoney:1">จดรายการ</button></section>
  ${U.length ? sec('unread', 'อ่านไม่ออก', `<span>${U.length} รายการ</span>`) + `<div class="ls">${(ui.allUnread ? U : U.slice(0, 3)).map((x) => `<div class="r ub" data-key="u-${esc(x.id)}"><button data-a="open:${esc(x.id)}"><span class="cut">${esc(x.text)}</span><small>${when(x.at)} ${x.source === 'dime' ? 'แตะเพื่อแก้' : 'แตะเพื่อจด'}</small></button>${wb('lk', 'drop:' + x.id, 'ไม่ใช้')}</div>`).join('')}${more > 0 && !ui.allUnread ? `<button class="more" data-a="allunread:1">ดูอีก ${more} รายการ${IC.down}</button>` : ''}</div>` : ''}
  ${A.length ? sec('aside', 'ข้ามไป', `<span>${A.length} รายการ</span>`) + `<div><p class="dy">เหมือนโฆษณา แตะเพื่อจด ลบเองหลัง 30 วัน</p><div class="ls">${A.map((x) => `<div class="r ub" data-key="a-${esc(x.id)}"><button data-a="open:${esc(x.id)}"><span class="cut">${esc(x.text)}</span><small>${when(x.at)}</small></button></div>`).join('')}</div></div>` : ''}
  ${S.codes ? `<p class="nt">ไม่ได้เก็บ ${S.codes} ข้อความที่มีรหัส ใน 30 วัน</p>` : ''}
  ${c.cats.length ? sec('cats', 'ใช้ไปกับอะไร', `<span>${whole(c.o)}</span>`) + `<div class="ls kt">${c.cats.map(([n, v], i) => `<div class="r" data-key="c-${esc(n)}">${emC(n)}<span><b>${esc(n)}</b><span class="bar"><i style="transform:translateX(${((Math.max(.02, v / c.cats[0][1]) - 1) * 100).toFixed(1)}%);background:${(EM[n] || EM['อื่นๆ'])[2] || '#8f9ab0'}"></i></span></span><b>${whole(shownCats[i])}</b></div>`).join('')}</div>` : ''}
  ${ds.length ? sec('list', 'รายการ') + `<div>${ds.map((d) => `<p class="dy">${when(d)}</p><div class="ls">${M.filter((x) => x.at.startsWith(d)).map(row).join('')}</div>`).join('')}</div>` : wait || (any ? '<p class="nt">เดือนนี้ยังไม่มีรายการ</p>' : '')}`;
};

/* ---------- the recorder ---------- */
const chip = (on, a, t) => `<button class="${on ? 'on' : ''}" aria-pressed="${!!on}" data-a="${esc(a)}"><span class="tx">${t}</span></button>`;
const cs = (k, L) => `<div class="cs" data-k="${k}">${L.join('')}</div>`;
/** The amount as it is being typed, so "12." and "12.5" stay readable. */
const showAmt = (o) => { if (!o.amt) return '<span class="m"><i>฿</i>0</span>'; if (o.first) return exact(+o.amt); const [a, b] = o.amt.split('.'); return `<span class="m"><i>฿</i>${nf(+a)}${b === undefined ? '' : '.' + b}</span>`; };
const pad = () => `<div class="kp">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'ลบ'].map((k) => `<button data-a="key:${k}" ${k === 'ลบ' ? 'aria-label="ลบตัวเลข"' : k === '.' ? 'aria-label="จุดทศนิยม"' : ''}>${k === 'ลบ' ? '⌫' : k}</button>`).join('')}</div>`;
/** Days to tap, plus a calendar for any other day. `key` is the form value being set. */
function strip(key, a, b, max) {
  const on = F[key], L = []; if (on < a) L.push(on); for (let x = a; x <= b; x = add(x, 1)) L.push(x); if (on > b) L.push(on);
  return cs('d' + key, L.map((x) => `<button class="dd ${x === on ? 'on' : ''} ${x === S.today ? 'td' : ''}" aria-label="${full(x)}" aria-pressed="${x === on}" data-a="pickday:${key}:${x}"><small>${x === S.today ? 'วันนี้' : +x.slice(8) === 1 || x === on && (x < a || x > b) ? MON[monOf(x)] : WD[dow(x)]}</small>${+x.slice(8)}</button>`));
}
const other = (key, max) => `<label class="od">วันอื่น<input type="date" data-d="${key}" value="${F[key]}" ${max ? `max="${max}"` : ''} aria-label="เลือกวันอื่นจากปฏิทิน"></label>`;
/** The client's name inside a job name, but not a short name that is only part of another word. */
const named = (name, c) => { if (c.length > 3) return name.split(c).join('\u0001'); const e = c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return name.replace(new RegExp(`(^|\\s|ให้|ของ|กับ)${e}(?=$|\\s)`, 'g'), '$1\u0001'); };
/** Another client: the job name must not keep the old one. */
function setClient(c) {
  if (F.own && F.client && !F.tpl) { const t = named(F.name, F.client); if (t !== F.name) F.tpl = t; }
  F.client = c; rename();
}
const rename = () => { const c = F.client.trim(); if (F.own && F.tpl) F.name = (c ? F.tpl.split('\u0001').join(c) : F.tpl.replace(/\s*(?:ให้|ของ|กับ)?\s*\u0001/g, '')).trim(); else auto(); };
const auto = () => { if (!F.own) F.name = F.type ? F.type + (F.client ? 'ให้' + F.client : '') : F.client ? 'งานของ' + F.client : ''; };
const clients = () => [...new Set([...S.jobs].sort((a, b) => (a.date < b.date ? 1 : -1)).map((j) => j.client).filter(Boolean))];
const ready = () => (F.kind === 'job' ? !!F.name.trim() : +F.amt > 0 && !!F.cat);
const saveBar = (text) => `${errLine()}${wb('go', 'save:1', text, !ready())}`;
const delLink = () => (F.id ? wb('lk rd', 'del:1', 'ลบ') : '');

SH.recjob = () => {
  const C = clients(), hints = [...new Set(S.jobs.filter((j) => j.amount && j.id !== F.id && ((F.client && j.client === F.client) || (F.type && j.title.includes(F.type)))).map((j) => j.amount))].slice(0, 3), prices = F.offers?.length ? F.offers : hints;
  if (F.client && !F.typing && !C.includes(F.client)) C.unshift(F.client);
  const isPaid = F.st === 'paid', key = isPaid ? F.day : 'date', T = S.today;
  // The name writes itself from the client and the kind of work; the pencil is for another one.
  const name = F.naming ? `<input class="in nm" id="nm" data-f="name" aria-label="ชื่องาน" placeholder="ชื่องาน" autocomplete="off" value="${esc(F.name)}">` : `<button class="nl ${F.name ? '' : 'no'}" id="nl" data-a="naming:1" aria-label="แก้ชื่องาน"><b>${esc(F.name || 'งานใหม่')}</b>${IC.pen}</button>`;
  return { title: F.id ? 'แก้ไขงาน' : 'จดงาน', rec: true, left: delLink(),
    body: `${name}${F.text ? `<button class="src ${F.open ? 'open' : ''}" aria-expanded="${!!F.open}" data-a="srcopen:1"><span>${esc(F.text)}</span></button>` : ''}
  <span class="f">ลูกค้า</span>${F.typing ? `<input class="in" id="cl" data-f="client" aria-label="ชื่อลูกค้าใหม่" placeholder="ชื่อลูกค้าใหม่" autocomplete="off" value="${esc(F.client)}">` : ''}${cs('cl', [chip(F.typing, 'typing:1', 'คนใหม่'), ...C.map((c) => chip(!F.typing && c === F.client, 'client:' + c, esc(c)))])}
  <span class="f">ทำอะไร</span>${cs('ty', TY.map(([t, e]) => chip(t === F.type, 'type:' + t, `${e} ${t}`)))}
  <div class="f two">${isPaid ? `<span class="ds"><button class="${key === 'date' ? 'on' : ''}" aria-pressed="${key === 'date'}" data-a="which:date">วันทำงาน ${dm(F.date)}</button><button class="${key === 'paidAt' ? 'on' : ''}" aria-pressed="${key === 'paidAt'}" data-a="which:paidAt">ได้เงิน ${dm(F.paidAt)}</button></span>` : `<span>วันทำงาน ${wdm(F.date)}</span>`}${other(key, key === 'paidAt' ? T : '')}</div>${key === 'paidAt' ? strip('paidAt', add(T, -30), T) : strip('date', add(T, -14), add(T, 45))}
  <div class="sg st3">${[['todo', 'ยังไม่ได้ทำ'], ['owed', 'เสร็จ รอเงิน'], ['paid', 'ได้เงินแล้ว']].map(([k, n]) => `<button class="${F.st === k ? 'on' : ''}" aria-pressed="${F.st === k}" data-a="st:${k}">${n}</button>`).join('')}</div>`,
    foot: `<div class="am"><strong class="${F.amt ? '' : 'no'}">${showAmt(F)}</strong>${prices.length ? cs('hint', prices.map((n) => `<button data-a="amt:${n}">${baht(n)}</button>`)) : ''}</div>${pad()}${saveBar('บันทึกงาน')}` };
};
SH.recmoney = () => {
  const seen = {}, R = F.id || F.dir === 'in' ? [] : S.money.filter((x) => x.direction === 'out' && !S.noSpend.includes(x.category) && (x.who || x.note) && !seen[nameOf(x)] && (seen[nameOf(x)] = 1)).slice(0, 6);
  const L = CATS[F.dir].includes(F.cat) || !F.cat ? CATS[F.dir] : [F.cat, ...CATS[F.dir]], T = S.today;
  return { title: F.id ? 'แก้ไขรายการ' : 'จดรายการ', rec: true, left: delLink(),
    body: `${F.text ? `<button class="src ${F.open ? 'open' : ''}" aria-expanded="${!!F.open}" data-a="srcopen:1"><span>${esc(F.text)}</span></button>` : ''}${F.offers?.length ? `<div class="of"><span>ยอดจากข้อความ</span>${cs('offer', F.offers.map((n) => chip(+F.amt === n, 'amt:' + n, exact(n))))}</div>` : ''}<div class="sg">${[['out', 'รายจ่าย'], ['in', 'รายรับ']].map(([k, n]) => `<button class="${F.dir === k ? 'on' : ''}" aria-pressed="${F.dir === k}" data-a="dir:${k}">${n}</button>`).join('')}</div>
  ${R.length && !F.text ? `<span class="f">เคยจ่าย</span>${cs('rec', R.map((x) => `<button data-a="like:${esc(x.id)}"><span class="tx">${esc(nameOf(x))}</span> ${baht(x.amount)}</button>`))}` : ''}
  <div class="ct" role="group" aria-label="หมวด">${L.map((n) => `<button class="${F.cat === n ? 'on' : ''}" aria-pressed="${F.cat === n}" data-a="cat:${esc(n)}"><span>${(EM[n] || EM['อื่นๆ'])[0]}</span>${esc(SHORT[n] || n)}</button>`).join('')}</div>
  <div class="f two"><span>วันที่ ${wdm(F.date)}</span>${other('date', T)}</div>${strip('date', add(T, -30), T)}`,
    foot: `<div class="am"><strong class="${F.amt ? '' : 'no'}">${showAmt(F)}</strong><input class="in" id="nm" data-f="name" aria-label="ชื่อรายการ" placeholder="${F.amt.length > 7 ? 'ชื่อ' : 'ชื่อ ไม่ใส่ก็ได้'}" autocomplete="off" value="${esc(F.name)}"></div>${pad()}${saveBar('บันทึก')}` };
};

const today = () => bkk().slice(0, 10);
const blankJob = (v) => ({ kind: 'job', nid: newId(), name: '', own: false, client: '', type: '', date: today(), paidAt: today(), day: 'date', st: 'owed', stOwn: false, amt: '', first: true, note: '', err: '', dated() { if (this.day === 'date' && !this.stOwn) this.st = this.date > S.today ? 'todo' : 'owed'; }, ...v });
const typeIn = (t) => (TY.find(([x]) => t.startsWith(x)) || [''])[0];
const fromJob = (j) => blankJob({ name: j.title, own: true, client: j.client, type: typeIn(j.title), amt: j.amount ? String(j.amount) : '' });
const blankMoney = (v) => ({ kind: 'money', nid: newId(), dir: 'out', cat: '', name: '', date: today(), amt: '', first: true, err: '', ...v });
typed.job = (k) => { if (k === 'name') { F.own = !!F.name.trim(); F.tpl = ''; } else rename(); draw(); };

/** Only what was changed is sent, so values the form does not show stay as they are. */
function saveJob(got = {}, key) {
  const f = F, v = { title: f.name.trim(), client: f.client.trim(), amount: +f.amt || 0, date: f.date }, state = { done: f.st !== 'todo', paid: f.st === 'paid' };
  if (!f.id) return submit('jobAdd', { ...v, ...state, id: f.nid, note: f.note, inboxId: f.inboxId, ...(state.paid ? { paidAt: f.paidAt } : {}), ...got }, 45e3, key);
  const o = f.old, out = {}; Object.keys(v).forEach((k) => { if (v[k] !== o[k]) out[k] = v[k]; });
  if (f.st !== f.oldSt) Object.assign(out, state);
  if (state.paid && (f.st !== f.oldSt || f.paidAt !== paidOn(o))) Object.assign(out, { paid: true, paidAt: f.paidAt });
  return Object.keys(out).length ? submit('jobSave', { ...out, ...got, id: f.id }, 45e3, key) : null;
}
function saveMoney() {
  const f = F, v = { direction: f.dir, category: f.cat, amount: +f.amt, date: f.date }, name = f.name.trim();
  if (!f.id) return submit('moneyAdd', { ...v, id: f.nid, who: name, inboxId: f.inboxId });
  const o = { ...f.old, date: f.old.at.slice(0, 10) }, out = {}, k = nameKey(f.old); Object.keys(v).forEach((q) => { if (v[q] !== o[q]) out[q] = v[q]; });
  if (name !== o[k]) out[k] = name;
  return Object.keys(out).length ? submit('moneySave', { ...out, id: f.id }) : null;
}

Object.assign(act, {
  job: (v) => { ui.sheet = 'job'; ui.id = v; }, who: (v) => { ui.who = v; }, allpaid: () => { ui.allPaid = true; }, allunread: () => { ui.allUnread = true; },
  allask: () => { ui.allAsk = !ui.allAsk; }, srcopen: () => { F.open = !F.open; }, naming: () => { F.naming = true; ui.focus = '#nm'; },
  yes: (v) => { const [moneyId, jobId] = v.split(':'); tap('yes:' + v, 'match', { moneyId, jobId }, 'got'); }, no: (v) => { tap('no:' + v, 'match', { moneyId: v, jobId: '' }); },
  paid: (id) => { if (!findJ(id).amount) { act.editjob(id); act.st('paid'); return; } F = { kind: 'close', scope: 'close:' + id, id, err: '' }; ui.sheet = 'close'; },
  backform: () => { ui.sheet = 'recjob'; F.err = ''; },
  got: async (v) => {
    const f = F, key = 'got:' + v, j = f.kind === 'close' ? findJ(f.id) : { amount: +f.amt }, got = v === 'full' ? { income: j.amount } : v === 'tax' ? { income: Math.round(j.amount * 97) / 100 } : { moneyId: v };
    const r = await (f.kind === 'close' ? submit('jobSave', { id: f.id, paid: true, done: true, ...got }, 45e3, key) : saveJob(got, key));
    if (!r) return; ui.tab = 'jobs'; say(r.message, r.undo, 'got'); draw();
  }, done: (id) => { tap('done:' + id, 'jobSave', { id, done: true }); }, drop: (id) => { tap('drop:' + id, 'remove', { table: 'inbox', ids: [id] }); },
  chase: (id) => { if (navigator.share) { navigator.share({ text: chaseText(findJ(id)) }).catch((e) => { if (e.name !== 'AbortError') copyChase(id); }); return; } copyChase(id); },
  newjob: () => { F = blankJob(); ui.sheet = 'recjob'; }, again: (id) => { F = fromJob(findJ(id)); ui.sheet = 'recjob'; },
  editjob: (id) => { const j = findJ(id), st = { todo: 'todo', unpaid: 'owed', paid: 'paid' }[j.state]; F = { ...fromJob(j), id, old: j, oldSt: st, st, stOwn: true, date: j.date, paidAt: j.paid ? paidOn(j) : today(), day: j.paid ? 'paidAt' : 'date' }; ui.sheet = 'recjob'; },
  newmoney: () => { F = blankMoney(); ui.sheet = 'recmoney'; },
  money: (id) => { const x = findM(id); F = blankMoney({ id, old: x, dir: x.direction, cat: x.category, name: x[nameKey(x)], date: x.at.slice(0, 10), amt: String(x.amount) }); ui.sheet = 'recmoney'; },
  /** A waiting text opens the form it belongs to, with the text on screen. */
  open: (id) => {
    const x = S.inbox.find((r) => r.id === id), f = x.found;
    if (f) { F = blankJob({ inboxId: id, text: x.text, note: x.text, name: f.title, own: !!f.title, client: f.client, type: typeIn(f.title), amt: f.amount ? String(f.amount) : '', offers: f.offers, date: f.date || today(), stOwn: !!f.state }); if (f.state) F.st = f.state; else F.dated(); ui.sheet = 'recjob'; }
    else if (x.source === 'dime' || /Executed Price|NAV|Transaction History/i.test(x.text)) act.dime(x.text, id);
    else { F = blankMoney({ inboxId: id, text: x.text, offers: x.amounts || [], amt: x.amount ? String(x.amount) : '', ...(x.dir === 'in' ? { dir: 'in', cat: 'รายรับ' } : {}), date: x.at.slice(0, 10) }); ui.sheet = 'recmoney'; }
  },
  client: (v) => { setClient(!F.typing && F.client === v ? '' : v); F.typing = false; }, typing: () => { if (!F.typing) { F.typing = true; setClient(''); } ui.focus = '#cl'; }, type: (v) => { F.type = F.type === v ? '' : v; auto(); },
  pickday: (v) => { const [k, d] = v.split(':'); F[k] = d; F.dated?.(); }, which: (v) => { F.day = v; }, st: (v) => { F.st = v; F.stOwn = true; F.day = v === 'paid' ? 'paidAt' : 'date'; },
  dir: (v) => { if (F.dir === v) return; F.dir = v; F.cat = F.old && F.old.direction === v ? F.old.category : v === 'in' ? 'รายรับ' : ''; }, cat: (v) => { F.cat = v; },
  like: (id) => { const x = S.money.find((m) => m.id === id); Object.assign(F, { name: nameOf(x), cat: x.category, amt: String(x.amount), first: true }); }, amt: (v) => { F.amt = v; F.first = true; },
  key: (k) => {
    const o = F.kind === 'round' ? F.rows[F.sel] : F;
    const no = () => { ui.shake = F.kind === 'round' ? '.r.on .n' : '.am strong'; };
    if (k === 'ลบ') { if (!o.amt) no(); o.amt = o.amt.slice(0, -1); o.first = false; return; }
    const b = o.first ? '' : o.amt, n = k === '.' ? (b.includes('.') ? b : (b || '0') + '.') : (b === '0' ? '' : b) + k; o.first = false;
    if (/^\d{0,8}(\.\d{0,2})?$/.test(n) && n !== b) o.amt = n; else no();
  },
  save: async () => {
    const f = F;
    if (f.kind === 'round') return nextRound(f, submit('planBuy', { month: f.month, ...(f.sent ? { date: f.date } : {}), rows: f.rows.map((r) => ({ symbol: r.symbol, amount: +r.amt || 0 })) }, 240e3));
    if (f.kind === 'set') return saveSettings(); if (f.kind === 'plan') return savePlan();
    if (f.kind === 'dime') return saveDime();
    // Money that fits is already on record: ask, so that it is not counted twice.
    // That is also when a price is added later to a job closed without one.
    if (f.kind === 'job' && f.st === 'paid' && (f.oldSt !== 'paid' || (!f.old.amount && !f.old.got)) && payments(+f.amt, f.date).length) { ui.sheet = 'close'; return; }
    const work = f.kind === 'job' ? saveJob() : saveMoney();
    if (!work) { ui.sheet = ''; return; }
    const r = await work; if (!r) return;
    ui.tab = f.kind === 'job' ? 'jobs' : 'cash'; if (f.kind === 'money' && !f.id) ui.mm = f.date.slice(0, 7);
    say(r.message, r.undo, f.kind === 'job' && f.st === 'paid' && f.oldSt !== 'paid' ? 'got' : 'ok'); draw();
  },
  del: async () => { const f = F, r = await submit('remove', { table: f.kind === 'job' ? 'jobs' : 'money', ids: [f.id] }, 45e3, 'del:1'); if (r) say('ลบแล้ว', r.undo); draw(); },
  mm: (v) => { ui.mm = shiftM(monthOn(), +v); if (older[ui.mm]?.err) delete older[ui.mm]; if (ui.mm === monthNow()) ui.mm = ''; }
});
