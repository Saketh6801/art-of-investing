// Fetches the published Google Sheet tabs on page load.
// If Google is slow or unreachable, the last good copy saved in this browser is used.
import { CONFIG } from "./config.js";
import { parseCSV, rowsToObjects, SCHEMAS } from "./data.js";
import { getMarket } from "./market.js";

const CACHE_KEY = "aoi-sheet-cache-v2";
const TIMEOUT_MS = 12000;

const sheetsFor = (m) => CONFIG.sheets[m] || {};
export const isDemo = (m = getMarket()) => !Object.values(sheetsFor(m)).some((u) => String(u || "").trim());

async function fetchText(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    // A private or unpublished sheet returns an HTML sign-in page, not CSV.
    if (/^\s*<(!doctype|html)/i.test(text)) throw new Error("not CSV (is the tab published to the web?)");
    return text;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Load the requested tabs. Returns { data: {tab: rows[]}, demo, stale, savedAt, errors }.
 * Tabs that fail are returned as [] so the page still renders.
 */
export async function loadTabs(tabs) {
  const market = getMarket();
  const demo = isDemo(market);
  const cache = readCache();
  const out = { data: {}, market, demo, stale: false, savedAt: null, errors: [] };
  await Promise.all(
    tabs.map(async (tab) => {
      // Until the sheet is connected the site shows an empty portfolio (no sample data).
      const url = demo ? "" : String(sheetsFor(market)[tab] || "").trim();
      const ck = `${market}:${tab}`;
      if (!url) { out.data[tab] = []; return; }
      try {
        const text = await fetchText(url);
        out.data[tab] = rowsToObjects(parseCSV(text), SCHEMAS[tab]);
        if (!demo) cache.tabs[ck] = { text, at: Date.now() };
      } catch (e) {
        const saved = !demo && cache.tabs[ck];
        if (saved) {
          out.data[tab] = rowsToObjects(parseCSV(saved.text), SCHEMAS[tab]);
          out.stale = true;
          out.savedAt = Math.min(out.savedAt ?? Infinity, saved.at);
        } else out.data[tab] = [];
        out.errors.push(`${tab}: ${e.message || e}`);
      }
    })
  );
  if (!demo) writeCache(cache);
  out.failedAll = out.errors.length === tabs.length && !out.stale;
  out.empty = !out.errors.length && tabs.every((t) => !(out.data[t] || []).length);
  return out;
}

function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || { tabs: {} }; } catch { return { tabs: {} }; }
}
function writeCache(c) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch { /* storage full or blocked */ }
}
