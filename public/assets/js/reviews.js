import { loadTabs } from "./loader.js";
import { byDateDesc, cleanSymbol, safeUrl, safeLink } from "./data.js";
import { initCommon, showLoadState, fmt, esc, wireFilter } from "./ui.js";

initCommon();
const $ = (s) => document.querySelector(s);

const links = (r) => {
  const out = [];
  const yt = safeUrl(r.youtube), ss = safeUrl(r.substack), rp = safeLink(r.report);
  if (rp) out.push(`<a class="link-chip pdf" href="${esc(rp)}"${rp.startsWith("/") ? "" : ' target="_blank" rel="noopener"'}>Read the full report</a>`);
  if (yt) out.push(`<a class="link-chip yt" href="${esc(yt)}" target="_blank" rel="noopener">Watch on YouTube</a>`);
  if (ss) out.push(`<a class="link-chip ss" href="${esc(ss)}" target="_blank" rel="noopener">Read on Substack</a>`);
  return out.join("");
};

(async () => {
  const state = await loadTabs(["reviews", "research"]);
  showLoadState(state);
  if (state.failedAll) {
    document.querySelectorAll("td.empty, p.empty").forEach((e) => (e.textContent = "Couldn't load right now."));
    document.body.dataset.ready = "true";
    return;
  }

  const reviews = byDateDesc(state.data.reviews);
  $("#reviews").innerHTML = reviews.length ? reviews.map((r) => `
    <article class="review">
      <p class="eyebrow">${r._date ? fmt.date(r._date) : ""}</p>
      <h3>${esc(r.title || "Portfolio review")}</h3>
      ${r.summary ? `<p>${esc(r.summary)}</p>` : ""}
      <div class="chips">${links(r)}</div>
    </article>`).join("")
    : `<p class="empty">The first biweekly review will appear here.</p>`;

  const research = byDateDesc(state.data.research);
  const statusOf = (r) => (r.status || "—").trim();
  const tbody = $("#research tbody");
  tbody.innerHTML = research.map((r) => {
    const st = statusOf(r);
    return `<tr data-status="${esc(st)}" data-search="${esc([r.symbol, r.title, r.summary, st].join(" ").toLowerCase())}">
      <td>${r._date ? fmt.date(r._date) : "—"}</td>
      <th scope="row"><span class="sym">${esc(cleanSymbol(r.symbol) || "—")}</span></th>
      <td><strong>${esc(r.title)}</strong>${r.summary ? `<span class="sub multiline">${esc(r.summary)}</span>` : ""}</td>
      <td><span class="pill status">${esc(st)}</span></td>
      <td class="chips">${links(r)}</td>
    </tr>`;
  }).join("") + `<tr class="empty-row" hidden><td colspan="5" class="empty">No research matches.</td></tr>`;
  if (!research.length) tbody.innerHTML = `<tr><td colspan="5" class="empty">No research notes yet.</td></tr>`;

  const sel = $("#f-status");
  [...new Set(research.map(statusOf))].sort().forEach((s) => sel.insertAdjacentHTML("beforeend", `<option value="${esc(s)}">${esc(s)}</option>`));
  wireFilter({ input: $("#f-search"), selects: [sel], rows: () => tbody.querySelectorAll("tr:not(.empty-row)"), count: $("#f-count"), emptyRow: tbody.querySelector(".empty-row") });
  document.body.dataset.ready = "true";
})().catch((e) => {
  console.error(e);
  $("[data-load-state]").innerHTML = `<span class="badge warn">Error</span> Something went wrong loading reviews. Please refresh.`;
});
