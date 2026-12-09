# Trading Toolkit

A browser-based toolkit for index trading. No build step, no server, no account.

**Live app:** https://greatcyan.github.io/trading-toolkit/

## Tools

### Journal
- Log trades in the same format as the Obsidian journal: `US100 - 20261127 T1`, trade idea, result log, R, key takeaways, direction, entry time, entry approach, entry type.
- Extra fields: session, timeframe, entry, stop, target and exit prices, size, P&L, execution grade (A to D) and mistake tags.
- A **Getting started** guide on first use, a GitHub status pill in the header, and a theme button (System → Light → Dark, remembered per browser).
- **Charts:** drag and drop, browse, or paste a screenshot with **Ctrl+V** (pasting on the journal page starts a new trade).
- The trade form takes four short steps (Chart, Trade, Result, Lessons), with quick-pick symbols, R buttons (−1R … +3R) and mistake tags. Prices and other optional fields are under *More details*. Add several charts per trade with captions. The first one is the main chart.
- **Review:** click any row to open the chart next to the trade details. Click the chart to see it full screen, then zoom with +/− or Ctrl+scroll and drag to pan. Use ← / → to move between trades and **E** to edit.
- Stats for the current filter: win rate, net R, average R, profit factor, max drawdown and a cumulative R curve.
- R is calculated from the entry, stop and exit prices when you leave it blank.
- Import from a CSV or a pasted table, such as an Obsidian Base export. Rows with the same trade name update the existing trade. You can also export to CSV.

### Setups
- The trading playbook: Inside Range (IR) and Outside Range (OR) setups, with the rule *Always start with one setup (cover for both directions)*.
- Each setup has space for guidelines, notes, reminders and a sample chart. Edit `js/setups-data.js` to add the text.
- Built-in diagrams live in `img/setups/`. **Your own sample charts** are added on the Setups tab (button, paste or drop). They are kept in your browser and, when GitHub sync is set up, in the private data repo under `data/setups/`, never in this public repo. Other devices download them automatically.

### Checklist
- **Trading Rules v1.0 “Sampung Utos”** sit at the top, with the hard consequences highlighted (no trade, next-day ban, report to team). The trade form warns, without blocking, when a Live session already has 2 trades (rule 4).
- Charting and analysis checklist grouped as What, Where, When and How. Tick each item before a trade; a progress bar shows how many are done.
- Below it: **Trade idea creation & scenario planning**, a scenario check for the market open plus the **4S Go/No-Go** (Setup, Signal, Stop, Sell). A GO badge shows when all 4 are ticked.
- Ticks are kept in this browser only. **Reset** clears them for the next trade. Edit the items in `js/tools/checklist.js`.

### 4S passed (journal + analytics)
- Each trade has an optional **4S passed?** Yes/No field. It is saved as the `4s passed` column in journal.csv; older files without the column still load.
- Analytics shows a **4S Go / No-Go** card comparing 4S-passed trades with the rest (win rate, avg R, net R), and `4S passed` is also a Performance-by option.

### Backtesting fields (journal + analytics)
- **Mode**: Live, Demo or Backtest. Trades saved before this field existed count as Live. Analytics shows Live only by default; switch to Backtest or All at the top.
- **Context**: macro trend (M15), micro trend (M1), range state (IR/OR, filled from the setup), range size, stacks present (stack count is automatic), news nearby.
- **Execution**: entry type (Semi-Aggressive / Transition), signal candle, SL basis, entry/SL/TP (planned R is automatic), 4S passed, followed plan.
- **Outcome**: how it ended (TP/SL/BE/Manual fills R and exit price when empty), realized R, MFE and MAE in R, hit 1R first, time in trade (automatic).
- **Tranche exits** (scaling out): Settings → Exit plan sets the default (50% at 1R, 50% at 2R, stop to breakeven after TP1; up to 3 tranches). Each new trade starts with that plan and can change it. Mark each TP as Hit / BE / SL (or type the R it closed at), or tap a quick outcome such as "TP1 then BE +0.5R". Realized R is the size-weighted sum of the fills. Saved as `tranche plan` (`50%@1R; 50%@2R`) and `tranche exits` (`1; 0`) columns; trades without them are single-exit trades, as before. Analytics has a Scale-out card (how often each TP is reached, and your split vs everything at TP1 or at the last TP).
- **Review**: grade, emotion (1 to 5), mistake tags including "No mistake", takeaway.
- Everything is optional except for backtests, which need setup, direction, entry, stop and a result.
- Fast logging: **Save & add another** keeps mode, symbol, setup, session and date. **Copy last trade** fills setup and context from the last saved trade. A new trade after a backtest starts in Backtest mode.
- New columns are appended to journal.csv (`mode` … `emotion`). Older files without them still load. `stack count`, `planned r` and `minutes in trade` are written for spreadsheets and recalculated on read.
- Analytics adds a **Setup scorecard** (expectancy per setup with a 30-trade sample meter), more **Performance by** groupings (trend alignment, stack count, signal, SL basis, exit, time in trade, emotion…), an **MFE** card with a fixed-target test, and **Cost in R** per mistake tag.

### Analytics
- Pick a period (All, 30D, 90D or this year) and a symbol.
- Headline numbers: net R, win rate, expectancy, profit factor, average win and loss, max drawdown and streaks.
- An equity curve with a drawdown chart under it. Hover over it to see each trade.
- **Performance by** symbol, trade idea, direction, weekday, entry hour, session, grade, entry approach or entry type.
- Net R by month, how often each R result happens, and **Mistakes & tags**, which shows what each tagged mistake costs you compared with your average trade.

### Risk / Reward (position size calculator)
- **Crypto** (spot and USDT perps) or **CFD / FX**, Long or Short. Capital, risk % chips, entry, stop, optional take profit and leverage chips.
- Crypto: fee per side; shows margin required, position size, risk if stopped, stop distance, min leverage, R:R and profit net of fees, estimated liquidation (isolated) and round-trip fees.
- CFD / FX: instrument type, account currency, contract size, pip / point size, spread, commission per lot, lot step, stop-out level and price-vs-account currency conversion. Presets for HK50, DE40, US30, US100, US500 and EURUSD (check them against your broker). Shows lots, value per pip / point, margin level at the stop and spread + commission.
- A Liq / SL / Entry / TP price bar, a **Before you click buy or sell** checklist, **Copy trade summary**, **Log trade in journal**, Clear and Sample buttons, and a **How it calculates** section.
- Settings are remembered in this browser; prices are not.

### Share for review
- **Settings → Backup & export → Share for review** makes one self-contained HTML file for a mentor or coach.
- Pick a date range (or Last 7 / 30 days) and a mode (All, Live, Demo or Backtest), and choose whether to include chart images.
- The file shows the headline stats, a per-setup table and the trade list. Click a trade to see its charts (click to zoom) and all its details, with Prev / Next.
- It's read-only, works offline by double-clicking, makes no network calls and contains no GitHub token. Anyone you send it to can see everything in it, so share it privately.

## Where your data lives

This repo is **public**, but your trades are not in it.

- Trades and chart images are stored in your browser (IndexedDB) on each device. They are not uploaded anywhere.
- Use **Data & settings → Export backup** regularly. The backup is one `.json` file that includes your chart images, and **Restore backup** brings it back on any device or browser.
- Clearing site data in your browser deletes the journal, so keep backups.

### Optional: save trades to GitHub as CSV
Each time you click **Save trade**, the app can also write the trade to `data/journal.csv` in a GitHub repo you choose. New trades are appended as rows. Editing a trade updates its row, and deleting a trade removes it. Chart images go in `data/charts/`, and the `charts` column links each row to its images. The CSV uses the Obsidian journal columns first, so it opens straight in Excel or Power BI.

1. Create a **separate private repo** (for example `trading-journal-data`). Don't use this public repo, or anyone can read your trades.
2. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) with *Contents: Read and write* on that repo only.
3. Enter the owner, repo and token under **Data & settings → Save to GitHub as CSV**, then click **Save & test**.

**Upload all trades** sends everything in this browser and keeps rows that are already in the CSV. **Download from GitHub** loads the CSV and charts into another browser or device. If an automatic save fails, the trade stays in your browser, and a red dot on *Data & settings* tells you to upload it again. The token is stored only in your browser. By default the app refuses to sync to a public repo.

## Run locally
Open `index.html` in a browser, or run `python -m http.server` in this folder and go to http://localhost:8000. Data saved under `file://` and data saved under `localhost` or the Pages URL are kept separately by the browser.

## Adding a tool
1. Create `js/tools/my-tool.js`:
   ```js
   ITJ.registerTool({
     id: "my-tool",            // used in the URL: #my-tool
     label: "My Tool",         // tab name
     order: 20,                // tab position
     mount(el, ctx) {          // el = this tool's view, ctx = ITJ
       el.innerHTML = "<h2>My Tool</h2>";
       // ctx.journal.openNew({ symbol, direction, entryPrice, stopPrice, targetPrice, size })
       // ctx.journal.trades(), ctx.journal.lists(), ctx.toast("…")
     },
     onShow(ctx) {},           // optional: runs each time the tab opens
   });
   ```
2. Add `<script src="js/tools/my-tool.js"></script>` to `index.html` before `ITJ.start()`.

Shared styles you can use: `.card`, `.tool-head`, `.tool-grid`, `.grid.g2/.g3/.g4`, `.btn.primary/.ghost`, `.seg`, `.chip.win/.loss/.be`.

## Files
```
index.html                 app shell + journal markup
css/styles.css             theme tokens (light/dark) and components
js/core.js                 tool registry, tabs, routing, helpers
js/setups-data.js          setups playbook content (edit this to add guidelines)
js/store.js                IndexedDB storage
js/tranches.js             Tranche exits: realized R, quick outcomes, CSV text
js/csv.js                  CSV parse/write (journal.csv format)
js/sync.js                 optional GitHub CSV sync
js/app.js                  journal tool
js/tools/setups.js         setups tool
js/tools/analytics.js      analytics tool
js/tools/rr-calculator.js  risk/reward tool
```

### Crypto Journal
- A separate **Crypto Journal** tab sits next to Journal. It has its own trade list, stats, filters, quick-pick symbols (Settings → Crypto symbols) and example trades; index trades never show there and vice versa.
- Crypto trades use **H1** for context (macro trend) and **M5** for the entry (micro trend, default timeframe). Index trades keep M15 / M1.
- With GitHub saving on, crypto trades go to `data/crypto/journal.csv` and their charts to `data/crypto/charts/`. The index journal stays in `data/journal.csv`, unchanged. Exported CSVs carry a `journal` column (Indices / Crypto); older files without it load as Indices.
- Analytics and Share for review have an Indices / Crypto switch. Risk / Reward in Crypto mode logs to the Crypto Journal.
- Backups (.json) include both journals.

