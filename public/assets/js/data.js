// Data layer: CSV parsing, value cleanup and FIFO portfolio maths.
// Pure functions only (no DOM), so they can be unit-tested in Node.

/* ---------------- CSV ---------------- */

/** RFC 4180 CSV parser: handles quotes, escaped quotes and newlines in cells. */
export function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  const s = String(text ?? "").replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') { cell += '"'; i++; }
        else inQuotes = false;
      } else cell += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((v) => String(v).trim() !== ""));
}

const normKey = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Turn CSV rows into objects keyed by canonical field names.
 * `fields` maps canonical name -> list of accepted header spellings.
 * Column order in the sheet does not matter; extra columns are ignored.
 */
export function rowsToObjects(rows, fields) {
  if (!rows.length) return [];
  const header = rows[0].map(normKey);
  const index = {};
  for (const [name, aliases] of Object.entries(fields)) {
    const wanted = [name, ...aliases].map(normKey);
    index[name] = header.findIndex((h) => wanted.includes(h));
  }
  return rows.slice(1).map((r, i) => {
    const o = { _row: i + 2 }; // sheet row number, for data notes
    for (const [name, col] of Object.entries(index)) o[name] = col >= 0 ? (r[col] ?? "").trim() : "";
    return o;
  });
}

export const SCHEMAS = {
  trades: {
    date: ["tradedate"], symbol: ["ticker", "stock"], type: ["side", "action", "buysell"],
    qty: ["quantity", "shares", "units"], price: ["rate", "tradeprice"], fees: ["charges", "brokerage", "fee"],
    tranche: ["stage", "stagedbuy"], notes: ["note", "comment", "reason"],
  },
  prices: { symbol: ["ticker", "stock"], name: ["company", "companyname"], sector: ["industry"], price: ["ltp", "currentprice", "cmp", "lastprice"] },
  reviews: { date: [], title: [], summary: ["notes", "description"], youtube: ["video", "youtubeurl", "youtubelink"], substack: ["post", "article", "substackurl", "substacklink"] },
  research: { date: [], symbol: ["ticker", "stock"], title: [], summary: ["thesis", "notes", "description"], status: [], youtube: ["video", "youtubeurl", "youtubelink"], substack: ["post", "article", "substackurl", "substacklink"], report: ["pdf", "reporturl", "reportlink"] },
  history: { date: ["reviewdate"], invested: ["totalinvested", "investedvalue"], value: ["currentvalue", "portfoliovalue", "marketvalue"], note: ["notes", "comment"] },
};

/* ---------------- Value cleanup ---------------- */

/**
 * Parse a number as Google Sheets may publish it: "₹1,23,456.50", "1,234", "-12.5%",
 * "(250)", "Rs. 99". Returns null for blanks and sheet errors (#N/A, Loading..., #REF!...).
 */
export function toNumber(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = String(v).trim();
  if (!s || s.startsWith("#") || /^loading/i.test(s) || /^(n\/?a|na|-|—|–)$/i.test(s)) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/₹|\$|rs\.?|inr|usd|,|\s|%/gi, "");
  if (s.startsWith("-")) { neg = !neg; s = s.slice(1); }
  if (!/^\d*\.?\d+(e[+-]?\d+)?$/i.test(s)) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/**
 * Parse a date. Accepts 2026-12-01, 01/12/2026 or 01-12-2026 (day first, as in an
 * India-locale sheet), 1 Dec 2026, Dec 1, 2026. Returns a Date at local midnight or null.
 */
export function toDate(v) {
  if (!v) return null;
  const s = String(v).trim();
  let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return mk(+m[1], +m[2] - 1, +m[3]);
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/))) {
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    return mk(y, +m[2] - 1, +m[1]);
  }
  if ((m = s.match(/^(\d{1,2})[\s-]([a-z]{3})[a-z]*[\s-,]+(\d{4})$/i)) && MONTHS[m[2].toLowerCase()] !== undefined)
    return mk(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  if ((m = s.match(/^([a-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})$/i)) && MONTHS[m[1].toLowerCase()] !== undefined)
    return mk(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
  return null;
}
function mk(y, mo, d) {
  const dt = new Date(y, mo, d);
  return dt.getFullYear() === y && dt.getMonth() === mo && dt.getDate() === d ? dt : null;
}

export const cleanSymbol = (s) => String(s || "").trim().toUpperCase().replace(/^(NSE|BSE):/, "");

function tradeType(t) {
  const s = String(t || "").trim().toUpperCase();
  if (["BUY", "B", "PURCHASE"].includes(s)) return "BUY";
  if (["SELL", "S", "SALE"].includes(s)) return "SELL";
  if (["DIV", "DIVIDEND"].includes(s)) return "DIV";
  return null;
}

/* ---------------- Portfolio (FIFO) ---------------- */

/**
 * Build the portfolio from raw trade and price rows.
 * - Buy fees are added to the lot's cost; sell fees reduce sale proceeds.
 * - Sells consume the oldest lots first (FIFO), like Indian broker tax statements.
 * - A missing or error price (#N/A, Loading...) never breaks the maths: that holding
 *   is valued at its cost and flagged, so totals stay real numbers.
 */
export function buildPortfolio(tradeRows, priceRows) {
  const notes = [];
  const meta = new Map();
  for (const p of priceRows) {
    const sym = cleanSymbol(p.symbol);
    if (!sym) continue;
    meta.set(sym, { name: p.name || "", sector: p.sector || "", price: toNumber(p.price) });
  }

  const trades = [];
  const dividends = [];
  tradeRows.forEach((r, i) => {
    const date = toDate(r.date);
    const symbol = cleanSymbol(r.symbol);
    const type = tradeType(r.type);
    const qty = toNumber(r.qty);
    const price = toNumber(r.price);
    const fees = toNumber(r.fees) ?? 0;
    if (!symbol && !r.date && !r.qty) return; // blank row
    const problems = [];
    if (!date) problems.push("date");
    if (!symbol) problems.push("symbol");
    if (!type) problems.push("type (BUY, SELL or DIV)");
    if (!(qty > 0)) problems.push("qty");
    if (!(price >= 0) || price === null) problems.push("price");
    if (problems.length) { notes.push(`Trades row ${r._row}: skipped, check ${problems.join(", ")}.`); return; }
    const row = { date, symbol, type, qty, price, fees, tranche: r.tranche || "", notes: r.notes || "", _i: i, _row: r._row };
    // A dividend is cash in: Qty x Price is the amount (log it as Qty 1, Price = amount). It never changes holdings.
    if (type === "DIV") { row.amount = qty * price - fees; dividends.push(row); return; }
    trades.push(row);
  });
  dividends.sort((a, b) => a.date - b.date || a._i - b._i);
  const dividendTotal = dividends.reduce((s, d) => s + d.amount, 0);
  trades.sort((a, b) => a.date - b.date || a._i - b._i);

  const lots = new Map(); // symbol -> [{qty, unitCost, date}]
  const realized = [];
  const firstBuy = new Map();
  let grossBought = 0;

  for (const t of trades) {
    if (!lots.has(t.symbol)) lots.set(t.symbol, []);
    const queue = lots.get(t.symbol);
    if (t.type === "BUY") {
      const cost = t.qty * t.price + t.fees;
      grossBought += cost;
      queue.push({ qty: t.qty, unitCost: cost / t.qty, date: t.date });
      if (!firstBuy.has(t.symbol)) firstBuy.set(t.symbol, t.date);
      t.realized = null;
    } else {
      const held = queue.reduce((s, l) => s + l.qty, 0);
      let toSell = t.qty;
      if (toSell > held + 1e-9) {
        notes.push(`Trades row ${t._row}: sells ${fmtQty(t.qty)} ${t.symbol} but only ${fmtQty(held)} were held; counted ${fmtQty(held)}.`);
        toSell = held;
      }
      if (toSell <= 1e-9) { t.realized = null; continue; }
      let cost = 0;
      let firstLotDate = null;
      while (toSell > 1e-9 && queue.length) {
        const lot = queue[0];
        const take = Math.min(lot.qty, toSell);
        if (!firstLotDate) firstLotDate = lot.date;
        cost += take * lot.unitCost;
        lot.qty -= take;
        toSell -= take;
        if (lot.qty <= 1e-9) queue.shift();
      }
      const soldQty = Math.min(t.qty, held);
      const feeShare = t.fees * (soldQty / t.qty);
      const proceeds = soldQty * t.price - feeShare;
      const pnl = proceeds - cost;
      t.realized = pnl;
      realized.push({ date: t.date, symbol: t.symbol, qty: soldQty, price: t.price, proceeds, cost, pnl, pnlPct: cost > 0 ? (pnl / cost) * 100 : null, since: firstLotDate });
    }
  }

  const holdings = [];
  for (const [symbol, queue] of lots) {
    const qty = queue.reduce((s, l) => s + l.qty, 0);
    if (qty <= 1e-9) continue;
    const invested = queue.reduce((s, l) => s + l.qty * l.unitCost, 0);
    const m = meta.get(symbol) || {};
    const price = m.price ?? null;
    const priceOk = price !== null && price > 0;
    const value = priceOk ? qty * price : invested;
    const pnl = priceOk ? value - invested : null;
    holdings.push({
      symbol, name: m.name || symbol, sector: m.sector || "Other", qty, invested, avgCost: invested / qty,
      price: priceOk ? price : null, priceOk, value, pnl, pnlPct: pnl !== null && invested > 0 ? (pnl / invested) * 100 : null,
      since: firstBuy.get(symbol) || null,
    });
  }
  const missing = holdings.filter((h) => !h.priceOk);
  if (missing.length) notes.push(`Live price unavailable for ${missing.map((h) => h.symbol).join(", ")}; valued at cost for now.`);

  const invested = sum(holdings, "invested");
  const value = sum(holdings, "value");
  holdings.forEach((h) => (h.weight = value > 0 ? (h.value / value) * 100 : 0));
  holdings.sort((a, b) => b.value - a.value);

  const pricedCount = holdings.filter((h) => h.priceOk).length;
  const unrealized = holdings.length && !pricedCount ? null : holdings.reduce((s, h) => s + (h.pnl ?? 0), 0);
  const pricedInvested = holdings.filter((h) => h.priceOk).reduce((s, h) => s + h.invested, 0);
  const realizedTotal = sum(realized, "pnl");

  const realizedBySymbol = new Map();
  for (const r of realized) {
    const a = realizedBySymbol.get(r.symbol) || { symbol: r.symbol, name: meta.get(r.symbol)?.name || r.symbol, qty: 0, proceeds: 0, cost: 0, pnl: 0, last: r.date, open: false };
    a.qty += r.qty; a.proceeds += r.proceeds; a.cost += r.cost; a.pnl += r.pnl; a.last = r.date;
    realizedBySymbol.set(r.symbol, a);
  }
  const realizedList = [...realizedBySymbol.values()].map((a) => ({
    ...a, pnlPct: a.cost > 0 ? (a.pnl / a.cost) * 100 : null, open: holdings.some((h) => h.symbol === a.symbol),
  })).sort((a, b) => b.last - a.last);

  return {
    trades, dividends, holdings, realized, realizedList, notes,
    totals: {
      invested, value, unrealized,
      unrealizedPct: pricedInvested > 0 ? (unrealized / pricedInvested) * 100 : null,
      realized: realizedTotal,
      dividends: dividendTotal,
      overall: (unrealized ?? 0) + realizedTotal + dividendTotal,
      grossBought,
      holdingsCount: holdings.length,
      missingPrices: missing.length,
      lastTrade: trades.length ? trades[trades.length - 1].date : null,
    },
  };
}

/**
 * Annualised return (XIRR) on the money put in: buys are money in, sells are money out,
 * and today's value counts as if sold today. Works when money is added over time.
 * Returns a percentage, or null when there isn't enough to work it out.
 */
export function portfolioCAGR(trades, currentValue, asOf = new Date()) {
  const flows = trades.map((t) => ({
    date: t.date,
    amount: t.type === "BUY" ? -(t.qty * t.price + t.fees) : t.qty * t.price - t.fees,
  }));
  if (!flows.length || !(currentValue > 0)) return null;
  flows.push({ date: asOf, amount: currentValue });
  const t0 = flows[0].date.getTime();
  const years = flows.map((f) => (f.date.getTime() - t0) / (365 * 864e5));
  if (years[years.length - 1] < 30 / 365) return null; // under a month: too early to annualise
  const npv = (r) => flows.reduce((s, f, i) => s + f.amount / Math.pow(1 + r, years[i]), 0);
  let lo = -0.9999, hi = 100;
  if (npv(lo) * npv(hi) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (npv(mid) > 0) lo = mid; else hi = mid;
  }
  return ((lo + hi) / 2) * 100;
}

const sum = (arr, k) => arr.reduce((s, x) => s + (x[k] || 0), 0);
const fmtQty = (n) => (Math.round(n * 1000) / 1000).toString();

/** Group holdings by a key (e.g. sector) for the allocation chart. */
export function groupBy(holdings, key) {
  const m = new Map();
  for (const h of holdings) m.set(h[key] || "Other", (m.get(h[key] || "Other") || 0) + h.value);
  return [...m.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

/** History rows -> sorted points, dropping rows without usable numbers. */
export function buildHistory(rows) {
  return rows
    .map((r) => ({ date: toDate(r.date), invested: toNumber(r.invested), value: toNumber(r.value), note: r.note || "" }))
    .filter((r) => r.date && r.invested !== null && r.value !== null)
    .sort((a, b) => a.date - b.date);
}

/** Sort dated content (reviews, research) newest first; undated rows go last. */
export function byDateDesc(rows) {
  return rows
    .map((r) => ({ ...r, _date: toDate(r.date) }))
    .filter((r) => r.title || r.summary || r.symbol)
    .sort((a, b) => (b._date?.getTime() ?? -Infinity) - (a._date?.getTime() ?? -Infinity));
}

/** Only allow http(s) links from the sheet into the page. */
export function safeUrl(u) {
  const s = String(u || "").trim();
  return /^https?:\/\/[^\s"'<>]+$/i.test(s) ? s : "";
}

/** A full http(s) link, or a path on this site such as /research/report.pdf. */
export function safeLink(u) {
  const s = String(u || "").trim();
  if (/^\/(?!\/)[^\s"'<>\\]*$/.test(s)) return s;
  return safeUrl(s);
}
