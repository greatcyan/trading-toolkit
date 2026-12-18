# Trading Journal (public edition)

A free, browser-based trading journal: **Journal**, **Analytics** and **Settings**. No account, no server.

**Live:** https://greatcyan.github.io/trading-toolkit/journal/

## What's in it
- Log trades with chart screenshots (paste with Ctrl+V or drop images), symbol, direction, setup, prices, R, tags and lessons.
- Review each trade next to its chart, with full-screen zoom.
- Analytics: net R, win rate, expectancy, profit factor, drawdown, equity curve, setup scorecard and performance breakdowns. Live, Demo and Backtest trades are kept apart.
- Settings: your name (optional, shown in the header and on review files), saving to your own private GitHub repo, backup and restore, CSV import and export, **Share for review**, exit plan (tranches), and your own symbols, setups and tags.

## Where your data lives
- Your trades and charts stay **in your browser** on each device. Nothing is uploaded unless you connect GitHub.
- Export a backup regularly (Settings → Backup & export). Clearing site data deletes the journal.

### Optional: save to your own private GitHub repo
1. Create a **private** repo, for example `trading-journal-data`.
2. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new): *Only select repositories* → that repo, *Contents: Read and write*.
3. Open **Settings → Save to GitHub as CSV**, enter your GitHub username, repo and token, and click **Connect**.

Each saved trade is written to `data/journal.csv` and its charts to `data/charts/`. Your token is stored only in your browser and is sent only to GitHub. The app refuses to sync to a public repo unless you allow it.

## About this folder
This is a standalone copy of the journal from the main Trading Toolkit. It has its own `css/` and `js/` and shares no code with the toolkit in the parent folder, and it uses its own browser storage (`trading-journal-public`), so it never sees or changes data saved by the main toolkit. Changes to the main toolkit are not copied here automatically.

To run it locally, open `index.html`, or run `python -m http.server` in this folder and go to http://localhost:8000.
