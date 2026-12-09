/* Setups playbook: lists the trading setups from js/setups-data.js with guidelines, notes,
   reminders and a sample chart slot for each. */
(function () {
  "use strict";
  const { esc, toast } = ITJ;

  const SECTIONS = [
    { key: "guidelines", label: "Guidelines" },
    { key: "notes", label: "Notes" },
    { key: "reminders", label: "Reminders" },
  ];

  const STYLE = `
  .su { display: flex; flex-direction: column; gap: 18px; }
  .su .su-rules { border-left: 3px solid var(--accent); background: var(--accent-soft); border-radius: var(--radius); padding: 12px 16px; }
  .su .su-rules h3 { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); margin: 0 0 6px; }
  .su .su-rules ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; font-weight: 600; }
  .su .su-entries h3 { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); margin: 0 0 8px; }
  .su .su-entry-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px; }
  .su .su-entry { gap: 8px; }
  .su .su-entry h4 { margin: 0; font-size: 0.98rem; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .su .su-entry p { margin: 0; color: var(--muted); font-size: 0.88rem; }
  .su .su-entry ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 3px; font-size: 0.9rem; }
  .su .su-badge { font: 700 0.7rem/1 var(--font-mono); padding: 4px 7px; border-radius: 6px; background: var(--accent-soft); color: var(--accent); letter-spacing: 0.03em; }
  .su .su-entry.banned { border-color: var(--loss); background: var(--loss-soft); }
  .su .su-entry.banned h4 { color: var(--loss); }
  .su .su-entry.banned h4 span:first-child { text-decoration: line-through; text-decoration-thickness: 2px; }
  .su .su-entry.banned .su-badge { background: var(--loss); color: #fff; text-decoration: none; }
  .su .su-entry.banned p, .su .su-entry.banned ul { color: var(--fg); }
  .su .su-jump { display: flex; gap: 6px; flex-wrap: wrap; }
  .su .su-group { display: flex; flex-direction: column; gap: 10px; }
  .su .su-group-head { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
  .su .su-group-head h3 { margin: 0; font-size: 1.05rem; }
  .su .su-group-head p { margin: 0; color: var(--muted); font-size: 0.88rem; }
  .su .su-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 12px; align-items: start; }
  .su .su-card { scroll-margin-top: 80px; }
  .su .su-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
  .su .su-title { display: flex; align-items: center; gap: 8px; }
  .su .su-title h4 { margin: 0; font-size: 1rem; }
  .su .su-code { font: 700 0.72rem/1 var(--font-mono); padding: 4px 7px; border-radius: 6px; letter-spacing: 0.04em; }
  .su .su-code.ir { background: var(--accent-soft); color: var(--accent); }
  .su .su-code.or { background: var(--warn-bg, var(--be-soft)); color: var(--warn-fg, var(--fg)); }
  .su .su-sec h5 { margin: 0 0 4px; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); }
  .su .su-sec ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 3px; font-size: 0.92rem; }
  .su .su-chart { min-height: 90px; display: grid; place-items: center; text-align: center; gap: 8px; cursor: pointer; outline: none; }
  .su .su-chart:focus-visible, .su .su-chart.drag { border-color: var(--accent); background: var(--accent-soft); }
  .su .su-chart .btn { font-style: normal; }
  .su .su-chart-img { display: block; width: 100%; border: 1px solid var(--line); border-radius: 6px; cursor: zoom-in; background: #fff; }
  .su .su-chart-bar { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 6px; font-size: 0.78rem; color: var(--muted); }
  .su-lightbox { position: fixed; inset: 0; z-index: 300; background: rgb(0 0 0 / 0.85); display: grid; place-items: center; cursor: zoom-out; }
  .su-lightbox img { width: 95vw; height: 90vh; object-fit: contain; }
  .su .su-example ol { margin: 0 0 8px; padding-left: 20px; font-size: 0.92rem; display: flex; flex-direction: column; gap: 3px; }
  .su .su-empty { border: 1px dashed var(--line-strong, var(--line)); border-radius: 6px; padding: 7px 10px; color: var(--muted); font-size: 0.85rem; font-style: italic; }
  `;

  function sectionHtml(setup, sec) {
    const items = (setup[sec.key] || []).filter((x) => String(x).trim());
    const body = items.length
      ? "<ul>" + items.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul>"
      : '<div class="su-empty">' + esc(sec.label) + " not added yet</div>";
    return '<div class="su-sec"><h5>' + esc(sec.label) + "</h5>" + body + "</div>";
  }

  function cardHtml(group, setup) {
    const code = esc(group.code);
    return '<article class="card su-card" id="setup-' + esc(setup.id) + '">' +
      '<div class="su-card-head"><div class="su-title"><span class="su-code ' + code.toLowerCase() + '">' + code + "</span><h4>" + esc(setup.name) + "</h4></div>" +
      "</div>" +
      SECTIONS.map((sec) => sectionHtml(setup, sec)).join("") +
      '<div class="su-sec"><h5>Sample chart</h5><div data-chart="' + esc(setup.id) + '"></div></div>' +
      (setup.examples || []).map(exampleHtml).join("") +
      "</article>";
  }

  // Worked example: a real trade broken down step by step, with its own built-in diagram.
  function exampleHtml(ex) {
    const items = (ex.points || []).filter((x) => String(x).trim());
    return '<div class="su-sec su-example"><h5>Worked example' + (ex.title ? ": " + esc(ex.title) : "") + "</h5>" +
      (items.length ? "<ol>" + items.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ol>" : "") +
      (ex.chart ? '<img class="su-chart-img" src="' + esc(ex.chart) + '" alt="Worked example diagram" data-zoom-src="' + esc(ex.chart) + '">' : "") +
      "</div>";
  }

  /* ---------- Sample charts: kept in this browser and, when GitHub sync is set up, in the private data repo ---------- */
  const metaKey = (id) => "setupChart:" + id;
  const urls = new Map();
  let root = null;

  async function syncCfg() {
    try { const c = await Store.getMeta("sync", null); return window.Sync && Sync.isConfigured(c) ? c : null; } catch (e) { return null; }
  }

  const defaults = new Map(); // setup id -> built-in chart path from setups-data.js
  const chartUrl = (id) => urls.get(id) || defaults.get(id);

  function renderChart(id) {
    const slot = root && root.querySelector('[data-chart="' + id + '"]');
    if (!slot) return;
    const own = urls.get(id), url = chartUrl(id);
    slot.innerHTML = url
      ? '<img class="su-chart-img" src="' + esc(url) + '" alt="Sample chart" data-zoom="' + esc(id) + '">' +
        '<div class="su-chart-bar"><span>Click to enlarge</span><span class="row">' +
        '<button class="btn small ghost" type="button" data-pick="' + esc(id) + '">' + (own ? "Replace" : "Use my own") + "</button>" +
        (own ? '<button class="btn small ghost danger" type="button" data-remove="' + esc(id) + '">' + (defaults.has(id) ? "Reset" : "Remove") + "</button>" : "") + "</span></div>"
      : '<div class="su-empty su-chart" tabindex="0" data-drop="' + esc(id) + '" title="Click, then paste (Ctrl+V) or drop an image">' +
        "<span>Sample chart not added yet</span>" +
        '<button class="btn small ghost" type="button" data-pick="' + esc(id) + '">Add sample chart</button>' +
        '<span class="small">or paste / drop an image here</span></div>';
  }

  function show(id, blob) {
    if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
    if (blob) urls.set(id, URL.createObjectURL(blob)); else urls.delete(id);
    renderChart(id);
  }

  async function loadCharts(ids) {
    const missing = [];
    for (const id of ids) {
      try {
        const rec = await Store.getMeta(metaKey(id), null);
        if (rec && rec.blob) show(id, rec.blob); else { renderChart(id); missing.push(id); }
      } catch (e) { renderChart(id); }
    }
    const cfg = missing.length && (await syncCfg());
    if (!cfg) return;
    for (const id of missing) {
      try {
        const rec = await Sync.getSetupChart(cfg, id);
        if (rec) { await Store.setMeta(metaKey(id), rec); show(id, rec.blob); }
      } catch (e) { console.warn("Setup chart download failed:", id, e); }
    }
  }

  async function saveChart(id, file) {
    if (!file || !/^image\//.test(file.type)) { toast("That isn't an image."); return; }
    const rec = { blob: file, type: file.type, created: Date.now() };
    await Store.setMeta(metaKey(id), rec);
    show(id, file);
    const cfg = await syncCfg();
    if (!cfg) { toast("Saved in this browser only. Set up GitHub sync in Settings to keep it in your private data repo.", 6000); return; }
    toast("Uploading sample chart…");
    try {
      rec.path = await Sync.putSetupChart(cfg, id, file);
      await Store.setMeta(metaKey(id), rec);
      toast("Sample chart saved to your private data repo.");
    } catch (e) { toast("Saved in this browser, but the GitHub upload failed: " + e.message, 6000); }
  }

  async function removeChart(id) {
    if (!window.confirm("Remove your uploaded sample chart? It is also deleted from your private data repo.")) return;
    await Store.deleteMeta(metaKey(id));
    show(id, null);
    const cfg = await syncCfg();
    if (!cfg) return;
    try { await Sync.deleteSetupChart(cfg, id); toast("Sample chart removed."); }
    catch (e) { toast("Removed here, but the GitHub delete failed: " + e.message, 6000); }
  }

  function zoom(id, src) {
    const url = src || chartUrl(id);
    if (!url) return;
    const box = document.createElement("div");
    box.className = "su-lightbox";
    box.innerHTML = '<img src="' + esc(url) + '" alt="Sample chart">';
    const close = () => { box.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    box.addEventListener("click", close);
    document.addEventListener("keydown", onKey);
    document.body.appendChild(box);
  }

  function allSetups(data) {
    return data.groups.reduce((acc, g) => acc.concat(g.setups.map((s) => ({ group: g, setup: s }))), []);
  }

  ITJ.registerTool({
    id: "setups",
    label: "Setups",
    order: 3,
    mount(el) {
      const style = document.createElement("style");
      style.textContent = STYLE;
      document.head.appendChild(style);
      el.classList.add("su");
      root = el;
      const data = ITJ.setups || { rules: [], groups: [] };
      const list = allSetups(data);

      el.innerHTML =
        '<div class="tool-head"><div><h2>Setups</h2><p>Each setup has space for guidelines, notes, reminders and a sample chart. These will be filled in over time.</p></div></div>' +
        (data.rules.length ? '<section class="su-rules"><h3>Rules</h3><ul>' + data.rules.map((r) => "<li>" + esc(r) + "</li>").join("") + "</ul></section>" : "") +
        ((data.entryTypes || []).length ? '<section class="su-entries"><h3>Reminders · Entry types</h3><div class="su-entry-grid">' +
          data.entryTypes.map((t) => '<article class="card su-entry' + (t.banned ? " banned" : "") + '"><h4>' +
            '<span>' + esc(t.name) + "</span>" + (t.badge ? '<span class="su-badge">' + esc(t.badge) + "</span>" : "") + "</h4>" +
            (t.summary ? "<p>" + esc(t.summary) + "</p>" : "") +
            ((t.items || []).length ? "<ul>" + t.items.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul>" : "") + "</article>").join("") +
          "</div></section>" : "") +
        '<nav class="su-jump" aria-label="Jump to setup">' +
        list.map(({ group, setup }) => '<button type="button" class="chip-btn" data-jump="' + esc(setup.id) + '">' + esc(group.code + " · " + setup.name) + "</button>").join("") +
        "</nav>" +
        data.groups.map((g) =>
          '<section class="su-group"><div class="su-group-head"><h3>' + esc(g.name + " (" + g.code + ")") + "</h3>" +
          (g.description ? "<p>" + esc(g.description) + "</p>" : "") + "</div>" +
          '<div class="su-grid">' + g.setups.map((s) => cardHtml(g, s)).join("") + "</div></section>").join("");

      el.addEventListener("click", (e) => {
        const jump = e.target.closest("[data-jump]");
        if (jump) {
          const card = el.querySelector("#setup-" + jump.dataset.jump);
          if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
          return;
        }
        const pick = e.target.closest("[data-pick]");
        if (pick) { picking = pick.dataset.pick; fileInput.value = ""; fileInput.click(); return; }
        const rm = e.target.closest("[data-remove]");
        if (rm) { removeChart(rm.dataset.remove); return; }
        const z = e.target.closest("[data-zoom]");
        if (z) { zoom(z.dataset.zoom); return; }
        const zs = e.target.closest("[data-zoom-src]");
        if (zs) { zoom(null, zs.dataset.zoomSrc); return; }
        const drop = e.target.closest("[data-drop]");
        if (drop) drop.focus();
      });

      let picking = null;
      const fileInput = document.createElement("input");
      fileInput.type = "file";
      fileInput.accept = "image/*";
      fileInput.hidden = true;
      el.appendChild(fileInput);
      fileInput.addEventListener("change", () => { if (picking && fileInput.files[0]) saveChart(picking, fileInput.files[0]); });

      el.addEventListener("paste", (e) => {
        const slot = e.target.closest && e.target.closest("[data-drop]");
        const item = [...((e.clipboardData && e.clipboardData.items) || [])].find((i) => i.type.startsWith("image/"));
        if (!slot || !item) return;
        e.preventDefault();
        e.stopPropagation();
        saveChart(slot.dataset.drop, item.getAsFile());
      });
      el.addEventListener("dragover", (e) => {
        const slot = e.target.closest("[data-drop]");
        if (!slot) return;
        e.preventDefault();
        slot.classList.add("drag");
      });
      el.addEventListener("dragleave", (e) => { const slot = e.target.closest("[data-drop]"); if (slot) slot.classList.remove("drag"); });
      el.addEventListener("drop", (e) => {
        const slot = e.target.closest("[data-drop]");
        if (!slot) return;
        e.preventDefault();
        slot.classList.remove("drag");
        const f = [...(e.dataTransfer.files || [])].find((x) => x.type.startsWith("image/"));
        if (f) saveChart(slot.dataset.drop, f);
      });

      list.forEach(({ setup }) => { if (setup.chart) defaults.set(setup.id, setup.chart); });
      loadCharts(list.map(({ setup }) => setup.id));
    },
  });
})();
