// Compare the portfolio with its market index: the same rupees (or dollars), on the same days, put into the index.
import { CONFIG } from "./config.js";
import { portfolioCAGR } from "./data.js";

export const BENCH = { in: { id: "NIFTY50", name: "Nifty 50" }, us: { id: "SP500", name: "S&P 500" } };
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export async function fetchIndexSeries(market, from) {
  const b = BENCH[market], base = String(CONFIG.livePrices || "").trim();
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
