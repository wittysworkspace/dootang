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
const jr = (j, sub, a = 'job:' + j.id) => `<button class="r" ${/^yes/.test(a) ? `data-w ${busy ? 'disabled' : ''}` : ''} data-a="${esc(a)}">${emJ(j)}<span><b>${esc(j.title)}</b><small>${[esc(forWho(j)), sub, j.tax && j.amount ? 'หัก\u00a03%' : '', from(j)].filter(Boolean).join(' · ')}</small></span><b>${busy === a ? 'กำลังบันทึก' : price(j)}</b></button>`;
const waitText = (j) => `<span class="${j.age > 30 ? 'dn' : ''}">${j.age > 0 ? `ค้าง\u00a0${j.age}\u00a0วัน` : 'เสร็จวันนี้'}</span>`;
const dueText = (j) => { const n = days(j.date, S.today); return n < 0 ? `<span class="dn">เลยกำหนด\u00a0${-n}\u00a0วัน</span>` : when(j.date) + (n ? ` อีก\u00a0${n}\u00a0วัน` : ''); };
const isWork = (x) => x.source === 'line' || x.source === 'quote', waiting = () => S.inbox.filter(isWork), unread = () => S.inbox.filter((x) => !isWork(x) && !x.skip), passed = () => S.inbox.filter((x) => x.skip);

/** A question for the owner. "Yes" is tinted and "no" is plain: solid blue is only for the page's own main button. */
const qa = (key, title, side, body, no, yes) => `<div class="qa" data-key="${esc(key)}"><header><b>${title}</b><span>${side}</span></header>${body}<div class="bs">${no}${yes}</div></div>`;
/** Money that came in and may belong to a job. */
function matchCard(m) {
  if (m.laps) { const p = findP(m.proj); return !p ? '' : qa('m-' + m.moneyId, `เงินเข้า ${whole(m.amount)}`, when(m.at), `<p>${m.who ? esc(m.who) + ' ' : ''}ใช่ค่า ${m.laps.length} ${p.unit}ที่ค้างอยู่ของงานนี้ไหม</p><div class="in1">${jr({ ...p, amount: m.amount, tax: false, source: '' }, `${m.laps.length} ${p.unit}`, 'proj:' + p.id)}</div>`, wb('bt no', 'no:' + m.moneyId, 'ไม่ใช่'), wb('bt', 'yeslaps:' + m.moneyId, 'ใช่ รับเงินแล้ว')); }
  const one = m.jobs.length === 1, j = m.jobs[0];
  // A job closed by hand already has its income written down; the bank's row then takes its place.
  const ask = !one ? 'เป็นค่างานไหน' : j.closed ? 'ใช่เงินก้อนที่บันทึกไว้แล้วไหม' : j.withheld ? 'ใช่ค่างานนี้ไหม ยอดตรงกับหลังหัก 3%' : 'ใช่ค่างานนี้ไหม';
  const sub = (x) => { const j = findJ(x.id); return x.closed ? `บันทึกไว้ ${whole(x.closed)}` : j?.proj ? `${unitOf(j)} ${dm(j.date)}` : ''; };
  return qa('m-' + m.moneyId, `เงินเข้า ${whole(m.amount)}`, when(m.at), `<p>${m.who ? esc(m.who) + ' ' : ''}${ask}</p><div class="in1">${m.jobs.map((x) => jr(findJ(x.id) || { ...x, source: '' }, sub(x), one ? 'job:' + x.id : `yes:${m.moneyId}:${x.id}`)).join('')}</div>`,
    wb('bt no', 'no:' + m.moneyId, one ? 'ไม่ใช่' : 'ไม่ใช่สักงาน'), one ? wb('bt', `yes:${m.moneyId}:${j.id}`, j.closed ? 'ใช่' : 'ใช่ รับเงินแล้ว') : '');
}
/** Text shared from LINE, or a quote that was mailed: what was found first, the text itself below. It becomes a job only after the owner opens and saves it. */
const lineCard = (x) => {
  const q = x.source === 'quote', f = x.found || {}, facts = [f.client, f.date ? dm(f.date) : ''].filter(Boolean).map(esc).join(' ');
  return qa('i-' + x.id, esc(f.title || 'งานจาก LINE'), f.amount ? whole(f.amount) : when(x.at), `${facts ? `<p>${facts}</p>` : ''}<p class="${q ? '' : 'cut'}">${q ? 'ส่งใบเสนอราคาแล้ว ลูกค้าตกลงไหม' : esc(x.text)}</p>`,
    wb('bt no', 'drop:' + x.id, q ? 'ไม่ได้งาน' : 'ไม่ใช่งาน'), `<button class="bt" data-a="open:${esc(x.id)}">${q ? 'ตกลงแล้ว' : 'เพิ่มเป็นงาน'}</button>`);
};
const asks = () => [...S.matches.filter((m) => !m.laps || findP(m.proj)).map((m) => () => matchCard(m)), ...waiting().map((x) => () => lineCard(x))];
/** Only the first question is open. The others wait behind it, and the edge below says how many. */
function askList() {
  const L = asks(), n = L.length; if (!n) return '';
  return `<div class="qs">${(ui.allAsk ? L : L.slice(0, 1)).map((f) => f()).join('')}${n > 1 ? `<button class="more ${ui.allAsk ? 'up1' : 'back'}" data-a="allask:1" data-key="allask">${ui.allAsk ? 'ซ่อน' : `อีก ${n - 1} รายการ`}${IC.down}</button>` : ''}</div>`;
}

const CAP = 8;
/** The client being looked at, for waiting, coming and paid jobs alike. */
const picked = () => (S.jobs.some((j) => j.client === ui.who) ? ui.who : ''), mine = (l) => { const p = picked(); return p ? l.filter((j) => j.client === p) : l; };
const together = (l) => { const G = new Map(); l.forEach((j) => { const k = findP(j.proj) ? j.proj + paidOn(j) : j.id; G.set(k, [...(G.get(k) || []), j]); }); return [...G.values()]; };
function paidList() {
  const every = paid(), pick = picked(), L = mine(every), some = ui.allPaid || pick ? L : L.slice(0, CAP), yr = total(L.filter((j) => paidOn(j).startsWith(S.today.slice(0, 4))));
  if (!L.length) return '';
  const months = [...new Set(some.map((j) => paidOn(j).slice(0, 7)))];
  return sec('paid', 'รับเงินแล้ว', `<span>${pick ? 'รวม ' + whole(total(L)) : yr ? 'ปีนี้ ' + whole(yr) : ''}</span>`) + `<div>${months.map((m) => { const all = L.filter((j) => paidOn(j).startsWith(m)); return `<p class="dy two"><span>${monthName(m)}</span><span>${whole(total(all))}</span></p><div class="ls">${together(some.filter((j) => paidOn(j).startsWith(m))).map((l) => (l.length > 1 ? jr({ ...l[0], amount: total(l), due: total(l), got: 0 }, `${l.length} ${unitOf(l[0])} ${wdm(paidOn(l[0]))}`, 'proj:' + l[0].proj) : jr(l[0], wdm(paidOn(l[0]))))).join('')}</div>`; }).join('')}${L.length > some.length ? `<button class="more" data-a="allpaid:1">ดูทั้งหมด ${L.length} งาน${IC.down}</button>` : ''}</div>`;
}
/** What came in for work, month by month. The bars give the page its weight at the top, as the line does for the portfolio. */
const BARS = 6;
function income(L) {
  const M = []; let m = monthNow(); for (let i = 0; i < BARS; i++) { M.unshift(m); m = add(m + '-01', -1).slice(0, 7); }
  const V = M.map((k) => total(L.filter((j) => paidOn(j).startsWith(k)))), top = Math.max(...V); if (!top) return '';
  const y = S.today.slice(0, 4), inY = total(L.filter((j) => paidOn(j).startsWith(y)));
  return `<div class="inc"><p><span>รับเงินแล้ว</span>${inY ? `<span>ปีนี้ <b>${whole(inY)}</b></span>` : ''}</p><div class="bars" role="img" aria-label="${M.map((k, i) => `${monthName(k)} ${whole(V[i])}`).join(' ')}">${M.map((k, i) => `<div class="${k === monthNow() ? 'on' : ''}"><b>${V[i] ? '฿' + short(V[i]) : ''}</b><i style="height:${V[i] ? Math.max(6, Math.round(V[i] / top * 64)) : 2}px"></i><small>${MON[monOf(k)]}</small></div>`).join('')}</div></div>`;
}
/** Unpaid work, oldest first. The unpaid rounds of a long job are one row, so that these rows add up to the figure at the top. */
const owedRows = (l) => { const G = new Map(); l.forEach((j) => { const k = findP(j.proj) ? j.proj : j.id; G.set(k, [...(G.get(k) || []), j]); }); return [...G.values()]; };
const owedRow = (l) => (l.length > 1 ? jr({ ...l[0], amount: total(l), due: total(l), got: 0 }, `${l.length}\u00a0${unitOf(l[0])} ${waitText(l[0])}`, 'proj:' + l[0].proj) : jr(l[0], waitText(l[0])));
V.jobs = () => {
  const alone = (l) => l.filter((j) => !findP(j.proj)), O = owed(), G = alone(soon('doing')), T = alone(soon('todo')), none = O.filter((j) => !j.amount).length, who = clients(), pick = picked(), o = owedRows(mine(O)), g = mine(G), t = mine(T), P = projs().filter((p) => !pick || p.client === pick);
  const n = owedRows(O).length, sub = [O.length ? `จาก ${n} งาน` : 'ไม่มียอดค้างรับ', O.length && O[0].age > 0 ? `นานสุด ${O[0].age} วัน` : '', none ? `ยังไม่ใส่ราคา ${none} งาน` : ''].filter(Boolean).join(' · ');
  const doing = (j) => `<span class="go2">กำลังทำ</span> · ${dueText(j)}`;
  return `${hd()}<section class="card"><div class="hero ${S.jobs.length || P.length ? '' : 'em0'}">${S.jobs.length || P.length ? `<p>เงินค้างรับ</p><strong class="k" data-n="${total(O)}">${cur(total(O))}</strong><p>${sub}</p>${income(paid())}` : '<strong class="k">ยังไม่มีงาน</strong><p>เพิ่มงานแรก แล้วแอปจะคอยดูให้ว่างานไหนยังไม่ได้เงิน</p>'}</div><button class="go" data-a="newjob:1">เพิ่มงาน</button></section>
  ${askList()}
  ${who.length > 1 ? `<div class="cs wh" data-k="who">${chip(!pick, 'who:', 'ทั้งหมด')}${who.map((c) => chip(c === pick, 'who:' + c, esc(c))).join('')}</div>` : ''}
  ${o.length ? sec('owed', 'รอรับเงิน', pick && o.length > 1 ? `<span>${whole(total(mine(O)))}</span>` : '') + `<div class="ls">${o.map(owedRow).join('')}</div>` : pick ? `<p class="nt">${esc(pick)} ไม่มียอดค้างรับ</p>` : ''}
  ${g.length + t.length ? sec('todo', 'งานในมือ') + `<div class="ls">${g.map((j) => jr(j, doing(j))).join('')}${t.map((j) => jr(j, dueText(j))).join('')}</div>` : ''}
  ${P.length ? sec('projs', 'งานยาว') + `<div class="ls">${P.map(projRow).join('')}</div>` : ''}
  ${paidList()}`;
};

/* ---------- long jobs: one project, many rounds, each a job of its own with its day, price and payment ---------- */
const findP = (id) => (id ? (S.projects || []).find((p) => p.id === id) : null), unitOf = (j) => findP(j.proj)?.unit || 'งาน', lapsOf = (p) => S.jobs.filter((j) => j.proj === p.id).sort((a, b) => (a.date < b.date ? 1 : -1));
const projs = () => [...(S.projects || [])].sort((a, b) => a.done - b.done || (a.at < b.at ? 1 : -1));
const lapSum = (p) => { const L = lapsOf(p), un = L.filter((j) => j.state === 'unpaid'), ok = L.filter((j) => j.paid), next = L.filter((j) => !j.paid && j.state !== 'unpaid'); return { L, un, ok, next, did: un.length + ok.length }; };
const projRow = (p) => { const x = lapSum(p), last = x.L.find((j) => j.paid || j.state === 'unpaid'); return `<div class="r ub pj" data-key="p-${esc(p.id)}"><button data-a="proj:${esc(p.id)}">${emJ(p)}<span><b>${esc(p.title)}</b><small>${[p.done ? 'จบแล้ว' : '', x.did ? `ทำแล้ว\u00a0${x.did}\u00a0${p.unit}` : 'ยังไม่มีรอบงาน', last ? `ล่าสุด\u00a0${wdm(last.date)}` : ''].filter(Boolean).join(' · ')}</small></span></button>${p.done ? '' : `<button class="bt" data-a="lap:${esc(p.id)}" aria-label="เพิ่ม${p.unit} ${esc(p.title)}">+ ${p.unit}</button>`}</div>`; };
SH.proj = () => {
  const p = findP(ui.pid); if (!p) return null; const x = lapSum(p), some = ui.allLaps ? x.L : x.L.slice(0, 24), months = [...new Set(some.map((j) => j.date.slice(0, 7)))], col = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`;
  return { title: p.title, left: `<button class="lk" data-a="editproj:${esc(p.id)}">แก้ไข</button>`,
    body: `<div class="sm"><strong>${cur(total(x.un))}</strong><p>${x.un.length ? `ค้างรับ ${x.un.length} ${p.unit}` : 'ไม่มีเงินค้างรับ'}${p.client ? ' · ' + esc(p.client) : ''}</p>${x.un.length ? `<button class="lk" data-a="chasep:${esc(p.id)}">ส่งข้อความทวงเงิน</button>` : ''}</div>
    <div class="box dl">${col('ทำแล้ว', `${x.did} ${p.unit}`)}${col('รับแล้ว', cur(total(x.ok)))}${col('ยอดรวม', cur(total(x.ok) + total(x.un)))}${col('จองไว้', `${x.next.length} ${p.unit}`)}</div>
    ${months.map((m) => `<h3>${monthName(m)}</h3><div class="box tr">${some.filter((j) => j.date.startsWith(m)).map((j) => `<button class="r" data-a="job:${esc(j.id)}"><span><b>${wdm(j.date)}</b><small>${j.paid ? `รับแล้ว ${dm(paidOn(j))}` : j.state === 'unpaid' ? waitText(j) : j.date > S.today ? 'จองไว้' : 'ยังไม่เสร็จ'}</small></span><b class="${j.paid ? 'up' : ''}">${price(j)}</b></button>`).join('')}</div>`).join('') || `<p class="nt tip">แตะ "เพิ่ม${p.unit}" แล้วเลือกวันได้ทีละหลายวัน แอปจะรวมเงินให้เอง</p>`}${x.L.length > some.length ? `<button class="more" data-a="alllaps:1">ดูทั้งหมด ${x.L.length} ${p.unit}${IC.down}</button>` : ''}`,
    foot: `<div class="bs"><button class="bt ${x.un.length ? '' : 'a'}" data-a="lap:${esc(p.id)}">เพิ่ม${p.unit}</button>${x.un.length ? `<button class="bt a" data-a="pay:${esc(p.id)}">รับเงินแล้ว</button>` : ''}</div>` };
};
/** Days are tapped on a month, as many as there were. Days that have a round already are marked. */
SH.lap = () => {
  const p = findP(F.proj); if (!p) return null; const has = new Set(lapsOf(p).map((j) => j.date)), n = F.dates.length, m = F.m;
  return { title: `เพิ่ม${p.unit}`, rec: 'calm', top: amount(p.unit === 'คิว' ? 'ค่าตัวต่อคิว' : `ยอดต่อ${p.unit}`), left: `<button class="lk" data-a="proj:${esc(p.id)}">กลับ</button>`,
    body: `<div class="mn mo"><button data-a="lapm:-1" aria-label="เดือนก่อนหน้า">${IC.left}</button><b data-v="${m}">${monthName(m)}</b><button data-a="lapm:1" aria-label="เดือนถัดไป">${IC.right}</button></div>
    <div class="box g7">${['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'].map((q) => `<span>${q}</span>`).join('')}${weeks(m).flat().map((d) => (!d ? '<i></i>' : `<button class="${F.dates.includes(d) ? 'on' : ''} ${has.has(d) ? 'has' : ''} ${d === S.today ? 'td' : ''}" aria-pressed="${F.dates.includes(d)}" ${has.has(d) ? 'disabled' : ''} aria-label="${full(d)}${has.has(d) ? ' มีแล้ว' : ''}" data-a="lapday:${d}">${+d.slice(8)}</button>`)).join('')}</div>
    <p class="nt tip">แตะได้หลายวัน วันที่ยังไม่ถึงจะเป็นการจองไว้</p>`,
    foot: `${keys()}${saveBar(n ? `เพิ่ม ${n} ${p.unit}${+F.amt ? ' รวม ' + baht(F.amt * n) : ''}` : 'เลือกวันก่อน')}` };
};
const owedLaps = () => lapSum(findP(F.proj)).un.slice().reverse(), picks = () => owedLaps().filter((j) => !F.off[j.id]);
SH.pay = () => {
  const p = findP(F.proj); if (!p) return null; const U = owedLaps(), on = picks(), sum = total(on), M = S.free.filter((m) => sum > 0 && Math.abs(m.amount - sum) <= 1 && days(m.at, S.today) > -60);
  return { title: 'รับเงินแล้ว', rec: 'calm', left: `<button class="lk" data-a="proj:${esc(p.id)}">กลับ</button>`,
    body: `<div class="sm"><strong>${cur(sum, 0, dec(sum))}</strong><p>${on.length} จาก ${U.length} ${p.unit}</p></div><div class="box tr">${U.map((j) => `<button class="r ck" role="checkbox" aria-checked="${!F.off[j.id]}" data-a="paylap:${esc(j.id)}"><i>${F.off[j.id] ? '' : IC.check}</i><span>${wdm(j.date)}</span><b>${price(j)}</b></button>`).join('')}</div>
    ${M.length ? `<h3>เงินเข้าที่ยอดตรงกัน แตะถ้าใช่ก้อนนี้</h3><div class="box tr">${M.slice(0, 3).map((m) => `<button class="r" data-w ${busy ? 'disabled' : ''} data-a="paywith:${esc(m.id)}"><span><b>${esc(m.who || 'เงินเข้า')}</b><small>${when(m.at)}</small></span><b>${exact(m.amount)}</b></button>`).join('')}</div>` : ''}
    <div class="f two"><span>ได้เงินวันที่ ${wdm(F.paidAt)}</span>${other('paidAt', S.today)}</div>${strip('paidAt', add(S.today, -30), S.today)}`,
    foot: saveBar(on.length ? `รับเงินแล้ว ${baht(sum)}` : `เลือก${p.unit}ที่ได้เงิน`) };
};
SH.recproj = () => ({ title: F.id ? 'แก้ไขงานยาว' : 'เพิ่มงาน', as: 'recwork', rec: 'calm', tall: true, left: delLink(), seg: F.id ? '' : sortOf('proj'), top: amount(F.unit === 'คิว' ? 'ค่าตัวต่อคิว' : `ยอดต่อ${F.unit}`),
  body: `${nameField('โปรเจกต์อะไร')}${kinds()}${clientField()}
  <span class="f">คิดเงินเป็น</span><div class="sg st3">${[['คิว', 'รายคิว'], ['เดือน', 'รายเดือน'], ['งวด', 'เป็นงวด']].map(([k, n]) => `<button class="${F.unit === k ? 'on' : ''}" aria-pressed="${F.unit === k}" data-a="unit:${k}">${n}</button>`).join('')}</div>${taxSwitch()}
  ${F.id ? `<button class="box sw tx3" role="switch" aria-checked="${!!F.done}" data-a="ended:1"><span>จบโปรเจกต์แล้ว<small>ซ่อนปุ่มเพิ่ม${F.unit} ประวัติยังอยู่ครบ</small></span><i></i>${HX}</button>` : '<p class="nt tip">เปิดงานไว้ครั้งเดียว แล้วกดเพิ่มทีละรอบ เหมาะกับงานที่ทำหลายเดือน</p>'}`,
  foot: `${keys()}${saveBar(F.id ? 'บันทึก' : 'เปิดโปรเจกต์')}` });

SH.job = () => {
  const j = findJ(ui.id); if (!j) return null;
  const done = j.state === 'unpaid' || j.paid, going = j.state === 'doing', st = (ok, t, s) => `<div class="st ${ok ? '' : 'o'}"><i>${ok ? IC.check : ''}</i><span>${t}</span><span>${s}</span></div>`;
  return { title: j.title, left: `<button class="lk" data-a="editjob:${esc(j.id)}">แก้ไข</button>`,
    body: `<div class="sm"><strong>${j.amount ? exact(worth(j)) : `<button class="ask" data-a="editjob:${esc(j.id)}">ใส่ราคา</button>`}</strong>${j.tax && j.amount ? `<p>ราคาเต็ม ${baht(j.amount)} หัก ณ ที่จ่าย 3% ${baht(j.amount - j.due)}</p>` : ''}${j.title.length > 24 ? `<p>${esc(j.title)}</p>` : from(j) ? `<p>${from(j)}</p>` : ''}</div><div class="box">${st(true, 'รับงาน', esc(j.client))}${st(done || going, going ? 'กำลังทำ' : 'เริ่มงาน', going ? dueText(j) : done ? '' : dueText(j))}${st(done, 'เสร็จแล้ว', done ? dm(j.date) : '')}${st(j.paid, 'รับเงิน', j.paid ? dm(paidOn(j)) + (j.got && j.got !== j.due ? ' ได้ ' + baht(j.got) : '') : done ? waitText(j) : '')}</div>${findP(j.proj) ? `<div class="box tr"><button class="r" data-a="proj:${esc(j.proj)}"><b>ดูทั้งโปรเจกต์</b><i class="go1">${IC.right}</i></button></div>` : ''}${j.note ? `<p class="src">${esc(j.note)}</p>` : ''}`,
    foot: `<div class="bs">${j.paid && j.proj ? '' : j.paid ? `<button class="bt" data-a="again:${esc(j.id)}">เพิ่มงานแบบเดิม</button>` : done ? `<button class="bt" data-a="chase:${esc(j.id)}">ทวงเงิน</button><button class="bt a" data-a="paid:${esc(j.id)}">รับเงินแล้ว</button>` : `${going ? '' : wb('bt', 'begin:' + j.id, 'เริ่มงาน')}${wb('bt a', 'done:' + j.id, 'งานเสร็จแล้ว')}`}</div>` };
};
/** Income that is already on record and may be this job's: the whole price or 3% less, not older than 45 days before the job. The client's own name first. */
const payments = (price, date, client) => S.free.filter((m) => price > 0 && (Math.abs(price - m.amount) <= .5 || Math.abs(price * .97 - m.amount) <= 1) && days(m.at, date) > -45 && days(m.at, S.today) <= 0)
  .sort((a, b) => !!client && (String(b.who).includes(client) - String(a.who).includes(client)) || (a.at < b.at ? 1 : -1));
/** One question when a job is closed, from the job itself or from its form. */
SH.close = () => {
  const form = F.kind === 'job', j = form ? { title: titleNow(), client: F.client.trim(), amount: +F.amt, date: F.date } : findJ(F.id); if (!j || (!form && j.paid)) return null;
  const L = payments(j.amount, j.date, j.client), tax = Math.round(j.amount * 97) / 100;
  const row = (k, name, why, n) => `<button class="r" data-w ${busy ? 'disabled' : ''} data-a="${esc(k)}"><span><b>${name}</b><small>${why}</small></span><b>${busy === k ? 'กำลังบันทึก' : exact(n)}</b></button>`;
  return { title: 'ได้รับเท่าไหร่', left: `<button class="lk" data-a="${form ? 'backform:1' : 'job:' + esc(j.id)}">กลับ</button>`,
    body: `<p class="q2">${esc(j.title)}</p>${L.length ? `<h3>เงินเข้าที่ยอดตรงกัน</h3><div class="box tr">${L.map((m) => row('got:' + m.id, esc(m.who || 'เงินเข้า'), when(m.at) + yearOf(m.at) + (Math.abs(j.amount - m.amount) > .5 ? ' หัก ณ ที่จ่าย 3%' : ''), m.amount)).join('')}</div><h3>ไม่ใช่ก้อนนี้</h3>` : ''}
    <div class="box tr">${row('got:full', 'เต็มจำนวน', 'ไม่หักภาษี', j.amount)}${row('got:tax', 'หัก ณ ที่จ่าย 3%', 'ภาษี ' + baht(Math.round((j.amount - tax) * 100) / 100), tax)}</div>`,
    foot: errLine() };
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
const older = {}, moneyOf = (m) => (m >= S.moneyFrom ? S.money.filter((x) => x.at.startsWith(m)) : older[m]?.rows), findM = (id) => S.money.concat(...Object.values(older).map((o) => o.rows || [])).find((x) => x.id === id);
async function loadMonth(m) {
  const o = older[m]; if (m >= S.moneyFrom || (o && (o.wait || o.at === stamp))) return;
  const n = older[m] = { ...o, at: stamp, wait: true, err: false };
  try { n.rows = (T ? here({ action: 'month', month: m }) : await api('month', { month: m })).money; } catch { n.err = true; }
  n.wait = false; if (S && ui.tab === 'cash' && monthOn() === m) draw();
}
/** Big transfers to a person: when they went to an own account they are no spending, and the month is wrong by far. Asked once for each name. */
const BIGOUT = 10000, bigOuts = () => { const G = {}; S.money.forEach((x) => { if (x.direction === 'out' && x.category === 'โอนให้คนอื่น' && x.who && x.amount >= BIGOUT && !x.jobId && !(S.sorted || []).includes(x.who.trim())) (G[x.who.trim()] = G[x.who.trim()] || []).push(x); }); return Object.entries(G); };
function bigAsk() {
  const L = bigOuts(); if (!L.length) return ''; const [who, l] = L[0], sum = l.reduce((n, x) => n + x.amount, 0);
  return `<div class="qs">${qa('big-' + who, `โอนออก ${whole(sum)}`, l.length > 1 ? `${l.length} ครั้ง` : when(l[0].at), `<p>${esc(who)}</p><p>เป็นบัญชีของคุณเองไหม ถ้าใช่จะไม่นับเป็นรายจ่าย</p>`, wb('bt no', 'notmine:' + who, 'ไม่ใช่'), wb('bt', 'myown:' + who, 'ใช่ บัญชีตัวเอง'))}</div>`;
}
V.cash = () => {
  const m = monthOn(), got = moneyOf(m), M = got || [], any = S.money.length || (S.moneyFirst || m) < m || m < monthNow(), c = sums(M), ds = [...new Set(M.map((x) => x.at.slice(0, 10)))], first = S.moneyFirst || (S.money.length ? S.money[S.money.length - 1].at.slice(0, 7) : m), U = unread(), more = U.length - 3, A = passed();
  const wait = !got && (older[m]?.err ? '<p class="nt">โหลดข้อมูลเดือนนี้ไม่สำเร็จ</p><div class="bs pg"><button class="bt" data-a="mm:0">ลองใหม่</button></div>' : '<p class="nt">กำลังโหลด</p>');
  const row = (x) => { const n = nameOf(x), t = ['slip', 'bank', 'mail'].includes(x.source) || x.seen ? x.at.slice(11, 16) : ''; return `<button class="r" data-a="money:${esc(x.id)}">${emC(x.category)}<span><b class="one">${esc(n)}</b><small>${[n === catN(x.category) ? '' : esc(catN(x.category)), t].filter(Boolean).join(' · ')}</small></span><b class="${x.direction === 'in' ? 'up' : ''}">${x.direction === 'in' ? '+' : '−'}${cur(x.amount)}</b></button>`; };
  // Without income "left" would only repeat what was spent.
  const none = c.i <= 0 && c.inv >= 0, [name, n] = none ? ['ใช้ไป', c.o] : c.left < 0 ? ['ใช้เกินรายรับ', -c.left] : ['เหลือ', c.left], shownCats = rounded(c.cats.map(([, v]) => v)), pc = (v) => { const p = v / c.o * 100; return p < 1 ? 'ไม่ถึง 1%' : nf(p) + '%'; };
  return `${hd()}<section class="card"><div class="hero ${any ? '' : 'em0'}">${any ? `<div class="mn"><button data-a="mm:-1" ${m <= first ? 'disabled' : ''} aria-label="เดือนก่อนหน้า">${IC.left}</button><p data-v="${m}">${monthName(m)} ${name}</p><button data-a="mm:1" ${m >= monthNow() ? 'disabled' : ''} aria-label="เดือนถัดไป">${IC.right}</button></div><strong class="k ${!none && c.left < 0 ? 'dn' : ''}" ${wait ? '' : `data-n="${Math.round(n)}" data-v="${m}"`}>${wait ? '<span class="sk"></span>' : cur(n)}</strong><p>${wait ? '&nbsp;' : none ? (c.inv > 0 ? `ลงทุน ${whole(c.inv)}` : m === monthNow() ? 'เดือนนี้ยังไม่มีรายรับ' : 'ไม่มีรายรับ') : `${c.left < 0 ? '' : 'จาก'}รายรับ ${whole(c.i)}`}</p>` : '<strong class="k">ยังไม่มีรายการ</strong><p>แอปเก็บให้เองจากอีเมลธนาคารและสลิป หรือจะเพิ่มเองก็ได้</p>'}</div>${wait ? '' : split(c)}<button class="go" data-a="newmoney:1">เพิ่มรายการ</button></section>
  ${m === monthNow() ? bigAsk() : ''}${U.length && m === monthNow() ? sec('unread', 'รอตรวจสอบ', `<span>${U.length} รายการ</span>`) + `<div class="ls">${(ui.allUnread ? U : U.slice(0, 3)).map((x) => `<div class="r ub" data-key="u-${esc(x.id)}"><button data-a="open:${esc(x.id)}"><span class="cut">${esc(x.text)}</span><small>${when(x.at)} ${x.source === 'dime' ? 'แตะเพื่อแก้' : 'แตะเพื่อบันทึก'}</small></button>${wb('lk', 'drop:' + x.id, 'ลบ')}</div>`).join('')}${more > 0 && !ui.allUnread ? `<button class="more" data-a="allunread:1">อีก ${more} รายการ${IC.down}</button>` : ''}</div>` : ''}
  ${A.length && m === monthNow() ? sec('aside', 'อาจเป็นโฆษณา', `<span>${A.length} รายการ</span>`) + `<div><p class="dy">ถ้าเป็นรายการจริง แตะเพื่อบันทึก ที่เหลือลบเองใน 30 วัน</p><div class="ls">${A.map((x) => `<div class="r ub" data-key="a-${esc(x.id)}"><button data-a="open:${esc(x.id)}"><span class="cut">${esc(x.text)}</span><small>${when(x.at)}</small></button></div>`).join('')}</div></div>` : ''}
  ${c.cats.length ? sec('cats', 'แยกตามหมวด') + `<div class="ls kt">${c.cats.map(([n, v], i) => `<button class="r" data-a="catlist:${esc(n)}">${emC(n)}<span><b>${esc(n)}</b><span class="bar"><i style="transform:translateX(${((Math.max(.02, v / c.o) - 1) * 100).toFixed(1)}%);background:${(EM[n] || EM['อื่นๆ'])[2] || '#8f9ab0'}"></i></span></span><span><b>${whole(shownCats[i])}</b><small>${pc(v)}</small></span></button>`).join('')}</div>` : ''}
  ${ds.length ? sec('list', 'รายการทั้งหมด') + `<div>${ds.map((d) => `<p class="dy">${when(d)}</p><div class="ls">${M.filter((x) => x.at.startsWith(d)).map(row).join('')}</div>`).join('')}</div>` : wait || (any ? `<p class="nt">${m === monthNow() ? 'เดือนนี้ยังไม่มีรายการ' : 'ไม่มีรายการในเดือนนี้'}</p>` : '')}`;
};

/* ---------- the recorder ---------- */
const chip = (on, a, t) => `<button class="${on ? 'on' : ''}" aria-pressed="${!!on}" data-a="${esc(a)}"><span class="tx">${t}</span></button>`;
const cs = (k, L) => `<div class="cs" data-k="${k}">${L.join('')}</div>`;
/** The amount as it is being typed, so "12." and "12.5" stay readable. */
/** `hints`: what was charged before, one tap instead of typing it. They stand where the label is, while the keypad is open. */
const amount = (label, hints = []) => `${F.pad && hints.length ? `<div class="hn" data-key="hn"><span>ครั้งก่อน</span>${hints.map((n) => `<button data-a="amt:${n}">${baht(n)}</button>`).join('')}</div>` : ''}<button class="am" data-a="pad:1" aria-expanded="${!!F.pad}" aria-label="${label}">${F.pad && hints.length ? '' : `<span>${label}</span>`}<strong class="${F.amt ? '' : 'no'}">${showAmt(F)}</strong></button>`;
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
const ready = () => (/^(job|proj)$/.test(F.kind) ? !!titleNow() : F.kind === 'lap' ? !!F.dates.length : F.kind === 'pay' ? !!picks().length : +F.amt > 0 && !!F.cat);
/** Before everything is there the button says what is missing, and a tap on it shows where. */
const lacks = () => (/^(job|proj)$/.test(F.kind) ? 'เลือกประเภทงานก่อน' : F.kind === 'money' ? (+F.amt > 0 ? 'เลือกหมวดก่อน' : 'ใส่จำนวนเงินก่อน') : '');
const saveBar = (text) => `${errLine()}${ready() ? wb('go" data-key="go', 'save:1', text) : `<button class="go soft" data-key="go" data-a="need:1">${lacks() || text}</button>`}`;
act.need = () => { if (F.kind === 'money' && !(+F.amt > 0)) { F.pad = true; ui.shake = '.am strong'; return; } if (/^(job|proj|money)$/.test(F.kind)) { $('.sh .ct')?.scrollIntoView({ block: 'nearest', behavior: still.matches ? 'auto' : 'smooth' }); ui.shake = '.sh .ct'; } else ui.shake = F.kind === 'lap' ? '.sh .g7' : '.sh .ck'; };
const delLink = () => (F.id ? wb('lk rd', 'del:1', 'ลบ') : '');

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
const sortOf = (k) => `<div class="sg so">${[['job', 'งานทั่วไป'], ['proj', 'งานยาว']].map(([v, n]) => `<button class="${k === v ? 'on' : ''}" aria-pressed="${k === v}" data-a="form:${v}">${n}${HX}</button>`).join('')}</div>`;
const srcBtn = () => (F.text ? `<button class="src ${F.open ? 'open' : ''}" aria-expanded="${!!F.open}" data-a="srcopen:1"><span>${esc(F.text)}</span></button>` : '');

SH.recjob = () => {
  const p = findP(F.old?.proj), hints = [...new Set(S.jobs.filter((j) => j.amount && j.id !== F.id && ((F.client && j.client === F.client) || (F.type && kindOf(j) === F.type))).map((j) => j.amount))].slice(0, 3), seg = F.id || F.inboxId ? '' : sortOf('job');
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

const blankProj = (v) => ({ kind: 'proj', nid: newId(), name: '', client: '', type: '', unit: 'คิว', tax: false, amt: '', first: true, pad: false, err: '', ...v });
async function saveProj() {
  const f = F; if (!local && !current()) { f.err = 'งานยาวใช้ได้หลังอัปเดตโค้ดใน Google'; draw(); return; }
  const r = await submit('projSave', { id: f.id || f.nid, title: titleNow(), client: f.client.trim(), kind: f.type.trim(), unit: f.unit, rate: +f.amt || 0, tax: !!f.tax, done: !!f.done }); if (!r) return;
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
  catlist: (v) => { ui.cat = v; ui.catName = ''; ui.sheet = 'cat'; }, catname: (v) => { ui.catName = ui.catName === v ? '' : v; },
  sortto: async (v) => { const { r, err, gone } = await write('sortto:' + v, 'sort', { who: ui.catName, category: v }); if (!gone && r) { ui.catName = ''; say(r.message, r.undo); } else if (!gone) oops(err); draw(); },
  job: (v) => { ui.sheet = 'job'; ui.id = v; }, who: (v) => { ui.who = v; }, allpaid: () => { ui.allPaid = true; }, allunread: () => { ui.allUnread = true; },
  allask: () => { ui.allAsk = !ui.allAsk; }, srcopen: () => { F.open = !F.open; }, pad: () => { F.pad = !F.pad; },
  yes: (v) => { const [moneyId, jobId] = v.split(':'); tap('yes:' + v, 'match', { moneyId, jobId }, 'got'); }, no: (v) => { tap('no:' + v, 'match', { moneyId: v, jobId: '' }); },
  paid: (id) => { if (!findJ(id).amount) { act.editjob(id); act.st('paid'); return; } const j = findJ(id); if (j.tax && !payments(j.amount, j.date, j.client).length) { tap('paid:' + id, 'jobSave', { id, paid: true, done: true }, 'got'); return; } F = { kind: 'close', scope: 'close:' + id, id, err: '' }; ui.sheet = 'close'; },
  backform: () => { ui.sheet = 'recjob'; F.err = ''; },
  got: async (v) => {
    const f = F, key = 'got:' + v, j = f.kind === 'close' ? findJ(f.id) : { amount: +f.amt }, got = v === 'full' ? { income: j.amount } : v === 'tax' ? { income: Math.round(j.amount * 97) / 100 } : { moneyId: v };
    const r = await (f.kind === 'close' ? submit('jobSave', { id: f.id, paid: true, done: true, ...got }, 45e3, key) : saveJob(got, key));
    if (!r) return; ui.tab = 'jobs'; say(r.message, r.undo, 'got'); draw();
  }, begin: (id) => { tap('begin:' + id, 'jobSave', { id, done: 'doing' }); }, form: (k) => { if (F.kind === k) return; const { name, client, type, typeOwn, kinding, typing, tax, taxOwn, amt } = F, keep = { name, client, type, typeOwn, kinding, typing, tax, taxOwn, amt }; F = k === 'proj' ? blankProj(keep) : blankJob(keep); ui.sheet = k === 'proj' ? 'recproj' : 'recjob'; },
  proj: (id) => { if (ui.pid !== id) ui.allLaps = false; ui.pid = id; ui.sheet = 'proj'; }, alllaps: () => { ui.allLaps = true; }, unit: (v) => { F.unit = v; }, ended: () => { F.done = !F.done; },
  editproj: (id) => { const p = findP(id); F = blankProj({ id, name: p.title, client: p.client, type: p.kind, unit: p.unit, amt: p.rate ? String(p.rate) : '', tax: !!p.tax, done: !!p.done }); ui.sheet = 'recproj'; },
  lap: (id) => { const p = findP(id), L = lapsOf(p), T = today(); F = { kind: 'lap', proj: id, m: T.slice(0, 7), dates: L.some((j) => j.date === T) ? [] : [T], amt: String(L[0]?.amount || p.rate || ''), first: true, pad: false, err: '' }; ui.sheet = 'lap'; },
  lapm: (n) => { F.m = shiftM(F.m, +n); }, lapday: (d) => { F.dates = F.dates.includes(d) ? F.dates.filter((x) => x !== d) : [...F.dates, d]; },
  pay: (id) => { F = { kind: 'pay', proj: id, off: {}, paidAt: today(), amt: '', err: '' }; ui.sheet = 'pay'; }, paylap: (id) => { F.off[id] = !F.off[id]; },
  paywith: (id) => { const f = F; submit('lapPaid', { ids: picks().map((j) => j.id), moneyId: id }, 45e3, 'paywith:' + id).then((r) => { if (r) { act.proj(f.proj); say(r.message, r.undo, 'got'); draw(); } }); },
  yeslaps: (id) => { const m = S.matches.find((x) => x.moneyId === id); tap('yeslaps:' + id, 'lapPaid', { ids: m.laps, moneyId: id }, 'got'); },
  chasep: (id) => { const p = findP(id), x = lapSum(p); sendChase(chaseText(`${p.title} ${x.un.length} ${p.unit}`, total(x.un))); },
  myown: (who) => { tap('myown:' + who, 'sort', { who, category: 'ย้ายเงินตัวเอง' }); }, notmine: (who) => { tap('notmine:' + who, 'sort', { who, category: 'โอนให้คนอื่น' }); },
  taxed: () => { F.tax = !F.tax; F.taxOwn = true; }, done: (id) => { tap('done:' + id, 'jobSave', { id, done: true }); }, drop: (id) => { tap('drop:' + id, 'remove', { table: 'inbox', ids: [id] }); },
  chase: (id) => { const j = findJ(id); sendChase(chaseText(j.title, j.amount ? j.due ?? j.amount : 0)); },
  newjob: () => { F = blankJob(); ui.sheet = 'recjob'; }, again: (id) => { F = fromJob(findJ(id)); ui.sheet = 'recjob'; },
  editjob: (id) => { const j = findJ(id), st = { todo: 'todo', doing: 'doing', unpaid: 'owed', paid: 'paid' }[j.state]; F = { ...fromJob(j), id, old: j, oldType: kindOf(j), oldSt: st, st, stOwn: true, date: j.date, paidAt: j.paid ? paidOn(j) : today(), day: j.paid ? 'paidAt' : 'date' }; ui.sheet = 'recjob'; },
  newmoney: () => { F = blankMoney(); ui.sheet = 'recmoney'; },
  money: (id) => { const x = findM(id); F = blankMoney({ id, old: x, dir: x.direction, cat: x.category, name: x[nameKey(x)], date: x.at.slice(0, 10), amt: String(x.amount), first: true, pad: true }); ui.sheet = 'recmoney'; },
  /** A waiting text opens the form it belongs to, with the text on screen. */
  open: (id) => {
    const x = S.inbox.find((r) => r.id === id), f = x.found;
    if (f) { F = blankJob({ inboxId: id, text: x.text, note: x.text, name: f.title, client: f.client, type: typeIn(f.title), amt: f.amount ? String(f.amount) : '', offers: f.offers, date: f.date || today(), stOwn: !!f.state }); if (f.state) F.st = f.state; else F.dated(); ui.sheet = 'recjob'; }
    else if (x.source === 'dime' || /Executed Price|NAV|Transaction History/i.test(x.text)) act.dime(x.text, id);
    else { F = blankMoney({ inboxId: id, text: x.text, offers: x.amounts || [], amt: x.amount ? String(x.amount) : '', ...(x.dir === 'in' ? { dir: 'in', cat: 'รายรับ' } : {}), date: x.at.slice(0, 10) }); ui.sheet = 'recmoney'; }
  },
  client: (v) => { setClient(!F.typing && F.client === v ? '' : v); F.typing = false;
    // A client who keeps tax back does so every time.
    if (!F.id && !F.taxOwn) F.tax = !!S.jobs.filter((j) => j.client === F.client && F.client).sort((a, b) => (a.date < b.date ? 1 : -1))[0]?.tax; guessKind(); }, typing: () => { if (!F.typing) { F.typing = true; F.client = ''; } ui.focus = '#cl'; }, type: (v) => { F.typeOwn = true; F.type = !F.kinding && F.type === v ? '' : v; F.kinding = false; }, kinding: () => { if (F.kinding && !F.type.trim()) { F.kinding = false; return; } if (!F.kinding) F.type = ''; F.kinding = true; ui.focus = '#kd'; },
  pickday: (v) => { const [k, d] = v.split(':'); F[k] = d; F.dated?.(); }, which: (v) => { F.day = v; }, st: (v) => { F.st = v; F.stOwn = true; F.day = v === 'paid' ? 'paidAt' : 'date'; },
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
    if (f.kind === 'set') return saveSettings(); if (f.kind === 'plan') return savePlan();
    if (f.kind === 'dime') return saveDime();
    // Money that fits is already on record: ask, so that it is not counted twice.
    // That is also when a price is added later to a job closed without one.
    if (f.kind === 'job' && f.st === 'paid' && (f.oldSt !== 'paid' || (!f.old.amount && !f.old.got)) && payments(+f.amt, f.date).length) { ui.sheet = 'close'; return; }
    if (f.kind === 'proj') return saveProj();
    if (f.kind === 'lap' || f.kind === 'pay') { const r = await (f.kind === 'lap' ? submit('lapAdd', { proj: f.proj, dates: f.dates, amount: +f.amt || 0 }) : submit('lapPaid', { ids: picks().map((j) => j.id), paidAt: f.paidAt })); if (r) { act.proj(f.proj); say(r.message, r.undo, f.kind === 'pay' ? 'got' : 'ok'); } draw(); return; }
    const work = f.kind === 'job' ? saveJob() : saveMoney();
    if (!work) { ui.sheet = ''; return; }
    const r = await work; if (!r) return;
    ui.tab = f.kind === 'job' ? 'jobs' : 'cash'; if (f.kind === 'money' && !f.id) ui.mm = f.date.slice(0, 7);
    say(r.message, r.undo, f.kind === 'job' && f.st === 'paid' && f.oldSt !== 'paid' ? 'got' : 'ok'); draw();
  },
  del: async () => { const f = F, r = await submit('remove', { table: { job: 'jobs', proj: 'projects' }[f.kind] || 'money', ids: [f.id] }, 45e3, 'del:1'); if (r) say('ลบแล้ว', r.undo); draw(); },
  mm: (v) => { ui.mm = shiftM(monthOn(), +v); if (older[ui.mm]?.err) delete older[ui.mm]; if (ui.mm === monthNow()) ui.mm = ''; }
});
