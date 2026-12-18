// Compare the portfolio with its market index: the same rupees (or dollars), on the same days, put into the index.
import { CONFIG } from "./config.js";
import { portfolioCAGR } from "./data.js";

// The first index in each list is the default; more than one shows a picker on that tab.
export const BENCHES = {
  in: [{ id: "NIFTY500", name: "Nifty 500" }, { id: "NIFTY50", name: "Nifty 50" }],
  us: [{ id: "SP500", name: "S&P 500" }, { id: "QQQ", name: "QQQ (Nasdaq-100)" }],
  // Total: India money in the Nifty 500, US money in the S&P 500 (see blendLevels).
  all: [{ id: "BLEND", name: "Nifty 500 + S&P 500" }],
};
export const BENCH = { in: BENCHES.in[0], us: BENCHES.us[0] };
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export async function fetchIndexSeries(market, from, id) {
  const b = (BENCHES[market] || []).find((x) => x.id === id) || BENCH[market], base = String(CONFIG.livePrices || "").trim();
  if (!b || !base || !from) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch(`${base}/?series=${b.id}&from=${ymd(from)}`, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    return j.series && j.series.length > 1 ? j : null;
  } catch (e) { console.warn("[Art of Investing] index:", e.message || e); return null; }
  finally { clearTimeout(timer); }
}

/** Daily closes for the portfolio's own symbols, from the first buy: {SYM: [[YYYY-MM-DD, close]]}. */
export async function fetchCloses(market, from, symbols) {
  const base = String(CONFIG.livePrices || "").trim();
  if (!base || !from || !symbols.length) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(`${base}/?closes=${encodeURIComponent(symbols.slice(0, 30).join(","))}&market=${market === "us" ? "us" : "in"}&from=${ymd(from)}`, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    return j.closes && Object.keys(j.closes).length ? j.closes : null;
  } catch (e) { console.warn("[Art of Investing] closes:", e.message || e); return null; }
  finally { clearTimeout(timer); }
}

/**
 * My portfolio as growth of 100 on the given dates (time-weighted: each day's gain is chained,
 * so money added or taken out doesn't move the line). Starts at 100 on the first date.
 * A day with no close for a stock uses its last close, or its last trade price.
 */
export function growthOf100(trades, closes, dates) {
  const at = (s, d, fallback) => { let c = null; for (const [sd, v] of closes[s] || []) { if (sd <= d) c = v; else break; } return c ?? fallback; };
  const qty = new Map(), lastPx = new Map();
  let ti = 0, idx = 100, prevV = null;
  return dates.map((d) => {
    let flow = 0;
    while (ti < trades.length && ymd(trades[ti].date) <= d) {
      const t = trades[ti++], sign = t.type === "BUY" ? 1 : -1;
      qty.set(t.symbol, Math.max(0, (qty.get(t.symbol) || 0) + sign * t.qty));
      lastPx.set(t.symbol, t.price);
      flow += t.type === "BUY" ? t.qty * t.price + (t.fees || 0) : -(t.qty * t.price - (t.fees || 0));
    }
    let v = 0;
    for (const [s, q] of qty) if (q > 1e-9) v += q * at(s, d, lastPx.get(s));
    if (prevV === null) { prevV = v; return 100; }
    if (prevV > 0) idx *= (v - flow) / prevV;
    prevV = v;
    return idx;
  });
}

/** trades: [{date, type, qty, price, fees}] sorted by date. series: [[YYYY-MM-DD, close]] sorted. */
export function compareWithIndex(trades, totals, series) {
  if (!trades.length || !series?.length) return null;
  const closeOn = (d) => { const k = ymd(d); let c = series[0][1]; for (const [sd, v] of series) { if (sd <= k) c = v; else break; } return c; };
  let units = 0, proceeds = 0, bought = 0;
  for (const t of trades) {
    const c = closeOn(t.date);
    if (t.type === "BUY") { const amt = t.qty * t.price + (t.fees || 0); units += amt / c; bought += amt; }
    else { const amt = t.qty * t.price - (t.fees || 0); units -= amt / c; proceeds += amt; }
  }
  const last = series[series.length - 1];
  const idxValue = units * last[1];
  const start = trades[0].date;
  const mineGain = totals.overall;
  const idxGain = idxValue + proceeds - bought;
  return {
    start, asOf: last[0], bought,
    mine: { value: totals.value, gain: mineGain, pct: bought ? (mineGain / bought) * 100 : null, xirr: portfolioCAGR(trades, totals.value) },
    idx: { value: idxValue, gain: idxGain, pct: bought ? (idxGain / bought) * 100 : null, xirr: portfolioCAGR(trades, idxValue) },
    raw: (last[1] / closeOn(start) - 1) * 100,
    points: series.filter(([d]) => d >= ymd(start)).map(([d, v]) => ({ date: new Date(`${d}T00:00:00`), idx: (100 * v) / closeOn(start) })),
  };
}

/**
 * Backtest for the time before my first buy: today's holdings, held at today's quantities,
 * as growth of 100 on the given dates. Each day chains the gain of the stocks that have a close
 * on both days, so a stock listed later simply joins when it starts trading.
 * Returns null when no holding has any close in the window.
 */
export function backtestOf100(qty, closes, dates) {
  const maps = [...qty].filter(([s, q]) => q > 1e-9 && closes[s]?.length).map(([s, q]) => [q, new Map(closes[s])]);
  if (!maps.length || !dates.length) return null;
  const last = maps.map(() => null);
  let idx = 100, any = false;
  const out = dates.map((d) => {
    let num = 0, den = 0;
    maps.forEach(([q, m], i) => {
      const c = m.get(d);
      if (c == null) return;
      if (last[i] != null) { num += q * c; den += q * last[i]; }
      last[i] = c; any = true;
    });
    if (den > 0) idx *= num / den;
    return idx;
  });
  return any ? out : null;
}

/** Value of the holdings at the end of each date (after that day's trades). Missing closes carry the last close or trade price. */
export function marketValues(trades, closes, dates) {
  const at = (s, d, fallback) => { let c = null; for (const [sd, v] of closes[s] || []) { if (sd <= d) c = v; else break; } return c ?? fallback; };
  const qty = new Map(), lastPx = new Map();
  let ti = 0;
  return dates.map((d) => {
    while (ti < trades.length && ymd(trades[ti].date) <= d) {
      const t = trades[ti++];
      qty.set(t.symbol, Math.max(0, (qty.get(t.symbol) || 0) + (t.type === "BUY" ? 1 : -1) * t.qty));
      lastPx.set(t.symbol, t.price);
    }
    let v = 0;
    for (const [s, q] of qty) if (q > 1e-9) v += q * at(s, d, lastPx.get(s));
    return v;
  });
}

/**
 * A blended index on the given dates, starting at 100: each day it moves with index A and index B
 * in the split given by wB(i) (the weight of B for the move into dates[i]). Closes carry forward,
 * so a holiday in one market is a flat day for that index.
 */
export function blendLevels(dates, a, b, wB) {
  const carry = (s) => { const m = new Map(s); let last = null; return dates.map((d) => { if (m.has(d)) last = m.get(d); return last; }); };
  const A = carry(a), B = carry(b);
  let lvl = 100;
  return dates.map((d, i) => {
    if (i > 0) {
      const ra = A[i - 1] && A[i] ? A[i] / A[i - 1] - 1 : 0, rb = B[i - 1] && B[i] ? B[i] / B[i - 1] - 1 : 0, w = wB(i);
      lvl *= 1 + (1 - w) * ra + w * rb;
    }
    return [d, lvl];
  });
}
