// SITE SETTINGS - the only file you edit, once, during setup.
// After that, everything (trades, prices, reviews, research, history) comes
// from your Google Sheet. No HTML editing needed to add a trade or a review.
export const CONFIG = {
  siteName: "Art of Investing \u2014 Zero to Portfolio",
  siteUrl: "https://www.artofinvesting.online",

  // Links shown in the header, footer and on the Reviews & Research page.
  youtubeChannel: "https://www.youtube.com/@Art_of_Investing008",
  substack: "https://sakethreddy008.substack.com",

  // The day the portfolio started from Rs 0 (shown on the About page). Format YYYY-MM-DD.
  startDate: "2026-07-27",

  // Published-to-web CSV links, one per tab (File > Share > Publish to web >
  // pick the tab > "Comma-separated values (.csv)" > Publish > copy the link).
  // Until a Google Sheet is linked, trades and prices come from the files in /data/live/.
  // One set per market tab: "in" is India (rupees), "us" is US stocks (dollars).
  sheets: {
    in: {
      trades: "/data/live/trades.csv",
      prices: "/data/live/prices.csv",
      reviews: "",
      research: "/data/live/research.csv",
      history: "/data/live/history.csv",
    },
    us: {
      trades: "/data/us/trades.csv",
      prices: "/data/us/prices.csv",
      reviews: "",
      research: "/data/us/research.csv",
      history: "/data/us/history.csv",
    },
  },

  // Live prices: a small Cloudflare Worker that reads the latest NSE (India) and US prices,
  // plus the dollar-rupee rate for the Total tab. Leave blank to use the Price column only.
  livePrices: "https://aoi-prices.sakethreddy208.workers.dev",
  // Used on the Total tab only if the live dollar rate can't be read.
  fallbackUsdInr: 92,

  // Shown on the US tabs until the first US trade is logged.
  usStart: "January 2027",
};
