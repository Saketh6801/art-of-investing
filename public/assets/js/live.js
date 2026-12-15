// Live prices from the site's price Worker (Yahoo Finance data for NSE and US stocks).
// The Price column in the sheet stays as the fallback when the live feed can't be reached.
import { CONFIG } from "./config.js";
import { cleanSymbol } from "./data.js";

export async function fetchLive(market, symbols, { fx = false } = {}) {
  const base = String(CONFIG.livePrices || "").trim();
  const syms = [...new Set(symbols.map(cleanSymbol).filter((s) => /^[A-Z0-9&.\-]{1,20}$/.test(s)))].slice(0, 30);
  if (!base || (!syms.length && !fx)) return null;
  const u = new URL(base);
  if (syms.length) u.searchParams.set("symbols", syms.join(","));
  u.searchParams.set("market", market === "us" ? "us" : "in");
  if (fx) u.searchParams.set("fx", "USDINR");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(u.toString(), { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (e) {
    console.warn("[Art of Investing] live prices:", e.message || e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Put live prices into the price rows (adds a row for any traded symbol the sheet lacks). Returns how many were set. */
export function applyLive(priceRows, tradeRows, live) {
  if (!live || !live.prices) return 0;
  let n = 0;
  const seen = new Set();
  for (const r of priceRows) {
    const s = cleanSymbol(r.symbol);
    seen.add(s);
    const p = live.prices[s];
    if (typeof p === "number" && Number.isFinite(p) && p > 0) { r.price = String(p); n++; }
  }
  for (const t of tradeRows) {
    const s = cleanSymbol(t.symbol);
    if (!s || seen.has(s)) continue;
    seen.add(s);
    const p = live.prices[s];
    if (typeof p === "number" && Number.isFinite(p) && p > 0) { priceRows.push({ symbol: s, name: "", sector: "", price: String(p) }); n++; }
  }
  return n;
}

export const symbolsOf = (priceRows, tradeRows) => [...priceRows, ...tradeRows].map((r) => r.symbol);

/** NSE / US regular session, in the viewer's clock converted to the exchange's time zone. */
export function marketOpen(market, now = new Date()) {
  const tz = market === "us" ? "America/New_York" : "Asia/Kolkata";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(now).map((p) => [p.type, p.value]));
  if (parts.weekday === "Sat" || parts.weekday === "Sun") return false;
  const mins = Number(parts.hour) * 60 + Number(parts.minute);
  return market === "us" ? mins >= 570 && mins <= 960 : mins >= 555 && mins <= 930;
}

export function liveLine(market, live) {
  if (!live) return "";
  const at = new Date(live.asOf || live.fetchedAt);
  const tz = market === "us" ? "America/New_York" : "Asia/Kolkata";
  const time = at.toLocaleString(market === "us" ? "en-US" : "en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit", weekday: "short" });
  const ex = market === "us" ? "US" : "NSE";
  return marketOpen(market)
    ? `Live ${ex} prices, last trade ${time}. Updates every minute while the market is open.`
    : `${ex} is closed. Showing the last price, ${time}.`;
}
