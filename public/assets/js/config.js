// ─────────────────────────────────────────────────────────────────────────────
//  SITE SETTINGS — the only file you edit, once, during setup.
//  After that, everything (trades, prices, reviews, research, history) comes
//  from your Google Sheet. No HTML editing needed to add a trade or a review.
// ─────────────────────────────────────────────────────────────────────────────
export const CONFIG = {
  siteName: "Art of Investing — Zero to Portfolio",
  siteUrl: "https://www.artofinvesting.online",

  // Links shown in the header, footer and on the Reviews & Research page.
  youtubeChannel: "", // e.g. "https://www.youtube.com/@yourchannel"
  substack: "https://sakethreddy008.substack.com",

  // The day the portfolio started from ₹0 (shown on the About page). Format YYYY-MM-DD.
  startDate: "",

  // Published-to-web CSV links, one per tab (File → Share → Publish to web →
  // pick the tab → "Comma-separated values (.csv)" → Publish → copy the link).
  // While these are empty the site shows built-in sample data, marked "Demo data".
  sheets: {
    trades: "",
    prices: "",
    reviews: "",
    research: "",
    history: "",
  },
};
