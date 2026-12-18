// Dependency-free SVG charts: allocation donut, holdings return bars, value-over-time line.
// Colours come from CSS custom properties, so light/dark mode re-renders cleanly.
import { fmt, esc, tooltip } from "./ui.js";

const NS = "http://www.w3.org/2000/svg";
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
};
const series = () => Array.from({ length: 7 }, (_, i) => css(`--series-${i + 1}`));

/** Re-render on resize and theme change. */
function responsive(container, draw) {
  container._chartOff?.();
  let w = 0;
  const run = () => { container.innerHTML = ""; draw(container.clientWidth || 320); };
  const ro = typeof ResizeObserver !== "undefined"
    ? new ResizeObserver(() => { if (Math.abs(container.clientWidth - w) > 2) { w = container.clientWidth; run(); } })
    : null;
  ro?.observe(container);
  document.addEventListener("themechange", run);
  container._chartOff = () => { ro?.disconnect(); document.removeEventListener("themechange", run); };
  w = container.clientWidth; run();
}

/* ───────────── Donut: allocation ───────────── */
export function donut(container, legendEl, items, { centerLabel = "Holdings" } = {}) {
  const total = items.reduce((s, d) => s + d.value, 0);
  if (!(total > 0)) { container.innerHTML = `<p class="empty">No holdings yet.</p>`; legendEl.innerHTML = ""; return; }
  // Fixed categorical order; anything past 7 folds into "Other" (never a generated hue).
  let slices = items.slice(0, 7);
  if (items.length > 7) slices = items.slice(0, 6).concat({ label: "Other", value: items.slice(6).reduce((s, d) => s + d.value, 0), other: true });
  const tip = tooltip();

  responsive(container, (w) => {
    const size = Math.min(w, 260);
    const r = size / 2, inner = r * 0.64, cx = r, cy = r;
    const colors = series();
    const svg = el("svg", { viewBox: `0 0 ${size} ${size}`, width: size, height: size, role: "img", "aria-label": "Allocation by " + centerLabel.toLowerCase() }, container);
    let a0 = -Math.PI / 2;
    slices.forEach((d, i) => {
      const frac = d.value / total;
      const a1 = a0 + frac * Math.PI * 2;
      const color = d.other ? css("--series-other") : colors[i];
      const path = frac >= 0.9999 ? ring(cx, cy, r, inner) : arc(cx, cy, r, inner, a0, a1);
      const p = el("path", { d: path, fill: color, stroke: css("--surface"), "stroke-width": 2, class: "mark", tabindex: 0 }, svg);
      const html = `<strong>${esc(d.label)}</strong><br>${fmt.inr(d.value)} · ${fmt.plainPct(frac * 100)}`;
      p.addEventListener("pointermove", (e) => tip.show(html, e.clientX, e.clientY));
      p.addEventListener("pointerleave", () => tip.hide());
      p.addEventListener("focus", () => { const b = p.getBoundingClientRect(); tip.show(html, b.left + b.width / 2, b.top); });
      p.addEventListener("blur", () => tip.hide());
      a0 = a1;
    });
    const t1 = el("text", { x: cx, y: cy - 4, "text-anchor": "middle", class: "donut-value" }, svg);
    t1.textContent = String(items.length);
    const t2 = el("text", { x: cx, y: cy + 16, "text-anchor": "middle", class: "donut-label" }, svg);
    t2.textContent = centerLabel;
  });

  legendEl.innerHTML = slices.map((d, i) => `
    <li><span class="swatch" style="background:${d.other ? "var(--series-other)" : `var(--series-${i + 1})`}"></span>
      <span class="legend-name">${esc(d.label)}</span>
      <span class="legend-val">${fmt.plainPct((d.value / total) * 100)}</span></li>`).join("");
}

function arc(cx, cy, r, ir, a0, a1) {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const p = (rad, a) => `${cx + rad * Math.cos(a)},${cy + rad * Math.sin(a)}`;
  return `M${p(r, a0)} A${r},${r} 0 ${large} 1 ${p(r, a1)} L${p(ir, a1)} A${ir},${ir} 0 ${large} 0 ${p(ir, a0)} Z`;
}
function ring(cx, cy, r, ir) {
  return `M${cx - r},${cy} a${r},${r} 0 1,0 ${2 * r},0 a${r},${r} 0 1,0 ${-2 * r},0 Z M${cx - ir},${cy} a${ir},${ir} 0 1,1 ${2 * ir},0 a${ir},${ir} 0 1,1 ${-2 * ir},0 Z`;
}

/* ───────────── Bars: return % per holding (diverging from 0) ───────────── */
export function returnBars(container, items) {
  // items: [{label, sub, value (pct or null), pnl}]
  const data = items.filter((d) => typeof d.value === "number" && Number.isFinite(d.value)).sort((a, b) => b.value - a.value);
  const skipped = items.length - data.length;
  if (!data.length) { container.innerHTML = `<p class="empty">Returns show once live prices load.</p>`; return; }
  const tip = tooltip();

  responsive(container, (w) => {
    const band = 34, bar = 20, labelW = Math.min(110, w * 0.28), valW = 64;
    const h = data.length * band + 8;
    const plotL = labelW + 8, plotR = w - valW;
    const min = Math.min(0, ...data.map((d) => d.value)), max = Math.max(0, ...data.map((d) => d.value));
    const span = max - min || 1;
    const x = (v) => plotL + ((v - min) / span) * (plotR - plotL);
    const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: "img", "aria-label": "Return on each holding, percent" }, container);
    const zero = x(0);
    data.forEach((d, i) => {
      const y = i * band + (band - bar) / 2 + 4;
      const lab = el("text", { x: labelW, y: y + bar / 2 + 4, "text-anchor": "end", class: "axis-label strong" }, svg);
      lab.textContent = d.label;
      const xv = x(d.value), pos = d.value >= 0;
      const left = Math.min(zero, xv), width = Math.max(Math.abs(xv - zero), 1.5);
      const p = el("path", { d: roundedBar(left, y, width, bar, pos ? "right" : "left"), fill: pos ? css("--pos-mark") : css("--neg-mark"), class: "mark", tabindex: 0 }, svg);
      const html = `<strong>${esc(d.label)}</strong>${d.sub ? " · " + esc(d.sub) : ""}<br>${fmt.pct(d.value)} · ${fmt.signedInr(d.pnl)}`;
      p.addEventListener("pointermove", (e) => tip.show(html, e.clientX, e.clientY));
      p.addEventListener("pointerleave", () => tip.hide());
      p.addEventListener("focus", () => { const b = p.getBoundingClientRect(); tip.show(html, b.left + b.width / 2, b.top); });
      p.addEventListener("blur", () => tip.hide());
      const vt = el("text", { x: pos ? xv + 6 : xv - 6, y: y + bar / 2 + 4, "text-anchor": pos ? "start" : "end", class: "value-label" }, svg);
      // Keep negative labels from colliding with the symbol labels
      if (!pos && xv - 6 - 48 < plotL) { vt.setAttribute("x", zero + 6); vt.setAttribute("text-anchor", "start"); }
      vt.textContent = fmt.pct(d.value);
    });
    el("line", { x1: zero, x2: zero, y1: 2, y2: h - 2, class: "baseline" }, svg);
  });
  if (skipped) container.insertAdjacentHTML("afterend", `<p class="chart-note">${skipped} holding${skipped > 1 ? "s" : ""} without a live price ${skipped > 1 ? "are" : "is"} left out.</p>`);
}

function roundedBar(x, y, w, h, end) {
  const r = Math.min(4, w, h / 2);
  if (end === "right") return `M${x},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h - r} Q${x + w},${y + h} ${x + w - r},${y + h} H${x} Z`;
  return `M${x + w},${y} H${x + r} Q${x},${y} ${x},${y + r} V${y + h - r} Q${x},${y + h} ${x + r},${y + h} H${x + w} Z`;
}

/* ───────────── Line: Total invested vs current value over time ───────────── */
export function valueLine(container, points) {
  // points: [{date, invested, value, live?}]
  if (points.length < 1) { container.innerHTML = `<p class="empty">The chart fills in as you log reviews in the History tab.</p>`; return; }
  const tip = tooltip();
  const defs = [
    { key: "value", name: "Current value", color: "--series-3" },
    { key: "invested", name: "Total invested", color: "--series-1" },
  ];

  responsive(container, (w) => {
    const h = Math.max(220, Math.min(300, w * 0.5));
    const m = { t: 16, r: 16, b: 28, l: 58 };
    const t0 = points[0].date.getTime(), t1 = points[points.length - 1].date.getTime();
    const tSpan = t1 - t0 || 86400000;
    const vals = points.flatMap((p) => [p.value, p.invested]);
    const [lo, hi, ticks] = niceScale(Math.min(...vals), Math.max(...vals));
    const x = (t) => (points.length === 1 ? (m.l + w - m.r) / 2 : m.l + ((t - t0) / tSpan) * (w - m.l - m.r));
    const y = (v) => m.t + (1 - (v - lo) / (hi - lo || 1)) * (h - m.t - m.b);
    const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: "img", "aria-label": "Total invested and current value over time" }, container);

    ticks.forEach((v) => {
      el("line", { x1: m.l, x2: w - m.r, y1: y(v), y2: y(v), class: "grid" }, svg);
      const t = el("text", { x: m.l - 8, y: y(v) + 4, "text-anchor": "end", class: "axis-label" }, svg);
      t.textContent = fmt.inrCompact(v);
    });
    xTicks(points, w - m.l - m.r).forEach((p) => {
      const t = el("text", { x: x(p.date.getTime()), y: h - 8, "text-anchor": "middle", class: "axis-label" }, svg);
      t.textContent = p.date.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
    });

    // Area wash under current value
    const vPath = points.map((p, i) => `${i ? "L" : "M"}${x(p.date.getTime())},${y(p.value)}`).join(" ");
    if (points.length > 1) el("path", { d: `${vPath} L${x(t1)},${h - m.b} L${x(t0)},${h - m.b} Z`, fill: css("--series-3"), opacity: 0.1 }, svg);

    defs.forEach((s) => {
      const d = points.map((p, i) => `${i ? "L" : "M"}${x(p.date.getTime())},${y(p[s.key])}`).join(" ");
      if (points.length > 1) el("path", { d, fill: "none", stroke: css(s.color), "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
      const last = points[points.length - 1];
      el("circle", { cx: x(t1), cy: y(last[s.key]), r: 4.5, fill: css(s.color), stroke: css("--surface"), "stroke-width": 2 }, svg);
    });

    // Crosshair + tooltip
    const cross = el("line", { y1: m.t, y2: h - m.b, class: "crosshair", visibility: "hidden" }, svg);
    const dots = defs.map((s) => el("circle", { r: 4.5, fill: css(s.color), stroke: css("--surface"), "stroke-width": 2, visibility: "hidden" }, svg));
    const hit = el("rect", { x: m.l, y: m.t, width: Math.max(0, w - m.l - m.r), height: Math.max(0, h - m.t - m.b), fill: "transparent" }, svg);
    const nearest = (cx) => points.reduce((best, p) => (Math.abs(x(p.date.getTime()) - cx) < Math.abs(x(best.date.getTime()) - cx) ? p : best), points[0]);
    hit.addEventListener("pointermove", (e) => {
      const b = svg.getBoundingClientRect();
      const p = nearest(((e.clientX - b.left) / b.width) * w);
      const px = x(p.date.getTime());
      cross.setAttribute("x1", px); cross.setAttribute("x2", px); cross.setAttribute("visibility", "visible");
      defs.forEach((s, i) => { dots[i].setAttribute("cx", px); dots[i].setAttribute("cy", y(p[s.key])); dots[i].setAttribute("visibility", "visible"); });
      const gain = p.value - p.invested;
      tip.show(`<strong>${fmt.date(p.date)}${p.live ? " (today)" : ""}</strong><br>
        <span class="key" style="background:var(--series-3)"></span>Current value ${fmt.inr(p.value)}<br>
        <span class="key" style="background:var(--series-1)"></span>Total invested ${fmt.inr(p.invested)}<br>
        <span class="${gain >= 0 ? "pos" : "neg"}">${fmt.signedInr(gain)}</span>`, e.clientX, e.clientY);
    });
    hit.addEventListener("pointerleave", () => { cross.setAttribute("visibility", "hidden"); dots.forEach((d) => d.setAttribute("visibility", "hidden")); tip.hide(); });
  });
}

function niceScale(min, max) {
  if (min === max) { min = min * 0.9; max = max * 1.1 || 1; }
  const pad = (max - min) * 0.08;
  min = Math.max(0, min - pad); max = max + pad;
  const raw = (max - min) / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => s >= raw) || raw;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(v);
  return [lo, hi, ticks];
}
function xTicks(points, width) {
  const n = Math.max(2, Math.min(6, Math.floor(width / 80)));
  if (points.length <= n) return points;
  const out = [];
  for (let i = 0; i < n; i++) out.push(points[Math.round((i * (points.length - 1)) / (n - 1))]);
  return out;
}

/* ───────────── Line: growth of 100 for one or more series (US Basket page) ───────────── */
export function indexLine(container, points, defs, { label = "Growth of 100", splitAt = null } = {}) {
  // points: [{date, <key>: number}], defs: [{key, name, color}]
  if (points.length < 2) { container.innerHTML = `<p class="empty">Not enough data yet.</p>`; return; }
  const tip = tooltip();
  const nf = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
  responsive(container, (w) => {
    const h = Math.max(220, Math.min(300, w * 0.5));
    const m = { t: splitAt ? 26 : 16, r: 16, b: 28, l: 48 };
    const sT = splitAt ? splitAt.getTime() : null;
    const t0 = points[0].date.getTime(), t1 = Math.max(points[points.length - 1].date.getTime(), sT ?? 0);
    const vals = points.flatMap((p) => defs.map((s) => p[s.key]));
    const [lo, hi, ticks] = niceScale(Math.min(...vals), Math.max(...vals));
    const x = (t) => m.l + ((t - t0) / (t1 - t0 || 1)) * (w - m.l - m.r);
    const y = (v) => m.t + (1 - (v - lo) / (hi - lo || 1)) * (h - m.t - m.b);
    const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: "img", "aria-label": label }, container);
    if (sT !== null) {
      // Shade the backtest stretch and mark the inception day.
      const sx = Math.min(w - m.r, Math.max(m.l, x(sT)));
      el("rect", { x: m.l, y: m.t, width: Math.max(0, sx - m.l), height: Math.max(0, h - m.t - m.b), class: "bt-shade" }, svg);
      el("line", { x1: sx, x2: sx, y1: m.t - 6, y2: h - m.b, class: "inception-line" }, svg);
      const nearRight = sx > w - m.r - 70;
      const it = el("text", { x: nearRight ? sx - 6 : sx + 6, y: m.t - 10, "text-anchor": nearRight ? "end" : "start", class: "axis-label inception-label" }, svg);
      it.textContent = "Inception";
      if (sx - m.l > 90) {
        const bt = el("text", { x: m.l + 8, y: m.t + 14, class: "axis-label" }, svg);
        bt.textContent = "Backtest";
      }
    }
    ticks.forEach((v) => {
      el("line", { x1: m.l, x2: w - m.r, y1: y(v), y2: y(v), class: "grid" }, svg);
      const t = el("text", { x: m.l - 8, y: y(v) + 4, "text-anchor": "end", class: "axis-label" }, svg);
      t.textContent = nf.format(v);
    });
    const long = t1 - t0 > 3 * 365 * 86400000;
    xTicks(points, w - m.l - m.r).forEach((p) => {
      const t = el("text", { x: x(p.date.getTime()), y: h - 8, "text-anchor": "middle", class: "axis-label" }, svg);
      t.textContent = long ? String(p.date.getFullYear()) : p.date.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
    });
    if (lo < 100 && hi > 100) el("line", { x1: m.l, x2: w - m.r, y1: y(100), y2: y(100), class: "grid", "stroke-dasharray": "4 4" }, svg);
    defs.slice().reverse().forEach((s) => {
      const d = points.map((p, i) => `${i ? "L" : "M"}${x(p.date.getTime())},${y(p[s.key])}`).join(" ");
      el("path", { d, fill: "none", stroke: css(s.color), "stroke-width": s.width || 2, "stroke-linejoin": "round", "stroke-linecap": "round", ...(s.dash ? { "stroke-dasharray": s.dash } : {}) }, svg);
      el("circle", { cx: x(t1), cy: y(points[points.length - 1][s.key]), r: 4.5, fill: css(s.color), stroke: css("--surface"), "stroke-width": 2 }, svg);
    });
    const cross = el("line", { y1: m.t, y2: h - m.b, class: "crosshair", visibility: "hidden" }, svg);
    const dots = defs.map((s) => el("circle", { r: 4.5, fill: css(s.color), stroke: css("--surface"), "stroke-width": 2, visibility: "hidden" }, svg));
    const hit = el("rect", { x: m.l, y: m.t, width: Math.max(0, w - m.l - m.r), height: Math.max(0, h - m.t - m.b), fill: "transparent" }, svg);
    const nearest = (cx) => points.reduce((best, p) => (Math.abs(x(p.date.getTime()) - cx) < Math.abs(x(best.date.getTime()) - cx) ? p : best), points[0]);
    hit.addEventListener("pointermove", (e) => {
      const b = svg.getBoundingClientRect();
      const p = nearest(((e.clientX - b.left) / b.width) * w);
      const px = x(p.date.getTime());
      cross.setAttribute("x1", px); cross.setAttribute("x2", px); cross.setAttribute("visibility", "visible");
      defs.forEach((s, i) => { dots[i].setAttribute("cx", px); dots[i].setAttribute("cy", y(p[s.key])); dots[i].setAttribute("visibility", "visible"); });
      tip.show(`<strong>${fmt.date(p.date)}</strong>${sT !== null && p.date.getTime() < sT ? " (backtest)" : ""}` + defs.map((s) => `<br><span class="key" style="background:var(${s.color})"></span>${esc(s.name)} ${nf.format(p[s.key])}`).join(""), e.clientX, e.clientY);
    });
    hit.addEventListener("pointerleave", () => { cross.setAttribute("visibility", "hidden"); dots.forEach((d) => d.setAttribute("visibility", "hidden")); tip.hide(); });
  });
}
