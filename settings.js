'use strict';
/* ตั้งค่า, the Dime sheet, the first connection, and the start of the app. */
const num = (s) => Number(String(s).replace(/[, ]/g, '')) || 0;
act.settings = () => { F = { kind: 'set', ownName: S.settings.ownName || '', remind: S.settings.remind !== false, err: '' }; ui.sheet = 'settings'; };
/** Nothing here waits for a button: a switch counts when it is moved, the name when the field is left. */
act.remind = async () => { const f = F; f.remind = !f.remind; const { r, err } = await write('remind:1', 'settingsSave', { remind: f.remind }); if (!r) { f.remind = !f.remind; f.err = err; } draw(); };
async function ownNameNow(f) { const n = f.ownName.trim(); if (f.saving || n === (S?.settings.ownName || '')) return; f.saving = true; const { r, err } = await write('own:1', 'settingsSave', { ownName: n }); f.saving = false; if (r) say(n ? 'บันทึกชื่อแล้ว' : 'ลบชื่อแล้ว', r.undo); else if (err) oops(err); draw(); }
document.addEventListener('focusout', (e) => { if (e.target.dataset?.f === 'ownName' && F?.kind === 'set') ownNameNow(F); });
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset?.f === 'ownName') e.target.blur(); });
/** Every row as files, for another program or for safe keeping. */
act.export = () => {
  const L = here({ action: 'export' }).files.map((f) => new File([f.text], f.name, { type: f.type })), save = () => L.forEach((f, i) => setTimeout(() => { const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 6e4); }, i * 300));
  if (navigator.canShare?.({ files: L })) navigator.share({ files: L }).catch((e) => { if (e.name !== 'AbortError') save(); }); else save();
};
/** Only an address at Google's own file store becomes a link. */
const linkTo = (u) => (/^https:\/\/(docs|drive)\.google\.com\//.test(u || '') ? `<a class="lk" href="${esc(u)}" target="_blank" rel="noopener">เปิด</a>` : '');
const heard = () => { const s = S.sources || {}, t = (k, n) => (s[k] ? `${n}\u00a0${clock(s[k].at)}` : ''); return [t('photos', 'สลิป'), t('mail', 'อีเมล'), t('bank', 'แจ้งเตือนธนาคาร'), t('line', 'LINE')].filter(Boolean); };
act.leave = () => { F.ask = !F.ask; };
/** The connection for an icon that is added anew: the phone keeps the opening picture an icon was added with, and a new icon starts empty. */
act.copylink = () => { const bad = () => oops('คัดลอกไม่ได้ ลองอีกครั้ง'), c = navigator.clipboard; if (!c?.writeText) { bad(); return; } c.writeText(`${conn.url}\n${conn.token}`).then(() => { store.set('pic', 2); say('คัดลอกแล้ว ไปต่อข้อ 2 ใน Safari ได้เลย'); }, bad); };
const linkIn = (t) => { const [url, token] = t.trim().split(/\s+/); return /^https:\/\/script\.google\.com\/.+\/exec$/.test(url || '') && token ? { url, token } : null; };
act.pastelink = () => { const f = F, bad = () => { if (F !== f) return; f.err = 'ไม่พบการเชื่อมต่อในที่คัดลอกไว้ เปิดไอคอนเดิม ไปที่ตั้งค่า แล้วกดคัดลอก'; draw(); }, c = navigator.clipboard; if (!c?.readText) { bad(); return; } c.readText().then((t) => { const l = linkIn(t); if (F !== f) return; if (!l) { bad(); return; } store.set('pic', 2); Object.assign(f, l); act.connect(); draw(); }, bad); };
act.goodbye = () => { disconnect(); };
SH.settings = () => {
  const errs = S.refresh?.errors || [], P = S.plan;
  return { title: 'ตั้งค่า', rec: true, tall: true,
    body: `<h3>แผน DCA</h3><div class="box"><button class="r top" data-a="plan:settings"><span><b>${P.budget > 0 ? `${whole(P.budget)} ทุกวันที่ ${P.day}` : 'ยังไม่มีแผน'}</b><small>${P.fromHabit && P.budget > 0 ? 'คิดจากที่ซื้อประจำ แตะเพื่อแก้' : 'งบ วันซื้อ และสัดส่วน'}</small></span><i class="go1">${IC.right}</i></button></div>
    <h3>สลิป</h3><label class="box fr"><span>ชื่อบัญชีของคุณ</span><input data-f="ownName" autocomplete="off" enterkeyhint="done" maxlength="60" placeholder="เช่น สมชาย ใจดี" value="${esc(F.ownName)}"></label><p class="nt in0">ใช้แยกสลิปเงินเข้ากับเงินออก ถ้าไม่ใส่จะนับเป็นเงินออก</p>
    <h3>การเตือน</h3><button class="box sw" role="switch" aria-checked="${F.remind}" data-a="remind:1"><span>เตือนผ่าน Google Calendar<small>ก่อนวัน DCA และเมื่องานค้างรับครบ 30 วัน</small></span><i></i>${HX}</button>
    <h3>ข้อมูล</h3><div class="box"><div class="r pl"><span><b>อัปเดตล่าสุด</b><small>${S.refresh ? clock(S.refresh.at) : 'ยังไม่เคย'}</small></span><button class="lk" data-a="sync:1" ${syncing ? 'disabled' : ''}>${syncing ? 'กำลังอัปเดต' : 'อัปเดต'}</button></div>${Q.length ? `<div class="r pl"><span><b>รอส่งขึ้น Google ${Q.length} รายการ</b><small>${stuck ? `${esc(stuck.why)} ข้อมูลยังอยู่ในเครื่องนี้ ${stuck.sheet ? 'แก้แล้วกดอัปเดต' : 'จะส่งต่อเอง'}` : offline ? 'จะส่งเองเมื่อมีอินเทอร์เน็ต' : 'กำลังส่ง'}</small></span></div>` : stuck ? `<div class="r pl"><span><b>อ่าน Google Sheet ไม่ได้</b><small>${esc(stuck.why)}</small></span></div>` : ''}${refused.length ? `<button class="r pl" data-a="refused:1"><span><b>ที่บันทึกไม่ได้ ${refused.length} รายการ</b><small>ข้อมูลยังอยู่ครบ แตะเพื่อดู</small></span><i class="go1">${IC.right}</i></button>` : ''}${(S.faults || []).length ? `<div class="r pl"><span><b>อ่านไม่ได้ ${S.faults.length} ช่อง</b><small>${S.faults.slice(0, 5).map((x) => esc(x.text)).join('<br>')}<br>แถวเหล่านี้ยังไม่ถูกนับ แก้ใน Google Sheet แล้วกดอัปเดต</small></span></div>` : ''}${heard().length ? `<div class="r pl"><span><b>รับข้อมูลล่าสุด</b><small>${heard().join('<br>')}</small></span></div>` : ''}${S.codes ? `<div class="r pl"><span><b>ข้ามข้อความ OTP ${S.codes} ข้อความ</b><small>ใน 30 วันล่าสุด แอปไม่เก็บข้อความเหล่านี้</small></span></div>` : ''}${errs.map((e) => `<div class="r pl"><span><b>${esc(WHAT[e.symbol] || nm(e.symbol))}</b><small>${esc(plain(e.why))}</small></span></div>`).join('')}</div>
    <h3>เก็บข้อมูล</h3><div class="box">${linkTo(S.sheet) ? `<div class="r pl"><span><b>Google Sheet</b><small>ข้อมูลทั้งหมดอยู่ในไฟล์นี้</small></span>${linkTo(S.sheet)}</div>` : ''}${S.backup ? `<div class="r pl"><span><b>สำรองล่าสุด</b><small>${dm(S.backup.at)}${yearOf(S.backup.at)} สำรองให้เองเดือนละครั้ง${S.sources?.backup?.late ? '<br><span class="dn">เกินกำหนดแล้ว ลองกดอัปเดต</span>' : ''}</small></span>${linkTo(S.backup.url)}</div>` : ''}<div class="r pl"><span><b>ส่งออกเป็นไฟล์</b><small>เปิดใน Excel ได้</small></span><button class="lk" data-a="export:1">ส่งออก</button></div></div>
    ${local ? '' : `<div class="box ico"><div class="r pl"><span><b>เพิ่มไอคอนใหม่</b><small>ใช้เมื่อหน้าเปิดแอปยังเป็นรูปเก่า</small></span><button class="lk" data-a="copylink:1">คัดลอก</button></div></div><ol class="how icon"><li>กดคัดลอก (เป็นรหัสเชื่อมต่อ อย่าส่งให้คนอื่น)</li><li>เปิด ${esc(location.host + location.pathname.replace(/\/$/, ''))} ใน Safari</li><li>กดแชร์ แล้วเลือก เพิ่มไปยังหน้าจอโฮม</li><li>เปิดไอคอนใหม่ กดวางการเชื่อมต่อจากไอคอนเดิม</li><li>เห็นข้อมูลครบแล้วค่อยลบไอคอนเก่า</li></ol>`}
    ${local ? '' : F.ask ? `<div class="box ak"><p>ออกจากระบบในเครื่องนี้ใช่ไหม ข้อมูลใน Google Sheet ยังอยู่ครบ${Q.length ? ` แต่มี ${Q.length} รายการที่ยังไม่ได้ส่งขึ้น Google จะหายไป` : ''}</p><div class="bs"><button class="bt no" data-a="leave:1">ยกเลิก</button><button class="bt rd" data-a="goodbye:1">ออกจากระบบ</button></div></div>` : '<div class="box out"><button class="more rd" data-a="leave:1">ออกจากระบบ</button></div>'}<p class="ver">DooTang ${Engine.VERSION}${can('join') ? '' : '<br>โค้ดใน Google ยังเป็นเวอร์ชันเก่า'}</p>`,
    foot: errLine() };
};

/* ---------- the plan: budget, day and shares ---------- */
/** `from` is the sheet to go back to; what was typed there is kept. */
act.plan = (from) => {
  const P = S.plan, t = (s) => P.targets[s] || 0; F = { kind: 'plan', from: SH[from] ? from : '', back: F, budget: P.budget ? commas(P.budget) : '', more: P.more ? commas(P.more) : '', day: String(P.day || ''), err: '' };
  F.list = [...S.symbols].sort((a, b) => t(b.symbol) - t(a.symbol)); F.list.forEach((s) => { F['t:' + s.symbol] = t(s.symbol) ? String(t(s.symbol)) : ''; }); F.was = JSON.stringify(plan()); ui.sheet = 'plan';
};
act.unplan = () => { const f = F; ui.sheet = f.from; F = f.back; };
const plan = () => { const targets = {}; F.list.forEach((s) => { const n = num(F['t:' + s.symbol]); if (n > 0) targets[s.symbol] = n; }); return { budget: num(F.budget), ...(can('planBig') ? { more: num(F.more) } : {}), day: num(F.day), targets }; };
const share = () => F.list.reduce((n, s) => n + num(F['t:' + s.symbol]), 0), whole100 = () => Math.abs(share() - 100) < 0.5, same = () => JSON.stringify(plan()) === F.was;
/** A guessed plan becomes the owner's own only by this button, changed or not. */
const okPlan = () => whole100() && (!same() || !!S.plan.fromHabit);
const totText = () => { if (!share()) return 'ใส่สัดส่วนให้รวมกันได้ 100%'; const n = share(), d = 100 - n, t = (x) => nf(x, Math.abs(x * 10 % 10) > .01 ? 1 : 0); return `รวม ${t(n)}%${whole100() ? '' : d > 0 ? ` ขาดอีก ${t(d)}%` : ` เกินมา ${t(d)}%`}`; };
const commas = (n) => Number(n).toLocaleString('en-US');
/** Commas appear while the budget is typed, as long as the cursor is at the end. */
typed.plan = (k) => { const el = document.activeElement; if (/^(budget|more)$/.test(k) && /^[\d,]+$/.test(F[k]) && el.selectionEnd === F[k].length) F[k] = commas(num(F[k])); draw(); };
SH.plan = () => {
  const box = (k, label, unit, mode) => `<label class="fr"><span>${label}</span><input data-f="${k}" inputmode="${mode}" autocomplete="off" placeholder="${k === 'budget' ? '0' : k === 'more' ? 'ไม่ใส่ก็ได้' : ''}" value="${esc(F[k])}"><i>${unit}</i></label>`;
  return { title: 'แผน DCA', rec: true, tall: true, left: F.from ? '<button class="lk" data-a="unplan:1">กลับ</button>' : '',
    body: `<div class="box">${box('budget', can('planBig') ? 'งบเดือนปกติ' : 'งบต่อเดือน', 'บาท', 'decimal')}${can('planBig') ? box('more', 'งบเดือนที่รายได้ดี', 'บาท', 'decimal') : ''}${box('day', 'ซื้อทุกวันที่', '', 'numeric')}</div><h3>สัดส่วน</h3><div class="box">${F.list.map((s) => `<label class="r fr" data-key="${esc(s.symbol)}">${logo(s.symbol, s.name)}<b>${esc(s.name)}</b><span><input data-f="t:${esc(s.symbol)}" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="สัดส่วน ${esc(s.name)} เปอร์เซ็นต์" value="${esc(F['t:' + s.symbol])}"><i>%</i></span></label>`).join('')}</div><p class="nt in0">รวมกันต้องได้ 100% กองทุน KKP แต่ละตัวซื้อครั้งละไม่ต่ำกว่า ฿1,000 แอปช่วยแบ่งเงินเท่านั้น ไม่ใช่คำแนะนำการลงทุน</p>`,
    foot: `<p id="tot" class="${whole100() ? '' : share() ? 'dn' : 'soft'}" role="status">${totText()}</p>${errLine()}${wb('go', 'save:1', S.plan.fromHabit && same() && whole100() ? 'ใช้แผนนี้' : 'บันทึกแผน', !okPlan())}` };
};
async function savePlan() {
  const f = F, p = plan();
  if (!(p.budget > 0)) { f.err = 'ใส่งบต่อเดือนก่อน'; draw(); return; }
  if (p.more && p.more <= p.budget) { f.err = 'งบเดือนที่รายได้ดีต้องมากกว่างบปกติ'; draw(); return; }
  if (!(p.day >= 1 && p.day <= 31 && p.day % 1 === 0)) { f.err = 'วันซื้อต้องเป็น 1 ถึง 31'; draw(); return; }
  const r = await submit('planSave', p); if (!r) return;
  if (f.from && !ui.sheet) { ui.sheet = f.from; F = f.back; } say(r.message, r.undo); draw();
}

/* ---------- Dime ---------- */
act.dime = (text, inboxId) => { F = { kind: 'dime', text: inboxId ? text : '', inboxId, err: '' }; ui.sheet = 'dime'; };
act.paste = () => { const bad = () => { F.err = 'วางไม่ได้ แตะค้างในช่องแล้วเลือกวาง'; draw(); }, f = F, c = navigator.clipboard; c && c.readText ? c.readText().then((t) => { if (F !== f) return; if (!t.trim()) return bad(); f.text = t; f.err = ''; draw(); }, bad) : bad(); };
typed.dime = () => draw();
SH.dime = () => { const has = !!F.text.trim(); return { title: 'เพิ่มจาก Dime', rec: true, tall: true,
  body: `<ol class="how"><li>แคปหน้าจอ Activity ใน Dime</li><li>เปิดรูป แตะค้างที่ตัวหนังสือ แล้วคัดลอกทั้งหมด</li><li>กลับมาที่นี่แล้วกดวาง</li></ol><textarea class="in" data-f="text" aria-label="ข้อความจาก Dime" placeholder="ข้อความจาก Dime">${esc(F.text)}</textarea><p class="nt in0">${F.inboxId ? 'ถ้ารายการไหนไม่มีวันที่ พิมพ์เพิ่มได้ เช่น 22 Dec 2026' : 'วางได้หลายรายการพร้อมกัน รายการซ้ำจะข้ามให้เอง'}</p>`,
  foot: `${errLine()}<div class="bs">${has ? `<button class="bt" data-a="paste:1" data-key="paste">วางใหม่</button>${wb('bt a', 'save:1', 'เพิ่มรายการ')}` : '<button class="bt a" data-a="paste:1" data-key="paste">วาง</button>'}</div>` }; };
async function saveDime() {
  const f = F, r = await submit('ingest', { source: 'dime', manual: true, text: f.text, inboxId: f.inboxId }, 240e3); if (!r) return;
  ui.tab = 'home';
  // Some orders were left out: only their text stays here to be fixed. It also waits under อ่านไม่ออก if this is closed.
  if (r.unread) { F = f; f.saved = false; f.text = r.left; f.inboxId = r.leftId || f.inboxId; f.err = r.message + ' แก้ตรงนี้ได้เลย หรือแก้ทีหลังในหน้ารับจ่าย'; ui.sheet = 'dime'; }
  say(r.message, r.undo); draw();
}

/* ---------- before there is any data ---------- */
/** The same shape as the page that will come, so nothing jumps when it does. */
V.wait = () => `${offline ? `<section class="card"><div class="hero em0"><strong class="k">โหลดข้อมูลไม่สำเร็จ</strong><p>${esc(offline)}</p></div><button class="go" data-a="sync:1" ${syncing ? 'disabled' : ''}>${syncing ? 'กำลังโหลด' : 'ลองใหม่'}</button></section>` : `<section class="card" aria-busy="true" aria-label="กำลังโหลด"><div class="hero"><p><span class="sk s"></span></p><strong><span class="sk"></span></strong><p><span class="sk s"></span></p></div><div id="ch"><span class="sk w"></span></div><div class="rg"><p><span class="sk s"></span><b>&nbsp;</b></p><span class="sk g"></span></div></section><div class="t"><span class="sk s"></span></div><div class="box cal"><div class="g">${['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.'].map((q) => `<span>${q}</span>`).join('')}${'<div class="c z"></div>'.repeat(20)}</div></div>`}`;
/** In Safari on an iPhone the page is only the way to the icon. The icon keeps its own data, so connecting belongs there. */
const inSafari = () => /iPhone/.test(navigator.userAgent) && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches;
const toIcon = () => `<section class="card su"><h2>เพิ่ม DooTang ไว้หน้าจอโฮม</h2><ol class="how big"><li>กดปุ่มแชร์ของ Safari</li><li>เลือก <b>เพิ่มไปยังหน้าจอโฮม</b></li><li>เปิดจากไอคอนใหม่ แล้วกด <b>วางการเชื่อมต่อจากไอคอนเดิม</b></li></ol><button class="more" data-a="formhere:1">เชื่อมต่อในหน้านี้แทน</button></section>`;
act.formhere = () => { F.here = true; };
V.setup = () => inSafari() && !F.here && !F.url && !busy ? toIcon() : `<section class="card su"><h2>เชื่อมต่อกับ Google ของคุณ</h2><p>ทำครั้งเดียว ข้อมูลทั้งหมดเก็บอยู่ใน Google ของคุณ</p>${navigator.standalone ? `<button class="go" data-a="pastelink:1" ${busy ? 'disabled' : ''}>วางการเชื่อมต่อจากไอคอนเดิม</button><p class="or">หรือกรอกเอง</p>` : ''}<label class="fl2"><span>URL</span><input class="in" data-f="url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" placeholder="https://script.google.com/…/exec" value="${esc(F.url)}"></label><label class="fl2"><span>TOKEN</span><input class="in" data-f="token" type="password" autocomplete="off" value="${esc(F.token)}"></label>${Q.length ? `<p>รอส่ง ${Q.length} รายการ จะส่งเองหลังเชื่อมต่อ</p>` : ''}${errLine()}<button class="go" id="go" data-a="connect:1" ${busy ? 'disabled' : ''}>${busy ? 'กำลังเชื่อมต่อ' : 'เชื่อมต่อ'}</button>${navigator.standalone ? '' : `<button class="more" data-a="pastelink:1" ${busy ? 'disabled' : ''}>วางการเชื่อมต่อจากไอคอนเดิม</button>`}</section>`;
act.connect = async () => {
  const f = F, url = f.url.trim(), token = f.token.trim(); if (busy) return;
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) { f.err = 'URL ต้องขึ้นต้นด้วย https://script.google.com และลงท้ายด้วย /exec'; return; }
  if (!token) { f.err = 'ใส่ TOKEN ด้วย'; return; }
  busy = 'connect:1'; f.err = ''; draw(); const c = conn = { url, token };
  try { const r = await api('snapshot', { want: 'raw' }, 90e3); if (r.raw) adopt(r.raw); store.set('conn', c); } catch (e) { conn = null; F = { ...f, err: e.message }; }
  busy = ''; draw(); if (conn) sync();
};
start();
