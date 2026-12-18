import { loadTabs } from "./loader.js";
import { buildPortfolio, buildHistory, groupBy, portfolioCAGR, cleanSymbol, toNumber, toDate } from "./data.js";
import { initCommon, showLoadState, fmt, tone, esc, wireSort } from "./ui.js";
import { donut, returnBars, valueLine, indexLine } from "./charts.js";
import { BENCH, fetchIndexSeries, compareWithIndex } from "./bench.js";
import { getMarket } from "./market.js";
import { CONFIG } from "./config.js";
import { fetchLive, applyLive, symbolsOf, marketOpen, liveLine } from "./live.js";

initCommon();
const $ = (s) => document.querySelector(s);
const market = getMarket();
const REFRESH_MS = 60000;

let pf = null;          // latest portfolio, read by the sort and the allocation toggle
let allocBy = "stock";
let wired = false;
let benchSeries = null; // index closes from the first buy, loaded once

/* ---------- Load: sheet data once, live prices on every refresh ---------- */
const TABS = ["trades", "prices", "history"];
const clone = (rows) => rows.map((r) => ({ ...r }));

async function loadBase() {
  if (market !== "all") {
    const s = await loadTabs(TABS);
    return { kind: "one", s };
  }
  const [inS, usS] = await Promise.all([loadTabs(TABS, "in"), loadTabs(TABS, "us")]);
  return { kind: "all", inS, usS };
}

async function compute(base) {
  if (base.kind === "one") {
    const { s } = base;
    const prices = clone(s.data.prices);
    const live = await fetchLive(market, symbolsOf(prices, s.data.trades));
    applyLive(prices, s.data.trades, live);
    return {
      state: s,
      pf: buildPortfolio(s.data.trades, prices),
      hist: buildHistory(s.data.history),
      live: live && Object.keys(live.prices || {}).length ? live : null,
      line: live ? liveLine(market, live) : "",
    };
  }
  // Total: India as it is, US converted to rupees at today's dollar rate.
  const { inS, usS } = base;
  const inP = clone(inS.data.prices), usP = clone(usS.data.prices);
  const [liveIn, liveUs] = await Promise.all([
    fetchLive("in", symbolsOf(inP, inS.data.trades), { fx: true }),
    usS.data.trades.length ? fetchLive("us", symbolsOf(usP, usS.data.trades)) : Promise.resolve(null),
  ]);
  applyLive(inP, inS.data.trades, liveIn);
  applyLive(usP, usS.data.trades, liveUs);
  const fxLive = liveIn && typeof liveIn.usdinr === "number" && liveIn.usdinr > 0 ? liveIn.usdinr : null;
  const fx = fxLive || CONFIG.fallbackUsdInr;
  const conv = (v) => { const n = toNumber(v); return n === null ? v : String(n * fx); };
  const usTrades = usS.data.trades.map((r) => ({ ...r, price: conv(r.price), fees: conv(r.fees || 0), _row: `US ${r._row}` }));
  const usPrices = usP.map((r) => ({ ...r, price: conv(r.price) }));
  const usSyms = new Set(usTrades.map((r) => cleanSymbol(r.symbol)));
  const p = buildPortfolio([...inS.data.trades, ...usTrades], [...inP, ...usPrices]);
  p.holdings.forEach((h) => (h.market = usSyms.has(h.symbol) ? "US" : "India"));
  const usHist = buildHistory(usS.data.history).map((h) => ({ ...h, invested: h.invested * fx, value: h.value * fx }));
  const state = {
    market: "all",
    failedAll: inS.failedAll && usS.failedAll,
    stale: inS.stale || usS.stale,
    savedAt: inS.savedAt ?? usS.savedAt,
    errors: [...inS.errors, ...usS.errors],
    demo: false,
    empty: inS.empty && usS.empty,
  };
  const lines = [];
  if (liveIn) lines.push(liveLine("in", liveIn));
  lines.push(usTrades.length
    ? `US holdings are in rupees at ${fmt.inr2(fx)} per dollar${fxLive ? " (today's rate)" : " (estimate; live rate unavailable)"}.`
    : `India and US together, in rupees. US buys start in ${CONFIG.usStart}.`);
  return { state, pf: p, hist: mergeHistory(buildHistory(inS.data.history), usHist), live: liveIn, line: lines.join(" ") };
}

/** Add two dated series, carrying each one's last value forward. */
function mergeHistory(a, b) {
  if (!b.length) return a;
  if (!a.length) return b;
  const dates = [...new Set([...a, ...b].map((p) => +p.date))].sort((x, y) => x - y);
  const at = (s, d) => { let last = null; for (const p of s) { if (+p.date <= d) last = p; else break; } return last; };
  return dates.map((d) => {
    const x = at(a, d), y = at(b, d);
    return { date: new Date(d), invested: (x?.invested || 0) + (y?.invested || 0), value: (x?.value || 0) + (y?.value || 0), note: "" };
  });
}

/* ---------- Render ---------- */
function render({ state, pf: p, hist, line }) {
  pf = p;
  const t = pf.totals;

  if (line && !state.failedAll && !state.stale && !(state.market === "us" && state.empty)) {
    const el = $("[data-load-state]");
    if (el) el.innerHTML = `${state.errors.length ? `<span class="badge warn">Partial</span> ` : ""}<span class="live-dot" aria-hidden="true"></span>${esc(line)}`;
  }

  $("[data-card=value]").textContent = fmt.inr(t.value);
  $("[data-card=value-sub]").textContent = t.holdingsCount
    ? `${t.holdingsCount} holding${t.holdingsCount === 1 ? "" : "s"}${t.missingPrices ? ` · ${t.missingPrices} at cost (no live price)` : ""}`
    : "No open holdings yet";
  $("[data-card=invested]").textContent = fmt.inr(t.invested);
  $("[data-card=invested-sub]").textContent = `${fmt.inr(t.grossBought)} bought in total`;
  setPnl("unrealized", t.unrealized, t.unrealizedPct, t.unrealized === null ? "Waiting for live prices" : "");
  setPnl("realized", t.realized, null, pf.realized.length ? `${pf.realized.length} sell${pf.realized.length === 1 ? "" : "s"}, FIFO` : "No sells yet");
  const cagr = portfolioCAGR(pf.trades, t.value);
  const cg = $("[data-card=cagr]");
  cg.textContent = cagr === null ? "—" : fmt.pct(cagr);
  cg.className = "card-value " + tone(cagr);
  const startT = pf.trades.length ? pf.trades[0].date : null;
  const yrs = startT ? (Date.now() - startT.getTime()) / (365 * 864e5) : 0;
  $("[data-card=cagr-sub]").textContent = cagr === null
    ? "Shows after the first month"
    : yrs < 1 ? "Per year · under 1 year of data, so it swings a lot" : `Per year since ${fmt.date(startT)}`;
  const ov = $("[data-card=overall]");
  ov.textContent = fmt.signedInr(t.overall);
  ov.className = tone(t.overall);
  $("[data-card=last-trade]").textContent = t.lastTrade ? ` · Last trade ${fmt.date(t.lastTrade)}` : "";
  renderBench(t);

  // Holdings table
  const table = $("#holdings");
  const rowsHtml = (rows) => {
    table.querySelector("tbody").innerHTML = rows.length ? rows.map((h) => `
      <tr>
        <th scope="row"><span class="sym">${esc(h.symbol)}</span><span class="sub">${esc(h.name !== h.symbol && h.name ? h.name : h.sector)}${h.market ? ` · ${esc(h.market)}` : ""}</span></th>
        <td class="num">${fmt.qty(h.qty)}</td>
        <td class="num">${fmt.inr2(h.avgCost)}</td>
        <td class="num">${h.priceOk ? fmt.inr2(h.price) : `<span class="muted" title="Live price unavailable; valued at cost">—</span>`}</td>
        <td class="num">${fmt.inr(h.invested)}</td>
        <td class="num">${fmt.inr(h.value)}</td>
        <td class="num ${tone(h.pnl)}">${fmt.signedInr(h.pnl)}<span class="sub">${fmt.pct(h.pnlPct)}</span></td>
        <td class="num">${fmt.plainPct(h.weight)}</td>
      </tr>`).join("")
      : `<tr><td colspan="8" class="empty">No open holdings yet.</td></tr>`;
  };
  const sorted = table.querySelector("th[aria-sort]");
  if (!wired) {
    wireSort(table, () => pf.holdings, rowsHtml);
    document.querySelectorAll("[data-alloc]").forEach((b) => b.addEventListener("click", () => {
      document.querySelectorAll("[data-alloc]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      allocBy = b.dataset.alloc;
      drawAlloc();
    }));
    wired = true;
  }
  if (sorted) { sorted.click(); sorted.click(); } else rowsHtml(pf.holdings); // keep the viewer's sort
  drawAlloc();

  returnBars($("#returns-chart"), pf.holdings.map((h) => ({ label: h.symbol, sub: h.name !== h.symbol ? h.name : "", value: h.pnlPct, pnl: h.pnl })));

  // Value over time: History tab + today's live point
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const points = hist.map((h) => ({ ...h }));
  if (t.holdingsCount && (!points.length || points[points.length - 1].date < today))
    points.push({ date: today, invested: t.invested, value: t.value, live: true });
  valueLine($("#history-chart"), points);
  $("#history-table tbody").innerHTML = points.slice().reverse().map((p) => `
    <tr><td>${fmt.date(p.date)}${p.live ? " (today)" : ""}</td><td class="num">${fmt.inr(p.invested)}</td><td class="num">${fmt.inr(p.value)}</td>
    <td class="num ${tone(p.value - p.invested)}">${fmt.signedInr(p.value - p.invested)}</td></tr>`).join("");

  // Realized profits by stock
  $("#realized tbody").innerHTML = pf.realizedList.length ? pf.realizedList.map((r) => `
    <tr><th scope="row"><span class="sym">${esc(r.symbol)}</span><span class="sub">${r.open ? "Partly sold" : "Closed"}</span></th>
    <td class="num">${fmt.qty(r.qty)}</td><td class="num">${fmt.inr(r.cost)}</td><td class="num">${fmt.inr(r.proceeds)}</td>
    <td class="num ${tone(r.pnl)}">${fmt.signedInr(r.pnl)}<span class="sub">${fmt.pct(r.pnlPct)}</span></td>
    <td>${fmt.date(r.last)}</td></tr>`).join("")
    : `<tr><td colspan="6" class="empty">No profits booked yet.</td></tr>`;

  const n = $("#data-notes");
  n.hidden = !pf.notes.length;
  n.querySelector("ul").innerHTML = pf.notes.map((x) => `<li>${esc(x)}</li>`).join("");
  document.body.dataset.ready = "true";
}

function drawAlloc() {
  if (!pf) return;
  const items = allocBy === "sector" ? groupBy(pf.holdings, "sector")
    : allocBy === "market" ? groupBy(pf.holdings, "market")
    : pf.holdings.map((h) => ({ label: h.symbol, value: h.value }));
  donut($("#alloc-chart"), $("#alloc-legend"), items, { centerLabel: allocBy === "sector" ? "Sectors" : allocBy === "market" ? "Markets" : "Holdings" });
}

/* Me vs the market index, from the first buy (inception). */
let benchDrawn = false;
function renderBench(t) {
  const panel = $("#bench-panel");
  if (!panel) return;
  const b = BENCH[market];
  if (!b) { panel.hidden = true; return; }
  const q = (k) => document.querySelectorAll(`[data-bench="${k}"]`);
  q("name").forEach((e) => (e.textContent = b.name));
  const setCard = (k, pct, sub) => { const e = q(k)[0]; e.textContent = fmt.pct(pct); e.className = `card-value ${tone(pct)}`; q(`${k}-sub`)[0].textContent = sub; };
  const start = pf.trades.length ? pf.trades[0].date : null;
  panel.querySelector(".cards").hidden = !start;
  if (!start) {
    q("sub")[0].textContent = `The comparison with the ${b.name} starts from the first buy.`;
    q("verdict")[0].textContent = "";
    return;
  }
  q("sub")[0].textContent = `Inception ${fmt.date(start)}, my first buy. The middle card puts the same money, on the same days, into the ${b.name}.`;
  const c = compareWithIndex(pf.trades, t, benchSeries?.series);
  if (!c) { q("verdict")[0].textContent = `The ${b.name} figures couldn't load right now. Please refresh in a minute.`; return; }
  const x = (n) => (n === null ? "" : ` · ${fmt.pct(n)} a year (XIRR)`);
  setCard("mine", c.mine.pct, `${fmt.inr(c.mine.value)} now${x(c.mine.xirr)}`);
  setCard("idx", c.idx.pct, `${fmt.inr(c.idx.value)} now${x(c.idx.xirr)}`);
  setCard("raw", c.raw, `Index level, ${fmt.date(start)} to ${fmt.date(new Date(`${c.asOf}T00:00:00`))}`);
  const diff = c.mine.pct - c.idx.pct;
  const v = q("verdict")[0];
  v.innerHTML = `On the same ${fmt.inr(c.bought)} put in, my picks are <strong class="${tone(diff)}">${Math.abs(diff).toFixed(2)} points ${diff >= 0 ? "ahead of" : "behind"}</strong> the ${esc(b.name)}.`;
  q("source")[0].textContent = `${b.name} daily closes from Yahoo Finance (price index, dividends not included). Returns are on all money put in, counting booked profits.`;
  if (!benchDrawn) {
    benchDrawn = true;
    indexLine($("#bench-chart"), c.points, [{ key: "idx", name: b.name, color: "--series-1" }], { label: `${b.name} since ${fmt.date(start)}, growth of 100` });
  }
}

function setPnl(key, n, pct, sub) {
  const v = $(`[data-card=${key}]`);
  v.textContent = fmt.signedInr(n);
  v.className = "card-value " + tone(n);
  const s = $(`[data-card=${key}-sub]`);
  if (s) s.innerHTML = [pct !== null && pct !== undefined ? `<span class="${tone(pct)}">${fmt.pct(pct)}</span>` : "", sub ? esc(sub) : ""].filter(Boolean).join(" · ");
}

/* ---------- Start, then refresh live prices every minute while a market is open ---------- */
(async () => {
  const base = await loadBase();
  const failed = base.kind === "one" ? base.s.failedAll : base.inS.failedAll && base.usS.failedAll;
  showLoadState(base.kind === "one" ? base.s
    : { ...base.inS, market: "all", failedAll: failed, stale: base.inS.stale || base.usS.stale, errors: [...base.inS.errors, ...base.usS.errors] });
  if (failed) {
    document.querySelectorAll("td.empty, p.empty").forEach((e) => (e.textContent = "Couldn't load right now."));
    document.body.dataset.ready = "true";
    return;
  }
  if (BENCH[market] && base.s.data.trades.length) {
    const d = base.s.data.trades.map((r) => toDate(r.date)).filter(Boolean).sort((a, b) => a - b)[0];
    if (d) benchSeries = await fetchIndexSeries(market, d);
  }
  render(await compute(base));
  const anyOpen = () => (market === "all" ? marketOpen("in") || marketOpen("us") : marketOpen(market));
  setInterval(async () => {
    if (document.hidden || !anyOpen()) return;
    try { render(await compute(base)); } catch (e) { console.warn(e); }
  }, REFRESH_MS);
  document.addEventListener("visibilitychange", async () => {
    if (!document.hidden && anyOpen()) { try { render(await compute(base)); } catch (e) { console.warn(e); } }
  });
})().catch((e) => {
  console.error(e);
  const el = document.querySelector("[data-load-state]");
  if (el) el.innerHTML = `<span class="badge warn">Error</span> Something went wrong loading the portfolio. Please refresh.`;
});
