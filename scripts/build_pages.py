#!/usr/bin/env python3
"""Regenerates the static HTML shells in public/ (header, footer, SEO tags).

You never need this to add trades or reviews — those come from the Google Sheet.
Run it only if you change the site's layout text:  python3 scripts/build_pages.py
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "public"
SITE = "https://www.artofinvesting.online"
NAME = "Art of Investing — Zero to Portfolio"
SHORT_DISCLAIMER = (
    "Educational content only. I am not a SEBI-registered investment adviser or research analyst. "
    "Nothing here is a recommendation to buy or sell any security. Do your own research."
)

LOGO = """<svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#047857"/><rect x="7" y="17" width="4" height="8" rx="1.5" fill="#fff" opacity=".7"/><rect x="14" y="12" width="4" height="13" rx="1.5" fill="#fff" opacity=".85"/><rect x="21" y="7" width="4" height="18" rx="1.5" fill="#fff"/></svg>"""

SUN = '<svg class="theme-light-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
MOON = '<svg class="theme-dark-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'
MENU = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'

NAV = [("/", "Dashboard", "index"), ("/trades", "Trades", "trades"), ("/reviews", "Reviews &amp; Research", "reviews"), ("/about", "About &amp; Rules", "about")]


def page(slug, path, title, description, body, script=None, strip=True):
    url = SITE + path
    full_title = NAME if slug == "index" else f"{title} · {NAME}"
    nav = "\n".join(
        f'        <a href="{href}"{" aria-current=\"page\"" if s == slug else ""}>{label}</a>' for href, label, s in NAV
    )
    strip_html = (
        f"""  <div class="disclaimer-strip" role="note"><div class="wrap"><strong>Educational only.</strong> Not a SEBI-registered adviser; not investment advice. <a href="/about#disclaimer">Read the full disclaimer</a>.</div></div>\n"""
        if strip else ""
    )
    jsonld = (
        f'<script type="application/ld+json">{{"@context":"https://schema.org","@type":"WebSite","name":"{NAME}","url":"{SITE}/"}}</script>'
        if slug == "index" else ""
    )
    return f"""<!doctype html>
<html lang="en-IN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{full_title}</title>
  <meta name="description" content="{description}">
  <link rel="canonical" href="{url}">
  <meta name="theme-color" content="#047857">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="{NAME}">
  <meta property="og:title" content="{full_title}">
  <meta property="og:description" content="{description}">
  <meta property="og:url" content="{url}">
  <meta property="og:image" content="{SITE}/og-image.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:locale" content="en_IN">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{full_title}">
  <meta name="twitter:description" content="{description}">
  <meta name="twitter:image" content="{SITE}/og-image.png">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <script>try{{var t=localStorage.getItem("aoi-theme");if(t)document.documentElement.dataset.theme=t}}catch(e){{}}</script>
  <link rel="stylesheet" href="/assets/css/styles.css">
  {jsonld}
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-header">
    <div class="wrap">
      <a class="brand" href="/" aria-label="{NAME}, home">
        {LOGO}
        <span class="brand-text"><span class="brand-name">Art of Investing</span><span class="brand-tag">Zero to Portfolio</span></span>
      </a>
      <nav class="nav" id="site-nav" aria-label="Main">
{nav}
      </nav>
      <button class="icon-btn theme-toggle" type="button" data-theme-toggle aria-pressed="false" aria-label="Switch to dark mode">{SUN}{MOON}</button>
      <button class="icon-btn nav-toggle" type="button" aria-controls="site-nav" aria-expanded="false" aria-label="Menu">{MENU}</button>
    </div>
  </header>
{strip_html}  <main id="main">
    <div class="wrap">
{body}
    </div>
  </main>
  <footer class="site-footer">
    <div class="wrap">
      <div class="footer-top">
        <div>© <span data-year></span> Art of Investing</div>
        <div class="footer-links">
          <a data-link="youtube" href="#" target="_blank" rel="noopener">YouTube</a>
          <a data-link="substack" href="#" target="_blank" rel="noopener">Substack</a>
          <a href="/about#disclaimer">Disclaimer</a>
        </div>
      </div>
      <p class="footer-disclaimer"><strong>Disclaimer:</strong> {SHORT_DISCLAIMER} Investing in securities is subject to market risks; read all related documents carefully. Past performance does not indicate future returns.</p>
    </div>
  </footer>
{f'  <script type="module" src="/assets/js/{script}.js"></script>' if script else '  <script type="module">import {initCommon} from "/assets/js/ui.js"; initCommon();</script>'}
</body>
</html>
"""


DASHBOARD = """      <div class="page-head">
        <p class="eyebrow">Live portfolio journal</p>
        <h1>Building a portfolio from ₹0, in public</h1>
        <p class="lede">Every holding, staged buy and booked profit, tracked straight from my investing sheet. Prices are Indian equities on NSE.</p>
        <p class="load-state" data-load-state aria-live="polite">Loading the portfolio…</p>
      </div>

      <section class="cards" aria-label="Portfolio summary">
        <div class="card hero"><p class="card-label">Current value</p><p class="card-value" data-card="value">—</p><p class="card-sub" data-card="value-sub"></p></div>
        <div class="card"><p class="card-label">Invested (open positions)</p><p class="card-value" data-card="invested">—</p><p class="card-sub" data-card="invested-sub"></p></div>
        <div class="card"><p class="card-label">Unrealized P&amp;L</p><p class="card-value" data-card="unrealized">—</p><p class="card-sub" data-card="unrealized-sub"></p></div>
        <div class="card"><p class="card-label">Realized P&amp;L</p><p class="card-value" data-card="realized">—</p><p class="card-sub" data-card="realized-sub"></p></div>
      </section>
      <p class="overall-line">Overall P&amp;L <strong data-card="overall">—</strong> <span class="muted">(realized + unrealized)</span><span data-card="last-trade"></span></p>

      <section class="panel" aria-labelledby="h-holdings">
        <div class="panel-head"><div><h2 id="h-holdings">Holdings</h2><p class="panel-sub">Average cost includes buy charges. Tap a column to sort.</p></div></div>
        <div class="table-wrap">
          <table id="holdings">
            <thead><tr>
              <th scope="col" data-sort="symbol" data-dir="asc">Stock</th>
              <th scope="col" class="num" data-sort="qty">Qty</th>
              <th scope="col" class="num" data-sort="avgCost">Avg cost</th>
              <th scope="col" class="num" data-sort="price">LTP</th>
              <th scope="col" class="num" data-sort="invested">Invested</th>
              <th scope="col" class="num" data-sort="value">Value</th>
              <th scope="col" class="num" data-sort="pnlPct">P&amp;L</th>
              <th scope="col" class="num" data-sort="weight">Weight</th>
            </tr></thead>
            <tbody><tr><td colspan="8" class="empty">Loading…</td></tr></tbody>
          </table>
        </div>
      </section>

      <div class="grid-2">
        <section class="panel" aria-labelledby="h-alloc">
          <div class="panel-head">
            <div><h2 id="h-alloc">Allocation</h2><p class="panel-sub">Share of current value</p></div>
            <div class="seg" role="group" aria-label="Group allocation by">
              <button type="button" data-alloc="stock" aria-pressed="true">Stock</button>
              <button type="button" data-alloc="sector" aria-pressed="false">Sector</button>
            </div>
          </div>
          <div class="alloc"><div class="alloc-chart chart" id="alloc-chart"></div><ul class="legend" id="alloc-legend"></ul></div>
        </section>
        <section class="panel" aria-labelledby="h-returns">
          <div class="panel-head"><div><h2 id="h-returns">Return by holding</h2><p class="panel-sub">Unrealized gain or loss on cost</p></div></div>
          <div class="chart" id="returns-chart"></div>
        </section>
      </div>

      <section class="panel" aria-labelledby="h-history">
        <div class="panel-head">
          <div><h2 id="h-history">Portfolio value over time</h2><p class="panel-sub">Logged at each biweekly review, plus today</p></div>
          <div class="line-legend" aria-hidden="true"><span><i style="background:var(--series-3)"></i>Current value</span><span><i style="background:var(--series-1)"></i>Total invested</span></div>
        </div>
        <div class="chart" id="history-chart"></div>
        <details class="table-view"><summary>Show as a table</summary>
          <div class="table-wrap"><table id="history-table"><thead><tr><th scope="col">Date</th><th scope="col" class="num">Total invested</th><th scope="col" class="num">Current value</th><th scope="col" class="num">Gain</th></tr></thead><tbody></tbody></table></div>
        </details>
      </section>

      <section class="panel" aria-labelledby="h-realized">
        <div class="panel-head"><div><h2 id="h-realized">Booked profits</h2><p class="panel-sub">Realized P&amp;L by stock, first-in first-out, after charges</p></div><a href="/trades">All trades →</a></div>
        <div class="table-wrap">
          <table id="realized">
            <thead><tr><th scope="col">Stock</th><th scope="col" class="num">Qty sold</th><th scope="col" class="num">Cost</th><th scope="col" class="num">Proceeds</th><th scope="col" class="num">P&amp;L</th><th scope="col">Last sell</th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
      </section>

      <details class="panel data-notes" id="data-notes" hidden><summary>Data notes</summary><ul></ul></details>"""

TRADES = """      <div class="page-head">
        <p class="eyebrow">Every buy and sell</p>
        <h1>Trades log</h1>
        <p class="lede" id="trade-stats">Each trade as it happened, including staged buys. Realized P&amp;L on sells uses first-in first-out, after charges.</p>
        <p class="load-state" data-load-state aria-live="polite">Loading trades…</p>
      </div>
      <section class="panel" aria-label="Trades">
        <div class="filters">
          <input id="f-search" type="search" placeholder="Search stock, note or tranche" aria-label="Search trades">
          <select id="f-type" data-filter="type" aria-label="Filter by type"><option value="">Buys and sells</option><option value="BUY">Buys</option><option value="SELL">Sells</option></select>
          <select id="f-symbol" data-filter="symbol" aria-label="Filter by stock"><option value="">All stocks</option></select>
          <span class="count" id="f-count" aria-live="polite"></span>
        </div>
        <div class="table-wrap">
          <table id="trades">
            <thead><tr><th scope="col">Date</th><th scope="col">Stock</th><th scope="col">Type</th><th scope="col" class="num">Qty</th><th scope="col" class="num">Price</th><th scope="col" class="num">Amount</th><th scope="col" class="num">Realized</th><th scope="col">Tranche</th><th scope="col">Notes</th></tr></thead>
            <tbody><tr><td colspan="9" class="empty">Loading…</td></tr></tbody>
          </table>
        </div>
      </section>"""

REVIEWS = """      <div class="page-head">
        <p class="eyebrow">Biweekly reviews and stock theses</p>
        <h1>Reviews &amp; Research</h1>
        <p class="lede">Every two weeks I review the portfolio on video and in writing. Research notes explain why each stock is in, on the watchlist, or out.</p>
        <p class="chips" style="margin-top:12px"><a class="link-chip yt" data-link="youtube" href="#" target="_blank" rel="noopener">YouTube channel</a><a class="link-chip ss" data-link="substack" href="#" target="_blank" rel="noopener">Substack</a></p>
        <p class="load-state" data-load-state aria-live="polite">Loading…</p>
      </div>
      <h2 class="section-title">Portfolio reviews</h2>
      <section class="reviews" id="reviews" aria-label="Portfolio reviews"><p class="empty">Loading…</p></section>
      <div class="section-title"><h2>Research</h2></div>
      <section class="panel" aria-label="Research notes">
        <div class="filters">
          <input id="f-search" type="search" placeholder="Search stock or thesis" aria-label="Search research">
          <select id="f-status" data-filter="status" aria-label="Filter by status"><option value="">Any status</option></select>
          <span class="count" id="f-count" aria-live="polite"></span>
        </div>
        <div class="table-wrap">
          <table id="research">
            <thead><tr><th scope="col">Date</th><th scope="col">Stock</th><th scope="col">Thesis</th><th scope="col">Status</th><th scope="col">Links</th></tr></thead>
            <tbody><tr><td colspan="5" class="empty">Loading…</td></tr></tbody>
          </table>
        </div>
      </section>"""

ABOUT = """      <article class="prose">
        <p class="eyebrow">About &amp; rules</p>
        <h1>About this portfolio</h1>
        <p class="lede">Art of Investing — Zero to Portfolio documents building a real stock portfolio from ₹0, one decision at a time, for the Art of Investing YouTube channel.</p>

        <h2>What you'll find here</h2>
        <ul>
          <li><strong>Dashboard:</strong> current holdings, what they cost, what they're worth and the gain or loss.</li>
          <li><strong>Trades:</strong> every buy and sell, including staged buys made in tranches.</li>
          <li><strong>Reviews &amp; Research:</strong> biweekly portfolio reviews and the thesis behind each stock.</li>
        </ul>

        <h2>How the numbers work</h2>
        <ul>
          <li><strong>Average cost</strong> includes brokerage and charges paid on buys.</li>
          <li><strong>Realized P&amp;L</strong> uses first-in, first-out (FIFO): a sale is matched against the oldest shares bought, the same method Indian brokers use for tax statements. Charges on a sale reduce its proceeds.</li>
          <li><strong>Unrealized P&amp;L</strong> compares current value with the cost of shares still held.</li>
          <li><strong>Prices</strong> come from Google Finance and can lag the market by up to 20 minutes. If a price isn't available for a moment, that holding is shown at its cost until it returns.</li>
          <li>Taxes are not deducted from any figure shown.</li>
        </ul>

        <h2>Portfolio rules</h2>
        <ol>
          <li>Start from ₹0 and add capital gradually; every rupee is tracked.</li>
          <li>Build positions in stages rather than all at once.</li>
          <li>Write down the thesis before buying, and review it every two weeks.</li>
          <li>Show every trade, including the mistakes.</li>
        </ol>

        <h2 id="disclaimer">Disclaimer</h2>
        <div class="callout">
          <p><strong>This website is for educational and informational purposes only.</strong></p>
          <p>I am not registered with the Securities and Exchange Board of India (SEBI) as an Investment Adviser or as a Research Analyst. Nothing on this website, the Art of Investing YouTube channel or the associated Substack is investment advice, a research report, or a recommendation or solicitation to buy, sell or hold any security.</p>
        </div>
        <ul>
          <li>The portfolio, trades and views shown are my personal decisions and records, shared to document a learning journey. They may not suit your goals, risk tolerance or financial situation.</li>
          <li>Investments in securities are subject to market risks. Read all related documents carefully before investing. Past performance is not indicative of future returns, and you may lose some or all of the money you invest.</li>
          <li>I may hold, buy or sell the securities discussed. Any such position is disclosed on this website.</li>
          <li>Figures are presented as-is from my records and third-party price data, which can be delayed or inaccurate. No guarantee is given as to their accuracy or completeness.</li>
          <li>Please do your own research and consult a SEBI-registered investment adviser before making any investment decision. I am not liable for any loss arising from the use of this information.</li>
        </ul>

        <h2>Follow along</h2>
        <p class="chips"><a class="link-chip yt" data-link="youtube" href="#" target="_blank" rel="noopener">YouTube channel</a><a class="link-chip ss" data-link="substack" href="#" target="_blank" rel="noopener">Substack</a></p>
      </article>"""

NOT_FOUND = """      <div class="page-head">
        <p class="eyebrow">404</p>
        <h1>This page isn't here</h1>
        <p class="lede">It may have moved. <a href="/">Go to the dashboard</a>.</p>
      </div>"""

PAGES = [
    ("index", "/", "Dashboard", "A public, read-only journal of building a stock portfolio from ₹0: holdings, staged buys, booked profits and biweekly reviews. Educational only.", DASHBOARD, "dashboard"),
    ("trades", "/trades", "Trades", "Every buy and sell in the Zero to Portfolio journey, with realized profit on each sale. Educational only.", TRADES, "trades"),
    ("reviews", "/reviews", "Reviews & Research", "Biweekly portfolio reviews and stock research notes from Art of Investing, with links to YouTube and Substack.", REVIEWS, "reviews"),
    ("about", "/about", "About & Rules", "About the Zero to Portfolio journey, how the numbers are calculated, the portfolio rules and the full SEBI educational disclaimer.", ABOUT, None),
]

if __name__ == "__main__":
    for slug, path, title, desc, body, script in PAGES:
        (ROOT / f"{slug}.html").write_text(page(slug, path, title.replace("&", "&amp;"), desc, body, script), encoding="utf-8")
    (ROOT / "404.html").write_text(page("404", "/404", "Page not found", "Page not found.", NOT_FOUND, None, strip=False).replace('<link rel="canonical" href="https://www.artofinvesting.online/404">', '<meta name="robots" content="noindex">'), encoding="utf-8")
    print("Wrote", ", ".join(p[0] for p in PAGES), "and 404")
