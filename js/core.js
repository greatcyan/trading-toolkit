/* App shell: tool registry, hash routing and shared helpers.
   Adding a tool:
     1. Create js/tools/<name>.js
     2. Call ITJ.registerTool({ id, label, order, mount(viewEl, ctx), onShow?(ctx) })
     3. Add <script src="js/tools/<name>.js"> to index.html before ITJ.start()
   The journal API is available to tools as ctx.journal (e.g. ctx.journal.openNew(prefill)). */
(function () {
  "use strict";
  const tools = [];
  let started = false;

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  let toastTimer = null;
  function toast(msg, ms) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms || 2600);
  }

  function fmtNum(n, dp) {
    if (n == null || n === "" || !isFinite(n)) return "–";
    return Number(n).toLocaleString(undefined, { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }

  function fmtR(r) {
    if (r == null || r === "" || !isFinite(r)) return "–";
    const n = Math.round(Number(r) * 100) / 100;
    return (n > 0 ? "+" : "") + n.toFixed(2).replace(/\.?0+$/, "") + "R";
  }

  function registerTool(tool) {
    if (!tool || !tool.id) throw new Error("Tool needs an id");
    tool.order = tool.order == null ? 100 : tool.order;
    tools.push(tool);
    tools.sort((a, b) => a.order - b.order);
    if (started) { mountTool(tool); renderTabs(); route(); }
  }

  function viewFor(tool) {
    let el = document.querySelector('.view[data-view="' + tool.id + '"]');
    if (!el) {
      el = document.createElement("section");
      el.className = "view";
      el.dataset.view = tool.id;
      el.hidden = true;
      document.getElementById("tool-views").appendChild(el);
    }
    return el;
  }

  function mountTool(tool) {
    if (tool._mounted) return;
    tool._el = viewFor(tool);
    try { tool.mount && tool.mount(tool._el, ITJ); } catch (e) { console.error("Tool failed to mount:", tool.id, e); }
    tool._mounted = true;
  }

  function renderTabs() {
    const nav = document.getElementById("tabs");
    nav.innerHTML = tools.map((t) => '<a href="#' + esc(t.id) + '" data-tab="' + esc(t.id) + '">' + esc(t.label) + "</a>").join("");
  }

  function route() {
    const id = (location.hash || "").slice(1);
    const active = tools.find((t) => t.id === id) || tools[0];
    if (!active) return;
    tools.forEach((t) => { if (t._el) t._el.hidden = t !== active; });
    document.querySelectorAll("[data-tab]").forEach((a) => {
      if (a.dataset.tab === active.id) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    document.querySelectorAll(".top-actions[data-for]").forEach((el) => { el.hidden = el.dataset.for !== active.id; });
    ITJ.activeTool = active.id;
    document.title = active.label + " · Trading Toolkit";
    try { active.onShow && active.onShow(ITJ); } catch (e) { console.error(e); }
  }

  function go(id) {
    if (location.hash.slice(1) === id) route(); else location.hash = id;
  }

  function start() {
    if (started) return;
    started = true;
    tools.forEach(mountTool);
    renderTabs();
    window.addEventListener("hashchange", route);
    route();
  }

  const ITJ = { registerTool, start, go, toast, esc, fmtNum, fmtR, tools, journal: null, activeTool: null };
  window.ITJ = ITJ;
})();
