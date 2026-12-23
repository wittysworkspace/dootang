'use strict';
/* How things move and answer a touch: in-place updates, the sheet, month turning, pulling down to update. Knows nothing about jobs or money. */
const EASE = 'cubic-bezier(.32, .72, 0, 1)', still = matchMedia('(prefers-reduced-motion: reduce)');
const fade = (e, from = 0, ms = 160) => e.animate([{ opacity: from }, { opacity: 1 }], { duration: ms, easing: 'ease-out' });

/* ---------- in-place updates: only what differs is touched, so focus, scrolling, pictures and running movements survive ---------- */
const keyOf = (n) => (n.nodeType === 1 ? n.dataset.key || n.id || n.dataset.k || n.dataset.a || '' : '');
const alike = (a, b) => a.nodeName === b.nodeName && (a.nodeType !== 1 || (a.getAttribute('class') || '').split(' ')[0] === (b.getAttribute('class') || '').split(' ')[0]);
function patch(a, b) {
  if (a.nodeType !== 1) { if (a.data !== b.data) a.data = b.data; return a; }
  const swap = a.dataset.v !== undefined && a.dataset.v !== b.dataset.v;
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (a.tagName === 'TEXTAREA') { if (a.value !== b.value) a.value = b.value; return a; }
  if (a.tagName === 'INPUT' && a.value !== b.value) a.value = b.value;
  if (!a.isEqualNode(b)) kids(a, b);
  if (swap) fade(a, .15);
  return a;
}
function kids(a, b) {
  // A month page on its way out is only a picture: it is never taken for the live one.
  const olds = [...a.childNodes].filter((n) => !n.classList?.contains('side')), named = new Map(), free = [], used = new Set();
  olds.forEach((n) => { const k = keyOf(n); if (k && !named.has(k)) named.set(k, n); else free.push(n); });
  const out = [...b.childNodes].map((n) => {
    const k = keyOf(n); let m = k ? named.get(k) : null;
    if (!k) { const i = free.findIndex((x) => alike(x, n)); if (i >= 0) [m] = free.splice(i, 1); } else named.delete(k);
    if (!m || m.nodeName !== n.nodeName) return n;
    used.add(m); return patch(m, n);
  });
  olds.forEach((n) => { if (!used.has(n)) n.remove(); });
  out.forEach((n, i) => { if (a.childNodes[i] !== n) a.insertBefore(n, a.childNodes[i] || null); });
}
function morph(box, html) { const t = box.cloneNode(false); t.innerHTML = html; kids(box, t); }

/* ---------- things that moved because something above them came or went slide there; what left fades out ---------- */
const PARTS = '.card,.t,.qa,.box,.mv,.wh,.nt,.dy,.r,.more,.nb';
const parts = () => [...$('#app').querySelectorAll(PARTS)].filter((e) => !e.parentElement.closest(PARTS));
const seen = (r) => r.height && r.bottom > 0 && r.top < innerHeight;
const places = () => new Map(parts().map((e) => [e, e.getBoundingClientRect()]));
function resettle(was) {
  if (!was) return;
  parts().forEach((e) => {
    const a = was.get(e), b = e.getBoundingClientRect(), dy = a && a.height ? a.top - b.top : 0;
    if (!a || !a.height) { if (seen(b)) fade(e, 0, 220); } else if (!still.matches && Math.abs(dy) > 1 && Math.abs(dy) < 900 && (seen(a) || seen(b))) e.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 300, delay: 50, easing: EASE, fill: 'backwards' });
  });
  was.forEach((r, e) => {
    if (e.isConnected || !seen(r)) return;
    const g = document.createElement('div'); g.className = 'ghost'; g.inert = true; g.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
    g.append(e); document.body.append(g); g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 110, fill: 'forwards' }).finished.then(() => g.remove());
  });
}
/** A key that does nothing says so. */
const shake = (e) => e && !still.matches && e.animate([0, -5, 5, -3, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 260 });

/* ---------- the sheet: one piece that stays while its content changes ---------- */
let sh = null; // { ov, el, name, out, loose }
const rubber = (d, h) => (1 - 1 / (d * .55 / h + 1)) * h;
/** Moves the sheet `y` px down from its place; `ms` 0 follows the finger. The backdrop goes with it. With reduced motion it fades where it is. */
function slide(y, ms) {
  const { ov, el } = sh, h = el.offsetHeight + 24, t = ms && !still.matches ? `${ms}ms ${EASE}` : '0s';
  el.style.transition = `transform ${t}, height ${t}, opacity ${ms ? 150 : 0}ms`; ov.style.transition = `opacity ${ms ? (still.matches ? '150ms' : t) : '0s'}`;
  if (still.matches && ms) { if (!y) el.style.transform = 'none'; el.style.opacity = y ? 0 : 1; } else el.style.transform = `translateY(${y}px)`;
  ov.style.opacity = Math.max(0, Math.min(1, 1 - y / h));
}
const lowered = () => new DOMMatrix(getComputedStyle(sh.el).transform).m42;
/** Shows sheet `name`. The same name again only updates it; another name keeps the piece and cross-fades what is in it. */
function showSheet(name, title, html, rec) {
  const box = $('#sheet'), fresh = !sh, other = !fresh && (sh.name !== name || sh.out);
  if (fresh) {
    box.innerHTML = '<div class="ov" data-a="close:1"></div><div class="sh" role="dialog" aria-modal="true"><div class="in"></div></div>';
    sh = { ov: box.firstChild, el: box.lastChild };
  }
  const { el } = sh, h0 = el.offsetHeight, body = $('.in:not(.old)', el);
  clearTimeout(sh.end); sh.name = name; el.classList.toggle('rec', !!rec); el.setAttribute('aria-label', title);
  if (fresh) body.innerHTML = html;
  else if (other) {
    const old = body.cloneNode(true); old.classList.add('old'); old.inert = true; old.style.height = h0 + 'px'; old.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
    el.querySelectorAll('.old').forEach((e) => e.remove());
    const sy = $('.bd', body)?.scrollTop || 0; body.innerHTML = html; el.append(old); $('.bd', old).scrollTop = sy; el.classList.remove('typing');
    old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' }).finished.then(() => old.remove(), () => {}); fade(body, 0, 150);
  } else morph(body, html);
  if (fresh) { slide(el.offsetHeight + 24, 0); if (still.matches) { el.style.transform = 'none'; el.style.opacity = 0; } el.offsetHeight; slide(0, 380); } else if (sh.out) { sh.out = false; slide(0, 380); }
  sh.out = false;
  // Its height goes to the new content instead of jumping there. Not while the phone's keyboard is moving it.
  el.style.height = ''; const h1 = el.offsetHeight;
  if (!fresh && Math.abs(h1 - h0) > 1 && !still.matches && !sh.held && !el.classList.contains('typing')) {
    el.style.transition = 'none'; el.style.height = h0 + 'px'; el.offsetHeight; el.style.transition = `transform 380ms ${EASE}, height 300ms ${EASE}`; el.style.height = h1 + 'px';
    clearTimeout(sh.grow); sh.grow = setTimeout(() => { if (sh && sh.el === el) el.style.height = ''; }, 320);
  }
  return fresh || other;
}
/** `loose`: put away by the owner, so it may be caught again on its way down. After saving it may not. */
function hideSheet(loose, now) {
  if (!sh || (sh.out && !now)) return;
  const gone = () => { $('#sheet').innerHTML = ''; sh = null; };
  if (now) { clearTimeout(sh.end); gone(); return; }
  sh.out = true; sh.loose = loose; sh.held = false; slide(sh.el.offsetHeight + 24, 260); sh.end = setTimeout(gone, 270);
}

/* ---------- month and year pages under the finger ---------- */
let turning = null;
const pageOf = (g) => g.parentElement.clientWidth;
const sides = () => document.querySelectorAll('.cal .side'), livePage = () => $('.cal .g:not(.side)'), shiftOf = (e) => new DOMMatrix(getComputedStyle(e).transform).m41;
/** Puts a page beside the live one, as a picture: no key, so that no redraw can take it for the live page. */
function aside(g, page) { page.classList.add('side'); page.inert = true; page.removeAttribute('data-key'); g.parentElement.append(page); return page; }
/** Remembers the page that is leaving, where it is right now; `turned` plays it once the new one is in place. */
function turn(dir, from = 0) {
  const g = livePage(); if (!g) return; const x = from + shiftOf(g);
  // Going on the same way, the page before it is still leaving. Going back, that page is the one that returns.
  sides().forEach((s) => { if (s.way !== dir) s.remove(); });
  turning = { old: g.cloneNode(true), dir, from: x };
}
function turned() {
  const g = livePage(), t = turning; turning = null; if (!g) return;
  if (!t) { sides().forEach((s) => { if (s.way && s.classList.contains('y') !== g.classList.contains('y')) s.remove(); }); return; } // days and months do not mix
  if (still.matches) { fade(g, .2); return; }
  const { old, dir, from } = t, W = pageOf(g), o = { duration: 280, easing: EASE }; aside(g, old).way = dir;
  old.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${-dir * W}px)` }], { ...o, fill: 'forwards' }).finished.then(() => old.remove(), () => {});
  g.animate([{ transform: `translateX(${dir * W + from}px)` }, { transform: 'none' }], o);
}

/* ---------- fingers ---------- */
let grip = null; // { kind, x, y, ... } the gesture under way
let block = false; // a drag must not also count as a tap
let late = false; // something changed while a finger was turning a month or following the line: drawn when it lifts
const inHand = () => !!grip && !!grip.on && (late = true);
const speed = (h, now) => { const t = h.trail.filter((p) => now - p[0] < 90); return t.length > 1 ? (t[t.length - 1][1] - t[0][1]) / Math.max(1, t[t.length - 1][0] - t[0][0]) : 0; };
const track = (h, v, now) => { h.trail.push([now, v]); if (h.trail.length > 12) h.trail.shift(); };
function grabSheet(y) {
  if (!sh || (sh.out && !sh.loose)) return null;
  const at = lowered(); if (sh.out) { sh.out = false; clearTimeout(sh.end); ui.sheet = sh.name; }
  sh.held = true; slide(at, 0); return { kind: 'sheet', y, at, trail: [] };
}
function dragSheet(h, y, now) { const d = h.at + y - h.y; track(h, y, now); slide(d < 0 ? -rubber(-d, 200) : d, 0); }
function dropSheet(h, y, now, cancel) {
  if (!sh) return; sh.held = false;
  const d = h.at + y - h.y, v = speed(h, now);
  if (!cancel && (v > .11 || (d > sh.el.offsetHeight * .3 && v > -.11)) && d > 4) { act.close(); draw(); } else slide(0, 320);
}
function scrubAt(x) { block = true; scrub(x); }
document.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary) return; block = false; grip = null; if (late) draw(); const t = e.target, b = { x: e.clientX, y: e.clientY, trail: [] };
  if (t.closest('.gb,.sh header.h') && !t.closest('button')) grip = grabSheet(e.clientY);
  else if (t.closest('#big') && !t.closest('button')) { grip = { ...b, kind: 'line' }; const h = grip; if (e.pointerType === 'mouse') { h.on = true; scrubAt(e.clientX); } else h.wait = setTimeout(() => { if (grip === h) { h.on = true; scrubAt(h.x); } }, 110); }
  else if (t.closest('.cal')) grip = { ...b, kind: 'cal' };
});
document.addEventListener('pointermove', (e) => {
  const h = grip; if (!h || !e.isPrimary) return; const dx = e.clientX - h.x, dy = e.clientY - h.y, now = e.timeStamp;
  if (h.kind === 'sheet') dragSheet(h, e.clientY, now);
  if (h.kind === 'line') { if (!h.on && Math.abs(dx) > 5 && Math.abs(dx) > Math.abs(dy)) h.on = true; if (h.on) scrubAt(e.clientX); }
  if (h.kind === 'cal') {
    if (!h.on) {
      if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      h.on = block = true; h.g = livePage(); h.W = pageOf(h.g); h.side = {};
      // A page that is still sliding is caught where it is.
      const at = h.d = shiftOf(h.g); h.x = e.clientX - at; h.g.getAnimations().forEach((a) => a.cancel()); sides().forEach((s) => s.remove()); h.g.style.transform = `translateX(${at}px)`;
      [-1, 1].forEach((n) => { const html = neighbour(n); if (!html) return; const s = document.createElement('div'); s.innerHTML = html; h.side[n] = aside(h.g, s.firstElementChild); h.side[n].style.transform = `translateX(${n * h.W + at}px)`; });
      if (e.pointerType === 'mouse') h.g.setPointerCapture?.(e.pointerId);
      return;
    }
    let d = e.clientX - h.x; track(h, e.clientX, now); if (!h.side[d < 0 ? 1 : -1]) d = Math.sign(d) * rubber(Math.abs(d), h.W * .4); h.d = d;
    h.g.style.transform = `translateX(${d}px)`; [-1, 1].forEach((n) => { if (h.side[n]) h.side[n].style.transform = `translateX(${n * h.W + d}px)`; });
  }
});
function lift(e) {
  const h = grip, cancel = e.type === 'pointercancel'; if (!h || !e.isPrimary) return; grip = null; clearTimeout(h.wait);
  if (h.kind === 'sheet') dropSheet(h, e.clientY || h.y, e.timeStamp, cancel);
  if (h.kind === 'line' && h.on) scrub(null);
  if (h.kind === 'cal' && h.on) {
    const d = h.d || 0, dir = d < 0 ? 1 : -1, v = speed(h, e.timeStamp), go = h.side[dir] && !cancel && (Math.abs(d) > h.W * .3 || v * -dir > .3);
    h.g.style.transform = '';
    if (go) { turn(dir, d); act.go(dir); draw(); } else {
      const o = { duration: still.matches ? 0 : 240, easing: EASE }; h.g.animate([{ transform: `translateX(${d}px)` }, { transform: 'none' }], o);
      [-1, 1].forEach((n) => { const s = h.side[n]; if (s) s.animate([{ transform: `translateX(${n * h.W + d}px)` }, { transform: `translateX(${n * h.W}px)` }], o).finished.then(() => s.remove(), () => {}); });
    }
  }
  if (late) draw();
  if (block) setTimeout(() => { block = false; }, 60);
}
document.addEventListener('pointerup', lift); document.addEventListener('pointercancel', lift);
document.addEventListener('click', (e) => { if (block) { block = false; e.stopPropagation(); e.preventDefault(); } }, true);

/* The content of a sheet pulls it down when it is already at its top; the page pulls down to update. */
let pull = null;
const PULL = 64; // px until letting go updates
function pulled(px, ms) { const a = $('#app'), p = $('#ptr'); a.style.transition = p.style.transition = ms ? `transform ${ms}ms ${EASE}, opacity ${ms}ms` : 'none'; a.style.transform = px ? `translateY(${px}px)` : ''; p.style.opacity = Math.max(0, Math.min(1, (px - 18) / 26)); p.style.setProperty('--p', Math.min(1, px / PULL)); }
document.addEventListener('touchstart', (e) => {
  pull = null; if (e.touches.length > 1) return; const t = e.touches[0], b = { x: t.clientX, y: t.clientY, trail: [] }, el = e.target;
  if (sh && !sh.out && el.closest('.bd,.ft') && !el.closest('textarea')) pull = { ...b, kind: 'body', bd: $('.in:not(.old) .bd', sh.el) };
  else if (!sh && S && conn && scrollY <= 0 && !syncing && el.closest('#app') && !el.closest('.sg')) pull = { ...b, kind: 'page' };
}, { passive: true });
document.addEventListener('touchmove', (e) => {
  const h = pull; if (!h) return; const t = e.touches[0], dx = t.clientX - h.x, dy = t.clientY - h.y;
  if (!h.on) {
    if (Math.abs(dx) > Math.abs(dy)) { pull = null; return; }
    const room = h.kind === 'body' && h.bd.scrollHeight > h.bd.clientHeight + 1;
    if (dy <= 0 || (grip && grip.on) || (room && h.bd.scrollTop > 0)) { if (h.kind === 'body' && !room && e.cancelable) e.preventDefault(); else pull = null; return; }
    if (!e.cancelable) { pull = null; return; }
    if (h.kind === 'body') { h.drag = grabSheet(t.clientY); if (!h.drag) { pull = null; return; } }
    h.on = true;
  }
  e.preventDefault(); if (Math.abs(dy) > 6) block = true; if (grip) { clearTimeout(grip.wait); grip = null; }
  if (h.kind === 'body') dragSheet(h.drag, t.clientY, e.timeStamp); else { h.px = rubber(Math.max(0, dy), 180); pulled(h.px, 0); $('#ptr').className = h.px >= PULL ? 'ready' : ''; $('#ptr b').textContent = h.px >= PULL ? 'ปล่อยเพื่ออัปเดต' : ''; }
}, { passive: false });
async function letGo(e) {
  const h = pull; pull = null; if (!h || !h.on) return; setTimeout(() => { block = false; }, 60);
  if (h.kind === 'body') { dropSheet(h.drag, e.changedTouches[0].clientY, e.timeStamp, e.type === 'touchcancel'); return; }
  const p = $('#ptr'), text = $('#ptr b');
  if (h.px < PULL || e.type === 'touchcancel') { pulled(0, 260); return; }
  p.className = 'busy'; text.textContent = ''; pulled(46, 260);
  const bad = await sync('pull'); p.className = 'done'; text.textContent = bad ? 'อัปเดตไม่สำเร็จ' : 'อัปเดตแล้ว ' + bkk().slice(11, 16); fade(text);
  setTimeout(() => { if (!pull) pulled(0, 300); }, 900);
}
document.addEventListener('touchend', letGo); document.addEventListener('touchcancel', letGo);

/* ---------- the compact bar once the big title has gone, so the phone's clock always has blue behind it ---------- */
const barOn = () => $('#bar').classList.toggle('on', scrollY > 30 && !!S);
addEventListener('scroll', barOn, { passive: true });
