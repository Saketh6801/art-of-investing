import { loadTabs } from "./loader.js";
import { buildPortfolio, buildHistory, groupBy, portfolioCAGR } from "./data.js";
import { initCommon, showLoadState, fmt, tone, esc, wireSort } from "./ui.js";
import { donut, returnBars, valueLine } from "./charts.js";

initCommon();
const $ = (s) => document.querySelector(s);

(async () => {
  const state = await loadTabs(["trades", "prices", "history"]);
  showLoadState(state);
  if (state.failedAll) {
    document.querySelectorAll("td.empty, p.empty").forEach((e) => (e.textContent = "Couldn't load right now."));
    document.body.dataset.ready = "true";
    return;
  }
  const pf = buildPortfolio(state.data.trades, state.data.prices);
  const t = pf.totals;

  // Summary cards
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

  // Holdings table
  const table = $("#holdings");
  const render = (rows) => {
    table.querySelector("tbody").innerHTML = rows.length ? rows.map((h) => `
      <tr>
        <th scope="row"><span class="sym">${esc(h.symbol)}</span><span class="sub">${esc(h.name !== h.symbol ? h.name : h.sector)}</span></th>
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
  render(pf.holdings);
  wireSort(table, () => pf.holdings, render);

  // Allocation donut with Stock / Sector toggle
  const drawAlloc = (by) => {
    const items = by === "sector" ? groupBy(pf.holdings, "sector") : pf.holdings.map((h) => ({ label: h.symbol, value: h.value }));
    donut($("#alloc-chart"), $("#alloc-legend"), items, { centerLabel: by === "sector" ? "Sectors" : "Holdings" });
  };
  document.querySelectorAll("[data-alloc]").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("[data-alloc]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    drawAlloc(b.dataset.alloc);
  }));
  drawAlloc("stock");

  returnBars($("#returns-chart"), pf.holdings.map((h) => ({ label: h.symbol, sub: h.name !== h.symbol ? h.name : "", value: h.pnlPct, pnl: h.pnl })));

  // Value over time: History tab + today's live point
  const hist = buildHistory(state.data.history);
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

  // Data notes (skipped rows, missing prices) to help keep the sheet tidy
  if (pf.notes.length) {
    const n = $("#data-notes");
    n.hidden = false;
    n.querySelector("ul").innerHTML = pf.notes.map((x) => `<li>${esc(x)}</li>`).join("");
  }
  document.body.dataset.ready = "true";
})().catch((e) => {
  console.error(e);
  const el = document.querySelector("[data-load-state]");
  if (el) el.innerHTML = `<span class="badge warn">Error</span> Something went wrong loading the portfolio. Please refresh.`;
});

function setPnl(key, n, pct, sub) {
  const v = $(`[data-card=${key}]`);
  v.textContent = fmt.signedInr(n);
  v.className = "card-value " + tone(n);
  const s = $(`[data-card=${key}-sub]`);
  if (s) s.innerHTML = [pct !== null && pct !== undefined ? `<span class="${tone(pct)}">${fmt.pct(pct)}</span>` : "", sub ? esc(sub) : ""].filter(Boolean).join(" · ");
}
