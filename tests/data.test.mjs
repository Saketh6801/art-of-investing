// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseCSV, rowsToObjects, SCHEMAS, toNumber, toDate, buildPortfolio, buildHistory, safeUrl } from "../public/assets/js/data.js";

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const load = (tab) => rowsToObjects(parseCSV(readFileSync(new URL(`../public/data/sample/${tab}.csv`, import.meta.url), "utf8")), SCHEMAS[tab]);

test("toNumber handles sheet formats and errors", () => {
  assert.equal(toNumber("₹1,23,456.50"), 123456.5);
  assert.equal(toNumber("1,620.00"), 1620);
  assert.equal(toNumber("(250)"), -250);
  assert.equal(toNumber("-12.5%"), -12.5);
  assert.equal(toNumber("Rs. 99"), 99);
  for (const bad of ["#N/A", "Loading...", "#REF!", "#ERROR!", "", "  ", "—", "N/A", "abc", null, undefined])
    assert.equal(toNumber(bad), null, String(bad));
});

test("toDate accepts ISO, India day-first and month names", () => {
  assert.equal(toDate("2026-12-01").getMonth(), 11);
  const d = toDate("05/01/2026"); // 5 Jan
  assert.equal(d.getDate(), 5); assert.equal(d.getMonth(), 0);
  assert.equal(toDate("1 Dec 2026").getDate(), 1);
  assert.equal(toDate("Dec 3, 2026").getDate(), 3);
  assert.equal(toDate("31/02/2026"), null);
  assert.equal(toDate("not a date"), null);
});

test("CSV parser handles quotes, commas and newlines", () => {
  const rows = parseCSV('a,b\n"1,000","he said ""hi""\nnext line"\r\n');
  assert.deepEqual(rows, [["a", "b"], ["1,000", 'he said "hi"\nnext line']]);
});

test("headers are matched by name, in any order, with aliases", () => {
  const o = rowsToObjects(parseCSV("Quantity,Ticker,Side,Date,Rate\n5,nse:tcs,buy,2026-01-01,100"), SCHEMAS.trades);
  assert.equal(o[0].qty, "5"); assert.equal(o[0].symbol, "nse:tcs"); assert.equal(o[0].type, "buy"); assert.equal(o[0].price, "100");
});

test("FIFO: sell consumes oldest lot first, fees handled", () => {
  const trades = [
    { date: "2026-01-01", symbol: "ABC", type: "BUY", qty: "10", price: "100", fees: "10", _row: 2 },
    { date: "2026-02-01", symbol: "ABC", type: "BUY", qty: "10", price: "200", fees: "0", _row: 3 },
    { date: "2026-03-01", symbol: "ABC", type: "SELL", qty: "15", price: "300", fees: "15", _row: 4 },
  ];
  const pf = buildPortfolio(trades, [{ symbol: "ABC", price: "250" }]);
  // Cost of 15 sold: 10 × 101 + 5 × 200 = 2010; proceeds 4500 − 15 = 4485
  close(pf.realized[0].cost, 2010);
  close(pf.realized[0].pnl, 2475);
  const h = pf.holdings[0];
  close(h.qty, 5); close(h.invested, 1000); close(h.value, 1250); close(h.pnl, 250);
  close(pf.totals.overall, 2725);
});

test("#N/A and Loading... prices never produce NaN; holding valued at cost", () => {
  const trades = [
    { date: "2026-01-01", symbol: "AAA", type: "BUY", qty: "2", price: "50", fees: "", _row: 2 },
    { date: "2026-01-01", symbol: "BBB", type: "BUY", qty: "1", price: "100", fees: "", _row: 3 },
    { date: "2026-01-01", symbol: "CCC", type: "BUY", qty: "1", price: "10", fees: "", _row: 4 },
  ];
  const pf = buildPortfolio(trades, [{ symbol: "AAA", price: "#N/A" }, { symbol: "BBB", price: "Loading..." }, { symbol: "CCC", price: "20" }]);
  const json = JSON.stringify(pf, (k, v) => (typeof v === "number" && !Number.isFinite(v) ? "BAD" : v));
  assert.ok(!json.includes("BAD") && !json.includes("NaN"));
  close(pf.totals.value, 100 + 100 + 20);
  close(pf.totals.unrealized, 10);
  close(pf.totals.unrealizedPct, 100); // on priced holdings only
  assert.equal(pf.totals.missingPrices, 2);
  assert.ok(pf.notes.some((n) => n.includes("AAA") && n.includes("BBB")));
});

test("bad rows are skipped with a note; oversell is capped", () => {
  const pf = buildPortfolio([
    { date: "2026-01-01", symbol: "X", type: "BUY", qty: "5", price: "10", _row: 2 },
    { date: "", symbol: "X", type: "BUY", qty: "5", price: "10", _row: 3 },
    { date: "2026-01-02", symbol: "X", type: "HOLD", qty: "5", price: "10", _row: 4 },
    { date: "2026-01-03", symbol: "X", type: "SELL", qty: "8", price: "20", _row: 5 },
  ], []);
  assert.equal(pf.trades.length, 2);
  close(pf.realized[0].qty, 5);
  close(pf.realized[0].pnl, 50);
  assert.equal(pf.holdings.length, 0);
  assert.equal(pf.notes.filter((n) => /row 3|row 4|row 5/.test(n)).length, 3);
});

test("same-day buy then sell keeps sheet order", () => {
  const pf = buildPortfolio([
    { date: "2026-01-01", symbol: "Q", type: "BUY", qty: "1", price: "10", _row: 2 },
    { date: "2026-01-01", symbol: "Q", type: "SELL", qty: "1", price: "12", _row: 3 },
  ], []);
  close(pf.realized[0].pnl, 2);
});

test("sample data builds cleanly", () => {
  const pf = buildPortfolio(load("trades"), load("prices"));
  assert.equal(pf.trades.length, 14);
  assert.equal(pf.holdings.length, 6); // POLYCAB fully sold
  assert.equal(pf.totals.missingPrices, 2); // TATAPOWER #N/A, DMART Loading...
  // ITC sell of 50: 40 from lot 1 (438.50 + fees) and 10 from lot 2 (421.00 + fees)
  const itc = pf.realized.find((r) => r.symbol === "ITC");
  close(itc.cost, 40 * 438.5 + 17.2 + 10 * (421 + 16.5 / 40), 1e-6);
  for (const v of Object.values(pf.totals)) if (typeof v === "number") assert.ok(Number.isFinite(v));
  assert.equal(buildHistory(load("history")).length, 23);
});

test("safeUrl only allows http(s)", () => {
  assert.equal(safeUrl("https://youtube.com/x"), "https://youtube.com/x");
  assert.equal(safeUrl("javascript:alert(1)"), "");
  assert.equal(safeUrl('https://a.com/"onmouseover'), "");
});
