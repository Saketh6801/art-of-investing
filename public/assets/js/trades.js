import { loadTabs } from "./loader.js";
import { buildPortfolio } from "./data.js";
import { initCommon, showLoadState, fmt, tone, esc, wireFilter } from "./ui.js";

initCommon();
const $ = (s) => document.querySelector(s);

(async () => {
  const state = await loadTabs(["trades", "prices"]);
  showLoadState(state);
  if (state.failedAll) {
    document.querySelectorAll("td.empty, p.empty").forEach((e) => (e.textContent = "Couldn't load right now."));
    document.body.dataset.ready = "true";
    return;
  }
  const pf = buildPortfolio(state.data.trades, state.data.prices);
  const trades = [...pf.trades, ...pf.dividends].sort((a, b) => b.date - a.date || b._i - a._i); // newest first
  const names = new Map(pf.holdings.map((h) => [h.symbol, h.name]));

  const tbody = $("#trades tbody");
  tbody.innerHTML = trades.map((t) => `
    <tr data-type="${t.type}" data-symbol="${esc(t.symbol)}" data-search="${esc([t.symbol, names.get(t.symbol), t.type, t.tranche, t.notes, fmt.date(t.date)].join(" ").toLowerCase())}">
      <td>${fmt.date(t.date)}</td>
      <th scope="row"><span class="sym">${esc(t.symbol)}</span>${names.get(t.symbol) && names.get(t.symbol) !== t.symbol ? `<span class="sub">${esc(names.get(t.symbol))}</span>` : ""}</th>
      <td><span class="pill ${t.type === "SELL" ? "sell" : "buy"}">${t.type === "BUY" ? "Buy" : t.type === "DIV" ? "Dividend" : "Sell"}</span></td>
      <td class="num">${t.type === "DIV" ? "" : fmt.qty(t.qty)}</td>
      <td class="num">${t.type === "DIV" ? "" : fmt.inr2(t.price)}</td>
      <td class="num">${fmt.inr(t.qty * t.price + (t.type === "BUY" ? t.fees : -t.fees))}</td>
      <td class="num ${tone(t.type === "DIV" ? t.amount : t.realized)}">${t.type === "SELL" ? fmt.signedInr(t.realized) : t.type === "DIV" ? fmt.signedInr(t.amount) : ""}</td>
      <td>${esc(t.tranche)}</td>
      <td class="notes">${esc(t.notes)}</td>
    </tr>`).join("") + `<tr class="empty-row" hidden><td colspan="9" class="empty">No trades match.</td></tr>`;
  if (!trades.length) tbody.innerHTML = `<tr><td colspan="9" class="empty">No trades logged yet.</td></tr>`;

  const symSel = $("#f-symbol");
  [...new Set(trades.map((t) => t.symbol))].sort().forEach((s) => symSel.insertAdjacentHTML("beforeend", `<option value="${esc(s)}">${esc(s)}</option>`));

  wireFilter({
    input: $("#f-search"),
    selects: [$("#f-type"), symSel],
    rows: () => tbody.querySelectorAll("tr:not(.empty-row)"),
    count: $("#f-count"),
    emptyRow: tbody.querySelector(".empty-row"),
  });

  const buys = pf.trades.filter((t) => t.type === "BUY").length;
  const divNote = pf.dividends.length ? ` · ${pf.dividends.length} dividend${pf.dividends.length === 1 ? "" : "s"} ${fmt.signedInr(pf.totals.dividends)}` : "";
  $("#trade-stats").textContent = `${pf.trades.length} trades · ${buys} buys · ${pf.trades.length - buys} sells · realized ${fmt.signedInr(pf.totals.realized)} (FIFO)${divNote}`;
  document.body.dataset.ready = "true";
})().catch((e) => {
  console.error(e);
  $("[data-load-state]").innerHTML = `<span class="badge warn">Error</span> Something went wrong loading trades. Please refresh.`;
});
