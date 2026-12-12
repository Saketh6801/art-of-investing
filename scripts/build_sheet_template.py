#!/usr/bin/env python3
"""Builds sheet-template/Art-of-Investing-Sheet-Template.xlsx and per-tab CSVs.

Upload the .xlsx to Google Drive and open it with Google Sheets (or File → Import
in a new sheet): all six tabs, headers, sample rows and GOOGLEFINANCE formulas come
across. Excel can't run GOOGLEFINANCE, so the file stores sample prices next to
each formula; Google Sheets recalculates them on import.
"""
import csv
from datetime import date
from pathlib import Path

import xlsxwriter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "sheet-template"
OUT.mkdir(exist_ok=True)

TRADES = [
    (date(2026, 1, 5), "HDFCBANK", "BUY", 10, 1620.00, 15.90, "1 of 3", "Starter position"),
    (date(2026, 1, 19), "ITC", "BUY", 40, 438.50, 17.20, "1 of 2", "Steady cash flows"),
    (date(2026, 2, 2), "HDFCBANK", "BUY", 10, 1580.00, 15.50, "2 of 3", "Added on a dip"),
    (date(2026, 3, 16), "ITC", "BUY", 40, 421.00, 16.50, "2 of 2", "Completed the position"),
    (date(2026, 6, 8), "ITC", "SELL", 50, 466.00, 22.10, "", "Trimmed (FIFO across both lots)"),
]
PRICES = [  # symbol, name, sector, sample price stored beside the formula
    ("HDFCBANK", "HDFC Bank", "Financials", 1812.40),
    ("ITC", "ITC", "FMCG", 452.15),
]
REVIEWS = [(date(2026, 1, 19), "Review #1: Starting from zero", "Why I started with a bank and an FMCG name.", "https://www.youtube.com/watch?v=YOUR_VIDEO_ID", "https://sakethreddy008.substack.com/p/your-post")]
RESEARCH = [
    (date(2026, 1, 4), "HDFCBANK", "HDFC Bank: quality at a fair price", "Deposit franchise and long runway for loan growth.", "Active", "", "https://sakethreddy008.substack.com/p/your-post"),
    (date(2026, 1, 10), "PIDILITIND", "Watchlist: Pidilite", "Great business; waiting for a better price.", "Watchlist", "", ""),
]
HISTORY = [(date(2026, 1, 19), 33744, 34310, "First review"), (date(2026, 2, 2), 49560, 50120, "")]

TABS = {
    "Trades": (["Date", "Symbol", "Type", "Qty", "Price", "Fees", "Tranche", "Notes"], TRADES),
    "Prices": (["Symbol", "Name", "Sector", "Price"], PRICES),
    "Reviews": (["Date", "Title", "Summary", "YouTube", "Substack"], REVIEWS),
    "Research": (["Date", "Symbol", "Title", "Summary", "Status", "YouTube", "Substack"], RESEARCH),
    "History": (["Date", "Total Invested", "Current Value", "Note"], HISTORY),
}

HOW_TO = [
    ("How this sheet drives the website", True),
    ("Every tab below is read by www.artofinvesting.online on page load. Add a row here and the site updates; no HTML editing.", False),
    ("", False),
    ("Trades: one row per buy or sell. Type is BUY or SELL. Price is per share. Fees = brokerage + taxes for that trade (optional).", False),
    ("    Tranche is optional (e.g. 1 of 3 for staged buys). Realized profit on sells is worked out first-in first-out.", False),
    ("Prices: one row per stock you hold or have held. Type the NSE symbol in column A, then copy the Price formula down.", False),
    ('    Price formula: =GOOGLEFINANCE("NSE:"&A2,"price")  — the site copes with #N/A or Loading... by showing the holding at cost.', False),
    ("Reviews: one row per biweekly review, with the YouTube and Substack links (either can be blank).", False),
    ("Research: one row per thesis or watchlist note. Status is free text, e.g. Active, Watchlist, Exited.", False),
    ("History: at each biweekly review, add one row with that day's Total Invested and Current Value from the website dashboard.", False),
    ("", False),
    ("Rules", True),
    ("Keep the header names in row 1 as they are (column order can change). Dates as YYYY-MM-DD. Symbols without the NSE: prefix.", False),
    ("Delete the sample rows before going live. You can delete this tab too; the site doesn't read it.", False),
    ("Settings: File → Settings → Locale India; Calculation → Recalculation: On change and every minute.", False),
]


def build_xlsx():
    path = OUT / "Art-of-Investing-Sheet-Template.xlsx"
    wb = xlsxwriter.Workbook(str(path))
    head = wb.add_format({"bold": True, "bg_color": "#047857", "font_color": "#FFFFFF", "border": 0})
    datef = wb.add_format({"num_format": "yyyy-mm-dd"})
    money = wb.add_format({"num_format": "#,##0.00"})
    whole = wb.add_format({"num_format": "#,##0"})
    bold = wb.add_format({"bold": True, "font_size": 13})

    ws = wb.add_worksheet("How to use")
    ws.set_column(0, 0, 120)
    for i, (text, is_head) in enumerate(HOW_TO):
        ws.write_string(i, 0, text, bold if is_head else None)

    for name, (headers, rows) in TABS.items():
        ws = wb.add_worksheet(name)
        ws.freeze_panes(1, 0)
        for c, h in enumerate(headers):
            ws.write_string(0, c, h, head)
        for r, row in enumerate(rows, start=1):
            for c, v in enumerate(row):
                col = headers[c]
                if name == "Prices" and col == "Price":
                    # Google Sheets recalculates this; the stored value is the sample price.
                    ws.write_formula(r, c, f'=GOOGLEFINANCE("NSE:"&A{r + 1},"price")', money, value=v)
                elif isinstance(v, date):
                    ws.write_datetime(r, c, __import__("datetime").datetime(v.year, v.month, v.day), datef)
                elif isinstance(v, (int, float)):
                    ws.write_number(r, c, v, money if col in ("Price", "Fees") else whole)
                else:
                    ws.write_string(r, c, v)
        widths = {"Date": 12, "Symbol": 13, "Type": 8, "Qty": 8, "Price": 12, "Fees": 9, "Tranche": 10, "Notes": 40,
                  "Name": 28, "Sector": 16, "Title": 40, "Summary": 60, "YouTube": 44, "Substack": 44, "Status": 12,
                  "Total Invested": 16, "Current Value": 16, "Note": 30}
        for c, h in enumerate(headers):
            ws.set_column(c, c, widths.get(h, 14))
        if name == "Trades":
            ws.data_validation(1, 2, 2000, 2, {"validate": "list", "source": ["BUY", "SELL"]})
    wb.close()
    return path


def build_csvs():
    for name, (headers, rows) in TABS.items():
        with open(OUT / f"{name}.csv", "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(headers)
            for row in rows:
                out = []
                for c, v in enumerate(row):
                    if name == "Prices" and headers[c] == "Price":
                        out.append('=GOOGLEFINANCE("NSE:"&A{},"price")'.format(rows.index(row) + 2))
                    elif isinstance(v, date):
                        out.append(v.isoformat())
                    else:
                        out.append(v)
                w.writerow(out)


if __name__ == "__main__":
    p = build_xlsx()
    build_csvs()
    print("Wrote", p.name, "and", ", ".join(f"{n}.csv" for n in TABS))
