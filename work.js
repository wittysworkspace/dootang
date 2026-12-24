'use strict';
/* งาน and รับจ่าย. Recording is by tapping: every value is on screen before it is saved, and can be changed later. */
const EM = { 'อาหาร': ['🍜', '#fdeedd', '#f0923e'], 'เดินทาง': ['🚕', '#fdf3cf', '#e3b325'], 'อุปกรณ์/ซอฟต์แวร์': ['💻', '#e6ecfb', '#5b8def'], 'ที่อยู่/บิล': ['🧾', '#e8f3ea', '#59b56a'], 'ช้อปปิ้ง': ['🛍️', '#fbe4f1', '#e36bab'], 'บันเทิง': ['🍿', '#fde6e2', '#ea6a55'], 'โอนให้คนอื่น': ['👤', '#e9ebfb', '#7f8ad6'], 'อื่นๆ': ['📦', '#eef1f7', '#8f9ab0'], 'ลงทุน': ['📈', '#e2f4ea'], 'ย้ายเงินตัวเอง': ['🔁', '#e8edf7'], 'รายรับ': ['💰', '#e2f4ea'], 'ค่างาน': ['💼', '#e2f4ea'] };
const CATS = { out: ['อาหาร', 'เดินทาง', 'อุปกรณ์/ซอฟต์แวร์', 'ที่อยู่/บิล', 'ช้อปปิ้ง', 'บันเทิง', 'โอนให้คนอื่น', 'ลงทุน', 'ย้ายเงินตัวเอง', 'อื่นๆ'], in: ['รายรับ', 'ค่างาน', 'ย้ายเงินตัวเอง', 'ลงทุน'] };
const SHORT = { 'อุปกรณ์/ซอฟต์แวร์': 'อุปกรณ์', 'ย้ายเงินตัวเอง': 'เงินตัวเอง', 'โอนให้คนอื่น': 'ให้คนอื่น' };
/** The stored word stays; the owner reads a clearer one. */
const catN = (c) => (c === 'ย้ายเงินตัวเอง' ? 'โอนเข้าบัญชีตัวเอง' : c);
const em = ([e, h]) => `<span class="em" style="--h:${h}">${e}</span>`, emC = (c) => em(EM[c] || EM['อื่นๆ']);
/* Kinds of work, as crews call them. Older jobs have no kind stored; theirs is read from the name. */
const TY = [['ถ่ายงาน', '🎥', '#e8edf7'], ['DIT', '💾', '#e6ecfb'], ['LOADER', '🎞️', '#eee9fb'], ['Assistant Director', '📋', '#fdeedd'], ['Producer', '📞', '#e2f4ea'], ['ตัดต่อ', '✂️', '#fde6e2'], ['ถ่าย MV', '🎬', '#fbe4f1'], ['ทำซับ', '💬', '#e2f4ea'], ['กราฟิก', '🎨', '#fdf3cf']], OTHER = ['', '💼', '#eef1f7'];
const KSHORT = { 'Assistant Director': 'Asst. Dir.' };
const typeIn = (t) => (/\bDIT\b/i.test(t) ? 'DIT' : /\bloader\b/i.test(t) ? 'LOADER' : /assistant director|ผู้ช่วยผู้กำกับ/i.test(t) ? 'Assistant Director' : /producer|โปรดิวเซอร์/i.test(t) ? 'Producer' : /MV/i.test(t) ? 'ถ่าย MV' : /ซับ/.test(t) ? 'ทำซับ' : /กราฟิก/.test(t) ? 'กราฟิก' : /ตัด|วิดีโอ/.test(t) ? 'ตัดต่อ' : /ถ่าย/.test(t) ? 'ถ่ายงาน' : '');
const kindOf = (j) => j.kind || typeIn(j.title || ''), emJ = (j) => { const t = TY.find(([k]) => k === kindOf(j)) || OTHER; return em([t[1], t[2]]); };
const when = (d) => (d.slice(0, 10) === S.today ? 'วันนี้' : d.slice(0, 10) === add(S.today, -1) ? 'เมื่อวาน' : wdm(d));

/* ---------- jobs ---------- */
const by = (state) => S.jobs.filter((j) => j.state === state), findJ = (id) => S.jobs.find((j) => j.id === id);
const owed = () => by('unpaid').sort((a, b) => b.age - a.age), soon = (s) => by(s).sort((a, b) => (a.date < b.date ? -1 : 1));
const paidOn = (j) => j.paidAt || j.date, paid = () => by('paid').sort((a, b) => (paidOn(a) < paidOn(b) ? 1 : -1));
const price = (j) => (j.amount ? cur(worth(j)) : '<span class="ask">ใส่ราคา</span>');
const from = (j) => ({ calendar: 'จากปฏิทิน', mail: 'จากอีเมล' }[j.source] || ''), forWho = (j) => (j.client && !j.title.includes(j.client) ? j.client : '');
const jr = (j, sub, a = 'job:' + j.id) => `<button class="r" data-a="${esc(a)}">${emJ(j)}<span><b>${esc(j.title)}</b><small>${[esc(forWho(j)), sub, from(j)].filter(Boolean).join(' · ')}</small></span>${j.part && !j.paid && j.amount ? `<span class="rt"><b>${price(j)}</b><small>จาก\u00a0${whole(j.due)}</small></span>` : `<b>${price(j)}</b>`}</button>`;
const waitText = (j) => `<span class="${j.age > 30 ? 'dn' : ''}">${j.age > 0 ? `ค้าง\u00a0${j.age}\u00a0วัน` : 'เสร็จวันนี้'}</span>`;
const dueText = (j) => { const n = days(j.date, S.today); return n < 0 ? `<span class="dn nw">เลยกำหนด\u00a0${-n}\u00a0วัน</span>` : when(j.date) + (n ? ` อีก\u00a0${n}\u00a0วัน` : ''); };
const isWork = (x) => x.source === 'line' || x.source === 'quote', waiting = () => S.inbox.filter(isWork), unread = () => S.inbox.filter((x) => !isWork(x) && !x.skip), passed = () => S.inbox.filter((x) => x.skip);

/** A question for the owner. "Yes" is tinted and "no" is plain: solid blue is only for the page's own main button. */
const qa = (key, title, side, body, no, yes) => `<div class="qa" data-key="${esc(key)}"><header><b>${title}</b><span>${side}</span></header>${body}<div class="bs">${no}${yes}</div></div>`;
/** One of several jobs a payment may be for. The row opens the job, as everywhere; only the button beside it says yes. */
const pick1 = (m, j, sub, yes = 'yes') => `<div class="r ub pj" data-key="pk-${esc(j.id)}"><button data-a="job:${esc(j.id)}">${emJ(j)}<span><b>${esc(j.title)}</b><small>${[j.amount ? whole(worth(j)) : '', sub || esc(forWho(j)) || wdm(j.date)].filter(Boolean).join(' · ')}</small></span></button>${wb('bt', `${yes}:${m.moneyId}:${j.id}`, 'ใช่', false, 'ใช่ ค่างาน ' + j.title)}</div>`;
/** Money that came in and may belong to a job. */
function matchCard(m) {
  if (m.laps) { const p = findP(m.proj); return !p ? '' : qa('m-' + m.moneyId, `เงินเข้า ${whole(m.amount)}`, when(m.at), `<p>${m.who ? esc(m.who) + ' ' : ''}${m.closed ? `ใช้ยอดนี้แทน ${whole(m.closed)} ที่จดไว้ของ ${m.laps.length} ${wordOf(p)}นี้ไหม` : `ใช่ค่า ${m.laps.length} ${wordOf(p)}ที่ค้างอยู่ของโปรเจกต์นี้ไหม`}</p><div class="in1">${jr({ ...p, amount: m.amount, tax: false, source: '' }, `${m.laps.length} ${wordOf(p)}`, 'proj:' + p.id)}</div>`, wb('bt no', 'no:' + m.moneyId, 'ไม่ใช่'), wb('bt', 'yeslaps:' + m.moneyId, m.closed ? 'ใช้ยอดนี้' : 'ใช่ รับเงินแล้ว')); }
  const one = m.jobs.length === 1, j = m.jobs[0];
  // A job closed by hand already has its income written down; the bank's row then takes its place.
  const ask = !one ? 'เป็นค่างานไหน' : j.closed ? 'ใช่เงินก้อนที่บันทึกไว้แล้วไหม' : j.withheld ? 'ใช่ค่างานนี้ไหม ยอดตรงกับหลังหัก 3%' : 'ใช่ค่างานนี้ไหม';
  const sub = (x) => { const j = findJ(x.id); return x.closed ? `บันทึกไว้ ${whole(x.closed)}` : j?.proj && !j.own ? `${findP(j.proj)?.unit || 'งาน'} ${dm(j.date)}` : ''; };
  return qa('m-' + m.moneyId, `เงินเข้า ${whole(m.amount)}`, when(m.at), `<p>${m.who ? esc(m.who) + ' ' : ''}${ask}</p><div class="in1">${m.jobs.map((x) => (one ? jr(findJ(x.id) || { ...x, source: '' }, sub(x)) : pick1(m, findJ(x.id) || { ...x, source: '' }, sub(x)))).join('')}</div>`,
    wb('bt no', 'no:' + m.moneyId, one ? 'ไม่ใช่' : 'ไม่ใช่สักงาน'), one ? wb('bt', `yes:${m.moneyId}:${j.id}`, j.closed ? 'ใช่' : 'ใช่ รับเงินแล้ว') : '');
}
/** Text shared from LINE, or a quote that was mailed: what was found first, the text itself below. It becomes a job only after the owner opens and saves it. */
const lineCard = (x) => {
  const q = x.source === 'quote', f = x.found || {}, facts = [f.client, f.date ? dm(f.date) : ''].filter(Boolean).map(esc).join(' ');
  return qa('i-' + x.id, esc(f.title || 'งานจาก LINE'), f.amount ? whole(f.amount) : when(x.at), `${facts ? `<p>${facts}</p>` : ''}<p class="${q ? '' : 'cut'}">${q ? 'ส่งใบเสนอราคาแล้ว ลูกค้าตกลงไหม' : esc(x.text)}</p>`,
    wb('bt no', 'drop:' + x.id, q ? 'ไม่ได้งาน' : 'ไม่ใช่งาน'), `<button class="bt" data-a="open:${esc(x.id)}">${q ? 'ตกลงแล้ว' : 'เพิ่มเป็นงาน'}</button>`);
};
/** Money that is smaller than what is owed, from someone who owes it. */
const partsNow = () => (can('part') ? (S.parts || []).filter((m) => m.jobs.some((x) => findJ(x.id))) : []);
function partCard(m) {
  const L = m.jobs.filter((x) => findJ(x.id)), one = L.length === 1, sub = (x) => `หลังรับเหลือ\u00a0${whole(x.after)}`;
  return qa('p-' + m.moneyId, `เงินเข้า ${whole(m.amount)}`, when(m.at), `<p>${m.who ? esc(m.who) + ' ' : ''}${one ? 'เป็นส่วนหนึ่งของค่างานนี้ไหม' : 'เป็นส่วนหนึ่งของค่างานไหน'}</p><div class="in1">${L.map((x) => (one ? jr({ ...findJ(x.id), source: '' }, sub(x)) : pick1(m, findJ(x.id), sub(x), 'yespart'))).join('')}</div>`,
    wb('bt no', 'no:' + m.moneyId, one ? 'ไม่ใช่' : 'ไม่ใช่สักงาน'), one ? wb('bt', `yespart:${m.moneyId}:${L[0].id}`, 'ใช่ รับบางส่วน') : '');
}
/** Older code at Google refuses to put the bank's row in the place of the one written for several rounds. */
const matched = () => S.matches.filter((m) => !m.laps || (findP(m.proj) && (!m.closed || can('waiting'))));
const asks = () => [...matched().map((m) => () => matchCard(m)), ...partsNow().map((m) => () => partCard(m)), ...waiting().map((x) => () => lineCard(x))];
/** What waits for an answer is one quiet row, like the one for a month without a purchase, so that the page itself begins on the first screen. */
const askRow = (icon, title, why, n) => `<button class="box r ask1" data-a="asks:1">${em([icon, '#e6ecfb'])}<span><b>${title}</b><small>${[why, n > 1 ? `อีก\u00a0${n - 1}\u00a0เรื่อง` : ''].filter(Boolean).join(' · ')}</small></span><i class="go1">${IC.right}</i></button>`;
function askJobs() {
  const m = matched()[0], n = asks().length; if (m) return askRow('💰', `เงินเข้า ${whole(m.amount)}`, m.laps || m.jobs.length === 1 ? 'ใช่ค่างานนี้ไหม' : 'เป็นค่างานไหน', n);
  const p = partsNow()[0]; if (p) return askRow('💰', `เงินเข้า ${whole(p.amount)}`, 'เป็นส่วนหนึ่งของค่างานไหม', n);
  const x = waiting()[0]; return x ? askRow('💬', esc(x.found?.title || 'งานจาก LINE'), x.source === 'quote' ? 'ลูกค้าตกลงไหม' : 'เพิ่มเป็นงานไหม', n) : '';
}
/** All the questions of the page it was opened from. The next one moves up when one is answered; after the last the sheet goes. */
SH.asks = () => { const L = ui.tab === 'cash' ? bigOuts().map(bigCard) : asks().map((f) => f()); return L.length ? { title: 'รอคำตอบ', body: `<div class="qs">${L.join('')}</div>` } : null; };

const CAP = 8;
/** The client being looked at, for waiting, coming and paid jobs alike. */
const picked = () => (S.jobs.some((j) => j.client === ui.who) ? ui.who : ''), mine = (l) => { const p = picked(); return p ? l.filter((j) => j.client === p) : l; };
const together = (l) => { const G = new Map(); l.forEach((j) => { const k = findP(j.proj) ? j.proj + paidOn(j) : j.id; G.set(k, [...(G.get(k) || []), j]); }); return [...G.values()]; };
function paidList() {
  const every = paid(), pick = picked(), L = mine(every), some = ui.allPaid || pick ? L : L.slice(0, CAP);
  if (!L.length) return '';
  const months = [...new Set(some.map((j) => paidOn(j).slice(0, 7)))];
  return sec('paid', 'รับเงินแล้ว', pick ? `<span>รวม ${whole(total(L))}</span>` : '') + `<div>${months.map((m) => { const all = L.filter((j) => paidOn(j).startsWith(m)); return `<p class="dy two"><span>${monthName(m)}</span><span>${whole(total(all))}</span></p><div class="ls">${together(some.filter((j) => paidOn(j).startsWith(m))).map((l) => (l.length > 1 ? jr({ ...asP(l[0]), amount: total(l), due: total(l), got: 0 }, `${l.length} ${unitOf(l[0])} ${wdm(paidOn(l[0]))}`, 'proj:' + l[0].proj) : jr(l[0], wdm(paidOn(l[0]))))).join('')}</div>`; }).join('')}${L.length > some.length ? `<button class="more" data-a="allpaid:1">ดูทั้งหมด ${L.length} งาน${IC.down}</button>` : ''}</div>`;
}
/** Each payment on its own day, the parts of an unfinished payment too. A paid job without a row of its own counts on the day it was closed. */
function cameIn() {
  const J = new Map(S.jobs.map((j) => [j.id, j])), has = new Set(), pick = picked(), out = [];
  (T ? T.money : S.money).forEach((m) => { if (!m.jobId || m.hidden || m.direction !== 'in') return; const l = m.jobId.split('+').filter((id) => J.has(id)); if (!l.length) return; l.forEach((id) => has.add(id)); if (!pick || l.some((id) => J.get(id).client === pick)) out.push([m.at, m.amount]); });
  mine(paid()).forEach((j) => { if (!has.has(j.id)) out.push([paidOn(j), worth(j)]); }); return out;
}
/** One quiet line under the figure: what came in this year, and the way to the page by year. */
function income() {
  const y = S.today.slice(0, 4), inY = cameIn().reduce((n, [at, v]) => (at.startsWith(y) ? n + v : n), 0), last = S.years?.[0]; if (!inY && !last) return '';
  // In January the year that has just ended is the one that is needed, for the tax return.
  const [name, sum] = !last || last.year === y || inY ? ['ปีนี้', inY] : [`ปี ${+last.year + 543}`, last.got];
  return `<div class="inc"><p><span>รับเงินแล้ว</span>${last ? `<button data-a="year:1" aria-label="${name} ${whole(sum)} ดูสรุปรายปี">${name} <b>${whole(sum)}</b>${IC.right}</button>` : `<span>ปีนี้ <b>${whole(inY)}</b></span>`}</p></div>`;
}
/** Unpaid work, oldest first. The unpaid rounds of a long job are one row, so that these rows add up to the figure at the top. */
const owedRows = (l) => { const G = new Map(); l.forEach((j) => { const k = findP(j.proj) ? j.proj : j.id; G.set(k, [...(G.get(k) || []), j]); }); return [...G.values()]; };
const asP = (j) => { const p = findP(j.proj); return { ...j, title: p.title, client: p.client, kind: p.kind, source: '' }; };
const owedRow = (l) => (l.length > 1 ? jr({ ...asP(l[0]), amount: total(l), due: total(l), left: total(l), part: 0, got: 0 }, `${l.length}\u00a0${unitOf(l[0])} ${waitText(l[0])}`, 'proj:' + l[0].proj) : jr(l[0], waitText(l[0])));
V.jobs = () => {
  const alone = (l) => l.filter((j) => j.own || !findP(j.proj)), O = owed(), G = alone(soon('doing')), T = alone(soon('todo')), none = mine(O).filter((j) => !j.amount).length, who = clients(), pick = picked(), o = owedRows(mine(O)), g = mine(G), t = mine(T), P = projs().filter((p) => !pick || p.client === pick);
  const mO = mine(O), n = o.length, sub = [mO.length ? `จาก ${n} งาน` : 'ไม่มียอดค้างรับ', mO.length && mO[0].age > 0 ? `นานสุด ${mO[0].age} วัน` : '', none ? `ยังไม่ใส่ราคา ${none} งาน` : ''].filter(Boolean).join(' · ');
  // Work under way: how long is left says more than the date, and fits on one line.
  const doing = (j) => { const n = days(j.date, S.today); return `<span class="go2">กำลังทำ</span> · ${n > 0 ? `อีก\u00a0${n}\u00a0วัน` : dueText(j)}`; };
  return `${hd()}<section class="card"><div class="hero ${S.jobs.length || P.length ? '' : 'em0'}">${S.jobs.length || P.length ? `<p class="who">${pick ? esc(pick) + ' ค้าง' : 'เงินค้างรับ'}</p><strong class="k" data-n="${total(mO)}" data-v="${esc(pick)}">${cur(total(mO))}</strong><p>${sub}</p>${income()}` : '<strong class="k">ยังไม่มีงาน</strong><p>เพิ่มงานแรก แล้วแอปจะคอยดูให้ว่างานไหนยังไม่ได้เงิน</p>'}</div><button class="go" data-a="newjob:1">เพิ่มงาน</button></section>
  ${askJobs()}
  ${who.length > 1 ? `<div class="cs wh" data-k="who">${chip(!pick, 'who:', 'ทั้งหมด')}${who.map((c) => chip(c === pick, 'who:' + c, esc(c))).join('')}</div>` : ''}
  ${o.length ? sec('owed', 'รอรับเงิน') + `<div class="ls">${o.map(owedRow).join('')}</div>` : ''}
  ${g.length + t.length ? sec('todo', 'งานในมือ') + `<div class="ls">${g.map((j) => jr(j, doing(j))).join('')}${t.map((j) => jr(j, dueText(j))).join('')}</div>` : ''}
  ${P.length ? sec('projs', 'โปรเจกต์') + `<div class="ls">${P.map(projRow).join('')}</div>` : ''}
  ${paidList()}`;
};

/* ---------- projects: many rounds, each a job of its own with its day, price and payment, and jobs that were there before (`own`), which keep their names ---------- */
const findP = (id) => (id ? (S.projects || []).find((p) => p.id === id) : null), rounds = (l) => l.filter((j) => !j.own), wordOf = (p) => (S.jobs.some((j) => j.proj === p.id && j.own) ? 'งาน' : p.unit), unitOf = (j) => { const p = findP(j.proj); return p ? wordOf(p) : 'งาน'; }, lapsOf = (p) => S.jobs.filter((j) => j.proj === p.id).sort((a, b) => (a.date < b.date ? 1 : -1));
const projs = () => [...(S.projects || [])].sort((a, b) => a.done - b.done || (a.at < b.at ? 1 : -1));
const lapSum = (p) => { const L = lapsOf(p), un = L.filter((j) => j.state === 'unpaid'), ok = L.filter((j) => j.paid), next = L.filter((j) => !j.paid && j.state !== 'unpaid'); return { L, un, ok, next, did: un.length + ok.length }; };
const projRow = (p) => { const x = lapSum(p), last = x.L.find((j) => j.paid || j.state === 'unpaid'); return `<div class="r ub pj" data-key="p-${esc(p.id)}"><button data-a="proj:${esc(p.id)}">${emJ(p)}<span><b>${esc(p.title)}</b><small>${[p.done ? 'จบแล้ว' : '', x.did ? `ทำแล้ว\u00a0${x.did}\u00a0${wordOf(p)}` : x.L.length ? `จองไว้\u00a0${x.next.length}\u00a0${wordOf(p)}` : `เริ่ม\u00a0${dm(p.at)}`, last ? `ล่าสุด\u00a0${wdm(last.date)}` : ''].filter(Boolean).join(' · ')}</small></span></button>${p.done ? '' : `<button class="bt" data-a="lap:${esc(p.id)}" aria-label="เพิ่ม${p.unit} ${esc(p.title)}">+ ${p.unit}</button>`}</div>`; };
SH.proj = () => {
  const p = findP(ui.pid); if (!p) return null; const x = lapSum(p), w = wordOf(p), now = (j) => (j.paid ? `รับแล้ว ${dm(paidOn(j))}` : j.state === 'unpaid' ? waitText(j) : j.state === 'doing' ? 'กำลังทำ' : j.date > S.today ? (j.own ? 'ยังไม่เริ่ม' : 'จองไว้') : 'ยังไม่เสร็จ'), some = ui.allLaps ? x.L : x.L.slice(0, 24), months = [...new Set(some.map((j) => j.date.slice(0, 7)))], col = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`, got = total(x.ok) + x.L.reduce((n, j) => n + (j.part || 0), 0);
  return { title: p.title, left: `<button class="lk" data-a="editproj:${esc(p.id)}">แก้ไข</button>`,
    body: `<div class="sm"><strong>${cur(total(x.un))}</strong><p>${x.un.length ? `ค้างรับ ${x.un.length} ${w}` : 'ไม่มีเงินค้างรับ'}${p.client ? ' · ' + esc(p.client) : ''}</p>${p.at ? `<p>เริ่ม ${dm(p.at)}${yearOf(p.at)}</p>` : ''}${x.un.length ? `<button class="lk" data-a="chasep:${esc(p.id)}">ส่งข้อความทวงเงิน</button>` : ''}</div>
    <div class="box dl">${col('ทำแล้ว', `${x.did} ${w}`)}${col('รับแล้ว', cur(got))}${col('ยอดรวม', cur(got + total(x.un)))}${col(w === 'งาน' ? 'ยังไม่เสร็จ' : 'จองไว้', `${x.next.length} ${w}`)}</div>${canJoin(p) ? `<div class="box tr"><button class="r" data-a="join:${esc(p.id)}"><b>เลือกงานที่มีอยู่แล้ว</b><i class="go1">${IC.right}</i></button></div>` : ''}
    ${months.map((m) => `<h3>${monthName(m)}</h3><div class="box tr">${some.filter((j) => j.date.startsWith(m)).map((j) => `<button class="r" data-a="job:${esc(j.id)}"><span><b>${j.own ? esc(j.title) : wdm(j.date)}</b><small>${j.own ? dm(j.date) + ' · ' : ''}${now(j)}</small></span><b class="${j.paid ? 'up' : ''}">${price(j)}</b></button>`).join('')}</div>`).join('') || `<p class="nt tip">แตะ "เพิ่ม${p.unit}" แล้วเลือกวันได้ทีละหลายวัน แอปจะรวมเงินให้เอง</p>`}${x.L.length > some.length ? `<button class="more" data-a="alllaps:1">ดูทั้งหมด ${x.L.length} ${w}${IC.down}</button>` : ''}`,
    foot: `<div class="bs"><button class="bt ${x.un.length ? '' : 'a'}" data-a="lap:${esc(p.id)}">เพิ่ม${p.unit}</button>${x.un.length ? `<button class="bt a" data-a="pay:${esc(p.id)}">รับเงินแล้ว</button>` : ''}</div>` };
};
/** Days are tapped on a month, as many as there were. Days that have a round already are marked. */
SH.lap = () => {
  const p = findP(F.proj); if (!p) return null; const has = new Set(rounds(lapsOf(p)).map((j) => j.date)), n = F.dates.length, m = F.m;
  return { title: `เพิ่ม${p.unit}`, rec: 'calm', top: amount(p.unit === 'คิว' ? 'ค่าตัวต่อคิว' : `ยอดต่อ${p.unit}`), left: `<button class="lk" data-a="proj:${esc(p.id)}">กลับ</button>`,
    body: `<div class="mn mo"><button data-a="lapm:-1" aria-label="เดือนก่อนหน้า">${IC.left}</button><b data-v="${m}">${monthName(m)}</b><button data-a="lapm:1" aria-label="เดือนถัดไป">${IC.right}</button></div>
    <div class="box g7">${['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'].map((q) => `<span>${q}</span>`).join('')}${weeks(m).flat().map((d) => (!d ? '<i></i>' : `<button class="${F.dates.includes(d) ? 'on' : ''} ${has.has(d) ? 'has' : ''} ${d === S.today ? 'td' : ''}" aria-pressed="${F.dates.includes(d)}" ${has.has(d) ? 'disabled' : ''} aria-label="${full(d)}${has.has(d) ? ' มีแล้ว' : ''}" data-a="lapday:${d}">${+d.slice(8)}</button>`)).join('')}</div>
    <p class="nt tip">แตะได้หลายวัน วันที่ยังไม่ถึงจะเป็นการจองไว้</p>`,
    foot: `${keys()}${saveBar(n ? `เพิ่ม ${n} ${p.unit}${+F.amt ? ' รวม ' + baht(F.amt * n) : ''}` : 'เลือกวันก่อน')}` };
};
const owedLaps = () => lapSum(findP(F.proj)).un.slice().reverse(), picks = () => owedLaps().filter((j) => !F.off[j.id]), asLaps = () => ({ ids: picks().map((j) => j.id) }), unsaid = () => !F.none && shownOf(offers(asLaps())).length > 0;
SH.pay = () => {
  const p = findP(F.proj); if (!p) return null; const U = owedLaps(), on = picks(), sum = total(on), L = on.length ? offers(asLaps()) : [], ask = shownOf(L).length && !F.none;
  return { title: 'รับเงินแล้ว', rec: 'calm', left: `<button class="lk" data-a="proj:${esc(p.id)}">กลับ</button>`,
    body: `<div class="sm"><strong>${cur(sum, 0, dec(sum))}</strong><p>${on.length} จาก ${U.length} ${wordOf(p)}</p></div><div class="box tr">${U.map((j) => `<button class="r ck" role="checkbox" aria-checked="${!F.off[j.id]}" data-a="paylap:${esc(j.id)}"><i>${F.off[j.id] ? '' : IC.check}</i><span>${j.own ? esc(j.title) : wdm(j.date)}</span><b>${price(j)}</b></button>`).join('')}</div>
    ${ask ? whose(L, (m) => (m.part ? 'payless:' : 'paywith:') + m.id, { sum, tax: r2(on.reduce((n, x) => n + x.amount * .97 - (x.part || 0), 0)), price: on.reduce((n, x) => n + x.amount, 0) }) : `<div class="f two"><span>ได้เงินวันที่ ${wdm(F.paidAt)}</span>${other('paidAt', S.today)}</div>${strip('paidAt', add(S.today, -30), S.today)}${shownOf(L).length ? '<button class="more" data-a="none:">กลับไปเลือกก้อนเงิน</button>' : ''}${cannot(L)}`}`,
    foot: saveBar(on.length ? `รับเงินแล้ว ${baht(sum)}` : `เลือก${wordOf(p)}ที่ได้เงิน`) };
};
SH.recproj = () => ({ title: F.id ? 'แก้ไขโปรเจกต์' : 'เพิ่มงาน', as: 'recwork', rec: 'calm', tall: true, left: delLink(), seg: F.id ? '' : sortOf('proj'), top: amount(F.unit === 'คิว' ? 'ค่าตัวต่อคิว' : `ยอดต่อ${F.unit}`),
  body: `${!F.id && canJoin() ? `<button class="box r jn" data-a="join:"><span><b>เลือกงานที่มีอยู่แล้ว</b><small>${F.jobs.length ? `${F.jobs.length} งาน รวม ${whole(total(chosen()))}` : 'ดึงงานที่เคยเพิ่มไว้เข้าโปรเจกต์นี้'}</small></span><i class="go1">${IC.right}</i></button>` : ''}${nameField('โปรเจกต์อะไร')}${kinds()}${clientField()}${can('join') ? `<div class="f two"><span>เริ่ม ${wdm(F.start)}${yearOf(F.start)}</span>${other('start', '')}</div>${strip('start', add(S.today, -31), add(S.today, 45))}` : ''}
  <span class="f">คิดเงินเป็น</span><div class="sg st3">${[['คิว', 'รายคิว'], ['เดือน', 'รายเดือน'], ['งวด', 'เป็นงวด']].map(([k, n]) => `<button class="${F.unit === k ? 'on' : ''}" aria-pressed="${F.unit === k}" data-a="unit:${k}">${n}</button>`).join('')}</div>${taxSwitch()}
  ${F.id ? `<button class="box sw tx3" role="switch" aria-checked="${!!F.done}" data-a="ended:1"><span>จบโปรเจกต์แล้ว<small>ซ่อนปุ่มเพิ่ม${F.unit} ประวัติยังอยู่ครบ</small></span><i></i>${HX}</button>` : '<p class="nt tip">เปิดโปรเจกต์ไว้ครั้งเดียว แล้วเพิ่มทีละรอบได้เรื่อยๆ เหมาะกับงานที่ทำหลายครั้ง</p>'}`,
  foot: `${keys()}${saveBar(F.id ? 'บันทึก' : 'เปิดโปรเจกต์')}` });

/** Jobs that can go into a project: those in none, and the ones that are in this one already. Work that is not paid yet comes first. */
const loose = (p) => S.jobs.filter((j) => !findP(j.proj) || (p && j.own && j.proj === p.id)).sort((a, b) => a.paid - b.paid || (a.date < b.date ? 1 : -1)), canJoin = (p) => can('join') && loose(p).length > 0, chosen = () => F.jobs.map(findJ).filter(Boolean), LOOSE = 40;
/** The same list for a project that is being made and for one that is there. */
SH.join = () => {
  const form = F.kind === 'proj', p = form ? null : findP(F.proj); if (!form && !p) return null; const all = loose(p), who = [...new Set(all.map((j) => j.client).filter(Boolean))], pick = who.includes(F.jwho) ? F.jwho : '', L = pick ? all.filter((j) => j.client === pick) : all, some = F.jall ? L : L.slice(0, LOOSE), n = F.jobs.length;
  return { title: 'เลือกงาน', rec: 'calm', tall: true, left: `<button class="lk" data-a="${form ? 'joined:1' : 'proj:' + esc(p.id)}">กลับ</button>`,
    body: `${who.length > 1 ? cs('jwho', [chip(!pick, 'jwho:', 'ทั้งหมด'), ...who.map((c) => chip(c === pick, 'jwho:' + c, esc(c)))]) : ''}<div class="box tr">${some.map((j) => { const on = F.jobs.includes(j.id); return `<button class="r ck" role="checkbox" aria-checked="${on}" data-a="joinjob:${esc(j.id)}"><i>${on ? IC.check : ''}</i><span><b>${esc(j.title)}</b><small>${[esc(forWho(j)), dm(j.date) + yearOf(j.date), { unpaid: 'รอรับเงิน', paid: 'รับแล้ว', doing: 'กำลังทำ', todo: 'ยังไม่เริ่ม' }[j.state]].filter(Boolean).join(' · ')}</small></span><b>${price(j)}</b></button>`; }).join('')}${L.length > some.length ? `<button class="more" data-a="jall:1">ดูทั้งหมด ${L.length} งาน${IC.down}</button>` : ''}</div>`,
    foot: `${errLine()}${form ? `<button class="go" data-key="go" data-a="joined:1">${n ? `ใช้ ${n} งานนี้` : 'ไม่เลือกงาน'}</button>` : wb('go" data-key="go', 'save:1', n ? `บันทึก ${n} งาน` : 'บันทึก')}` };
};
/** The words that several names begin with: "PROXIE DOC Q1" and "PROXIE DOC Q2" are "PROXIE DOC". */
const sameStart = (l) => { const W = l.map((t) => t.trim().split(/\s+/)), n = W[0].findIndex((w, i) => !W.every((x) => x[i] === w)); return l.length < 2 ? '' : W[0].slice(0, n < 0 ? W[0].length : n).join(' '); };
/** What the chosen jobs have in common fills what is still empty. */
function fromChosen() {
  const L = chosen(), one = (f) => (new Set(L.map(f)).size === 1 ? f(L[0]) : ''); if (!L.length) return;
  if (!F.name.trim()) F.name = sameStart(L.map((j) => j.title)); if (!F.client) F.client = one((j) => j.client); if (!F.type && !F.kinding) F.type = one(kindOf);
  if (!F.startOwn) F.start = L.map((j) => j.date).sort()[0];
}

SH.job = () => {
  const j = findJ(ui.id); if (!j) return null;
  const pays0 = (T ? T.money : S.money).filter((m) => m.jobId === j.id && !m.hidden && m.direction === 'in').sort((a, b) => (a.at < b.at ? 1 : -1)), done = j.state === 'unpaid' || j.paid, going = j.state === 'doing', st = (ok, t, s) => `<div class="st ${ok ? '' : 'o'}"><i>${ok ? IC.check : ''}</i><span>${t}</span><span>${s}</span></div>`;
  return { title: j.title, left: `<button class="lk" data-a="editjob:${esc(j.id)}">แก้ไข</button>`,
    body: `<div class="sm"><strong>${j.amount ? exact(worth(j)) : `<button class="ask" data-a="editjob:${esc(j.id)}">ใส่ราคา</button>`}</strong>${j.part && j.amount ? `<p>ยอดที่ยังค้าง รับแล้ว ${baht(j.part)} จาก ${baht(j.due)}</p>` : ''}${j.tax && j.amount ? `<p>ราคาเต็ม ${baht(j.amount)} หัก ณ ที่จ่าย 3% ${baht(j.amount - j.due)}</p>` : ''}${from(j) ? `<p>${from(j)}</p>` : ''}${j.amount && !done && can('part') ? `<button class="lk" data-a="part:${esc(j.id)}">${j.part ? 'รับเงินเพิ่ม' : 'รับมัดจำ'}</button>` : ''}</div><div class="box">${st(true, 'รับงาน', esc(j.client))}${st(done || going, going ? 'กำลังทำ' : 'เริ่มงาน', going ? dueText(j) : done ? '' : dueText(j))}${st(done, 'เสร็จแล้ว', done ? dm(j.date) : '')}${st(j.paid, 'รับเงิน', j.paid ? dm(paidOn(j)) + (j.got && j.got !== j.due ? ' ได้ ' + baht(j.got) : '') : done ? waitText(j) : '')}</div>${pays0.length > 1 || (j.part && pays0.length) ? `<h3>เงินที่รับแล้ว</h3><div class="box tr">${pays0.map((m) => `<button class="r" data-a="money:${esc(m.id)}"><b>${wdm(m.at)}${yearOf(m.at)}</b><b class="up">${exact(m.amount)}</b></button>`).join('')}</div>` : ''}${findP(j.proj) ? `<div class="box tr"><button class="r" data-a="proj:${esc(j.proj)}"><b>ดูทั้งโปรเจกต์</b><i class="go1">${IC.right}</i></button></div>` : ''}${j.note ? `<p class="src">${esc(j.note)}</p>` : ''}`,
    foot: `<div class="bs">${j.paid && j.proj && !j.own ? '' : j.paid ? `<button class="bt" data-a="again:${esc(j.id)}">เพิ่มงานแบบเดิม</button>` : done ? `<button class="bt" data-a="chase:${esc(j.id)}">ทวงเงิน</button><button class="bt a" data-a="paid:${esc(j.id)}">รับเงินแล้ว</button>` : `${going ? '' : wb('bt', 'begin:' + j.id, 'เริ่มงาน')}${wb('bt a', 'done:' + j.id, 'งานเสร็จแล้ว')}`}</div>` };
};
/** Income on record that may be the money for this: a job (`id`), rounds (`ids`), or a job that is still being typed. The likeliest first, five at most. What Google found when it was asked to save comes first. */
let offer0 = {};
function offers(q) {
  const key = JSON.stringify(q); if (offer0.S !== S || offer0.key !== key) { let list = []; if (T) try { list = here({ action: 'waiting', quiet: true, ...q }).money; } catch { /* no price yet */ } offer0 = { S, key, list }; }
  return [...(F.money || []), ...offer0.list].filter((m, i, a) => a.findIndex((x) => x.id === m.id) === i && !flat1(m.id));
}
/** Money that has found its job since. */
const flat1 = (id) => T?.money.some((m) => m.id === id && (m.jobId || m.hidden));
/** Older code at Google would close a job with a part of its money, so it is not offered there. */
const shownOf = (L) => L.filter((m) => !m.part || can('waiting'));
/** What older code at Google cannot link yet is at least said, before it is counted a second time. */
const cannot = (L) => { const m = can('waiting') ? null : L.find((x) => x.part); return m ? `<p class="nt tip">มีเงินเข้า ${baht(m.amount)} ที่อาจเป็นบางส่วนของยอดนี้ ถ้าใช่ อัปเดตโค้ดใน Google ก่อนแล้วค่อยปิด จะได้ไม่นับรายได้ซ้ำ</p>` : ''; };
/** What the owner answered with "none of these". It goes along, so that the money is not asked about again for this job. Only what was on the screen is answered: money that Google knows and the phone does not is asked about. */
const noneOf = (L) => (L.length ? { none: L.map((m) => m.id) } : {});
/** The question, the same for a job and for rounds. `sum` is what is owed, `tax` the same less 3%, `price` all of it. */
function whose(L, act1, { sum, tax, price }) {
  const why = (n) => { const near = (x) => Math.abs(n - x) <= 1; return Math.abs(n - sum) <= .5 ? '' : near(tax) ? 'หัก ณ ที่จ่าย 3%' : near(sum + price * .07) ? 'รวม VAT 7%' : near(sum + price * .04) ? 'รวม VAT หัก ณ ที่จ่าย 3%' : n < sum ? `ขาดอีก\u00a0${whole(r2(sum - n))}` : `เกินมา\u00a0${whole(r2(n - sum))}`; };
  return `<h3>เงินเข้าที่อาจใช่ แตะก้อนที่ใช่</h3><div class="box tr">${shownOf(L).map((m) => { const k = act1(m), w = why(m.amount); return `<button class="r" data-w ${busy ? 'disabled' : ''} data-a="${esc(k)}"><span><b>${esc(m.who || 'เงินเข้า')}</b><small>${when(m.at)}${yearOf(m.at)}${w ? ' · ' + w : ''}</small></span><b>${busy === k ? 'กำลังบันทึก' : exact(m.amount)}</b></button>`; }).join('')}<button class="more" data-a="none:1">ไม่ใช่สักรายการ</button></div>`;
}
/** A job that is being closed, and the money on record that may be a part of it: what the app sees by itself, and what was found when it was asked to close. */
const closing = (id) => ({ kind: 'close', scope: 'close:' + id, id, paidAt: today(), amt: '', err: '' });
/** One question when a job is closed, from the job itself or from its form. */
SH.close = () => {
  if (F.kind === 'pay') return null;
  const form = F.kind === 'job', j = closed1(); if (!j || (!form && j.paid)) return null;
  const had = j.part || 0, L = offers(asJob()), full = r2(j.amount - had), tax = r2(j.amount * .97 - had), ask = shownOf(L).length && !F.none;
  const row = (k, name, why, n) => `<button class="r" data-w ${busy ? 'disabled' : ''} data-a="${esc(k)}"><span><b>${name}</b><small>${why}</small></span><b>${busy === k ? 'กำลังบันทึก' : exact(n)}</b></button>`;
  // Money the bank told of has its own day. Otherwise the day is the owner's to say: it decides the month the income counts in.
  const day = form ? '' : `<div class="f two day1"><span>ได้เงินวันที่ ${wdm(F.paidAt)}</span>${other('paidAt', S.today)}</div>${strip('paidAt', add(S.today, -30), S.today)}<div class="gap"></div>`;
  return { title: ask ? 'ใช่เงินก้อนไหน' : 'ได้รับเท่าไหร่', left: `<button class="lk" data-a="${F.none && shownOf(L).length ? 'none:' : form ? 'backform:1' : 'job:' + esc(j.id)}">กลับ</button>`,
    body: `<p class="q2">${esc(j.title)}${had ? `<br>รับแล้ว ${baht(had)} ค้างอยู่ ${baht(full)}` : ask ? ' ' + baht(full) : ''}</p>${ask ? whose(L, (m) => (m.part ? 'gotpart:' : 'got:') + m.id, { sum: full, tax, price: j.amount }) : `${day}<div class="box tr">${row('got:full', had ? 'ที่เหลือทั้งหมด' : 'เต็มจำนวน', 'ไม่หักภาษี', full)}${row('got:tax', 'หัก ณ ที่จ่าย 3%', 'ภาษี ' + baht(r2(j.amount * .03)), tax)}${!form && can('part') ? `<button class="r" data-a="part:${esc(j.id)}"><span><b>บางส่วน</b><small>ที่เหลือยังนับเป็นค้างรับ</small></span><i class="go1">${IC.right}</i></button>` : ''}</div>${cannot(L)}`}`,
    foot: errLine() };
};
/** The job that is being closed, from its own sheet or from its form, and what is asked about it. */
const closed1 = () => (F.kind === 'job' ? { title: titleNow(), client: F.client.trim(), amount: +F.amt, date: F.date, id: F.id, part: F.old?.part } : findJ(F.id));
const asJob = () => { const j = closed1(); return F.kind === 'job' ? { ...(F.id ? { id: F.id } : {}), client: j.client, amount: j.amount, date: j.date } : { id: j.id }; };
/** One payment that is less than the rounds it is for. */
SH.rest = () => {
  const p = findP(F.proj), m = F.pick && offers(asLaps()).find((x) => x.id === F.pick); if (!p || !m) return null; const on = picks(), lack = r2(total(on) - m.amount), more = offers(asLaps()).filter((x) => x.id !== m.id);
  const row = (k, name, why) => `<button class="r" data-w ${busy ? 'disabled' : ''} data-a="${k}"><span><b>${busy === k ? 'กำลังบันทึก' : name}</b><small>${why}</small></span></button>`;
  return { title: 'ส่วนที่เหลือล่ะ', left: `<button class="lk" data-a="backpay:1">กลับ</button>`, body: `<p class="q2">เงินเข้า ${baht(m.amount)} น้อยกว่า ${on.length} ${wordOf(p)}ที่เลือก ${baht(lack)}</p>${more.length ? `<h3>ที่เหลือเป็นก้อนไหน</h3><div class="box tr">${more.map((x) => `<button class="r" data-w ${busy ? 'disabled' : ''} data-a="payboth:${esc(x.id)}"><span><b>${esc(x.who || 'เงินเข้า')}</b><small>${when(x.at)}${yearOf(x.at)}</small></span><b>${busy === 'payboth:' + x.id ? 'กำลังบันทึก' : exact(x.amount)}</b></button>`).join('')}</div><h3>ไม่ใช่ก้อนข้างบน</h3>` : ''}<div class="box tr">${row('payrest:1', 'ได้ครบแล้ว', `ได้อีก ${baht(lack)} ทางอื่น เช่น เงินสด`)}${row('payrest:', 'ได้แค่ก้อนนี้', `ปิดทั้ง ${on.length} ${p.unit}ที่ยอด ${baht(m.amount)}`)}</div><p class="nt tip">ถ้าเป็นเงินของบาง${p.unit} กดกลับแล้วเลือกเฉพาะ${p.unit}ที่ได้เงิน</p>`, foot: errLine() };
};
/** A deposit or an instalment. The job stays open for the rest, and closes by itself when nothing is missing. */
SH.part = () => {
  const j = findJ(F.id); if (!j || j.paid || F.kind !== 'close') return null; const owes = worth(j), n = +F.amt || 0, rest = r2(owes - n), done = j.state === 'unpaid';
  return { title: done ? 'รับเงินบางส่วน' : j.part ? 'รับเงินเพิ่ม' : 'รับมัดจำ', rec: 'calm', left: `<button class="lk" data-a="${done ? 'paid' : 'job'}:${esc(j.id)}">กลับ</button>`, top: amount('ยอดที่ได้รับ'),
    body: `<p class="q2">${esc(j.title)}<br>${!n ? `ค้างอยู่ ${baht(owes)}` : rest >= 1 ? `หลังรับเหลือ ${baht(rest)}` : 'รับครบแล้ว งานนี้จะปิดให้'}</p><div class="f two day1"><span>ได้เงินวันที่ ${wdm(F.paidAt)}</span>${other('paidAt', S.today)}</div>${strip('paidAt', add(S.today, -30), S.today)}`,
    foot: `${keys()}${saveBar(n ? 'บันทึก ' + baht(n) : 'บันทึก')}` };
};
/* ---------- a year of income ---------- */
/** What came in, by the day it came: for the tax return, and to see who the money came from. */
SH.year = () => {
  const Y = S.years || [], i = Math.max(0, Y.findIndex((y) => y.year === ui.year)), y = Y[i]; if (!y) return null;
  const o = y.other, d = y.dividends, kv = (k, v) => `<div class="r kv"><span>${k}</span><b>${v}</b></div>`;
  return { title: 'สรุปรายได้', body: `<div class="mn mo"><button data-a="yearto:${Y[i + 1]?.year || ''}" aria-label="ปีก่อนหน้า" ${Y[i + 1] ? '' : 'disabled'}>${IC.left}</button><b data-v="${y.year}">ปี ${+y.year + 543}</b><button data-a="yearto:${i ? Y[i - 1].year : ''}" aria-label="ปีถัดไป" ${i ? '' : 'disabled'}>${IC.right}</button></div>
    <div class="sm" data-v="${y.year}"><strong>${cur(y.got)}</strong><p>ค่างานที่ได้รับ${y.tax ? `<br>ก่อนหักภาษี ${whole(y.price)} ถูกหัก ณ ที่จ่าย ${whole(y.tax)}` : ''}</p></div>
    ${y.clients.length ? `<h3>ตามลูกค้า</h3><div class="box tr">${y.clients.map((c) => `<div class="r pl"><span><b>${esc(c.client || 'ไม่ระบุลูกค้า')}</b><small>${c.n} ครั้ง${c.tax ? ` · ก่อนหัก\u00a0${whole(c.price)} หัก\u00a0${whole(c.tax)}` : ''}</small></span><b>${cur(c.got)}</b></div>`).join('')}</div>` : ''}
    ${o.n ? `<h3>รายรับที่ไม่ได้ผูกกับงาน</h3><div class="box tr"><button class="r" data-a="others:1" aria-expanded="${!!ui.others}"><span><b>${o.n} รายการ</b><small>ไม่รู้ว่าถูกหักภาษีเท่าไหร่</small></span><b>${cur(o.got)}</b></button>${ui.others ? o.rows.slice(0, 40).map((m) => `<button class="r" data-a="money:${esc(m.id)}"><span><b class="one">${esc(m.who || 'เงินเข้า')}</b><small>${dm(m.at)}</small></span><b>${cur(m.amount)}</b></button>`).join('') : ''}</div>` : ''}
    ${d.gross || y.sales ? `<h3>การลงทุน</h3><div class="box">${d.gross ? kv('ปันผล', cur(d.gross, 0, 2)) + (d.tax ? kv('ภาษีปันผล', cur(d.tax, 0, 2)) : '') : ''}${y.sales ? kv(`กำไรจากการขาย ${y.sales} ครั้ง`, `<span class="${tone(y.realized, 2)}">${cur(y.realized, 1, 2)}</span>`) : ''}</div>` : ''}
    <p class="nt tip">นับตามวันที่เงินเข้า${d.noTax >= 1 ? ` ปันผล ${whole(d.noTax)} ไม่มีข้อมูลภาษี` : ''}${y.short ? ` มีการขาย ${y.short} ครั้งที่ไม่มีรายการซื้อครบ กำไรจึงสูงกว่าจริง` : ''} ใช้ตรวจตัวเลขก่อนยื่นภาษีได้ แต่ใช้แทนหนังสือรับรองการหักภาษี (50 ทวิ) ไม่ได้</p>` };
};
const copyChase = (text) => { const bad = () => say('คัดลอกไม่ได้ ลองอีกครั้ง'), ok = () => say('คัดลอกแล้ว วางใน LINE ได้เลย'), old = () => { const t = document.createElement('textarea'); t.value = text; $('.sh').append(t); t.select(); const did = document.execCommand('copy'); t.remove(); did ? ok() : bad(); }, c = navigator.clipboard; c ? c.writeText(text).then(ok, old) : old(); };
const chaseText = (title, n) => `สวัสดีครับ ขออนุญาตติดตามค่างาน "${title}"${n ? ` ยอด ${baht(n)}` : ''} ครับ ถ้าโอนแล้วรบกวนส่งสลิปให้ด้วยนะครับ ขอบคุณครับ`;
const sendChase = (text) => { if (navigator.share) navigator.share({ text }).catch((e) => { if (e.name !== 'AbortError') copyChase(text); }); else copyChase(text); };

/* ---------- money ---------- */
const nameKey = (x) => (x.source === 'job' ? 'note' : x.who || !x.note ? 'who' : 'note'), nameOf = (x) => x[nameKey(x)] || (x.direction === 'in' ? 'เงินเข้า' : x.category === 'อื่นๆ' ? 'ไม่มีชื่อผู้รับ' : catN(x.category));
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
  return `<div class="spl"><div class="pts">${part(c.o, 'o')}${part(c.inv, 'inv')}${over ? `<u style="left:${(c.i + (back ? -c.inv : 0)) / all * 100}%"></u>` : part(c.left, 'left')}</div><div class="cols">${col(C3.o, 'ใช้ไป', c.o)}${col(back ? '#c4ccdb' : C3.inv, back ? 'ถอนเงินลงทุน' : 'ลงทุน', Math.abs(c.inv))}${over ? col('var(--dn)', 'ใช้เกิน', -c.left) : col(C3.left, 'เหลือ', c.left)}</div></div>`;
}
/** Months older than the server sends each time are fetched when opened, and again after anything changed. */
const older = {}, moneyOf = (m) => (m >= S.moneyFrom ? S.money.filter((x) => x.at.startsWith(m)) : older[m]?.rows), findM = (id) => S.money.concat(...Object.values(older).map((o) => o.rows || [])).find((x) => x.id === id) || (T && T.money.find((x) => x.id === id));
async function loadMonth(m) {
  const o = older[m]; if (m >= S.moneyFrom || (o && (o.wait || o.at === stamp))) return;
  const n = older[m] = { ...o, at: stamp, wait: true, err: false };
  try { n.rows = (T ? here({ action: 'month', month: m }) : await api('month', { month: m })).money; } catch { n.err = true; }
  n.wait = false; if (S && ui.tab === 'cash' && monthOn() === m) draw();
}
/** Big transfers to a person: when they went to an own account they are no spending, and the month is wrong by far. Asked once for each name. */
const BIGOUT = 10000, bigOuts = () => { const G = {}; S.money.forEach((x) => { if (x.direction === 'out' && x.category === 'โอนให้คนอื่น' && x.who && x.amount >= BIGOUT && !x.jobId && !(S.sorted || []).includes(x.who.trim())) (G[x.who.trim()] = G[x.who.trim()] || []).push(x); }); return Object.entries(G); };
const sumOf = (l) => l.reduce((n, x) => n + x.amount, 0);
const bigAsk = () => { const L = bigOuts(); return L.length ? askRow('🔁', `โอนออก ${whole(sumOf(L[0][1]))}`, 'บัญชีของคุณเองไหม', L.length) : ''; };
function bigCard([who, l]) {
  const sum = sumOf(l);
  return qa('big-' + who, `โอนออก ${whole(sum)}`, l.length > 1 ? `${l.length} ครั้ง` : when(l[0].at), `<p>${esc(who)}</p><p>เป็นบัญชีของคุณเองไหม ถ้าใช่จะไม่นับเป็นรายจ่าย</p>`, wb('bt no', 'notmine:' + who, 'ไม่ใช่'), wb('bt', 'myown:' + who, 'ใช่ บัญชีตัวเอง'));
}
const moneyRow = (x, t, a = 'money:') => { const n = nameOf(x); return `<button class="r" data-a="${a}${esc(x.id)}">${emC(x.category)}<span><b class="one">${esc(n)}</b><small>${[n === catN(x.category) ? '' : esc(catN(x.category)), t].filter(Boolean).join(' · ')}</small></span><b class="${x.direction === 'in' ? 'up' : ''}">${x.direction === 'in' ? '+' : '−'}${cur(x.amount)}</b></button>`; };
/* Looking for a row: by name, category, month or amount, in everything that is on record. */
typed.find = () => { ui.q = F.q; ui.allFound = false; draw(); };
function found() {
  const W = F.q.toLowerCase().split(/\s+/).filter(Boolean), L = (T ? T.money.filter((x) => !x.hidden) : S.money).slice().sort((a, b) => (a.at < b.at ? 1 : -1)); if (!W.length) return L.slice(0, 20);
  return L.filter((x) => { const t = [nameOf(x), x.who, x.note, x.category, catN(x.category), monthName(x.at.slice(0, 7)), dm(x.at)].join(' ').toLowerCase(), n = String(x.amount); return W.every((w) => t.includes(w) || (/^[\d,.]+$/.test(w) && n.startsWith(w.replace(/,/g, '')))); });
}
SH.find = () => {
  const L = found(), some = ui.allFound ? L : L.slice(0, 40), sum = (d) => Math.round(L.reduce((n, x) => { const v = flow(x); return v * d > 0 ? n + v * d : n; }, 0)), o = sum(-1), i = sum(1), any = !!F.q.trim();
  return { title: 'ค้นหารายการ', rec: 'calm', tall: true, top: `<input class="in" id="fq" data-f="q" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="ค้นหา" placeholder="ชื่อร้าน หมวด หรือจำนวนเงิน" value="${esc(F.q)}">`,
    body: `<p class="dy fnd" role="status">${!any ? 'ล่าสุด' : L.length ? [`${L.length}\u00a0รายการ`, o ? `จ่าย\u00a0${whole(o)}` : '', i ? `รับ\u00a0${whole(i)}` : ''].filter(Boolean).join(' · ') : `ไม่พบ "${esc(F.q.trim())}"`}</p>${L.length ? `<div class="box">${some.map((x) => moneyRow(x, wdm(x.at) + yearOf(x.at), 'hit:')).join('')}</div>` : ''}${L.length > some.length ? `<button class="more" data-a="allfound:1">ดูทั้งหมด ${L.length} รายการ${IC.down}</button>` : ''}` };
};
/** A source that has fallen silent looks like a month with little spending. Shown only when it is late. */
const quiet = () => { const p = S.sources?.photos, e = S.sources?.mail; return p?.late ? note(`ไม่มีสลิปส่งมา ${p.days} วัน เปิดแอปคำสั่งลัด แล้วกดรัน "DooTang เก็บสลิป" หนึ่งครั้ง`) : e?.late ? note(`ไม่ได้อ่านอีเมลมา ${e.days} วัน`, 'sync:1', syncing ? 'กำลังโหลด' : 'ลองใหม่', syncing) : ''; };
V.cash = () => {
  const m = monthOn(), got = moneyOf(m), M = got || [], any = S.money.length || (S.moneyFirst || m) < m || m < monthNow(), c = sums(M), ds = [...new Set(M.map((x) => x.at.slice(0, 10)))], first = S.moneyFirst || (S.money.length ? S.money[S.money.length - 1].at.slice(0, 7) : m), U = unread(), more = U.length - 3, A = passed();
  const wait = !got && (older[m]?.err ? '<p class="nt">โหลดข้อมูลเดือนนี้ไม่สำเร็จ</p><div class="bs pg"><button class="bt" data-a="mm:0">ลองใหม่</button></div>' : '<p class="nt">กำลังโหลด</p>');
  const row = (x) => moneyRow(x, ['slip', 'bank', 'mail'].includes(x.source) || x.seen ? x.at.slice(11, 16) : '');
  // Without income "left" would only repeat what was spent.
  const none = c.i <= 0 && c.inv >= 0, [name, n] = none ? ['ใช้ไป', c.o] : c.left < 0 ? ['ใช้เกินรายรับ', -c.left] : ['เหลือ', c.left], shownCats = rounded(c.cats.map(([, v]) => v)), pc = (v) => { const p = v / c.o * 100; return p < 1 ? 'ไม่ถึง 1%' : nf(p) + '%'; };
  return `${hd()}<section class="card"><div class="hero ${any ? '' : 'em0'}">${any ? `<div class="mn"><button data-a="mm:-1" ${m <= first ? 'disabled' : ''} aria-label="เดือนก่อนหน้า">${IC.left}</button><p data-v="${m}">${monthName(m)} ${name}</p><button data-a="mm:1" ${m >= monthNow() ? 'disabled' : ''} aria-label="เดือนถัดไป">${IC.right}</button></div><strong class="k ${!none && c.left < 0 ? 'dn' : ''}" ${wait ? '' : `data-n="${Math.round(n)}" data-v="${m}"`}>${wait ? '<span class="sk"></span>' : cur(n)}</strong><p>${wait ? '&nbsp;' : none ? (c.inv > 0 ? `ลงทุน ${whole(c.inv)}` : m === monthNow() ? 'เดือนนี้ยังไม่มีรายรับ' : 'ไม่มีรายรับ') : `${c.left < 0 ? '' : 'จาก'}รายรับ ${whole(c.i)}`}</p>` : '<strong class="k">ยังไม่มีรายการ</strong><p>แอปเก็บให้เองจากอีเมลธนาคารและสลิป หรือจะเพิ่มเองก็ได้</p>'}</div>${wait ? '' : split(c)}<button class="go" data-a="newmoney:1">เพิ่มรายการ</button></section>
  ${m === monthNow() ? quiet() + bigAsk() : ''}${U.length && m === monthNow() ? sec('unread', 'รอตรวจสอบ', `<span>${U.length} รายการ</span>`) + `<div class="ls">${(ui.allUnread ? U : U.slice(0, 3)).map((x) => `<div class="r ub" data-key="u-${esc(x.id)}"><button data-a="open:${esc(x.id)}"><span class="cut">${esc(x.text)}</span><small>${when(x.at)} ${x.source === 'dime' ? 'แตะเพื่อแก้' : 'แตะเพื่อบันทึก'}</small></button>${wb('lk', 'drop:' + x.id, 'ลบ', false, 'ลบ ' + x.text.slice(0, 40))}</div>`).join('')}${more > 0 && !ui.allUnread ? `<button class="more" data-a="allunread:1">อีก ${more} รายการ${IC.down}</button>` : ''}</div>` : ''}
  ${A.length && m === monthNow() ? sec('aside', 'อาจเป็นโฆษณา', `<span>${A.length} รายการ</span>`) + `<div><p class="dy">ถ้าเป็นรายการจริง แตะเพื่อบันทึก ที่เหลือลบเองใน 30 วัน</p><div class="ls">${A.map((x) => `<div class="r ub" data-key="a-${esc(x.id)}"><button data-a="open:${esc(x.id)}"><span class="cut">${esc(x.text)}</span><small>${when(x.at)}</small></button></div>`).join('')}</div></div>` : ''}
  ${c.cats.length ? sec('cats', 'แยกตามหมวด') + `<div class="ls kt">${c.cats.map(([n, v], i) => `<button class="r" data-a="catlist:${esc(n)}">${emC(n)}<span><b>${esc(n)}</b><span class="bar"><i style="transform:translateX(${((Math.max(.02, v / c.o) - 1) * 100).toFixed(1)}%);background:${(EM[n] || EM['อื่นๆ'])[2] || '#8f9ab0'}"></i></span></span><span><b>${whole(shownCats[i])}</b><small>${pc(v)}</small></span></button>`).join('')}</div>` : ''}
  ${ds.length ? sec('list', 'รายการทั้งหมด') + `<div>${ds.map((d) => `<p class="dy">${when(d)}</p><div class="ls">${M.filter((x) => x.at.startsWith(d)).map(row).join('')}</div>`).join('')}</div>` : wait || (any ? `<p class="nt">${m === monthNow() ? 'เดือนนี้ยังไม่มีรายการ' : 'ไม่มีรายการในเดือนนี้'}</p>` : '')}`;
};

/* ---------- the recorder ---------- */
const chip = (on, a, t) => `<button class="${on ? 'on' : ''}" aria-pressed="${!!on}" data-a="${esc(a)}"><span class="tx">${t}</span></button>`;
const cs = (k, L) => `<div class="cs" data-k="${k}">${L.join('')}</div>`;
/** The amount as it is being typed, so "12." and "12.5" stay readable. */
/** `hints`: what was charged before, one tap instead of typing it. They stand where the label is, while the keypad is open. */
const amount = (label, hints = []) => `${F.pad && hints.length ? `<div class="hn" data-key="hn"><span>ครั้งก่อน</span>${hints.map((n) => `<button data-a="amt:${n}">${baht(n)}</button>`).join('')}</div>` : ''}<button class="am" data-a="pad:1" aria-expanded="${!!F.pad}" aria-label="${label} ${+F.amt ? baht(+F.amt) : 'ยังไม่ได้ใส่'}">${F.pad && hints.length ? '' : `<span>${label}</span>`}<strong class="${F.amt ? '' : 'no'}">${showAmt(F)}</strong></button>`;
const keys = () => (F.pad ? pad() : '');
const showAmt = (o) => { if (!o.amt) return '<span class="m"><i>฿</i>0</span>'; if (o.first) return exact(+o.amt); const [a, b] = o.amt.split('.'); return `<span class="m"><i>฿</i>${nf(+a)}${b === undefined ? '' : '.' + b}</span>`; };
const pad = () => `<div class="kp">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'ลบ'].map((k) => `<button data-a="key:${k}" ${k === 'ลบ' ? 'aria-label="ลบตัวเลข"' : k === '.' ? 'aria-label="จุดทศนิยม"' : ''}>${k === 'ลบ' ? '⌫' : k}</button>`).join('')}</div>`;
/** Days to tap, plus a calendar for any other day. `key` is the form value being set. */
function strip(key, a, b, max) {
  const on = F[key], L = []; if (on < a) L.push(on); for (let x = a; x <= b; x = add(x, 1)) L.push(x); if (on > b) L.push(on);
  return cs('d' + key, L.map((x) => `<button class="dd ${x === on ? 'on' : ''} ${x === S.today ? 'td' : ''}" aria-label="${full(x)}" aria-pressed="${x === on}" data-a="pickday:${key}:${x}"><small>${x === S.today ? 'วันนี้' : +x.slice(8) === 1 || x === on && (x < a || x > b) ? MON[monOf(x)] : WD[dow(x)]}</small>${+x.slice(8)}</button>`));
}
const other = (key, max) => `<label class="od">เลือกวันอื่น<input type="date" data-d="${key}" value="${F[key]}" ${max ? `max="${max}"` : ''} aria-label="เลือกวันอื่นจากปฏิทิน"></label>`;
/** The client's name inside a job name, but not a short name that is only part of another word. */
const named = (name, c) => { if (c.length > 3) return name.split(c).join('\u0001'); const e = c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return name.replace(new RegExp(`(^|\\s|ให้|ของ|กับ)${e}(?=$|\\s)`, 'g'), '$1\u0001'); };
/** Another client: the job name must not keep the old one. */
const setClient = (c) => { if (F.client && c && F.name) F.name = named(F.name, F.client).split('\u0001').join(c); F.client = c; };
/** Without a name the job is called after its kind and client, so that nothing has to be typed. */
const autoName = () => [F.type.trim() || (F.client ? 'งาน' : ''), F.client.trim()].filter(Boolean).join(' '), titleNow = () => F.name.trim() || autoName();
const clients = () => [...new Set([...S.jobs].sort((a, b) => (a.date < b.date ? 1 : -1)).map((j) => j.client).filter(Boolean))];
const ready = () => (F.kind === 'close' ? +F.amt > 0 : /^(job|proj)$/.test(F.kind) ? !!titleNow() : F.kind === 'lap' ? !!F.dates.length : F.kind === 'join' ? true : F.kind === 'pay' ? !!picks().length && !unsaid() : +F.amt > 0 && !!F.cat);
/** Before everything is there the button says what is missing, and a tap on it shows where. */
const lacks = () => (/^(job|proj)$/.test(F.kind) ? 'เลือกประเภทงานก่อน' : F.kind === 'money' ? (+F.amt > 0 ? 'เลือกหมวดก่อน' : 'ใส่จำนวนเงินก่อน') : F.kind === 'close' ? 'ใส่ยอดที่ได้รับ' : F.kind === 'pay' && picks().length ? 'เลือกก้อนเงินก่อน' : '');
const saveBar = (text) => `${errLine()}${ready() ? wb('go" data-key="go', 'save:1', text) : `<button class="go soft" data-key="go" data-a="need:1">${lacks() || text}</button>`}`;
act.need = () => { if (F.kind === 'pay' && picks().length) { $('.sh h3')?.scrollIntoView({ block: 'nearest', behavior: still.matches ? 'auto' : 'smooth' }); ui.shake = '.sh h3 + .box'; return; } if (F.kind === 'money' && !(+F.amt > 0)) { F.pad = true; ui.shake = '.am strong'; return; } if (/^(job|proj|money)$/.test(F.kind)) { $('.sh .ct')?.scrollIntoView({ block: 'nearest', behavior: still.matches ? 'auto' : 'smooth' }); ui.shake = '.sh .ct'; } else ui.shake = F.kind === 'lap' ? '.sh .g7' : '.sh .ck'; };
const delLink = () => (F.id ? wb('lk rd', 'del:1', 'ลบ', false, 'ลบ' + FNAME[F.kind] + 'นี้') : '');

/* Parts that the forms share. A name is a text area of one line: the phone then does not offer the owner's own address card for it. */
const nameField = (label) => `<textarea class="in one nm" id="nm" rows="1" name="search-title" data-f="name" enterkeyhint="done" autocomplete="off" spellcheck="false" aria-label="${label}" placeholder="${esc(autoName() || label)}">${esc(F.name)}</textarea>`;
/** The kinds the owner typed before stand beside the ready ones, newest first. */
const ownKinds = () => [...new Set([...S.jobs, ...(S.projects || [])].sort((a, b) => ((a.date || a.at) < (b.date || b.at) ? 1 : -1)).map((j) => j.kind).filter((k) => k && !TY.some(([t]) => t === k)))].slice(0, 8);
/** All kinds in the order they are used, so that the usual one is always among the first; the rest is behind the last button. */
const allKinds = () => { const n = {}; S.jobs.forEach((j) => { const k = kindOf(j); if (k) n[k] = (n[k] || 0) + 1; }); return [...TY.map(([t, e]) => [t, e]), ...ownKinds().map((k) => [k, OTHER[1]])].map((x, i) => [...x, i]).sort((a, b) => (n[b[0]] || 0) - (n[a[0]] || 0) || a[2] - b[2]); };
function kinds() {
  const all = allKinds(); let L = all.slice(0, 9); const more = all.slice(9);
  // The chosen one is always in sight.
  if (F.type && !F.kinding && !L.some(([t]) => t === F.type)) L = [...L.slice(0, 8), all.find(([t]) => t === F.type) || [F.type, OTHER[1]]];
  const cell = (on, a, e, t) => `<button class="${on ? 'on' : ''}" aria-pressed="${!!on}" data-a="${esc(a)}"><span>${e}</span><b>${esc(t)}</b></button>`;
  return `<div class="ct t4" role="group" aria-label="ประเภทงาน">${L.map(([t, e]) => cell(!F.kinding && t === F.type, 'type:' + t, e, KSHORT[t] || t)).join('')}${cell(F.kinding, 'kinding:1', '➕', 'อื่นๆ')}</div>${F.kinding ? `${more.length ? cs('more', more.map(([t, e]) => chip(false, 'type:' + t, `${e} ${esc(t)}`))) : ''}<textarea class="in one kd" id="kd" rows="1" data-f="type" enterkeyhint="done" autocomplete="off" maxlength="40" aria-label="ประเภทงาน" placeholder="ประเภทงาน เช่น Gaffer">${esc(F.type)}</textarea>` : ''}`;
}
function clientField() {
  const C = clients(); if (F.client && !F.typing && !C.includes(F.client)) C.unshift(F.client); const type = F.typing || !C.length;
  return `<span class="f">ลูกค้า</span>${type ? `<textarea class="in one" id="cl" rows="1" name="search-client" data-f="client" enterkeyhint="done" autocomplete="off" spellcheck="false" aria-label="ลูกค้า" placeholder="ลูกค้าหรือบริษัท">${esc(F.client)}</textarea>` : ''}${C.length ? cs('cl', [chip(F.typing, 'typing:1', '+ เพิ่มลูกค้า'), ...C.map((c) => chip(!F.typing && c === F.client, 'client:' + c, esc(c)))]) : ''}`;
}
const taxSwitch = () => `<button class="box sw tx3" role="switch" aria-checked="${!!F.tax}" data-a="taxed:1"><span>หัก ณ ที่จ่าย 3%<small>${F.tax && +F.amt ? `ได้รับจริง ${baht(Math.round(F.amt * 97) / 100)}` : 'เปิดเมื่อลูกค้าหักภาษี'}</small></span><i></i>${HX}</button>`;
const sortOf = (k) => `<div class="sg so">${[['job', 'งานทั่วไป'], ['proj', 'โปรเจกต์']].map(([v, n]) => `<button class="${k === v ? 'on' : ''}" aria-pressed="${k === v}" data-a="form:${v}">${n}${HX}</button>`).join('')}</div>`;
const srcBtn = () => (F.text ? `<button class="src ${F.open ? 'open' : ''}" aria-expanded="${!!F.open}" data-a="srcopen:1"><span>${esc(F.text)}</span></button>` : '');

SH.recjob = () => {
  const p = F.old?.own ? null : findP(F.old?.proj), hints = [...new Set(S.jobs.filter((j) => j.amount && j.id !== F.id && ((F.client && j.client === F.client) || (F.type && kindOf(j) === F.type))).map((j) => j.amount))].slice(0, 3), seg = F.id || F.inboxId ? '' : sortOf('job');
  const isPaid = F.st === 'paid', key = isPaid ? F.day : 'date', T = S.today;
  return { title: p ? p.title : F.id ? 'แก้ไขงาน' : 'เพิ่มงาน', as: 'recwork', rec: 'calm', tall: true, left: delLink(), seg, top: amount('ค่างาน', F.offers?.length ? [] : hints),
    body: `${srcBtn()}${p ? '' : `${nameField('งานอะไร')}${kinds()}${clientField()}`}
  <div class="f two">${isPaid ? `<span class="ds"><button class="${key === 'date' ? 'on' : ''}" aria-pressed="${key === 'date'}" data-a="which:date">วันงาน ${dm(F.date)}</button><button class="${key === 'paidAt' ? 'on' : ''}" aria-pressed="${key === 'paidAt'}" data-a="which:paidAt">รับเงิน ${dm(F.paidAt)}</button></span>` : `<span>วันงาน ${wdm(F.date)}</span>`}${other(key, key === 'paidAt' ? T : '')}</div>${key === 'paidAt' ? strip('paidAt', add(T, -30), T) : strip('date', add(T, -31), add(T, 45))}
  <div class="sg st3">${[['todo', 'ยังไม่เริ่ม'], ['doing', 'กำลังทำ'], ['owed', 'รอรับเงิน'], ['paid', 'รับแล้ว']].map(([k, n]) => `<button class="${F.st === k ? 'on' : ''}" aria-pressed="${F.st === k}" data-a="st:${k}">${n}</button>`).join('')}</div>${taxSwitch()}`,
    foot: `${F.offers?.length ? cs('hint', F.offers.map((n) => `<button data-a="amt:${n}">${baht(n)}</button>`)) : ''}${keys()}${saveBar(+F.amt ? 'บันทึกงาน' : 'บันทึก ใส่ราคาทีหลัง')}` };
};
SH.recmoney = () => {
  const seen = {}, R = F.id || F.dir === 'in' ? [] : S.money.filter((x) => x.direction === 'out' && !S.noSpend.includes(x.category) && x.category !== 'โอนให้คนอื่น' && (x.who || x.note) && !seen[nameOf(x)] && (seen[nameOf(x)] = 1)).slice(0, 6);
  const L = CATS[F.dir].includes(F.cat) || !F.cat ? CATS[F.dir] : [F.cat, ...CATS[F.dir]], T = S.today;
  return { title: F.id ? 'แก้ไขรายการ' : 'เพิ่มรายการ', rec: 'calm', tall: true, left: delLink(), seg: `<div class="sg">${[['out', 'รายจ่าย'], ['in', 'รายรับ']].map(([k, n]) => `<button class="${F.dir === k ? 'on' : ''}" aria-pressed="${F.dir === k}" data-a="dir:${k}">${n}${HX}</button>`).join('')}</div>`, top: amount('จำนวนเงิน'),
    body: `${srcBtn()}${F.offers?.length ? `<div class="of"><span>ยอดในข้อความ</span>${cs('offer', F.offers.map((n) => chip(+F.amt === n, 'amt:' + n, exact(n))))}</div>` : ''}<textarea class="in one" id="nm" rows="1" name="search-item" data-f="name" enterkeyhint="done" autocomplete="off" spellcheck="false" aria-label="ร้านหรือรายการ" placeholder="ร้านหรือรายการ (ไม่ใส่ก็ได้)">${esc(F.name)}</textarea>
  ${R.length && !F.text ? cs('rec', R.map((x) => `<button data-a="like:${esc(x.id)}"><span class="tx">${esc(nameOf(x))}</span> ${baht(x.amount)}</button>`)) : ''}
  <div class="ct" role="group" aria-label="หมวด">${L.map((n) => `<button class="${F.cat === n ? 'on' : ''}" aria-pressed="${F.cat === n}" data-a="cat:${esc(n)}"><span>${(EM[n] || EM['อื่นๆ'])[0]}</span>${esc(SHORT[n] || n)}</button>`).join('')}</div>
  <div class="f two"><span>วันที่ ${wdm(F.date)}</span>${other('date', T)}</div>${strip('date', add(T, -30), T)}`,
    foot: `${keys()}${saveBar('บันทึก')}` };
};

const today = () => bkk().slice(0, 10);
const blankJob = (v) => ({ kind: 'job', nid: newId(), name: '', client: '', type: '', date: today(), paidAt: today(), day: 'date', st: 'owed', stOwn: false, tax: false, amt: '', first: true, note: '', err: '', dated() { if (this.day === 'date' && !this.stOwn) this.st = this.date > S.today ? 'todo' : 'owed'; }, ...v });
const fromJob = (j) => blankJob({ name: j.title, client: j.client, type: kindOf(j), tax: !!j.tax, amt: j.amount ? String(j.amount) : '' });
const blankMoney = (v) => ({ kind: 'money', nid: newId(), dir: 'out', cat: '', name: '', date: today(), amt: '', first: true, pad: true, err: '', ...v });
/** What kind of work it is follows from its name, or from the last job for the same client, until the owner picks one. */
function guessKind() {
  if (F.id || F.typeOwn || F.kinding) return; const last = F.client && [...S.jobs].filter((j) => j.client === F.client && kindOf(j)).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  F.type = typeIn(F.name) || (last ? kindOf(last) : '');
}
typed.job = typed.proj = (k) => { if (k === 'type') F.typeOwn = true; if (k === 'name' || k === 'client') guessKind(); draw(); };

const blankProj = (v) => ({ kind: 'proj', nid: newId(), name: '', client: '', type: '', unit: 'คิว', tax: false, amt: '', first: true, pad: false, err: '', start: today(), jobs: [], ...v });
async function saveProj() {
  const f = F; if (!local && !current()) { f.err = 'โปรเจกต์ใช้ได้หลังอัปเดตโค้ดใน Google'; draw(); return; }
  const r = await submit('projSave', { id: f.id || f.nid, title: titleNow(), client: f.client.trim(), kind: f.type.trim(), unit: f.unit, rate: +f.amt || 0, tax: !!f.tax, done: !!f.done, ...(can('join') ? { start: f.start, ...(f.id ? {} : { add: f.jobs }) } : {}) }); if (!r) return;
  ui.tab = 'jobs'; act.proj(f.id || f.nid); say(r.message, r.undo); draw();
}
/** Only what was changed is sent, so values the form does not show stay as they are. */
function saveJob(got = {}, key) {
  const f = F, v = { title: titleNow(), client: f.client.trim(), amount: +f.amt || 0, date: f.date, tax: !!f.tax, kind: f.type.trim() }, state = { done: f.st === 'doing' ? 'doing' : f.st !== 'todo', paid: f.st === 'paid' };
  if (!f.id) return submit('jobAdd', { ...v, ...state, id: f.nid, note: f.note, inboxId: f.inboxId, ...(state.paid ? { paidAt: f.paidAt } : {}), ...got }, 45e3, key);
  const o = { ...f.old, tax: !!f.old.tax, kind: f.oldType }, out = {}; Object.keys(v).forEach((k) => { if (v[k] !== o[k]) out[k] = v[k]; });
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

/* ---------- one category: who the money went to, and where it belongs ---------- */
SH.cat = () => {
  const M = (moneyOf(monthOn()) || []).filter((x) => x.category === ui.cat && flow(x) < 0), G = {}; if (!M.length) return null;
  M.forEach((x) => { const n = (x.who || x.note).trim(), k = n.length > 1 ? n : ' ' + x.id; (G[k] = G[k] || { n: n || x.category, l: [], sum: 0 }).l.push(x); G[k].sum += x.amount; });
  const L = Object.entries(G).sort((a, b) => b[1].sum - a[1].sum), row = ([k, g]) => {
    const on = ui.catName === k, one = k[0] === ' ';
    return `<button class="r ${on ? 'on' : ''}" ${one ? '' : `aria-expanded="${on}"`} data-a="${one ? 'money:' + esc(g.l[0].id) : 'catname:' + esc(k)}"><span><b>${esc(g.n)}</b><small>${g.l.length > 1 ? g.l.length + ' ครั้ง' : when(g.l[0].at)}</small></span><b>${exact(Math.round(g.sum * 100) / 100)}</b></button>${on ? `<div class="mvto" data-key="to-${esc(k)}">${CATS.out.filter((c) => c !== ui.cat).map((c) => `<button data-a="sortto:${esc(c)}">${EM[c][0]} ${esc(catN(c))}</button>`).join('')}</div>` : ''}`;
  };
  return { title: catN(ui.cat), body: `<div class="sm"><strong>${cur(M.reduce((n, x) => n + x.amount, 0))}</strong><p>${monthName(monthOn())} ${M.length} รายการ</p></div><p class="nt tip">แตะชื่อเพื่อย้ายหมวด ครั้งต่อไปแอปจะจัดให้เอง</p><div class="box tr">${L.map(row).join('')}</div>` };
};

Object.assign(act, {
  asks: () => { ui.sheet = 'asks'; }, allfound: () => { ui.allFound = true; }, find: () => { F = { kind: 'find', q: '' }; ui.allFound = false; ui.sheet = 'find'; ui.focus = '#fq'; },
  // A row opened from the search goes back to it after saving.
  hit: (id) => { const q = F.q; act.money(id); F.q0 = q; },
  catlist: (v) => { ui.cat = v; ui.catName = ''; ui.sheet = 'cat'; }, catname: (v) => { ui.catName = ui.catName === v ? '' : v; },
  sortto: async (v) => { const { r, err, gone } = await write('sortto:' + v, 'sort', { who: ui.catName, category: v }); if (!gone && r) { ui.catName = ''; say(r.message, r.undo); } else if (!gone) oops(err); draw(); },
  job: (v) => { ui.sheet = 'job'; ui.id = v; }, who: (v) => { ui.who = v; }, allpaid: () => { ui.allPaid = true; }, allunread: () => { ui.allUnread = true; },
  srcopen: () => { F.open = !F.open; }, pad: () => { F.pad = !F.pad; },
  yes: (v) => { const [moneyId, jobId] = v.split(':'); tap('yes:' + v, 'match', { moneyId, jobId }, 'got'); }, no: (v) => { tap('no:' + v, 'match', { moneyId: v, jobId: '' }); },
  paid: (id) => { if (!findJ(id).amount) { act.editjob(id); F.base = formSig(F); act.st('paid'); return; } const j = findJ(id); F = closing(id); if (j.tax && !j.part && !offers({ id }).length) { tap('paid:' + id, 'jobSave', { id, paid: true, done: true }, 'got', (m) => m.replace('รับเงินแล้ว', 'รับเงินวันนี้แล้ว')); return; }  ui.sheet = 'close'; },
  part: (id) => { F = Object.assign(closing(id), { pad: true, first: true }); ui.sheet = 'part'; }, yespart: (v) => { const [moneyId, jobId] = v.split(':'); tap('yespart:' + v, 'part', { moneyId, jobId }, 'got'); },
  year: () => { ui.year = S.today.slice(0, 4); ui.others = false; ui.sheet = 'year'; }, yearto: (v) => { if (v) { ui.year = v; ui.others = false; } }, others: () => { ui.others = !ui.others; },
  gotpart: async (id) => {
    const f = F, key = 'gotpart:' + id; if (f.kind === 'job') { f.st = 'owed'; const p = saveJob({}, key); if (p && !(await p)) return; }
    const r = await submit('part', { jobId: f.id || f.nid, moneyId: id }, 45e3, key); if (!r) return; ui.sheet = ''; ui.tab = 'jobs'; say(r.message, r.undo, 'got'); draw();
  },
  backform: () => { ui.sheet = 'recjob'; F.err = ''; },
  got: async (v) => {
    const f = F, key = 'got:' + v, j = f.kind === 'close' ? findJ(f.id) : { amount: +f.amt, part: f.old?.part }, had = j.part || 0, L = offers(asJob());
    // With nothing on record to choose from, no income is named: Google then still asks when money has come in meanwhile.
    const got = v !== 'full' && v !== 'tax' ? { moneyId: v } : L.length ? { income: r2(v === 'full' ? j.amount - had : j.amount * .97 - had), ...(v === 'tax' ? { tax: true } : {}), ...noneOf(L) } : { tax: v === 'tax' };
    const r = await (f.kind === 'close' ? submit('jobSave', { id: f.id, paid: true, done: true, ...(got.moneyId ? {} : { paidAt: f.paidAt }), ...got }, 45e3, key) : saveJob(got, key));
    if (!r) return; ui.tab = 'jobs'; say(r.message, r.undo, 'got'); draw();
  }, begin: (id) => { tap('begin:' + id, 'jobSave', { id, done: 'doing' }); }, form: (k) => { if (F.kind === k) return; const { kept } = F; finished(F); const { name, client, type, typeOwn, kinding, typing, tax, taxOwn, amt } = F, keep = { name, client, type, typeOwn, kinding, typing, tax, taxOwn, amt, pad: F.pad }; F = { ...(k === 'proj' ? blankProj(keep) : blankJob(keep)), base: formSig(k === 'proj' ? blankProj() : blankJob()), kept }; ui.sheet = k === 'proj' ? 'recproj' : 'recjob'; },
  proj: (id) => { if (ui.pid !== id) ui.allLaps = false; ui.pid = id; ui.sheet = 'proj'; }, alllaps: () => { ui.allLaps = true; }, unit: (v) => { F.unit = v; }, ended: () => { F.done = !F.done; },
  editproj: (id) => { const p = findP(id); F = blankProj({ id, name: p.title, client: p.client, type: p.kind, unit: p.unit, amt: p.rate ? String(p.rate) : '', tax: !!p.tax, done: !!p.done, start: (p.at || today()).slice(0, 10) }); ui.sheet = 'recproj'; },
  join: (id) => { if (id) { const L = lapsOf(findP(id)).filter((j) => j.own).map((j) => j.id); F = { kind: 'join', proj: id, jobs: L, had: L, err: '' }; } ui.sheet = 'join'; }, joinjob: (id) => { F.jobs = F.jobs.includes(id) ? F.jobs.filter((x) => x !== id) : [...F.jobs, id]; }, jwho: (v) => { F.jwho = v; }, jall: () => { F.jall = true; }, joined: () => { fromChosen(); ui.sheet = 'recproj'; },
  lap: (id) => { const p = findP(id), L = rounds(lapsOf(p)), T = today(); F = { kind: 'lap', proj: id, m: T.slice(0, 7), dates: L.some((j) => j.date === T) ? [] : [T], amt: String(L[0]?.amount || p.rate || ''), first: true, pad: false, err: '' }; ui.sheet = 'lap'; },
  lapm: (n) => { F.m = shiftM(F.m, +n); }, lapday: (d) => { F.dates = F.dates.includes(d) ? F.dates.filter((x) => x !== d) : [...F.dates, d]; },
  pay: (id) => { F = { kind: 'pay', proj: id, off: {}, paidAt: today(), amt: '', err: '' }; ui.sheet = 'pay'; }, paylap: (id) => { F.off[id] = !F.off[id]; F.none = false; F.money = null; }, none: (v) => { F.none = !!v; }, backpay: () => { ui.sheet = 'pay'; },
  payless: (id) => { F.pick = id; ui.sheet = 'rest'; }, payrest: (v) => act.paywith(F.pick, !!v, 'payrest:' + v),
  // Two payments for the same rounds: the first with the rest written down, then the second takes the place of that rest.
  payboth: async (id) => {
    const f = F, q = asLaps(), key = 'payboth:' + id, a = await submit('lapPaid', { ...q, moneyId: f.pick, rest: true, paidAt: f.paidAt }, 45e3, key); if (!a) return;
    const { r: b, err } = await write(key, 'lapPaid', { ...q, moneyId: id }); act.proj(f.proj); if (!b) { oops(err); draw(); return; }
    const had = new Set([...(a.undo.added?.money || []), ...a.undo.rows.map((x) => x.row?.id || x.id)]); say(`รับเงินแล้ว ${q.ids.length} ${wordOf(findP(f.proj))}`, { ...a.undo, rows: [...a.undo.rows, ...b.undo.rows.filter((x) => !had.has(x.row?.id || x.id))] }, 'got'); draw();
  },
  paywith: (id, rest, key) => { const f = F; submit('lapPaid', { ...asLaps(), moneyId: id, ...(rest ? { rest, paidAt: f.paidAt } : {}) }, 45e3, key || 'paywith:' + id).then((r) => { if (r) { act.proj(f.proj); say(r.message, r.undo, 'got'); draw(); } }); },
  yeslaps: (id) => { const m = S.matches.find((x) => x.moneyId === id); tap('yeslaps:' + id, 'lapPaid', { ids: m.laps, moneyId: id }, 'got'); },
  chasep: (id) => { const p = findP(id), x = lapSum(p); sendChase(chaseText(`${p.title} ${x.un.length} ${wordOf(p)}`, total(x.un))); },
  myown: (who) => { tap('myown:' + who, 'sort', { who, category: 'ย้ายเงินตัวเอง' }); }, notmine: (who) => { tap('notmine:' + who, 'sort', { who, category: 'โอนให้คนอื่น' }); },
  taxed: () => { F.tax = !F.tax; F.taxOwn = true; }, done: (id) => { tap('done:' + id, 'jobSave', { id, done: true }); }, drop: (id) => { tap('drop:' + id, 'remove', { table: 'inbox', ids: [id] }); },
  chase: (id) => { const j = findJ(id); sendChase(chaseText(j.title, j.amount ? worth(j) : 0)); },
  newjob: () => { F = blankJob({ pad: true }); ui.sheet = 'recjob'; }, again: (id) => { F = fromJob(findJ(id)); F.base = formSig(F); ui.sheet = 'recjob'; },
  editjob: (id) => { const j = findJ(id), st = { todo: 'todo', doing: 'doing', unpaid: 'owed', paid: 'paid' }[j.state]; F = { ...fromJob(j), id, old: j, oldType: kindOf(j), oldSt: st, st, stOwn: true, date: j.date, paidAt: j.paid ? paidOn(j) : today(), day: j.paid ? 'paidAt' : 'date', pad: !j.amount }; ui.sheet = 'recjob'; },
  newmoney: () => { F = blankMoney(); ui.sheet = 'recmoney'; },
  money: (id) => { const x = findM(id); F = blankMoney({ id, old: x, dir: x.direction, cat: x.category, name: x[nameKey(x)], date: x.at.slice(0, 10), amt: String(x.amount), first: true, pad: !x.amount }); ui.sheet = 'recmoney'; },
  /** A waiting text opens the form it belongs to, with the text on screen. */
  open: (id) => {
    const x = S.inbox.find((r) => r.id === id), f = x.found;
    if (f) { F = blankJob({ inboxId: id, text: x.text, note: x.text, name: f.title, client: f.client, type: typeIn(f.title), amt: f.amount ? String(f.amount) : '', pad: !f.amount, offers: f.offers, date: f.date || today(), stOwn: !!f.state }); if (f.state) F.st = f.state; else F.dated(); ui.sheet = 'recjob'; }
    else if (x.source === 'dime' || /Executed Price|NAV|Transaction History/i.test(x.text)) act.dime(x.text, id);
    else { F = blankMoney({ inboxId: id, pad: !x.amount, text: x.text, offers: x.amounts || [], amt: x.amount ? String(x.amount) : '', ...(x.dir === 'in' ? { dir: 'in', cat: 'รายรับ' } : {}), date: x.at.slice(0, 10) }); ui.sheet = 'recmoney'; }
  },
  client: (v) => { setClient(!F.typing && F.client === v ? '' : v); F.typing = false;
    // A client who keeps tax back does so every time.
    if (!F.id && !F.taxOwn) F.tax = !!S.jobs.filter((j) => j.client === F.client && F.client).sort((a, b) => (a.date < b.date ? 1 : -1))[0]?.tax; guessKind(); }, typing: () => { if (!F.typing) { F.typing = true; F.client = ''; } ui.focus = '#cl'; }, type: (v) => { F.typeOwn = true; F.type = !F.kinding && F.type === v ? '' : v; F.kinding = false; }, kinding: () => { if (F.kinding && !F.type.trim()) { F.kinding = false; return; } if (!F.kinding) F.type = ''; F.kinding = true; ui.focus = '#kd'; },
  pickday: (v) => { const [k, d] = v.split(':'); F[k] = d; if (k === 'start') F.startOwn = true; F.dated?.(); }, which: (v) => { F.day = v; }, st: (v) => { F.st = v; F.stOwn = true; F.day = v === 'paid' ? 'paidAt' : 'date'; },
  dir: (v) => { if (F.dir === v) return; F.dir = v; F.cat = F.old && F.old.direction === v ? F.old.category : v === 'in' ? 'รายรับ' : ''; }, cat: (v) => { F.cat = v; },
  like: (id) => { const x = S.money.find((m) => m.id === id); Object.assign(F, { name: nameOf(x), cat: x.category, amt: String(x.amount), first: true }); }, amt: (v) => { F.amt = v; F.first = true; },
  key: (k) => {
    const o = F.kind === 'round' ? F.rows[F.sel] : F;
    const no = () => { ui.shake = F.kind === 'round' ? '.r.on .n' : '.am strong'; };
    if (k === 'ลบ') { if (!o.amt) no(); o.amt = o.amt.slice(0, -1); o.first = false; return; }
    const b = o.first ? '' : o.amt, n = k === '.' ? (b.includes('.') ? b : (b || '0') + '.') : (b === '0' ? '' : b) + k; o.first = false;
    if (/^\d{0,8}(\.\d{0,2})?$/.test(n) && n !== b) { o.amt = n; ui.bump = F.kind === 'round' ? '.r.on .n' : '.am strong'; } else no();
  },
  save: async () => {
    const f = F;
    if (f.kind === 'round') return nextRound(f, submit('planBuy', { month: f.month, ...(f.sent ? { date: f.date } : {}), rows: f.rows.map((r) => ({ symbol: r.symbol, amount: +r.amt || 0 })) }, 240e3));
    if (f.kind === 'plan') return savePlan();
    if (f.kind === 'dime') return saveDime();
    // Money that fits is already on record: ask, so that it is not counted twice.
    // That is also when a price is added later to a job closed without one.
    if (f.kind === 'job' && f.st === 'paid' && (f.oldSt !== 'paid' || (!f.old.amount && !f.old.got)) && +f.amt && offers(asJob()).length) { f.none = false; ui.sheet = 'close'; return; }
    if (f.kind === 'proj') return saveProj();
    if (f.kind === 'join') { const add = f.jobs.filter((x) => !f.had.includes(x)), out = f.had.filter((x) => !f.jobs.includes(x)); if (!add.length && !out.length) { act.proj(f.proj); return; } const r = await submit('join', { proj: f.proj, add, out }); if (r) { act.proj(f.proj); say(r.message, r.undo); } draw(); return; }
    if (f.kind === 'close') { const r = await submit('part', { jobId: f.id, amount: +f.amt, date: f.paidAt }); if (r) { act.job(f.id); say(r.message, r.undo, 'got'); } draw(); return; }
    if (f.kind === 'lap' || f.kind === 'pay') { const r = await (f.kind === 'lap' ? submit('lapAdd', { proj: f.proj, dates: f.dates, amount: +f.amt || 0 }) : submit('lapPaid', { ...asLaps(), paidAt: f.paidAt, ...noneOf(offers(asLaps())) })); if (r) { act.proj(f.proj); say(r.message, r.undo, f.kind === 'pay' ? 'got' : 'ok'); } draw(); return; }
    const work = f.kind === 'job' ? saveJob() : saveMoney();
    if (!work) { finished(f); ui.sheet = ''; return; }
    const r = await work; if (!r) return;
    ui.tab = f.kind === 'job' ? 'jobs' : 'cash'; if (f.kind === 'money' && !f.id) ui.mm = f.date.slice(0, 7); if (f.q0 !== undefined) { F = { kind: 'find', q: f.q0 }; ui.sheet = 'find'; }
    say(r.message, r.undo, f.kind === 'job' && f.st === 'paid' && f.oldSt !== 'paid' ? 'got' : 'ok'); draw();
  },
  del: async () => { const f = F, r = await submit('remove', { table: { job: 'jobs', proj: 'projects' }[f.kind] || 'money', ids: [f.id] }, 45e3, 'del:1'); if (r) say('ลบแล้ว', r.undo); draw(); },
  mm: (v) => { ui.mm = shiftM(monthOn(), +v); if (older[ui.mm]?.err) delete older[ui.mm]; if (ui.mm === monthNow()) ui.mm = ''; }
});
