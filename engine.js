/* Made by backend/build.js from core.js and service.js. Do not edit. */
const Engine = (() => {
/* DooTang core: pure logic, no I/O. Runs unchanged in Google Apps Script and in Node. */

const ASSETS = {
  GOOGL: { name: 'Alphabet', kind: 'us', yahoo: 'GOOGL' },
  TSLA: { name: 'Tesla', kind: 'us', yahoo: 'TSLA' },
  AAPL: { name: 'Apple', kind: 'us', yahoo: 'AAPL' },
  NVDA: { name: 'NVIDIA', kind: 'us', yahoo: 'NVDA' },
  SPCX: { name: 'SpaceX', kind: 'us', yahoo: 'SPCX' },
  // Fund NAVs are published days late. `proxy` fills the gap until the real NAV arrives.
  'KKPUS500-UH-E': { name: 'S&P 500', kind: 'fund', cls: 'KKP US500-UH-E', proj: 'M0301_2567', proxy: 'SPY', min: 1000 },
  'KKPUS500-UH': { name: 'S&P 500 (คลาสเดิม)', kind: 'fund', cls: 'KKP US500-UH', proj: 'M0301_2567', proxy: 'SPY', min: 1000 },
  'KKPNDQ100-UH-E': { name: 'Nasdaq 100', kind: 'fund', cls: 'KKP NDQ100-UH-E', proj: 'M0690_2566', proxy: 'QQQ', min: 1000 }
};
const FX = 'THB=X';

const round = (n, d) => { const k = Math.pow(10, d === undefined ? 2 : d); return Math.round((n + Number.EPSILON) * k) / k; };
const addDays = (day, n) => { const t = new Date(day + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const weekday = (day) => new Date(day + 'T00:00:00Z').getUTCDay();
/** Calendar day in Bangkok for an instant. */
const bkkDay = (d) => new Date(new Date(d).getTime() + 7 * 3600e3).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);

function assetInfo(symbol) {
  return ASSETS[symbol] || { name: symbol, kind: 'us', yahoo: symbol };
}

/**
 * The market session a trade belongs to. US orders made after midnight in Thailand belong to the previous US day.
 * An order with a time waits for the next session: from a weekend for Monday, and a fund order after the cut-off (from 16:00) for the next day's NAV.
 * Rows with a day only, dividends, and purchases from the plan (their time is made up) go back to the last session.
 */
function sessionDay(trade) {
  let day = trade.at.slice(0, 10);
  const us = assetInfo(trade.symbol).kind === 'us', hour = trade.at.length > 10 ? Number(trade.at.slice(11, 13)) : -1, order = isOrder(trade);
  if (us && hour >= 0 && hour < (order ? 5 : 12)) day = addDays(day, -1); else if (!us && order && hour >= 16) day = addDays(day, 1);
  while (weekday(day) === 0 || weekday(day) === 6) day = addDays(day, order ? 1 : -1);
  return day;
}
const isOrder = (t) => t.at.length > 10 && t.action !== 'dividend' && t.source !== 'plan';

/** Forward-filled lookup over {day: value}. Days passed in must be ascending. */
function filler(series) {
  const keys = Object.keys(series || {}).sort();
  let i = -1;
  return (day) => {
    while (i + 1 < keys.length && keys[i + 1] <= day) i++;
    return i < 0 ? null : { day: keys[i], value: series[keys[i]] };
  };
}

/** Fill the days after the last published NAV using the index the fund follows, times USD/THB. */
function extendNav(nav, proxy, fx, lastDay) {
  const days = Object.keys(nav || {}).sort();
  if (!days.length) return { nav: {}, realUntil: null };
  const realUntil = days[days.length - 1];
  const out = Object.assign({}, nav);
  const p = filler(proxy), f = filler(fx);
  const p0 = p(realUntil), f0 = f(realUntil);
  if (p0 && f0) {
    Object.keys(proxy).filter((d) => d > realUntil && d <= lastDay).sort().forEach((d) => {
      const fd = f(d);
      out[d] = nav[realUntil] * (proxy[d] / p0.value) * (fd.value / f0.value);
    });
  }
  return { nav: out, realUntil };
}

/** How many of today's shares one share of that day became. */
const splitFactor = (splits, symbol, day) => (splits && splits[symbol] || []).reduce((n, x) => (x.day > day ? n * x.ratio : n), 1);

const isDone = (t) => !t.status || t.status === 'done';

/**
 * Rebuild the whole portfolio history from trades and daily prices.
 * Day result = change in value - money added that day, so topping up never looks like profit.
 */
function buildPortfolio(trades, prices, splits) {
  // On a Thai holiday a fund has no NAV: its order is carried out at the next one.
  const dayOf = (t) => { const day = sessionDay(t); return (assetInfo(t.symbol).kind === 'fund' && isOrder(t) && /^(?:buy|sell)$/.test(t.action) && Object.keys(prices[t.symbol] || {}).filter((d) => d >= day && d <= addDays(day, 7)).sort()[0]) || day; };
  // Within a day by time, because Dime lists the newest first. Without a time, or at the same minute, buying comes before selling.
  const turn = (t) => { const buy = /^(?:buy|switchIn)$/.test(t.action); return (t.at.length > 10 ? t.at : t.at + (buy ? 'T00:00' : 'T99:99')) + (buy ? 0 : 1); };
  // Past prices are already restated for later splits, so units bought before a split are restated the same way.
  const rawQty = (t) => t.raw, list = trades.filter(isDone).map((t) => { const day = dayOf(t); return Object.assign({}, t, { day, raw: t.qty, qty: t.qty * splitFactor(splits, t.symbol, day) }); })
    .sort((a, b) => { const x = a.day + turn(a), y = b.day + turn(b); return x < y ? -1 : x > y ? 1 : 0; });
  const none = { days: [], holdings: [], sold: [], sales: [], pending: [], total: null, navUntil: null };
  if (!list.length) return none;

  const fx = prices[FX] || {};
  const symbols = Array.from(new Set(list.map((t) => t.symbol)));
  const first = list[0].day;

  // Sessions are the days US stocks actually traded, plus today's partial session when there is one.
  const sessionSet = {};
  ['SPY', 'QQQ'].concat(symbols.filter((s) => assetInfo(s).kind === 'us')).forEach((s) => {
    Object.keys(prices[s] || {}).forEach((d) => { if (d >= first) sessionSet[d] = 1; });
  });
  const days = Object.keys(sessionSet).sort();
  const lastDay = days[days.length - 1] || '';

  let navUntil = null;
  const look = {}, realUntil = {};
  symbols.forEach((s) => {
    const a = assetInfo(s);
    if (a.kind === 'fund') {
      const ext = extendNav(prices[s], prices[a.proxy], fx, lastDay);
      realUntil[s] = ext.realUntil;
      look[s] = filler(ext.nav);
    } else look[s] = filler(prices[s]);
  });
  const fxLook = filler(fx);

  const pos = {};
  symbols.forEach((s) => { pos[s] = { qty: 0, basis: 0, cost: 0, last: 0, lastPrice: null, income: 0, realized: 0, buys: 0 }; });

  let i = 0, invested = 0, profit = 0;
  const out = [], sales = [];
  days.forEach((day) => {
    const flow = {}, income = {};
    while (i < list.length && list[i].day <= day) {
      const t = list[i++], p = pos[t.symbol];
      if (t.action === 'buy') { p.qty += t.qty; p.basis += assetInfo(t.symbol).kind !== 'us' ? t.thb : t.price ? t.price * rawQty(t) : t.thb / ((fxLook(day) || {}).value || 1); p.cost += t.thb; p.buys++; invested += t.thb; flow[t.symbol] = (flow[t.symbol] || 0) + t.thb; }
      else if (t.action === 'sell') {
        const part = p.qty ? Math.min(1, t.qty / p.qty) : 0;
        // `short`: more was sold than is on record as bought, so the profit is too high.
        sales.push(Object.assign({ id: t.id, at: t.at, symbol: t.symbol, qty: t.raw, thb: t.thb, cost: round(p.cost * part), gain: round(t.thb - p.cost * part) }, t.qty > p.qty * 1.001 + 1e-6 ? { short: true } : {}));
        p.realized += t.thb - p.cost * part; invested -= p.cost * part; p.cost *= 1 - part; p.basis *= 1 - part; p.qty *= 1 - part;
        flow[t.symbol] = (flow[t.symbol] || 0) - t.thb;
      } else if (t.action === 'dividend') { p.income += t.thb; income[t.symbol] = (income[t.symbol] || 0) + t.thb; }
      else if (t.action === 'switchOut') {
        // Cost and value travel to the matching switchIn; a switch is neither profit nor new money.
        const into = list.find((x) => x.action === 'switchIn' && x.day === t.day && x.symbol !== t.symbol);
        const part = p.qty ? Math.min(1, t.qty / p.qty) : 0;
        if (into) {
          const q = pos[into.symbol], moved = p.last * part;
          q.cost += p.cost * part; q.buys += p.buys; p.buys = 0;
          flow[into.symbol] = (flow[into.symbol] || 0) + moved;
          flow[t.symbol] = (flow[t.symbol] || 0) - moved;
        }
        p.cost *= 1 - part; p.qty *= 1 - part; p.basis *= 1 - part;
      } else if (t.action === 'switchIn') { p.qty += t.qty; p.basis += t.qty * (t.price || (look[t.symbol](day) || {}).value || 0); }
    }
    const rate = (fxLook(day) || { value: 0 }).value;
    let value = 0, pl = 0, estimated = false;
    const by = {};
    symbols.forEach((s) => {
      const p = pos[s];
      // Bought and sold on one day, or a dividend after the sale: nothing is held, but the money counts.
      if (p.qty < 1e-9 && !p.last && !flow[s] && !income[s]) return;
      const a = assetInfo(s), q = look[s](day);
      // No price yet: hold at cost instead of inventing a gain.
      const v = p.qty < 1e-9 ? 0 : q ? p.qty * q.value * (a.kind === 'us' ? rate : 1) : p.cost;
      const d = v - p.last - (flow[s] || 0) + (income[s] || 0);
      p.last = v; p.lastPrice = q ? q.value : null;
      value += v; pl += d;
      if (Math.abs(d) >= 0.005) by[s] = round(d);
      if (a.kind === 'fund' && p.qty > 1e-9 && realUntil[s] && day > realUntil[s]) estimated = true;
    });
    const added = Object.keys(flow).reduce((n, s) => n + flow[s], 0);
    const base = value - pl;
    profit += pl;
    out.push({ d: day, v: round(value), i: round(invested), pl: round(pl), pct: base > 0 ? round(pl / base * 100) : 0, p: round(profit), add: round(added), est: estimated ? 1 : 0, by });
  });

  // Orders whose day has no price yet are held at what they cost. The days and the line wait for the price, so a past day never changes.
  const wait = {}, pending = []; symbols.forEach((s) => { wait[s] = { qty: 0, thb: 0 }; });
  list.slice(i).filter((t) => t.action === 'buy' || t.action === 'sell').forEach((t) => {
    const p = pos[t.symbol], w = wait[t.symbol], part = p.qty ? Math.min(1, t.qty / p.qty) : 0;
    pending.push({ id: t.id, at: t.at, day: t.day, symbol: t.symbol, name: assetInfo(t.symbol).name, action: t.action, qty: t.raw, thb: t.thb });
    if (t.action === 'buy') { p.qty += t.qty; p.cost += t.thb; p.buys++; w.qty += t.qty; w.thb += t.thb; return; }
    sales.push(Object.assign({ id: t.id, at: t.at, symbol: t.symbol, qty: t.raw, thb: t.thb, cost: round(p.cost * part), gain: round(t.thb - p.cost * part) }, t.qty > p.qty * 1.001 + 1e-6 ? { short: true } : {}));
    p.realized += t.thb - p.cost * part; ['qty', 'cost', 'basis', 'last'].forEach((k) => { p[k] *= 1 - part; }); w.qty *= 1 - part; w.thb *= 1 - part;
  });
  if (!out.length) {
    if (!pending.length) return none;
    // The very first order: one day at cost, until there is a price.
    const thb = round(symbols.reduce((n, s) => n + wait[s].thb, 0)); out.push({ d: pending[0].at.slice(0, 10), v: thb, i: thb, pl: 0, pct: 0, p: 0, add: thb, est: 0, by: {} });
  }

  const value = out[out.length - 1].v, rateNow = (filler(fx)(lastDay || '9999') || { value: 0 }).value;
  // What Dime shows: a fund at the NAV of the last finished day, dollars at today's rate on both sides, and a cost that begins again at a switch.
  const dimeOf = (s) => {
    const p = pos[s], fund = assetInfo(s).kind === 'fund', k = fund ? 1 : rateNow; let v = p.last;
    if (fund && realUntil[s]) { const before = days[days.length - 2] || lastDay, q = filler(extendNav(prices[s], prices[assetInfo(s).proxy], fx, lastDay).nav)(before > realUntil[s] ? before : realUntil[s]); if (q) v = (p.qty - wait[s].qty) * q.value; }
    const c = p.basis * k + wait[s].thb; v += wait[s].thb; return { mv: v, usd: fund || !k ? 0 : v / k, pl: v - c, base: c };
  };
  const seen = {}; let sumV = 0, sumC = 0; symbols.filter((s) => pos[s].qty > 1e-9).forEach((s) => { const x = seen[s] = dimeOf(s); sumV += x.mv; sumC += x.base; });
  const waiting = days.length ? round(symbols.reduce((n, s) => n + wait[s].thb, 0)) : 0;
  const holdings = symbols.filter((s) => pos[s].qty > 1e-9).map((s) => {
    const p = pos[s], a = assetInfo(s);
    const held = p.last + wait[s].thb, gain = held - p.cost;
    if (realUntil[s] && (!navUntil || realUntil[s] < navUntil)) navUntil = realUntil[s];
    const x = seen[s];
    return Object.assign({ symbol: s, name: a.name, code: a.cls || s, mv: round(x.mv), usd: round(x.usd), pl: round(x.pl), plPct: x.base ? round(x.pl / x.base * 100) : 0, share: sumV ? round(x.mv / sumV * 100) : 0, kind: a.kind, qty: round(p.qty, 7), price: p.lastPrice === null ? null : round(p.lastPrice, 4), value: round(held), cost: round(p.cost), gain: round(gain), gainPct: p.cost ? round(gain / p.cost * 100) : 0, income: round(p.income), realized: round(p.realized), weight: value ? round(held / (value + waiting) * 100) : 0, buys: p.buys }, wait[s].thb ? { wait: { qty: round(wait[s].qty, 7), thb: round(wait[s].thb) } } : {});
  }).sort((a, b) => b.mv - a.mv);

  // Nothing left, and at least one sale: a class that was only switched is not among them.
  const sold = symbols.filter((s) => pos[s].qty <= 1e-9).map((s) => ({ s, l: sales.filter((x) => x.symbol === s) })).filter((x) => x.l.length).map(({ s, l }) => {
    const p = pos[s], a = assetInfo(s), add = (k) => round(l.reduce((n, x) => n + x[k], 0)), cost = add('cost');
    return { symbol: s, name: a.name, code: a.cls || s, kind: a.kind, thb: add('thb'), cost, realized: round(p.realized), realizedPct: cost ? round(p.realized / cost * 100) : 0, income: round(p.income), buys: p.buys, at: l[l.length - 1].at, short: l.some((x) => x.short) };
  }).sort((a, b) => (a.at < b.at ? 1 : -1));

  const end = out[out.length - 1];
  return { days: out, holdings, sold, sales, pending, navUntil, total: { mv: round(sumV), pl: round(sumV - sumC), plPct: sumC ? round((sumV - sumC) / sumC * 100) : 0, value: end.v, invested: end.i, gain: end.p, gainPct: end.i ? round(end.p / end.i * 100) : 0 }, lastTrade: list[list.length - 1].at.slice(0, 10) };
}

/** New York clock: is the US market open, and which US day is it. */
function usMarket(now) {
  const t = new Date(now), y = t.getUTCFullYear();
  const sunday = (m, n) => { const w = new Date(Date.UTC(y, m, 1)).getUTCDay(); return Date.UTC(y, m, 1 + (7 - w) % 7 + (n - 1) * 7, 7); };
  const summer = t.getTime() >= sunday(2, 2) && t.getTime() < sunday(10, 1) - 3600e3;
  const ny = new Date(t.getTime() - (summer ? 4 : 5) * 3600e3), mins = ny.getUTCHours() * 60 + ny.getUTCMinutes(), wd = ny.getUTCDay();
  return { day: ny.toISOString().slice(0, 10), open: wd > 0 && wd < 6 && mins >= 570 && mins < 960 };
}

/* ---------- DCA plan ---------- */

/** Starting point when nothing is set: the mix the owner has bought so far, and the usual spend of the last 6 active months. */
function habitPlan(trades) {
  const buys = trades.filter((t) => isDone(t) && t.action === 'buy');
  const months = Array.from(new Set(buys.map((t) => t.at.slice(0, 7)))).sort().slice(-6);
  if (!months.length) return { budget: 0, day: 1, targets: {}, fromHabit: true };
  const sums = {}; let total = 0; const dayCount = {};
  let recent = 0;
  buys.forEach((t) => {
    const s = t.symbol === 'KKPUS500-UH' ? 'KKPUS500-UH-E' : t.symbol;
    sums[s] = (sums[s] || 0) + t.thb; total += t.thb;
    if (months.indexOf(t.at.slice(0, 7)) >= 0) recent += t.thb;
    const d = Number(t.at.slice(8, 10)); dayCount[d] = (dayCount[d] || 0) + 1;
  });
  const targets = {};
  Object.keys(sums).forEach((s) => { targets[s] = Math.round(sums[s] / total * 100); });
  const drift = 100 - Object.keys(targets).reduce((n, s) => n + targets[s], 0);
  const top = Object.keys(targets).sort((a, b) => targets[b] - targets[a])[0];
  targets[top] += drift;
  const day = Number(Object.keys(dayCount).sort((a, b) => dayCount[b] - dayCount[a])[0]);
  return { budget: Math.round(recent / months.length / 100) * 100, day, targets, fromHabit: true };
}

/** The DCA day of a month; day 31 becomes the last day of a short month. */
function dueDay(plan, month) {
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return month + '-' + pad(Math.min(plan.day, last));
}
/** The month a purchase counts for. A purchase recorded from the plan can land on the next month's first trading day. */
const roundOf = (t) => t.round || t.at.slice(0, 7);

/** What a month may cost: the usual budget, or the larger one in a month the owner chose it for. */
const budgetOf = (plan, month) => (plan.more > plan.budget && (plan.big || []).indexOf(month) >= 0 ? plan.more : plan.budget);
/**
 * Splits `budget` over `rows` by their `want`, in 50-baht steps (Dime's smallest order), and sets `exact` and `amount`. Gives what is left over.
 * A fund that has a smallest order gets at least that or nothing: of all choices the one nearest to the plain split.
 */
function spread(budget, rows) {
  const STEP = 50, L = rows.filter((r) => r.want > 0), sum = L.reduce((n, r) => n + r.want, 0), least = (r) => assetInfo(r.symbol).min || 0, F = L.filter(least);
  rows.forEach((r) => { r.exact = sum && r.want > 0 ? budget * r.want / sum : 0; r.amount = 0; }); if (!sum || !(budget > 0)) return budget;
  let best = null;
  for (let bits = (1 << F.length) - 1; bits >= 0; bits--) {
    const on = L.filter((r) => !least(r) || bits & (1 << F.indexOf(r))), a = new Map(), low = new Set(); if (!on.length) continue;
    for (let again = true; again;) {
      again = false; const free = on.filter((r) => !low.has(r)), rest = budget - on.filter((r) => low.has(r)).reduce((n, r) => n + least(r), 0), w = free.reduce((n, r) => n + r.want, 0);
      on.forEach((r) => a.set(r, low.has(r) ? least(r) : rest * r.want / w));
      free.forEach((r) => { if (least(r) && a.get(r) < least(r) - 1e-6) { low.add(r); again = true; } });
    }
    const got = on.reduce((n, r) => n + a.get(r), 0); if (got > budget + 1e-6 || on.some((r) => a.get(r) < 0)) continue;
    const cost = L.reduce((n, r) => n + Math.abs((a.get(r) || 0) - r.exact), 0); if (!best || cost < best.cost - 1e-6) best = { a, cost };
  }
  const a = best ? best.a : new Map(L.map((r) => [r, r.exact])); // too small for any order that is allowed: the plain split says at least how much each would be
  a.forEach((x, r) => { r.want1 = x; r.amount = Math.floor((x + 1e-6) / STEP) * STEP; });
  let left = budget - L.reduce((n, r) => n + r.amount, 0);
  Array.from(a.keys()).sort((x, y) => (y.want1 - y.amount) - (x.want1 - x.amount)).forEach((r) => { if (left >= STEP) { r.amount += STEP; left -= STEP; } });
  L.forEach((r) => { delete r.want1; }); return left;
}
/** Budget by target share; whatever is left over goes to the largest share, so the sum is the budget. */
function shareOut(plan) {
  const rows = Object.keys(plan.targets).filter((s) => plan.targets[s] > 0).map((s) => ({ symbol: s, name: assetInfo(s).name, want: plan.targets[s] })), left = spread(plan.budget, rows);
  rows.sort((a, b) => b.exact - a.exact); const top = rows.find((r) => r.amount) || rows[0]; if (top) top.amount = round(top.amount + left);
  return rows.filter((r) => r.amount || !assetInfo(r.symbol).min).map((r) => ({ symbol: r.symbol, name: r.name, amount: r.amount }));
}

/**
 * The month each purchase counts for, one month only. Usually its own. A purchase just before the DCA day of the next month, when its own
 * month already has another one, is that next month's; so is one made up to 10 days late and far from its own month's day.
 */
function roundMap(plan, trades) {
  const buys = trades.filter((t) => isDone(t) && t.action === 'buy'), map = new Map(), day = (t) => t.at.slice(0, 10);
  buys.forEach((t) => map.set(t, roundOf(t)));
  if (!buys.length || !(plan.day >= 1)) return map;
  const months = Array.from(new Set(map.values())).sort(), next = (m) => addDays(m + '-28', 7).slice(0, 7), end = next(months[months.length - 1]);
  for (let m = months[0]; m <= end; m = next(m)) {
    if (buys.some((t) => map.get(t) === m)) continue;
    const due = dueDay(plan, m), gap = (t) => Math.abs(daysBetween(due, day(t)));
    const near = buys.filter((t) => !t.round && gap(t) <= 10).sort((a, b) => gap(a) - gap(b));
    const hit = near.find((t) => {
      const own = map.get(t), rest = buys.some((x) => map.get(x) === own && Math.abs(daysBetween(day(x), day(t))) > 3);
      return rest || (day(t) > due && daysBetween(day(t), dueDay(plan, own)) > 10);
    });
    if (hit) { const own = map.get(hit); near.filter((t) => map.get(t) === own && Math.abs(daysBetween(day(t), day(hit))) <= 3).forEach((t) => map.set(t, m)); }
  }
  return map;
}

/** Transfers to Dime that no purchase on record explains yet. One followed by a purchase within a few days is already used. */
function openTransfers(money, trades, today) {
  const buys = trades.filter((t) => isDone(t) && t.action === 'buy');
  return (money || []).filter((m) => !m.hidden && m.direction === 'out' && /dime|ไดม์|kkp|เกียรตินาคิน/i.test(m.who + ' ' + m.note) && m.at.slice(0, 10) <= today
    && !buys.some((t) => { const n = daysBetween(m.at.slice(0, 10), t.at.slice(0, 10)); return n >= 0 && n <= 5; }));
}

/** Months whose DCA day has passed with no purchase on record and no answer yet, oldest first. With `skipped`, the ones answered "did not buy". */
function missedRounds(plan, trades, skips, today, currentRows, money, skipped) {
  const map = roundMap(plan, trades);
  if (!map.size || !(plan.budget > 0)) return [];
  const have = {}; map.forEach((m) => { have[m] = 1; });
  const free = openTransfers(money, trades, today), out = [], now = today.slice(0, 7);
  for (let m = Object.keys(have).sort()[0]; m <= now; m = addDays(m + '-28', 7).slice(0, 7)) {
    const date = dueDay(plan, m);
    if (have[m]) continue;
    // The real day and total of that month's purchase, when the bank saw money go to Dime within 10 days. One transfer explains one month.
    const gap = (x) => Math.abs(daysBetween(date, x.at.slice(0, 10))), sent = free.filter((x) => gap(x) <= 10).sort((a, b) => gap(a) - gap(b))[0];
    if (sent) free.splice(free.indexOf(sent), 1);
    if ((skips.indexOf(m) >= 0) !== !!skipped || (skipped ? date > today : date >= today)) continue;
    const fresh = m === now && currentRows.some((r) => r.amount > 0);
    // This month's amounts are the ones already shown under the plan; past months follow the target shares.
    const rows = fresh ? currentRows.filter((r) => r.amount > 0).map((r) => ({ symbol: r.symbol, name: r.name, amount: r.amount })) : shareOut({ budget: budgetOf(plan, m), targets: plan.targets });
    // The bank's total, in the same proportions.
    const paid = sent && shareOut({ budget: sent.amount, targets: rows.reduce((o, r) => { o[r.symbol] = r.amount; return o; }, {}) });
    out.push(sent ? { month: m, date: sent.at.slice(0, 10), sent: { at: sent.at, amount: sent.amount }, rows: paid } : { month: m, date, rows });
  }
  return out;
}

/**
 * Price and units for a purchase recorded from the plan: the close of the first market day on or after the due date.
 * Until that day has a price the last known one stands in; with no price at all the units hold at cost.
 */
function pricePlan(t, prices, splits) {
  const a = assetInfo(t.symbol), fx = prices[FX] || {}, due = t.at.slice(0, 10), clock = a.kind === 'us' ? 'T22:00' : 'T12:00';
  const table = a.kind === 'fund' ? extendNav(prices[t.symbol], prices[a.proxy], fx, '9999').nav : prices[t.symbol] || {};
  const days = Object.keys(table).sort(), day = days.find((d) => d >= due), from = day || days[days.length - 1];
  const rate = a.kind === 'us' ? (from && filler(fx)(from) || {}).value : 1;
  if (!from || !rate) return { at: due + clock, qty: t.thb, price: 0 };
  return { at: (day || due) + clock, qty: round(t.thb / table[from] / rate / splitFactor(splits, t.symbol, day || due), 7), price: round(table[from], 4) };
}

/** Split the monthly budget so the portfolio moves toward the owner's own target mix. Sells nothing. */
function planDca(plan, holdings, trades, today, skips) {
  const month = today.slice(0, 7), map = roundMap(plan, trades), have = {};
  let boughtTotal = 0; map.forEach((m, t) => { have[m] = 1; if (m === month) boughtTotal += t.thb; });
  const after1 = (m) => addDays(m + '-28', 7).slice(0, 7);
  // Once the day has passed, the question about that month takes over (missedRounds).
  let nextM = month; if (have[month] || today > dueDay(plan, month) || (skips || []).indexOf(month) >= 0) nextM = after1(month);
  while (have[nextM]) nextM = after1(nextM);
  const next = dueDay(plan, nextM);

  const syms = Object.keys(plan.targets).filter((s) => plan.targets[s] > 0);
  const sum = syms.reduce((n, s) => n + plan.targets[s], 0) || 1;
  const val = {}; holdings.forEach((h) => { val[h.symbol] = h.value; });
  const held = syms.reduce((n, s) => n + (val[s] || 0), 0);
  const budget = budgetOf(plan, nextM), after = held + budget;
  const rows = syms.map((s) => {
    const target = plan.targets[s] / sum, now = held ? (val[s] || 0) / held : 0;
    return { symbol: s, name: assetInfo(s).name, target: round(target * 100, 1), now: round(now * 100, 1), want: Math.max(0, target * after - (val[s] || 0)), amount: 0 };
  });
  spread(budget, rows); rows.forEach((r) => { delete r.want; delete r.exact; });
  rows.sort((a, b) => b.amount - a.amount || b.target - a.target);
  return { next, inDays: daysBetween(today, next), budget, month: nextM, big: budget !== plan.budget, day: plan.day, fromHabit: !!plan.fromHabit, rows, boughtThisMonth: round(boughtTotal) };
}

/**
 * What came in since the day of the last round, beside what usually came in between two rounds (up to six of them, from the first money on record).
 * `usual` is null while there is no whole round to compare with. `lot`: clearly more than usual. The owner decides what to do with it.
 */
function roundIncome(plan, money, nextM, today) {
  const back = (m, n) => { for (; n > 0; n--) m = addDays(m + '-01', -1).slice(0, 7); return m; }, all = money.filter((m) => !m.hidden).map((m) => m.at.slice(0, 10)).sort()[0], from = dueDay(plan, back(nextM, 1));
  const sum = (a, b) => round(money.reduce((n, m) => (!m.hidden && m.direction === 'in' && (m.category === 'ค่างาน' || m.category === 'รายรับ') && m.at.slice(0, 10) >= a && m.at.slice(0, 10) < b ? n + m.amount : n), 0)), was = [];
  for (let k = 1; k <= 6 && all; k++) { const a = dueDay(plan, back(nextM, k + 1)); if (a < all) break; was.push(sum(a, dueDay(plan, back(nextM, k)))); }
  const now = sum(from, addDays(today, 1)), usual = round(was.reduce((n, x) => n + x, 0) / (was.length || 1)) || null; // nothing at all before is no measure
  return { from, now, usual, lot: usual !== null && now > 0 && now >= usual * 1.25 };
}

/* ---------- Reading text: Dime, bank alerts, chat ---------- */

const NUM = '((?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?)';
const toNum = (s) => Number(String(s).replace(/,/g, ''));
const compact = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
const EN_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_MONTHS_FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
// Only plausible years, so a price written after a date is not swallowed as one.
const YEAR = '(?:20[23]\\d|25[67]\\d|[2367]\\d)(?!\\d|,|\\.\\d|\\s*(?:k|K|พัน|บาท|บ\\.|฿))';
const pad = (n) => String(n).padStart(2, '0');

function findSymbol(text) {
  const flat = compact(text);
  // Longest code first, so ...-UH-E is not mistaken for ...-UH.
  const known = Object.keys(ASSETS).sort((a, b) => b.length - a.length).find((s) => flat.indexOf(compact(s)) >= 0);
  if (known) return known;
  const m = text.match(/(?:^|\n)\s*(?:Buy|Sell|Dividend|ซื้อ|ขาย|ปันผล)\s+([A-Z][A-Z.]{0,5})\b/);
  return m ? m[1] : null;
}

/** The one date of an order. With none, or two that differ, there is no telling when it was. */
function dimeDate(text) {
  const all = [];
  text.replace(/(record:?\s*)?(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})(?:\s*[-,–]?\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*([AP]M)?)?/gi, (_, record, d, mon, y, hh, mm, ap) => {
    const k = EN_MONTHS.indexOf(mon.toUpperCase()), day = y + '-' + pad(k + 1) + '-' + pad(d);
    if (record || k < 0 || addDays(day.slice(0, 8) + '01', d - 1) !== day) return;
    if (hh) { let h = Number(hh); if (ap) h = h % 12 + (/P/i.test(ap) ? 12 : 0); all.push(day + 'T' + pad(h) + ':' + mm); } else all.push(day);
  });
  const names = TH_MONTHS_FULL.concat(TH_MONTHS.map((x) => x.replace(/\./g, '\\.?')));
  text.replace(new RegExp('(?<![\\d.,])(\\d{1,2})\\s*(' + names.join('|') + ')\\s*(\\d{4}|\\d{2})(?!\\d)(?:\\s*[-,–]?\\s*(?:เวลา\\s*)?(\\d{1,2}):(\\d{2}))?', 'g'), (_, d, mon, y, hh, mm) => {
    const k = names.findIndex((n) => new RegExp('^' + n + '$').test(mon)) % 12; let year = Number(y);
    if (year < 100) year += year > 50 ? 2500 : 2000;
    if (year > 2400) year -= 543;
    const day = year + '-' + pad(k + 1) + '-' + pad(d);
    if (addDays(day.slice(0, 8) + '01', d - 1) === day) all.push(day + (hh ? 'T' + pad(hh) + ':' + mm : ''));
  });
  const timed = all.filter((x) => x.length > 10), one = Array.from(new Set(timed.length ? timed : all));
  return one.length === 1 ? one[0] : null;
}

/**
 * Reads the text of a Dime Activity screenshot (one row or many). Failed and cancelled orders are skipped.
 * An order that is not certain is never returned as a trade: `cut` has the ones without their own date, `unread` counts the rest, `left` is their text.
 */
function parseDime(text, fx, today) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const chunks = []; let cur = null;
  lines.forEach((l) => {
    if (/^(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}$/i.test(l) || new RegExp('^(?:' + TH_MONTHS_FULL.join('|') + ')\\s*\\d{4}$').test(l)) { cur = null; return; }
    // The top or bottom of a screen: what follows belongs to another picture.
    if (/^(Activity|Done|Home|Transaction History)$/i.test(l)) { cur = null; return; }
    if (/^(Buy|Sell|Dividend|Switch out|ซื้อ|ขาย|ปันผล)(\s|$)/i.test(l)) { cur = [l]; chunks.push(cur); } else if (cur) cur.push(l);
  });
  const trades = [], cut = [], left = []; let skipped = 0, unread = 0;
  chunks.forEach((c) => {
    const t = c.join('\n'), flat = t.replace(/\n/g, ' '), bad = () => { unread++; left.push(t); };
    if (/unsuccessful|cancel|expired|failed|pending|ไม่สำเร็จ|ยกเลิก|หมดอายุ|รอดำเนินการ/i.test(flat)) { skipped++; return; }
    const after = (re) => { const m = flat.match(new RegExp('(?:' + re + ')\\s*[:=]?\\s*' + NUM, 'i')); return m ? toNum(m[1]) : null; };
    // Dollars are counted at the rate of the order's own day when `fx` is a function.
    const at = dimeDate(flat), fxRate = typeof fx === 'function' ? fx(at ? at.slice(0, 10) : today) : fx, put = (l) => {
      if (at && at.slice(0, 10) <= addDays(today, 1) && at > '2015') l.forEach((x) => trades.push(x)); else { cut.push({ rows: l, text: t }); left.push(t); }
    };
    const cashes = (flat.match(new RegExp(NUM + '\\s*(THB|USD|บาท)', 'ig')) || []).map((x) => ({ n: toNum(x.match(new RegExp(NUM))[1]), ccy: /USD/i.test(x) ? 'USD' : 'THB' }));

    if (/^Switch out/i.test(t)) {
      const parts = flat.split(/Switch in/i);
      const from = findSymbol(parts[0]), into = parts[1] ? findSymbol(parts[1]) : null;
      const inQty = after('(?<!\\/)Units? \\(In\\)'), inNav = after('NAV\\/Unit \\(In\\)');
      const outM = flat.match(new RegExp(NUM + '\\s*Units(?!\\s*\\()', 'i'));
      if (from && into && inQty && outM) put([
        { at, symbol: from, action: 'switchOut', qty: toNum(outM[1]), price: 0, thb: 0, ccy: 'THB', status: 'done' },
        { at, symbol: into, action: 'switchIn', qty: inQty, price: inNav || 0, thb: 0, ccy: 'THB', status: 'done' }]);
      else bad();
      return;
    }
    const symbol = findSymbol(t);
    if (!symbol) { bad(); return; }
    const kind = assetInfo(symbol).kind;
    if (/^(Dividend|ปันผล)/i.test(t)) {
      const all = flat.match(new RegExp(NUM + '\\s*(THB|USD)(?!\\s*\\d*\\|)', 'ig')) || [];
      const last = all.length ? all[all.length - 1].match(new RegExp(NUM + '\\s*(THB|USD)', 'i')) : null;
      if (!last) { bad(); return; }
      // Tax taken from a dividend is on a row of its own: money out.
      const sign = /^Dividend\s+Withholding|^(?:Dividend|ปันผล)[^\d]*ภาษี/i.test(flat) ? -1 : 1;
      put([{ at, symbol, action: 'dividend', qty: 0, price: 0, thb: round(sign * toNum(last[1]) * (/USD/i.test(last[2]) ? fxRate : 1)), ccy: 'USD', status: 'done' }]);
      return;
    }
    // A limit is not what was paid; it can stand above the price that was.
    let price = after('Executed Price|Avg\\.? price|Average price'); if (price === null) price = after('NAV|ราคาเฉลี่ย|(?<!Limit |Stop )Price|ราคา');
    let qty = after('Shares|Units|Quantity|จำนวนหุ้น|จำนวนหน่วย|จำนวน(?!เงิน)');
    if (qty === null) { const m = flat.match(new RegExp(NUM + '\\s*(?:shares?|units?|หุ้น|หน่วย)', 'i')); qty = m ? toNum(m[1]) : null; }
    // Two different unit counts: the end of another order is stuck to this one.
    const units = new Set((flat.match(new RegExp('(?:Shares|Units)\\s*[:=]?\\s*' + NUM, 'ig')) || []).map((x) => toNum(x.match(new RegExp(NUM))[1])));
    // Without a price there is nothing to check the units against: a screen read column by column puts the price where the units belong.
    if (!qty || !price || units.size > 1) { bad(); return; }
    const ccy = kind === 'us' ? 'USD' : 'THB';
    // Units, price and total must agree, or a digit was misread. The rate of the day is within 2% of Dime's; before any rate of that time is here it is a guess.
    const rough = typeof fx === 'function' && fx.knows && !fx.knows(at ? at.slice(0, 10) : today) ? 0.25 : 0.05;
    const near = (x) => { const k = x.n / (qty * price * (x.ccy === ccy ? 1 : ccy === 'USD' ? fxRate : 1 / fxRate)) - 1; return Math.abs(k) <= (x.ccy === ccy ? 0.05 : rough); };
    const cash = cashes.find(near);
    if (cashes.length && !cash) { bad(); return; }
    const thb = cash && cash.ccy === 'THB' ? cash.n : (cash ? cash.n : qty * price) * (ccy === 'USD' ? fxRate : 1);
    put([{ at, symbol, action: /^(Sell|ขาย)/i.test(t) ? 'sell' : 'buy', qty, price, thb: round(thb), ccy, status: 'done' }]);
  });
  return { trades, skipped, unread, cut, left };
}

/** Dividends of a few satang: the rate of the day and rounding move them more than 3%. Tax is negative, so never the same as the dividend. */
const samePay = (a, b) => a.thb * b.thb > 0 && Math.abs(a.thb - b.thb) <= Math.max(0.1, Math.abs(a.thb) * 0.05);
/** Same asset, action and units, whatever the day: an order whose date was cut off, seen again. */
const sameOrder = (a, b) => a.symbol === b.symbol && a.action === b.action && (a.action === 'dividend' ? samePay(a, b) : Number(a.qty).toFixed(4) === Number(b.qty).toFixed(4) && Math.abs(a.thb - b.thb) <= Math.max(1, a.thb * 0.05));
/** Same asset, day and units. A dividend has no units, its baht follow the rate of the day it was pasted, and it may be on record under its record date. */
const likeOrder = (a, b) => a.symbol === b.symbol && a.action === b.action && (a.action === 'dividend' ? Math.abs(daysBetween(a.at.slice(0, 10), b.at.slice(0, 10))) <= 20 && samePay(a, b) : a.at.slice(0, 10) === b.at.slice(0, 10) && Number(a.qty).toFixed(4) === Number(b.qty).toFixed(4));

/** A mail subject without Re: and Fwd:. */
const stripRe = (s) => String(s || '').replace(/^(?:\s*(?:re|fwd?|ตอบกลับ|ส่งต่อ)\s*:\s*)+/i, '').trim();

/** ๑๒๐ as 120. The length stays the same. */
const arabic = (s) => String(s).replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50)).replace(/(?<=\d)，(?=\d)/g, ',');

/* ---------- Codes and passwords: never stored, by any way in ---------- */
// Words that name a code or a password.
const SECRET = /(?<![A-Za-z])(?:O\.?T\.?P|m?PIN|CV[VC]2?|2FA|TAC)(?![A-Za-z])|โอทีพี|one[- ]?time|two[- ]factor|รหัส\s*(?:OTP|PIN|ผ่าน|พิน|ยืนยัน|ลับ|ความปลอดภัย|ใช้ครั้งเดียว|เข้า(?:ใช้|สู่))|(?:หมายเลข|ตัวเลข|เลข)\s*(?:ยืนยัน|ลับ)|(?:verification|security|access|log-?in|sign-?in|authentication|confirmation|activation)\s+code|verification\s+number|pass\s?(?:code|word|phrase)/i;
// Kinds of number that a payment has and that are not secret.
const REFS = 'อ้างอิง|อนุมัติ|รายการ|ธุรกรรม|การชำระ|ลูกค้า|สาขา|ร้าน|สินค้า|สมาชิก|พนักงาน|บริษัท|ผู้ขาย|ผู้รับ|ใบแจ้ง|ใบเสร็จ|บิล|ไปรษณีย์|พัสดุ|เครื่อง|ธนาคาร|บัญชี|บริการ|คำสั่งซื้อ|ออเดอร์|จอง|โครงการ|ตู้|จุด', REFE = 'transaction|txn|trace|order|invoice|bill|merchant|customer|member|branch|terminal|approval|authori[sz]ation|booking|tracking|receipt|postal|zip|swift|bank';
// Words that say so only when a bare number is close: รหัส 839201, 839201 is your code.
const HINT = new RegExp('รหัส(?!\\s*(?:' + REFS + '))|โค้ด(?!\\s*ส่วนลด)|(?<!(?:ref|reference|qr|bar|promo|discount|' + REFE + ')\\s*)\\bcode\\b|\\btoken\\b|(?:กรอก|ใส่|ป้อน)\\s*(?:ตัวเลข|หมายเลข|เลข)|(?:กรอก|ป้อน)\\s*(?=\\d)|\\benter\\b|(?:เพื่อ|สำหรับ)(?:การ)?ยืนยัน|to (?:verify|confirm|authori[sz]e)|หมดอายุใน|expires? in|valid for \\d|ห้ามบอก|อย่าบอก|(?:do not|don[\'’]t|never) share', 'i');
const ADVICE = /ห้าม|อย่า|ไม่(?:ควร|มี|เคย|ขอ|ส่ง|บอก|ให้|เปิดเผย)|\bnever\b|\bdo(?:es)? not\b|\bdon['’]t\b/i;
const isSecret = (text) => SECRET.test(text);
const anyOf = (re, t, f) => { const g = new RegExp(re.source, 'ig'); let m; while ((m = g.exec(t))) if (f(m)) return true; return false; };

/** Whether a text holds a code or a password. Amounts, references, accounts, dates and telephone numbers are not taken for one. */
function hasCode(text) {
  // Dime's search box says "Enter a stock symbol", next to the clock and the battery: no code there.
  let t = arabic(text).replace(/enter a stock symbol/ig, '').replace(/\s/g, ' ');
  if (!SECRET.test(t) && !HINT.test(t)) return false;
  const mask = (re) => { t = t.replace(new RegExp(re, 'ig'), (x) => '_'.repeat(x.length)); };
  const N = '\\d[\\d,]*(?:\\.\\d+)?', ID = '(?=[A-Z-]*\\d)[A-Z0-9-]{3,}(?![A-Z0-9-])(?!\\s*(?:คือ|เป็นรหัส|(?:เพื่อ|สำหรับ)(?:การ)?ยืนยัน|is\\b|to (?:verify|confirm)))', SEP = '\\s*(?:(?:no|number|id|code|คือ|is|เลขที่|หมายเลข)\\b\\.?|[:#.])?\\s*:?\\s*';
  mask('(?:อ้างอิง|(?<![A-Z])ref(?:erence)?\\b)' + SEP + ID); mask('(?:รหัส|หมายเลข|เลขที่|เลข)\\s*(?:' + REFS + ')' + SEP + ID); mask('\\b(?:' + REFE + ')\\s*(?:(?:no|number|id|code)\\b\\.?|[:#])\\s*:?\\s*' + ID); mask('(?<![ก-๙])เลขที่\\s*:?\\s*' + ID);
  // The number right behind the word is the code, whatever comes after it, unless it is plainly an amount.
  const NEXT = '\\s*(?:ของ\\s*(?:คุณ|ท่าน))?\\s*(?:คือ|เป็น|is\\b)?[\\s:=(-]*', AMT = '(?!\\d|[.,]\\d|\\s*(?:บาท|บ\\.))';
  if (new RegExp('(?:' + SECRET.source + ')' + NEXT + '(?=[A-Z]*-?\\d)[A-Z\\d-]{4,12}(?![A-Z\\d])' + AMT, 'i').test(t) || new RegExp('(?:' + HINT.source + ')' + NEXT + '(?:[A-Z]{1,3}-)?\\d{4,8}' + AMT, 'i').test(t) || /(?<![A-Z])CV[VC]2?\D{0,12}\d{3,4}(?!\d)/i.test(t)) return true;
  if (/(?:password|passphrase|รหัส\s*ผ่าน)\s*(?:ของ\s*(?:คุณ|ท่าน))?\s*(?:[:=]|คือ|is\b)\s*[^\s_]/i.test(t)) return true;
  if (String(text).split('\n').some((l) => !ADVICE.test(l) && /(?:password|passphrase|รหัส\s*ผ่าน)\s+(?!(?:with|to|or|and|for|if|has|was|via|in|on|at|by|K|SCB|app|wi-?fi|internet|mobile|online|successful\w*|reset|change\w*)\b)[A-Za-z]/i.test(l))) return true;
  // Behind บัญชี, ยอด or a currency a bare number of 5 to 8 digits may just as well be the code.
  const N2 = '(?:\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+\\.\\d+|\\d{1,4})(?!\\d)';
  const CUR = '(?:บาท|บ\\.|(?:฿|THB|baht|USD|EUR|GBP|JPY|\\$|€|£|¥)(?!\\s*\\d))', MON = TH_MONTHS_FULL.concat(TH_MONTHS.map((x) => x.replace(/\./g, '\\.?')), ['(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?']).join('|');
  mask('(?<![\\d.,])' + N + '\\s*' + CUR); mask('(?:฿|THB|USD|EUR|GBP|JPY|\\$|€|£|¥)\\s*' + N2); mask('(?:จำนวน(?:เงิน)?|ยอด(?:เงิน)?|คงเหลือ|ละ|ราคา|งบ|ค่าจ้าง|ค่าตัว|รวม|ทั้งหมด|amount|balance)\\s*(?:\\([^)]{1,8}\\))?\\s*:?\\s*' + N2); mask('(?<![\\d.,])\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?(?!\\d)'); mask('(?<![\\d.,])\\d+\\.\\d{2}(?![\\d.])');
  mask('(?<!\\d)\\d{1,4}([/.-])\\d{1,2}\\1\\d{2,4}(?!\\d)'); mask('(?<!\\d)\\d{1,2}\\s*(?:' + MON + ')\\s*,?\\s*(?:\\d{4}|\\d{2})?(?!\\d)'); mask('(?:' + MON + ')\\s*\\d{1,2},?\\s*\\d{4}(?!\\d)'); mask('(?<!\\d)\\d{1,2}[:.]\\d{2}(?::\\d{2})?(?!\\d)'); mask('(?:©|\\(c\\)|พ\\.ศ\\.|ค\\.ศ\\.)\\s*\\d{4}');
  mask('(?<![A-Z\\d])(?=[\\dx*•-]*[x*•])(?=[\\dx*•-]*\\d)[\\dx*•-]{3,}'); mask('(?<!\\d)\\d+-\\d+(?:-\\d+)+'); mask('(?:บัญชี|บ/ช\\.?|บช\\.?|a/c|account|acct?\\.?|ลงท้าย(?:ด้วย)?|ending(?: in)?)\\s*(?:no\\.?|ending(?: in)?|เลขที่|:)?\\s*(?:\\d{9,}|\\d{3,4}(?!\\d))');
  mask('(?<!\\d)0\\d(?:[ -]?\\d){7,8}(?!\\d)'); mask('(?:โทร\\.?|\\btel\\b\\.?|\\bcall\\b|cent(?:er|re))[^\\d]{0,14}\\d{4}(?!\\d)'); mask('(?:กรุงเทพ\\S*|กทม\\.?|bangkok)\\s*\\d{5}(?!\\d)'); mask('\\d{9,}'); mask('(?<!\\d)\\d+\\s*(?:หุ้น|หน่วย|คะแนน|แต้ม|shares?|units?|points?)');
  const LONE = /(?<![A-Za-z\d.,/])\d(?:[ -]?\d){3,7}(?![\d/]|[.,]\d)/, near = (from, to) => (m) => LONE.test(t.slice(Math.max(0, m.index - from), m.index + m[0].length + to));
  // Six digits on their own are a code wherever they stand in a text that names one.
  return (SECRET.test(t) && /(?<![A-Za-z\d.,/])(?:\d{6}|\d{3}[ -]\d{3})(?![\d/]|[.,]\d)/.test(t)) || anyOf(SECRET, t, near(60, 120)) || anyOf(HINT, t, near(40, 60));
}

/** A text that may be stored, or '' when it carries a code. A payment that only warns about codes ("อย่าบอกรหัส OTP") is kept, without the warning where that can be cut off. */
function safeText(text) {
  if (hasCode(text)) return '';
  if (!isSecret(text)) return text;
  const out = String(text).split('\n').map((l) => (!isSecret(l) || !ADVICE.test(l) ? l : l.slice(0, Math.min(l.search(SECRET), l.search(ADVICE))).replace(/\S*$/, ''))).filter((l) => l.trim()).join('\n').trim();
  return moneyIn(out) === moneyIn(text) ? out : text;
}
/** How many amounts a text has, foreign ones too. */
const moneyIn = (text) => { const m = amountsIn(text); return m.all.length + m.foreign; };

const CATEGORIES = [
  ['ลงทุน', /dime|kkp|เกียรตินาคิน|ลงทุน|กองทุน/i],
  ['อาหาร', /grab ?food|lineman|line man|foodpanda|cafe|coffee|กาแฟ|ข้าว|อาหาร|ชานม|ก๋วยเตี๋ยว|หมูกระทะ|ชาบู|ร้านอาหาร|7-?eleven|เซเว่น|ขนม|กินข้าว|บุฟเฟ่|pasta|ramen|hachiban|hai ?di ?lao|ย่าง|ปิ้ง/i],
  ['เดินทาง', /\bgrab\b|bolt|\bbts\b|\bmrt\b|taxi|แท็กซี่|น้ำมัน|ptt|ปตท|bangchak|ทางด่วน|easy ?pass|ค่ารถ|วิน|เครื่องบิน/i],
  ['อุปกรณ์/ซอฟต์แวร์', /adobe|apple\.com|icloud|google|canva|epidemic|artlist|envato|openai|claude|chatgpt|sd ?card|เลนส์|กล้อง|ฮาร์ดดิสก์|ssd/i],
  ['ที่อยู่/บิล', /ค่าเช่า|ค่าห้อง|คอนโด|ค่าไฟ|ค่าน้ำ|ค่าเน็ต|ais|true|dtac|เอไอเอส|แอดวานซ์|ดีแทค|การไฟฟ้า|การประปา/i],
  ['ช้อปปิ้ง', /shopee|lazada|tiktok ?shop|ติ๊กต๊อก|ช้อปปี้|ลาซาด้า|paragon|the mall|central|big ?c|lotus|uniqlo|เสื้อ|รองเท้า/i],
  ['บันเทิง', /netflix|spotify|youtube|steam|หนัง|คอนเสิร์ต/i]
];
function guessCategory(text, direction, rules) {
  const t = String(text || '');
  // A name of one letter would be found in nearly every text.
  const learned = Object.keys(rules || {}).find((k) => k.trim().length > 1 && t.toLowerCase().indexOf(k.toLowerCase()) >= 0);
  if (learned) return rules[learned];
  if (direction === 'in') return 'รายรับ';
  const hit = CATEGORIES.find((c) => c[1].test(t));
  return hit ? hit[0] : 'อื่นๆ';
}

/** A transfer to a person, by the name alone: a title in front, or two or three plain Thai words with nothing of a shop or a company. */
const isPerson = (who) => {
  const t = String(who || '').trim(); if (/บริษัท|บจก|บมจ|หจก|ร้าน|ถุงเงิน|จำกัด|มูลนิธิ|วัด|โรงเรียน|โรงพยาบาล|มหาวิทยาลัย|สำนัก|กรม|การไฟฟ้า|การประปา|shop|store|co\.|ltd|company/i.test(t)) return false;
  return /^(?:นาย|นางสาว|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.|ว่าที่|คุณ)\s*[ก-๙]/.test(t) || /^(?:mr|mrs|ms|miss)\.?\s+[a-z]/i.test(t) || /^[ก-๙]{2,}(?:\s+[ก-๙]{2,}\**){1,2}$/.test(t);
};
const TO_PERSON = 'โอนให้คนอื่น';

/** What the client really pays: 3% less when tax is withheld. */
const dueOf = (j) => (j.tax ? round(j.amount * 0.97) : j.amount);

/**
 * Every amount of money in a text: numbers with a currency, two decimals, or "จำนวนเงิน" in front. Dates, times and account numbers are left out.
 * `one` is the amount only when there is no doubt about it. `all` also has the balance and the fee, for the owner to choose from. `foreign` counts amounts in other money.
 */
function amountsIn(text) {
  const NOT = '(?![\\d.,]*\\d)', CUR = '(?:บาท|บ\\.|บ(?=\\s|$)|THB|baht|฿|\\.?-(?=\\s|$))', FOREIGN = '(?:USD|EUR|GBP|JPY|CNY|SGD|HKD|AUD|CAD|CHF|KRW|TWD|MYR|VND|US\\$|\\$|€|£|¥|ดอลลาร์|ยูโร|ปอนด์|เยน|หยวน|วอน)';
  const names = TH_MONTHS_FULL.concat(TH_MONTHS.map((x) => x.replace(/\./g, '\\.?'))).join('|');
  let t = ' ' + arabic(text).replace(/\s+/g, ' ') + ' ', foreign = 0;
  const drop = (re, flags) => { t = t.replace(new RegExp(re, flags || 'ig'), ' ¦ '); };
  drop('(?<![\\d.,])\\d{1,2}([/.-])\\d{1,2}\\1\\d{2,4}(?!\\d)');
  drop('(?<!\\d)\\d{1,2}\\s*(?:' + names + ')\\s*(?:(?:20|25)?\\d{2}(?![\\d,.]*\\d)(?!\\s*' + CUR.replace('\\.?-', '\\.-') + '))?');
  // In "22 ธ.ค. 2569 - 14:05" the dash belongs to the time: a year is not "2569.-".
  drop('(?<!\\d)\\d{1,2}\\s*(?:' + EN_MONTHS.join('|') + ')[a-z]*\\.?,?\\s*(?:20|25)\\d{2}(?![\\d,.]*\\d)');
  drop('(?<!\\d)\\d{1,2}:\\d{2}(?::\\d{2})?'); drop('(?<!\\d)\\d{1,2}\\.\\d{2}\\s*น(?:\\.|(?=\\s))'); drop('เวลา\\s*\\d{1,2}\\.\\d{2}');
  // Account numbers: masked with x or *, written with dashes, or bare digits right after a word for account.
  drop('(?<![A-Za-z\\d])(?=[\\dx*•-]*[x*•])(?=[\\dx*•-]*\\d)[\\dx*•-]+'); drop('(?<![\\d.,])\\d+-\\d+(?:-\\d+)+');
  drop('(?:บัญชี|บ\\/ช\\.?|บช\\.?|เลขที่(?:บัญชี|รายการ)?|a\\/c|account|acct?\\.?|ลงท้าย(?:ด้วย)?|no\\.)\\s*:?\\s*\\d{3,}' + NOT + '(?!\\s*' + CUR + ')');
  // Foreign money is money too, but how many baht it was is not in the text.
  [NUM + '\\s*' + FOREIGN, FOREIGN + '\\s*' + NUM + NOT].forEach((re) => { t = t.replace(new RegExp(re, 'ig'), () => { foreign++; return ' ¦ '; }); });
  const read = (x) => {
    const out = []; let doubt = false;
    x.replace(/(?<![\d.,])\d[\d.,]*/g, (raw, i) => {
      const tok = raw.replace(/[.,]+$/, ''), before = x.slice(0, i), after = x.slice(i + tok.length);
      if (/^\s*%/.test(after)) return raw;
      // "1 ,500.00": the rest of the number stands behind a gap.
      if (/^\s+[,.]\s*\d{3}(?!\d)/.test(after)) { doubt = true; return raw; }
      const cur = new RegExp('^\\s*' + CUR, 'i').test(after) || /(?:฿|THB|\((?:บาท|THB)\)\s*:?)\s*$/i.test(before), label = (before.match(/(จำนวน(?:เงิน)?|amount|เป็นเงิน)\s*(?:\((?:บาท|THB)\))?\s*:?\s*$/i) || [])[1] || '';
      if (!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/.test(tok)) { if (cur || label || /\.\d{2}$/.test(tok)) doubt = true; return raw; }
      if (!cur && !/\.\d{2}$/.test(tok) && !(label && (label !== 'จำนวน' || /,/.test(tok)))) return raw;
      // "12, 500.00", "12 500.00" and "5O0.00" are one number that was read in pieces.
      if (/\d\s*[,.]\s*$/.test(before) || (/\d\s+$/.test(before) && /^\d{3}(?!\d)/.test(tok)) || /^[A-Za-z]{1,3}[.,]?\d/.test(after) || /[\d.,][A-Za-z]$/.test(before)
        // "I2,500.00", "1;500.00" and "1'500.00": the first digit was read as something else.
        || (/[A-Za-z;'’،_|]$/.test(before) && !/(?:THB|baht|amount)$/i.test(before))) { doubt = true; return raw; }
      if (toNum(tok) > 0) out.push({ n: toNum(tok), label });
      return raw;
    });
    return { out, doubt };
  };
  const all = read(t).out, value = '\\s*' + NUM + '\\s*' + CUR + '?';
  // What is left, a limit and a fee are never the amount that was paid.
  drop('(?:วงเงิน|\\blimits?\\b|คงเหลือ|(?<!ช่วย)เหลือ|ที่ใช้ได้|ใช้ได้|ถอนได้|เงินในบัญชี|\\bbal(?:ance)?\\b|\\bavail\\w*)\\D{0,24}' + value); drop('(?:ค่าธรรมเนียม|\\bfee\\b)\\D{0,12}' + value);
  const main = read(t), uniq = (l) => Array.from(new Set(l.map((x) => x.n))), named = uniq(main.out.filter((x) => x.label)), every = uniq(main.out);
  return { one: main.doubt ? 0 : every.length === 1 ? every[0] : named.length === 1 ? named[0] : 0, all: uniq(all).slice(0, 6), foreign, clean: t.replace(/¦/g, ' ').replace(/\s+/g, ' ').trim() };
}

/* Words of an offer, and words of money that has not moved: failed, cancelled, still to come, asked for. */
const OFFER = /สมัคร|ขึ้นไป|ต่อปี|(?:แนะนำ|ชวน)เพื่อน|เปิดบัญชี|คลิก|ลิงก์|สูงสุด|เมื่อ(?:ใช้จ่าย|ซื้อ|ช้อป|โอน|เติม|ฝาก|ชำระ)|เพียง|ครบ(?:ทุก|\s*[\d฿])|ร่วมรายการ|ลุ้น|โปรโมชั่?น|โปรเด็ด|ฟรี(?!\s*ค่าธรรมเนียม)|ส่วนลด|สิทธิ์|สิทธิพิเศษ|แลกรับ|รางวัล|กู้ได้|อนุมัติไว|\bapply\b|\bup to\b|\bearn\b|\bclick\b|promotion|\boffer\b|per year|\bp\.a\./i;
const CREDIT = /สินเชื่อ|เงินกู้|ผ่อน|\bloan\b/i;
const NOT_YET = /ไม่สำเร็จ|ล้มเหลว|ปฏิเสธ|ยกเลิก|กำหนดชำระ|ครบกำหนด|โปรดชำระ|กรุณาชำระ|ต้องชำระ|ค้างชำระ|รอ(?:ชำระ|ดำเนินการ|การ)|ใบแจ้งยอด|คำขอ|เรียกเก็บ|ขอรับเงิน|(?:^|\s|ระบบ|ธนาคาร|เรา|กำลัง)จะ|จะ(?:ถูก|หัก|ได้|โอน|มี|ครบ)|ล่วงหน้า|ตั้ง(?:รายการ|เวลา|ค่า)|(?:ปรับ|เปลี่ยน|เพิ่ม|ลด)วงเงิน|พรุ่งนี้|อย่าลืม|ภายใน\s*(?:วัน|\d)|failed|unsuccessful|declined|cancel|\bdue\b|\brequest|will be|reminder|upcoming|scheduled/i;
/* Words that a notice of a finished payment is made of. */
const PLAIN = new RegExp(['K\\s?PLUS|K-?Bank|SCB(?: Easy| Connect)?|Krungthai(?: NEXT)?|KTB|BBL|Bualuang(?: mBanking)?|ttb(?: touch)?|KMA|krungsri|GSB|MyMo|LINE BK|PromptPay|QR|ATM|CDM',
  'your|account|acct?|a\\/c|card|transaction|amount|has been|have been|was|is|of|on|to|from|at|in(?:to)?|you|have|no|ref(?:erence)?|successful(?:ly)?|completed|received|payment|purchase|date|time|alert|THB|baht'].map((w) => '\\b(?:' + w + ')\\b').concat(
  'กสิกรไทย|ไทยพาณิชย์|กรุงไทย|กรุงเทพ|กรุงศรี|ออมสิน|ธนาคาร|ธ\\.|พร้อมเพย์|แจ้งเตือน|แจ้ง|หลังทำรายการ|เลขที่รายการ|หมายเลขอ้างอิง|รหัสอ้างอิง|อ้างอิง|รายการ|การ|ทำ|มี|ยอด|จำนวนเงิน|จำนวน|เป็นเงิน|บัญชีออมทรัพย์|บัญชี|บ\\/ช\\.?|บช\\.?|เลขที่|ลงท้าย|ด้วย|ของ|คุณ|ท่าน',
  'โอนเงิน|โอน|เงินฝาก|เงินปันผล|เงินเดือน|ดอกเบี้ย|เงินคืน|เงิน|เข้า|ออก|ถูก|ได้|รับ|ไปยัง|ไปที่|ไป|จาก|เมื่อ|วันที่|วันนี้|เวลา|ณ|น\\.|สำเร็จ|เรียบร้อย|แล้ว|ผ่าน|แอป|ตู้|เครื่อง|สาขา|ค่าสินค้า|ค่าบริการ|สินค้า|บริการ|บัตรเดบิต|บัตรเครดิต|บัตร|เครดิต|เดบิต|บิล|อัตโนมัติ|คงเหลือ|บาท|บ\\.|฿').join('|'), 'ig');

const OUT = /เงินออก|โอนเงินออก|หักบัญชี|หักเงิน|ถอนเงิน|ชำระ(?:ค่า|เงิน|บิล)?|จ่ายบิล|จ่ายเงิน|ใช้จ่าย|โอนไป|โอนเงินให้|โอนเงินสำเร็จ|โอน(?:เงิน)?(?=.{0,30}ไปยัง(?!\s*บัญชี(?:ของ)?(?:คุณ|ท่าน)))|เติมเงิน|ซื้อสินค้า|withdraw(?:al|n)?|transfer(?:red)? to|payment(?! received)|paid|debit(?:ed)?|spent/ig;
// "โอนเงินเข้าบัญชี นาย ข" is money sent, unless the account is the owner's.
const IN = /(?<!โอน)เงินเข้า|เงินโอนเข้า|(?:มีเงิน|ดอกเบี้ย(?:เงินฝาก)?|เงินปันผล|เงินเดือน)\s*(?:จำนวน(?:เงิน)?\s*)?[\d,.]+\s*(?:บาท|บ\.|THB)?\s*(?:ได้)?(?:ถูก)?(?:โอน)?เข้า|โอน(?:เงิน)?เข้าบัญชี(?:ของ)?(?:คุณ|ท่าน)(?!\S)|(?<!ผู้)รับโอน|รับเงิน|ได้รับ(?!การ|อนุมัติ)|ฝากเงิน|เงินคืน|คืนเงิน(?!ให้|กู้)|deposit(?:ed)?|received|transfer(?:red)? from|refund(?:ed)?|credited/ig;
// A bare number right behind such a word is an amount: "เงินเข้า 50", "Paid 45 to 7-Eleven".
const SMALL = new RegExp('(?:' + OUT.source + '|' + IN.source + ')\\s*(?:จำนวน(?:เงิน)?|ยอด|เงิน|สำเร็จ|แล้ว|of)?\\s*:?\\s*\\d+(?![\\d.,]*\\d)(?!\\s*(?:%|[A-Za-z]*\\s*(?:วัน|เดือน|ปี|ชม|ชั่วโมง|นาที|ครั้ง|รายการ|ธนาคาร|บัญชี|ราย|GB|MB|days?|times?|hours?)))', 'i');
/* Words of a mail or a notice about a limit, not about a payment. "วงเงินคงเหลือ" stands in ordinary card notices. */
const LIMIT = /วงเงิน(?!\s*(?:บัตร\s*)?(?:คงเหลือ|เหลือ|ที่เหลือ|ที่ใช้ได้|ใช้ได้))|(?<!avail\w*\s+(?:credit\s+)?)\blimits?\b/i;
// Said of a payment that happened. The other words are also what an offer asks for, so they need one more sign.
const DONE = /(?<!โอน)เงินเข้า|เงินโอนเข้า|เงินออก|หักบัญชี|รับโอน|มีเงิน|ดอกเบี้ย|transfer(?:red)? (?:to|from)|debited|credited|received|paid|spent/i;
const ACCOUNT = /(?<![A-Za-z\d])(?=[\dx*•-]*[x*•])(?=[\dx*•-]*\d)[\dx*•-]{4,}|(?:บัญชี|บ\/ช|บช\.?|a\/c|acct?\.?)\s*\d{3,}/i;
/* A name that starts like a person's, a shop's or a company's. Whatever words it holds, it is a name. */
const PARTY = /^(?:(?:จาก|from|ไปยัง|ไปที่|ให้|ที่|to|at|(?:ใช้จ่าย|สินค้า|ชำระเงิน)\s*ที่)\s*)?(?:นาย|นางสาว|นาง|น\.ส\.|ด\.[ชญ]\.|คุณ|ที่?ร้าน|ร้าน|บริษัท|บจก|บมจ|หจก|mr|mrs|ms|miss)|\b(?:shop|store|cafe|co\.|ltd)/i;

/** The text with its amounts as ฿, so that a name may have digits in it, as 7-Eleven. */
const marked = (t, m) => m.clean.replace(new RegExp('(?:THB|฿)?\\s*(?<![\\d.,])' + NUM + '(?![\\d.,]*\\d)\\s*(?:บาท|บ\\.|บ(?=\\s|$)|THB|baht|฿|\\.?-(?=\\s|$))?', 'ig'), (x, n) => (m.all.indexOf(toNum(n)) >= 0 ? ' ฿ ' : x));
const END = '(?=\\s*฿|\\s*$|\\s*จำนวน|\\s*สำเร็จ|\\s+(?:เข้า|วันที่|เมื่อ|เวลา|ไปยัง|ผ่าน|เลขที่|รหัส|ref|to\\b|has\\b|was\\b|on\\b|\\d{6,}))', NAME = '\\s*([^฿]{2,70}?)' + END;
const FROM = new RegExp('(?:จาก|\\bfrom\\b)' + NAME, 'i'), TO = new RegExp('(?:ไปยัง|ไปที่|ให้|ที่ร้าน|ร้าน|(?:ใช้จ่าย|สินค้า|ชำระเงิน)\\s*ที่|(?<=\\s)ที่\\s|โอนไป|\\bto\\b|\\bat\\b)' + NAME, 'i');
/** Without the names of persons and shops: words inside a name say nothing about the text. */
const nameless = (said) => [FROM, TO].reduce((x, re) => x.replace(re, (all) => (PARTY.test(all) ? ' ' : all)), said);
const sells = (text) => String(text).split('\n').some((l) => OFFER.test(nameless(marked(l, amountsIn(l)))));

/**
 * Bank alert. `row` only when it reads as a finished payment: a known wording, one amount, no word of an offer or of money that has not moved,
 * and nothing else in it, unless it also states the balance, the account and the time, or says สำเร็จ. `ad` when it looks like advertising.
 * `doubt` for every other text with money in it, `both` when it speaks of money in and of money out. An empty answer means there is no money in the text, so nothing is lost by dropping it.
 */
function readBank(text) {
  const t = arabic(text).replace(/\s+/g, ' ').replace(/(?:หาก|ถ้า)\S*\s?(?:ไม่ได้ทำ|ไม่ใช่)\s?รายการ.*$/, '').replace(/(?:คลิก|กด|แตะ)\s?(?:ที่นี่)?\s?(?:เพื่อ)?\s?ดู(?:รายละเอียด|รายการ|ข้อมูล|เพิ่มเติม)\S*/g, '').trim();
  const o = t.search(OUT), i = t.search(IN), m = amountsIn(t), cents = /\d\.\d{2}(?!\d)/.test(m.clean), over = /สำเร็จ|เรียบร้อย|(?<!ได้)แล้ว|success/i.test(t);
  const account = ACCOUNT.test(t), left = /(?:(?<!ช่วย)เหลือ|ใช้ได้|\bbal(?:ance)?\b|\bavail\w*)\D{0,24}\d/i.test(t), time = /\d{1,2}:\d{2}|\d{1,2}\.\d{2}\s*น/.test(t), dated = time || !!thaiDate(t.replace(/มะรืน|พรุ่งนี้|เมื่อวาน|วันนี้/g, ' '), '2026-01-01');
  if (!m.all.length && !m.foreign && !SMALL.test(m.clean) && !(/บาท|บ\.|฿|THB|baht/i.test(t) && /\d/.test(t)) && !((o >= 0 || i >= 0) && /\d{3}/.test(t))) return {};
  const said = marked(t, m);
  const letters = (x) => x.replace(/[^A-Za-zก-๙]/g, ''), named = (re) => { const x = said.match(re), n = x ? x[1].trim() : ''; return letters(n.replace(PLAIN, '')) ? n : ''; };
  const open = nameless(said), offer = OFFER.test(open), credit = CREDIT.test(open), later = NOT_YET.test(open), who = named(FROM) || named(TO);
  const dir = o < 0 && i >= 0 ? 'in' : i < 0 && o >= 0 ? 'out' : '';
  if ((offer || (credit && o < 0)) && !account && !left && !dated && !cents && !over && !later && !((o >= 0 || i >= 0) && who)) return { ad: true };
  const unsure = Object.assign({ doubt: true, dir }, o >= 0 && i >= 0 ? { both: true } : {}), bare = [FROM, TO].reduce((x, re) => x.replace(re, ' '), said);
  if ((o < 0 && i < 0) || !m.one || later || LIMIT.test(open) || offer || credit || (bare.search(OUT) >= 0 && bare.search(IN) >= 0)) return unsure;
  const rest = letters([IN, OUT, PLAIN].reduce((x, re) => x.replace(re, ' '), bare));
  if (rest ? !(left || (account && time) || (cents && /สำเร็จ|successful/i.test(t))) : !DONE.test(t) && !cents && !account && !left && !time && !over) return unsure;
  return { row: { direction: i >= 0 && (o < 0 || i < o) ? 'in' : 'out', amount: m.one, who } };
}

/**
 * A mail from the bank. Its subject says what happened and its lines give the values, among advice and links. Answers like readBank.
 */
function readMail(subject, body) {
  const head = stripRe(subject), lines = String(body || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean), all = head + '\n' + lines.join('\n');
  const facts = lines.filter((l) => !/^(?:\**\s*)?(?:หาก|ถ้า|หมายเหตุ|โปรด|กรุณา|ธนาคาร(?:จะ|ขอ|ไม่)|สอบถาม|ติดต่อ|if\b|please|note|should you|for (?:more|further))|คลิก|\bclick\b|https?:/i.test(l) && !(sells(l) && !/:\s*\S/.test(l))), text = facts.join('\n');
  const out = /(?:ผล|แจ้ง|ยืนยัน|รายการ)\s*(?:การ)?(?:ทำรายการ)?\s*(?:โอนเงิน(?!เข้า)|ชำระ|จ่าย|เติมเงิน|ถอนเงิน|ใช้จ่าย|หักบัญชี|เงินออก)|\b(?:transfer|payment|withdrawal|top[- ]?up|purchase|debit)\b(?! received)/i.test(head);
  const into = /เงินเข้า|(?<!ผู้)รับเงิน|(?<!ผู้)รับโอน|โอน(?:เงิน)?เข้า|ฝากเงิน|คืนเงิน|เงินคืน|\b(?:received|incoming|deposit|refund|credit(?:ed)?)\b/i.test(head), m = amountsIn(text);
  // A mail about a limit or a setting names amounts that nobody paid.
  const about = /วงเงิน|\blimits?\b/i.test(all) || /เพิ่มบัญชี|เปลี่ยนแปลง|แก้ไขข้อมูล|ลงทะเบียน|\b(?:chang|updat|register|add)(?:ed?|ing)\b/i.test(head), wrong = about || NOT_YET.test(head) || /ไม่สำเร็จ|ล้มเหลว|ปฏิเสธ|ยกเลิก|ล่วงหน้า|failed|unsuccessful|declined|cancel|scheduled/i.test(text), won = /สำเร็จ|เรียบร้อย|success|completed/i.test(head + '\n' + text), dir = out && !into ? 'out' : into && !out ? 'in' : '';
  if (dir && !wrong && m.one && ACCOUNT.test(text) && (won || dir === 'in') && !sells(head)) {
    const label = dir === 'out' ? '(?:ชื่อบัญชีผู้รับ\\S*|ชื่อผู้รับ\\S*|ผู้รับ(?:เงิน|โอน)\\S*|(?:เพื่อ)?เข้าบัญชี(?:บริษัท|ชื่อ)?|ชื่อบัญชี|ชื่อบริษัท|ชื่อร้านค้า|ชำระให้\\S*|(?:to |payee |received? )?account name|payee(?: name)?|biller(?: name)?|company(?: name)?|merchant(?: name)?|to)' : '(?:ชื่อผู้โอน\\S*|ผู้โอน\\S*|จาก(?:ชื่อ)?(?:บัญชี)?|sender(?: name)?|from(?: account)?(?: name)?)';
    const who = Array.from(text.matchAll(new RegExp('(?:^|\\n)' + label + '\\s*:[ \\t]*([^\\n:]*)(?=\\n|$)', 'ig')), (x) => x[1].trim()).find((x) => /[A-Za-zก-๙]{2}/.test(x) && !ACCOUNT.test(x)) || '';
    return { row: { direction: dir, amount: m.one, who: who.slice(0, 70) } };
  }
  const b = wrong ? {} : readBank(head + '\n' + text);
  if (b.row) return b;
  const whole = readBank(all);
  if (!whole.row && !whole.doubt && !whole.ad) return {};
  return sells(all) && !dir && !ACCOUNT.test(all) ? { ad: true } : { doubt: true, dir: dir || whole.dir || '' };
}
/** The time and the number of the payment that a mail prints, as { at, ref }, or {}. The mail itself may come after midnight or much later. `sent`: when it came. */
function mailFacts(body, sent) {
  const t = arabic(body || ''), line = (t.match(/(?:วันที่(?:และเวลา)?\s*(?:ที่)?\s*(?:ทำรายการ|โอนเงิน|ชำระเงิน)|วัน\s*(?:และ|\/|-)?\s*เวลา\s*(?:ที่)?\s*ทำรายการ|transaction\s+date(?:\s*(?:\/|and|&)\s*time)?)\s*:?[ \t]*([^\n]+)/i) || [])[1] || '';
  const en = dimeDate(line) || '', day = en.slice(0, 10) || (/\d{4}|[ก-๙]\.?\s*\d{2}/.test(line) && thaiDate(' ' + line.replace(/วันที่/g, ' '), sent.slice(0, 10))) || '', time = line.match(/(\d{1,2}):(\d{2})/);
  if (!day || day > sent.slice(0, 10) || daysBetween(day, sent.slice(0, 10)) > 3) return {};
  if (!time) return day === sent.slice(0, 10) ? {} : { at: day + 'T12:00', loose: true };
  const at = en.length > 10 ? en : day + 'T' + pad(time[1]) + ':' + time[2], ref = (t.match(/(?:เลขที่\s*(?:ทำ)?รายการ|transaction\s+(?:no|number|id)\.?)\s*:?\s*(?=[A-Za-z]*\d)([A-Za-z0-9]{8,})/i) || [])[1] || '';
  return at > sent.slice(0, 11) + '24' || Number(time[1]) > 23 ? {} : ref ? { at, ref } : { at };
}
/** What is kept of a long mail: from its start, or from where the first amount is near. */
function mailText(subject, body, max) {
  const l = [subject].concat(String(body || '').split(/\r?\n/)).map((x) => x.trim()).filter(Boolean), whole = l.join('\n');
  if (whole.length <= max || moneyIn(whole.slice(0, max))) return whole.slice(0, max);
  const k = l.findIndex((x) => moneyIn(x)), near = [];
  if (k < 0) return whole.slice(0, max);
  // The line with the amount, then as many of the lines before it as fit, then what follows.
  const line = l[k].length > 600 ? l[k].slice(Math.max(0, l[k].search(/\d[\d,]*\.\d{2}|\d[\d,]*\s*(?:บาท|THB)|(?:THB|฿)\s*\d/i) - 200)).slice(0, 600) : l[k];
  for (let i = k - 1, room = 500; i > 0 && i >= k - 4 && l[i].length <= room; i--) { room -= l[i].length; near.unshift(l[i]); }
  return [l[0].slice(0, 200), '…'].concat(near, line, l.slice(k + 1)).join('\n').slice(0, max);
}
const parseBank = (text) => readBank(text).row || null;

const REF = /เลขที่\s*(?:รายการ|อ้างอิง)|รหัสอ้างอิง|หมายเลขอ้างอิง|transaction\s+(?:id|no)|reference/i;
/** Text that is a transfer slip, whether or not its values can be read. */
const slipLike = (text) => /สำเร็จ|success/i.test(text) && !/ไม่สำเร็จ|unsuccess/i.test(text) && REF.test(text);
const PAID = /(?:โอน|ชำระ|จ่าย|เติม|ถอน|ฝาก|รับ)เงิน|ใช้จ่าย|เงินเข้า|เงินออก|เงินโอน|หักบัญชี|จ่ายบิล|ชำระค่า|รับโอน|ทำรายการ|\b(?:payment|paid|transfer(?:red)?|received|purchase|withdrawal|deposit(?:ed)?|refund(?:ed)?)\b/i, ENDED = /สำเร็จ|เรียบร้อย|success|completed/i;
/**
 * A picture that tells of a finished payment but does not read as a slip. It has an amount, and a slip number, or says สำเร็จ with a day,
 * or speaks of paying with an amount to the satang and one more sign: a day, that it is done, an account or a bank. A chat about money has none of these.
 */
const payLike = (text) => {
  const t = arabic(text).replace(/\s+/g, ' '); if (/ไม่สำเร็จ|unsuccess|\bfailed\b/i.test(t) || !moneyIn(t)) return false;
  const day = !!(thaiDate(t.replace(/มะรืน|พรุ่งนี้|เมื่อวาน|วันนี้|วันที่/g, ' '), '2026-01-01') || dimeDate(t) || /\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}\s(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(t)), ended = ENDED.test(t);
  return REF.test(t) || (ended && day) || (PAID.test(t) && /\d\.\d{2}(?!\d)/.test(t) && (day || ended || ACCOUNT.test(t) || /K\s?PLUS|K-?Bank|\bSCB\b|Krungthai|\bttb\b|PromptPay|พร้อมเพย์|กสิกร|ไทยพาณิชย์/i.test(t)));
};

/**
 * Text of a transfer slip picture. `ownName` tells money sent from money received;
 * without it a slip is taken as money sent, because banks save slips for the sender.
 * Null when the amount, the day, or the owner's side cannot be read for certain.
 */
function parseSlip(text, today, ownName) {
  const flat = arabic(text).replace(/[ \t]+/g, ' ');
  if (!slipLike(flat)) return null;
  const one = flat.replace(/\n/g, ' '), amount = amountsIn(one).one, day = slipDay(one, today);
  if (!amount || !day) return null;
  const ref = (one.match(/(?:เลขที่\s*(?:รายการ|อ้างอิง)|รหัสอ้างอิง|หมายเลขอ้างอิง|transaction (?:id|no)\.?|reference(?: no\.?)?)\s*:?\s*([A-Za-z0-9]{8,})/i) || [])[1] || '';
  const names = flat.split('\n').map((l) => l.trim()).filter((l) => /^(?:นาย|นางสาว|นาง|น\.ส\.|คุณ|บริษัท|บจก|บมจ|หจก|ร้าน|mr\.?\s|mrs\.?\s|ms\.?\s|miss\s)/i.test(l));
  const own = (ownName || '').trim(), isOwn = (n) => own && n && n.replace(/\s/g, '').toLowerCase().indexOf(own.replace(/\s/g, '').toLowerCase()) >= 0;
  if (own && !isOwn(one)) return null;
  const incoming = !!own && !isOwn(names[0]) && names.slice(1).some(isOwn);
  const who = incoming ? names[0] : names.find((n, i) => i > 0 && !isOwn(n)) || (own && !isOwn(names[0]) ? names[0] : '') || '';
  const time = one.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(?:น|$|\s)/);
  return Object.assign(time ? {} : { loose: true }, { direction: incoming ? 'in' : 'out', amount, who: who || '', ref, at: day + 'T' + (time ? pad(time[1]) + ':' + time[2] : '12:00') });
}
/** The date printed on a slip. Words such as วันนี้ in the note are not the date, and a slip is never from a coming day. */
function slipDay(t, today) {
  const d = thaiDate(t.replace(/มะรืน|พรุ่งนี้|เมื่อวาน|วันนี้|วันที่/g, ' '), today) || (dimeDate(t) || '').slice(0, 10);
  return d && d <= today ? d : null;
}

/** Finds a Thai date in free text: วันนี้, พรุ่งนี้, 25 ธ.ค., 25/12, วันที่ 25. */
function thaiDate(text, today) {
  if (/มะรืน/.test(text)) return addDays(today, 2);
  if (/พรุ่งนี้/.test(text)) return addDays(today, 1);
  if (/เมื่อวาน/.test(text)) return addDays(today, -1);
  if (/วันนี้/.test(text)) return today;
  const y0 = Number(today.slice(0, 4));
  const build = (d, m, y) => {
    let year = y ? Number(y) : y0;
    if (year < 100) year += year > 50 ? 2500 : 2000;
    if (year > 2400) year -= 543;
    if (d < 1 || d > 31 || m < 1 || m > 12) return null;
    let out = year + '-' + pad(m) + '-' + pad(d);
    if (!y) { const gap = daysBetween(today, out); if (gap > 200) out = (year - 1) + out.slice(4); else if (gap < -200) out = (year + 1) + out.slice(4); }
    // 31 ก.พ. is not a day.
    return addDays(out.slice(0, 8) + '01', d - 1) === out ? out : null;
  };
  for (let k = 0; k < 12; k++) {
    const name = '(?:' + TH_MONTHS_FULL[k] + '|' + TH_MONTHS[k].replace(/\./g, '\\.?') + ')';
    const m = text.match(new RegExp('(\\d{1,2})\\s*' + name + '\\s*(' + YEAR + ')?'));
    if (m) return build(Number(m[1]), k + 1, m[2]);
  }
  const s = text.match(/(?:^|\s)(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=\s|$)/);
  if (s) return build(Number(s[1]), Number(s[2]), s[3]);
  const v = text.match(/วันที่\s*(\d{1,2})(?!\d)/);
  if (v) return build(Number(v[1]), Number(today.slice(5, 7)), null);
  return null;
}

function stripDates(text) {
  const names = TH_MONTHS_FULL.concat(TH_MONTHS.map((x) => x.replace(/\./g, '\\.?'))).join('|');
  return text.replace(new RegExp('(?:วันที่\\s*)?\\d{1,2}\\s*(?:' + names + ')\\s*(?:' + YEAR + ')?', 'g'), ' ')
    .replace(/(?:^|\s)\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?=\s|$)/g, ' ').replace(/วันที่\s*\d{1,2}(?!\d)/g, ' ')
    .replace(/\d{1,2}[:.]\d{2}\s*น\.?/g, ' ').replace(/มะรืนนี้|มะรืน|พรุ่งนี้|เมื่อวานนี้|เมื่อวาน|วันนี้/g, ' ');
}

function findAmount(text) {
  const t = stripDates(text);
  let m = t.match(new RegExp(NUM + '\\s*(?:บาท|บ\\.|฿|THB|.-)(?=\\s|$|[^\\d])', 'i'));
  if (m && /(?:บาท|บ\.|฿|THB|\.-)/i.test(m[0])) return { n: toNum(m[1]), raw: m[0] };
  m = t.match(/(\d+(?:\.\d+)?)\s*(?:k|K|พัน)(?![a-zA-Z])/);
  if (m) return { n: Number(m[1]) * 1000, raw: m[0] };
  m = t.match(/(\d+(?:\.\d+)?)\s*หมื่น/);
  if (m) return { n: Number(m[1]) * 10000, raw: m[0] };
  const all = (t.match(new RegExp(NUM, 'g')) || []).filter((x) => toNum(x) >= 20 && !/^0\d{8,}/.test(x) && toNum(x) < 1e7);
  if (!all.length) return null;
  const raw = all.sort((a, b) => toNum(b) - toNum(a))[0];
  return { n: toNum(raw), raw };
}

/** A price that is certain enough to fill in by itself: with a currency, or one plain round number. "3 คลิป", "EP 25", "4K" and "1080p" are not prices. */
function sureAmount(text) {
  const t = stripDates(text).replace(pieceRe(), ' '), hits = []; let m, re = new RegExp('(?<![\\d.,])' + NUM + '\\s*(?:บาท|บ\\.|฿|THB|\\.-)|฿\\s*' + NUM, 'ig');
  while ((m = re.exec(t))) hits.push({ n: toNum(m[1] || m[2]), raw: m[0], price: /(?:งบ|ราคา|ค่าจ้าง|ค่าตัว|รวม|ทั้งหมด|total)\s*:?\s*$/i.test(t.slice(0, m.index)) });
  const only = (l) => (new Set(l.map((x) => x.n)).size === 1 && l[0].n > 0 ? { n: l[0].n, raw: l[0].raw } : null);
  if (hits.length) return only(hits) || only(hits.filter((x) => x.price));
  re = /(?<![\d.,])(\d+(?:\.\d+)?)\s*(k|พัน|หมื่น)(?![a-zA-Z])/ig;
  while ((m = re.exec(t))) if (!/^[2468]k$/i.test(m[1] + m[2])) hits.push({ n: round(Number(m[1]) * (m[2] === 'หมื่น' ? 1e4 : 1e3)), raw: m[0] });
  if (hits.length) return only(hits);
  re = new RegExp('(?<![\\d.,A-Za-z])' + NUM + '(?![\\d.,]*\\d)(?!\\s*(?:[A-Za-z%]|' + UNITS + '))', 'g');
  while ((m = re.exec(t))) { const n = toNum(m[1]); if (!/^0/.test(m[1]) && n < 1e7 && (/,/.test(m[1]) || (n >= 500 && n % 50 === 0))) hits.push({ n, raw: m[1] }); }
  return only(hits);
}
const UNITS = 'คลิป|ตัว|ชิ้น|ตอน|วัน|ชั่วโมง|ชม|นาที|วินาที|เพลง|ภาพ|รูป|หน้า|ไฟล์|กล้อง|คน|ครั้ง|รอบ|ชุด|รายการ|เดือน|ปี|ep\\b';

/** "ตัวละ 1500", "1,500/คลิป": a price for one piece. */
const pieceRe = () => new RegExp('(?:' + UNITS.replace('ep\\b', 'ep') + ')\\s*ละ\\s*฿?\\s*' + NUM + '\\s*(k|พัน)?(?:\\s*(?:บาท|บ\\.|฿|\\.-))?|' + NUM + '\\s*(k|พัน)?\\s*(?:บาท|บ\\.|฿|\\.-)?\\s*(?:\\/|ต่อ)\\s*(?:' + UNITS + ')', 'ig');
/** With a price per piece the total is the owner's to say: the price of one, and of all of them when the text has one count. */
function pieceOffers(text) {
  const t = stripDates(text), m = pieceRe().exec(t);
  if (!m) return [];
  const one = round(toNum(m[1] || m[3]) * (m[2] || m[4] ? 1000 : 1)), counts = [];
  t.replace(pieceRe(), ' ').replace(new RegExp('(?<![\\d.,A-Za-z])(\\d{1,3})\\s*(?:' + UNITS + ')', 'ig'), (_, n) => { if (counts.indexOf(Number(n)) < 0) counts.push(Number(n)); });
  return counts.length === 1 && counts[0] > 1 ? [one, round(one * counts[0])] : [one];
}

const JOB_WORDS = /งาน|ตัดต่อ|ตัดคลิป|ตัดวิดีโอ|ตัด\s*(?:mv|vdo|reel|ep)|ถ่าย(?!เอกสาร)|คลิป|วิดีโอ|วีดีโอ|ออกแบบ|กราฟิก|ซับ(?:ไตเติ้ล)?|ใบเสนอราคา|ใบแจ้งหนี้|ค่าจ้าง|ค่าตัว|มัดจำ|\b(?:shoot|shooting|edit|editing|mv|vdo|video|reels?|motion|freelance|quotation|invoice)\b/i;
const PAID_WORDS = /จ่ายแล้ว|โอนแล้ว|ได้เงินแล้ว|รับเงินแล้ว|เคลียร์แล้ว|\bpaid\b/i;
const UNPAID_WORDS = /ยังไม่(?:ได้)?(?:จ่าย|โอน|เงิน|รับเงิน)|ค้างจ่าย|ค้าง|รอโอน|รอเงิน/;
const DONE_WORDS = /เสร็จแล้ว|ส่งแล้ว|ส่งงานแล้ว|ทำเสร็จ/;

/** `whole` keeps a long title uncut, for a caller that still takes a name out of it. */
function parseJob(text, today, whole) {
  const t = String(text).replace(/\s+/g, ' ').trim();
  const amount = sureAmount(t);
  const date = thaiDate(t, today);
  const cm = t.match(/(?:ให้|ลูกค้า|ของ|\bfor\b|\bclient\b)\s*((?:คุณ|พี่|น้อง|บริษัท|บ\.)?\s*[^\s\d,]+)/i);
  let title = stripDates(t);
  if (amount) title = title.replace(amount.raw.trim(), ' ');
  title = title.replace(/ยังไม่(?:ได้)?(?:จ่าย|โอน|รับเงิน|เงิน)|ค้างจ่าย|รอโอน|รอเงิน|จ่ายแล้ว|โอนแล้ว|ได้เงินแล้ว|รับเงินแล้ว|เสร็จแล้ว|ส่งงานแล้ว|ส่งแล้ว|(?<!เสนอ)ราคา|บาท|฿/g, ' ').replace(/\s+/g, ' ').trim();
  const unpaid = UNPAID_WORDS.test(t), paid = !unpaid && PAID_WORDS.test(t);
  const day = date || today;
  return { title: (title || 'งานไม่มีชื่อ').slice(0, whole ? 2000 : 80), client: cm ? cm[1].trim() : '', amount: amount ? amount.n : 0, date: day, done: paid || unpaid || DONE_WORDS.test(t) || day < today, paid };
}

/** Decide what one typed sentence is: a job, money in, or money out. */
function parseSentence(text, today, rules) {
  const t = arabic(text).replace(/\s+/g, ' ').trim();
  const amount = findAmount(t);
  // Several bare numbers and no currency: the largest is only a guess.
  const unclear = !!amount && amount.raw === String(amount.raw).replace(/[^\d.,]/g, '') && new Set((stripDates(t).match(new RegExp('(?<![\\d.,A-Za-z])' + NUM + '(?!\\s*(?:[A-Za-z%]|' + UNITS + '))', 'g')) || []).filter((x) => toNum(x) >= 20)).size > 1;
  if (/^(?:จ่ายค่า|ค่า(?!จ้าง|ตัว)|ซื้อ|เติม)/.test(t) && amount && !unclear) return { type: 'money', direction: 'out', amount: amount.n, who: '', note: noteOf(t, amount), date: thaiDate(t, today) || today, category: guessCategory(t, 'out', rules) };
  if (JOB_WORDS.test(t) || (UNPAID_WORDS.test(t) && amount)) return Object.assign({ type: 'job' }, parseJob(t, today));
  if (!amount || unclear) return { type: 'unknown' };
  const direction = /เงินเข้า|ได้เงิน|รับเงิน|เงินเดือน|รายรับ|ได้รับ|ขายได้|ขายของ|\+\s*\d/.test(t) ? 'in' : 'out';
  return { type: 'money', direction, amount: amount.n, who: '', note: noteOf(t, amount), date: thaiDate(t, today) || today, category: guessCategory(t, direction, rules) };
}
function noteOf(t, amount) { return stripDates(t).replace(amount.raw.trim(), ' ').replace(/บาท|฿/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80); }

/* ---------- Jobs against incoming money ---------- */

/** Does this money pay that price: in full, or with 3% withheld. */
const pays = (price, money) => Math.abs(price - money) < 0.5 || Math.abs(price * 0.97 - money) < 1;

/** A name without its title, so "คุณบี" and "นาย บี" are the same person. */
const bareName = (s) => String(s || '').toLowerCase().replace(/^\s*(?:คุณ|นางสาว|นาย|นาง|น\.ส\.|พี่|น้อง|บริษัท|บจก\.?|mr\.?|mrs\.?|ms\.?|miss)\s*/, '').replace(/\s/g, '');
// A short name must be a word of its own: "บี" is not in "ดอกเบี้ย".
const namesClient = (who, client) => { const a = bareName(who), b = bareName(client); return !!a && !!b && ((b.length > 3 ? a.indexOf(b) >= 0 : a === b || String(who).split(/[\s.,()&\/-]+/).some((w) => bareName(w) === b)) || (a.length > 2 && b.indexOf(a) >= 0)); };

/** The bank has not confirmed this income yet: the owner wrote it down by closing a job. */
const byClosing = (m) => m.source === 'job' && !m.seen && !m.hidden && !!m.jobId;

/** Whether what came in so far pays the job: less than 1 baht is missing, or just the 3%. */
const paidOff = (j, sum) => j.amount > 0 && sum > 0 && (dueOf(j) - sum < 1 || Math.abs(j.amount * 0.97 - sum) <= 1);
/** Whether 3% was kept back, as the money shows; also when 7% VAT was paid on top. */
const kept3 = (price, sum) => (price - sum >= 0.5 && Math.abs(price * 0.97 - sum) <= 1) || Math.abs(price * 1.04 - sum) <= 1;
/** The money book by job: `have` is what came in for a job, `own` where the income written by closing it stands, `at` where a row stands. */
function bookOf(book) {
  const b = { have: {}, own: {}, at: {} };
  book.forEach((x, i) => { b.at[x.id] = i; if (!x.jobId || x.hidden) return; if (x.direction === 'in') b.have[x.jobId] = round((b.have[x.jobId] || 0) + x.amount); if (byClosing(x) && b.own[x.jobId] === undefined) b.own[x.jobId] = i; });
  return b;
}

/** Jobs this incoming money may pay: unpaid ones, also as the last part, and ones closed by hand in the last 7 days whose income may be this same money. */
function jobsFor(m, jobs, book, index) {
  const b = index || bookOf(book), day = m.at.slice(0, 10), at = b.at[m.id];
  return jobs.filter((j) => !j.hidden && j.amount > 0).map((j) => {
    const have = b.have[j.id] || 0;
    if (!j.paid) return (pays(j.amount, have + m.amount) || (have && Math.abs(dueOf(j) - have - m.amount) < 1)) && daysBetween(j.date, day) > -45 ? { j } : null;
    // Only income written before this money arrived; otherwise the owner has already seen both.
    const i = b.own[j.id], own = book[i]; if (!own || !(at === undefined || i < at)) return null;
    // A mail that is read late tells of money from before the tap. Beyond a week it must name the client.
    const gap = daysBetween(day, own.at.slice(0, 10)), rest = round(have - own.amount);
    if (Math.abs(gap) > 45 || !(pays(j.amount, rest + m.amount) || Math.abs(own.amount - m.amount) < 0.5 || (rest > 0 && pays(own.amount, m.amount)))) return null;
    const who = (m.who || '') + ' ' + (m.note || ''), named = namesClient(who, j.client);
    if (Math.abs(gap) <= 7 || (gap > 0 && daysBetween(j.date, day) > -45 && named)) return { j, own };
    // Otherwise it can as well be the next payment of the same price: `late` is a question for the owner.
    return named || !jobs.some((x) => x.client && x.client !== j.client && namesClient(who, x.client)) ? { j, own, late: true } : null;
  }).filter(Boolean);
}

const isIncome = (m) => m.direction === 'in' && !m.hidden && m.category !== 'ย้ายเงินตัวเอง' && m.category !== 'ลงทุน';
/** Whether this money can be a part of what the job still owes: from the same client, and smaller. */
const isPart = (m, j, have) => isIncome(m) && !m.jobId && !m.noMatch && !j.hidden && j.amount > 0 && dueOf(j) - (have || 0) - m.amount >= 1 && daysBetween(j.date, m.at.slice(0, 10)) > -45 && namesClient((m.who || '') + ' ' + (m.note || ''), j.client);

/** Freelance income often arrives with 3% withholding tax already taken off, so accept both. `book` is all money, oldest first. */
function matchJobs(money, jobs, book) {
  const out = [], all = book || money, index = bookOf(all);
  money.filter((m) => m.direction === 'in' && !m.jobId && !m.noMatch && m.category !== 'ย้ายเงินตัวเอง').forEach((m) => {
    // Of a project only the oldest unpaid round of that price is offered: the others look the same. Jobs with a name of their own do not.
    const old = (j) => j.proj && !j.own && !j.paid && jobs.some((x) => x.proj === j.proj && !x.own && x !== j && !x.paid && !x.hidden && x.amount === j.amount && (x.date < j.date || (x.date === j.date && x.id < j.id)));
    const hits = jobsFor(m, jobs, all, index).filter((x) => !old(x.j))
      .map((x) => Object.assign(x, { score: (x.j.client && namesClient(m.who + ' ' + m.note, x.j.client) ? 0 : 100) + Math.min(99, Math.abs(daysBetween(x.j.date, m.at.slice(0, 10)))) }))
      .sort((a, b) => a.score - b.score).slice(0, 5);
    if (hits.length) out.push({ moneyId: m.id, amount: m.amount, at: m.at, who: m.who, jobs: hits.map((h) => ({ id: h.j.id, title: h.j.title, client: h.j.client, amount: h.j.amount, withheld: Math.abs(h.j.amount - (h.own ? 0 : index.have[h.j.id] || 0) - m.amount) >= 0.5, closed: h.own ? h.own.amount : 0 })) });
    else {
      // One transfer for several rounds of a long job, counted from the oldest.
      const by = {}; jobs.filter((j) => j.proj && !j.paid && !j.hidden && j.amount > 0 && daysBetween(j.date, m.at.slice(0, 10)) >= 0).sort((a, b) => (a.date < b.date ? -1 : 1)).forEach((j) => (by[j.proj] = by[j.proj] || []).push(j));
      Object.keys(by).some((p) => { let sum = 0, have = 0; const n = by[p].findIndex((j, i) => { sum += j.amount; have += index.have[j.id] || 0; return i > 0 && pays(sum, have + m.amount); }); if (n > 0) out.push({ moneyId: m.id, amount: m.amount, at: m.at, who: m.who, jobs: [], proj: p, laps: by[p].slice(0, n + 1).map((j) => j.id) }); return n > 0; });
      // Rounds closed by hand, and the bank tells of the same sum later than a week after.
      if (!out.length || out[out.length - 1].moneyId !== m.id) all.some((x, i) => {
        if (!byClosing(x) || x.jobId.indexOf('+') < 0 || i >= index.at[m.id] || Math.abs(daysBetween(x.at.slice(0, 10), m.at.slice(0, 10))) > 45 || !(pays(x.amount, m.amount) || pays(m.amount, x.amount))) return false;
        const ids = x.jobId.split('+'), j = jobs.find((y) => y.id === ids[0]), who = m.who + ' ' + m.note; if (!j || !(namesClient(who, j.client) || !jobs.some((y) => y.client && y.client !== j.client && namesClient(who, y.client)))) return false;
        out.push({ moneyId: m.id, amount: m.amount, at: m.at, who: m.who, jobs: [], proj: j.proj, laps: ids, closed: x.amount }); return true;
      });
    }
  });
  return out;
}

/** Income that may be a part of what a job of the same client still owes. `matches`: what matchJobs found; money that pays something whole is not asked about twice. */
function matchParts(money, jobs, book, matches) {
  const { have } = bookOf(book || money), known = {}; (matches || []).forEach((x) => { known[x.moneyId] = 1; });
  // Of a long job only the oldest unpaid round.
  const open = jobs.filter((j) => !j.paid && !j.hidden && !(j.proj && !j.own && jobs.some((x) => x.proj === j.proj && !x.own && x !== j && !x.paid && !x.hidden && (x.date < j.date || (x.date === j.date && x.id < j.id)))));
  return money.filter((m) => !known[m.id]).map((m) => {
    const gap = (j) => Math.abs(daysBetween(j.date, m.at.slice(0, 10))), hits = open.filter((j) => isPart(m, j, have[j.id])).sort((a, b) => gap(a) - gap(b)).slice(0, 5);
    return hits.length ? { moneyId: m.id, amount: m.amount, at: m.at, who: m.who, jobs: hits.map((j) => { const left = round(dueOf(j) - (have[j.id] || 0)); return { id: j.id, title: j.title, client: j.client, left, after: round(left - m.amount) }; }) } : null;
  }).filter(Boolean);
}

/* ---------- A year, for the tax return ---------- */

/**
 * What came in, by the year it came in: work per client before and after the 3%, income without a job, dividends, and profit from sales. Newest year first.
 * price = got + tax, always. A part counts in its own year, with the tax that was taken from it.
 */
function yearBook(jobs, money, trades, sales) {
  const Y = {}, year = (at) => { const y = at.slice(0, 4); return Y[y] || (Y[y] = { year: y, price: 0, tax: 0, got: 0, clients: {}, other: { got: 0, n: 0, tax: null, rows: [] }, dividends: { gross: 0, tax: 0, net: 0, noTax: 0 }, realized: 0, soldFor: 0, sales: 0, short: 0 }); };
  const J = {}; jobs.forEach((j) => { if (!j.hidden) J[j.id] = j; });
  // One payment for several rounds ties them together: their price and their money are compared as a whole.
  const top = {}, find = (id) => (top[id] === undefined || top[id] === id ? id : find(top[id])), sets = {};
  const paid = money.filter(isIncome).map((m) => ({ m, ids: String(m.jobId || '').split('+').filter((id) => J[id]) }));
  paid.forEach((x) => x.ids.forEach((id) => { top[id] = top[id] || id; top[find(id)] = find(x.ids[0]); }));
  paid.forEach(({ m, ids }) => {
    if (ids.length) { const k = find(ids[0]), s = sets[k] = sets[k] || { jobs: {}, money: [] }; ids.forEach((id) => { s.jobs[id] = J[id]; }); s.money.push(m); return; }
    const o = year(m.at).other; o.got += m.amount; o.n++; o.rows.push({ id: m.id, at: m.at, who: m.who || m.note || '', amount: m.amount });
  });
  Object.keys(sets).forEach((k) => {
    const l = Object.keys(sets[k].jobs).map((id) => sets[k].jobs[id]), all = l.reduce((n, j) => n + j.amount, 0), got = sets[k].money.reduce((n, m) => n + m.amount, 0);
    // Paid in full: no tax. 3% less: that is the tax. Anything else follows the switch of the job; without it the lower sum is simply the price.
    const on = l.some((j) => j.tax), plain = Math.abs(all - got) < 0.5 || Math.abs(all * 1.07 - got) <= 1, whole = kept3(all, got), parts = sets[k].money, client = (l.find((j) => j.client) || {}).client || '';
    // The tax belongs to the payment it was taken from. A payment that is a round share of the price as it stands came without.
    const neatly = (n) => ([2, 3, 4, 5, 10].some((d) => { const x = n / all * d; return x > 0.5 && Math.abs(x - Math.round(x)) * all / d < 0.02; }) ? 2 : n % 1000 < 0.01 ? 1.5 : n % 100 < 0.01 ? 1 : 0), full = (n) => neatly(n) > 0;
    let from = plain || !(whole || on) ? [] : parts.filter((m) => !(full(m.amount) && !full(round(m.amount / 0.97)))); if (whole && !from.length) from = parts;
    // All of it taken from one of several payments, when that gives rounder prices than a share from each.
    if (whole && parts.length > 1) { const fit = (f) => { const s = parts.map((m) => neatly(round(f(m)))); return s.every(Boolean) ? s.reduce((a, b) => a + b, 0) : 0; }; let best = fit((m) => m.amount / 0.97); if (best) from = parts; parts.forEach((k) => { const s = fit((m) => m.amount + (m === k ? all - got : 0)); if (s > best) { best = s; from = [k]; } }); }
    if (on && !whole && l.every((j) => j.paid) && parts.length === 1) from = plain ? [] : parts;
    const base = from.reduce((n, m) => n + m.amount, 0), total = whole ? round((Math.abs(all * 1.04 - got) <= 1 ? all * 1.07 : all) - got) : round(base / 0.97 - base);
    let sum = 0; parts.sort((a, b) => (a.at < b.at ? -1 : 1)).forEach((m) => {
      // Rounded as a running sum, so that the parts add up to the whole.
      const tax = from.indexOf(m) < 0 ? 0 : round(round((sum + m.amount) / base * total) - round(sum / base * total)), price = round(m.amount + tax), y = year(m.at), c = y.clients[client] = y.clients[client] || { client, price: 0, tax: 0, got: 0, n: 0 }; if (from.indexOf(m) >= 0) sum += m.amount;
      [y, c].forEach((x) => { x.price += price; x.tax += tax; x.got += m.amount; }); c.n++;
    });
  });
  const pay = trades.filter((t) => isDone(t) && t.action === 'dividend');
  pay.forEach((t) => {
    const d = year(t.at).dividends; d.net += t.thb; if (t.thb < 0) { d.tax -= t.thb; return; } d.gross += t.thb;
    // Without a row for the tax nobody knows whether this is before or after it.
    if (!pay.some((x) => x.thb < 0 && x.symbol === t.symbol && Math.abs(daysBetween(x.at.slice(0, 10), t.at.slice(0, 10))) <= 3)) d.noTax += t.thb;
  });
  (sales || []).forEach((s) => { const y = year(s.at); y.realized += s.gain; y.soldFor += s.thb; y.sales++; if (s.short) y.short++; });
  const neat = (o) => { Object.keys(o).forEach((k) => { if (typeof o[k] === 'number') o[k] = round(o[k]); }); return o; };
  return Object.keys(Y).sort().reverse().map((k) => { const y = neat(Y[k]); neat(y.other); neat(y.dividends); y.other.rows.sort((a, b) => (a.at < b.at ? 1 : -1)); y.clients = Object.keys(y.clients).map((c) => neat(y.clients[c])).sort((a, b) => b.price - a.price); return y; });
}

if (typeof module !== 'undefined') module.exports = { hasCode, stripRe, usMarket, ASSETS, FX, round, addDays, bkkDay, daysBetween, weekday, assetInfo, sessionDay, extendNav, buildPortfolio, habitPlan, budgetOf, spread, roundIncome, planDca, dueDay, roundOf, missedRounds, roundMap, pricePlan, pays, parseDime, likeOrder, sameOrder, isSecret, safeText, moneyIn, isPerson, TO_PERSON, dueOf, guessCategory, parseBank, readBank, readMail, mailText, mailFacts, payLike, amountsIn, slipLike, parseSlip, thaiDate, findAmount, sureAmount, pieceOffers, UNITS, parseJob, parseSentence, namesClient, jobsFor, matchJobs, matchParts, isPart, isIncome, kept3, paidOff, yearBook, TH_MONTHS_FULL, JOB_WORDS };


/* App logic. Talks to the outside only through `io`, so Apps Script and the local server run the same code. */

const TABLES = {
  trades: { id: 's', at: 's', symbol: 's', action: 's', qty: 'n', price: 'n', thb: 'n', ccy: 's', status: 's', source: 's', round: 's' },
  prices: { symbol: 's', day: 's', close: 'n' },
  money: { id: 's', at: 's', direction: 's', amount: 'n', who: 's', note: 's', category: 's', source: 's', jobId: 's', noMatch: 'b', hidden: 'b', ref: 's', seen: 's', loose: 'b', mail: 's' },
  jobs: { id: 's', title: 's', client: 's', amount: 'n', date: 's', done: 's', paid: 'b', paidAt: 's', source: 's', srcId: 's', note: 's', edited: 'b', hidden: 'b', nudged: 'b', tax: 'b', kind: 's', proj: 's', own: 'b' }, // `kind`: the sort of work. `proj`: the project it is in. `own`: a job that was there before the project; it keeps its own name, where a round has the project's.
  // A long job: a film that takes a year. Its rounds (days, months or instalments) are rows of `jobs`, each with its own day, price and payment.
  projects: { id: 's', title: 's', client: 's', kind: 's', unit: 's', rate: 'n', tax: 'b', done: 'b', hidden: 'b', at: 's' }, // `tax`: the client keeps 3% back. `done`: '1', 'no', 'doing' or ''.
  // `skip`: looks like advertising; the day it was put aside. `mail`, here and in money: the id of the mail it came from, so that no mail is taken twice.
  inbox: { id: 's', at: 's', source: 's', text: 's', hidden: 'b', skip: 's', mail: 's' },
  meta: { key: 's', value: 's' },
  // The last answers to changes, so that a repeat after a lost connection gets the same answer and the same undo.
  log: { rid: 's', body: 's', reply: 's' }
};
// Columns that came later. A sheet without them is an older one; any other missing column was renamed by hand.
const LATER = ['round', 'seen', 'loose', 'nudged', 'hidden', 'skip', 'mail', 'tax', 'kind', 'proj', 'own'];
/** Refuses a table whose heading was changed, because reading and saving it would blank that column. */
function checkHeadings(table, head) {
  const cols = Object.keys(TABLES[table]), odd = head.some((h) => h && cols.indexOf(h) < 0), gone = cols.filter((c) => head.indexOf(c) < 0 && ((odd && c !== 'loose') || LATER.indexOf(c) < 0));
  if (gone.length) throw new Error('แท็บ ' + table + ' ใน Google Sheet ไม่มีหัวคอลัมน์ ' + gone.join(', ') + ' แก้ชื่อหัวคอลัมน์กลับก่อน แอปจึงจะบันทึกได้');
}
/* ---------- The sheet as the owner may have changed it by hand ---------- */
const HAND = { trades: { at: 'day', symbol: 'word', action: /^(?:buy|sell|dividend|switchIn|switchOut)$/ }, prices: { symbol: 'word', day: 'day', close: 'more' }, money: { at: 'day', direction: /^(?:in|out)$/, amount: 'some' }, jobs: { date: 'day', paidAt: 'day?' }, projects: { at: 'day?' }, inbox: { at: 'day' }, meta: { value: 'json' } };
/** A day as the app writes it, from what a hand may have typed: 22/12/2026, 22 ธ.ค. 2569. '' when it is none, or has no year. */
function dayTyped(x) {
  const t = x.trim().replace(/^(\d{4}-\d\d-\d\d) (?=\d)/, '$1T'), iso = /^(\d{4}-\d\d-\d\d)(?:T\d\d:\d\d.*)?$/.exec(t), real = (d) => { const n = Date.parse(d + 'T00:00:00Z'); return d > '2000' && d < '2100' && !isNaN(n) && new Date(n).toISOString().slice(0, 10) === d; };
  if (iso) return real(iso[1]) ? t : '';
  const d = /\d{4}/.test(t) ? CORE.thaiDate(t, '2026-01-01') : '', time = /(?:^|\s)(\d{1,2}):(\d{2})/.exec(t);
  return d && real(d) ? d + (time ? 'T' + ('0' + time[1]).slice(-2) + ':' + time[2] : '') : '';
}
/**
 * The rows of one tab. What a hand has typed is understood where it is clear (1,500 or ฿1500). A row that cannot be read is not guessed at:
 * it stays in `odd` as it is, goes back to its place with the next save, and `faults` says which cell it is. Emptied rows are gone.
 */
function readSheet(t, head, values) {
  checkHeadings(t, head);
  const types = TABLES[t], must = HAND[t] || {}, rows = [], odd = [], faults = [], ids = {}, idAt = head.indexOf('id');
  if (idAt >= 0) values.forEach((r) => { ids[r[idAt]] = 1; });
  values.forEach((r, n) => {
    if (r.every((x) => !String(x).trim())) return;
    const o = {}, more = {}; let bad = '';
    head.forEach((k, i) => {
      const x = r[i]; if (!types[k] || k in o) { if (x !== '') more[i] = x; return; }
      if (types[k] === 'n') {
        const s = x.replace(/฿|บาท|THB|\s/gi, ''), n1 = /^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d*)?(?:e[+-]?\d+)?$/i.test(s) ? Number(s.replace(/,/g, '')) : NaN;
        o[k] = n1; if (isNaN(n1) || (must[k] === 'more' && !(n1 > 0)) || (must[k] === 'some' && !s)) bad = bad || k;
      } else o[k] = types[k] === 'b' ? /^(?:yes|true|ใช่)$/i.test(x) : x.replace(/^ (?=[=+])/, '');
    });
    Object.keys(must).forEach((k) => {
      const w = must[k], x = o[k]; if (x === undefined || bad || w === 'more' || w === 'some' || (w === 'day?' && !x)) return;
      if (w === 'day' || w === 'day?') { o[k] = dayTyped(x); if (!o[k]) bad = k; } else if (w === 'json') { try { JSON.parse(x); } catch (e) { bad = k; } } else if (w === 'word' ? !x.trim() : !w.test(x)) bad = k;
    });
    if (bad) { odd.push({ n, cells: r.slice() }); faults.push({ tab: t, row: n + 2, col: bad, value: String(r[head.indexOf(bad)]).slice(0, 40) }); return; }
    // A row typed in by hand has no id, and without one it could not be changed in the app.
    if (idAt >= 0 && !o.id) { let id = 'sheet-' + (n + 2); while (ids[id]) id += 'x'; ids[id] = 1; o.id = id; }
    // What stands in columns of the owner's own goes with its row, and is not sent anywhere.
    if (Object.keys(more).length) Object.defineProperty(o, 'more', { value: more });
    rows.push(o);
  });
  return { rows, odd, faults };
}
/** The tab as it is written back: the headings where they were, the rows, and the ones that could not be read as they were. Tells `was` where those are now. */
function writeSheet(t, rows, was) {
  const types = TABLES[t], head = (was.head || []).slice(); Object.keys(types).forEach((k) => { if (head.indexOf(k) < 0) head.push(k); });
  const v = rows.map((r) => head.map((k, i) => (!types[k] ? (r.more || {})[i] || '' : types[k] === 'b' ? (r[k] ? 'yes' : '') : r[k] === undefined || r[k] === null ? '' : String(r[k]).replace(/^(?=[=+])/, ' '))));
  (was.odd || []).forEach((x, i) => { x.n = Math.min(x.n, v.length); v.splice(x.n, 0, head.map((k, c) => x.cells[c] || '')); was.faults[i].row = x.n + 2; });
  was.head = head; return [head].concat(v);
}
// Goes up with every update. The settings page shows it, and says when Google still runs an older one.
const VERSION = 'beta 0.0.11';
// Notices of a bank that tell of no payment.
const NOTICE = /terms\s*(?:and|&|\/)\s*conditions|ข้อกำหนด|เงื่อนไขการใช้|new functions|นโยบาย|privacy|ปิดปรับปรุง|ประกาศ|\(\s*fail(?:ure|ed)?\s*\)|unsuccessful|ไม่สำเร็จ|result of (?:updat|chang|regist|add|remov|cancel)\w*|e-?mail address|password|รหัสผ่าน/i;
// Words that a slip or a payment screen of a bank has, and a poster or a price list has not.
const BANKISH = /K\s?PLUS|กสิกร|SCB|ไทยพาณิชย์|กรุงไทย|กรุงเทพ\s*จำกัด|กรุงศรี|ttb|ทหารไทย|ออมสิน|KKP|Dime|Make by|True\s?Money|ทรูมันนี่|เป๋าตัง|พร้อมเพย์|PromptPay|บัญชี|โอนเงิน|ชำระเงิน|จ่ายบิล|เติมเงิน|เลขที่รายการ|รหัสอ้างอิง|ชำระค่า|account|transfer|payment|\bpaid\b/i;
// The stored word stays, the shown one is clearer.
const catName = (c) => (c === 'ย้ายเงินตัวเอง' ? 'โอนเข้าบัญชีตัวเอง' : c);
const NO_SPEND = ['ลงทุน', 'ย้ายเงินตัวเอง'];
// The address a mail really comes from, whatever name stands before it.
const KNOWN = { bank: /@(?:[\w-]+\.)*kasikornbank\.com>?\s*$/i, dime: /@(?:[\w-]+\.)*dime\.co\.th>?\s*$/i };
// Places a payment arrives from by itself. `hand` and `text` come from the owner, `job` from closing a job.
const AUTO = ['slip', 'bank', 'mail'];

// Core is global in Apps Script and a module in Node.
const CORE = typeof require === 'function' && typeof module !== 'undefined' ? require('./core.js') : { hasCode, usMarket, ASSETS, FX, round, addDays, bkkDay, daysBetween, weekday, assetInfo, buildPortfolio, sessionDay, habitPlan, roundIncome, planDca, missedRounds, roundMap, dueDay, pricePlan, pays, parseDime, likeOrder, sameOrder, stripRe, safeText, moneyIn, guessCategory, isPerson, TO_PERSON, dueOf, readBank, readMail, mailText, mailFacts, payLike, amountsIn, slipLike, parseSlip, thaiDate, sureAmount, pieceOffers, UNITS, parseJob, parseSentence, namesClient, jobsFor, matchJobs, matchParts, isPart, isIncome, kept3, paidOff, yearBook, TH_MONTHS_FULL, JOB_WORDS };

// The rows first, what remembers them last: a run that stops halfway is then repeated, not lost.
const ORDER = ['trades', 'money', 'jobs', 'projects', 'inbox', 'prices', 'meta', 'log'];

/** One request. `locked(fn)` gives fn a Service while nobody else can write; `slow(what, x)` runs an Outside call with nothing locked. */
function serve(req, locked, slow) {
  const next = (v, f) => (v && v.then ? v.then(f) : f(v)), first = locked((s) => s.handle(req)), job = first.job;
  delete first.job; if (!job) return first;
  return next(slow('gather', job), (net) => {
    let out;
    // The change itself is already saved; only its prices are late.
    try { out = locked((s) => s.finish(req, first, net)); } catch (e) { if (req.action === 'refresh') throw e; return first; }
    const tell = out.tell || []; delete out.tell;
    return tell.length ? next(slow('notify', tell), (failed) => { if (failed.length) locked((s) => s.unsent(failed)); return out; }) : out;
  });
}

/** Everything slow: prices, calendar, mail. Reads and writes no rows, so a save never waits for it. */
function Outside(io) {
  const C = CORE, today = () => C.bkkDay(io.now());

  // Whole days only, so that the address is the same when it is asked for ahead and when it is read.
  const yahooUrl = (symbol, from) => 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(symbol) + '?period1=' + Math.floor(Date.parse(from + 'T00:00:00Z') / 1000) + '&period2=' + (Math.floor(Date.parse(today() + 'T00:00:00Z') / 1000) + 2 * 86400) + '&interval=1d&events=split';
  const navUrl = (a, from, cursor) => { const q = { page_size: 100, fund_class_name: a.cls, proj_id: a.proj, start_nav_date: from, end_nav_date: today() }; if (cursor) q.next_cursor = cursor; return 'https://api.sec.or.th/v2/fund/daily-info/nav?' + Object.keys(q).map((k) => k + '=' + encodeURIComponent(q[k])).join('&'); };
  const navHead = () => ({ 'Ocp-Apim-Subscription-Key': io.secret('SEC_KEY') });
  /** Asks for every price at the same time instead of one after the other. What fails here is asked for again, alone, where it is read. */
  const ahead = (list) => { if (io.prime) try { io.prime(list.map((q) => { const a = C.assetInfo(q.symbol); return q.symbol !== C.FX && a.kind === 'fund' ? (io.secret('SEC_KEY') ? { url: navUrl(a, q.from), headers: navHead() } : null) : { url: yahooUrl(q.symbol === C.FX ? C.FX : a.yahoo || q.symbol, q.from) }; }).filter(Boolean)); } catch (e) { /* one by one, then */ } };

  function fetchYahoo(symbol, from) {
    const j = io.fetchJson(yahooUrl(symbol, from));
    const r = j.chart.result[0], off = r.meta.gmtoffset * 1000, close = r.indicators.quote[0].close, out = {}, dayOf = (t) => new Date(t * 1000 + off).toISOString().slice(0, 10);
    // `gmtoffset` is the one of today. The rate's bar begins at midnight in London, which by the winter clock of today was 23:00 of the day before all summer. Shares begin in the morning, so no clock moves them.
    const barDay = (t) => dayOf((t + r.meta.gmtoffset) % 86400 === 82800 ? t + 3600 : t);
    (r.timestamp || []).forEach((t, i) => { if (close[i]) out[barDay(t)] = C.round(close[i], 6); });
    // After trading ends Yahoo can leave the day's close empty for hours, while the last price is already in the same answer.
    const m = r.meta, last = (r.timestamp || []).length - 1;
    if (last >= 0 && !close[last] && m.regularMarketPrice > 0 && m.regularMarketTime && dayOf(m.regularMarketTime) === barDay(r.timestamp[last])) out[barDay(r.timestamp[last])] = C.round(m.regularMarketPrice, 6);
    // While trading goes on the last price is not the close. After an early end of the day (a half day) the last price stops moving.
    const now = new Date(io.now()).getTime() / 1000, day = m.currentTradingPeriod && m.currentTradingPeriod.regular;
    const live = day && last >= 0 && m.regularMarketTime && now >= day.start && now < day.end && now - m.regularMarketTime < 1800 && dayOf(m.regularMarketTime) === barDay(r.timestamp[last]) ? barDay(r.timestamp[last]) : '';
    const sp = r.events && r.events.splits ? Object.keys(r.events.splits).map((k) => r.events.splits[k]).map((x) => ({ day: dayOf(x.date), ratio: x.numerator / x.denominator })) : [];
    return { prices: out, splits: sp, live };
  }

  function fetchNasdaq(symbol, from) {
    const cls = symbol === 'SPY' || symbol === 'QQQ' ? 'etf' : 'stocks';
    const j = io.fetchJson('https://api.nasdaq.com/api/quote/' + symbol + '/historical?assetclass=' + cls + '&fromdate=' + from + '&todate=' + today() + '&limit=600');
    const out = {};
    j.data.tradesTable.rows.forEach((r) => { const d = r.date.split('/'); out[d[2] + '-' + d[0] + '-' + d[1]] = Number(r.close.replace(/[$,]/g, '')); });
    return { prices: out, splits: [] };
  }

  function fetchRates(from) {
    const j = io.fetchJson('https://api.frankfurter.dev/v1/' + from + '..?base=USD&symbols=THB'), out = {};
    Object.keys(j.rates).forEach((d) => { out[d] = j.rates[d].THB; });
    return { prices: out, splits: [] };
  }

  function fetchNav(a, from) {
    if (!io.secret('SEC_KEY')) throw new Error('ยังไม่มี key ของ ก.ล.ต.');
    const out = {}; let cursor = null;
    for (let page = 0; page < 20; page++) {
      const j = io.fetchJson(navUrl(a, from, cursor), navHead());
      // The API also returns sibling classes, so keep the exact class only.
      (j.items || []).forEach((i) => { if (i.fund_class_name === a.cls && i.last_val) out[i.nav_date] = i.last_val; });
      if (!j.next_cursor || j.next_cursor === cursor) break;
      cursor = j.next_cursor;
    }
    return { prices: out, splits: [] };
  }

  function price(q) {
    const s = q.symbol, a = C.assetInfo(s), from = q.from, whole = q.from === q.first;
    const sources = s === C.FX ? [() => fetchYahoo(s, from), () => fetchRates(from)] : a.kind === 'fund' ? [() => fetchNav(a, from)] : [() => fetchYahoo(a.yahoo || s, from), () => fetchNasdaq(s, from)];
    let got = null, why = '', i = 0;
    for (; i < sources.length && !got; i++) { try { got = sources[i](); if (!Object.keys(got.prices).length && !q.have) { got = null; why = 'ไม่มีข้อมูล'; } } catch (e) { why = String(e.message || e).slice(0, 120); } }
    if (!got) return { symbol: s, why };
    const splits = got.splits.filter((x) => q.splits.indexOf(x.day) < 0);
    if (!splits.length || whole) return { symbol: s, prices: got.prices, splits, live: got.live, whole: whole && i === 1 };
    // Past prices are restated after a split. Until the whole history is here nothing changes, and the next update tries again.
    try { got = fetchYahoo(a.yahoo || s, q.first); if (Object.keys(got.prices).length) return { symbol: s, prices: got.prices, splits, live: got.live, whole: true }; } catch (e) { /* told below */ }
    return { symbol: s, why: 'หุ้นแตกพาร์ ยังโหลดราคาใหม่ไม่ครบ' };
  }

  return {
    gather: (job) => {
      ahead(job.prices); const net = { prices: job.prices.map(price), problems: [] };
      const ask = (name, key, f) => { try { net[key] = f(); } catch (e) { net.problems.push({ symbol: name, why: String(e.message || e).slice(0, 160) }); } };
      if (job.daily) { ask('ปฏิทิน', 'events', () => io.calendar(C.addDays(today(), -60), C.addDays(today(), 60))); ask('อีเมล', 'mails', () => io.mails(job.seen || [], job.days || 100)); }
      return net;
    },
    /** Creates the calendar reminders. Returns the ones that failed. */
    notify: (list) => list.filter((x) => { try { io.remind(x.day, x.title, x.text); return false; } catch (e) { x.why = String(e.message || e).slice(0, 160); return true; } })
  };
}

function Service(io) {
  const C = CORE;
  const cache = {};
  const rows = (t) => cache[t] || (cache[t] = io.read(t));
  // What could not be stored is forgotten, so that a later save does not write it after all. The rows are then read again.
  let held = null, clock = 0, cur = '', made = 0;
  const now = () => (clock ? new Date(clock) : io.now());
  /** Inside a request with its own id, new rows get ids made from it. The phone works a change out by itself first and the server repeats it: both then have the same rows. */
  const uid = () => { if (!cur) return io.id(); let id; do { id = cur + '-' + ++made; } while (['trades', 'money', 'jobs', 'inbox', 'projects'].some((t) => rows(t).some((x) => x.id === id))); return id; };
  /** Every table that `fn` changes is written once, at the end. Writing a sheet is the slowest thing there is. */
  function together(fn) {
    if (held) return fn();
    held = []; let out; try { out = fn(); } catch (e) { const l = held; held = null; if (l.length) Object.keys(cache).forEach((k) => delete cache[k]); throw e; }
    const l = held; held = null; ORDER.filter((t) => l.indexOf(t) >= 0).forEach(save); return out;
  }
  const save = (t) => { if (held) { if (held.indexOf(t) < 0) held.push(t); return; } try { io.write(t, rows(t)); } catch (e) { Object.keys(cache).forEach((k) => delete cache[k]); throw e; } };
  const today = () => C.bkkDay(now());
  const stamp = (d) => new Date(new Date(d || now()).getTime() + 7 * 3600e3).toISOString().slice(0, 16);
  const meta = (k, fallback) => { const r = rows('meta').find((x) => x.key === k); return r ? JSON.parse(r.value) : fallback; };
  const setMeta = (k, v) => { const r = rows('meta').find((x) => x.key === k); if (r) r.value = JSON.stringify(v); else rows('meta').push({ key: k, value: JSON.stringify(v) }); save('meta'); };
  const baht = (n) => '฿' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const find = (t, id) => { const r = rows(t).find((x) => x.id === id && !x.hidden); if (!r) throw new Error('รายการนี้ถูกลบไปแล้ว'); return r; };

  /** A row as it is now, for undo. */
  const keep = (table, r) => ({ table, row: Object.assign({}, r) });

  /** What rows that cannot be read hold in this column, so that nothing is brought in again in their place. */
  const lost = (t, col) => { rows(t); return io.lost ? io.lost(t, col) : []; };
  /** Notes that a source has delivered. A source that falls silent looks just like a month with little spending. */
  const hear = (k) => { const h = meta('heard', {}); h[k] = new Date(io.now()).toISOString(); setMeta('heard', h); };

  /* ----- Market data ----- */

  function priceTable() {
    const out = {};
    rows('prices').forEach((r) => { (out[r.symbol] = out[r.symbol] || {})[r.day] = r.close; });
    return out;
  }

  const firstDay = () => C.addDays(rows('trades').map((t) => t.at.slice(0, 10)).sort()[0] || today(), -7);
  /** What to ask the price sources for. */
  function wantPrices() {
    const trades = rows('trades'); if (!trades.length) return [];
    const first = firstDay(), table = priceTable(), splits = meta('splits', {});
    return [C.FX, 'SPY', 'QQQ'].concat(Array.from(new Set(trades.map((t) => t.symbol)))).map((s) => {
      const have = Object.keys(table[s] || {}).sort(), known = splits[s] || [];
      // Re-read a short overlap so today's unfinished price is replaced by the final one. A split not yet confirmed needs everything.
      // Rates stored by an older version are a day off all summer: until `ratesOk` says otherwise they are loaded whole, once.
      const from = have.length && have[0] <= C.addDays(first, 10) && known.every((x) => x.ok) && (s !== C.FX || meta('ratesOk', false)) ? C.addDays(have[have.length - 1], -7) : first;
      return { symbol: s, from, first, have: have.length > 0, splits: known.map((x) => x.day) };
    });
  }

  /** Adds fetched prices to the rows as they are now. Returns what went wrong. */
  function takePrices(list) {
    const table = priceTable(), errors = [], splits = meta('splits', {}), live = meta('live', {}), was = JSON.stringify(live); let changed = false, split = false, rates = false;
    list.forEach((g) => {
      const s = g.symbol, old = table[s] || {};
      if (g.why) { errors.push({ symbol: s, why: g.why }); return; }
      // Half the old price on the same day means a split nobody announced. Mixing the two would invent a loss.
      if (!g.whole && Object.keys(g.prices).some((d) => old[d] && Math.abs(Math.log(g.prices[d] / old[d])) > 0.35)) { errors.push({ symbol: s, why: 'ราคาใหม่ไม่ต่อกับราคาเดิม' }); return; }
      if (g.whole && ((splits[s] || []).some((x) => !x.ok) || g.splits.length)) {
        const known = splits[s] || [];
        splits[s] = known.concat(g.splits.filter((x) => !known.some((y) => y.day === x.day))).map((x) => ({ day: x.day, ratio: x.ratio, ok: true })); split = true;
      }
      // The whole range of rates takes the place of the old rows, which have days that were none. A short answer only adds to them, and the next update asks again.
      const now = Object.keys(g.prices).sort(), had = Object.keys(old).sort();
      if (s === C.FX && g.whole && now.length && (!had.length || (now[now.length - 1] >= had[had.length - 1] && now.length >= had.filter((d) => d >= now[0] && C.weekday(d) % 6).length * 0.9 && now[0] <= C.addDays(firstDay(), 10)))) { table[s] = g.prices; rates = true; } else table[s] = Object.assign(old, g.prices);
      changed = true;
      if (g.live) live[s] = g.live; else if (g.prices[live[s]]) delete live[s];
    });
    if (changed) {
      cache.prices = [];
      Object.keys(table).forEach((s) => Object.keys(table[s]).sort().forEach((d) => cache.prices.push({ symbol: s, day: d, close: table[s][d] })));
      save('prices');
    }
    // After the prices: when their write fails, the split is still news at the next update.
    if (split) setMeta('splits', splits);
    if (rates && !meta('ratesOk', false)) setMeta('ratesOk', true);
    if (JSON.stringify(live) !== was) setMeta('live', live);
    pricePlanned(table);
    return errors;
  }

  /** Purchases recorded from the plan follow the real close and NAV as soon as those are published. */
  function pricePlanned(table) {
    let changed = false;
    rows('trades').filter((t) => t.source === 'plan').forEach((t) => {
      const p = C.pricePlan(t, table, meta('splits', {}));
      if (p.qty !== t.qty || p.price !== t.price || p.at !== t.at) { Object.assign(t, p); changed = true; }
    });
    if (changed) save('trades');
  }

  const latestFx = () => { const t = priceTable()[C.FX] || {}, k = Object.keys(t).sort(); return k.length ? t[k[k.length - 1]] : 33; };

  /** The rate of that day, or of the last trading day before it. */
  const fxOn = (day) => { const t = priceTable()[C.FX] || {}, k = Object.keys(t).filter((d) => d <= day).sort(); return k.length ? t[k[k.length - 1]] : latestFx(); };
  fxOn.knows = (day) => { const t = priceTable()[C.FX] || {}; return Object.keys(t).some((d) => d <= day && d >= C.addDays(day, -10)); };

  /* ----- Putting things in ----- */

  function addTrades(found, source) {
    // The same order can come again, also twice inside one paste where screenshots overlap. Another time is another order.
    // A row without a time, or told by mail instead of the app, stands for one order of that day.
    const known = rows('trades').filter((t) => t.source !== 'plan'), used = [], told = [], replaced = [], fresh = [];
    found.forEach((t) => {
      // Told a moment ago by another picture of this run, with the same time: the row it was matched to then is still the one.
      if (t.at.length > 10 && told.some((x) => x.at === t.at && C.likeOrder(x, t))) return;
      told.push(t);
      const like = known.filter((x) => C.likeOrder(x, t)), hit = like.find((x) => x.at === t.at || t.action === 'dividend') || like.find((x) => used.indexOf(x) < 0 && (x.at.length <= 10 || t.at.length <= 10 || (x.source === 'mail') !== (source === 'mail')));
      if (hit) used.push(hit); else { fresh.push(t); known.push(Object.assign({ source }, t)); }
    });
    let clash = 0;
    const ids = fresh.map((t) => {
      const row = Object.assign({ id: uid(), source, round: '' }, t), est = estimateFor(row);
      if (est.fits) { row.round = est.fits.round; replaced.push(keep('trades', est.fits)); cache.trades = rows('trades').filter((x) => x !== est.fits); } else if (est.near) clash++;
      rows('trades').push(row); return row.id;
    });
    if (ids.length) save('trades');
    return { ids, duplicates: found.length - fresh.length, replaced, clash };
  }

  /**
   * Adds the orders of one text. What is not certain (no date of its own, digits that do not fit) is not saved: it waits under อ่านไม่ออก.
   * An order cut off before its date that is already on record, or comes whole in the same text, is just the same order seen twice.
   */
  function takeDime(r, source, again) {
    const added = addTrades(r.trades, source), known = rows('trades').filter((t) => t.source !== 'plan'), seen = (c) => c.rows.every((t) => known.some((x) => C.sameOrder(x, t)));
    const cut = r.cut.filter((c) => !seen(c)); added.duplicates += r.cut.length - cut.length;
    const drop = r.cut.filter(seen).map((c) => c.text), left = r.left.filter((t) => { const i = drop.indexOf(t); if (i >= 0) drop.splice(i, 1); return i < 0; }).join('\n');
    added.cut = cut.length; added.left = left; added.wait = left ? toInbox(left, 'dime', again) : null;
    // A cut-off order that was waiting and has now come whole needs no more care.
    added.solved = [];
    if (added.ids.length) shown('inbox').filter((x) => x.source === 'dime' && x !== added.wait).forEach((x) => {
      const w = C.parseDime(x.text, fxOn, today()); if (w.cut.length && !w.trades.length && !w.unread && w.cut.every(seen)) added.solved = added.solved.concat(hideInbox(x.id));
    });
    return added;
  }

  /** The purchase recorded from the plan that this real record is about: same asset and month, within 5% and 7 days. */
  function estimateFor(t) {
    if (t.action !== 'buy') return {};
    const months = (x) => [x.round, x.at.slice(0, 7), C.sessionDay(x).slice(0, 7)].filter(Boolean), gap = (x) => Math.abs(C.daysBetween(C.sessionDay(x), C.sessionDay(t)));
    const near = rows('trades').filter((x) => x.source === 'plan' && x.symbol === t.symbol && months(x).some((m) => months(t).indexOf(m) >= 0));
    const fits = near.filter((x) => Math.abs(x.thb - t.thb) <= x.thb * 0.05 && gap(x) <= 7).sort((x, y) => gap(x) - gap(y))[0];
    return { fits, near: near.length > 0 };
  }

  const seenBy = (x) => (x.seen ? x.seen.split(',') : AUTO.indexOf(x.source) >= 0 ? [x.source] : []);
  const dayGap = (x, day) => Math.abs(C.daysBetween(x.at.slice(0, 10), day.slice(0, 10)));

  const isGroup = (m) => m.jobId.indexOf('+') > 0;
  /** What came in for this job alone, without the row `but`, and what is still owed. */
  const partOf = (j, but) => (!j.id ? 0 : C.round(rows('money').reduce((n, m) => (m.jobId === j.id && m !== but && !m.hidden && m.direction === 'in' ? n + m.amount : n), 0))); // a job not stored yet has no id, and money without a job has none either
  const leftOf = (j) => Math.max(0, C.round(C.dueOf(j) - partOf(j)));
  /** The client kept 3% back, as the money shows: the job says so from now on. */
  const taxed = (j, sum) => { if (!j.tax && C.kept3(j.amount, sum)) j.tax = true; };
  /** The income that a first try of this same request has already stored, before it stopped. */
  const triedOf = (jobId) => (cur ? rows('money').find((m) => !m.hidden && m.jobId === jobId && m.id.indexOf(cur + '-') === 0) : null);
  /** Each row once in an undo, as it was before the first change. */
  const keepIn = (undo, table, r) => { if (!undo.rows.some((x) => x.table === table && x.row.id === r.id)) undo.rows.push(keep(table, r)); };
  /** Puts jobs into the project `id` or takes them out of it. Their name, client, price, tax and money stay as they are. Rounds belong to their project for good. */
  function joinIn(id, add, out, undo) {
    const n = { add: 0, out: 0 }, move = (l, to, k) => (l || []).forEach((x) => {
      const j = rows('jobs').find((y) => y.id === x && !y.hidden); if (!j || (j.proj && !j.own) || (to ? j.proj === to : j.proj !== id)) return;
      // Written out, so that an undo puts back a row that did not have these columns yet.
      j.proj = j.proj || ''; j.own = !!j.own; keepIn(undo, 'jobs', j); j.proj = to; j.own = !!to; n[k]++;
    });
    move(out, '', 'out'); move(add, id, 'add'); if (n.add + n.out) save('jobs'); return n;
  }
  /** The income written when a job was closed by hand, if this payment can only be that one. Otherwise the owner is asked. */
  function closedFor(m, when) {
    if (m.direction !== 'in') return null;
    const jobs = rows('jobs'), who = (m.who || '') + ' ' + (m.note || ''), clientOf = (x) => (jobs.find((j) => j.id === x.jobId.split('+')[0]) || {}).client;
    // Money that names another client is not this one's.
    const right = (mine) => (mine && C.namesClient(who, mine)) || !jobs.some((j) => j.client && j.client !== mine && C.namesClient(who, j.client));
    const several = (same) => { const l = rows('money').filter((x) => !x.hidden && isGroup(x) && x.source === 'job' && !seenBy(x).length && dayGap(x, when) <= 7 && same(x.amount) && right(clientOf(x))); return l.length === 1 ? l[0] : null; };
    const exact = several((n) => Math.abs(n - m.amount) < 0.5); if (exact) return exact;
    const fits = C.jobsFor({ id: '', at: when, amount: m.amount, who: m.who, note: m.note }, jobs, rows('money'));
    // The client kept 3% although the switch is off, or the other way round.
    if (!fits.length) return several((n) => C.pays(n, m.amount) || C.pays(m.amount, n));
    const sure = fits.filter((x) => !x.late); return sure.length === 1 && sure[0].own && right(sure[0].j.client) ? sure[0].own : null;
  }

  const categoryOf = (m) => { const c = C.guessCategory((m.who || '') + ' ' + (m.note || '') + ' ' + (m.raw || ''), m.direction, meta('rules', {})); return c === 'อื่นๆ' && C.isPerson(m.who) ? C.TO_PERSON : c; };

  function addMoney(m, source, at) {
    const when = at || stamp();
    const same = m.ref && rows('money').find((x) => x.ref === m.ref);
    if (same) {
      if (AUTO.indexOf(source) >= 0 && seenBy(same).indexOf(source) < 0) { same.seen = seenBy(same).concat(source).join(','); if (m.mail) same.mail = m.mail; if (same.loose && !m.loose) { same.at = when; same.loose = false; } save('money'); }
      return { row: same, duplicate: true };
    }
    if (AUTO.indexOf(source) >= 0) {
      // One payment can be told by a slip, a bank alert, a mail and the owner. Each teller is counted once per row,
      // so a second alert of the same amount is a second payment. Two numbers that differ are two payments, unless the minute is the same: a digit read from a picture can be wrong.
      const gap = (x) => Math.abs(Date.parse(x.at + ':00Z') - Date.parse(when + ':00Z'));
      const open = rows('money').filter((x) => x.direction === m.direction && seenBy(x).indexOf(source) < 0 && !(m.ref && x.ref && gap(x) > 60e3)), like = open.filter((x) => x.amount === m.amount);
      // A slip whose time could not be read is the same payment if the day fits.
      const told = like.filter((x) => seenBy(x).length && (gap(x) < 10 * 60e3 || ((x.loose || m.loose) && dayGap(x, when) === 0))).sort((a, b) => gap(a) - gap(b))[0];
      const byHand = (x) => !seenBy(x).length && !x.hidden;
      const hand = told ? null : like.find((x) => byHand(x) && x.source !== 'job' && dayGap(x, when) === 0)
        || closedFor(m, when);
      const row = told || hand;
      if (row) {
        row.seen = seenBy(row).concat(source).join(',');
        if (m.ref) row.ref = m.ref;
        if (m.mail) row.mail = m.mail;
        // The owner's name and category stay; time and amount are the bank's.
        if (told && row.loose && !m.loose) { row.at = when; row.loose = false; }
        if (hand) { row.at = when; row.amount = m.amount; if (!row.who && !row.note) row.who = m.who || ''; }
        // The day the job was paid is the day the bank says, not the day it was tapped.
        if (hand && row.source === 'job') { const ids = row.jobId.split('+'); rows('jobs').forEach((x) => { if (ids.indexOf(x.id) >= 0) x.paidAt = when.slice(0, 10); }); save('jobs'); }
        save('money');
        return { row, duplicate: true };
      }
    }
    const row = { id: uid(), at: when, direction: m.direction, amount: m.amount, who: m.who || '', note: m.note || '', category: m.category || categoryOf(m), source, jobId: '', noMatch: false, hidden: false, ref: m.ref || '', seen: '', loose: !!m.loose, mail: m.mail || '' };
    rows('money').push(row); save('money');
    return { row, duplicate: false };
  }

  /**
   * Keeps the income of a job in step with the job, so it is counted once. Links a payment only when the owner named it (`how.moneyId`).
   * `was` is the job before the change; every touched row goes into `undo`.
   */
  function settle(j, was, undo, how) {
    how = how || {};
    // A payment for several rounds follows when one of them changes or goes. What the bank told keeps its amount.
    const groups = was.paid ? rows('money').filter((m) => !m.hidden && isGroup(m) && m.jobId.split('+').indexOf(j.id) >= 0) : [];
    // What was written by hand gives way first; it can stand beside a payment that did not cover all of them.
    const group = groups.find((m) => !seenBy(m).length) || groups[0];
    if (group) {
      const ids = group.jobId.split('+'), out = !j.paid || j.hidden, hand = !seenBy(group).length, diff = C.dueOf(was) - (out ? partOf(j) : C.dueOf(j));
      if (!out && (!hand || !diff)) return '';
      keepIn(undo, 'money', group); if (hand) group.amount = C.round(group.amount - diff);
      if (out) groups.filter((m) => m !== group).forEach((m) => { keepIn(undo, 'money', m); m.jobId = m.jobId.split('+').filter((id) => id !== j.id).join('+'); });
      if (out) { group.jobId = ids.filter((id) => id !== j.id).join('+'); if (hand && (!group.jobId || group.amount <= 0)) group.hidden = true; rows('money').forEach((m) => { if (m.jobId === j.id && !m.hidden) { keepIn(undo, 'money', m); m.jobId = ''; } }); }
      save('money'); return '';
    }
    const linked = rows('money').filter((m) => m.jobId === j.id && !m.hidden), own = linked.find((m) => m.source === 'job' && !seenBy(m).length);
    const touch = (m, v) => { keepIn(undo, 'money', m); Object.assign(m, v); };
    let said = '';
    if (j.hidden || (!j.paid && was.paid)) linked.forEach((m) => touch(m, m === own ? { hidden: true } : { jobId: '' }));
    else if (!j.paid) {
      // Still open, with a part received: a lower price or the 3% can mean that nothing is missing any more.
      const sum = partOf(j); if (C.paidOff(j, sum)) { taxed(j, sum); Object.assign(j, { paid: true, done: '1', paidAt: lastPaid(j) }); said = ' รับเงินครบแล้ว'; if (j.amount !== was.amount) note1('shut', [j.id], undo); }
    } else if (was.paid && was.amount !== j.amount && how.moneyId === undefined && how.income === undefined && (meta('shut', []).indexOf(j.id) >= 0) && linked.length && !own && !C.paidOff(j, partOf(j))) {
      // Only the wrong price had closed it.
      Object.assign(j, { paid: false, paidAt: '' }); said = partSaid(j, partOf(j)); note1('shut', [], undo); setMeta('shut', meta('shut', []).filter((x) => x !== j.id));
    } else if (how.moneyId) {
      const m = find('money', how.moneyId);
      if (m.direction !== 'in' || (m.jobId && m.jobId !== j.id)) throw new Error('เงินก้อนนี้ใช้กับงานอื่นไปแล้ว');
      // With `rest`, the row a first try of this request wrote is that rest.
      if (own && own !== m && !(how.rest && own === triedOf(j.id))) touch(own, { hidden: true });
      touch(m, { jobId: j.id, category: 'ค่างาน', noMatch: false }); const sum = partOf(j);
      // `all`: the owner says that nothing more will come. A job without a price has nothing missing.
      if (was.paid || how.all || !j.amount || C.paidOff(j, sum)) { taxed(j, sum); j.paidAt = m.at.slice(0, 10); said = ' จับคู่กับเงินเข้า ' + baht(m.amount); }
      else if (how.rest) said = ' จับคู่กับเงินเข้า ' + baht(m.amount) + ' เพิ่มรายรับ ' + baht(byHand([j], leftOf(j), undo).amount);
      else { j.paid = false; j.paidAt = ''; said = partSaid(j, m.amount); }
    } else if (own) {
      // Follow the job only where the owner has not written something else.
      // Parts that came in before are not in this row.
      const v = {}, before = partOf(j, own), tax = (n) => C.round(n * 0.97), rest = (n) => C.round(n - before);
      if (j.amount !== was.amount || !!j.tax !== !!was.tax) { if (!j.amount) v.hidden = own.amount === rest(C.dueOf(was)); else if (own.amount === rest(C.dueOf(was))) v.amount = rest(C.dueOf(j)); else if (own.amount === rest(was.amount)) v.amount = rest(j.amount); else if (own.amount === rest(tax(was.amount))) v.amount = rest(tax(j.amount)); if (v.amount <= 0) { delete v.amount; v.hidden = true; } }
      if (j.title !== was.title && own.note === was.title) v.note = j.title;
      if (j.client !== was.client && own.who === was.client) v.who = j.client;
      if (j.paidAt !== was.paidAt && own.at.slice(0, 10) === was.paidAt) v.at = j.paidAt + own.at.slice(10);
      if (how.income !== undefined) v.amount = amountOf(how.income, true);
      if (Object.keys(v).length) touch(own, v);
    } else if (j.amount && (linked.length ? !was.paid && leftOf(j) >= 1 : !was.paid || !was.amount)) {
      const with1 = how.income === undefined && back(j, undo); if (with1) { j.paidAt = with1.at.slice(0, 10); save('money'); return ' อยู่ในเงินเข้า ' + baht(with1.amount) + ' แล้ว'; }
      askFirst([j], how, undo);
      const m = { id: uid(), at: j.paidAt + (j.paidAt === today() ? stamp().slice(10) : 'T12:00'), direction: 'in', amount: how.income === undefined ? leftOf(j) : amountOf(how.income, true), who: j.client, note: j.title, category: 'ค่างาน', source: 'job', jobId: j.id, noMatch: false, hidden: false, ref: '', seen: '', loose: false };
      rows('money').push(m); if (how.income !== undefined) taxed(j, partOf(j)); undo.added = undo.added || {}; undo.added.money = (undo.added.money || []).concat(m.id); said = ' เพิ่มรายรับ ' + baht(m.amount);
    }
    save('money');
    return said;
  }

  const ASK = new Error('ask');
  /** Income of these jobs that no bank told of, written down because the owner says so. */
  function byHand(L, amount, undo, at) {
    const day = at || today(), tried = triedOf(L.map((j) => j.id).join('+')); undo.added = undo.added || {};
    if (tried) { undo.added.money = (undo.added.money || []).concat(tried.id); return tried; }
    const m = { id: uid(), at: day + (day === today() ? stamp().slice(10) : 'T12:00'), direction: 'in', amount, who: L[0].client, note: L[0].title, category: 'ค่างาน', source: 'job', jobId: L.map((j) => j.id).join('+'), noMatch: false, hidden: false, ref: '', seen: '', loose: false };
    rows('money').push(m); undo.added.money = (undo.added.money || []).concat(m.id); return m;
  }
  /** Remembers ids under a key of the settings, the newest last. */
  function note1(key, ids, undo) { const was = meta(key, []); undo.meta = Object.assign({}, undo.meta); if (undo.meta[key] === undefined) undo.meta[key] = was; setMeta(key, was.filter((x) => ids.indexOf(x) < 0).concat(ids).slice(-300)); }
  /**
   * Income tied to nothing that may be the money of these jobs, the likeliest first. Without this question it would be counted twice.
   * Whole or less 3%, and anything from the client by name, from 45 days before the job on. Any other money only since the job, within 90 days, and when it is
   * likely: not from another client, not what another open job waits for, not from somebody the owner has already said no to, and neither small change nor far too much.
   */
  function offers(L, strict) {
    const day = today(), said = meta('notFor', []), price = C.round(L.reduce((n, j) => n + j.amount, 0)), have = C.round(L.reduce((n, j) => n + partOf(j), 0)), left = C.round(L.reduce((n, j) => n + leftOf(j), 0));
    if (!price) return [];
    const from = L.map((j) => j.date).sort()[0], client = (L.find((j) => j.client) || {}).client || '', ids = L.map((j) => j.id), others = rows('jobs').filter((j) => !j.hidden && ids.indexOf(j.id) < 0), who = (m) => ((m.who || '') + ' ' + (m.note || '')).trim();
    // Who has paid for work before pays for the same client again; who never did and got a "no" is a friend.
    const no = {}, pays4 = {}; said.forEach((x) => { const m = rows('money').find((r) => r.id === x.split('>')[1]); if (m && who(m)) no[who(m)] = 1; });
    shown('money').forEach((m) => { if (m.direction !== 'in' || !m.jobId || !m.who || !seenBy(m).length) return; const j = rows('jobs').find((y) => y.id === m.jobId.split('+')[0]); if (j) (pays4[who(m)] = pays4[who(m)] || {})[j.client || ''] = 1; });
    return shown('money').filter((m) => C.isIncome(m) && !m.jobId && m.at.slice(0, 10) <= day && !ids.some((id) => said.indexOf(id + '>' + m.id) >= 0)).map((m) => {
      const at = m.at.slice(0, 10), after = C.daysBetween(from, at), named = !!client && C.namesClient(who(m), client), fits = C.pays(price, have + m.amount) || (have > 0 && Math.abs(left - m.amount) < 1);
      const its = () => others.some((j) => !j.paid && j.amount > 0 && C.pays(j.amount, partOf(j) + m.amount) && C.daysBetween(j.date, at) > -45 && (named ? C.namesClient(who(m), j.client) : !pays4[who(m)] || pays4[who(m)][j.client]));
      const likely = () => after >= 0 && C.daysBetween(at, day) <= 90 && (pays4[who(m)] ? !!pays4[who(m)][client] : !no[who(m)]) && m.amount >= left * 0.25 && m.amount <= left * 1.5 && !others.some((j) => j.client && j.client !== client && C.namesClient(who(m), j.client));
      return after > -45 && (fits || (!m.noMatch && !its() && (strict ? named && left - m.amount >= 1 : named || likely()))) ? { m, named, off: fits ? 0 : Math.abs(m.amount - left), part: !fits && left - m.amount >= 1 } : null;
    }).filter(Boolean).sort((a, b) => b.named - a.named || a.off - b.off || (a.m.at < b.m.at ? 1 : -1)).slice(0, 5);
  }
  const offered = (l) => l.map((x) => ({ id: x.m.id, at: x.m.at, amount: x.m.amount, who: x.m.who || x.m.note, part: x.part }));
  /** Asks, unless the owner has answered: `none` is "none of these", which is kept, and an `income` is an answer too. */
  function askFirst(L, how, undo) {
    if (how.asked) return;
    if (how.none) {
      const l = offers(L), said = Array.isArray(how.none) ? l.filter((x) => how.none.indexOf(x.m.id) >= 0) : l;
      if (said.length < l.length) { ASK.money = offered(l); throw ASK; } // came in after the list was shown
      if (l.length) note1('notFor', [].concat.apply([], L.map((j) => l.map((x) => j.id + '>' + x.m.id))), undo);
    } else if (how.income === undefined) { const l = offers(L); if (l.length) { ASK.money = offered(l); throw ASK; } }
  }
  /** A round that was taken out of a payment for several and is closed again: the payment still holds its share, so nothing new came in. */
  function back(j, undo) {
    if (!j.proj || rows('money').some((m) => m.jobId === j.id && !m.hidden)) return null;
    const m = rows('money').find((x) => {
      if (x.hidden || x.direction !== 'in' || !x.jobId || !seenBy(x).length) return false;
      const l = x.jobId.split('+').map((id) => rows('jobs').find((y) => y.id === id)); if (!l.every((y) => y && y.proj === j.proj && y.paid)) return false;
      const over = x.amount - l.reduce((n, y) => n + y.amount, 0); return over > 0 ? C.pays(j.amount, over) || over > j.amount || Math.abs((x.amount / 0.97) - l.reduce((n, y) => n + y.amount, 0) - j.amount) < 1 : false;
    });
    if (m) { keepIn(undo, 'money', m); m.jobId += '+' + j.id; } return m;
  }
  const lastPaid = (j) => rows('money').filter((m) => m.jobId === j.id && !m.hidden && m.direction === 'in').map((m) => m.at.slice(0, 10)).sort().pop() || today();
  const partSaid = (j, n) => ' รับแล้ว ' + baht(n) + ' เหลืออีก ' + baht(leftOf(j));
  /** A payment of this job was changed or removed. `before`: what the job had received until then. A job with one payment stays as the owner closed it. */
  function refit(m, before, undo) {
    const j = m.jobId && !isGroup(m) && rows('jobs').find((x) => x.id === m.jobId && !x.hidden); if (!j || !j.amount) return;
    const now = partOf(j), others = rows('money').some((x) => x !== m && x.jobId === j.id && !x.hidden);
    if (!j.paid && C.paidOff(j, now)) { keepIn(undo, 'jobs', j); Object.assign(j, { paid: true, done: '1', paidAt: lastPaid(j) }); save('jobs'); } else if (j.paid && others && C.paidOff(j, before) && !C.paidOff(j, now)) { keepIn(undo, 'jobs', j); Object.assign(j, { paid: false, paidAt: '' }); save('jobs'); }
  }

  /** A calendar or mail job that says it is paid. When a payment that fits is waiting, the owner is asked instead. */
  function bornPaid(j) {
    const day = today(); j.done = '1'; j.paid = false; j.paidAt = '';
    if (offers([j], true).length) return;
    const was = Object.assign({}, j); j.paid = true; j.paidAt = j.date < day ? j.date : day; settle(j, was, { rows: [] }, { asked: true });
  }

  function addJob(j, source, srcId) {
    // Its income may be stored already, when the last try stopped halfway: then it is that job.
    const half = srcId && j.paid && rows('money').find((m) => m.source === 'job' && m.jobId && !m.hidden && m.note === j.title && !rows('jobs').some((x) => x.id === m.jobId));
    const row = { id: half ? half.jobId : uid(), title: j.title, client: j.client || '', amount: j.amount || 0, date: j.date || today(), done: j.done ? '1' : '', paid: false, paidAt: '', source, srcId: srcId || '', note: j.note || '', edited: false, hidden: false, nudged: false, tax: false, kind: '', proj: '', own: false };
    rows('jobs').push(row); if (j.paid) bornPaid(row); save('jobs');
    return row;
  }

  /** Waiting texts stay until the owner answers. Only what was put aside runs out, after 30 days or when newer ones pass 200, and of the answered ones the last 200 stay. */
  function tidyInbox() {
    const all = rows('inbox'), from = C.addDays(today(), -30), last = (l) => l.slice(-200), aside = last(all.filter((x) => x.skip && !x.hidden && x.skip >= from)), done = last(all.filter((x) => x.hidden));
    cache.inbox = all.filter((x) => (x.hidden ? done : x.skip ? aside : all).indexOf(x) >= 0);
    return cache.inbox.length !== all.length;
  }

  const LONGEST = 10000;
  function toInbox(text, source, again, at, skip, mail) {
    const clean = String(text).trim().slice(0, LONGEST), when = at || stamp();
    // The same advertising again: one row, new from today.
    const ad = skip && rows('inbox').find((x) => x.skip && x.text === clean);
    if (ad) { Object.assign(ad, { at: when, source, hidden: false, skip: today(), mail: mail || '' }); cache.inbox = rows('inbox').filter((x) => x !== ad).concat(ad); save('inbox'); return ad; }
    // Every notice and every mail is a payment of its own, also with the same words. A picture or a chat sent again is the same one.
    const old = !skip && source !== 'bank' && source !== 'mail' && rows('inbox').find((x) => x.text === clean && !x.skip);
    // Shared again on purpose: bring it back.
    if (old) { if (!(source === 'line' || again) || !old.hidden) return null; old.hidden = false; save('inbox'); return old; }
    const row = { id: uid(), at: when, source, text: clean, hidden: false, skip: skip ? today() : '', mail: mail || '' };
    rows('inbox').push(row); tidyInbox();
    save('inbox');
    return row;
  }

  /** The rule for every way in: a text with money in it that was not saved waits for the owner, or is put aside when it looks like advertising. `read` is what readBank or readMail said. */
  function keepText(read, text, source, at, mail) {
    if (read.ad) { toInbox(text, source, false, at, true, mail); return 'น่าจะเป็นโฆษณา เก็บไว้ให้ดู 30 วัน'; }
    if (read.doubt) { toInbox(text, source, false, at, false, mail); return 'อ่านยอดไม่ชัด รอตรวจสอบในหน้ารับจ่าย'; }
    return '';
  }

  /** A text that may be stored, or ''. One with an amount that is not kept because of its code is counted, so that the owner can look in the bank's own app. */
  function withoutCode(text, parts) {
    const safe = (parts || []).some((x) => x && C.hasCode(x)) ? '' : C.safeText(text);
    if (!safe && C.moneyIn(text)) setMeta('codes', meta('codes', []).filter((d) => d >= C.addDays(today(), -30)).concat(today()));
    return safe;
  }

  /** Marks one waiting item as dealt with and returns its earlier state, for undo. */
  function hideInbox(id) {
    const x = id && rows('inbox').find((r) => r.id === id);
    if (!x) return [];
    const was = keep('inbox', x); x.hidden = true; save('inbox');
    return [was];
  }

  function dimeMessage(added, unread) {
    const bits = [added.ids.length ? 'เพิ่ม ' + added.ids.length + ' รายการจาก Dime' : 'ไม่มีรายการใหม่'];
    if (added.replaced.length) bits.push('แทนยอดประมาณ ' + added.replaced.length + ' รายการ');
    if (added.duplicates) bits.push('มีอยู่แล้ว ' + added.duplicates);
    if (added.cut) bits.push('ไม่มีวันที่ ' + added.cut + ' รายการ ยังไม่ได้บันทึก');
    if (unread) bits.push('อ่านไม่ชัด ' + unread + ' รายการ ยังไม่ได้บันทึก');
    if (added.clash) bits.push('ยังมียอดประมาณในเดือนเดียวกัน ดูว่าซ้ำไหม');
    return bits.join(' ');
  }

  function ingest(input) {
    const sent = String(input.text || '').trim();
    if (['photos', 'bank', 'line'].indexOf(input.source) >= 0) hear(input.source);
    // A day without pictures: the shortcut has run all the same.
    if (!sent && input.source === 'photos') return { message: 'วันนี้ไม่มีรายการใหม่' };
    if (!sent) throw new Error('ไม่มีข้อความส่งมา');
    if (input.source === 'photos') return photos(sent);
    const text = withoutCode(sent); if (!text) return { message: 'ข้อความนี้มีรหัส OTP แอปจึงไม่บันทึก' };
    let source = input.source || 'auto';
    if (source === 'auto') {
      if (/Executed Price|NAV|Shares\s+[\d.]+|Transaction History/i.test(text) && /\b(Buy|Sell|Dividend|Switch)\b|ซื้อ|ขาย/i.test(text)) source = 'dime';
      else if (C.slipLike(text)) source = 'slip';
      else if (/เงินเข้า|เงินออก|เข้าบัญชี|หักบัญชี|บช\.?\s*[xX]|K ?PLUS|คงเหลือ/i.test(text)) source = 'bank';
      else source = 'text';
    }
    if (source === 'dime') {
      const r = C.parseDime(text, fxOn, today());
      const undo = { rows: [] };
      if (!r.trades.length && !r.left.length) {
        if (r.skipped) { undo.rows = hideInbox(input.inboxId); return { message: 'รายการนี้ไม่สำเร็จหรือถูกยกเลิก เลยไม่ได้บันทึก', undo }; }
        // Pasted by hand: the text is still on screen to fix, so nothing goes to the unread pile.
        if (input.manual) throw new Error('อ่านรายการไม่ได้ ลองใช้ข้อความจากหน้า Activity ใน Dime');
        toInbox(text, 'dime'); return { message: 'อ่านรายการ Dime ไม่ชัด รอตรวจสอบในหน้ารับจ่าย' };
      }
      const hid = hideInbox(input.inboxId), added = takeDime(r, 'dime', !!input.manual), wait = added.wait;
      // The same text still waiting under its old row: that row stays, and undo gives back exactly what was there.
      undo.rows = added.replaced.concat(hid, added.solved); undo.added = { trades: added.ids };
      if (wait && !hid.some((x) => x.row.id === wait.id)) undo.added.inbox = [wait.id];
      return { message: dimeMessage(added, r.unread), ref: { table: 'trades', ids: added.ids }, undo, unread: added.cut + r.unread, left: added.left, leftId: wait ? wait.id : '', job: added.ids.length ? { prices: wantPrices() } : null };
    }
    if (source === 'slip') {
      const s = C.parseSlip(text, today(), meta('settings', {}).ownName);
      if (!s) { toInbox(text, 'slip'); return { message: 'อ่านสลิปไม่ชัด รอตรวจสอบในหน้ารับจ่าย' }; }
      const r = addMoney(Object.assign({ raw: s.direction === 'out' ? text : '' }, s), 'slip', s.at);
      return { message: (r.duplicate ? 'สลิปนี้มีอยู่แล้ว ' : 'เพิ่มสลิป ') + baht(s.amount), ref: r.duplicate ? null : { table: 'money', ids: [r.row.id] }, tab: 'money' };
    }
    if (source === 'bank') {
      const b = C.readBank(text), m = b.row, at = input.at ? stamp(input.at) : '';
      if (!m) return { message: keepText(b, text, 'bank', at) || 'ไม่ใช่รายการเงินเข้าออก' };
      const r = addMoney(Object.assign({ raw: text }, m), 'bank', at);
      const hint = C.matchJobs([r.row], rows('jobs'), rows('money'))[0];
      return { message: (r.duplicate ? 'รายการนี้มีอยู่แล้ว ' : '') + (m.direction === 'in' ? 'เงินเข้า ' : 'เงินออก ') + baht(m.amount) + (hint ? ' ตรงกับงาน ' + (hint.laps ? find('projects', hint.proj) : hint.jobs[0]).title : ''), ref: r.duplicate ? null : { table: 'money', ids: [r.row.id] } };
    }
    // Work is never created by reading a message. It waits until the owner opens and saves it.
    const wait = () => ({ message: toInbox(text, 'line') ? 'บันทึกข้อความแล้ว เปิดดูได้ในหน้างาน' + (text.length > LONGEST ? ' ข้อความยาวมาก เก็บแค่ช่วงต้น' : '') : 'มีข้อความนี้อยู่แล้ว' });
    if (source === 'line') return wait();
    // A long text, or one that sells something, was not written by the owner to record money.
    const p = C.parseSentence(text, today(), meta('rules', {})), b = /^(?:จ่าย)?ค่า/.test(text) ? {} : C.readBank(text);
    if (b.ad || (p.type !== 'job' && b.doubt && (p.type === 'unknown' || b.both || text.length > 35))) return { message: keepText(b, text, 'bank') };
    if (p.type === 'job') return wait();
    if (p.type === 'money') {
      const r = addMoney(p, 'text', p.date === today() ? stamp() : p.date + 'T12:00');
      return { message: (p.direction === 'in' ? 'รายรับ ' : 'รายจ่าย ') + baht(p.amount) + ' ' + r.row.category, ref: { table: 'money', ids: [r.row.id] }, tab: 'money' };
    }
    throw new Error('อ่านไม่ออก');
  }

  /** What a shared chat seems to say, to fill the form. Nothing here is saved, and what is unclear stays empty. */
  function foundIn(x) {
    if (x.source === 'quote') { const l = x.text.split('\n'), a = C.sureAmount(l.slice(1).join('\n')); return { title: l[0], client: (l.find((y) => /^ถึง /.test(y)) || '').slice(4).trim(), amount: a ? a.n : 0, date: '', state: 'todo' }; }
    const day = x.at.slice(0, 10), line = bestLine(x.text), p = C.parseJob(line, day, true), words = p.title.split(' ');
    // Chat has no clear start and end, so the name is the word about work, from where the work begins.
    const i = words.findIndex((w) => C.JOB_WORDS.test(w)); let title = i < 0 ? '' : words[i].slice(words[i].search(C.JOB_WORDS));
    for (let k = i + 1; i >= 0 && /^[\w.&#-]+$/.test(words[k] || ''); k++) {
      // "3 คลิป" belongs together; a number alone says nothing.
      const unit = /^\d+$/.test(words[k]) && new RegExp('^(?:' + C.UNITS + ')', 'i').test(words[k + 1] || '');
      if (/^\d+$/.test(words[k]) && !unit && !/^[A-Za-z]+$/.test(words[k - 1])) break;
      title += ' ' + words[k]; if (unit) { title += ' ' + words[++k]; }
    }
    const client = rows('jobs').map((j) => j.client).filter((c) => c && x.text.indexOf(c) >= 0).sort((a, b) => b.length - a.length)[0] || '';
    const offers = p.amount ? [] : C.pieceOffers(x.text);
    return Object.assign(offers.length ? { offers } : {}, { title: title === 'งานไม่มีชื่อ' ? '' : title.slice(0, 80), client, amount: p.amount, date: C.thaiDate(line, day) || '', state: p.paid ? 'paid' : p.done ? 'owed' : '' });
  }

  const DIME_LIKE = (t) => /Executed Price|Deposit to|Deduct from|share, record|NAV|Transaction History|Units|Shares|ราคาเฉลี่ย|จำนวน(?:หุ้น|หน่วย)/i.test(t) && /^\s*(?:Buy|Sell|Dividend|Switch out|ซื้อ|ขาย|ปันผล)(?=\s|$)/im.test(t);

  /** The nightly sweep sends the text of the day's pictures. Anything that tells of no payment is dropped, never stored; the picture is still in the phone. A payment that cannot be read for certain waits for the owner. */
  function photos(text) {
    let trades = 0, slips = 0, wait = 0; 
    // Before anything else: no picture with a code goes further, whatever it looks like.
    const pics = text.split(/\n?=====\n?/).map((t) => (t.trim() ? withoutCode(t) : '')).filter(Boolean), dime = pics.filter(DIME_LIKE);
    // Whole orders first, so that one cut off at the edge of a picture is recognised in the next.
    const read = dime.map((t) => C.parseDime(t, fxOn, today()));
    if (read.length) { const all = (k) => read.reduce((l, r) => l.concat(r[k]), []), a = takeDime({ trades: all('trades'), cut: all('cut'), left: all('left') }, 'dime'); trades = a.ids.length; if (a.wait) wait++; }
    pics.forEach((t) => {
      if (DIME_LIKE(t)) return;
      const s = C.parseSlip(t, today(), meta('settings', {}).ownName);
      if (s && !addMoney(Object.assign({ raw: s.direction === 'out' ? t : '' }, s), 'slip', s.at).duplicate) slips++;
      if (!s && (C.slipLike(t) || C.payLike(t)) && BANKISH.test(t) && toInbox(t, 'slip')) wait++;
    });
    return { job: trades ? { prices: wantPrices() } : null, message: (trades || slips ? 'เพิ่มจากรูป: Dime ' + trades + ' รายการ สลิป ' + slips + ' ใบ' : 'วันนี้ไม่มีรายการใหม่') + (wait ? ' มีรูปที่อ่านไม่ชัด รอตรวจสอบในหน้ารับจ่าย' : '') };
  }

  /** From a pasted chat, prefer the line that mentions both work and an amount. */
  function bestLine(text) {
    const lines = text.split(/\r?\n/).map((l) => l.replace(/^\d{1,2}[:.]\d{2}\s*/, '').trim()).filter(Boolean);
    const score = (l) => (C.JOB_WORDS.test(l) ? 2 : 0) + (C.sureAmount(l) ? 2 : 0) + (C.thaiDate(l, today()) ? 1 : 0);
    const best = lines.slice().sort((a, b) => score(b) - score(a))[0] || text;
    if (C.sureAmount(best)) return best;
    const priced = lines.map((l) => C.sureAmount(l)).filter(Boolean), all = priced.map((a) => a.n).filter((n, i, l) => l.indexOf(n) === i);
    // Two different prices in one chat: the owner fills it in.
    return all.length === 1 ? best + ' ' + all[0] + ' บาท' : best;
  }

  /* ----- Google Calendar and Gmail ----- */

  function takeCalendar(events) {
    let changed = false; const gone = lost('jobs', 'srcId');
    events.forEach((e) => {
      // Our own reminders are not jobs.
      if (/^(?:DCA\b|ทวงเงิน:)/i.test(e.title)) return;
      if (gone.indexOf(e.id) >= 0) return;
      if (!C.JOB_WORDS.test(e.title) && !/งาน|work|job|freelance|ลูกค้า/i.test(e.calendar)) return;
      const p = C.parseJob(e.title, e.day), more = !p.amount && C.sureAmount((e.description || '').replace(/<[^>]*>/g, ' ').split('\n').filter((l) => /บาท|฿|THB|บ\./i.test(l)).join('\n'));
      if (more) p.amount = more.n;
      const old = rows('jobs').find((j) => j.srcId === e.id);
      if (!old) { addJob({ title: p.title, client: p.client, amount: p.amount, date: e.day, paid: p.paid }, 'calendar', e.id); return; }
      if (old.edited || old.paid || old.hidden) return;
      if (old.title !== p.title || old.date !== e.day || (p.amount && old.amount !== p.amount)) { old.title = p.title; old.date = e.day; if (p.amount) old.amount = p.amount; changed = true; }
      // "โอนแล้ว" written into the event later.
      if (p.paid && old.done !== '1') { bornPaid(old); changed = true; }
    });
    if (changed) save('jobs');
  }

  /** The total in a mail, only when it is written as money and there is one. */
  function totalOf(body) {
    const all = (re) => { const l = []; String(body || '').replace(re, (_, n) => { if (/,|\.\d{2}$/.test(n) || /^\s*(?:บาท|฿|THB)/i.test(String(_).slice(String(_).indexOf(n) + n.length))) l.push(Number(n.replace(/,/g, ''))); return _; }); return l.filter((n, i) => n > 0 && l.indexOf(n) === i); };
    const N = '((?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?)(?!\\d)(?:\\s*(?:บาท|฿|THB))?', end = all(new RegExp('(?:รวมทั้งสิ้น|ยอดสุทธิ|ยอดชำระ|grand total)\\D{0,20}' + N, 'ig')), any = all(new RegExp('(?:ยอดรวม|ราคารวม|รวม|total)\\D{0,20}' + N, 'ig'));
    return end.length === 1 ? end[0] : !end.length && any.length === 1 ? any[0] : 0;
  }

  /** A quote that was sent waits like a shared chat. A reply in the same thread does not make another. */
  function quoteWaits(title, client, amount, at) {
    const head = title + (client ? '\nถึง ' + client : ''), text = head + (amount ? '\nรวม ' + amount.toLocaleString('en-US') + ' บาท' : '');
    const old = rows('inbox').find((x) => x.source === 'quote' && (x.text === head || x.text.indexOf(head + '\n') === 0));
    if (!old) toInbox(text, 'quote', false, at); else if (!old.hidden && amount && old.at <= at) { old.text = text; save('inbox'); }
  }

  /** Quotes that earlier versions stored as unpaid work, and that nobody touched, go back to waiting. */
  function oldQuotes() {
    const l = rows('jobs').filter((j) => j.source === 'mail' && !j.hidden && !j.paid && !j.edited && j.done !== '1' && /ใบเสนอ|quotation/i.test(j.title));
    if (!l.length) return;
    l.forEach((j) => { j.hidden = true; quoteWaits(C.stripRe(j.title).replace(/ใบเสนอ(?!ราคา)\s*/, 'ใบเสนอราคา '), j.client, j.amount, j.date + 'T12:00'); });
    save('jobs');
  }

  /** Mails from Dime and from the bank, and quotes that were sent. */
  function takeMail(mails) {
    const seen = meta('mailSeen', []), had = seen.length, bad = [];
    const take = (m) => {
      // A row that holds this mail says it was taken, also when the list of seen mails could not be stored.
      if (rows('money').concat(rows('inbox')).some((x) => x.mail === m.id) || lost('money', 'mail').concat(lost('inbox', 'mail')).indexOf(m.id) >= 0) return;
      // Of a quote only the subject, the client and the total are kept.
      const quote = m.kind === 'quote', whole = quote ? m.subject || '-' : (m.subject || '') + '\n' + (m.body || '');
      // Subject and body apart as well: put together, the end of the subject can make a code look like an amount or an account.
      if (!withoutCode(whole, quote ? [] : [m.subject, m.body])) return;
      const body = quote ? '' : C.safeText(m.body || ''), text = C.mailText(m.subject, body, 1500), id = m.id;
      // The search in Gmail also finds a name that only looks like the bank's. Such a mail is never booked by itself: it waits, with its address.
      if (!quote && m.from && !KNOWN[m.kind].test(m.from)) { if (C.moneyIn(text)) toInbox(text + '\nผู้ส่ง: ' + String(m.from).slice(-80), 'mail', false, stamp(m.at), false, id); return; }
      if (m.kind === 'dime') {
        const r = C.parseDime(body, fxOn, C.bkkDay(m.at));
        if (r.trades.length || r.left.length) takeDime(r, 'mail'); else if (/ยืนยันการ(?:ซื้อ|ขาย)|confirmation|รายการซื้อขาย|order/i.test(m.subject)) toInbox(text, 'mail', false, stamp(m.at), false, id);
        // Money moved to or from Dime is the owner's own, so it is never written as income or spending by itself.
        else if (!r.skipped) { const b = C.readMail(m.subject, body); keepText(b.row ? { doubt: true } : b, text, 'mail', stamp(m.at), id); }
      } else if (m.kind === 'bank') {
        const b = C.readMail(m.subject, body);
        // The time printed in it counts: a payment just before midnight is told after it.
        const f = b.row ? C.mailFacts(body, stamp(m.at)) : {};
        if (b.row) addMoney(Object.assign({ raw: text.slice(0, 300), mail: id, ref: f.ref, loose: f.loose }, b.row), 'mail', f.at || stamp(m.at)); else if (!NOTICE.test(m.subject || '')) keepText(b, text, 'mail', stamp(m.at), id);
      } else if (m.kind === 'quote') {
        if (rows('jobs').some((j) => j.srcId === m.id) || lost('jobs', 'srcId').indexOf(m.id) >= 0) return;
        const title = C.stripRe(m.subject).slice(0, 80), client = String(m.to || '').trim(), amount = totalOf(m.body), reply = title !== String(m.subject).trim();
        // An invoice asks for money: a job. A quote is only an offer until the owner says the client agreed.
        if (/ใบเสนอ|quotation/i.test(title) || !/ใบแจ้งหนี้|invoice/i.test(title)) { quoteWaits(title, client, amount, stamp(m.at)); return; }
        if (reply && rows('jobs').some((j) => j.source === 'mail' && j.title === title)) return;
        addJob({ title, client, amount, date: C.bkkDay(m.at), done: false }, 'mail', m.id);
      }
    };
    // Seen only once its result is stored, and the id is stored with the result, so it does not matter which write fails or where the run stops. One that fails is tried again at the next update, and the failure shows in the app.
    together(() => mails.slice().sort((a, b) => new Date(a.at) - new Date(b.at)).forEach((m) => { if (seen.indexOf(m.id) >= 0) return; try { take(m); seen.push(m.id); } catch (e) { bad.push(e); } }));
    if (seen.length !== had) setMeta('mailSeen', seen.slice(-1500));
    if (bad.length) throw bad[0];
  }

  /* ----- Reading everything out ----- */

  // A job whose day has passed waits for its money, wherever it came from. 'no' means the owner said, after that day, that it is not done.
  // Rows from the first version say '0' without telling which was meant, so they follow the day.
  const stateOf = (j, day) => (j.paid ? 'paid' : j.done === 'doing' ? 'doing' : j.done === '1' || (j.done !== 'no' && j.date < day) ? 'unpaid' : 'todo');
  const doneOf = (v, date) => (v === 'doing' ? 'doing' : v === true || v === '1' ? '1' : date < today() ? 'no' : '');

  function plan() {
    return meta('plan', null) || C.habitPlan(rows('trades').filter((t) => t.source !== 'plan'));
  }

  /** Recent closes per held symbol, for the small lines. */
  function sparks(table, holdings) {
    const out = {};
    holdings.forEach((h) => { const p = table[h.symbol] || {}; out[h.symbol] = Object.keys(p).sort().slice(-30).map((d) => C.round(p[d], 4)); });
    return out;
  }

  const shown = (t) => rows(t).filter((r) => !r.hidden), newestFirst = (l) => l.slice().reverse().sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

  /** What a waiting text says: every amount in it, and the one that needs no choosing. */
  const seenIn = (x) => { const a = C.amountsIn(x.text); return { amounts: a.all, amount: a.one, dir: C.readBank(x.text).dir || '' }; };

  /** The last day, when a price in it was read before the market closed and has not been read since. */
  function liveDay(folio) {
    const last = folio.days[folio.days.length - 1], live = meta('live', {});
    return last && folio.holdings.some((h) => live[h.symbol] === last.d) ? last.d : '';
  }

  /** When each source last delivered, and whether that is too long ago. What was never used has no entry, so nobody is told to look after it. */
  function sources(table, folio) {
    const day = today(), h = meta('heard', {}), was = meta('refresh', null), out = {}, b = meta('backup', null);
    const told = (k, at, most) => { if (at) { const days = C.daysBetween(C.bkkDay(at), day); out[k] = { at, days, late: !!most && days > most }; } };
    told('photos', h.photos, 3); told('mail', h.mail || (was && was.mailAt), 3); told('bank', h.bank); told('line', h.line);
    // The oldest last price of a group. Weekends and holidays are not late; the price of a fund is always published days later.
    const priced = (k, list, most) => { if (!list.length) return; const l = list.map((s) => ({ s, d: Object.keys(table[s] || {}).sort().pop() || '' })), old = l.map((x) => x.d).sort()[0], late = l.filter((x) => !x.d || C.daysBetween(x.d, day) > most).map((x) => x.s); out[k] = { day: old, days: old ? C.daysBetween(old, day) : null, late: late.length > 0, symbols: late }; };
    const held = (kind) => folio.holdings.filter((x) => x.kind === kind).map((x) => x.symbol);
    priced('stocks', held('us'), 5); priced('funds', held('fund'), 10); if (folio.holdings.length) priced('rate', [C.FX], 5);
    if (b) told('backup', b.at, 40);
    return out;
  }

  function snapshot() {
    oldQuotes();
    const day = today(), all = shown('money'), trades = rows('trades');
    const table = priceTable(), folio = C.buildPortfolio(trades, table, meta('splits', {})), skips = meta('skips', []), p = plan();
    const dca = C.planDca(p, folio.holdings, trades, day, skips), got = {};
    all.forEach((m) => { if (!m.jobId || m.direction !== 'in') return; if (!isGroup(m)) got[m.jobId] = C.round((got[m.jobId] || 0) + m.amount); });
    // One payment for several rounds: each has its share, so that the rounds add up to what really came.
    const byId = {}, share = {}; shown('jobs').forEach((j) => { byId[j.id] = j; });
    all.forEach((m) => { if (!m.jobId || m.direction !== 'in' || !isGroup(m)) return; const l = m.jobId.split('+').filter((id) => byId[id]), w = l.map((id) => Math.max(0.01, C.dueOf(byId[id]) - (got[id] || 0))), sumW = w.reduce((n, x) => n + x, 0); let at = 0; l.forEach((id, i) => { const next = at + w[i]; share[id] = C.round((share[id] || 0) + C.round(m.amount * next / sumW) - C.round(m.amount * at / sumW)); at = next; }); });
    // `got` is all that came in for a paid job. An open one has `left`, what is still owed, and `part` when some of it came in.
    const jobs = shown('jobs').map((j) => { const due = C.dueOf(j), have = got[j.id]; return Object.assign({}, j, { due, state: stateOf(j, day), age: C.daysBetween(j.date, day) }, !j.paid ? { left: Math.max(0, C.round(due - (have || 0))) } : have || share[j.id] ? { got: C.round((have || 0) + (share[j.id] || 0)) } : {}, !j.paid && have ? { part: have } : {}); });
    // Three whole months; older ones are asked for when opened (action `month`).
    const moneyFrom = C.addDays(C.addDays(day.slice(0, 7) + '-01', -1).slice(0, 7) + '-01', -1).slice(0, 7), first = all.map((m) => m.at.slice(0, 7)).sort()[0] || day.slice(0, 7);
    const known = Object.keys(C.ASSETS).concat(trades.map((t) => t.symbol)).filter((s, i, a) => a.indexOf(s) === i && s !== 'KKPUS500-UH');
    const matches = C.matchJobs(newestFirst(all), jobs, rows('money'));
    const rounds = (skipped) => C.missedRounds(p, trades, skips, day, dca.rows, rows('money'), skipped);
    return {
      market: C.usMarket(io.now()), today: day, now: new Date(io.now()).toISOString(), folio, dca: Object.assign(dca, p.more ? { income: C.roundIncome(p, all, dca.month, day) } : {}), plan: p, symbols: known.map((s) => ({ symbol: s, name: C.assetInfo(s).name })),
      trades: trades.slice().sort((a, b) => (a.at < b.at ? 1 : -1)), jobs, projects: shown('projects'), money: newestFirst(all.filter((m) => m.at.slice(0, 7) >= moneyFrom)), moneyFrom, moneyFirst: first,
      // Income not yet tied to a job, of any age, to choose from when a job is closed.
      free: newestFirst(all.filter((m) => m.direction === 'in' && !m.jobId && m.category !== 'ย้ายเงินตัวเอง')).map((m) => ({ id: m.id, at: m.at, amount: m.amount, who: m.who || m.note })),
      inbox: shown('inbox').filter((x) => !x.skip || x.skip >= C.addDays(day, -30)).reverse().map((x) => Object.assign({}, x, x.skip ? { text: x.text.slice(0, 600) } : {}, x.source === 'line' || x.source === 'quote' ? { found: foundIn(x) } : seenIn(x))), spark: sparks(table, folio.holdings), rounds: rounds(false), skipped: rounds(true), matches, parts: C.matchParts(newestFirst(all), jobs, rows('money'), matches), years: C.yearBook(jobs, all, trades, folio.sales), noSpend: NO_SPEND, codes: meta('codes', []).filter((d) => d >= C.addDays(day, -30)).length, live: liveDay(folio), sorted: Object.keys(meta('rules', {})), refresh: meta('refresh', null), settings: meta('settings', {}),
      sources: sources(table, folio), sheet: meta('sheet', ''), backup: meta('backup', null), faults: faults()
    };
  }

  /** Reminders are marked as made here and created outside afterwards, so two updates at once cannot make two. */
  function remind(tell) {
    if (!rows('trades').length || meta('settings', {}).remind === false) return;
    const s = snapshot();
    if (s.dca.inDays < 0 || s.dca.inDays > 3 || meta('reminded', '') === s.dca.next) return;
    const buy = s.dca.rows.filter((r) => r.amount > 0);
    if (!buy.length) return;
    tell.push({ mark: 'dca', day: s.dca.next, title: 'DCA ' + baht(s.dca.budget) + ': ' + buy.map((r) => r.symbol + ' ' + baht(r.amount)).join(', '), text: buy.map((r) => r.symbol + ' ' + baht(r.amount) + ' (ตอนนี้ ' + r.now + '% เป้า ' + r.target + '%)').join('\n') + (s.dca.income && s.dca.income.lot && !s.dca.big ? '\n\nเงินเข้ารอบนี้ ' + baht(s.dca.income.now) + ' มากกว่าปกติ เลือกงบ ' + baht(s.plan.more) + ' ได้ในแอป' : '') + '\n\nคำนวณจากสัดส่วนที่คุณตั้งไว้ใน DooTang' });
    setMeta('reminded', s.dca.next);
  }

  /** One calendar event per job that has waited 30 days for its money. */
  function remindUnpaid(tell) {
    if (meta('settings', {}).remind === false) return;
    const day = today(), morning = Number(stamp().slice(11, 13)) < 9 ? day : C.addDays(day, 1);
    rows('jobs').filter((j) => !j.hidden && !j.nudged && stateOf(j, day) === 'unpaid' && C.daysBetween(j.date, day) >= 30).forEach((j, i, l) => {
      // Of a long job the first round that is due speaks for the others.
      if (j.proj && !j.own && l.findIndex((x) => x.proj === j.proj && !x.own) !== i) { j.nudged = true; save('jobs'); return; }
      const who = j.client && j.title.indexOf(j.client) < 0 ? ' ' + j.client : '';
      tell.push({ mark: j.id, day: morning, title: 'ทวงเงิน: ' + j.title + who + (j.amount ? ' ' + baht(leftOf(j)) : ''), text: 'ค้างรับ ' + C.daysBetween(j.date, day) + ' วัน ถ้าได้เงินแล้ว กด “รับเงินแล้ว” ใน DooTang' });
      j.nudged = true; save('jobs');
    });
  }

  /** Applies what came from outside to the rows as they are now. One failing part must not stop the others. */
  function apply(net, daily, tell, only) {
    const problems = net.problems.slice(), was = meta('refresh', null); let errors = [];
    const run = (name, f) => { try { f(); return true; } catch (e) { problems.push({ symbol: name, why: String(e.message || e).slice(0, 160) }); return false; } };
    if (only !== 'mail') run('ราคา', () => { errors = takePrices(net.prices); });
    if (daily) { if (tidyInbox()) save('inbox'); if (net.events) run('ปฏิทิน', () => takeCalendar(net.events)); if (net.mails && run('อีเมล', () => takeMail(net.mails)) && net.mails.all) setMeta('mailAll', today()); if (net.mails && !problems.some((x) => x.symbol === 'อีเมล')) hear('mail'); run('เตือน DCA', () => remind(tell)); run('เตือนทวงเงิน', () => remindUnpaid(tell)); }
    if (io.sheetUrl) { const url = io.sheetUrl(); if (meta('sheet', '') !== url) setMeta('sheet', url); }
    // Each part leaves the other's time and troubles as they were.
    const at = new Date(io.now()).toISOString(), late = ['ปฏิทิน', 'อีเมล', 'เตือน DCA', 'เตือนทวงเงิน'], old = (was && was.errors || []).filter((e) => (late.indexOf(e.symbol) >= 0) !== (only === 'mail'));
    setMeta('refresh', { at: only === 'mail' && was ? was.at : at, mailAt: only === 'prices' ? was && was.mailAt : at, errors: errors.concat(problems, only ? old : []) });
  }

  /* ----- Values tapped by the owner: kept exactly, or refused with a reason ----- */

  const newId = (v) => { if (!/^[\w-]{6,60}$/.test(String(v || ''))) throw new Error('บันทึกไม่ได้ ปิดแล้วเปิดแอปใหม่อีกครั้ง'); return String(v); };
  const titleOf = (v) => { const t = String(v || '').trim(); if (!t) throw new Error('ใส่ชื่องานก่อน'); return t; };
  const amountOf = (v, positive) => {
    const n = typeof v === 'string' && v.trim() ? Number(v) : v;
    if (typeof n !== 'number' || !isFinite(n) || n < 0) throw new Error('จำนวนเงินไม่ถูกต้อง');
    if (positive && !n) throw new Error('ใส่จำนวนเงินก่อน');
    return n;
  };
  const dateOf = (v) => { const t = /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? Date.parse(v + 'T00:00:00Z') : NaN; if (isNaN(t) || new Date(t).toISOString().slice(0, 10) !== v) throw new Error('วันที่ไม่ถูกต้อง'); return v; };
  function planOf(a) {
    const targets = {}; Object.keys(a.targets || {}).forEach((s) => { const n = Number(a.targets[s]); if (n > 0) targets[s] = n; });
    if (!Object.keys(targets).length) throw new Error('ใส่สัดส่วนอย่างน้อย 1 ตัว');
    if (Math.abs(Object.keys(targets).reduce((n, s) => n + targets[s], 0) - 100) >= 0.5) throw new Error('สัดส่วนรวมต้องเป็น 100%');
    const budget = Number(a.budget), day = Number(a.day);
    if (!(budget > 0) || !isFinite(budget)) throw new Error('ใส่งบต่อเดือนก่อน');
    if (!(day >= 1 && day <= 31) || day % 1) throw new Error('วันซื้อต้องเป็น 1 ถึง 31');
    // A larger budget for months that bring in more. Which months those are is the owner's to say (planBig). A page that does not know of it changes nothing.
    const was = meta('plan', null) || {}, more = a.more === undefined ? was.more || 0 : Number(a.more) || 0;
    if (a.more !== undefined && more && !(more > budget && isFinite(more))) throw new Error('งบเดือนที่รายได้ดีต้องมากกว่างบปกติ');
    if (budget < 1000 && Object.keys(targets).every((s) => C.assetInfo(s).min > budget)) throw new Error('กองทุน KKP ซื้อครั้งละไม่ต่ำกว่า ฿1,000');
    return Object.assign({ budget, day, targets }, more > budget ? { more, big: was.big || [] } : {});
  }

  const monthOf = (v) => { if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(v))) throw new Error('ไม่รู้จักเดือนนี้'); return String(v); };
  const monthText = (m) => C.TH_MONTHS_FULL[Number(m.slice(5)) - 1];

  const pick = (o, keys) => keys.reduce((r, k) => { if (o[k] !== undefined) r[k] = o[k]; return r; }, {});

  let kept = []; // payments the bank confirmed after the change that is now undone

  /** Rows of the sheet that cannot be read, in words. */
  const faults = () => (io.faults ? io.faults() : []).slice(0, 20).map((x) => (x.text ? x : Object.assign({}, x, { text: 'แท็บ ' + x.tab + ' แถว ' + x.row + ' ช่อง ' + x.col + (x.value ? ' อ่านไม่ได้: ' + x.value : ' ว่างอยู่') })));

  /** One table as text for Excel and Numbers. A text that would be taken for a formula gets a ' in front. */
  const csv = (t) => { const cols = Object.keys(TABLES[t]), cell = (k, x) => { const s = x === undefined || x === null || x === false ? '' : x === true ? 'yes' : String(x), v = TABLES[t][k] === 's' && /^[=+\-@\t]/.test(s) ? "'" + s : s; return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }; return '\ufeff' + [cols.join(',')].concat(rows(t).map((r) => cols.map((k) => cell(k, r[k])).join(','))).join('\r\n') + '\r\n'; };

  /** All rows the phone needs to work by itself. */
  function tables() {
    oldQuotes(); const prices = {}, m = {}; rows('prices').forEach((r) => { (prices[r.symbol] = prices[r.symbol] || {})[r.day] = r.close; });
    rows('meta').forEach((r) => { if (r.key !== 'mailSeen') m[r.key] = r.value; });
    // `can`: what this version answers to, so that the app offers nothing that would be refused.
    const all = { v: VERSION, can: Object.keys(actions), now: new Date(io.now()).toISOString(), trades: rows('trades'), money: rows('money'), jobs: rows('jobs'), projects: rows('projects'), inbox: shown('inbox').map((x) => (x.skip ? Object.assign({}, x, { text: x.text.slice(0, 600) }) : x)), prices, meta: m };
    // Last, when every tab has been read.
    all.faults = faults(); return all;
  }

  const actions = {
    snapshot: () => ({}),
    /** Everything, to keep or to hand on: one file for each table, and one with all of them. Changes nothing, and works on the phone too. */
    export: () => ({ files: ['trades', 'money', 'jobs', 'projects', 'inbox'].map((t) => ({ name: 'dootang-' + t + '.csv', type: 'text/csv', text: csv(t) })).concat({ name: 'dootang-' + today() + '.json', type: 'application/json', text: JSON.stringify(Object.keys(TABLES).filter((t) => t !== 'log').reduce((o, t) => { o[t] = rows(t); return o; }, { v: VERSION })) }) }),
    ingest,
    /** `only`: 'prices' is what the owner waits for; 'mail' (mail and calendar) follows quietly. Without it, both. Once everything old was read, only the last days of mail are looked through. */
    refresh: (a) => { const all = meta('mailAll', ''); return { job: Object.assign({ prices: a.only === 'mail' ? [] : wantPrices() }, a.only === 'prices' ? {} : { daily: true, seen: meta('mailSeen', []), days: all ? Math.min(100, Math.max(3, C.daysBetween(today(), all) + 3)) : 100 }) }; },
    /** All money of one older month. */
    month: (a) => { const m = String(a.month); return { month: m, money: newestFirst(shown('money').filter((x) => x.at.slice(0, 7) === m)) }; },
    jobAdd: (a) => {
      const id = newId(a.id), old = rows('jobs').find((x) => x.id === id), was = Object.assign({}, old), paid = !!a.paid, date = dateOf(a.date);
      const v = { title: titleOf(a.title), client: String(a.client || '').trim(), amount: amountOf(a.amount, false), date, done: paid ? '1' : doneOf(a.done, date), paid, paidAt: paid ? dateOf(a.paidAt || today()) : '', note: String(a.note || ''), hidden: false, tax: !!a.tax, kind: String(a.kind || '') };
      // The same id again is the same job sent twice: the latest values win, never a second row.
      const j = old || { id, source: 'hand', srcId: '', edited: false, nudged: false }, undo = { added: { jobs: [id] }, rows: [] };
      Object.assign(j, v); if (!old) rows('jobs').push(j);
      const said = settle(j, was.hidden ? {} : was, undo, a);
      save('jobs');
      undo.rows = undo.rows.concat(hideInbox(a.inboxId));
      return { message: 'บันทึกงานแล้ว' + said, undo };
    },
    /** A long job, new or changed. Its name, client, kind and tax follow into the rounds that are not paid yet. */
    projSave: (a) => {
      const id = newId(a.id), old = rows('projects').find((x) => x.id === id), undo = old ? { rows: [keep('projects', old)] } : { added: { projects: [id] }, rows: [] };
      if (['คิว', 'เดือน', 'งวด'].indexOf(a.unit) < 0) throw new Error('เลือกก่อนว่าคิดเงินแบบไหน');
      const v = { title: titleOf(a.title), client: String(a.client || '').trim(), kind: String(a.kind || ''), unit: a.unit, rate: amountOf(a.rate, false), tax: !!a.tax, done: !!a.done, hidden: false };
      // The day it began is the owner's to say; without one it is the day it was written down.
      const start = a.start === undefined ? '' : dateOf(a.start); if (start && (old ? old.at.slice(0, 10) : today()) !== start) v.at = start + 'T00:00';
      if (old) Object.assign(old, v); else rows('projects').push(Object.assign({ id, at: stamp() }, v)); save('projects');
      joinIn(id, a.add, [], undo);
      rows('jobs').filter((j) => j.proj === id && !j.own && !j.hidden && !j.paid).forEach((j) => { undo.rows.push(keep('jobs', j)); Object.assign(j, { title: v.title, client: v.client, kind: v.kind, tax: v.tax }); save('jobs'); });
      return { message: old ? 'แก้ไขแล้ว' : 'เปิดโปรเจกต์แล้ว', undo };
    },
    /** Jobs that were there before go into a project (`add`) or leave it (`out`). */
    join: (a) => {
      const p = find('projects', a.proj), undo = { rows: [] }, n = joinIn(p.id, a.add, a.out, undo);
      return { message: n.add ? 'เพิ่ม ' + n.add + ' งานเข้าโปรเจกต์แล้ว' : n.out ? 'เอาออกจากโปรเจกต์แล้ว ' + n.out + ' งาน' : 'บันทึกแล้ว', undo };
    },
    /** One round for each day tapped. A day that has come counts as worked, a later one becomes so by itself. */
    lapAdd: (a) => {
      const p = find('projects', a.proj), amount = amountOf(a.amount, false), dates = (a.dates || []).map(dateOf).filter((d, i, l) => l.indexOf(d) === i).sort(); if (!dates.length) throw new Error('เลือกวันก่อน');
      const ids = dates.map((date) => { const id = uid(); rows('jobs').push({ id, title: p.title, client: p.client, amount, date, done: date <= today() ? '1' : '', paid: false, paidAt: '', source: 'hand', srcId: '', note: '', edited: true, hidden: false, nudged: false, tax: p.tax, kind: p.kind, proj: p.id, own: false }); return id; });
      save('jobs'); return { message: 'เพิ่ม ' + dates.length + ' ' + p.unit + 'แล้ว', undo: { added: { jobs: ids }, rows: [] } };
    },
    /** Several rounds paid in one go: one income, or the payment `moneyId` that already came in. */
    lapPaid: (a) => {
      const undo = { rows: [], added: {} }, A = (a.ids || []).map((id) => find('jobs', id)), L = A.filter((j) => !j.paid), sum = C.round(L.reduce((n, j) => n + leftOf(j), 0)), ids = L.map((j) => j.id).join('+');
      // The first try was stored and only its answer was lost, or it stopped after the money: that money is this one.
      const key = A.map((j) => j.id).join('+'), told = a.moneyId ? rows('money').find((m) => !m.hidden && m.id === a.moneyId && key && m.jobId === key) : triedOf(key);
      if (!L.length && told) return { message: 'รับเงินแล้ว ' + baht(told.amount) };
      // Closed by hand before, and now the bank's own row is here: it takes over.
      const hand = !L.length && a.moneyId && rows('money').find((m) => !m.hidden && m.jobId === key && m.source === 'job' && !seenBy(m).length);
      if (hand) {
        const m = find('money', a.moneyId); if (m.direction !== 'in' || m.jobId) throw new Error('เงินก้อนนี้ใช้กับงานอื่นไปแล้ว');
        [hand, m].forEach((x) => keepIn(undo, 'money', x)); hand.hidden = true; Object.assign(m, { jobId: key, category: 'ค่างาน', noMatch: false });
        A.forEach((j) => { undo.rows.push(keep('jobs', j)); j.paidAt = m.at.slice(0, 10); }); save('money'); save('jobs'); return { message: 'ใช้ยอดจากธนาคารแทนแล้ว', undo };
      }
      if (!L.length) throw new Error('เลือกรอบที่ได้เงินก่อน');
      let day = a.paidAt ? dateOf(a.paidAt) : today();
      if (!told && !a.moneyId) {
        // Rounds that an earlier payment already holds need no new income.
        const held = L.filter((j) => { const was = keep('jobs', j), m = back(j, undo); if (m) { undo.rows.push(was); Object.assign(j, { paid: true, done: '1', paidAt: m.at.slice(0, 10), edited: true }); } return m; });
        if (held.length) { save('money'); save('jobs'); const more = L.filter((j) => !j.paid); if (!more.length) return { message: 'รับเงินแล้ว', undo }; const r = actions.lapPaid(Object.assign({}, a, { ids: more.map((j) => j.id) })); return { message: r.message, undo: { rows: undo.rows.concat(r.undo.rows), added: r.undo.added, meta: r.undo.meta } }; }
        askFirst(L, a, undo);
      }
      if (told || a.moneyId) {
        const m = told || find('money', a.moneyId); if (m.direction !== 'in' || (m.jobId && !told)) throw new Error('เงินก้อนนี้ใช้กับงานอื่นไปแล้ว');
        undo.rows.push(keep('money', Object.assign({}, m, told ? { jobId: '' } : {}))); Object.assign(m, { jobId: ids, category: 'ค่างาน', noMatch: false }); day = m.at.slice(0, 10);
      }
      else if (sum) byHand(L, sum, undo, day);
      const all = C.round(L.reduce((n, j) => n + j.amount, 0)), less = a.moneyId && C.round(L.reduce((n, j) => n + partOf(j), 0) + (L.length > 1 ? find('money', a.moneyId).amount : 0)), short = a.moneyId ? C.round(all - less) : 0, tax3 = a.moneyId && C.kept3(all, less), lack = !tax3 && short >= 1 ? C.round(L.reduce((n, j) => n + C.dueOf(j), 0) - less) : 0;
      // The payment did not cover them all: `rest` says that the difference came in another way.
      const more = a.rest && lack >= 1 ? byHand(L, lack, undo, a.paidAt ? dateOf(a.paidAt) : today()) : null;
      L.forEach((j) => { undo.rows.push(keep('jobs', j)); if (tax3) j.tax = true; Object.assign(j, { paid: true, done: '1', paidAt: day, edited: true }); });
      save('money'); save('jobs'); return { message: 'รับเงินแล้ว ' + baht(a.moneyId ? C.round(find('money', a.moneyId).amount + (more ? more.amount : 0)) : sum) + (lack >= 1 && !more ? ' น้อยกว่าราคา ' + baht(lack) : ''), undo };
    },
    /** What closing these jobs would ask: income that may be theirs. For a page that shows the choice at once. Changes nothing. */
    waiting: (a) => {
      const L = a.ids ? a.ids.map((id) => find('jobs', id)).filter((j) => !j.paid) : a.id && rows('jobs').some((j) => j.id === a.id) ? [Object.assign({}, find('jobs', a.id), pick(a, ['client']), a.amount === undefined ? {} : { amount: amountOf(a.amount, false) }, a.date ? { date: dateOf(a.date) } : {})] : [{ id: '', client: String(a.client || '').trim(), amount: amountOf(a.amount, false), date: dateOf(a.date) }];
      return { money: L.length ? offered(offers(L)) : [], left: C.round(L.reduce((n, j) => n + leftOf(j), 0)) };
    },
    moneyAdd: (a) => {
      const id = newId(a.id), old = rows('money').find((x) => x.id === id), date = dateOf(a.date), category = String(a.category || '').trim();
      if (a.direction !== 'in' && a.direction !== 'out') throw new Error('เลือกก่อนว่าเป็นรายจ่ายหรือรายรับ');
      if (!category) throw new Error('เลือกหมวดก่อน');
      const v = { direction: a.direction, amount: amountOf(a.amount, true), who: String(a.who || '').trim(), category };
      const at = old && old.at.slice(0, 10) === date ? old.at : date === today() ? stamp() : date + 'T12:00';
      if (!old) rows('money').push(Object.assign({ id, at, note: '', source: 'hand', jobId: '', noMatch: false, hidden: false, ref: '', seen: '', loose: false }, v)); else Object.assign(old, v, { at, hidden: false });
      save('money');
      const twice = rows('money').some((x) => x.id !== id && !x.hidden && (seenBy(x).length || x.source === 'job') && x.direction === v.direction && x.amount === v.amount && x.at.slice(0, 10) === date);
      return { message: twice ? 'บันทึกแล้ว วันนั้นมียอดเท่ากันอีกรายการ อาจซ้ำ' : 'บันทึกแล้ว', undo: { added: { money: [id] }, rows: hideInbox(a.inboxId) } };
    },
    jobSave: (a) => {
      const j = find('jobs', a.id), was = Object.assign({}, j), undo = { rows: [keep('jobs', j)] };
      if (a.title !== undefined) j.title = titleOf(a.title);
      if (a.amount !== undefined) j.amount = amountOf(a.amount, false);
      if (a.date !== undefined) j.date = dateOf(a.date);
      if (a.done !== undefined) j.done = doneOf(a.done, j.date); else if (j.done === 'no' && j.date >= today()) j.done = '';
      if (a.tax !== undefined) j.tax = !!a.tax;
      Object.assign(j, pick(a, ['client', 'note', 'kind']), { edited: true });
      if (a.paid !== undefined) j.paid = !!a.paid;
      if (!j.paid) j.paidAt = ''; else if (a.paidAt || !was.paid) j.paidAt = dateOf(a.paidAt || today());
      const income = settle(j, was, undo, a);
      save('jobs');
      if (a.paid && !j.paid) return { message: income.trim(), undo };
      return { message: (j.paid && !was.paid ? 'รับเงินแล้ว' : stateOf(was, today()) !== 'unpaid' && stateOf(j, today()) === 'unpaid' ? 'งานเสร็จแล้ว รอรับเงิน' : stateOf(was, today()) !== 'doing' && stateOf(j, today()) === 'doing' ? 'เริ่มงานแล้ว' : 'แก้ไขแล้ว') + income, undo };
    },
    moneySave: (a) => {
      const m = find('money', a.id), before = m.category, undo = { rows: [keep('money', m)] }, had = m.jobId ? partOf({ id: m.jobId }) : 0;
      let message = 'แก้ไขแล้ว';
      if (a.direction !== undefined && a.direction !== 'in' && a.direction !== 'out') throw new Error('เลือกก่อนว่าเป็นรายจ่ายหรือรายรับ');
      if (a.amount !== undefined) m.amount = amountOf(a.amount, true);
      if (a.date !== undefined) m.at = dateOf(a.date) + (m.at.slice(10) || 'T12:00');
      Object.assign(m, pick(a, ['note', 'category', 'direction', 'who']));
      const key = (m.who || m.note).trim();
      if (a.category && a.category !== before && key.length > 2) {
        const rules = meta('rules', {}); undo.meta = { rules: Object.assign({}, rules) }; rules[key] = a.category; setMeta('rules', rules);
        rows('money').filter((x) => x !== m && x.direction === m.direction && x.category !== a.category && (x.who || x.note).trim() === key).forEach((x) => { undo.rows.push(keep('money', x)); x.category = a.category; });
        message = 'แก้ไขแล้ว ครั้งต่อไปจะอยู่ในหมวด' + catName(a.category);
      }
      refit(m, had, undo); save('money');
      return { message, undo };
    },
    /** Everything paid to one name goes to one category, now and from now on. */
    sort: (a) => {
      const who = String(a.who || '').trim(), category = String(a.category || '').trim(); if (!who || !category) throw new Error('เลือกหมวดก่อน');
      const rules = meta('rules', {}), undo = { rows: [], meta: { rules: Object.assign({}, rules) } }; rules[who] = category; setMeta('rules', rules);
      const hit = rows('money').filter((x) => !x.hidden && x.direction === 'out' && !x.jobId && (x.who || x.note).trim() === who);
      const moved = hit.filter((x) => x.category !== category); moved.forEach((x) => { undo.rows.push(keep('money', x)); x.category = category; }); save('money');
      return { message: moved.length ? 'ย้าย ' + moved.length + ' รายการไปหมวด' + catName(category) + 'แล้ว' : 'จำไว้แล้ว', undo };
    },
    match: (a) => {
      const m = find('money', a.moneyId), undo = { rows: [keep('money', m)] };
      if (!a.jobId) { m.noMatch = true; save('money'); return { message: 'ข้ามรายการนี้แล้ว', undo }; }
      const j = find('jobs', a.jobId); undo.rows.push(keep('jobs', j));
      // Closed by hand in the meantime: the bank's row takes over from the one written then.
      rows('money').filter((x) => x !== m && x.jobId === j.id && x.source === 'job' && !seenBy(x).length && !x.hidden).forEach((x) => { undo.rows.push(keep('money', x)); x.hidden = true; });
      const closed = j.paid; if (m.jobId && m.jobId !== j.id) throw new Error('เงินก้อนนี้ใช้กับงานอื่นไปแล้ว');
      m.jobId = j.id; m.category = 'ค่างาน'; const sum = partOf(j), whole = closed || a.all || !j.amount || C.paidOff(j, sum);
      if (whole) { taxed(j, sum); j.paid = true; j.paidAt = m.at.slice(0, 10); j.done = '1'; }
      save('money'); save('jobs');
      return { message: !whole ? partSaid(j, m.amount).trim() : closed ? 'ใช้ยอดจากธนาคารแทนแล้ว' : 'รับเงินค่างาน ' + j.title + ' แล้ว', undo };
    },
    /** A part of a job's price: money on record (`moneyId`), or an amount that is on no record yet. The job is paid when nothing is missing any more. A name of its own, so that an older version refuses it instead of closing the job. */
    part: (a) => {
      const j = find('jobs', a.jobId); if (!j.amount) throw new Error('ใส่ราคางานก่อน');
      const sure = j.paid && a.moneyId && find('money', a.moneyId).jobId === j.id; if (sure) return { message: 'รับเงินครบแล้ว' };
      const tried = a.moneyId ? null : triedOf(j.id); if (j.paid && tried) return { message: 'รับเงินครบแล้ว' };
      if (j.paid) throw new Error('งานนี้รับเงินครบแล้ว');
      if (a.moneyId) return actions.match({ moneyId: a.moneyId, jobId: j.id, all: a.all });
      const amount = amountOf(a.amount, true), date = a.date ? dateOf(a.date) : today(), undo = { rows: [keep('jobs', j)], added: {} }; if (date > today()) throw new Error('วันที่ไม่ถูกต้อง');
      const m = tried || { id: uid(), at: date + (date === today() ? stamp().slice(10) : 'T12:00'), direction: 'in', amount, who: j.client, note: j.title, category: 'ค่างาน', source: 'hand', jobId: j.id, noMatch: false, hidden: false, ref: '', seen: '', loose: false };
      if (!tried) rows('money').push(m); undo.added.money = [m.id]; const sum = partOf(j), whole = a.all || C.paidOff(j, sum);
      if (whole) { taxed(j, sum); Object.assign(j, { paid: true, done: '1', paidAt: date }); }
      save('money'); save('jobs'); return { message: whole ? 'รับเงินครบแล้ว' : partSaid(j, amount).trim(), undo };
    },
    /** "Bought as planned" for one month. The tap says it happened; price and units are worked out from that day. */
    /** One month gets the larger budget, or the usual one again. */
    planBig: (a) => {
      const month = monthOf(a.month), was = meta('plan', null); if (!was || !(was.more > was.budget)) throw new Error('ใส่งบเดือนที่รายได้ดีในแผนก่อน');
      const big = (was.big || []).filter((m) => m !== month).concat(a.on ? month : []).sort().slice(-24); setMeta('plan', Object.assign({}, was, { big }));
      return { message: 'งบเดือน' + monthText(month) + ' ' + baht(a.on ? was.more : was.budget), undo: { meta: { plan: was } } };
    },
    planBuy: (a) => {
      const day = today(), p = plan(), month = monthOf(a.month), due = C.dueDay(p, month), at = a.date ? dateOf(a.date) : due, skips = meta('skips', []);
      if (due > day || at > day) throw new Error('ยังไม่ถึงวันซื้อของเดือนนี้');
      if (Math.abs(C.daysBetween(due, at)) > 10) throw new Error('วันซื้อห่างจากแผนเกิน 10 วัน');
      const picked = (a.rows || []).map((r) => ({ symbol: String(r.symbol), thb: amountOf(r.amount, false) })).filter((r) => r.thb > 0);
      if (!picked.length) throw new Error('ใส่จำนวนเงินอย่างน้อย 1 ตัว');
      if (picked.some((r) => !(p.targets[r.symbol] > 0))) throw new Error('มีตัวที่ไม่อยู่ในแผน');
      const map = C.roundMap(p, rows('trades')), buys = rows('trades').filter((t) => map.get(t) === month), undo = { rows: [] };
      if (buys.some((t) => t.source !== 'plan')) throw new Error(monthText(month) + 'มีรายการซื้ออยู่แล้ว');
      // The same month again must not buy twice: the latest amounts win.
      if (buys.length) cache.trades = rows('trades').filter((t) => buys.indexOf(t) < 0);
      const added = picked.map((r) => Object.assign({ id: uid(), symbol: r.symbol, action: 'buy', qty: 0, price: 0, thb: r.thb, ccy: C.assetInfo(r.symbol).kind === 'us' ? 'USD' : 'THB', status: 'done', source: 'plan', round: month }, C.pricePlan({ at, symbol: r.symbol, thb: r.thb }, priceTable(), meta('splits', {}))));
      added.forEach((t) => rows('trades').push(t));
      save('trades');
      undo.added = { trades: added.map((t) => t.id) };
      if (skips.indexOf(month) >= 0) { undo.meta = { skips }; setMeta('skips', skips.filter((m) => m !== month)); }
      return { message: 'บันทึกแล้ว เป็นยอดประมาณ', undo, job: added.some((t) => !t.price) ? { prices: wantPrices() } : null };
    },
    planSkip: (a) => {
      const month = monthOf(a.month), was = meta('skips', []);
      setMeta('skips', was.filter((m) => m !== month).concat(month));
      return { message: 'บันทึกแล้วว่า' + monthText(month) + 'ไม่ได้ซื้อ', undo: { meta: { skips: was } } };
    },
    /** Undo. Takes hidden ids, or the `undo` object that came back with a change: earlier rows, added ids, earlier settings. */
    restore: (a) => {
      const touched = {}, allow = (t) => { if (['jobs', 'money', 'inbox', 'trades', 'projects'].indexOf(t) < 0) throw new Error('เลิกทำรายการนี้ไม่ได้'); touched[t] = 1; return t; };
      (a.ids || []).forEach((id) => { const r = rows(allow(a.table)).find((x) => x.id === id); if (r) r.hidden = false; });
      Object.keys(a.added || {}).forEach((t) => {
        if (allow(t) === 'trades') cache.trades = rows(t).filter((r) => a.added[t].indexOf(r.id) < 0); else rows(t).forEach((r) => {
          if (a.added[t].indexOf(r.id) < 0) return;
          // The bank has confirmed this money since: it stays, without the job.
          if (t === 'money' && seenBy(r).length) { r.jobId = ''; kept.push(r.id); } else r.hidden = true;
        });
      });
      // A row that was changed twice is in the list twice; the first is how it was.
      (a.rows || []).filter((x, i, l) => l.findIndex((y) => y.table === x.table && y.row.id === x.row.id) === i).forEach((x) => {
        const t = allow(x.table), old = rows(t).find((r) => r.id === x.row.id), cols = Object.keys(TABLES[t]).filter((k) => x.row[k] !== undefined && !(old && t === 'inbox' && k === 'text'));
        // An answered text may have left for newer ones meanwhile; it comes back from the undo itself.
        if (!old && t !== 'trades' && t !== 'inbox') throw new Error('รายการนี้ถูกลบไปแล้ว');
        const r = old || {}; cols.forEach((k) => { r[k] = x.row[k]; });
        if (!old) { if (t === 'inbox') rows(t).unshift(r); else rows(t).push(r); }
      });
      Object.keys(touched).forEach(save);
      // What was undone may be sent again on purpose.
      if (rows('log').length) { cache.log = []; save('log'); }
      ['rules', 'skips', 'plan', 'settings', 'notFor', 'shut'].forEach((k) => { if (a.meta && a.meta[k] !== undefined) setMeta(k, a.meta[k]); });
      return { message: 'เลิกทำแล้ว' };
    },
    remove: (a) => {
      if (['trades', 'money', 'jobs', 'inbox', 'projects'].indexOf(a.table) < 0) throw new Error('ลบรายการนี้ไม่ได้');
      const undo = { rows: [] }, hit = rows(a.table).filter((r) => a.ids.indexOf(r.id) >= 0 && !r.hidden);
      // A fund switch is two rows; half of one would invent money.
      if (a.table === 'trades') hit.filter((r) => /^switch/.test(r.action)).forEach((r) => rows('trades').forEach((x) => { if (/^switch/.test(x.action) && x.at === r.at && hit.indexOf(x) < 0) hit.push(x); }));
      hit.forEach((r) => undo.rows.push(keep(a.table, r)));
      // A project leaves with its rounds, and their income with them. Jobs that were there before it stay.
      if (a.table === 'projects') { hit.forEach((p) => joinIn(p.id, [], rows('jobs').filter((j) => j.proj === p.id && j.own).map((j) => j.id), undo)); rows('jobs').filter((j) => !j.hidden && hit.some((p) => p.id === j.proj)).forEach((j) => { undo.rows.push(keep('jobs', j)); j.hidden = true; settle(j, j, undo); }); save('jobs'); }
      // Hidden, not erased: a synced event does not come straight back. Only trades leave for good.
      if (a.table === 'trades') cache.trades = rows('trades').filter((r) => hit.indexOf(r) < 0); else hit.forEach((r) => { const had = a.table === 'money' && r.jobId ? partOf({ id: r.jobId }) : 0; r.hidden = true; if (a.table === 'money') refit(r, had, undo); if (a.table === 'jobs') settle(r, r, undo); });
      save(a.table); return { message: a.table === 'inbox' ? 'ลบแล้ว' : 'ลบแล้ว', undo };
    },
    settingsSave: (a) => {
      const was = meta('settings', {}), now = Object.assign({}, was), undo = { meta: { settings: was } };
      if (a.plan) { const p = planOf(a.plan); undo.meta.plan = meta('plan', null); setMeta('plan', p); }
      if (a.ownName !== undefined) now.ownName = String(a.ownName || '').trim().slice(0, 60);
      if (a.remind !== undefined) now.remind = !!a.remind;
      setMeta('settings', now); return { message: a.plan ? 'บันทึกแล้ว' : 'บันทึกแล้ว', undo };
    },
    planSave: (a) => { const p = planOf(a), was = meta('plan', null); setMeta('plan', p); return { message: 'บันทึกแผนแล้ว', undo: { meta: { plan: was } } }; }
  };

  /** A repeat of the same request, sent because the first answer got lost, gets the first answer. Changed values replace the first try. */
  function once(req, act) {
    const rid = String(req.rid || (/^(job|money)Add$/.test(req.action) && req.id) || ''); if (!rid) return act(req) || {};
    // How the answer is wanted, and how often it was tried, do not make it another request.
    const said = Object.assign({}, req); ['token', 'rid', 'quiet', 'want', 'since', 'n'].forEach((k) => delete said[k]);
    const body = req.action + print(JSON.stringify(said)), old = rows('log').find((x) => x.rid === rid);
    if (old && old.body === body) return JSON.parse(old.reply);
    let sent = req; cur = rid; made = 0;
    // Rounds of this very request without an answer on record: the first try stopped halfway. They go, and are added again. (Money of a first try is found and used again: `triedOf`.)
    if (!old && req.action === 'lapAdd') { const l = rows('jobs').filter((x) => String(x.id).indexOf(rid + '-') !== 0); if (l.length !== rows('jobs').length) { cache.jobs = l; save('jobs'); } }
    if (old) { const u = JSON.parse(old.reply).undo; cache.log = rows('log').filter((x) => x !== old); save('log'); if (u) actions.restore(u); }
    // The bank has meanwhile confirmed the income of the first try: it is still this job's.
    if (kept.length && /^job/.test(req.action) && req.moneyId === undefined) sent = Object.assign({}, req, { moneyId: kept[0], all: true });
    const out = act(sent) || {}, reply = Object.assign({}, out); delete reply.job;
    let text = JSON.stringify(reply);
    // A sheet cell holds 50,000 characters.
    if (text.length > 45000) { delete reply.undo; text = JSON.stringify(reply); }
    rows('log').push({ rid, body, reply: text }); cache.log = cache.log.slice(-30); save('log');
    return out;
  }
  const view = (req) => (req.want === 'raw' ? { raw: tables() } : { state: snapshot() });
  const print = (t) => { let h = 5381; for (let i = 0; i < t.length; i++) h = (h * 33 + t.charCodeAt(i)) % 4294967296; return ':' + t.length + ':' + h; };

  /** One copy of the whole sheet a month, the last six kept. */
  function backup() {
    const month = today().slice(0, 7), b = meta('backup', null); if (!io.backup || (b && b.month === month)) return;
    const name = 'DooTang สำรอง ' + month; setMeta('backup', { month, name, at: new Date(io.now()).toISOString(), url: io.backup(name, 6) });
  }

  return {
    backup,
    /** Something that failed outside of a request, shown with the troubles of the last update. */
    trouble: (symbol, why) => { const r = meta('refresh', { at: '', errors: [] }); setMeta('refresh', Object.assign({}, r, { errors: r.errors.filter((e) => e.symbol !== symbol).concat({ symbol, why }) })); },
    /** Once for each new version of the pasted file: purchases it knows and the sheet does not, and rows that an older version sorted badly. */
    catchUp: (s) => {
      // A copy first, as it was before this version touched anything. When that fails the timer tries again.
      if (meta('tidied', '') !== VERSION && rows('trades').length) try { backup(); } catch (e) { /* see above */ }
      if (meta('tidied', '') !== VERSION) together(() => {
        // Texts that an older version kept although they tell of no payment.
        shown('inbox').filter((x) => x.source === 'mail' && NOTICE.test(x.text.split('\n')[0])).forEach((x) => { x.hidden = true; save('inbox'); });
        // The time of a delivery is new here. Pictures that came before count from today, so that it is noticed when none come any more.
        if (!meta('heard', {}).photos && (rows('money').some((m) => m.source === 'slip') || rows('trades').some((t) => t.source === 'dime'))) hear('photos');
        setMeta('tidied', VERSION);
      });
      // Budgets the owner gave outside of the app: set once each, and the owner's to change after that. The day and the shares stay.
      const r = s && s.rule, p0 = r && meta('ruled', '') !== r.id && plan();
      if (p0 && p0.budget > 0 && !lost('trades', 'id').length) together(() => { setMeta('plan', { budget: r.budget, day: p0.day, targets: p0.targets, more: r.more, big: p0.big || [] }); setMeta('ruled', r.id); });
      if (!s || !s.v || meta('caught', 0) === s.v || lost('trades', 'id').length) return;
      together(() => {
        const used = [], have = rows('trades').slice();
        (s.trades || []).forEach((t) => { const same = have.find((x) => used.indexOf(x) < 0 && C.likeOrder(x, t)); if (same) { used.push(same); return; } rows('trades').push(Object.assign({ round: '' }, t)); save('trades'); });
        // Shares the owner decided on; the monthly amount and the day stay as they are.
        const p = plan(); if (s.targets && p && p.budget > 0) setMeta('plan', Object.assign({ budget: p.budget, day: p.day, targets: s.targets }, p.more ? { more: p.more, big: p.big } : {}));
        const rules = meta('rules', {});
        rows('money').filter((m) => m.direction === 'out' && m.category === 'อื่นๆ' && seenBy(m).length && !rules[(m.who || m.note).trim()]).forEach((m) => { const c = categoryOf(m); if (c !== m.category) { m.category = c; save('money'); } });
        shown('inbox').filter((x) => (x.source === 'slip' && !BANKISH.test(x.text)) || (x.source === 'mail' && NOTICE.test(x.text.split('\n')[0]))).forEach((x) => { x.hidden = true; save('inbox'); });
        setMeta('caught', s.v);
      });
    },
    seed: (s) => { if (rows('trades').length || lost('trades', 'id').length) return; cache.trades = s.trades.map((t) => ({ id: t.id, at: t.at, symbol: t.symbol, action: t.action, qty: t.qty, price: t.price, thb: t.thb, ccy: t.ccy, status: t.status, source: t.source })); save('trades'); },
    /** The part of a request that needs only the rows. `job` in the answer is what still has to come from outside; see `serve`. */
    handle: (req) => {
      if (!Object.prototype.hasOwnProperty.call(actions, req.action)) throw new Error('ไม่รู้จักคำสั่งนี้');
      let extra;
      // Nothing of the unfinished change is stored; the answer asks the question instead.
      // The time the owner tapped, when the request had to wait for a connection.
      const t = Number(req.t), real = new Date(io.now()).getTime(); clock = t > real - 30 * 864e5 && t < real + 3e5 ? t : 0;
      try { extra = together(() => once(req, actions[req.action])); } catch (e) { if (e !== ASK) throw e; Object.keys(cache).forEach((t) => delete cache[t]); extra = { ask: true, money: ASK.money }; }
      clock = 0; cur = '';
      return Object.assign({ ok: true }, extra, req.quiet || req.action === 'refresh' || req.action === 'month' ? {} : view(req));
    },
    finish: (req, first, net) => { const tell = []; apply(net, req.action === 'refresh' && req.only !== 'prices', tell, req.action === 'refresh' ? req.only : 'prices'); return Object.assign({}, first, { tell }, req.quiet ? {} : view(req)); },
    /** Reminders that could not be created are due again. */
    unsent: (list) => {
      list.forEach((x) => { if (x.mark === 'dca') setMeta('reminded', ''); else { const j = rows('jobs').find((r) => r.id === x.mark); if (j) { j.nudged = false; save('jobs'); } } });
      const r = meta('refresh', { at: new Date(io.now()).toISOString(), errors: [] }); setMeta('refresh', { at: r.at, mailAt: r.mailAt, errors: r.errors.concat(list.slice(0, 1).map((x) => ({ symbol: x.mark === 'dca' ? 'เตือน DCA' : 'เตือนทวงเงิน', why: x.why }))) });
    }
  };
}
if (typeof module !== 'undefined') module.exports = { VERSION, Service, Outside, serve, checkHeadings, readSheet, writeSheet, TABLES };

return { Service, VERSION };
})();
