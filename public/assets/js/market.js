// India / US market switch. The choice is read in each page's <head> (from ?m= or the
// last choice saved in this browser) and set as <html data-market="us">, so the page
// renders the right tab with no flicker. India is the default.
export const getMarket = () => (document.documentElement.dataset.market === "us" ? "us" : "in");

export const MARKETS = {
  in: { label: "India", currency: "INR", locale: "en-IN" },
  us: { label: "US", currency: "USD", locale: "en-US" },
};

export function initMarketTabs() {
  const m = getMarket();
  document.querySelectorAll("[data-market-tab]").forEach((a) => {
    if (a.dataset.marketTab === m) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}
