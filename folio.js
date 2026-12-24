'use strict';
/* พอร์ต: today's result, the line, the calendar, the next purchase, and what is held. */
let stamp = 0; // goes up with every answer, so older months know they may be out of date
let D = [], BY = {}, LAST = null, H = [], FIRSTM = '', LASTM = '', BIG = 1, BIGM = 1;

/** Works out everything the page needs after each answer from the server. */
function derive() {
  // Google may still run an older version, which does not count Dime's way.
  const all = S.folio.total; if (all && all.mv === undefined) { Object.assign(all, { mv: all.value, pl: all.gain, plPct: all.gainPct }); S.folio.holdings.forEach((h) => Object.assign(h, { code: h.name, mv: h.value, usd: 0, pl: h.gain, plPct: h.gainPct, share: h.weight })); }
  D = S.folio.days; BY = Object.fromEntries(D.map((d) => [d.d, d])); LAST = D[D.length - 1] || null; H = S.folio.holdings;
  // The unit of a long job is one of three words; anything else came from a hand in the sheet, and it is put into the page in many places.
  (S.projects || []).forEach((p) => { p.unit = String(p.unit || 'คิว').replace(/[<>&"'`]/g, '').slice(0, 12); });
  S.parts = S.parts || []; S.folio.sold = S.folio.sold || []; S.folio.sales = S.folio.sales || []; S.spark = S.spark || {}; S.rounds = S.rounds || []; S.skipped = S.skipped || []; S.moneyFrom = S.moneyFrom || ''; stamp++;
  S.free = S.free || S.money.filter((m) => m.direction === 'in' && !m.jobId && m.category !== 'ย้ายเงินตัวเอง').map((m) => ({ id: m.id, at: m.at, amount: m.amount, who: m.who || m.note }));
  if (LAST) {
    const old = LASTM; FIRSTM = D[0].d.slice(0, 7); LASTM = LAST.d.slice(0, 7);
    if (!ui.m || ui.m === old || ui.m > LASTM || ui.m < FIRSTM) ui.m = LASTM;
    BIG = D.map((d) => Math.abs(d.pl)).sort((a, b) => a - b)[Math.floor(D.length * .92)] * .5;
    const months = {}; D.forEach((d) => { const m = d.d.slice(0, 7); months[m] = (months[m] || 0) + d.pl; });
    BIGM = Math.max(...Object.values(months).map(Math.abs)) * .5;
  }
}
const hold = (s) => H.find((h) => h.symbol === s), nm = (s) => (hold(s) || S.symbols.find((x) => x.symbol === s) || { name: s }).name;
const sumM = (p) => D.filter((d) => d.d.startsWith(p)).reduce((n, d) => n + d.pl, 0);
/** "Today" only when it really is: the last day is today in Bangkok, or the US market is open for it right now. */
const isNow = () => LAST.d === bkk().slice(0, 10) || (S.market.open && LAST.d === S.market.day && Date.now() - Date.parse(S.now) < 7 * 36e5);
const within = (r) => { const from = r === 'YTD' ? LAST.d.slice(0, 4) + '-01-01' : r === 'ALL' ? '0' : add(LAST.d, -{ '1M': 31, '3M': 92 }[r]), out = D.filter((d) => d.d >= from); return out.length ? out : D; };

/* ---------- the main card ---------- */
/* The line is the result since the range began: it starts at zero on the day before and ends at the number under it. Money put in is no profit, so it does
   not lift the line. That way the label, the colour and the slope always say the same thing. */
let DRAWN = null; // what the line on screen was made of, for the finger
const results = (R) => { let n = 0; return [0, ...R.map((d) => (n += d.pl))]; };
const RANGES = [['1M', '1 เดือน', ' 1 เดือน'], ['3M', '3 เดือน', ' 3 เดือน'], ['YTD', 'ปีนี้', 'ปีนี้'], ['ALL', 'ทั้งหมด', 'ตั้งแต่เริ่ม']];
/** In the first days of January the last result still belongs to the old year, and is called by it. */
const rname = (k, i) => (k === 'YTD' && yearOf(LAST.d) ? 'ปี' + yearOf(LAST.d) : RANGES.find(([x]) => x === k)[i]);
const earned = (R) => R.reduce((n, d) => n + d.pl, 0); // the daily results leave out money that was put in
const CHART = 100, wide0 = () => width() - 32;
/** Value first, then the day and the whole, the way Dime shows a portfolio. Under the finger: the same for that day. */
const hero = () => {
  const x = BY[ui.scrub] || LAST, T = S.folio.total, end = x === LAST, two = (label, n, more) => `<div><span>${label}</span><b class="${tone(n, 2)}">${cur(n, 1, 2)}</b><small class="${tone(n, 2)}">${more}</small></div>`;
  return `<p>มูลค่าพอร์ต${x.d === S.live ? ' · ' + OPEN : ''}</p><strong ${end ? `data-n="${T.mv}" data-d="2"` : ''}>${cur(end ? T.mv : x.v, 0, 2)}</strong><div class="duo">${two(end && isNow() ? 'วันนี้' : wdm(x.d), x.pl, `${arr(x.pl)}${nf(x.pct, 2)}%`)}${end ? two('กำไร (ยังไม่ขาย)', T.pl, `${arr(T.pl)}${nf(T.plPct, 2)}%`) : `<div><span>เงินลงทุน</span><b>${cur(x.i, 0, 2)}</b><small>&nbsp;</small></div>`}</div>`;
};
/** The result of the whole range, or up to the day under the finger. */
const reach = () => { const R = within(ui.r), at = ui.scrub, won = earned(at ? R.filter((d) => d.d <= at) : R); return `${won < 0 ? 'ขาดทุน' : 'กำไร'}${at ? 'ถึง ' + dm(at) : rname(ui.r, 2)}<b class="${tone(won)}">${cur(won, 1)}</b>`; };
const line = () => points(results(within(ui.r)), wide0() - GAP * 2, CHART, 21);
function chart() {
  const R = within(ui.r), V = results(R), P = line(), hi = V.indexOf(Math.max(...V)), lo = V.indexOf(Math.min(...V)); DRAWN = { P, days: [D[D.indexOf(R[0]) - 1], ...R] };
  // The start is zero and needs no label; a low one near the left edge would sit on the text under the line.
  return curve(P, wide0(), CHART, { c: earned(R) >= 0 ? 'up' : 'dn', label: `ผลของช่วงนี้ไม่นับเงินที่ใส่เพิ่ม สูงสุด ${signed(V[hi])} ต่ำสุด ${signed(V[lo])} ลากเพื่อดูแต่ละวัน`, tags: [hi && [hi, signed(V[hi])], lo && P[lo][0] > 60 && [lo, signed(V[lo]), true]].filter(Boolean) });
}
/** Follows the finger along the line. Only the marker and the figures above and below change. `null` when the finger has left. */
function scrub(x) {
  if (!LAST || !$('#ch svg')) return;
  const { P, days: R } = DRAWN, on = x !== null, i = on ? Math.max(R[0] ? 0 : 1, Math.min(P.length - 1, Math.round((x - edge() - 16 - GAP) / (wide0() - GAP * 2) * (P.length - 1)))) : P.length - 1, d = on ? R[i].d : '';
  if (d === ui.scrub) return;
  ui.scrub = d; $('#ch').classList.toggle('on', on); const [a, b] = P[i];
  $('#ch .pt').setAttribute('cx', a); $('#ch .pt').setAttribute('cy', b); $('#ch .ru').setAttribute('d', on ? `M${a} 14V${CHART}` : '');
  $('.hero').innerHTML = hero(); $('.rg p').innerHTML = reach();
}
/** The old line bends into the new one. */
let bend = 0, bent = null; // `bent`: the shape of this moment, so that a range chosen meanwhile starts from there
function morphLine(from) {
  const svg = $('#ch svg'), to = DRAWN.P, N = 90, at = (P, t) => { const k = t * (P.length - 1), i = Math.min(P.length - 2, Math.floor(k)), f = k - i; return P.length < 2 ? P[0] : [P[i][0] + (P[i + 1][0] - P[i][0]) * f, P[i][1] + (P[i + 1][1] - P[i][1]) * f]; };
  if (!svg) return; if (still.matches) { fade(svg, .15); return; }
  const A = Array.from({ length: N }, (_, i) => at(from, i / (N - 1))), B = Array.from({ length: N }, (_, i) => at(to, i / (N - 1))), t0 = performance.now(), me = ++bend, tags = svg.querySelectorAll('.tg'); tags.forEach((t) => fade(t, 0, 280));
  const set = (P) => { bent = P; $('.zr', svg).setAttribute('d', `M0 ${P[0][1]}H${P[P.length - 1][0]}`); $('.ln', svg).setAttribute('d', path(P)); $('.ar0', svg).setAttribute('d', under(P, CHART)); $('.pt', svg).setAttribute('cy', P[P.length - 1][1]); };
  const step = (now) => { if (me !== bend || !svg.isConnected) return; const t = Math.min(1, Math.max(0, (now - t0) / 280)), e = 1 - (1 - t) ** 3; if (t < 1) { set(A.map(([x, y], i) => [x + (B[i][0] - x) * e, y + (B[i][1] - y) * e])); requestAnimationFrame(step); } else { set(DRAWN.P); bent = null; } };
  set(A); requestAnimationFrame(step);
}

/* ---------- the calendar ---------- */
const heat = (n, big) => (!Math.round(n) ? 'z' : (n > 0 ? 'u' : 'd') + (Math.abs(n) > big ? ' h' : ''));
/** An amount for a small cell, with its ฿. A long one is set a little smaller, so that it always fits. */
const money = (n) => { const t = `${sg(n)}฿${short(n)}`; return `<b class="${t.length > 6 ? 'sm1' : ''}">${t}</b>`; };
/** One page of the calendar: the working days of month `m`, or the twelve months of its year. Weeks that have not begun are left out. */
function calPage(m) {
  if (ui.v === 'y') return `<div class="g y" data-key="y${m.slice(0, 4)}">${MONF.map((n, i) => { const k = `${m.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`, v = sumM(k); return k >= FIRSTM && k <= LASTM ? `<button class="c ${heat(v, BIGM)}" data-a="month:${k}" aria-label="${n} ${signed(v)}"><small>${n}</small>${money(v)}</button>` : `<div class="c"><small>${n}</small></div>`; }).join('')}</div>`;
  const day = (d) => { const x = BY[d]; return !d ? '<i></i>' : !x ? `<div class="c"><small>${+d.slice(8)}</small></div>` : `<button class="c ${heat(x.pl, BIG)} ${x === LAST ? 'now' : ''}" data-a="day:${d}" aria-label="${full(d)} ${signed(x.pl)}"><small>${+d.slice(8)}</small>${money(x.pl)}</button>`; };
  const until = [bkk().slice(0, 10), LAST.d].sort()[1], W = weeks(m).map((w) => w.slice(0, 5)).filter((w) => w.some(Boolean)), begun = W.filter((w) => w.find(Boolean) <= until);
  return `<div class="g" data-key="${m}">${['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.'].map((q) => `<span>${q}</span>`).join('')}${(begun.length ? begun : W.slice(0, 1)).flat().map(day).join('')}</div>`;
}
const step = (n) => shiftM(ui.m, n * (ui.v === 'y' ? 12 : 1));
const canGo = (n) => { const k = ui.v === 'y' ? 4 : 7; return n < 0 ? ui.m.slice(0, k) > FIRSTM.slice(0, k) : ui.m.slice(0, k) < LASTM.slice(0, k); };
/** The page beside this one, for the finger to pull in; nothing at either end. */
const neighbour = (n) => (canGo(n) ? calPage(step(n)) : '');
function cal() {
  const yr = ui.v === 'y', Y = ui.m.slice(0, 4), s = sumM(yr ? Y : ui.m);
  return sec('cal', `<span data-v="${yr ? Y : ui.m}">${yr ? 'ปี ' + (+Y + 543) : monthName(ui.m)} <span class="${tone(s)}">${cur(s, 1)}</span></span>`, `<div><button data-a="v:${yr ? 'm' : 'y'}" data-key="v" aria-label="${yr ? 'ดูรายวัน' : 'ดูทั้งปี'}">${IC[yr ? 'calendar-days' : 'layout-grid']}</button><button data-a="mv:-1" ${canGo(-1) ? '' : 'disabled'} aria-label="ก่อนหน้า">${IC.left}</button><button data-a="mv:1" ${canGo(1) ? '' : 'disabled'} aria-label="ถัดไป">${IC.right}</button></div>`) + `<div class="box cal">${calPage(ui.m)}</div>`;
}

/* ---------- the next purchase, and months that were never recorded ---------- */
const buys = () => S.dca.rows.filter((r) => r.amount);
const buyRow = (r) => `<div class="r">${logo(r.symbol, r.name)}<span><b>${esc(r.name)}</b><small>ตอนนี้ ${nf(r.now)}% เป้า ${nf(r.target)}%</small></span><b>${cur(r.amount)}</b></div>`;
const inDays = () => { const n = days(S.dca.next, bkk()); return n > 0 ? `อีก ${n} วัน` : 'วันนี้'; };
/** More came in than usual, and the plan has a larger budget for such months: said once, on the row that leads there. */
const couldMore = () => can('planBig') && S.plan.more > S.plan.budget && S.dca.income?.lot && !S.dca.big;
/** The usual budget or the larger one, for this round only, with what came in beside it. */
function bigger() {
  const P = S.plan, I = S.dca.income; if (!can('planBig') || !(P.more > P.budget) || !I) return ''; const b = (on, n, w) => `<button class="${S.dca.big === on ? 'on' : ''}" aria-pressed="${S.dca.big === on}" data-a="big:${on ? 1 : 0}">${w} ${whole(n)}</button>`;
  return `<div class="sg bg2">${b(false, P.budget, 'ปกติ')}${b(true, P.more, 'รายได้ดี')}</div><p class="nt in0">เงินเข้าตั้งแต่ ${dm(I.from)} ${whole(I.now)}${I.usual === null ? '' : ` ปกติรอบละ ${whole(I.usual)}`}</p>`;
}
function nextBuy() {
  const L = buys(), n = L.length - 3; if (!L.length) return sec('buy', 'DCA รอบถัดไป') + note('ยังไม่ได้ตั้งแผน DCA', 'plan:1', 'ตั้งแผน');
  return sec('buy', 'DCA รอบถัดไป', `<span>${inDays()}</span>`) + `<div class="box"><button class="r top" data-a="dca:1"><span><b>${full(S.dca.next)}</b><small>${S.plan.fromHabit ? 'คิดจากที่ซื้อประจำ' : couldMore() ? `<span class="go2">เงินเข้ามากกว่าปกติ เพิ่มเป็น ${whole(S.plan.more)} ได้</span>` : `แบ่งซื้อ ${L.length} รายการ`}</small></span><b>${cur(S.dca.budget)}</b></button>${L.slice(0, 3).map(buyRow).join('')}<button class="more" data-a="dca:1">${n > 0 ? `อีก ${n} รายการ` : 'ดูรายละเอียด'}${IC.right}</button></div>`;
}
/** A month without a purchase: one quiet row, so the calendar stays on the first screen. Both answers are in the sheet it opens. */
function askRound() {
  const r = S.rounds[0]; if (!r) return '';
  return `<button class="box r ask1" data-a="round:1"><span class="em" style="--h:#e6ecfb">🗓️</span><span><b>ซื้อ DCA เดือน${monthName(r.month)}${yearOf(r.month) ? ' ' : ''}หรือยัง</b><small>${r.sent ? `${dm(r.sent.at)} โอนไป Dime ${whole(r.sent.amount)}` : S.rounds.length > 1 ? `ยังไม่ได้ตอบ ${S.rounds.length} เดือน` : 'ยังไม่มีรายการซื้อ'}</small></span><i class="go1">${IC.right}</i></button>`;
}
const openRound = (r, again) => { F = { kind: 'round', month: r.month, date: r.date, sent: r.sent, again, rows: r.rows.map((x) => ({ symbol: x.symbol, name: x.name, amt: String(x.amount), first: true })), sel: -1, err: '' }; ui.sheet = 'round'; };
SH.round = () => {
  const left = F.again ? 0 : S.rounds.filter((r) => r.month !== F.month).length, sum = F.rows.reduce((n, r) => n + (+r.amt || 0), 0);
  return { title: `DCA เดือน${monthName(F.month)}`, rec: true,
    body: `<div class="sm"><strong>${exact(sum)}</strong><p>${F.sent ? `${dm(F.sent.at)} โอนไป Dime ${baht(F.sent.amount)}` : full(F.date)}${left ? ` เหลืออีก ${left} เดือน` : ''}</p></div><div class="box">${F.rows.map((r, i) => `<button class="r ${F.sel === i ? 'on' : ''}" aria-pressed="${F.sel === i}" data-a="pickrow:${i}">${logo(r.symbol, r.name)}<b>${esc(r.name)}</b><b class="n">${showAmt(r)}</b></button>`).join('')}</div><p class="nt in0">แตะเพื่อแก้ยอดได้ ระหว่างนี้ใช้ราคาปิดของวันนั้น เมื่อเพิ่มรายการจริงจาก Dime แล้วจะแทนที่ให้เอง</p>`,
    foot: `${F.sel >= 0 ? pad() : ''}${errLine()}<div class="bs">${wb('bt', 'skip:' + F.month, 'ไม่ได้ซื้อ')}${wb('bt a', 'save:1', 'ซื้อแล้ว', !sum)}</div>` };
};
/** After one month is answered the next one opens by itself, so five months are not ten taps. */
async function nextRound(f, work) {
  const r = await work;
  if (r) { if (S.rounds.length && F === f && !f.again) openRound(S.rounds[0]); say(r.message, r.undo); }
  draw();
}

/* ---------- the page ---------- */
/** "↗ 12.54% (+284.52)", as in Dime. */
const gainOf = (h, b = '') => `${arr(h.pl)}${nf(h.plPct, 2)}% (${sg(h.pl, 2)}${b}${nf(h.pl, 2)})`;
const WHAT = { 'THB=X': 'ค่าเงินบาท', SPY: 'ดัชนี S&P 500', QQQ: 'ดัชนี NASDAQ', 'ปฏิทิน': 'ปฏิทิน', 'อีเมล': 'อีเมล', 'เตือน DCA': 'ปฏิทิน', 'เตือนทวงเงิน': 'ปฏิทิน', 'สำรองข้อมูล': 'สำรองข้อมูล' };
const troubles = () => { const L = [...new Set((S.refresh?.errors || []).map((e) => WHAT[e.symbol] || (e.symbol === 'ราคา' ? 'ราคา' : 'ราคา ' + nm(e.symbol))))]; return L.map((x, i) => (i && /^ราคา ./.test(x) && /^ราคา ./.test(L[i - 1]) ? x.slice(5) : x)); };
const failed = () => { const L = troubles(); return priceFail || L.length ? note(`อัปเดต${!L.length ? 'ราคา' : L.length > 2 ? `ราคา ${L.length} รายการ` : esc(L.join(' และ ')).replace(/\w$/, '$& ')}ไม่สำเร็จ กำลังแสดงข้อมูลล่าสุดที่มี`, 'sync:1', syncing ? 'กำลังโหลด' : 'ลองใหม่', syncing) : ''; };
/** Prices that stay old although no update failed. */
const oldPrice = () => { const s = S.sources || {}, k = ['funds', 'stocks', 'rate'].find((x) => s[x]?.late); return k ? note(`${{ funds: 'ราคากองทุน', stocks: 'ราคาหุ้น', rate: 'ค่าเงินบาท' }[k]}ล่าสุด${s[k].day ? ' ' + dm(s[k].day) : 'ยังไม่มี'} ตัวเลขอาจยังไม่ตรง`, 'sync:1', syncing ? 'กำลังโหลด' : 'ลองใหม่', syncing) : ''; };
/** What was sold and is no longer held. The money counts in the total, so it can be looked up. */
const soldRow = () => { const L = S.folio.sold; if (!L.length) return ''; const n = L.reduce((a, x) => a + x.realized, 0); return `<button class="box r ask1 sold" data-a="sold:1"><span><b>ขายหมดแล้ว</b><small>${L.length} รายการ</small></span><b class="${tone(n)}">${cur(n, 1)}</b></button>`; };
SH.sold = () => ({ title: 'ขายหมดแล้ว', body: `<div class="box sl">${S.folio.sold.map((x) => `<button class="r hr" data-a="asset:${esc(x.symbol)}">${logo(x.symbol, x.name)}<span><b>${esc(x.name)}</b><small>ขาย ${dm(x.at)}${yearOf(x.at)}</small></span><span><b class="${tone(x.realized, 2)}">${cur(x.realized, 1, 2)}</b><span class="d ${tone(x.realized, 2)}">${arr(x.realized)}${nf(x.realizedPct, 2)}%</span></span></button>`).join('')}</div>` });
/** The market was still open when these prices were read. */
const OPEN = 'ตลาดเปิดอยู่';
const estText = () => `NAV กองทุนล่าสุด ${dm(S.folio.navUntil)} หลังจากนั้นเป็นค่าประมาณ`;
function foot() {
  const est = S.trades.filter((t) => t.source === 'plan').length, until = `ซื้อล่าสุด ${dm(S.folio.lastTrade)}${est ? ` · เป็นยอดประมาณ ${est} รายการ` : ''}`;
  const far = days(bkk(), S.folio.lastTrade) > 40, L = [[S.refresh ? `อัปเดตราคา ${clock(S.refresh.at)}` : '', far ? '' : until].filter(Boolean).join(' · '), LAST.est && S.folio.navUntil ? estText() : '', S.folio.pending?.length ? `มี ${S.folio.pending.length} รายการรอราคา ใช้ราคาที่ซื้อไปก่อน กราฟจะนับเมื่อราคาออก` : ''].filter(Boolean);
  return `${far ? '<div class="gap"></div>' + note(until, 'dime:1', 'เพิ่มจาก Dime') : ''}${L.length ? `<p class="nt end">${L.join('<br>')}</p>` : ''}`;
}
V.home = () => {
  if (!LAST) return `${hd()}<section class="card"><div class="hero em0"><strong class="k">${S.trades.length ? 'ยังโหลดราคาไม่ได้' : 'ยังไม่มีรายการซื้อ'}</strong><p>${S.trades.length ? `มีรายการซื้อ ${S.trades.length} รายการ ลองอัปเดตราคาอีกครั้ง` : 'เพิ่มรายการจาก Dime แล้วจะเห็นกำไรรายวัน กราฟ และปฏิทิน'}</p></div>${S.trades.length ? `<button class="go" data-a="sync:1" ${syncing ? 'disabled' : ''}>${syncing ? 'กำลังอัปเดต' : 'อัปเดตราคา'}</button>` : '<button class="go" data-a="dime:1">เพิ่มจาก Dime</button>'}</section>`;
  const mv = [...H].sort((a, b) => Math.abs(LAST.by[b.symbol] || 0) - Math.abs(LAST.by[a.symbol] || 0));
  return `${hd()}
  <section class="card" id="big"><div class="hero" data-v="${LAST.d}">${hero()}</div><div id="ch">${chart()}</div><div class="rg"><p data-v="${ui.r}">${reach()}</p><div class="sg">${RANGES.map(([k]) => `<button class="${ui.r === k ? 'on' : ''}" aria-pressed="${ui.r === k}" data-a="r:${k}">${rname(k, 1)}</button>`).join('')}</div>${ui.r === 'ALL' && Math.abs(earned(within('ALL')) - S.folio.total.pl) >= 1 ? '<div class="why1">กำไรด้านบนคิดแบบ Dime ส่วนกราฟรวมปันผล ค่าเงิน และกำไรที่ขายแล้ว</div>' : ''}</div></section>
  ${failed() || oldPrice()}${askRound()}${cal()}
  ${mv.length ? sec('mv', `ขึ้นลง${isNow() ? 'วันนี้' : ' ' + wdm(LAST.d)}`) + `<div class="mv" data-k="mv">${mv.map((h) => { const v = LAST.by[h.symbol] || 0; return `<button data-a="asset:${esc(h.symbol)}" data-key="mv-${esc(h.symbol)}"><b>${esc(h.name)}</b><small>${whole(h.mv)}</small>${mini(S.spark[h.symbol], 84, 34, true)}<span class="chip ${tone(v)}">${arr(v)}${cur(v)}</span></button>`; }).join('')}</div>` : ''}
  ${nextBuy()}
  ${mv.length ? sec('own', 'สินทรัพย์ที่ถือ', `<span>${H.length} รายการ</span>`) + `<div class="ls">${H.map((h) => `<button class="r hr" data-a="asset:${esc(h.symbol)}">${logo(h.symbol, h.name)}<span><b>${esc(h.name)}</b><small>${h.wait ? `รอราคา ${whole(h.wait.thb)}` : `${h.kind === 'fund' ? 'กองทุน' : esc(h.code)} · ${nf(h.share, 1)}%`}</small></span><span><b>${cur(h.mv, 0, 2)}</b><span class="d ${tone(h.pl, 2)}">${gainOf(h)}</span></span></button>`).join('')}</div>` : ''}${soldRow()}
  ${foot()}`;
};

/* ---------- sheets ---------- */
const sum = (n, s, sub, d = 0) => `<div class="sm" data-v="${esc(ui.id)}"><strong class="${s ? tone(n, d) : ''}">${cur(n, s, d)}</strong><p>${sub}</p></div>`;
SH.day = () => {
  const x = BY[ui.id]; if (!x) return null;
  const i = D.indexOf(x), L = Object.entries(x.by).sort((a, b) => (x.pl > 0 ? b[1] - a[1] : a[1] - b[1])), mx = Math.max(...L.map((e) => Math.abs(e[1])), 1), est = S.trades.some((t) => t.source === 'plan' && t.at.startsWith(x.d));
  const extra = [x.add > 0 ? `${x === LAST && isNow() ? 'วันนี้' : 'วันนั้น'}ซื้อเพิ่ม ${whole(x.add)}${est ? ' (ประมาณ)' : ''} ไม่นับเป็นกำไร` : '', x.d === S.live ? 'ตลาดเปิดอยู่ ตัวเลขยังเปลี่ยนได้' : '', x.est ? estText() : ''].filter(Boolean);
  return { title: full(x.d) + yearOf(x.d), body: `${sum(x.pl, 1, `<span class="d ${tone(x.pl)}">${arr(x.pl)}${nf(x.pct, 2)}%</span> พอร์ต ${whole(x === LAST ? S.folio.total.mv : x.v)}`)}<div class="box wf">${L.map(([s, v]) => `<div class="r" data-key="${esc(s)}">${logo(s, nm(s))}<span>${esc(nm(s))}<i class="w"><i style="transform:translateX(${((Math.max(.02, Math.abs(v) / mx) - 1) * 100).toFixed(1)}%);background:var(--${v < 0 ? 'dn' : 'up'}f)"></i></i></span><b class="${tone(v)}">${cur(v, 1)}</b></div>`).join('') || '<p class="mt">วันนี้ราคาไม่เปลี่ยน</p>'}</div>${extra.map((t) => `<p class="nt in0">${t}</p>`).join('')}`,
    foot: `<div class="bs"><button class="bt" data-key="d-1" ${D[i - 1] ? `data-a="day:${D[i - 1].d}"` : 'disabled'}>วันก่อนหน้า</button><button class="bt" data-key="d1" ${D[i + 1] ? `data-a="day:${D[i + 1].d}"` : 'disabled'}>วันถัดไป</button></div>` };
};
SH.dca = () => ({ title: 'DCA รอบถัดไป', left: '<button class="lk" data-a="plan:dca">แก้แผน</button>',
  body: `${sum(S.dca.budget, 0, `${full(S.dca.next)} ${inDays()}`)}${bigger()}<div class="box">${buys().map(buyRow).join('')}</div><p class="nt in0">${S.plan.fromHabit ? 'แผนนี้คิดจากที่ซื้อประจำ กด "ใช้แผนนี้" เพื่อยืนยัน หรือแก้เองได้ ' : ''}แบ่งเงินให้สัดส่วนเข้าใกล้เป้าหมาย${S.dca.rows.some((r) => /^KKP/.test(r.symbol)) ? ' กองทุน KKP ที่ได้ส่วนแบ่งไม่ถึง ฿1,000 จะปรับเป็น ฿1,000 หรือข้ามรอบนี้' : ''} ไม่ใช่คำแนะนำการลงทุน</p>${S.skipped.length ? `<h3>เดือนที่ไม่ได้ซื้อ</h3><div class="box tr">${S.skipped.map((r) => `<div class="r"><span><b>${monthName(r.month)}</b>${r.sent ? `<small>${dm(r.sent.at)} โอนไป Dime ${baht(r.sent.amount)}</small>` : ''}</span><button class="lk" data-a="reask:${r.month}">แก้ไข</button></div>`).join('')}</div>` : ''}`,
  foot: S.plan.fromHabit || days(S.dca.next, bkk()) <= 0 ? `<div class="bs">${S.plan.fromHabit ? wb(days(S.dca.next, bkk()) <= 0 ? 'bt' : 'bt a', 'okplan:1', 'ใช้แผนนี้') : ''}${days(S.dca.next, bkk()) <= 0 ? '<button class="bt a" data-a="round:now">ซื้อแล้ว</button>' : ''}</div>` : '' });
const DID = { buy: 'ซื้อ', sell: 'ขาย', dividend: 'ปันผล', switchIn: 'สับเปลี่ยนเข้า', switchOut: 'สับเปลี่ยนออก' };
const did = (t) => (t.action === 'dividend' && t.thb < 0 ? 'ภาษีปันผล' : DID[t.action] || '');
const ofAsset = (s) => S.trades.filter((t) => t.symbol === s || t.symbol + '-E' === s); // a fund that changed class keeps its purchases under the old code
const pastOf = (h) => { const L = ofAsset(h.symbol), some = ui.all ? L : L.slice(0, 5); return `<h3>ประวัติ · ซื้อ ${h.buys} ครั้ง</h3><div class="box tr">${some.map((t) => `<button class="r" data-a="trade:${esc(t.id)}"><span><b>${did(t)}</b><small>${wdm(t.at)}${yearOf(t.at)}${t.source === 'plan' ? ' ยอดประมาณ' : ''}</small></span><b>${t.thb ? exact(t.thb) : nf(t.qty, 2) + ' หน่วย'}</b></button>`).join('')}${L.length > some.length ? `<button class="more" data-a="alltrades:1">ดูทั้งหมด ${L.length} รายการ</button>` : ''}</div>`; };
/** Nothing of it is left: what it brought instead of what it is worth. */
const soldAsset = (x) => (!x ? null : { title: x.name, left: '<button class="lk" data-a="sold:1">กลับ</button>', body: `${sum(x.realized, 1, `กำไรที่ขายแล้ว <span class="d ${tone(x.realized, 2)}">${arr(x.realized)}${nf(x.realizedPct, 2)}%</span>${x.code === x.name ? '' : '<br>' + esc(x.code).replace(/-/g, '\u2011')}`, 2)}<div class="box dl"><div><span>ต้นทุน</span><b>${cur(x.cost, 0, 2)}</b></div><div><span>ขายได้</span><b>${cur(x.thb, 0, 2)}</b></div>${x.income ? `<div><span>ปันผล</span><b>${cur(x.income, 0, 2)}</b></div>` : ''}<div><span>ขายครั้งสุดท้าย</span><b>${dm(x.at)}${yearOf(x.at)}</b></div></div>${x.short ? '<p class="nt in0">รายการซื้อไม่ครบ กำไรนี้จึงสูงกว่าจริง</p>' : ''}
  ${pastOf(x)}` });
SH.asset = () => {
  const h = hold(ui.id); if (!h) return soldAsset(S.folio.sold.find((x) => x.symbol === ui.id));
  const n = S.dca.rows.find((r) => r.symbol === h.symbol) || {}, p = S.spark[h.symbol] || [], fund = h.kind === 'fund', up = p.length > 1 && +p[0] ? (p[p.length - 1] / p[0] - 1) * 100 : null;
  return { title: h.name, body: `${sum(h.mv, 0, `<span class="d ${tone(h.pl, 2)}">${gainOf(h, '฿')}</span><br>${esc(h.code).replace(/-/g, '\u2011')}${h.usd ? ` · $${nf(h.usd, 2)}` : ''}`, 2)}<div class="box pc1">${mini(p, width() - 76, 112)}<p>${fund ? 'NAV' : 'ราคา'} ${p.length} วันล่าสุด${up === null ? '' : `<b class="${tone(up, 2)}">${up > 0 ? '+' : up < 0 ? '−' : ''}${nf(Math.abs(up), 2)}%</b>`}</p></div>${h.wait ? `<p class="nt in0">รอราคา ${whole(h.wait.thb)} ใช้ราคาที่ซื้อไปก่อน</p>` : ''}${fund && LAST.est ? `<p class="nt in0">${estText()}</p>` : ''}<div class="box dl"><div><span>ต้นทุน</span><b>${cur(h.mv - h.pl, 0, 2)}</b></div><div><span>จำนวน${fund ? 'หน่วย' : 'หุ้น'}</span><b>${h.qty.toLocaleString('en-US', { maximumFractionDigits: 7 })}</b></div><div><span>สัดส่วนในพอร์ต</span><b>${nf(h.share, 2)}%</b></div><div><span>DCA รอบถัดไป</span><b>${n.amount ? cur(n.amount) : 'ยังไม่ต้องซื้อ'}</b></div>${h.realized ? `<div><span>กำไรที่ขายแล้ว</span><b class="${tone(h.realized, 2)}">${cur(h.realized, 1, 2)}</b></div>` : ''}</div>
  ${pastOf(h)}` };
};
/** One purchase. The only place where it can be deleted, so a slip of the finger on the list cannot do it. */
SH.trade = () => {
  const t = S.trades.find((x) => x.id === ui.tid); if (!t) return null; const gain = S.folio.sales.find((x) => x.id === t.id);
  const row = (k, v) => `<div class="r kv"><span>${k}</span><b>${v}</b></div>`, qty = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 7 });
  return { title: `${did(t)} ${nm(t.symbol)}`, left: `<button class="lk" data-a="asset:${esc(ui.id)}">กลับ</button>`,
    body: `<div class="sm"><strong>${t.thb ? exact(t.thb) : qty(t.qty) + ' หน่วย'}</strong><p>${full(t.at)}${yearOf(t.at)}${t.source === 'plan' ? ' ยอดประมาณจากแผน' : ''}</p></div>${t.action === 'dividend' ? '' : `<div class="box">${t.qty ? row('จำนวน', qty(t.qty) + (t.ccy === 'USD' ? ' หุ้น' : ' หน่วย')) : ''}${t.price ? row('ราคาต่อหน่วย', (t.ccy === 'USD' ? '$' : '฿') + t.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })) : ''}${gain ? row('กำไร', `<span class="${tone(gain.gain, 2)}">${cur(gain.gain, 1, 2)}</span>`) : ''}</div>`}`,
    foot: wb('bt rd wide', 'deltrade:' + t.id, 'ลบรายการนี้') };
};

const goMonth = (m) => { ui.m = m > LASTM ? LASTM : m < FIRSTM ? FIRSTM : m; };
Object.assign(act, {
  r: (v) => { if (v === ui.r) return; const from = bent || DRAWN.P; ui.r = v; draw(); morphLine(from); }, v: (v) => { ui.v = v; }, month: (v) => { goMonth(v); ui.v = 'm'; }, go: (n) => goMonth(step(n)), mv: (v) => { turn(+v); act.go(+v); },
  day: (v) => { ui.sheet = 'day'; ui.id = v; ui.v = 'm'; goMonth(v.slice(0, 7)); }, dca: () => { ui.sheet = 'dca'; }, asset: (v) => { ui.sheet = 'asset'; if (ui.id !== v) ui.all = false; ui.id = v; }, trade: (id) => { ui.sheet = 'trade'; ui.tid = id; }, sold: () => { ui.sheet = 'sold'; }, alltrades: () => { ui.all = true; },
  round: (v) => openRound(v === 'now' ? { month: S.dca.next.slice(0, 7), date: S.dca.next, rows: buys() } : S.rounds[0]),
  reask: (m) => { const r = S.skipped.find((x) => x.month === m); if (r) openRound(r, true); },
  big: async (v) => { if (S.dca.big === !!+v) return; const { err, gone } = await write('big:' + v, 'planBig', { month: S.dca.month, on: !!+v, rid: newId() }); if (err && !gone) oops(err); draw(); }, // the figures on the sheet change at once and say it
  okplan: () => { const { budget, day, targets } = S.plan; tap('okplan:1', 'planSave', { budget, day, targets }); },
  pickrow: (i) => { F.sel = F.sel === +i ? -1 : +i; },
  skip: (m) => { if (ui.sheet === 'round') nextRound(F, submit('planSkip', { month: m }, 45e3, 'skip:' + m)); else tap('skip:' + m, 'planSkip', { month: m }); },
  deltrade: (id) => { const k = 'deltrade:' + id; write(k, 'remove', { table: 'trades', ids: [id], rid: tries[k] = tries[k] || newId() }).then(({ r, err }) => { if (r) { ui.sheet = 'asset'; say('ลบแล้ว', r.undo); } else oops(err); draw(); }); }
});
