# Going live: setup steps

Total time: about 30–45 minutes, all on free tiers. Do the steps in order.

## A. Make the Google Sheet (10 min)

1. Upload `sheet-template/Art-of-Investing-Sheet-Template.xlsx` to Google Drive, open it, and choose **File → Save as Google Sheets**. You get six tabs: How to use, Trades, Prices, Reviews, Research, History.
2. **File → Settings**: set Locale to **India**. On the Calculation tab, set Recalculation to **On change and every minute** (keeps GOOGLEFINANCE prices fresher).
3. Replace the sample rows with your real data. Keep the header names in row 1 exactly as they are. In **Prices**, list every stock you hold or have held, with this in the Price column (copy it down):
   `=GOOGLEFINANCE("NSE:"&A2,"price")`
4. Publish each tab: **File → Share → Publish to web**. Under *Link*, pick **Trades** and **Comma-separated values (.csv)**, click **Publish**, and copy the link. Repeat for **Prices**, **Reviews**, **Research** and **History** (5 links). Under *Published content and settings*, leave **Automatically republish when changes are made** ticked.
   - Publishing makes those five tabs readable by anyone with the link, which is what a public site needs. Don't put anything private in them. The sheet itself stays private and only you can edit it.

## B. Point the site at the sheet (2 min)

5. Open `public/assets/js/config.js` and paste:
   - the 5 CSV links into `sheets`,
   - your YouTube channel link into `youtubeChannel`,
   - optionally the start date into `startDate`.

   Until the links are filled in, the site shows sample data with a "Demo data" badge.

## C. Put the code on GitHub (5 min)

6. On GitHub, create a new repository (for example `art-of-investing-site`). Private is fine.
7. Click **uploading an existing file** and drag in everything inside the `art-of-investing-site` folder (`public/`, `sheet-template/`, `scripts/`, `tests/`, `README.md`, `SETUP.md`, `package.json`). Commit.

## D. Deploy on Cloudflare Pages (5 min)

8. In the Cloudflare dashboard (free account): **Workers & Pages → Create → Pages tab → Connect to Git**. Authorise GitHub and pick the repository.
9. Build settings:
   - Framework preset: **None**
   - Build command: *(leave empty)*
   - Build output directory: **`public`**

   Click **Save and Deploy**. You get a link like `art-of-investing-site.pages.dev`. Open it and check the dashboard loads your numbers.
10. In the Pages project, open **Metrics → Web Analytics** and click **Enable**. That's the free, cookie-free analytics; no code needed.

## E. Connect www.artofinvesting.online (10 min, then waiting)

11. In the Pages project: **Custom domains → Set up a custom domain** → enter `www.artofinvesting.online` → Continue. Cloudflare shows a CNAME target, which is your `*.pages.dev` address. Do this step before the GoDaddy step, or the domain shows an error.
12. In GoDaddy: **My Products → artofinvesting.online → DNS → Add new record** (or edit the existing `www` record):
    - Type **CNAME**, Name **www**, Value **`<your-project>.pages.dev`**, TTL **1 hour** → Save.
13. Back in Cloudflare, wait until the custom domain shows **Active** (usually minutes, sometimes a few hours). HTTPS is set up automatically.
14. So that `artofinvesting.online` (without www) also works: GoDaddy → the domain → **Forwarding → Add forwarding** → `https://www.artofinvesting.online`, type **Permanent (301)**.

## F. Google search (after the site is live)

Your domain is already listed in Google Search Console, and Google has been showing some pages from it since 8 Dec 2026. Those are whatever the domain serves today (it blocks crawlers in its robots.txt), not this site. The new site's `robots.txt` allows everything and points to the sitemap, so once it's live:

15. In Search Console, open **Sitemaps**, enter `sitemap.xml`, and click **Submit**.
16. Open **Pages → Indexed, though blocked by robots.txt** and click **Validate fix**. Google rechecks over the next days or weeks.
17. Optional: use **URL inspection** on `https://www.artofinvesting.online/` and click **Request indexing**.

---

## Day to day (no code)

- **New trade:** add a row to Trades. If it's a new stock, add a row to Prices too.
- **New review:** add a row to Reviews, and a row to History with that day's Total Invested and Current Value from the dashboard.
- **New thesis:** add a row to Research.

The site picks up changes on the next page load. Google refreshes published data about every 5 minutes, and GOOGLEFINANCE prices can lag the market by up to 20 minutes. If a price shows `#N/A` or `Loading...`, the site shows that holding at cost until the price returns, and never shows broken numbers.

Changing `config.js` or any page later? Commit the change on GitHub and Cloudflare redeploys automatically.
