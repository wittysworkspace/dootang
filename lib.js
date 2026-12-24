'use strict';
/* Numbers, dates, small charts, icons. No state in here. */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- numbers ---------- */
const nf = (n, d = 0) => Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
/** Two decimals only when there is satang to show. */
const dec = (n) => (Math.round(Math.abs(n) * 100) % 100 ? 2 : 0);
const baht = (n) => '฿' + nf(n, dec(n)), whole = (n) => '฿' + nf(n);
const near = (n, d) => Math.round(n * 10 ** d), sg = (n, d = 0) => (near(n, d) > 0 ? '+' : near(n, d) < 0 ? '−' : ''), signed = (n) => sg(n) + whole(n);
const tone = (n, d = 0) => (near(n, d) > 0 ? 'up' : near(n, d) < 0 ? 'dn' : 'fl');
const cur = (n, sign, d = 0) => `<span class="m">${sign ? sg(n, d) : ''}<i>฿</i>${nf(n, d)}</span>`, exact = (n) => cur(n, 0, dec(n));
const r2 = (n) => Math.round(n * 100) / 100;
/** What a job brings in: what really came when it is paid, otherwise what is still owed: the price less the tax the client keeps back, less what came in already. */
const worth = (j) => (j.paid && j.got) || (!j.paid && j.left !== undefined ? j.left : j.due ?? j.amount), total = (l) => l.reduce((n, x) => n + worth(x), 0);
/** For a small cell: 123,456 does not fit, 123K does. */
const short = (n) => { const a = Math.abs(n); return a >= 999500 ? nf(a / 1e6, a < 99.5e5 ? 1 : 0) + 'M' : a >= 99950 ? nf(a / 1e3) + 'K' : nf(a); };
/** Whole baht for each part, so that what is shown adds up to the shown total. */
function rounded(parts) {
  const out = parts.map(Math.floor), left = Math.round(parts.reduce((a, b) => a + b, 0)) - out.reduce((a, b) => a + b, 0);
  parts.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0]).slice(0, Math.max(0, left)).forEach(([, i]) => { out[i]++; });
  return out;
}

/* ---------- dates, always as YYYY-MM-DD in Bangkok ---------- */
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'], WD = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const MONF = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'], WDF = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์'];
const bkk = (t = Date.now()) => new Date(new Date(t).getTime() + 7 * 36e5).toISOString();
const monOf = (d) => +d.slice(5, 7) - 1, dow = (d) => new Date(d.slice(0, 10) + 'T00:00:00Z').getUTCDay();
// A date never breaks over two lines.
const dm = (d) => +d.slice(8, 10) + '\u00a0' + MON[monOf(d)], wdm = (d) => WD[dow(d)] + '\u00a0' + dm(d), full = (d) => `${WDF[dow(d)]} ${+d.slice(8, 10)}\u00a0${MONF[monOf(d)]}`;
/** Month name, with the Thai year only when it is not this year. */
const monthName = (m) => MONF[monOf(m)] + yearOf(m);
/** The year, only when it is not this one. */
const yearOf = (d) => (d.slice(0, 4) === bkk().slice(0, 4) ? '' : ' ' + (+d.slice(0, 4) + 543));
const clock = (iso) => { const t = bkk(iso); return dm(t) + ' ' + t.slice(11, 16); };
const add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10), days = (a, b) => Math.round((Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / 864e5);
const shiftM = (m, n) => { const d = new Date(m + '-15T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
/** Weeks of a month, Monday first. Each week: 7 day strings, or null outside the month. */
function weeks(m) { const t0 = m + '-01', out = []; let d = add(t0, -((dow(t0) + 6) % 7)); do { const w = []; for (let i = 0; i < 7; i++) { w.push(d.startsWith(m) ? d : null); d = add(d, 1); } out.push(w); } while (d.startsWith(m)); return out; }

/* ---------- line charts ---------- */
/** Points of a line inside W x H, with room above and below for the labels. */
function points(v, W, H, pad) {
  const lo = Math.min(...v), hi = Math.max(...v);
  return v.map((n, i) => [v.length > 1 ? i / (v.length - 1) * W : W, hi === lo ? H / 2 : H - pad - (n - lo) / (hi - lo) * (H - 2 * pad)]);
}
const path = (P) => P.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join('');
const under = (P, H) => path(P) + `L${P[P.length - 1][0].toFixed(1)} ${H}L${P[0][0].toFixed(1)} ${H}Z`;
/** The page is at most 560 wide and stands in the middle of a wider window; `edge` is where it begins. */
const GAP = 16, whole0 = () => document.documentElement.clientWidth, width = () => Math.min(560, whole0()), edge = () => (whole0() - width()) / 2;
/** The big line on a card. `P` points, `c` up or dn, `tags` quiet labels at the highest and lowest point. */
function curve(P, w, H, { c, label, tags = [] }) {
  const [x, y] = P[P.length - 1];
  return `<svg class="${c}" width="${w}" height="${H}" viewBox="${-GAP} 0 ${w} ${H}" role="img" aria-label="${label}"><defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop stop-opacity=".22"/><stop offset="1" stop-opacity="0"/></linearGradient></defs><path class="zr" d="M0 ${P[0][1]}H${x}"/><path class="ar0" d="${under(P, H)}" fill="url(#fade)"/><path class="ln" d="${path(P)}"/>${tags.map(([i, t, low]) => { const [a, b] = P[i], end = a < 34 ? 'start' : a > w - GAP * 2 - 34 ? 'end' : 'middle'; return `<text class="tg" x="${end === 'start' ? 0 : end === 'end' ? w - GAP * 2 : a}" y="${low ? b + 16 : b - 8}" text-anchor="${end}">${t}</text>`; }).join('')}<path class="ru" d=""/><circle class="pt" cx="${x}" cy="${y}" r="4.6"/></svg>`;
}
/** Small line for one asset. `plain` when a chip beside it speaks of another span of time, so that two colours do not disagree. */
function mini(v, w, h, plain) {
  if (!v || v.length < 2) return `<svg width="${w}" height="${h}" aria-hidden="true"></svg>`;
  const c = plain ? '#8ba0c6' : v[v.length - 1] >= v[0] ? 'var(--upf)' : 'var(--dnf)', P = points(v, w, h, 3);
  return `<svg width="${w}" height="${h}" aria-hidden="true"><path d="${under(P, h)}" style="fill:${c}" opacity=".13"/><path d="${path(P)}" fill="none" style="stroke:${c}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

/* ---------- icons: Lucide (ISC). SpaceX mark: Simple Icons (CC0) ---------- */
const LU = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const IC = {
  'calendar-days': LU('<path d="M8 2v3M16 2v3"/><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01M16 17h.01"/>'),
  'layout-grid': LU('<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>'),
  pen: LU('<path d="M21.2 6.8a2.8 2.8 0 1 0-4-4L4 16l-2 6 6-2z"/><path d="m15 5 4 4"/>'), down: LU('<path d="m6 9 6 6 6-6"/>'), cart: LU('<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M12 6v9M8 11l4 4 4-4"/>'),
  left: LU('<path d="m15 18-6-6 6-6"/>'), right: LU('<path d="m9 18 6-6-6-6"/>'),
  'chart-line': LU('<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m19 9-5 5-4-4-3 3"/>'),
  briefcase: LU('<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>'),
  wallet: LU('<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>'),
  find: LU('<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.5-4.5"/>'), check: LU('<path d="M20 6 9 17l-5-5"/>'), x: LU('<path d="M18 6 6 18M6 6l12 12"/>'),
  set: LU('<path d="M20 7h-9M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>'), inbox: LU('<path d="M12 3v12M8 11l4 4 4-4"/><path d="M4 14v4a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-4"/>')
};
const SPACEX = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M24 7.417C8.882 8.287 1.89 14.75.321 16.28L0 16.583h2.797C10.356 9.005 21.222 7.663 24 7.417zm-17.046 6.35c-.472.321-.945.68-1.398 1.02l2.457 1.796h2.778zM2.948 10.8H.189l3.25 2.381c.473-.321 1.02-.661 1.512-.945Z"/></svg>';
const LOGOS = { GOOGL: 'googl', AAPL: 'aapl', NVDA: 'nvda', TSLA: 'tsla' };
const logo = (s, name) => { const f = s.startsWith('KKP') ? 'kkp' : LOGOS[s]; return `<span class="lg">${/^KKP\D*(500|100)/.test(s) ? `<em>${RegExp.$1}</em>` : ''}${f ? `<img src="logos/${f}.png" alt="" width="20" height="20">` : s === 'SPCX' ? SPACEX : `<b>${esc((name || s).slice(0, 2))}</b>`}</span>`; };
const arr = (n) => (Math.round(n * 100) ? `<svg class="ar" viewBox="0 0 11 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${n > 0 ? 'M1.5 9.5 9 2M3.5 1.6h5.9v5.9' : 'M1.5 1.5 9 9M3.5 9.4h5.9V3.5'}"/></svg>` : '');
