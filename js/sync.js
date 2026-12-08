/* Optional sync to a GitHub repository through the REST Contents API.
   Layout in the data repo:
     data/journal.csv             index journal: one row per trade (new trades are appended, edits update their row)
     data/charts/<chartId>.<ext>  chart images referenced from the "charts" column
     data/crypto/journal.csv      Crypto Journal, same columns, kept in its own file
     data/crypto/charts/...       its chart images
   Safety: refuses public repos unless cfg.allowPublic is set. */
(function () {
  "use strict";
  const API = "https://api.github.com";
  const CSV_PATH = "data/journal.csv";
  const BOOK_DIR = { indices: "data/", crypto: "data/crypto/" };
  const bookOf = (t) => (t && t.book === "crypto" ? "crypto" : "indices");
  const csvPath = (book) => (BOOK_DIR[book] || BOOK_DIR.indices) + "journal.csv";
  const EXT = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/svg+xml": "svg" };
  const MIME = { webp: "image/webp", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", svg: "image/svg+xml" };

  async function gh(cfg, path, opts) {
    opts = opts || {};
    const headers = {
      Authorization: "Bearer " + cfg.token,
      Accept: opts.accept || "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (opts.body) headers["Content-Type"] = "application/json";
    const res = await fetch(API + path, { method: opts.method || "GET", headers, body: opts.body ? JSON.stringify(opts.body) : undefined, cache: "no-store" });
    if (opts.allow && opts.allow.includes(res.status)) return res;
    if (!res.ok) {
      let msg = res.status + " " + res.statusText;
      try { const j = await res.json(); if (j.message) msg = j.message + " (" + res.status + ")"; } catch (e) { /* ignore */ }
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return res;
  }

  const repoPath = (cfg) => "/repos/" + encodeURIComponent(cfg.owner) + "/" + encodeURIComponent(cfg.repo);
  const contentPath = (cfg, path) => repoPath(cfg) + "/contents/" + path.split("/").map(encodeURIComponent).join("/");

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(",")[1] || "");
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  }
  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  const checked = new Map(); // "owner/repo" -> repo info, cached for this page load

  const Sync = {
    CSV_PATH,
    csvPath,
    isConfigured: (cfg) => !!(cfg && cfg.owner && cfg.repo && cfg.token),

    async check(cfg, fresh) {
      if (!Sync.isConfigured(cfg)) throw new Error("Fill in owner, repo and token first.");
      const key = cfg.owner + "/" + cfg.repo;
      if (!fresh && checked.has(key)) return checked.get(key);
      const repo = await (await gh(cfg, repoPath(cfg))).json();
      if (!repo.private && !cfg.allowPublic) {
        throw new Error(repo.full_name + " is PUBLIC, so anyone could read your trades. Use a private repo, or tick \"Allow a public repo\".");
      }
      if (repo.permissions && !repo.permissions.push) throw new Error("This token can read " + repo.full_name + " but cannot write to it.");
      checked.set(key, repo);
      return repo;
    },

    branchOf: (cfg, repo) => cfg.branch || repo.default_branch || "main",

    async chartPaths(cfg, branch) {
      const res = await gh(cfg, repoPath(cfg) + "/git/trees/" + encodeURIComponent(branch) + "?recursive=1", { allow: [404, 409] });
      const map = new Map();
      if (res.status === 404 || res.status === 409) return map; // empty repo or branch not created yet
      const tree = await res.json();
      (tree.tree || []).forEach((f) => {
        if (f.type === "blob" && /^data\/(crypto\/)?charts\//.test(f.path)) map.set(f.path.split("/").pop().replace(/\.[a-z0-9]+$/i, ""), f.path);
      });
      return map;
    },

    async readCSV(cfg, branch, book) {
      const CSV_PATH = csvPath(book);
      const res = await gh(cfg, contentPath(cfg, CSV_PATH) + "?ref=" + encodeURIComponent(branch), { allow: [404] });
      if (res.status === 404) return { trades: [], sha: null, exists: false };
      const meta = await res.json();
      let text;
      if (meta.content && meta.encoding === "base64") {
        const bin = atob(meta.content.replace(/\n/g, ""));
        text = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
      } else {
        // Files over 1 MB come back without content; fetch the raw bytes instead.
        const raw = await gh(cfg, contentPath(cfg, CSV_PATH) + "?ref=" + encodeURIComponent(branch), { accept: "application/vnd.github.raw" });
        text = await raw.text();
      }
      const trades = CSV.journalFromCSV(text);
      // The file decides which journal a row belongs to.
      trades.forEach((t) => { if (book === "crypto") t.book = "crypto"; else delete t.book; });
      return { trades, sha: meta.sha, exists: true };
    },

    async putFile(cfg, branch, path, base64, sha, message, repo) {
      const body = { message, content: base64 };
      if (sha) body.sha = sha;
      if (repo.size !== 0 || repo._hasCommits) body.branch = branch;
      await gh(cfg, contentPath(cfg, path), { method: "PUT", body });
      repo._hasCommits = true;
    },

    async deleteFile(cfg, branch, path, sha, message) {
      await gh(cfg, contentPath(cfg, path), { method: "DELETE", body: { message, sha, branch } });
    },

    async uploadCharts(cfg, branch, repo, trades, getChart, existing, onProgress) {
      const paths = new Map();
      let uploaded = 0;
      for (const t of trades) {
        for (const c of t.charts || []) {
          if (existing.has(c.id)) { paths.set(c.id, existing.get(c.id)); continue; }
          const rec = await getChart(c.id);
          if (!rec) continue;
          const path = BOOK_DIR[bookOf(t)] + "charts/" + c.id + "." + (EXT[rec.type] || "png");
          onProgress && onProgress("Uploading chart " + (uploaded + 1) + "…");
          await Sync.putFile(cfg, branch, path, await blobToBase64(rec.blob), null, "Add chart for " + tradeLabel(t), repo);
          existing.set(c.id, path);
          paths.set(c.id, path);
          uploaded++;
        }
      }
      return { paths, uploaded };
    },

    /** Read the remote CSV, apply change(remoteTrades) -> trades, write it back. Retries once on a conflict. */
    async updateCSV(cfg, branch, repo, chartPathMap, change, message, book) {
      const CSV_PATH = csvPath(book);
      for (let attempt = 0; attempt < 2; attempt++) {
        const remote = await Sync.readCSV(cfg, branch, book);
        const next = change(remote.trades);
        if (!next) return { trades: remote.trades.length, unchanged: true };
        next.sort((a, b) => ((a.date || "") + (a.entryTime || "") + (a.tradeNo || 0) < (b.date || "") + (b.entryTime || "") + (b.tradeNo || 0) ? -1 : 1));
        const text = CSV.journalToCSV(next, { chartPath: (c) => chartPathMap.get(c.id) || c.path || BOOK_DIR[book === "crypto" ? "crypto" : "indices"] + "charts/" + c.id + ".webp" });
        try {
          await Sync.putFile(cfg, branch, CSV_PATH, utf8ToBase64(text), remote.sha, typeof message === "function" ? message() : message, repo);
          return { trades: next.length };
        } catch (e) {
          if (attempt === 0 && (e.status === 409 || e.status === 422)) continue;
          throw e;
        }
      }
    },

    /** Save one trade: upload its new charts and add or update its row. */
    async saveTrade(cfg, trade, getChart) {
      const repo = await Sync.check(cfg);
      const branch = Sync.branchOf(cfg, repo);
      const existing = await Sync.chartPaths(cfg, branch);
      const { paths } = await Sync.uploadCharts(cfg, branch, repo, [trade], getChart, existing);
      let isNew = true;
      const r = await Sync.updateCSV(cfg, branch, repo, paths, (rows) => {
        const i = rows.findIndex((x) => x.id === trade.id);
        isNew = i < 0;
        if (i >= 0) rows[i] = trade; else rows.push(trade);
        return rows;
      }, () => (isNew ? "Add " : "Update ") + tradeLabel(trade), bookOf(trade));
      return Object.assign({ isNew }, r);
    },

    /** Remove one trade's row (chart files are left in the repo's history). */
    async deleteTrade(cfg, trade) {
      const repo = await Sync.check(cfg);
      const branch = Sync.branchOf(cfg, repo);
      return Sync.updateCSV(cfg, branch, repo, new Map(), (rows) => {
        const next = rows.filter((x) => x.id !== trade.id);
        return next.length === rows.length ? null : next;
      }, "Remove " + tradeLabel(trade), bookOf(trade));
    },

    /** Upload everything local. Remote rows that are not in this browser are kept. */
    async pushAll(cfg, trades, getChart, onProgress) {
      const repo = await Sync.check(cfg, true);
      const branch = Sync.branchOf(cfg, repo);
      onProgress && onProgress("Checking charts already in the repo…");
      const existing = await Sync.chartPaths(cfg, branch);
      const { paths, uploaded } = await Sync.uploadCharts(cfg, branch, repo, trades, getChart, existing, onProgress);
      let added = 0, updated = 0;
      const files = [];
      for (const book of Object.keys(BOOK_DIR)) {
        const mine = trades.filter((t) => bookOf(t) === book);
        // Don't create an empty crypto file for someone who only trades indices.
        if (!mine.length && book !== "indices") continue;
        onProgress && onProgress("Saving " + csvPath(book) + "…");
        const r = await Sync.updateCSV(cfg, branch, repo, paths, (rows) => {
          const byId = new Map(rows.map((x) => [x.id, x]));
          mine.forEach((t) => {
            const cur = byId.get(t.id);
            if (!cur) { added++; byId.set(t.id, t); }
            else if ((t.updatedAt || 0) >= (cur.updatedAt || 0)) { updated++; byId.set(t.id, t); }
          });
          return [...byId.values()];
        }, book === "crypto" ? "Sync crypto journal from browser" : "Sync journal from browser", book);
        files.push({ path: csvPath(book), total: r.trades });
      }
      return { uploaded, added, updated, total: files.reduce((n, f) => n + f.total, 0), files, branch };
    },

    /* Setup sample charts live in data/setups/<setupId>.<ext> in the private data repo. */
    async setupChartFiles(cfg, branch, setupId) {
      const res = await gh(cfg, contentPath(cfg, "data/setups") + "?ref=" + encodeURIComponent(branch), { allow: [404] });
      if (res.status === 404) return [];
      const list = await res.json();
      return (Array.isArray(list) ? list : []).filter((f) => f.type === "file" && f.name.replace(/\.[a-z0-9]+$/i, "") === setupId);
    },

    async putSetupChart(cfg, setupId, blob) {
      const repo = await Sync.check(cfg);
      const branch = Sync.branchOf(cfg, repo);
      const path = "data/setups/" + setupId + "." + (EXT[blob.type] || "png");
      const old = await Sync.setupChartFiles(cfg, branch, setupId);
      const same = old.find((f) => f.path === path);
      await Sync.putFile(cfg, branch, path, await blobToBase64(blob), same ? same.sha : null, "Sample chart for setup " + setupId, repo);
      for (const f of old) if (f.path !== path) await Sync.deleteFile(cfg, branch, f.path, f.sha, "Replace sample chart for setup " + setupId);
      return path;
    },

    async getSetupChart(cfg, setupId) {
      const repo = await Sync.check(cfg);
      const branch = Sync.branchOf(cfg, repo);
      const f = (await Sync.setupChartFiles(cfg, branch, setupId))[0];
      if (!f) return null;
      const res = await gh(cfg, contentPath(cfg, f.path) + "?ref=" + encodeURIComponent(branch), { accept: "application/vnd.github.raw" });
      const type = MIME[f.name.split(".").pop().toLowerCase()] || "image/png";
      return { blob: new Blob([await res.arrayBuffer()], { type }), type, path: f.path };
    },

    async deleteSetupChart(cfg, setupId) {
      const repo = await Sync.check(cfg);
      const branch = Sync.branchOf(cfg, repo);
      for (const f of await Sync.setupChartFiles(cfg, branch, setupId)) await Sync.deleteFile(cfg, branch, f.path, f.sha, "Remove sample chart for setup " + setupId);
    },

    /** Download the CSV and any charts this browser doesn't have. */
    async pull(cfg, hasChart, putChart, onProgress) {
      const repo = await Sync.check(cfg, true);
      const branch = Sync.branchOf(cfg, repo);
      const idx = await Sync.readCSV(cfg, branch, "indices");
      const cry = await Sync.readCSV(cfg, branch, "crypto");
      if (!idx.exists && !cry.exists) throw new Error("No " + CSV_PATH + " in " + repo.full_name + " yet. Push first.");
      const remote = { trades: idx.trades.concat(cry.trades) };
      let downloaded = 0;
      for (const t of remote.trades) {
        for (const c of t.charts) {
          if (!c.path || (await hasChart(c.id))) continue;
          onProgress && onProgress("Downloading chart " + (downloaded + 1) + "…");
          const res = await gh(cfg, contentPath(cfg, c.path) + "?ref=" + encodeURIComponent(branch), { accept: "application/vnd.github.raw", allow: [404] });
          if (res.status === 404) continue;
          const type = MIME[c.path.split(".").pop().toLowerCase()] || "image/png";
          const blob = new Blob([await res.arrayBuffer()], { type });
          await putChart({ id: c.id, blob, type, created: Date.now() });
          downloaded++;
        }
        t.charts = t.charts.map((c) => ({ id: c.id, caption: c.caption }));
      }
      return { trades: remote.trades, downloaded };
    },
  };

  function tradeLabel(t) {
    return (t.symbol || "?") + " - " + String(t.date || "").replace(/-/g, "") + " T" + (t.tradeNo || 1);
  }

  window.Sync = Sync;
})();
