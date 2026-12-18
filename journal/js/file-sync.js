/* Saving the journal to Google Drive or to a folder on this computer.
   Both use the same layout as the GitHub option, so the CSV opens in Excel, Sheets or Power BI:
     journal.csv             one row per trade (new trades are appended, edits update their row)
     charts/<chartId>.<ext>  chart images referenced from the "charts" column
   A provider only needs a few file operations; FileSync does the journal logic on top of them. */
(function () {
  "use strict";
  const CSV_NAME = "journal.csv";
  const EXT = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/svg+xml": "svg" };
  const MIME = { webp: "image/webp", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", svg: "image/svg+xml" };
  const stem = (name) => name.replace(/\.[a-z0-9]+$/i, "");
  const mimeOf = (name) => MIME[name.split(".").pop().toLowerCase()] || "image/png";
  const sortKey = (t) => (t.date || "") + (t.entryTime || "") + String(t.tradeNo || 0).padStart(3, "0");

  /* ---------- Journal logic shared by every provider ---------- */
  async function readRows(p) {
    const text = await p.readText(CSV_NAME);
    const rows = text ? CSV.journalFromCSV(text) : [];
    rows.forEach((t) => { delete t.book; });
    return rows;
  }

  async function writeRows(p, rows, charts) {
    rows.sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1));
    const text = CSV.journalToCSV(rows, { chartPath: (c) => "charts/" + (charts.get(c.id) || c.id + ".webp") });
    await p.writeText(CSV_NAME, text);
  }

  /** Upload chart images the destination doesn't have yet. Returns the map chartId -> file name. */
  async function uploadCharts(p, trades, getChart, onProgress) {
    const charts = await p.listCharts();
    let uploaded = 0;
    for (const t of trades) {
      for (const c of t.charts || []) {
        if (charts.has(c.id)) continue;
        const rec = await getChart(c.id);
        if (!rec) continue;
        const name = c.id + "." + (EXT[rec.type] || "png");
        onProgress && onProgress("Saving chart " + (uploaded + 1) + "…");
        await p.writeChart(name, rec.blob, rec.type || mimeOf(name));
        charts.set(c.id, name);
        uploaded++;
      }
    }
    return { charts, uploaded };
  }

  const FileSync = {
    CSV_NAME,

    /** Save one trade: its new charts, then add or update its row. */
    async saveTrade(p, trade, getChart) {
      await p.ready(false);
      const { charts } = await uploadCharts(p, [trade], getChart);
      const rows = await readRows(p);
      const i = rows.findIndex((x) => x.id === trade.id);
      if (i >= 0) rows[i] = trade; else rows.push(trade);
      await writeRows(p, rows, charts);
      return { isNew: i < 0, trades: rows.length };
    },

    /** Remove one trade's row. Its chart files are kept. */
    async deleteTrade(p, trade) {
      await p.ready(false);
      const rows = await readRows(p);
      const next = rows.filter((x) => x.id !== trade.id);
      if (next.length === rows.length) return { trades: rows.length, unchanged: true };
      await writeRows(p, next, await p.listCharts());
      return { trades: next.length };
    },

    /** Save everything in this browser. Rows that are only in the destination are kept. */
    async pushAll(p, trades, getChart, onProgress) {
      await p.ready(true);
      onProgress && onProgress("Checking charts already saved…");
      const { charts, uploaded } = await uploadCharts(p, trades, getChart, onProgress);
      onProgress && onProgress("Saving " + CSV_NAME + "…");
      const byId = new Map((await readRows(p)).map((x) => [x.id, x]));
      let added = 0, updated = 0;
      trades.forEach((t) => {
        const cur = byId.get(t.id);
        if (!cur) { added++; byId.set(t.id, t); }
        else if ((t.updatedAt || 0) >= (cur.updatedAt || 0)) { updated++; byId.set(t.id, t); }
      });
      const rows = [...byId.values()];
      await writeRows(p, rows, charts);
      return { added, updated, uploaded, total: rows.length };
    },

    /** Load the CSV and any charts this browser doesn't have. */
    async pull(p, hasChart, putChart, onProgress) {
      await p.ready(true);
      const text = await p.readText(CSV_NAME);
      if (text == null) throw new Error("No " + CSV_NAME + " in " + p.label + " yet. Use Upload all trades first.");
      const trades = CSV.journalFromCSV(text);
      const charts = await p.listCharts();
      let downloaded = 0;
      for (const t of trades) {
        delete t.book;
        for (const c of t.charts) {
          const name = charts.get(c.id);
          if (!name || (await hasChart(c.id))) continue;
          onProgress && onProgress("Loading chart " + (downloaded + 1) + "…");
          const blob = await p.readChart(name);
          if (!blob) continue;
          await putChart({ id: c.id, blob, type: blob.type || mimeOf(name), created: Date.now() });
          downloaded++;
        }
        t.charts = t.charts.map((c) => ({ id: c.id, caption: c.caption }));
      }
      return { trades, downloaded };
    },
  };

  /* ---------- Folder on this computer (File System Access API: Chrome, Edge, Opera on desktop) ---------- */
  const localSupported = () => typeof window.showDirectoryPicker === "function";

  function localProvider(dir) {
    const RW = { mode: "readwrite" };
    const isMissing = (e) => e && (e.name === "NotFoundError" || e.name === "TypeMismatchError");
    const chartsDir = () => dir.getDirectoryHandle("charts", { create: true });
    async function writeFile(folder, name, data) {
      const fh = await folder.getFileHandle(name, { create: true });
      const w = await fh.createWritable();
      await w.write(data);
      await w.close();
    }
    return {
      kind: "local",
      label: "the folder \"" + dir.name + "\"",
      async ready(interactive) {
        if (!dir.queryPermission) return; // handles without a permission API (e.g. the browser's private storage)
        if ((await dir.queryPermission(RW)) === "granted") return;
        // Chrome asks again after a restart. This works inside a click, such as Save trade.
        try { if ((await dir.requestPermission(RW)) === "granted") return; } catch (e) { /* no user gesture */ }
        throw new Error(interactive ? "Access to the folder was not allowed." : "The browser needs permission for the folder again. Open Settings and click Upload all trades.");
      },
      async readText(name) {
        try { return await (await (await dir.getFileHandle(name)).getFile()).text(); } catch (e) { if (isMissing(e)) return null; throw e; }
      },
      writeText: (name, text) => writeFile(dir, name, new Blob([text], { type: "text/csv" })),
      async listCharts() {
        const map = new Map();
        for await (const [name, h] of (await chartsDir()).entries()) if (h.kind === "file") map.set(stem(name), name);
        return map;
      },
      writeChart: async (name, blob) => writeFile(await chartsDir(), name, blob),
      async readChart(name) {
        try { const f = await (await (await chartsDir()).getFileHandle(name)).getFile(); return new Blob([f], { type: f.type || mimeOf(name) }); }
        catch (e) { if (isMissing(e)) return null; throw e; }
      },
    };
  }

  /* ---------- Google Drive (Google Identity Services token flow, drive.file scope) ---------- */
  const DRIVE = "https://www.googleapis.com/drive/v3";
  const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
  const SCOPE = "https://www.googleapis.com/auth/drive.file";
  const FOLDER_MIME = "application/vnd.google-apps.folder";
  const driveClientId = () => ((window.TJ_CONFIG || {}).googleClientId || "").trim();
  const driveSupported = () => !!driveClientId();
  const token = { value: null, expires: 0 };
  let gisPromise = null;

  function loadGIS() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    if (gisPromise) return gisPromise;
    gisPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { gisPromise = null; reject(new Error("Couldn't load Google sign-in. Check your connection or ad blocker.")); };
      document.head.appendChild(s);
    });
    return gisPromise;
  }

  /** Get an access token. interactive shows Google's account picker; otherwise it tries a quiet refresh. */
  async function driveToken(interactive, hint) {
    if (token.value && Date.now() < token.expires - 60000) return token.value;
    if (!driveSupported()) throw new Error("Google Drive isn't set up on this site.");
    await loadGIS();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Google sign-in didn't finish. Click Connect Google Drive to sign in again.")), interactive ? 300000 : 20000);
      const client = google.accounts.oauth2.initTokenClient({
        client_id: driveClientId(),
        scope: SCOPE,
        login_hint: hint || undefined,
        callback: (r) => {
          clearTimeout(timer);
          if (r.error || !r.access_token) { reject(new Error("Google sign-in failed: " + (r.error_description || r.error || "no token"))); return; }
          token.value = r.access_token;
          token.expires = Date.now() + (Number(r.expires_in) || 3600) * 1000;
          resolve(token.value);
        },
        error_callback: (e) => {
          clearTimeout(timer);
          reject(new Error(e && e.type === "popup_failed_to_open"
            ? "The browser blocked Google's sign-in window. Allow pop-ups for this site, then click Connect Google Drive."
            : "Google sign-in was closed before it finished."));
        },
      });
      client.requestAccessToken({ prompt: interactive ? "" : "none" });
    });
  }

  async function driveFetch(url, opts, retry) {
    const res = await fetch(url, Object.assign({}, opts, { headers: Object.assign({ Authorization: "Bearer " + token.value }, (opts || {}).headers) }));
    if (res.status === 401 && !retry) { token.value = null; await driveToken(false); return driveFetch(url, opts, true); }
    if (!res.ok) {
      let msg = res.status + " " + res.statusText;
      try { const j = await res.json(); if (j.error && j.error.message) msg = j.error.message + " (" + res.status + ")"; } catch (e) { /* ignore */ }
      const err = new Error("Google Drive: " + msg);
      err.status = res.status;
      throw err;
    }
    return res;
  }

  const q = (s) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  async function listFiles(query) {
    const out = [];
    let page = "";
    do {
      const url = DRIVE + "/files?pageSize=1000&spaces=drive&fields=nextPageToken,files(id,name,mimeType)&q=" + encodeURIComponent(query) + (page ? "&pageToken=" + encodeURIComponent(page) : "");
      const j = await (await driveFetch(url)).json();
      out.push(...(j.files || []));
      page = j.nextPageToken || "";
    } while (page);
    return out;
  }
  async function createFile(meta, data, type) {
    const b = "tj" + Math.random().toString(36).slice(2);
    const parts = ["--" + b + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n", JSON.stringify(meta),
      "\r\n--" + b + "\r\nContent-Type: " + type + "\r\n\r\n", data, "\r\n--" + b + "--"];
    const res = await driveFetch(UPLOAD + "/files?uploadType=multipart&fields=id,name", {
      method: "POST", headers: { "Content-Type": "multipart/related; boundary=" + b }, body: new Blob(parts),
    });
    return res.json();
  }
  async function findOrCreateFolder(name, parent) {
    const found = await listFiles("name = '" + q(name) + "' and mimeType = '" + FOLDER_MIME + "' and trashed = false" + (parent ? " and '" + q(parent) + "' in parents" : " and 'root' in parents"));
    if (found.length) return found[0].id;
    const meta = { name, mimeType: FOLDER_MIME };
    if (parent) meta.parents = [parent];
    const res = await driveFetch(DRIVE + "/files?fields=id", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(meta) });
    return (await res.json()).id;
  }

  /** cfg: { folderName, folderId, chartsId, email }. Call connect() once to sign in and create the folders. */
  function driveProvider(cfg) {
    const ids = new Map(); // file name in the charts folder -> Drive file id
    let csvId = null;
    async function fileIn(parent, name) {
      const f = await listFiles("name = '" + q(name) + "' and '" + q(parent) + "' in parents and trashed = false");
      return f.length ? f[0].id : null;
    }
    const p = {
      kind: "drive",
      label: "Google Drive (" + (cfg.folderName || "Trading Journal") + ")",
      async connect() {
        await driveToken(true, cfg.email);
        cfg.folderName = cfg.folderName || "Trading Journal";
        cfg.folderId = await findOrCreateFolder(cfg.folderName, null);
        cfg.chartsId = await findOrCreateFolder("charts", cfg.folderId);
        try {
          const about = await (await driveFetch(DRIVE + "/about?fields=user(emailAddress)")).json();
          cfg.email = (about.user && about.user.emailAddress) || cfg.email || "";
        } catch (e) { /* the email is only a sign-in hint */ }
        return cfg;
      },
      async ready(interactive) {
        if (!cfg.folderId || !cfg.chartsId) throw new Error("Connect Google Drive first.");
        try { await driveToken(false, cfg.email); }
        catch (e) { if (!interactive) throw new Error("Google sign-in expired. Open Settings and click Upload all trades."); await driveToken(true, cfg.email); }
      },
      async readText(name) {
        csvId = csvId || (await fileIn(cfg.folderId, name));
        if (!csvId) return null;
        try { return await (await driveFetch(DRIVE + "/files/" + encodeURIComponent(csvId) + "?alt=media")).text(); }
        catch (e) { if (e.status === 404) { csvId = null; return null; } throw e; }
      },
      async writeText(name, text) {
        csvId = csvId || (await fileIn(cfg.folderId, name));
        if (csvId) {
          await driveFetch(UPLOAD + "/files/" + encodeURIComponent(csvId) + "?uploadType=media", { method: "PATCH", headers: { "Content-Type": "text/csv" }, body: text });
        } else {
          csvId = (await createFile({ name, parents: [cfg.folderId], mimeType: "text/csv" }, text, "text/csv")).id;
        }
      },
      async listCharts() {
        const map = new Map();
        ids.clear();
        (await listFiles("'" + q(cfg.chartsId) + "' in parents and trashed = false")).forEach((f) => {
          if (f.mimeType === FOLDER_MIME) return;
          map.set(stem(f.name), f.name);
          ids.set(f.name, f.id);
        });
        return map;
      },
      async writeChart(name, blob, type) {
        const f = await createFile({ name, parents: [cfg.chartsId] }, blob, type || mimeOf(name));
        ids.set(name, f.id);
      },
      async readChart(name) {
        const id = ids.get(name);
        if (!id) return null;
        const res = await driveFetch(DRIVE + "/files/" + encodeURIComponent(id) + "?alt=media");
        return new Blob([await res.arrayBuffer()], { type: mimeOf(name) });
      },
    };
    return p;
  }

  function driveSignOut() {
    if (token.value && window.google && google.accounts && google.accounts.oauth2) {
      try { google.accounts.oauth2.revoke(token.value, () => {}); } catch (e) { /* ignore */ }
    }
    token.value = null;
    token.expires = 0;
  }

  /** Load Google's sign-in script ahead of time, so the sign-in window opens straight from the click. */
  const drivePreload = () => { if (driveSupported()) loadGIS().catch(() => {}); };

  window.FileSync = Object.assign(FileSync, { localSupported, localProvider, driveSupported, driveProvider, driveSignOut, drivePreload });
})();
