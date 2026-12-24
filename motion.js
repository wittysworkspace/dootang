'use strict';
/* How things move and answer a touch: in-place updates, the sheet, month turning, pulling down to update. Knows nothing about jobs or money. */
const EASE = 'cubic-bezier(.32, .72, 0, 1)', still = matchMedia('(prefers-reduced-motion: reduce)');
const SPRING = 'linear(0, 0.049, 0.163, 0.305, 0.45, 0.585, 0.701, 0.796, 0.87, 0.925, 0.964, 0.99, 1.007, 1.015, 1.019, 1.02, 1.018, 1.016, 1.013, 1.01, 1.008, 1.005, 1.004, 1.002, 1)';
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
  // What is new in an open form comes in softly; the parts around it are moved by the sheet.
  const soft = a.nodeType === 1 && a.classList.contains('bd') && a.isConnected;
  out.forEach((n, i) => { if (a.childNodes[i] !== n) a.insertBefore(n, a.childNodes[i] || null); if (soft && n.nodeType === 1 && !used.has(n)) fade(n, 0, 180); });
}
function morph(box, html) { const t = box.cloneNode(false); t.innerHTML = html; kids(box, t); }

/* ---------- things that moved because something above them came or went slide there; what left fades out ---------- */
const PARTS = '.card,.t,.qa,.box,.mv,.wh,.nt,.dy,.r,.more,.nb';
const live = () => $('#app > .pg:not([hidden])'), at = () => live()?.scrollTop || 0, parts = () => [...live().querySelectorAll(PARTS)].filter((e) => !e.parentElement.closest(PARTS));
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
/** The line is drawn from the left, once, when the app opens. */
const wipe = (svg, ms, delay = 0) => svg && !still.matches && svg.animate([{ clipPath: 'inset(-12px 100% -12px 0)' }, { clipPath: 'inset(-12px -12px -12px 0)' }], { duration: ms, delay, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'backwards' });
/** An amount that changed runs to the new one; one that is seen for the first time is simply there. `data-n` holds the number, `data-d` its decimals. */
function roll() {
  live().querySelectorAll('[data-n]').forEach((e) => {
    const to = +e.dataset.n, was = e.rv, same = e.rk === e.dataset.v, box = $('.m', e), t = box?.lastChild; e.rv = to; e.rk = e.dataset.v; if (was === undefined || was === to || !same || !t || t.nodeType !== 3 || still.matches || !seen(e.getBoundingClientRect())) return;
    const d = +e.dataset.d || 0, end = t.data, t0 = performance.now(), me = e.run = (e.run || 0) + 1;
    const step = (now) => { if (e.run !== me || !t.isConnected || e.rv !== to) return; const k = Math.min(1, Math.max(0, (now - t0) / 480)); t.data = k < 1 ? nf(was + (to - was) * (1 - (1 - k) ** 4), d) : end; if (k < 1) requestAnimationFrame(step); };
    step(t0);
  });
}
/** What is at the top of the screen now, first the one the eye is on. */
const anchors = () => { const y = $('#bar').offsetHeight; return [...live().querySelectorAll('.r,.dy,.t')].map((e) => [e, e.getBoundingClientRect().top]).filter(([, t]) => t >= y).slice(0, 8); };
/** Where things stand before a section folds or unfolds. */
function folded(k) {
  const e = $(`[data-key="t-${k}"]`)?.nextElementSibling; if (!e) return null; const next = e.nextElementSibling, r = e.getBoundingClientRect(), s = getComputedStyle(e);
  return { k, top: r.top - parseFloat(s.marginTop), h: r.height, mt: parseFloat(s.marginTop), y: next ? next.getBoundingClientRect().top : r.bottom };
}
/** A section folds and unfolds. The new layout is in place at once; what stands below only slides there, which a phone does without effort. */
function fold({ k, top, h, mt, y }) {
  const t = $(`[data-key="t-${k}"]`), e = t?.nextElementSibling; if (!e) return; const shut = t.classList.contains('shut'), after = []; for (let n = e.nextElementSibling; n; n = n.nextElementSibling) after.push(n);
  [e, ...after].forEach((x) => x.getAnimations().forEach((a) => a.id === 'fold' && a.cancel())); e.classList.remove('folding'); e.style.marginBottom = '';
  if (still.matches) { if (!shut) fade(e); return; }
  const next = after[0], now = next ? next.getBoundingClientRect().top : e.getBoundingClientRect().bottom, full = shut ? h : e.getBoundingClientRect().height, o = { duration: 320, easing: EASE, id: 'fold' };
  // On its way out it keeps its size, but takes no room.
  if (shut) { e.classList.add('folding'); const s = getComputedStyle(e); e.style.marginBottom = -(e.offsetHeight + parseFloat(s.marginTop)) + 'px'; }
  const d = y - now, open = shut ? 0 : Math.max(0, Math.min(full, y - top - mt));
  after.forEach((n) => { const r = n.getBoundingClientRect(); if (Math.min(r.top, r.top + d) < innerHeight) n.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], o); });
  const side = '-24px', a = e.animate(shut ? [{ clipPath: `inset(${side} ${side} 0 ${side})`, opacity: 1 }, { clipPath: `inset(${side} ${side} 100% ${side})`, opacity: 0 }] : [{ clipPath: `inset(${side} ${side} ${full - open}px ${side})`, opacity: open ? 1 : .3 }, { clipPath: `inset(${side})`, opacity: 1 }], o);
  a.finished.then(() => { e.classList.remove('folding'); e.style.marginBottom = ''; }, () => {});
}
const bump = (e) => e && !still.matches && e.animate([{ transform: 'scale(1.07)' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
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
function showSheet(name, title, html, rec, tall, way = 0) {
  const box = $('#sheet'), fresh = !sh, other = !fresh && (sh.name !== name || sh.out);
  if (fresh) {
    box.innerHTML = '<div class="ov" data-a="close:1"></div><div class="sh" role="dialog" aria-modal="true"><div class="in"></div></div>';
    sh = { ov: box.firstChild, el: box.lastChild };
  }
  const { el } = sh, h0 = el.offsetHeight, body = $('.in:not(.old)', el), f0 = fresh ? 0 : $('.ft', body)?.offsetHeight || 0;
  clearTimeout(sh.end); sh.name = name; sh.at = ui.sheet; el.classList.toggle('rec', !!rec); el.classList.toggle('calm', rec === 'calm'); el.classList.toggle('tall', !!tall); el.setAttribute('aria-label', title);
  if (fresh) body.innerHTML = html;
  else if (other) {
    const old = body.cloneNode(true); old.classList.add('old'); old.inert = true; old.style.height = h0 + 'px'; old.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
    el.querySelectorAll('.old').forEach((e) => e.remove());
    const sy = $('.bd', body)?.scrollTop || 0; body.innerHTML = html; el.append(old); $('.bd', old).scrollTop = sy; el.classList.remove('typing'); root.setProperty('--kb', '0px');
    const x = still.matches ? 0 : way * 44; // one step deeper comes from the right, going back from the left
    old.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-x}px)` }], { duration: x ? 110 : 140, fill: 'forwards' }).finished.then(() => old.remove(), () => {}); body.animate([{ opacity: 0, transform: `translateX(${x}px)` }, { opacity: x ? .15 : .5, offset: x ? .12 : .5 }, { opacity: 1, transform: 'none' }], { duration: x ? 280 : 150, easing: x ? EASE : 'ease-out' });
  } else morph(body, html);
  if (fresh) { slide(el.offsetHeight + 24, 0); if (still.matches) { el.style.transform = 'none'; el.style.opacity = 0; } el.offsetHeight; slide(0, 380); } else if (sh.out) { sh.out = false; slide(0, 380); }
  sh.out = false;
  if (!fresh) {
    el.style.height = ''; grow(el, h0);
    // The keypad comes up from below with everything that stands on it.
    const ft = $('.in:not(.old) .ft', el), d = ft.offsetHeight - f0; if (tall && !other && d > 60 && !still.matches) ft.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 280, easing: EASE });
  }
  return fresh || other;
}
/** Its height goes from `h0` to what it is now, instead of jumping there. */
function grow(el, h0) {
  const h1 = el.offsetHeight; if (!sh || sh.el !== el || Math.abs(h1 - h0) <= 1 || still.matches || sh.held) return;
  el.style.transition = 'none'; el.style.height = h0 + 'px'; el.offsetHeight; el.style.transition = `transform 380ms ${EASE}, height 320ms ${EASE}`; el.style.height = h1 + 'px';
  clearTimeout(sh.grow); sh.grow = setTimeout(() => { if (sh && sh.el === el) el.style.height = ''; }, 340);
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
  const at = lowered(); if (sh.out) { sh.out = false; clearTimeout(sh.end); ui.sheet = sh.at; $('#to [data-a^="goon"]')?.parentElement.remove(); }
  sh.held = true; slide(at, 0); return { kind: 'sheet', y, at, trail: [] };
}
function dragSheet(h, y, now) { const d = h.at + y - h.y; track(h, y, now); slide(d < 0 ? -rubber(-d, 200) : d, 0); }
function dropSheet(h, y, now, cancel) {
  if (!sh) return; sh.held = false;
  const d = h.at + y - h.y, v = speed(h, now);
  // A short pull is not a wish to close: it needs some speed and some way.
  if (!cancel && ((v > .4 && d > 24) || (d > sh.el.offsetHeight * .3 && v > -.11))) { act.close(); draw(); } else slide(0, 320);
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

/* The content of a sheet pulls it down when it is already at its top; the page pulls down to update. On an iPhone the page does that by its own bounce: nothing
   here holds up the start of a scroll, because nothing outside the sheet may stop one. Elsewhere the page is moved by hand. */
const bounce = window.asPhone || CSS.supports('-webkit-touch-callout', 'none');
let pull = null;
const PULL = 64; // px until letting go updates
/** The logo's line is drawn in the space that opens under the title, from the first bit of way, and its dot appears when letting go is enough. While an update runs the line goes round. */
function pulled(px, ms) {
  const a = $('#app'), p = $('#ptr'), k = Math.max(0, Math.min(1, (px - 4) / (PULL - 4))); a.style.transition = p.style.transition = ms ? `transform ${ms}ms ${EASE}, opacity ${Math.min(ms, 160)}ms` : 'none';
  if (!bounce) a.style.transform = px ? `translateY(${px}px)` : ''; p.style.transform = `translate(-50%, ${px / 2 - 13}px) scale(${Math.max(.4, Math.min(1, px / 38))})`; p.style.opacity = Math.max(0, Math.min(1, (px - 4) / 12));
  if (px) { $('#ptr .l').style.strokeDashoffset = 101 * (1 - k); p.classList.toggle('set', px >= PULL); p.classList.toggle('run', syncing); }
}
document.addEventListener('touchstart', (e) => {
  pull = null; if (e.touches.length > 1) return; const t = e.touches[0], b = { x: t.clientX, y: t.clientY, trail: [] }, el = e.target;
  if (sh && !sh.out && el.closest('.bd,.ft') && !el.closest('textarea,.kp')) pull = { ...b, kind: 'body', bd: $('.in:not(.old) .bd', sh.el) };
  else if (!sh && S && conn && at() <= 0 && el.closest('#app,#bar') && !el.closest('.sg')) pull = { ...b, kind: bounce ? 'bounce' : 'page' };
}, { passive: true });
(bounce ? $('#sheet') : document).addEventListener('touchmove', (e) => {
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
  if (h.kind === 'body') dragSheet(h.drag, t.clientY, e.timeStamp); else { h.px = rubber(Math.max(0, dy), 180); pulled(h.px, 0); }
}, { passive: false });
function letGo(e) {
  const h = pull; pull = null; if (h?.kind === 'bounce' && e.type === 'touchend' && Math.max(-at(), h.far || 0) >= PULL) { sync(true); return; } if (!h || !h.on) return; setTimeout(() => { block = false; }, 60);
  if (h.kind === 'body') { dropSheet(h.drag, e.changedTouches[0].clientY, e.timeStamp, e.type === 'touchcancel'); return; }
  if (h.px < PULL || e.type === 'touchcancel') { pulled(0, 260); return; }
  // The page goes back at once; the ring beside the title tells the rest, and a line at the bottom what came.
  pulled(0, 300); sync(true);
}
document.addEventListener('touchend', letGo); document.addEventListener('touchcancel', letGo);

/* A finger from the left edge of a sheet goes one step back, as everywhere on an iPhone. */
let rim = null;
$('#sheet').addEventListener('touchstart', (e) => { const t = e.touches[0]; rim = e.touches.length === 1 && t.clientX < 36 && sh && !sh.out ? { x: t.clientX, y: t.clientY, at: e.timeStamp } : null; }, { passive: true });
$('#sheet').addEventListener('touchend', (e) => {
  const h = rim, t = e.changedTouches[0]; rim = null; if (!h || t.clientX - h.x < 60 || Math.abs(t.clientY - h.y) > 50 || e.timeStamp - h.at > 800) return;
  const b = $('.in:not(.old) header.h .lk', sh?.el); if (b && b.textContent === 'กลับ') b.click();
}, { passive: true });

/* ---------- a hairline under the blue bar once the page has gone under it ---------- */
const barOn = () => $('#bar').classList.toggle('on', at() > 6 && !!S);
// Should the phone not tell how far the bounce went, the way of the finger does.
if (bounce) document.addEventListener('touchmove', (e) => { if (pull?.kind === 'bounce') pull.far = rubber(Math.max(0, e.touches[0].clientY - pull.y), 180); }, { passive: true });
let low = false; // the logo is out
document.addEventListener('scroll', (e) => { if (!e.target.classList?.contains('pg') || e.target.hidden) return; barOn(); if (bounce) { const px = Math.max(0, -at()); if (px || low) { low = px > 0; pulled(S && conn ? px : 0, 0); } } }, { passive: true, capture: true });
