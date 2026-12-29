import { loadTabs } from "./loader.js";
import { buildPortfolio, buildHistory, groupBy, portfolioCAGR, cleanSymbol, toNumber, toDate } from "./data.js";
import { initCommon, showLoadState, fmt, tone, esc, wireSort } from "./ui.js";
import { donut, returnBars, valueLine, indexLine } from "./charts.js";
import { BENCHES, fetchIndexSeries, fetchCloses, growthOf100, backtestOf100, compareWithIndex, marketValues, blendLevels } from "./bench.js";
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
let benchSeries = null; // closes of the chosen index from the first buy
const benchCache = new Map(); // index id -> series, loaded once each
let benchId = null, benchFrom = null, lastTotals = null, myCloses = null;
let annualOk = false; // a full year since the first buy, so yearly figures can show
let blendRaw = null, fxNow = null; // Total tab: both indexes and both sets of closes, and today's dollar rate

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
  fxNow = fx;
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
  {
    const sells = pf.realized.length ? `${pf.realized.length} sell${pf.realized.length === 1 ? "" : "s"}, FIFO` : "No sells yet";
    const divs = t.dividends ? `${pf.dividends.length} dividend${pf.dividends.length === 1 ? "" : "s"} ${fmt.inr(t.dividends)}` : "";
    setPnl("realized", t.realized + (t.dividends || 0), null, divs ? `${sells} · ${divs} included` : sells);
  }
  // XIRR on all the money put in (he asked for it to show from the start, 29 Dec 2026).
  // Under a year it gets a plain warning, and the plain total return stays on the sub-line.
  const startT = pf.trades.length ? pf.trades[0].date : null;
  const yearOn = startT ? new Date(startT.getFullYear() + 1, startT.getMonth(), startT.getDate()) : null;
  annualOk = !!yearOn && Date.now() >= yearOn.getTime();
  const cg = $("[data-card=cagr]"), cl = $("[data-card=cagr-label]"), cs = $("[data-card=cagr-sub]");
  const ret = startT && t.grossBought ? (t.overall / t.grossBought) * 100 : null;
  const plain = ret === null ? "" : `Overall ${fmt.pct(ret)} on ${fmt.inr(t.grossBought)} put in so far.`;
  const xirr = startT ? portfolioCAGR(pf.trades, t.value) : null;
  if (cl) { cl.textContent = "XIRR (yearly rate)"; cl.title = "XIRR: the yearly rate of return, counting when each amount went in. Suits SIP investing."; }
  cg.textContent = xirr === null ? "—" : fmt.pct(xirr);
  cg.className = "card-value " + tone(xirr);
  if (!startT) cs.textContent = "Shows after the first buy";
  else if (xirr === null) cs.textContent = `XIRR shows once the first buy is a month old. ${plain}`;
  else if (annualOk) cs.textContent = `Per year since ${fmt.date(startT)}. ${plain}`;
  else {
    cs.innerHTML = "";
    const w = document.createElement("strong");
    w.style.color = "var(--warn-text)";
    w.textContent = "May mislead: ";
    cs.append(w, `the money has been in for under a year, so a yearly rate can look much bigger than the real gain. ${plain}`);
  }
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
  const list = BENCHES[market];
  if (!list) { panel.hidden = true; return; }
  const b = list.find((x) => x.id === benchId) || list[0];
  lastTotals = t;
  const q = (k) => document.querySelectorAll(`[data-bench="${k}"]`);
  q("name").forEach((e) => (e.textContent = b.name));
  const setCard = (k, pct, sub) => { if (pct !== null && Math.abs(pct) < 0.005) pct = 0; const e = q(k)[0]; if (!e) return; e.textContent = pct === null ? "—" : fmt.pct(pct); e.className = `card-value ${tone(pct)}`; q(`${k}-sub`)[0].textContent = sub; };
  const start = pf.trades.length ? pf.trades[0].date : null;
  panel.querySelector(".cards").hidden = !start;
  if (!start) {
    q("sub")[0].textContent = `The comparison with the ${b.name} starts from the first buy.`;
    q("verdict")[0].textContent = "";
    return;
  }
  q("sub")[0].textContent = market === "all"
    ? `Inception ${fmt.date(start)}, my first buy. The second card puts each India buy into the Nifty 500 and each US buy into the S&P 500, on the same days.`
    : `Inception ${fmt.date(start)}, my first buy. The second card puts the same money, on the same days, into the ${b.name}.`;
  if (market === "all" && blendRaw && !benchSeries) buildBlend(t);
  const c = compareWithIndex(pf.trades, t, benchSeries?.series);
  if (c && market === "all") blendCards(c, t);
  if (!c) {
    ["mine", "idx", "raw"].forEach((k) => { if (!q(k)[0]) return; q(k)[0].textContent = "—"; q(k)[0].className = "card-value"; q(`${k}-sub`)[0].textContent = ""; });
    q("verdict")[0].textContent = `The ${b.name} figures couldn't load right now. Please refresh in a minute.`;
    $("#bench-chart").innerHTML = ""; benchDrawn = false;
    return;
  }
  const x = (n) => (n === null || !annualOk ? "" : ` · ${fmt.pct(n)} a year (XIRR)`);
  setCard("mine", c.mine.pct, `${fmt.inr(c.mine.value)} now${x(c.mine.xirr)}`);
  setCard("idx", c.idx.pct, `${fmt.inr(c.idx.value)} now${x(c.idx.xirr)}`);
  setCard("raw", c.raw, `${market === "all" ? "Blended index" : "Index level"}, ${fmt.date(start)} to ${fmt.date(new Date(`${c.asOf}T00:00:00`))}`);
  const diff = c.mine.pct - c.idx.pct;
  const v = q("verdict")[0];
  if (c.points.length < 2) {
    setCard("idx", null, "From the next trading day");
    setCard("raw", null, "From the next trading day");
    v.textContent = `The ${b.name} side fills in after the next trading day's close, so both have had a day to move from my first buy.`;
  } else v.innerHTML = `On the same ${fmt.inr(c.bought)} put in, my picks are <strong class="${tone(diff)}">${Math.abs(diff).toFixed(2)} points ${diff >= 0 ? "ahead of" : "behind"}</strong> the ${esc(b.name)}.`;
  if (!benchDrawn) {
    benchDrawn = true;
    drawBenchChart(b, start);
  }
}

/* Total tab: the blended index, and the closes of both markets in rupees (US at today's dollar rate). */
const isUs = (tr) => String(tr._row || "").startsWith("US ");
function buildBlend(t) {
  const { a, b, ci, cu } = blendRaw, fx = fxNow || CONFIG.fallbackUsdInr;
  const cuInr = Object.fromEntries(Object.entries(cu).map(([k, rows]) => [k, rows.map(([d, v]) => [d, v * fx])]));
  const inTr = pf.trades.filter((x) => !isUs(x)), usTr = pf.trades.filter(isUs);
  const dates = [...new Set([...a.series, ...b.series].map(([d]) => d))].sort();
  const vIn = marketValues(inTr, ci, dates), vUs = marketValues(usTr, cuInr, dates);
  const usNow = pf.holdings.filter((h) => h.market === "US").reduce((n, h) => n + (h.value || 0), 0);
  const w0 = t.value > 0 ? usNow / t.value : 0;
  const wB = (i) => { const tot = vIn[i - 1] + vUs[i - 1]; return tot > 0 ? vUs[i - 1] / tot : w0; };
  benchSeries = { series: blendLevels(dates, a.series, b.series, wB) };
  myCloses = { ...ci, ...cuInr };
}
/* Total tab cards: India buys go into the Nifty 500, US buys into the S&P 500, then both are added up. */
function blendCards(c, t) {
  const { a, b } = blendRaw;
  const inTr = pf.trades.filter((x) => !isUs(x)), usTr = pf.trades.filter(isUs);
  const parts = [inTr.length ? compareWithIndex(inTr, t, a.series) : null, usTr.length ? compareWithIndex(usTr, t, b.series) : null].filter(Boolean);
  const value = parts.reduce((n, p) => n + p.idx.value, 0), gain = parts.reduce((n, p) => n + p.idx.gain, 0);
  c.idx = { value, gain, pct: c.bought ? (gain / c.bought) * 100 : null, xirr: portfolioCAGR(pf.trades, value) };
}

/* The chart: the past year. Before my first buy my line is a backtest of today's holdings (shaded);
   from the first buy it is the real portfolio, joined on so the line runs on without a break. */
function drawBenchChart(b, start) {
  const ymdOf = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  const yearAgo = new Date(); yearAgo.setHours(0, 0, 0, 0); yearAgo.setFullYear(yearAgo.getFullYear() - 1);
  const incK = ymdOf(start);
  const series = benchSeries?.series || [];
  let from = ymdOf(start < yearAgo ? start : yearAgo);
  // Current quantities, for the backtest.
  const qty = new Map();
  for (const t of pf.trades) qty.set(t.symbol, Math.max(0, (qty.get(t.symbol) || 0) + (t.type === "BUY" ? 1 : -1) * t.qty));
  let rows = series.filter(([d]) => d >= from);
  const preDates = rows.filter(([d]) => d < incK).map(([d]) => d), postDates = rows.filter(([d]) => d >= incK).map(([d]) => d);
  // The backtest runs up to and including the first trading day from inception, so the real line joins it there.
  const btDates = postDates.length ? [...preDates, postDates[0]] : preDates;
  const bt = myCloses && preDates.length ? backtestOf100(qty, myCloses, btDates) : null;
  if (!bt) { from = incK; rows = series.filter(([d]) => d >= incK); }
  const shown = rows.map(([d]) => d);
  const g = myCloses ? growthOf100(pf.trades, myCloses, shown.filter((d) => d >= incK)) : null;
  const joinAt = bt && postDates.length ? bt[bt.length - 1] : 100;
  const i0 = rows.length ? rows[0][1] : null;
  let gi = 0;
  const pts = rows.map(([d, v], i) => {
    const p = { date: new Date(`${d}T00:00:00`), idx: (100 * v) / i0 };
    if (d < incK) { if (bt) p.mine = bt[i]; }
    else if (g) p.mine = (joinAt * g[gi++]) / 100;
    return p;
  });
  // Rebase both lines to 100 on the first trading day from inception (or the last day, if none yet).
  let k = rows.findIndex(([d]) => d >= incK);
  if (k < 0) k = pts.length - 1;
  if (k >= 0) {
    const mk = pts[k].mine, ik = pts[k].idx;
    for (const p of pts) {
      if (Number.isFinite(mk) && mk > 0 && Number.isFinite(p.mine)) p.mine = (100 * p.mine) / mk;
      p.idx = (100 * p.idx) / ik;
    }
  }
  const hasMine = pts.length && pts.every((p) => Number.isFinite(p.mine));
  const preShown = bt && preDates.length > 0;
  const defs = [...(hasMine ? [{ key: "mine", name: "My portfolio", color: "--pos-mark", width: 2.5 }] : []), { key: "idx", name: b.name, color: "--series-1" }];
  const lg = $("#bench-legend");
  if (lg) lg.innerHTML = defs.map((s) => `<span><i class="key" style="background:var(${s.color})"></i>${esc(s.name)}</span>`).join("")
    + (preShown ? `<span><i class="key shade"></i>Backtest, before my first buy</span>` : "");
  const unit = market === "us" ? "dollar" : "rupee";
  const blendNote = market === "all" ? " The blue line is a blend: each day it moves with the Nifty 500 and the S&P 500 in the same split as my money in India and the US (before my first buy, today's split). US amounts are in rupees at today's dollar rate, so currency moves are left out." : "";
  q2("source").textContent = preShown
    ? `Chart: the past year, with both lines set to 100 on ${fmt.date(start)}, my first buy. Before that (shaded) my line is a backtest: today's holdings, held at today's quantities. From ${fmt.date(start)} it is my real portfolio, chaining each day's gain so money added later doesn't move it. The cards count from inception and every ${unit} put in, so the numbers differ.${blendNote} Daily closes from Yahoo Finance, dividends not included.`
    : `Chart: both start at 100 on ${fmt.date(start)}. My line chains each day's gain, so money added later doesn't move it; the cards count every ${unit} put in, so the end numbers can differ. Daily closes from Yahoo Finance, dividends not included.`;
  if (pts.length < 2) {
    $("#bench-chart").innerHTML = `<p class="empty">Both lines start at 100 on ${esc(fmt.date(start))}. The chart draws from the next trading day.</p>`;
    return;
  }
  indexLine($("#bench-chart"), pts, defs, {
    label: preShown ? `My portfolio and the ${b.name} over the past year, both set to 100 on ${fmt.date(start)}. Before ${fmt.date(start)} my line is a backtest of today's holdings.` : `My portfolio and the ${b.name} since ${fmt.date(start)}, growth of 100`,
    splitAt: preShown ? start : null,
  });
}
const q2 = (k) => document.querySelector(`[data-bench="${k}"]`);

async function loadBench(id) {
  if (!benchCache.has(id)) benchCache.set(id, await fetchIndexSeries(market, benchFrom, id));
  return benchCache.get(id);
}

/* Dropdown to switch the benchmark (only where there's more than one index). */
function setupBenchPicker() {
  const list = BENCHES[market], sel = $("#bench-select");
  let saved = null;
  try { saved = localStorage.getItem(`aoi-bench2-${market}`); } catch {}
  benchId = list.some((x) => x.id === saved) ? saved : list[0].id;
  const cur = list.find((x) => x.id === benchId);
  document.querySelectorAll('[data-bench="name"]').forEach((e) => (e.textContent = cur.name));
  if (!sel || list.length < 2) return;
  sel.innerHTML = list.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
  sel.value = benchId;
  sel.closest(".bench-pick").hidden = false;
  sel.addEventListener("change", async () => {
    benchId = sel.value;
    try { localStorage.setItem(`aoi-bench2-${market}`, benchId); } catch {}
    sel.disabled = true;
    try { benchSeries = await loadBench(benchId); } finally { sel.disabled = false; }
    benchDrawn = false;
    if (lastTotals) renderBench(lastTotals);
  });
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
  if (BENCHES[market]) {
    let s0 = null;
    try { s0 = localStorage.getItem(`aoi-bench2-${market}`); } catch {}
    const b0 = BENCHES[market].find((x) => x.id === s0) || BENCHES[market][0];
    document.querySelectorAll('[data-bench="name"]').forEach((e) => (e.textContent = b0.name));
  }
  const base = await loadBase();
  const failed = base.kind === "one" ? base.s.failedAll : base.inS.failedAll && base.usS.failedAll;
  showLoadState(base.kind === "one" ? base.s
    : { ...base.inS, market: "all", failedAll: failed, stale: base.inS.stale || base.usS.stale, errors: [...base.inS.errors, ...base.usS.errors] });
  if (failed) {
    document.querySelectorAll("td.empty, p.empty").forEach((e) => (e.textContent = "Couldn't load right now."));
    document.body.dataset.ready = "true";
    return;
  }
  if (market === "all" && (base.inS.data.trades.length || base.usS.data.trades.length)) {
    const d = [...base.inS.data.trades, ...base.usS.data.trades].map((r) => toDate(r.date)).filter(Boolean).sort((x, y) => x - y)[0];
    if (d) {
      const yearAgo = new Date(); yearAgo.setHours(0, 0, 0, 0); yearAgo.setFullYear(yearAgo.getFullYear() - 1); yearAgo.setDate(yearAgo.getDate() - 7);
      benchFrom = d < yearAgo ? d : yearAgo; setupBenchPicker();
      const sy = (st) => [...new Set(st.data.trades.map((r) => cleanSymbol(r.symbol)).filter(Boolean))];
      const [a, b, ci, cu] = await Promise.all([
        fetchIndexSeries("in", benchFrom, "NIFTY500"), fetchIndexSeries("us", benchFrom, "SP500"),
        base.inS.data.trades.length ? fetchCloses("in", benchFrom, sy(base.inS)) : null,
        base.usS.data.trades.length ? fetchCloses("us", benchFrom, sy(base.usS)) : null,
      ]);
      if (a && b) blendRaw = { a, b, ci: ci || {}, cu: cu || {} };
    }
  } else if (BENCHES[market] && base.s.data.trades.length) {
    const d = base.s.data.trades.map((r) => toDate(r.date)).filter(Boolean).sort((a, b) => a - b)[0];
    if (d) {
      const yearAgo = new Date(); yearAgo.setHours(0, 0, 0, 0); yearAgo.setFullYear(yearAgo.getFullYear() - 1); yearAgo.setDate(yearAgo.getDate() - 7);
      benchFrom = d < yearAgo ? d : yearAgo; setupBenchPicker();
      const syms = [...new Set(base.s.data.trades.map((r) => cleanSymbol(r.symbol)).filter(Boolean))];
      [benchSeries, myCloses] = await Promise.all([loadBench(benchId), fetchCloses(market, benchFrom, syms)]);
    }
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
