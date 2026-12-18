// Shared UI: formatting, theme toggle, header/footer links, notices, tooltips.
import { CONFIG } from "./config.js";
import { safeUrl } from "./data.js";
import { getMarket, MARKETS, initMarketTabs } from "./market.js";

// Money is shown in the active market's currency: rupees on India tabs, dollars on US tabs.
// (The fmt.inr* names are kept so the page scripts don't change.)
const mk = MARKETS[getMarket()];
const inr = new Intl.NumberFormat(mk.locale, { style: "currency", currency: mk.currency, maximumFractionDigits: mk.currency === "USD" ? 2 : 0 });
const inr2 = new Intl.NumberFormat(mk.locale, { style: "currency", currency: mk.currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inrCompact = new Intl.NumberFormat(mk.locale, { style: "currency", currency: mk.currency, notation: "compact", maximumFractionDigits: 1 });
const num = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
const qtySmall = new Intl.NumberFormat("en-IN", { maximumSignificantDigits: 4 }); // fractional US shares
const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });

const ok = (n) => typeof n === "number" && Number.isFinite(n);
export const fmt = {
  inr: (n) => (ok(n) ? inr.format(n) : "—"),
  inr2: (n) => (ok(n) ? inr2.format(n) : "—"),
  inrCompact: (n) => (ok(n) ? inrCompact.format(n) : "—"),
  signedInr: (n) => (ok(n) ? (n > 0 ? "+" : n < 0 ? "−" : "") + inr.format(Math.abs(n)) : "—"),
  pct: (n) => (ok(n) ? (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "%" : "—"),
  plainPct: (n) => (ok(n) ? n.toFixed(1) + "%" : "—"),
  qty: (n) => (ok(n) ? (Math.abs(n) > 0 && Math.abs(n) < 1 ? qtySmall.format(n) : num.format(n)) : "—"),
  date: (d) => (d instanceof Date && !isNaN(d) ? dateFmt.format(d) : "—"),
};
export const tone = (n) => (ok(n) ? (n > 0 ? "pos" : n < 0 ? "neg" : "flat") : "flat");

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/* Theme: light by default; the toggle remembers the choice. */
export function initTheme() {
  const btn = document.querySelector("[data-theme-toggle]");
  if (!btn) return;
  const sync = () => {
    const dark = document.documentElement.dataset.theme === "dark";
    btn.setAttribute("aria-pressed", String(dark));
    btn.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
  };
  sync();
  btn.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("aoi-theme", next); } catch {}
    sync();
    document.dispatchEvent(new CustomEvent("themechange"));
  });
}

/* Fill every element marked data-link="youtube|substack" from config; hide if unset. */
export function initLinks() {
  const links = { youtube: safeUrl(CONFIG.youtubeChannel), substack: safeUrl(CONFIG.substack) };
  document.querySelectorAll("[data-link]").forEach((a) => {
    const url = links[a.dataset.link];
    if (url) a.href = url;
    else a.hidden = true;
  });
  const y = document.querySelector("[data-year]");
  if (y) y.textContent = String(new Date().getFullYear());
  const nav = document.querySelector(".nav-toggle");
  if (nav) nav.addEventListener("click", () => {
    const open = document.body.classList.toggle("nav-open");
    nav.setAttribute("aria-expanded", String(open));
  });
}

/* Status line under the page title: not connected yet, stale copy, or load errors. */
export function showLoadState(state, el = document.querySelector("[data-load-state]")) {
  if (!el) return;
  const parts = [];
  if (state.market === "us" && state.empty && !state.failedAll) {
    el.innerHTML = `<span class="badge">Starts ${esc(CONFIG.usStart)}</span> The US portfolio starts in ${esc(CONFIG.usStart)}. Holdings and trades will show here, in US dollars, from the first buy.`;
    return;
  }
  if (state.failedAll) parts.push(`<span class="badge warn">Offline</span> The portfolio couldn't be loaded right now. Please refresh in a minute.`);
  else if (state.demo) parts.push(`<span class="badge">Coming soon</span> The first trades will show here soon.`);
  else if (state.stale) parts.push(`<span class="badge warn">Saved copy</span> The sheet couldn't be reached, so this shows the copy saved on ${fmt.date(new Date(state.savedAt))}.`);
  else if (state.errors.length) parts.push(`<span class="badge warn">Partial</span> Some data couldn't load. Refresh to try again.`);
  else parts.push(`Updated from the sheet ${new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}. Prices can lag the market by up to 20 minutes.`);
  if (state.errors.length) console.warn("[Art of Investing] data load:", state.errors);
  el.innerHTML = parts.join(" ");
}

/* One shared tooltip element for charts. */
let tipEl;
export function tooltip() {
  if (!tipEl) {
    tipEl = document.createElement("div");
    tipEl.className = "chart-tip";
    tipEl.setAttribute("role", "status");
    tipEl.hidden = true;
    document.body.appendChild(tipEl);
  }
  return {
    show(html, x, y) {
      tipEl.innerHTML = html;
      tipEl.hidden = false;
      const r = tipEl.getBoundingClientRect();
      const left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x + 14));
      const top = y - r.height - 12 < 8 ? y + 16 : y - r.height - 12;
      tipEl.style.transform = `translate(${left}px, ${top}px)`;
    },
    hide() { tipEl.hidden = true; },
  };
}

/* Search + select filtering for a rendered table. */
export function wireFilter({ input, selects = [], rows, count, emptyRow }) {
  const apply = () => {
    const q = (input?.value || "").trim().toLowerCase();
    let shown = 0;
    rows().forEach((tr) => {
      const text = tr.dataset.search || tr.textContent.toLowerCase();
      const okQ = !q || q.split(/\s+/).every((w) => text.includes(w));
      const okS = selects.every((s) => !s.value || tr.dataset[s.dataset.filter] === s.value);
      tr.hidden = !(okQ && okS);
      if (!tr.hidden) shown++;
    });
    if (count) count.textContent = `${shown} shown`;
    if (emptyRow) emptyRow.hidden = shown > 0;
  };
  input?.addEventListener("input", apply);
  selects.forEach((s) => s.addEventListener("change", apply));
  apply();
  return apply;
}

/* Sortable table headers (click or Enter on a th with data-sort). */
export function wireSort(table, getRows, render) {
  let key = null, dir = -1;
  table.querySelectorAll("th[data-sort]").forEach((th) => {
    th.tabIndex = 0;
    const go = () => {
      const k = th.dataset.sort;
      dir = key === k ? -dir : th.dataset.dir === "asc" ? 1 : -1;
      key = k;
      table.querySelectorAll("th[data-sort]").forEach((t) => t.removeAttribute("aria-sort"));
      th.setAttribute("aria-sort", dir === 1 ? "ascending" : "descending");
      const rows = [...getRows()].sort((a, b) => {
        const x = a[k], y = b[k];
        if (x === null || x === undefined) return 1;
        if (y === null || y === undefined) return -1;
        return (x > y ? 1 : x < y ? -1 : 0) * dir;
      });
      render(rows);
    };
    th.addEventListener("click", go);
    th.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
  });
}

export function initCommon() {
  initMarketTabs();
  initTheme();
  initLinks();
}
