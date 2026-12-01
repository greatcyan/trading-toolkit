/* Optional sync to a PRIVATE GitHub repository via the REST Contents API.
   Layout in the data repo:
     data/journal.json          trades + pick lists
     data/charts/<chartId>.<ext> chart images
   Safety: every push/pull first checks the repo is private and refuses otherwise. */
(function () {
  "use strict";
  const API = "https://api.github.com";
  const JOURNAL_PATH = "data/journal.json";

  function headers(cfg, accept) {
    return {
      Authorization: "Bearer " + cfg.token,
      Accept: accept || "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    };
  }

  async function gh(cfg, path, opts) {
    opts = opts || {};
    const res = await fetch(API + path, {
      method: opts.method || "GET",
      headers: Object.assign(headers(cfg, opts.accept), opts.body ? { "Content-Type": "application/json" } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    if (opts.allow && opts.allow.includes(res.status)) return { status: res.status, res };
    if (!res.ok) {
      let msg = res.status + " " + res.statusText;
      try { const j = await res.json(); if (j.message) msg = j.message + " (" + res.status + ")"; } catch (e) { /* ignore */ }
      throw new Error(msg);
    }
    return { status: res.status, res };
  }

  function repoPath(cfg) {
    return "/repos/" + encodeURIComponent(cfg.owner) + "/" + encodeURIComponent(cfg.repo);
  }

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

  function extFor(type) {
    return ({ "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif" })[type] || "img";
  }

  const Sync = {
    isConfigured(cfg) {
      return !!(cfg && cfg.owner && cfg.repo && cfg.token);
    },

    /** Returns repo info; throws if the repo is public. */
    async check(cfg) {
      if (!Sync.isConfigured(cfg)) throw new Error("Fill in owner, repo and token first.");
      const { res } = await gh(cfg, repoPath(cfg));
      const repo = await res.json();
      if (!repo.private) {
        throw new Error("Refusing to sync: " + repo.full_name + " is PUBLIC. Use a private repository for your trade data.");
      }
      return repo;
    },

    async remotePaths(cfg, branch) {
      const r = await gh(cfg, repoPath(cfg) + "/git/trees/" + encodeURIComponent(branch) + "?recursive=1", { allow: [404, 409] });
      if (r.status === 404 || r.status === 409) return { empty: true, paths: new Map() };
      const tree = await r.res.json();
      const paths = new Map();
      (tree.tree || []).forEach((n) => { if (n.type === "blob") paths.set(n.path, n.sha); });
      return { empty: false, paths };
    },

    async putFile(cfg, branch, path, base64, sha, message, emptyRepo) {
      const body = { message, content: base64 };
      if (sha) body.sha = sha;
      if (!emptyRepo) body.branch = branch;
      await gh(cfg, repoPath(cfg) + "/contents/" + path.split("/").map(encodeURIComponent).join("/"), { method: "PUT", body });
    },

    async getRaw(cfg, branch, path) {
      const r = await gh(cfg, repoPath(cfg) + "/contents/" + path.split("/").map(encodeURIComponent).join("/") + "?ref=" + encodeURIComponent(branch),
        { accept: "application/vnd.github.raw", allow: [404] });
      if (r.status === 404) return null;
      return r.res;
    },

    /** Upload new charts, then the journal file. onProgress(text). */
    async push(cfg, payload, getChart, onProgress) {
      const repo = await Sync.check(cfg);
      const branch = cfg.branch || repo.default_branch || "main";
      const { empty, paths } = await Sync.remotePaths(cfg, branch);
      let emptyRepo = empty && repo.size === 0;

      const chartRefs = [];
      payload.trades.forEach((t) => (t.charts || []).forEach((c) => chartRefs.push(c)));
      let uploaded = 0;
      for (const c of chartRefs) {
        const rec = await getChart(c.id);
        if (!rec) continue;
        const path = "data/charts/" + c.id + "." + extFor(rec.type);
        if (paths.has(path)) continue;
        onProgress && onProgress("Uploading chart " + (uploaded + 1) + "…");
        await Sync.putFile(cfg, branch, path, await blobToBase64(rec.blob), null, "Add chart " + c.id, emptyRepo);
        emptyRepo = false;
        uploaded++;
      }
      onProgress && onProgress("Saving journal…");
      const json = JSON.stringify(payload, null, 1);
      await Sync.putFile(cfg, branch, JOURNAL_PATH, utf8ToBase64(json), paths.get(JOURNAL_PATH) || null,
        "Update journal (" + payload.trades.length + " trades)", emptyRepo);
      return { uploaded, trades: payload.trades.length, branch };
    },

    /** Download the journal and any charts missing locally. */
    async pull(cfg, hasChart, putChart, onProgress) {
      const repo = await Sync.check(cfg);
      const branch = cfg.branch || repo.default_branch || "main";
      const res = await Sync.getRaw(cfg, branch, JOURNAL_PATH);
      if (!res) throw new Error("No " + JOURNAL_PATH + " in " + repo.full_name + " yet. Push first.");
      const payload = await res.json();
      const { paths } = await Sync.remotePaths(cfg, branch);
      let downloaded = 0;
      for (const t of payload.trades || []) {
        for (const c of t.charts || []) {
          if (await hasChart(c.id)) continue;
          const path = [...paths.keys()].find((p) => p.startsWith("data/charts/" + c.id + "."));
          if (!path) continue;
          onProgress && onProgress("Downloading chart " + (downloaded + 1) + "…");
          const r = await Sync.getRaw(cfg, branch, path);
          if (!r) continue;
          const blob = await r.blob();
          const ext = path.split(".").pop();
          const type = ({ webp: "image/webp", png: "image/png", jpg: "image/jpeg", gif: "image/gif" })[ext] || blob.type;
          await putChart({ id: c.id, blob: new Blob([blob], { type }), type, created: Date.now() });
          downloaded++;
        }
      }
      return { payload, downloaded };
    },
  };

  window.Sync = Sync;
})();
