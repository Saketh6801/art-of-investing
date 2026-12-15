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

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin");
    const h = cors(origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: h });
    const url = new URL(request.url);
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
