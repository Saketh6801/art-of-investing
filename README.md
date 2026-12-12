# Art of Investing — Zero to Portfolio

A public, read-only portfolio tracker and investing journal, driven entirely by one Google Sheet.
Static site (HTML, CSS, vanilla JS modules, no build step, no dependencies), hosted free on Cloudflare Pages.

**Going live:** follow [SETUP.md](SETUP.md).

## Pages

| Page | What it shows |
|---|---|
| `/` Dashboard | Summary cards (current value, invested, unrealized and realized P&L), sortable holdings table, allocation donut (by stock or sector), return-by-holding bars, portfolio value over time (Total Invested vs Current Value), booked profits |
| `/trades` | Every buy and sell with realized P&L on sells; search and filter by type or stock |
| `/reviews` | Biweekly review cards and research notes with YouTube and Substack links; search and filter by status |
| `/about` | How the numbers work, portfolio rules and the full SEBI educational disclaimer |

A short disclaimer strip shows under the header on every page and in every footer.

## How data flows

1. Each sheet tab is published to the web as CSV (links go in `public/assets/js/config.js`).
2. On page load the browser fetches those CSVs directly from Google; nothing runs on a server.
3. `assets/js/data.js` parses them, cleans values (₹, commas, `#N/A`, `Loading...`) and works out holdings and realized P&L with FIFO.
4. The last good copy is saved in the visitor's browser, so if Google is unreachable the site shows that copy with a "Saved copy" badge.

## Sheet tabs

| Tab | Columns (header names matter, order doesn't) |
|---|---|
| Trades | Date, Symbol, Type (BUY/SELL), Qty, Price, Fees, Tranche, Notes |
| Prices | Symbol, Name, Sector, Price (`=GOOGLEFINANCE("NSE:"&A2,"price")`) |
| Reviews | Date, Title, Summary, YouTube, Substack |
| Research | Date, Symbol, Title, Summary, Status, YouTube, Substack |
| History | Date, Total Invested, Current Value, Note |

Dates: `YYYY-MM-DD` preferred; `DD/MM/YYYY` and `5 Jan 2026` also work.

## Calculations

- Buy fees are added to cost; sell fees reduce proceeds.
- Sells consume the oldest lots first (FIFO). Selling more than held is capped and noted.
- A holding with no valid price is valued at cost and flagged; totals never become NaN.
- Unrealized % is on holdings that have a live price. Taxes aren't deducted.
- Rows with a missing date, symbol, type, qty or price are skipped and listed under "Data notes" on the dashboard.

## Local preview and tests

```
npx serve public          # http://localhost:3000 (sample data until config.js has links)
npm test                  # FIFO, parsing and #N/A handling
```

`scripts/build_pages.py` regenerates the HTML shells (header, footer, SEO tags) and
`scripts/build_sheet_template.py` regenerates the sheet template. Neither is needed day to day.

## Files

```
public/                 ← deployed folder (Cloudflare build output directory)
  index.html trades.html reviews.html about.html 404.html
  assets/css/styles.css
  assets/js/config.js   ← the only file to edit at setup
  assets/js/{data,loader,ui,charts,dashboard,trades,reviews}.js
  data/sample/*.csv     ← demo data shown until the sheet is connected
  sitemap.xml robots.txt _headers favicon.svg og-image.png apple-touch-icon.png
sheet-template/         ← Google Sheet template (.xlsx with all tabs, plus one CSV per tab)
scripts/ tests/
```
