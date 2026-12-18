# Trading Journal (public edition)

A free, browser-based trading journal: **Journal**, **Analytics** and **Settings**. No account, no server.

**Live:** https://greatcyan.github.io/trading-toolkit/journal/

## What's in it
- Log trades with chart screenshots (paste with Ctrl+V or drop images), symbol, direction, setup, prices, R, tags and lessons.
- Review each trade next to its chart, with full-screen zoom.
- Analytics: net R, win rate, expectancy, profit factor, drawdown, equity curve, setup scorecard and performance breakdowns. Live, Demo and Backtest trades are kept apart.
- Settings: your name (optional, shown in the header and on review files), saving a copy to **Google Drive**, a **folder on your computer** or a **private GitHub repo**, backup and restore, CSV import and export, **Share for review**, exit plan (tranches), and your own symbols, setups and tags.

## Where your data lives
- Your trades and charts stay **in your browser** on each device. Nothing is uploaded unless you choose somewhere to save a copy.
- Export a backup regularly (Settings → Backup & export). Clearing site data deletes the journal.

## Save a copy (optional)
Open **Settings → Save your journal** and pick one. Every saved trade becomes a row in `journal.csv`, with its chart images next to it, so the file opens in Excel, Google Sheets or Power BI. Edits update the row and deletes remove it.

### Google Drive
Click **Connect Google Drive** and sign in. The journal is saved to a **Trading Journal** folder in your Drive (`journal.csv` and `charts/`). The app uses Google's `drive.file` permission, so it can only see the files it creates, never the rest of your Drive. On another device, connect the same account and click **Download from Drive**.

### Folder on this computer
Works in Chrome and Edge on a computer. Click **Choose folder**; `journal.csv` and `charts/` are written there. Pick a folder inside your Google Drive, OneDrive or Dropbox folder to back it up to the cloud as well. Other browsers (Safari, Firefox, phones) can't write to a folder, so use **Backup & export** there instead.

### Private GitHub repo
1. Create a **private** repo, for example `trading-journal-data`.
2. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new): *Only select repositories* → that repo, *Contents: Read and write*.
3. Choose **GitHub repo**, enter your GitHub username, repo and token, and click **Connect**.

Trades go to `data/journal.csv` and charts to `data/charts/`. The token is stored only in your browser and is sent only to GitHub. The app refuses to sync to a public repo unless you allow it.

## For the site owner: turn on Google Drive saving
Google Drive needs a free OAuth client ID from Google Cloud, created once. Until `js/config.js` has one, the Drive option shows as not available.

1. Go to [console.cloud.google.com](https://console.cloud.google.com/), create a project (e.g. *Trading Journal*).
2. **APIs & Services → Library**: enable **Google Drive API**.
3. **Google Auth Platform** (OAuth consent screen): app name *Trading Journal*, your support email, audience **External**. Under **Data access** add the scope `.../auth/drive.file`. Then **Publish app** so anyone can sign in (`drive.file` is a non-sensitive scope, so Google's security review isn't required).
4. **Clients → Create client → Web application**. Under *Authorized JavaScript origins* add `https://greatcyan.github.io` (and `http://localhost:8000` for local testing). No redirect URI is needed.
5. Copy the **Client ID** (ends in `.apps.googleusercontent.com`) into `js/config.js` as `googleClientId`. It isn't a secret and is safe in a public repo.

## About this folder
This is a standalone copy of the journal from the main Trading Toolkit. It has its own `css/` and `js/` and shares no code with the toolkit in the parent folder, and it uses its own browser storage (`trading-journal-public`), so it never sees or changes data saved by the main toolkit. Changes to the main toolkit are not copied here automatically.

To run it locally, open `index.html`, or run `python -m http.server` in this folder and go to http://localhost:8000.
