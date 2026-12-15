// India / US / Total market switch. The choice is read in each page's <head> (from ?m= or the
// last choice saved in this browser) and set as <html data-market="us|all">, so the page
// renders the right tab with no flicker. India is the default. "all" (Total) is dashboard-only.
export const getMarket = () => {
  const m = document.documentElement.dataset.market;
  return m === "us" || m === "all" ? m : "in";
};

export const MARKETS = {
  in: { label: "India", currency: "INR", locale: "en-IN" },
  us: { label: "US", currency: "USD", locale: "en-US" },
  all: { label: "Total", currency: "INR", locale: "en-IN" },
};

export function initMarketTabs() {
  const m = getMarket();
  document.querySelectorAll("[data-market-tab]").forEach((a) => {
    if (a.dataset.marketTab === m) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}
