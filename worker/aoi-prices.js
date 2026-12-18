// Art of Investing live price Worker. Returns {prices:{SYM:price}, asOf, source}.
const ALLOWED = ["https://www.artofinvesting.online", "https://artofinvesting.online", "https://art-of-investing.pages.dev"];
const SYM_RE = /^[A-Z0-9&.\-]{1,20}$/;

function cors(origin) {
  const o = ALLOWED.includes(origin) || /^https:\/\/[a-z0-9-]+\.art-of-investing\.pages\.dev$/.test(origin || "") ? origin : ALLOWED[0];
  return { "Access-Control-Allow-Origin": o, "Vary": "Origin", "Access-Control-Allow-Methods": "GET, OPTIONS" };
}

async function quote(sym, market, raw) {
  const ticker = raw || (market === "us" ? sym : `${sym}.NS`);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=1d`;
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; aoi-prices/1.0)", "Accept": "application/json" }, cf: { cacheTtl: 60, cacheEverything: true } });
  if (!r.ok) throw new Error(`yahoo ${r.status}`);
  const j = await r.json();
  const m = j && j.chart && j.chart.result && j.chart.result[0] && j.chart.result[0].meta;
  if (!m || typeof m.regularMarketPrice !== "number") throw new Error("no price");
  return { price: m.regularMarketPrice, prevClose: m.chartPreviousClose ?? m.previousClose ?? null, time: m.regularMarketTime ? m.regularMarketTime * 1000 : null };
}

// ── History: adjusted closes (dividends reinvested) for the basket backtest and the S&P 500 comparison ──
const DAY = 86400;
const ymd = (t) => new Date(t * 1000).toISOString().slice(0, 10);

async function history(sym, days, interval, ttl = 21600, raw = false) {
  const p2 = Math.floor(Date.now() / 1000), p1 = p2 - days * DAY;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?period1=${p1}&period2=${p2}&interval=${interval}&events=div%2Csplit`;
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; aoi-prices/1.0)", "Accept": "application/json" }, cf: { cacheTtl: ttl, cacheEverything: true } });
  if (!r.ok) throw new Error(`yahoo ${r.status}`);
  const res = (await r.json())?.chart?.result?.[0];
  const ts = res?.timestamp || [];
  const adj = (raw ? null : res?.indicators?.adjclose?.[0]?.adjclose) || res?.indicators?.quote?.[0]?.close || [];
  const map = new Map();
  ts.forEach((t, i) => { if (typeof adj[i] === "number" && adj[i] > 0) map.set(ymd(t), adj[i]); });
  if (map.size < 2) throw new Error(`no history for ${sym}`);
  return map;
}

// Buy at the given weights, rebalance back to them on the first trading day of each month.
async function basketBacktest(weights, bench) {
  const syms = Object.keys(weights);
  const all = await Promise.all([...syms, bench].map((s) => history(s, 366, "1d")));
  const hist = Object.fromEntries([...syms, bench].map((s, i) => [s, all[i]]));
  const dates = [...hist[bench].keys()].filter((d) => syms.every((s) => hist[s].has(d))).sort();
  const wsum = syms.reduce((a, s) => a + weights[s], 0);
  const w = Object.fromEntries(syms.map((s) => [s, weights[s] / wsum]));
  let units = Object.fromEntries(syms.map((s) => [s, (100 * w[s]) / hist[s].get(dates[0])]));
  const b0 = hist[bench].get(dates[0]);
  const series = [];
  dates.forEach((d, i) => {
    const v = syms.reduce((a, s) => a + units[s] * hist[s].get(d), 0);
    series.push([d, +v.toFixed(3), +((100 * hist[bench].get(d)) / b0).toFixed(3)]);
    const next = dates[i + 1];
    if (next && next.slice(0, 7) !== d.slice(0, 7)) units = Object.fromEntries(syms.map((s) => [s, (v * w[s]) / hist[s].get(d)]));
  });
  const first = dates[0], last = dates[dates.length - 1];
  const components = Object.fromEntries(syms.map((s) => [s, +((hist[s].get(last) / hist[s].get(first) - 1) * 100).toFixed(2)]));
  return {
    kind: "basket", start: first, end: last, bench,
    basketReturn: +(series[series.length - 1][1] - 100).toFixed(2),
    benchReturn: +(series[series.length - 1][2] - 100).toFixed(2),
    components, series, method: "Backtest on adjusted closes (dividends reinvested), weights reset on the first trading day of each month. No fees or taxes.",
  };
}

async function indexHistory(sym, years) {
  const h = await history(sym, Math.round(years * 365.25) + 5, "1mo");
  const dates = [...h.keys()].sort();
  const first = dates[0], last = dates[dates.length - 1];
  const v0 = h.get(first), v1 = h.get(last);
  const yrs = (Date.parse(last) - Date.parse(first)) / (365.25 * DAY * 1000);
  return {
    kind: "index", symbol: sym, start: first, end: last, years: +yrs.toFixed(2),
    totalReturn: +((v1 / v0 - 1) * 100).toFixed(1),
    cagr: +((Math.pow(v1 / v0, 1 / yrs) - 1) * 100).toFixed(2),
    multiple: +(v1 / v0).toFixed(2),
    series: dates.map((d) => [d, +((100 * h.get(d)) / v0).toFixed(2)]),
  };
}

// Benchmark index closes from a start date (for "same buys in the index" comparisons).
const INDEXES = { NIFTY50: { ticker: "^NSEI", name: "Nifty 50" }, NIFTY500: { ticker: "^CRSLDX", name: "Nifty 500" }, SP500: { ticker: "^GSPC", name: "S&P 500" }, QQQ: { ticker: "QQQ", name: "QQQ (Nasdaq-100)" } };
async function indexSeries(id, from) {
  const ix = INDEXES[id];
  const days = Math.min(3700, Math.max(10, Math.ceil((Date.now() - Date.parse(from)) / 864e5) + 10));
  const h = await history(ix.ticker, days, "1d", 900);
  const dates = [...h.keys()].sort();
  return { kind: "series", id, ticker: ix.ticker, name: ix.name, from, series: dates.map((d) => [d, +h.get(d).toFixed(2)]), note: "Price index (dividends not included)" };
}

// Daily closes (price only, like the index) for each symbol, for the portfolio's growth line.
async function closesSeries(syms, market, from) {
  const days = Math.min(3700, Math.max(10, Math.ceil((Date.now() - Date.parse(from)) / 864e5) + 10));
  const got = await Promise.allSettled(syms.map((s) => history(market === "us" ? s : `${s}.NS`, days, "1d", 900, true)));
  const closes = {}, errors = {};
  got.forEach((g, i) => {
    if (g.status === "fulfilled") closes[syms[i]] = [...g.value.keys()].sort().map((d) => [d, +g.value.get(d).toFixed(4)]);
    else errors[syms[i]] = String(g.reason?.message || g.reason);
  });
  return { kind: "closes", market, from, closes, errors, note: "Daily closes, price only (dividends not included)" };
}

async function historyRoute(url, h, ctx) {
  const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { ...h, "Content-Type": "application/json", "Cache-Control": "public, max-age=3600", ...extra } });
  const cache = caches.default;
  const key = new Request(`https://aoi-prices.cache/hist/${url.searchParams.toString()}`);
  const hit = await cache.match(key);
  if (hit) return json(JSON.parse(await hit.text()), 200, { "X-Cache": "HIT" });
  let out;
  try {
    if (url.searchParams.has("series")) {
      const id = (url.searchParams.get("series") || "").toUpperCase(), from = url.searchParams.get("from") || "";
      if (!INDEXES[id] || !/^\d{4}-\d{2}-\d{2}$/.test(from)) return json({ error: "bad series" }, 400);
      out = await indexSeries(id, from);
    } else if (url.searchParams.has("closes")) {
      const mk = url.searchParams.get("market") === "us" ? "us" : "in", from = url.searchParams.get("from") || "";
      const syms = [...new Set((url.searchParams.get("closes") || "").toUpperCase().split(",").map((s) => s.trim()).filter(Boolean))].slice(0, 30);
      if (!syms.length || !syms.every((s) => SYM_RE.test(s)) || !/^\d{4}-\d{2}-\d{2}$/.test(from)) return json({ error: "bad closes" }, 400);
      out = await closesSeries(syms, mk, from);
    } else if (url.searchParams.has("basket")) {
      const weights = {};
      for (const part of url.searchParams.get("basket").toUpperCase().split(",").slice(0, 20)) {
        const [s, wt] = part.split(":");
        const n = Number(wt);
        if (!SYM_RE.test(s || "") || !(n > 0)) return json({ error: "bad basket" }, 400);
        weights[s] = n;
      }
      const bench = (url.searchParams.get("bench") || "VOO").toUpperCase();
      if (!SYM_RE.test(bench)) return json({ error: "bad bench" }, 400);
      out = await basketBacktest(weights, bench);
    } else {
      const sym = (url.searchParams.get("index") || "SPY").toUpperCase();
      const years = Math.min(30, Math.max(1, Number(url.searchParams.get("years")) || 20));
      if (!SYM_RE.test(sym)) return json({ error: "bad index" }, 400);
      out = await indexHistory(sym, years);
    }
  } catch (e) { return json({ error: String(e.message || e) }, 502); }
  out.fetchedAt = new Date().toISOString();
  out.source = "Yahoo Finance";
  if (url.searchParams.get("summary") === "1") delete out.series;
  ctx.waitUntil(cache.put(key, new Response(JSON.stringify(out), { headers: { "Cache-Control": `public, max-age=${out.kind === "series" || out.kind === "closes" ? 900 : 21600}` } })));
  return json(out);
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin");
    const h = cors(origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: h });
    const url = new URL(request.url);
    if (url.searchParams.has("basket") || url.searchParams.has("index") || url.searchParams.has("series") || url.searchParams.has("closes")) return historyRoute(url, h, ctx);
    const market = url.searchParams.get("market") === "us" ? "us" : "in";
    const syms = [...new Set((url.searchParams.get("symbols") || "").toUpperCase().split(",").map(s => s.trim()).filter(Boolean))].slice(0, 30);
    const wantFx = url.searchParams.get("fx") === "USDINR";
    if ((!syms.length && !wantFx) || !syms.every(s => SYM_RE.test(s))) {
      return new Response(JSON.stringify({ error: "symbols required" }), { status: 400, headers: { ...h, "Content-Type": "application/json" } });
    }
    const cacheKey = new Request(`https://aoi-prices.cache/${market}/${syms.slice().sort().join(",")}${wantFx ? "/fx" : ""}`);
    const cache = caches.default;
    const hit = await cache.match(cacheKey);
    if (hit) { const body = await hit.text(); return new Response(body, { headers: { ...h, "Content-Type": "application/json", "Cache-Control": "public, max-age=60", "X-Cache": "HIT" } }); }
    const prices = {}, prev = {}, errors = {}; let latest = 0;
    await Promise.all(syms.map(async s => {
      try { const q = await quote(s, market); prices[s] = q.price; prev[s] = q.prevClose; if (q.time && q.time > latest) latest = q.time; }
      catch (e) { errors[s] = String(e.message || e); }
    }));
    let usdinr = null;
    if (wantFx) { try { usdinr = (await quote("USDINR", "fx", "USDINR=X")).price; } catch (e) { errors.USDINR = String(e.message || e); } }
    const body = JSON.stringify({ market, prices, usdinr, prevClose: prev, asOf: latest ? new Date(latest).toISOString() : new Date().toISOString(), fetchedAt: new Date().toISOString(), source: "Yahoo Finance", errors });
    const resp = new Response(body, { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60" } });
    if (Object.keys(prices).length || usdinr) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
    return new Response(body, { headers: { ...h, "Content-Type": "application/json", "Cache-Control": "public, max-age=60" } });
  }
};
