// US Basket page: fixed weights, monthly rebalance. Figures come from the price Worker (Yahoo Finance adjusted closes).
import { CONFIG } from "./config.js";
import { initCommon, fmt, esc, tone } from "./ui.js";
import { indexLine } from "./charts.js";
import { fetchLive, applyLive } from "./live.js";
import { loadTabs } from "./loader.js";
import { buildPortfolio } from "./data.js";

initCommon();
const $ = (k) => document.querySelector(`[data-b="${k}"]`);
const state = document.querySelector("[data-load-state]");
const toDate = (s) => new Date(`${s}T00:00:00`);
const setVal = (k, n) => { const e = $(k); if (!e) return; e.textContent = fmt.pct(n); e.className = `card-value ${tone(n)}`; };

async function getJSON(url, ms = 15000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { const r = await fetch(url, { signal: ctrl.signal }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json(); }
  finally { clearTimeout(t); }
}

function renderTable(b, bt, live) {
  const tbody = document.querySelector("#basket tbody");
  tbody.innerHTML = b.holdings.map((h) => {
    const y1 = bt?.components?.[h.symbol];
    const p = live?.prices?.[h.symbol], pc = live?.prevClose?.[h.symbol];
    const day = p && pc ? (p / pc - 1) * 100 : null;
    return `<tr><td><strong>${esc(h.name)}</strong><span class="holding-sym">${esc(h.symbol)}</span></td><td>${esc(h.type)}</td>
      <td class="num">${h.weight.toFixed(2)}%</td><td class="num ${tone(y1)}">${fmt.pct(y1)}</td><td class="num ${tone(day)}">${fmt.pct(day)}</td></tr>`;
  }).join("") + `<tr class="total-row"><td><strong>Total</strong></td><td></td><td class="num"><strong>100%</strong></td><td class="num ${tone(bt?.basketReturn)}"><strong>${fmt.pct(bt?.basketReturn)}</strong></td><td></td></tr>`;
}

async function main() {
  const b = await getJSON("/data/basket/basket.json");
  const inception = toDate(b.inception);
  $("inception").textContent = fmt.date(inception);
  renderTable(b, null, null);
  const base = String(CONFIG.livePrices || "").trim();
  const basketParam = b.holdings.map((h) => `${h.symbol}:${h.weight}`).join(",");
  const [bt, spx, live] = await Promise.all([
    getJSON(`${base}/?basket=${basketParam}&bench=${b.benchmark}`).catch((e) => (console.warn(e), null)),
    getJSON(`${base}/?index=${b.index20y}&years=20`).catch((e) => (console.warn(e), null)),
    fetchLive("us", b.holdings.map((h) => h.symbol)),
  ]);
  renderTable(b, bt, live);

  // Since inception: my real buys from the first one (18 Dec 2026), valued at today's prices.
  // Same figure as "Return since inception" on the US tab of the dashboard.
  let realDone = false;
  try {
    const s = await loadTabs(["trades", "prices"], "us");
    if (s?.data?.trades?.length) {
      const prices = s.data.prices.map((r) => ({ ...r }));
      applyLive(prices, s.data.trades, live);
      const t = buildPortfolio(s.data.trades, prices).totals;
      if (t.grossBought > 0) {
        setVal("since", (t.overall / t.grossBought) * 100);
        $("since-sub").textContent = `My real buys since ${fmt.date(inception)}: $${t.grossBought.toFixed(2)} put in, $${t.value.toFixed(2)} now`;
        realDone = true;
      }
    }
  } catch (e) { console.warn(e); }

  if (bt?.series?.length) {
    const pts = bt.series.map(([d, v, k]) => ({ date: toDate(d), basket: v, bench: k }));
    setVal("y1", bt.basketReturn);
    $("y1-sub").textContent = `${fmt.date(toDate(bt.start))} to ${fmt.date(toDate(bt.end))}, rebalanced monthly`;
    setVal("bench", bt.benchReturn);
    $("bench-sub").textContent = `Vanguard S&P 500 ETF (VOO), same dates`;
    $("y1-range").textContent = `Growth of 100 from ${fmt.date(toDate(bt.start))} to ${fmt.date(toDate(bt.end))}, backtested on today's weights`;
    indexLine(document.getElementById("y1-chart"), pts, [
      { key: "basket", name: "Basket", color: "--series-3" },
      { key: "bench", name: "S&P 500 (VOO)", color: "--series-1" },
    ], { label: "Basket versus S&P 500 over the last year" });
    // Fallback when the trades can't load: the model basket from the close on the inception day.
    const i0 = pts.findIndex((p) => p.date >= inception);
    if (realDone) { /* already set from my real buys */ }
    else if (i0 >= 0 && i0 < pts.length - 1) {
      setVal("since", (pts[pts.length - 1].basket / pts[i0].basket - 1) * 100);
      $("since-sub").textContent = `${fmt.date(pts[i0].date)} close to ${fmt.date(pts[pts.length - 1].date)} close`;
    } else {
      setVal("since", 0);
      $("since-sub").textContent = `Started ${fmt.date(inception)}. Counting from that day's close.`;
    }
  } else {
    document.getElementById("y1-chart").innerHTML = `<p class="empty">The 1-year figures couldn't load right now. Please refresh in a minute.</p>`;
  }

  if (spx?.series?.length) {
    $("spx").textContent = `${fmt.pct(spx.cagr)} a year`;
    $("spx").className = `card-value ${tone(spx.cagr)}`;
    $("spx-sub").textContent = `${fmt.pct(spx.totalReturn)} in total (${spx.multiple}×) since ${fmt.date(toDate(spx.start))}, dividends reinvested`;
    $("spx-range").textContent = `Growth of 100 from ${fmt.date(toDate(spx.start))} to ${fmt.date(toDate(spx.end))}, dividends reinvested (SPY ETF)`;
    indexLine(document.getElementById("spx-chart"), spx.series.map(([d, v]) => ({ date: toDate(d), spx: v })),
      [{ key: "spx", name: "S&P 500 (SPY)", color: "--series-1" }], { label: "S&P 500 over the last 20 years" });
  } else {
    document.getElementById("spx-chart").innerHTML = `<p class="empty">The 20-year figures couldn't load right now. Please refresh in a minute.</p>`;
  }

  const when = bt?.fetchedAt || spx?.fetchedAt;
  state.innerHTML = bt || spx
    ? `Figures from Yahoo Finance adjusted closes${when ? `, checked ${new Date(when).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : ""}. Past performance does not indicate future returns.`
    : `<span class="badge warn">Offline</span> The performance figures couldn't load right now. Please refresh in a minute.`;
  document.body.dataset.ready = "true";
}

main().catch((e) => { console.warn(e); state.innerHTML = `<span class="badge warn">Offline</span> The basket couldn't load right now. Please refresh in a minute.`; });
