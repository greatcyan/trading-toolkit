/* Journal tool: trade list, stats, editor with chart uploads, review panel, data import/export and sync. */
(function () {
  "use strict";
  const { esc, toast, fmtR, fmtNum } = ITJ;
  const $ = (id) => document.getElementById(id);
  // Public edition (journal/index.html): Journal + Analytics only, generic pick lists, no crypto journal or personal rules.
  const PUBLIC = window.ITJ_EDITION === "public";

  // The 7 playbook setups (Setups tab) in their journal naming, e.g. "IR Range Trade Setup".
  const PLAYBOOK_SETUPS = ((ITJ.setups && ITJ.setups.groups) || [])
    .reduce((a, g) => a.concat((g.setups || []).map((x) => x.journalName).filter(Boolean)), []);
  const MISTAKE_TAGS = ["No mistake", "Early entry", "Late entry", "Moved SL", "No signal", "FOMO", "Cut winner", "Revenge trade"];
  const PIVOT_LEVELS = ["R1", "R2", "R3", "S1", "S2", "S3"];
  const DEFAULT_LISTS = PUBLIC ? {
    symbols: ["US100", "US500", "US30", "DE40", "XAUUSD", "EURUSD", "BTCUSD"],
    cryptoSymbols: [],
    setups: ["Breakout", "Pullback", "Reversal", "Range"],
    approaches: ["Aggressive", "Confirmation"],
    types: ["Break & retest", "Engulfing", "Pin bar"],
    sessions: ["Asia", "London", "New York"],
    tags: MISTAKE_TAGS.slice(),
    stacks: ["Key level", "Minor level", "Pivot", ...PIVOT_LEVELS, "Prior high/low", "Structure", "MA", "Fib", "Round number"],
  } : {
    symbols: ["US100", "US30", "US500", "GER40", "HK50"],
    cryptoSymbols: ["BTC", "ETH", "CVX", "NES", "PIEVERSE", "MMT", "NIGHT", "DGAI", "INIT", "ROBO"],
    setups: PLAYBOOK_SETUPS.length ? PLAYBOOK_SETUPS.slice() : ["OR Swing Continuation Setup", "IR Swing Continuation Setup"],
    approaches: ["Semi-Aggressive", "Transition"],
    types: ["Level Re-break Entry", "Swing Confirmation"],
    sessions: ["Asia", "EU Open", "US Open"],
    tags: MISTAKE_TAGS.slice(),
    stacks: ["Key level", "Minor level", "Pivot", ...PIVOT_LEVELS, "Prior raid", "PA structure", "MA", "Fib", "Psych level"],
  };
  const LISTS_VERSION = 3;

  /* Quick-pick chip groups in the trade form. Each writes to the input #e-<field>.
     opts: fixed values, or list: a key of state.lists. multi: several values joined with "; ". */
  const PICKS = {
    mode: { opts: ["Live", "Demo", "Backtest"] },
    setup: { list: "setups", short: (v) => v.replace(/\s+Setup$/i, "") },
    session: { list: "sessions" },
    macroTrend: { opts: ["Up", "Down", "Side"] },
    microTrend: { opts: ["Up", "Down", "Side"] },
    news: { opts: ["Yes", "No"] },
    rangeState: { opts: ["IR", "OR"] },
    stacks: { list: "stacks", multi: true },
    levelAction: { opts: ["Hold", "Break"] },
    entryApproach: { list: "approaches" },
    signal: { opts: ["Body close", "Engulfing", "Pivot", "Hammer"] },
    slBasis: {
      multi: true,
      opts: () => ["Below stacks", "Box edge", "Swing", ".382", BOOKS[state.book].micro + " MAs", BOOKS[state.book].macro + " MAs", "Parallel level"],
      label: (v) => slLabel(v, (document.querySelector('input[name="direction"]:checked') || {}).value),
    },
    followedPlan: { opts: ["Yes", "No"] },
    exitReason: { opts: ["TP", "SL", "BE", "Manual"] },
    hit1R: { opts: ["Yes", "No"] },
    emotion: { opts: ["1", "2", "3", "4", "5"] },
  };
  const MULTI_SEP = "; ";
  /* SL basis values are stored direction-neutral (".382", "M1 MAs"...) so analytics groups longs and shorts together;
     the label reads "Below" for longs and "Above" for shorts. "Below stacks" predates this and is kept as stored. */
  const SL_SIDED = /^(\.382|M1 MAs|M5 MAs|M15 MAs|H1 MAs|Parallel level)$/i;
  const slBasisOf = (t) => String((t && t.slBasis) || "").split(";").map((x) => x.trim()).filter(Boolean);
  const slBasisLabel = (t) => slBasisOf(t).map((v) => slLabel(v, t.direction)).join(", ");
  function slLabel(v, direction) {
    if (!v) return "";
    const side = direction === "Short" ? "Above" : direction === "Long" ? "Below" : "";
    if (/^below stacks$/i.test(v)) return direction === "Short" ? "Above stacks" : v;
    return side && SL_SIDED.test(v) ? side + " " + v.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()) : v;
  }
  // Fields carried into the next trade by "Copy last trade" (prices, results and notes are not).
  const COPY_FIELDS = ["mode", "symbol", "setup", "session", "direction", "entryApproach", "entryType", "timeframe",
    "macroTrend", "microTrend", "news", "rangeState", "rangeSize", "stacks", "levelAction", "signal", "slBasis"];
  // Fields kept by "Save & add another" and, for backtests, by every new trade.
  const STICKY_FIELDS = ["mode", "symbol", "setup", "session", "entryApproach", "timeframe"];
  const PAGE = 150;

  /* Two separate journals share this view: "indices" (Journal tab) and "crypto" (Crypto Journal tab).
     state.all holds every trade; state.trades is the active journal's trades (read-only copy). */
  const BOOKS = {
    indices: { tab: "journal", label: "Journal", symKey: "symbols", macro: "M15", micro: "M1", tf: "M1" },
    crypto: { tab: "crypto", label: "Crypto Journal", symKey: "cryptoSymbols", macro: "H1", micro: "M5", tf: "M5" },
  };
  const bookOf = (t) => (t && t.book === "crypto" ? "crypto" : "indices");
  const state = {
    all: [],
    book: "indices",
    lists: JSON.parse(JSON.stringify(DEFAULT_LISTS)),
    plan: Tranches.clonePlan(), // default exit plan (Settings → Exit plan), copied into each new trade
    sort: { key: "date", dir: -1 },
    view: [],
    shown: PAGE,
    review: { id: null, chart: 0 },
    editor: null, // { trade, charts:[{id, caption, blob?, url, isNew}], removed:[] }
  };
  Object.defineProperty(state, "trades", { get: () => state.all.filter((t) => bookOf(t) === state.book) });
  const B = () => BOOKS[state.book];
  /** Replace or add trades in state.all by id. */
  function upsertAll(list) {
    const byId = new Map(state.all.map((t) => [t.id, t]));
    list.forEach((t) => byId.set(t.id, t));
    state.all = [...byId.values()];
  }

  /* ---------- Helpers ---------- */
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const num = (v) => (v === "" || v == null || !isFinite(Number(v)) ? null : Number(v));
  const todayISO = () => {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  };

  function tradeName(t) {
    return (t.symbol || "?") + " - " + String(t.date || "").replace(/-/g, "") + " T" + (t.tradeNo || 1);
  }

  function computedR(t) {
    const e = num(t.entryPrice), s = num(t.stopPrice), x = num(t.exitPrice);
    if (e == null || s == null || x == null || !t.direction) return null;
    const long = t.direction === "Long";
    const risk = long ? e - s : s - e;
    if (risk <= 0) return null;
    return Math.round(((long ? x - e : e - x) / risk) * 100) / 100;
  }
  function plannedRR(t) {
    const e = num(t.entryPrice), s = num(t.stopPrice), tp = num(t.targetPrice);
    if (e == null || s == null || tp == null) return null;
    const risk = Math.abs(e - s);
    return risk > 0 ? Math.round((Math.abs(tp - e) / risk) * 100) / 100 : null;
  }
  /** R as logged; else realized from tranche fills; else from entry, stop and exit price. */
  const rOf = (t) => (num(t.r) != null ? num(t.r) : Tranches.used(t) && Tranches.realizedR(t.tranches) != null ? Tranches.realizedR(t.tranches) : computedR(t));
  /** Price at a given R for this trade (for tranche targets and the average exit). */
  function priceAtR(t, r) {
    const e = num(t.entryPrice), s = num(t.stopPrice);
    if (e == null || s == null || r == null || !t.direction) return null;
    const risk = Math.abs(e - s);
    if (!risk) return null;
    const p = t.direction === "Long" ? e + r * risk : e - r * risk;
    const dp = Math.min(6, Math.max(((String(e).split(".")[1] || "").length), ((String(s).split(".")[1] || "").length)));
    return Number(p.toFixed(dp));
  }
  /** Trades saved before Mode existed count as Live. */
  const modeOf = (t) => t.mode || "Live";
  const stacksOf = (t) => (Array.isArray(t.stacks) ? t.stacks : []);
  const stackCount = (t) => stacksOf(t).length;
  /** Minutes between entry and exit time (wraps past midnight). */
  function minutesInTrade(t) {
    const m = (s) => { const x = /^(\d{1,2}):(\d{2})/.exec(s || ""); return x ? Number(x[1]) * 60 + Number(x[2]) : null; };
    const a = m(t.entryTime), b = m(t.exitTime);
    if (a == null || b == null) return null;
    return (b - a + 1440) % 1440;
  }
  const fmtMinutes = (n) => (n == null ? "" : n < 60 ? n + " min" : Math.floor(n / 60) + "h " + String(n % 60).padStart(2, "0") + "m");
  /** IR / OR from the setup name, e.g. "IR Range Trade Setup" -> "IR". */
  const rangeFromSetup = (setup) => { const m = /^\s*(IR|OR)\b/i.exec(setup || ""); return m ? m[1].toUpperCase() : ""; };
  function outcome(t) {
    const r = rOf(t);
    if (r == null) return "";
    return r > 0.05 ? "Win" : r < -0.05 ? "Loss" : "BE";
  }
  const sortKey = (t) => (t.date || "") + " " + (t.entryTime || "99:99") + " " + String(t.tradeNo || 0).padStart(3, "0");

  function fmtDate(iso, long) {
    if (!iso) return "–";
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString(undefined, long ? { weekday: "short", year: "numeric", month: "short", day: "numeric" } : { year: "numeric", month: "2-digit", day: "2-digit" });
  }

  /* ---------- Chart object URLs (cached) ---------- */
  const urlCache = new Map();
  async function chartURL(id) {
    if (urlCache.has(id)) return urlCache.get(id);
    const rec = await Store.getChart(id);
    if (!rec) return null;
    const url = URL.createObjectURL(rec.blob);
    urlCache.set(id, url);
    return url;
  }
  function dropURL(id) {
    if (urlCache.has(id)) { URL.revokeObjectURL(urlCache.get(id)); urlCache.delete(id); }
  }

  /** Resize to max 2400px wide and re-encode as WebP (falls back to original). */
  async function processImage(file) {
    const MAX = 2400;
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, MAX / bmp.width);
      const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      canvas.getContext("2d").drawImage(bmp, 0, 0, w, h);
      if (bmp.close) bmp.close();
      const blob = await new Promise((res) => canvas.toBlob(res, "image/webp", 0.9));
      if (blob && blob.type === "image/webp" && (blob.size < file.size || scale < 1)) return { blob, type: "image/webp", w, h };
      return { blob: file, type: file.type || "image/png", w, h };
    } catch (e) {
      return { blob: file, type: file.type || "image/png" };
    }
  }

  /* ---------- Load / save ---------- */
  async function load() {
    try {
      state.all = await Store.allTrades();
      const lists = await Store.getMeta("lists", null);
      if (lists) state.lists = Object.assign({}, DEFAULT_LISTS, lists);
      const listsVersion = await Store.getMeta("listsVersion", 1);
      if (lists && listsVersion < LISTS_VERSION) {
        const has = (key, v) => state.lists[key].some((x) => x.toLowerCase() === v.toLowerCase());
        if (listsVersion < 2) {
          // Backtesting: add the 7 playbook setups and mistake tags, drop banned entry types.
          const add = (key, vals) => vals.slice().reverse().forEach((v) => { if (!has(key, v)) state.lists[key].unshift(v); });
          add("setups", DEFAULT_LISTS.setups);
          add("tags", MISTAKE_TAGS);
          add("approaches", DEFAULT_LISTS.approaches);
          state.lists.approaches = state.lists.approaches.filter((v) => !/^(aggressive|conservative)$/i.test(v));
        }
        if (listsVersion < 3) {
          // Pivot point levels as stacks, placed right after "Pivot" (or at the end if it was removed).
          const missing = PIVOT_LEVELS.filter((v) => !has("stacks", v));
          const at = state.lists.stacks.findIndex((x) => x.toLowerCase() === "pivot");
          state.lists.stacks.splice(at < 0 ? state.lists.stacks.length : at + 1, 0, ...missing);
        }
        await Store.setMeta("lists", state.lists);
      }
      await Store.setMeta("listsVersion", LISTS_VERSION);
      state.plan = Tranches.clonePlan(await Store.getMeta("exitPlan", null));
    } catch (e) {
      console.error(e);
      toast("This browser blocked local storage. Trades can't be saved here.", 6000);
    }
    refreshDatalists();
    refreshFilterOptions();
    render();
    try {
      ui.guideHidden = !!(await Store.getMeta("guideHidden", false));
      ui.guidePinned = !!(await Store.getMeta("guidePinned", false));
      ui.reviewed = !!(await Store.getMeta("reviewedOnce", false));
    } catch (e) { /* storage blocked */ }
    refreshSyncUI();
  }

  function mergeListValues() {
    let changed = false;
    const add = (key, v) => {
      v = (v || "").trim();
      if (v && !state.lists[key].some((x) => x.toLowerCase() === v.toLowerCase())) { state.lists[key].push(v); changed = true; }
    };
    state.all.forEach((t) => {
      add(BOOKS[bookOf(t)].symKey, t.symbol); add("setups", t.setup); add("approaches", t.entryApproach);
      add("types", t.entryType); add("sessions", t.session); (t.tags || []).forEach((g) => add("tags", g));
      stacksOf(t).forEach((g) => add("stacks", g));
    });
    if (changed) Store.setMeta("lists", state.lists).catch(() => {});
    return changed;
  }

  function refreshDatalists() {
    mergeListValues();
    const fill = (id, arr) => { $(id).innerHTML = arr.map((v) => '<option value="' + esc(v) + '"></option>').join(""); };
    fill("dl-symbols", state.lists[B().symKey] || []);
    fill("dl-setups", state.lists.setups);
    fill("dl-approaches", state.lists.approaches);
    fill("dl-types", state.lists.types);
    fill("dl-sessions", state.lists.sessions);
    fill("dl-tags", state.lists.tags);
  }

  function refreshFilterOptions() {
    const opt = (sel, label, values) => {
      const cur = $(sel).value;
      $(sel).innerHTML = '<option value="">' + esc(label) + "</option>" + values.map((v) => "<option>" + esc(v) + "</option>").join("");
      if (values.includes(cur)) $(sel).value = cur;
    };
    const uniq = (f) => [...new Set(state.trades.map(f).filter(Boolean))].sort();
    opt("f-symbol", "All", uniq((t) => t.symbol));
    opt("f-setup", "All", uniq((t) => t.setup));
  }

  /* ---------- Filtering, stats, list ---------- */
  function filtered() {
    const q = $("f-search").value.trim().toLowerCase();
    const mode = $("f-mode").value;
    const sym = $("f-symbol").value, setup = $("f-setup").value, dir = $("f-direction").value, out = $("f-outcome").value;
    const from = $("f-from").value, to = $("f-to").value, withCharts = $("f-charts").checked;
    return state.trades.filter((t) => {
      if (mode && (mode === "real" ? modeOf(t) === "Backtest" : modeOf(t) !== mode)) return false;
      if (sym && t.symbol !== sym) return false;
      if (setup && t.setup !== setup) return false;
      if (dir && t.direction !== dir) return false;
      if (out && outcome(t) !== out) return false;
      if (from && (t.date || "") < from) return false;
      if (to && (t.date || "") > to) return false;
      if (withCharts && !(t.charts && t.charts.length)) return false;
      if (q) {
        const hay = [tradeName(t), t.setup, t.result, t.takeaways, t.notes, t.entryApproach, t.entryType, t.session, t.mode, t.signal, t.slBasis, t.levelAction, t.exitReason, stacksOf(t).join(" "), (t.tags || []).join(" ")].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function sorted(list) {
    const { key, dir } = state.sort;
    const val = (t) => {
      switch (key) {
        case "date": return sortKey(t);
        case "name": return tradeName(t);
        case "r": { const r = rOf(t); return r == null ? -Infinity : r; }
        default: return (t[key] || "").toString().toLowerCase();
      }
    };
    return list.slice().sort((a, b) => {
      const va = val(a), vb = val(b);
      return (va < vb ? -1 : va > vb ? 1 : 0) * dir;
    });
  }

  function computeStats(list) {
    const chron = list.slice().sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1));
    let wins = 0, losses = 0, be = 0, net = 0, gross = 0, grossLoss = 0, counted = 0;
    let peak = 0, maxDD = 0, cum = 0;
    const curve = [];
    chron.forEach((t) => {
      const r = rOf(t);
      if (r == null) return;
      counted++;
      net += r; cum += r;
      if (r > 0.05) { wins++; gross += r; } else if (r < -0.05) { losses++; grossLoss += -r; } else be++;
      peak = Math.max(peak, cum);
      maxDD = Math.max(maxDD, peak - cum);
      curve.push({ t, cum });
    });
    return {
      total: list.length, counted, wins, losses, be, net, backtests: list.filter((t) => modeOf(t) === "Backtest").length,
      winRate: wins + losses ? wins / (wins + losses) : null,
      avg: counted ? net / counted : null,
      pf: grossLoss > 0 ? gross / grossLoss : gross > 0 ? Infinity : null,
      maxDD, curve,
    };
  }

  function renderStats(s) {
    const cls = (v) => (v > 0 ? "pos" : v < 0 ? "neg" : "");
    const tiles = [
      { label: "Trades", value: s.total.toLocaleString(), sub: s.wins + "W · " + s.losses + "L · " + s.be + " BE" + (s.backtests ? " · " + s.backtests + " backtest" + (s.backtests === 1 ? "" : "s") : "") },
      { label: "Win rate", value: s.winRate == null ? "–" : Math.round(s.winRate * 100) + "%", sub: "excl. breakeven" },
      { label: "Net R", value: s.counted ? fmtR(s.net) : "–", cls: cls(s.net), sub: s.counted + " with R" },
      { label: "Avg R / trade", value: s.avg == null ? "–" : fmtR(s.avg), cls: cls(s.avg), sub: "expectancy" },
      { label: "Profit factor", value: s.pf == null ? "–" : s.pf === Infinity ? "∞" : fmtNum(s.pf, 2), sub: "gross win ÷ gross loss" },
      { label: "Max drawdown", value: s.counted ? "-" + fmtNum(s.maxDD, 2) + "R" : "–", cls: s.maxDD > 0 ? "neg" : "", sub: "peak to trough" },
    ];
    $("stats").innerHTML = tiles.map((t) =>
      '<div class="stat"><span class="label">' + esc(t.label) + '</span><span class="value ' + (t.cls || "") + '">' + esc(t.value) +
      '</span><span class="sub">' + esc(t.sub) + "</span></div>").join("");
  }

  function renderCurve(s) {
    const el = $("curve");
    const pts = s.curve;
    $("curve-caption").textContent = pts.length ? pts.length + " trades, " + fmtDate(pts[0].t.date) + " to " + fmtDate(pts[pts.length - 1].t.date) : "";
    if (pts.length < 2) {
      el.innerHTML = '<p class="muted small" style="padding:40px 0;text-align:center">The curve appears after two trades with an R value.</p>';
      return;
    }
    const W = Math.max(300, el.clientWidth || 800), H = 140, padL = 44, padR = 10, padT = 10, padB = 18;
    const vals = pts.map((p) => p.cum).concat([0]);
    let min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (max - min < 1) { max += 0.5; min -= 0.5; }
    const x = (i) => padL + (i / (pts.length - 1)) * (W - padL - padR);
    const y = (v) => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
    const step = niceStep((max - min) / 3);
    let grid = "";
    for (let k = Math.ceil(min / step); k * step <= max + 1e-9; k++) {
      const v = Math.abs(k * step) < 1e-9 ? 0 : k * step;
      const yy = y(v).toFixed(1);
      grid += '<line class="grid-line" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + yy + '" y2="' + yy + '"/>' +
        '<text x="' + (padL - 6) + '" y="' + (Number(yy) + 4) + '" text-anchor="end">' + esc(fmtNum(v, step < 1 ? 1 : 0)) + "R</text>";
    }
    const line = pts.map((p, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p.cum).toFixed(1)).join(" ");
    const area = line + " L" + x(pts.length - 1).toFixed(1) + " " + y(0).toFixed(1) + " L" + x(0).toFixed(1) + " " + y(0).toFixed(1) + " Z";
    const last = pts[pts.length - 1];
    el.innerHTML = '<svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="Cumulative R curve">' + grid +
      '<path class="area" d="' + area + '"/>' +
      '<line class="zero" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '"/>' +
      '<path class="line" d="' + line + '"/>' +
      '<circle class="dot" cx="' + x(pts.length - 1).toFixed(1) + '" cy="' + y(last.cum).toFixed(1) + '" r="3.5"/></svg>';
  }
  function niceStep(raw) {
    const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const n = raw / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
  }

  let thumbObserver = null;
  function observeThumbs() {
    if (thumbObserver) thumbObserver.disconnect();
    thumbObserver = new IntersectionObserver((entries) => {
      entries.forEach(async (en) => {
        if (!en.isIntersecting) return;
        const img = en.target;
        thumbObserver.unobserve(img);
        const url = await chartURL(img.dataset.chart);
        if (url) img.src = url;
      });
    }, { rootMargin: "200px" });
    document.querySelectorAll("img.thumb[data-chart]").forEach((img) => thumbObserver.observe(img));
  }

  function render() {
    const list = filtered();
    state.view = sorted(list);
    const s = computeStats(list);
    renderStats(s);
    renderCurve(s);

    document.querySelectorAll(".journal th[data-sort]").forEach((th) => {
      th.classList.toggle("sorted", th.dataset.sort === state.sort.key);
      th.classList.toggle("asc", th.dataset.sort === state.sort.key && state.sort.dir === 1);
    });

    const rows = state.view.slice(0, state.shown).map((t) => {
      const r = rOf(t), oc = outcome(t);
      const chart = t.charts && t.charts[0];
      const thumb = chart
        ? '<img class="thumb" alt="" data-chart="' + esc(chart.id) + '">'
        : '<span class="thumb none" title="No chart">—</span>';
      const dir = (t.direction || "").toLowerCase();
      return '<tr tabindex="0" data-id="' + esc(t.id) + '" title="Click to review">' +
        "<td>" + thumb + "</td>" +
        '<td><div class="trade-cell"><span class="sym">' + esc(t.symbol || "?") + "<small>T" + esc(t.tradeNo || 1) + "</small>" +
            (t.mode === "Backtest" ? '<span class="mode-badge" title="Backtest">BT</span>' : t.mode === "Demo" ? '<span class="mode-badge demo" title="Demo">DEMO</span>' : "") + "</span>" +
          '<span class="when">' + esc(fmtDate(t.date)) + (t.entryTime ? " · " + esc(t.entryTime) : "") + "</span></div></td>" +
        "<td>" + (dir ? '<span class="dir-badge ' + dir + '">' + (dir === "long" ? "▲ " : "▼ ") + esc(t.direction) + "</span>" : "") + "</td>" +
        '<td class="hide-md">' + esc(t.setup || "") + "</td>" +
        '<td class="num">' + (r == null ? '<span class="muted">–</span>' : '<span class="chip ' + oc.toLowerCase() + '">' + esc(oc === "BE" ? "BE" : fmtR(r)) + "</span>") +
          (t.result ? '<span class="result-sub">' + esc(t.result) + "</span>" : "") + "</td>" +
        '<td class="hide-md"><div class="takeaways">' + esc(t.takeaways || "") + "</div></td></tr>";
    });
    $("rows").innerHTML = rows.join("");
    const none = state.trades.length === 0;
    const noMatch = !none && state.view.length === 0;
    $("empty").hidden = !none;
    $("no-match").hidden = !noMatch;
    document.querySelector(".table-scroll").hidden = none || noMatch;
    $("table-foot").hidden = none || noMatch;
    document.querySelector(".toolbar").hidden = none;
    $("count").textContent = none ? "" : state.view.length === state.trades.length
      ? state.trades.length + (state.trades.length === 1 ? " trade" : " trades")
      : state.view.length + " of " + state.trades.length + " trades";
    $("btn-more").hidden = state.view.length <= state.shown;
    const active = activeFilterCount();
    $("filter-count").hidden = active === 0;
    $("filter-count").textContent = active;
    observeThumbs();
    renderGuide();
    // Let other open tools (e.g. Analytics) refresh when trades change
    const other = ITJ.activeTool && ITJ.activeTool !== "journal" && ITJ.activeTool !== "crypto" && ITJ.tools.find((x) => x.id === ITJ.activeTool);
    if (other && other.onShow) other.onShow(ITJ);
  }

  function activeFilterCount() {
    return ["f-mode", "f-symbol", "f-setup", "f-direction", "f-outcome", "f-from", "f-to"].filter((id) => $(id).value).length + ($("f-charts").checked ? 1 : 0);
  }
  function clearFilters() {
    ["f-search", "f-mode", "f-symbol", "f-setup", "f-direction", "f-outcome", "f-from", "f-to"].forEach((id) => { $(id).value = ""; });
    $("f-charts").checked = false;
    state.shown = PAGE;
    render();
  }

  /* ---------- Getting-started guide & GitHub status ---------- */
  const ui = { guideHidden: false, guidePinned: false, reviewed: false, syncCfg: null, pending: 0, dest: { kind: null, on: false } };
  function renderGuide() {
    const s1 = state.trades.length > 0, s2 = ui.dest.on, s3 = ui.reviewed;
    $("gs-1").classList.toggle("done", s1);
    $("gs-2").classList.toggle("done", s2);
    $("gs-3").classList.toggle("done", s3);
    // Hidden when dismissed, or when every step is done (unless it was brought back from Settings).
    $("guide").hidden = ui.guideHidden || (s1 && s2 && s3 && !ui.guidePinned);
  }
  async function refreshSyncUI() {
    try {
      ui.syncCfg = await Store.getMeta("sync", null);
      ui.pending = (await Store.getMeta("syncPending", [])).length;
      ui.dest = await activeDest();
    } catch (e) { /* storage blocked */ }
    const pill = $("sync-pill"), d = ui.dest, on = d.on;
    const where = DEST_NAMES[d.kind] || "";
    pill.classList.toggle("on", on && !ui.pending);
    pill.classList.toggle("warn", ui.pending > 0);
    $("sync-text").textContent = ui.pending ? ui.pending + " not saved to " + where : on ? "Saving to " + where : "Not saved outside this browser";
    pill.title = ui.pending ? "Some trades weren't saved to " + where + ". Click, then Upload all trades."
      : on ? "Trades are saved to " + d.label : "Click to save a copy to Google Drive, a folder or a private GitHub repo";
    $("set-github-state").textContent = on ? where.charAt(0).toUpperCase() + where.slice(1) : "Not connected";
    $("set-github-state").classList.toggle("ok", on);
    renderGuide();
  }

  /* ---------- Review ---------- */
  function openReview(id) {
    if (!ui.reviewed) { ui.reviewed = true; Store.setMeta("reviewedOnce", true).catch(() => {}); renderGuide(); }
    state.review = { id, chart: 0 };
    renderReview();
    if (!$("review").open) $("review").showModal();
  }

  async function renderReview() {
    const t = state.trades.find((x) => x.id === state.review.id);
    if (!t) { $("review").close(); return; }
    const idx = state.view.findIndex((x) => x.id === t.id);
    $("rv-prev").disabled = idx <= 0;
    $("rv-next").disabled = idx < 0 || idx >= state.view.length - 1;
    $("rv-eyebrow").textContent = [t.mode && t.mode !== "Live" ? t.mode : "", fmtDate(t.date, true), t.session].filter(Boolean).join(" · ");
    $("rv-title").textContent = tradeName(t);

    const charts = t.charts || [];
    const stage = $("rv-stage");
    if (!charts.length) {
      stage.innerHTML = '<div class="no-chart"><p>No chart for this trade yet.</p><button class="btn ghost small" type="button" data-action="edit-add-chart">Add a chart</button></div>';
    } else {
      const c = charts[Math.min(state.review.chart, charts.length - 1)];
      const url = await chartURL(c.id);
      stage.innerHTML = url
        ? '<img alt="' + esc(c.caption || "Chart for " + tradeName(t)) + '" title="Click to view full size" src="' + esc(url) + '" data-action="lightbox">'
        : '<div class="no-chart"><p>This chart image is missing in this browser.</p></div>';
    }
    const thumbs = $("rv-thumbs");
    if (charts.length > 1) {
      const urls = await Promise.all(charts.map((c) => chartURL(c.id)));
      thumbs.innerHTML = charts.map((c, i) =>
        '<button type="button" data-chart-index="' + i + '" aria-current="' + (i === state.review.chart) + '" title="' + esc(c.caption || "Chart " + (i + 1)) + '">' +
        (urls[i] ? '<img alt="" src="' + esc(urls[i]) + '">' : "") + "</button>").join("");
    } else thumbs.innerHTML = "";

    const r = rOf(t), oc = outcome(t), cr = computedR(t), prr = plannedRR(t);
    const kv = (k, v) => (v == null || v === "" ? "" : "<dt>" + esc(k) + "</dt><dd>" + esc(v) + "</dd>");
    const price = (v) => (num(v) == null ? "" : String(v));
    $("rv-details").innerHTML =
      '<div class="big-r"><span class="value ' + (r > 0 ? "pos" : r < 0 ? "neg" : "") + '">' + esc(r == null ? "–" : fmtR(r)) + "</span>" +
      (oc ? '<span class="chip ' + oc.toLowerCase() + '">' + esc(oc) + "</span>" : "") +
      (t.direction ? '<span class="dir ' + t.direction.toLowerCase() + '">' + esc(t.direction) + "</span>" : "") +
      (t.grade ? '<span class="pill">Grade ' + esc(t.grade) + "</span>" : "") +
      (t.fourS ? '<span class="pill">' + (t.fourS === "Yes" ? "4S passed" : "4S not passed") + "</span>" : "") + "</div>" +
      '<dl class="kv">' +
      kv("Mode", t.mode) + kv("Setup", t.setup) +
      kv("Trend " + BOOKS[bookOf(t)].macro + " / " + BOOKS[bookOf(t)].micro, t.macroTrend || t.microTrend ? (t.macroTrend || "–") + " / " + (t.microTrend || "–") : "") +
      kv("Range", [t.rangeState, num(t.rangeSize) != null ? t.rangeSize + " pts" : ""].filter(Boolean).join(" · ")) +
      kv("Stacks", stackCount(t) ? stackCount(t) + ": " + stacksOf(t).join(", ") : "") + kv("At the level", t.levelAction) + kv("News nearby", t.news) +
      kv("Entry type", t.entryApproach) + kv("Entry pattern", t.entryType) + kv("Signal candle", t.signal) + kv("SL basis", slBasisLabel(t)) +
      kv("Followed plan", t.followedPlan) +
      kv("Timeframe", t.timeframe) + kv("Entry time", t.entryTime) + kv("Exit time", t.exitTime) +
      kv("Time in trade", fmtMinutes(minutesInTrade(t))) +
      kv("How it ended", t.exitReason) +
      kv("Tranches", Tranches.used(t) ? Tranches.describe(t.tranches) + (Tranches.openPct(t.tranches) ? " (" + Tranches.openPct(t.tranches) + "% open)" : "") : "") +
      kv("Result log", t.result) +
      kv("MFE / MAE", num(t.mfeR) != null || num(t.maeR) != null ? (num(t.mfeR) != null ? t.mfeR + "R" : "–") + " / " + (num(t.maeR) != null ? t.maeR + "R" : "–") : "") +
      kv("Hit 1R first", t.hit1R) + kv("Emotion", t.emotion ? t.emotion + " / 5" : "") +
      kv("Entry", price(t.entryPrice)) + kv("Stop loss", price(t.stopPrice)) + kv("Take profit", price(t.targetPrice)) + kv("Exit price", price(t.exitPrice)) +
      kv("Planned R:R", prr == null ? "" : "1 : " + prr) +
      kv("R from prices", cr == null || num(t.r) == null || cr === num(t.r) || Tranches.used(t) ? "" : fmtR(cr)) +
      kv("Size", t.size) + kv("P&L", num(t.pnl) == null ? "" : fmtNum(t.pnl, 2)) +
      "</dl>" +
      ((t.tags || []).length ? '<div class="note-block"><h4>Mistakes / tags</h4><div class="tags">' + t.tags.map((g) => '<span class="tag">' + esc(g) + "</span>").join("") + "</div></div>" : "") +
      (t.takeaways ? '<div class="note-block"><h4>Key takeaways</h4><p>' + esc(t.takeaways) + "</p></div>" : "") +
      (t.notes ? '<div class="note-block"><h4>Notes</h4><p>' + esc(t.notes) + "</p></div>" : "") +
      (charts.length ? '<div class="note-block"><h4>Charts</h4><p class="small muted">' + charts.map((c, i) => esc((i + 1) + ". " + (c.caption || "Chart"))).join("<br>") + "</p></div>" : "");
  }

  function stepReview(delta) {
    const idx = state.view.findIndex((x) => x.id === state.review.id);
    const next = state.view[idx + delta];
    if (next) { state.review = { id: next.id, chart: 0 }; renderReview(); }
  }

  /* ---------- Lightbox ---------- */
  const lb = { scale: 1, fit: true };
  function openLightbox(src, caption) {
    $("lb-img").src = src;
    $("lb-caption").textContent = caption || "";
    lb.fit = true; lb.scale = 1;
    applyZoom();
    $("lightbox").hidden = false;
  }
  function applyZoom() {
    const canvas = $("lb-canvas"), img = $("lb-img");
    canvas.classList.toggle("fit", lb.fit);
    if (lb.fit) { img.style.width = ""; $("lb-zoom").textContent = "Fit"; }
    else { img.style.width = Math.round((img.naturalWidth || 1600) * lb.scale) + "px"; $("lb-zoom").textContent = Math.round(lb.scale * 100) + "%"; }
  }
  function zoom(factor) {
    const img = $("lb-img");
    if (lb.fit) lb.scale = img.clientWidth / (img.naturalWidth || img.clientWidth || 1);
    lb.fit = false;
    lb.scale = Math.min(4, Math.max(0.1, lb.scale * factor));
    applyZoom();
  }
  function closeLightbox() { $("lightbox").hidden = true; }

  /* ---------- Editor ---------- */
  function nextTradeNo(symbol, date, exceptId) {
    const nums = state.trades.filter((t) => t.symbol === symbol && t.date === date && t.id !== exceptId).map((t) => Number(t.tradeNo) || 0);
    return nums.length ? Math.max.apply(null, nums) + 1 : 1;
  }

  /** The trade saved most recently (by creation time), used for sticky defaults. */
  function lastSaved() {
    return state.trades.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0) || (sortKey(a) < sortKey(b) ? 1 : -1))[0];
  }
  function pickFields(src, keys) {
    const out = {};
    keys.forEach((k) => { if (src && src[k] != null && src[k] !== "") out[k] = Array.isArray(src[k]) ? src[k].slice() : src[k]; });
    return out;
  }

  function openEditor(trade, prefill) {
    const isNew = !trade;
    const last = lastSaved();
    // Mode is sticky; a backtest also carries its symbol, setup, session and entry type into the next trade.
    const sticky = last ? (modeOf(last) === "Backtest" ? pickFields(last, STICKY_FIELDS) : pickFields(last, ["mode", "symbol"])) : {};
    const t = trade ? JSON.parse(JSON.stringify(trade)) : Object.assign({
      id: uid(), symbol: (state.lists[B().symKey] || [])[0] || "", date: todayISO(), direction: "",
      setup: "", entryApproach: "", entryType: "", session: "", timeframe: "", charts: [], tags: [],
    }, sticky, prefill || {});
    delete t._files;
    if (isNew) { if (state.book === "crypto") t.book = "crypto"; else delete t.book; }
    if (isNew && !(prefill && prefill.tradeNo)) t.tradeNo = nextTradeNo(t.symbol, t.date);
    state.editor = { isNew, trade: t, charts: (t.charts || []).map((c) => ({ id: c.id, caption: c.caption || "" })), removed: [] };
    // Old trades stay single-exit; new trades start with the default exit plan when it's switched on.
    state.editor.tranches = Tranches.used(t) ? t.tranches.map((x) => Object.assign({}, x))
      : isNew && state.plan.enabled ? planTranches() : null;

    fillEditorFields(t);
    renderTranches();
    $("ed-copy-last").hidden = !isNew || !state.trades.length;
    $("ed-save-next").hidden = !isNew;
    $("ed-eyebrow").textContent = (isNew ? "New " : "Edit ") + (bookOf(t) === "crypto" ? "crypto trade" : "trade");
    const bk = BOOKS[bookOf(t)];
    $("lbl-macro").textContent = "Macro trend (" + bk.macro + ")";
    $("lbl-micro").textContent = "Micro trend (" + bk.micro + ")";
    $("e-timeframe").placeholder = bk.tf;
    $("ed-delete").hidden = isNew;
    $("ed-confirm").hidden = true;
    updateEditorTitle();
    renderChartList();
    const t2 = state.editor.trade;
    $("more-details").open = ["size", "pnl", "entryType", "timeframe", "notes"]
      .some((k) => t2[k] != null && t2[k] !== "");
    if (!$("editor").open) $("editor").showModal();
    if (prefill && prefill._files) addFiles(prefill._files);
  }

  const TEXT_FIELDS = ["setup", "entryApproach", "entryType", "session", "timeframe", "entryTime", "exitTime", "result", "takeaways", "notes",
    "mode", "macroTrend", "microTrend", "news", "rangeState", "levelAction", "signal", "slBasis", "followedPlan", "exitReason", "hit1R", "emotion"];
  const NUM_FIELDS = ["entryPrice", "stopPrice", "targetPrice", "exitPrice", "size", "r", "pnl", "rangeSize", "mfeR", "maeR"];

  function fillEditorFields(t) {
    const set = (id, v) => { $(id).value = v == null ? "" : v; };
    ["symbol", "date", "tradeNo"].concat(TEXT_FIELDS, NUM_FIELDS).forEach((k) => set("e-" + k, t[k]));
    set("e-stacks", stacksOf(t).join(MULTI_SEP));
    set("e-tags", (t.tags || []).join(", "));
    document.querySelectorAll('input[name="direction"]').forEach((el) => { el.checked = el.value === t.direction; });
    document.querySelectorAll('input[name="grade"]').forEach((el) => { el.checked = el.value === t.grade; });
    document.querySelectorAll('input[name="fourS"]').forEach((el) => { el.checked = el.value === t.fourS; });
  }

  /** Fill context fields from the last saved trade (for logging a run of backtests quickly). */
  function copyLastTrade() {
    const last = lastSaved();
    if (!last || !state.editor) { toast("No saved trade to copy yet."); return; }
    const t = Object.assign(readEditor(), pickFields(last, COPY_FIELDS));
    fillEditorFields(t);
    if (state.editor.isNew) $("e-tradeNo").value = nextTradeNo(t.symbol, t.date, t.id);
    updateEditorTitle();
    toast("Copied setup and context from " + tradeName(last));
  }

  function readEditor() {
    const t = state.editor.trade;
    const v = (id) => $(id).value.trim();
    t.symbol = v("e-symbol").toUpperCase();
    t.date = v("e-date");
    t.tradeNo = Number(v("e-tradeNo")) || 1;
    TEXT_FIELDS.forEach((k) => { t[k] = v("e-" + k); });
    NUM_FIELDS.forEach((k) => { t[k] = num(v("e-" + k)); });
    t.stacks = v("e-stacks").split(";").map((s) => s.trim()).filter(Boolean);
    t.stackCount = t.stacks.length;
    t.tags = v("e-tags").split(",").map((s) => s.trim()).filter(Boolean);
    const dir = document.querySelector('input[name="direction"]:checked');
    t.direction = dir ? dir.value : "";
    const grade = document.querySelector('input[name="grade"]:checked');
    t.grade = grade ? grade.value : "";
    const fourS = document.querySelector('input[name="fourS"]:checked');
    t.fourS = fourS ? fourS.value : "";
    const tr = state.editor.tranches;
    if (tr && tr.length) {
      t.tranches = tr.map((x) => ({ pct: num(x.pct) || 0, target: num(x.target), r: num(x.r) }));
      const rr = Tranches.realizedR(t.tranches);
      if (rr != null) t.r = rr; // R follows the tranche fills
    } else delete t.tranches;
    return t;
  }

  function renderEditorChips() {
    const sym = $("e-symbol").value.trim().toUpperCase();
    $("sym-chips").innerHTML = (state.lists[B().symKey] || []).slice(0, 10).map((v) =>
      '<button type="button" class="chip-btn" data-sym="' + esc(v) + '" aria-pressed="' + (v.toUpperCase() === sym) + '">' + esc(v) + "</button>").join("");
    const r = $("e-r").value.trim();
    document.querySelectorAll("#r-chips [data-r]").forEach((b) => b.setAttribute("aria-pressed", String(r !== "" && Number(r) === Number(b.dataset.r))));
    const tags = $("e-tags").value.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
    $("tag-chips").innerHTML = state.lists.tags.slice(0, 12).map((v) =>
      '<button type="button" class="chip-btn" data-tag="' + esc(v) + '" aria-pressed="' + tags.includes(v.toLowerCase()) + '">' + esc(v) + "</button>").join("");
    renderPicks();
  }

  const pickValues = (field) => {
    const raw = $("e-" + field).value;
    return PICKS[field].multi ? raw.split(";").map((x) => x.trim()).filter(Boolean) : raw.trim() ? [raw.trim()] : [];
  };
  function renderPicks() {
    document.querySelectorAll("#entry-form [data-pick]").forEach((el) => {
      const field = el.dataset.pick, cfg = PICKS[field];
      const cur = pickValues(field).map((x) => x.toLowerCase());
      const opts = ((typeof cfg.opts === "function" ? cfg.opts() : cfg.opts) || state.lists[cfg.list] || []).slice(0, 16);
      const text = cfg.label || cfg.short || ((v) => v);
      el.innerHTML = opts.map((v) =>
        '<button type="button" class="chip-btn" data-v="' + esc(v) + '" aria-pressed="' + cur.includes(v.toLowerCase()) + '"' +
        (cfg.short ? ' title="' + esc(v) + '"' : "") + ">" + esc(text(v)) + "</button>").join("");
    });
  }

  /** Toggle a quick-pick chip, then apply the small automations that speed up logging. */
  function onPick(field, value) {
    const cfg = PICKS[field], input = $("e-" + field);
    if (cfg.multi) {
      const vals = pickValues(field);
      const i = vals.findIndex((x) => x.toLowerCase() === value.toLowerCase());
      if (i >= 0) vals.splice(i, 1); else vals.push(value);
      input.value = vals.join(MULTI_SEP);
    } else {
      input.value = input.value === value ? "" : value;
    }
    if (field === "setup" && input.value) {
      const rs = rangeFromSetup(input.value);
      if (rs) $("e-rangeState").value = rs;
    }
    if (field === "exitReason" && input.value && state.editor.tranches) {
      // With tranches, TP fills every tranche at its target, SL stops all, BE closes whatever is still open at BE.
      const tr = state.editor.tranches;
      tr.forEach((x) => {
        if (value === "TP") x.r = num(x.target);
        else if (value === "SL") x.r = -1;
        else if (value === "BE" && !Tranches.hit(x)) x.r = 0;
      });
      renderTranches();
    } else if (field === "exitReason" && input.value) {
      const t = readEditor(), prr = plannedRR(t);
      const setR = (r) => { if ($("e-r").value.trim() === "") $("e-r").value = r; };
      const setExit = (p) => { if (p != null && $("e-exitPrice").value.trim() === "") $("e-exitPrice").value = p; };
      if (value === "TP") { setExit(t.targetPrice); if (prr != null) setR(prr); }
      if (value === "SL") { setExit(t.stopPrice); setR(-1); }
      if (value === "BE") { setExit(t.entryPrice); setR(0); }
    }
    updateEditorTitle();
  }

  /** Rule 4 (Trading Rules v1.0): max 2 trades per session. Live trades only; a gentle warning, never a block. */
  const MAX_PER_SESSION = 2;
  function sessionWarning(t) {
    const el = $("session-warn");
    if (PUBLIC) { el.hidden = true; return; }
    const live = (x) => !x.mode || x.mode === "Live";
    const others = t.session && t.date && live(t)
      ? state.trades.filter((x) => x.id !== t.id && live(x) && x.date === t.date && x.session === t.session).length : 0;
    el.hidden = others < MAX_PER_SESSION;
    if (!el.hidden) {
      el.textContent = "Rule 4: max " + MAX_PER_SESSION + " trades per session. You already have " + others + " " + t.session +
        " trade" + (others === 1 ? "" : "s") + " on this day" + (state.editor && state.editor.isNew ? ", so this would be trade " + (others + 1) + "." : ".");
    }
  }

  function updateEditorTitle() {
    const t = readEditor();
    $("ed-title").textContent = tradeName(t);
    renderEditorChips();
    const cr = computedR(t), prr = plannedRR(t);
    const parts = [];
    if (cr != null) parts.push("prices give " + fmtR(cr));
    if (prr != null) parts.push("planned 1:" + prr);
    const trR = t.tranches ? Tranches.realizedR(t.tranches) : null;
    if (trR != null) parts.unshift("from tranches");
    $("r-hint").textContent = parts.join(" · ");
    $("e-r").placeholder = cr != null ? String(cr) : "auto";
    if (trR != null) $("e-r").value = trR;
    $("e-r").readOnly = trR != null;
    $("e-r").title = trR != null ? "Worked out from the tranche fills below. Change the fills to change R." : "";
    $("r-chips").classList.toggle("is-locked", trR != null);
    trancheSummary(t);
    $("planned-r").textContent = prr == null ? "–" : prr + "R";
    $("planned-r").title = prr == null ? "Enter entry, stop and take profit" : "Reward ÷ risk from your prices";
    const mins = minutesInTrade(t);
    $("time-in-trade").textContent = mins == null ? "–" : fmtMinutes(mins);
    $("time-in-trade").title = mins == null ? "Enter entry and exit time" : "";
    $("stack-count").textContent = t.stacks.length ? t.stacks.length + " stack" + (t.stacks.length === 1 ? "" : "s") : "tap all that apply";
    sessionWarning(t);
    const rs = rangeFromSetup(t.setup);
    $("range-hint").textContent = rs && t.rangeState && rs !== t.rangeState ? "setup says " + rs : "";
  }

  /* ---------- Tranche exits (trade form) ---------- */
  const planTranches = (plan) => Tranches.clonePlan(plan || state.plan).tranches.map((x) => ({ pct: x.pct, target: x.target, r: null }));
  const trCls = (r) => (r == null ? "" : r > 0.05 ? "win" : r < -0.05 ? "loss" : "be");

  /** Rebuild the tranche rows (structure changes only; typing updates state in place so focus is kept). */
  function renderTranches() {
    const tr = state.editor && state.editor.tranches;
    $("e-useTranches").checked = !!tr;
    $("tr-body").hidden = !tr;
    $("tr-add").hidden = !tr || tr.length >= Tranches.MAX;
    $("tranche-box").classList.toggle("on", !!tr);
    $("tr-plan-hint").textContent = tr ? tr.map((x) => x.pct + "% @" + (x.target == null ? "?" : x.target) + "R").join(" · ") : "single exit";
    if (!tr) { $("tr-rows").innerHTML = ""; $("tr-scenarios").innerHTML = ""; return; }
    $("tr-rows").innerHTML = tr.map((x, i) => {
      const chip = (label, r, c) => '<button type="button" class="chip-btn ' + c + '" data-tr-fill="' + (r == null ? "" : r) + '"' + (label === "Hit" ? " data-tr-hit" : "") +
        ' aria-pressed="' + (r != null && num(x.r) === r) + '">' + label + "</button>";
      return '<div class="tr-row" data-i="' + i + '">' +
        '<b class="tr-name">TP' + (i + 1) + "</b>" +
        '<label class="tr-in">Size<span class="tr-unit"><input data-tr="pct" type="number" min="1" max="100" step="any" inputmode="decimal" value="' + esc(x.pct) + '" aria-label="TP' + (i + 1) + ' size in percent">%</span></label>' +
        '<label class="tr-in">Target<span class="tr-unit"><input data-tr="target" type="number" step="any" inputmode="decimal" value="' + esc(x.target == null ? "" : x.target) + '" aria-label="TP' + (i + 1) + ' target in R">R</span></label>' +
        '<span class="tr-price mono small muted" data-tr-price></span>' +
        '<span class="chips">' + chip("Hit", num(x.target), "win") + chip("BE", 0, "be") + chip("SL", -1, "loss") + "</span>" +
        '<label class="tr-in">Closed at<span class="tr-unit"><input data-tr="r" type="number" step="any" inputmode="decimal" placeholder="open" value="' + esc(x.r == null ? "" : x.r) + '" aria-label="TP' + (i + 1) + ' closed at R">R</span></label>' +
        (tr.length > 1 ? '<button type="button" class="btn ghost small icon" data-tr-remove title="Remove TP' + (i + 1) + '" aria-label="Remove TP' + (i + 1) + '">✕</button>' : "") +
        "</div>";
    }).join("");
    renderTrancheScenarios();
    updateEditorTitle();
  }

  function renderTrancheScenarios() {
    const tr = state.editor && state.editor.tranches;
    if (!tr) return;
    const cur = tr.map((x) => num(x.r));
    $("tr-scenarios").innerHTML = Tranches.scenarios(tr, state.plan.beAfterTP1).map((sc) => {
      const on = sc.fills.every((v, i) => v != null && cur[i] === v);
      return '<button type="button" class="chip-btn ' + trCls(sc.r) + '" data-tr-scn="' + sc.id + '" aria-pressed="' + on + '">' + esc(sc.label) + " " + esc(fmtR(sc.r)) + "</button>";
    }).join("");
  }

  /** Summary line, target prices and fill chips, refreshed on every edit. */
  function trancheSummary(t) {
    const tr = state.editor && state.editor.tranches;
    if (!tr) return;
    document.querySelectorAll("#tr-rows .tr-row").forEach((row) => {
      const x = tr[Number(row.dataset.i)]; if (!x) return;
      const p = priceAtR(t, num(x.target));
      row.querySelector("[data-tr-price]").textContent = p == null ? "" : "@ " + p;
      row.querySelectorAll("[data-tr-fill]").forEach((b) => {
        if (b.hasAttribute("data-tr-hit")) b.dataset.trFill = num(x.target) == null ? "" : num(x.target);
        b.setAttribute("aria-pressed", String(num(x.r) != null && b.dataset.trFill !== "" && num(x.r) === Number(b.dataset.trFill)));
      });
    });
    const sum = Tranches.pctSum(tr), rr = Tranches.realizedR(tr), open = Tranches.openPct(tr);
    const avg = rr != null && !open ? priceAtR(t, rr) : null;
    const parts = [];
    if (Math.abs(sum - 100) > 0.01) parts.push('<span class="err">Sizes add up to ' + esc(sum) + "%, not 100%</span>");
    parts.push("Full plan pays <b>" + esc(fmtR(Tranches.plannedR(tr))) + "</b>");
    if (rr != null) parts.push("realized <b class=\"" + trCls(rr) + "\">" + esc(fmtR(rr)) + "</b>" + (open ? " with " + esc(open) + "% still open" : ""));
    else parts.push("tap an outcome or mark each TP");
    if (avg != null) parts.push("average exit " + esc(avg));
    $("tr-summary").innerHTML = parts.join(" · ");
    renderTrancheScenarios();
  }

  function setTrancheCount(n) {
    const tr = state.editor.tranches;
    const split = Tranches.evenSplit(n);
    while (tr.length < n) tr.push({ pct: 0, target: (num((tr[tr.length - 1] || {}).target) || 0) + 1, r: null });
    tr.length = n;
    tr.forEach((x, i) => { x.pct = split[i]; });
    renderTranches();
  }

  function onTrancheClick(e) {
    const tr = state.editor && state.editor.tranches;
    if (!tr) return;
    const scn = e.target.closest("[data-tr-scn]");
    if (scn) {
      const sc = Tranches.scenarios(tr, state.plan.beAfterTP1).find((x) => x.id === scn.dataset.trScn);
      if (!sc) return;
      const again = scn.getAttribute("aria-pressed") === "true";
      tr.forEach((x, i) => { x.r = again ? null : sc.fills[i]; });
      $("e-exitReason").value = again ? "" : sc.exitReason;
      if (!again && num(tr[0].target) >= 1) $("e-hit1R").value = Tranches.hit(tr[0]) ? "Yes" : sc.id === "sl" || sc.id === "be" ? "No" : $("e-hit1R").value;
      if (again) $("e-r").value = "";
      renderTranches();
      return;
    }
    const row = e.target.closest(".tr-row"); if (!row) return;
    const x = tr[Number(row.dataset.i)];
    const fill = e.target.closest("[data-tr-fill]");
    if (fill && fill.dataset.trFill !== "") {
      const v = Number(fill.dataset.trFill);
      x.r = num(x.r) === v ? null : v;
      row.querySelector('[data-tr="r"]').value = x.r == null ? "" : x.r;
      if (Tranches.realizedR(tr) == null) $("e-r").value = "";
      updateEditorTitle();
      return;
    }
    if (e.target.closest("[data-tr-remove]")) { tr.splice(Number(row.dataset.i), 1); setTrancheCount(tr.length); }
  }

  function onTrancheInput(e) {
    const tr = state.editor && state.editor.tranches;
    const key = e.target.dataset && e.target.dataset.tr;
    if (!tr || !key) return false;
    const x = tr[Number(e.target.closest(".tr-row").dataset.i)];
    x[key] = key === "pct" ? num(e.target.value) || 0 : num(e.target.value);
    if (key === "r" && Tranches.realizedR(tr) == null) $("e-r").value = "";
    $("tr-plan-hint").textContent = tr.map((y) => y.pct + "% @" + (y.target == null ? "?" : y.target) + "R").join(" · ");
    return true;
  }

  async function renderChartList() {
    const ed = state.editor;
    const items = await Promise.all(ed.charts.map(async (c, i) => {
      const url = c.url || (await chartURL(c.id));
      return '<div class="chart-item" data-index="' + i + '">' +
        (i === 0 ? '<span class="main-badge">Main</span>' : "") +
        '<span class="ci-tools">' +
        (i > 0 ? '<button type="button" data-ci="main" title="Make main chart">★</button>' : "") +
        '<button type="button" data-ci="remove" title="Remove chart" aria-label="Remove chart">✕</button></span>' +
        (url ? '<img alt="" src="' + esc(url) + '">' : '<img alt="">') +
        '<input type="text" data-ci="caption" placeholder="Caption (e.g. ' + (state.book === "crypto" ? "H1 context, M5 entry" : "M1 entry, H1 context") + ')" value="' + esc(c.caption) + '" aria-label="Chart caption"></div>';
    }));
    $("chart-list").innerHTML = items.join("");
  }

  async function addFiles(files) {
    const imgs = [...files].filter((f) => f.type && f.type.startsWith("image/"));
    if (!imgs.length) { toast("Only image files can be added as charts."); return; }
    for (const f of imgs) {
      const p = await processImage(f);
      const id = uid();
      state.editor.charts.push({ id, caption: "", blob: p.blob, type: p.type, url: URL.createObjectURL(p.blob), isNew: true });
    }
    renderChartList();
    toast(imgs.length === 1 ? "Chart added" : imgs.length + " charts added");
  }

  async function saveEditor(ev, addAnother) {
    if (ev) ev.preventDefault();
    const ed = state.editor;
    const t = readEditor();
    if (!t.symbol || !t.date) { toast("Symbol and date are required."); return; }
    if (t.mode === "Backtest") {
      // Backtests are only useful when they can be compared, so the core fields are required.
      const missing = [];
      if (!t.setup) missing.push("setup");
      if (!t.direction) missing.push("direction");
      if (t.entryPrice == null || t.stopPrice == null) missing.push("entry and stop price");
      if (rOf(t) == null && !t.exitReason) missing.push("result (R or how it ended)");
      if (missing.length) { toast("Backtests need: " + missing.join(", ") + ".", 5000); return; }
    }
    if (t.tranches) {
      const sum = Tranches.pctSum(t.tranches);
      if (Math.abs(sum - 100) > 0.01) { toast("Tranche sizes must add up to 100% (now " + sum + "%).", 5000); return; }
      if (t.tranches.some((x) => x.target == null)) { toast("Give each tranche a target in R.", 5000); return; }
    }
    const dup = state.trades.find((x) => x.id !== t.id && tradeName(x) === tradeName(t));
    if (dup) { toast(tradeName(t) + " already exists. Change the trade number."); $("e-tradeNo").focus(); return; }
    try {
      for (const c of ed.charts) {
        if (c.isNew) {
          await Store.putChart({ id: c.id, blob: c.blob, type: c.type, created: Date.now() });
          urlCache.set(c.id, c.url);
        }
      }
      if (ed.removed.length) { await Store.deleteCharts(ed.removed); ed.removed.forEach(dropURL); }
      t.charts = ed.charts.map((c) => ({ id: c.id, caption: c.caption }));
      t.updatedAt = Date.now();
      if (!t.createdAt) t.createdAt = t.updatedAt;
      await Store.putTrade(t);
      Store.persist();
    } catch (e) {
      console.error(e);
      toast("Couldn't save: " + (e.message || e), 6000);
      return;
    }
    upsertAll([t]);
    state.editor = null;
    $("editor").close();
    refreshDatalists();
    refreshFilterOptions();
    render();
    toast("Saved " + tradeName(t));
    if ($("review").open) renderReview();
    autoSync(t, false);
    if (addAnother) openEditor(null, Object.assign(pickFields(t, STICKY_FIELDS), { date: t.date }));
  }

  function closeEditor() {
    if (state.editor) state.editor.charts.filter((c) => c.isNew && c.url).forEach((c) => URL.revokeObjectURL(c.url));
    state.editor = null;
    $("editor").close();
  }

  async function deleteCurrent() {
    const t = state.editor.trade;
    (t.charts || []).forEach((c) => dropURL(c.id));
    await Store.deleteTrade(t.id);
    state.all = state.all.filter((x) => x.id !== t.id);
    closeEditor();
    if ($("review").open) $("review").close();
    refreshFilterOptions();
    render();
    toast("Deleted " + tradeName(t));
    autoSync(t, true);
  }

  /* ---------- Import / export ---------- */
  function download(name, blob) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  const blobToDataURL = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });

  async function exportBackup() {
    toast("Preparing backup…");
    const charts = {};
    for (const t of state.all) for (const c of t.charts || []) {
      const rec = await Store.getChart(c.id);
      if (rec) charts[c.id] = await blobToDataURL(rec.blob);
    }
    const payload = { app: "trading-toolkit/journal", version: 1, exportedAt: new Date().toISOString(), lists: state.lists, exitPlan: state.plan, trades: state.all, charts };
    download("trading-journal-backup-" + todayISO() + ".json", new Blob([JSON.stringify(payload)], { type: "application/json" }));
    await Store.setMeta("lastBackup", Date.now());
    updateUsage();
  }

  async function restoreBackup(file) {
    try {
      const payload = JSON.parse(await file.text());
      if (!Array.isArray(payload.trades)) throw new Error("Not a journal backup file.");
      for (const [id, dataURL] of Object.entries(payload.charts || {})) {
        const blob = await (await fetch(dataURL)).blob();
        await Store.putChart({ id, blob, type: blob.type, created: Date.now() });
      }
      const res = await mergeTrades(payload.trades);
      if (payload.lists) { state.lists = mergeLists(state.lists, payload.lists); await Store.setMeta("lists", state.lists); }
      if (payload.exitPlan) { state.plan = Tranches.clonePlan(payload.exitPlan); await Store.setMeta("exitPlan", state.plan); fillPlanEditor(); }
      afterBulk();
      toast("Restored: " + res.added + " added, " + res.updated + " updated");
    } catch (e) { toast("Restore failed: " + e.message, 6000); }
  }

  function mergeLists(a, b) {
    const out = {};
    Object.keys(DEFAULT_LISTS).forEach((k) => { out[k] = [...new Set([...(a[k] || []), ...(b[k] || [])])]; });
    return out;
  }

  /** Merge by id (newer updatedAt wins). */
  async function mergeTrades(incoming) {
    let added = 0, updated = 0;
    const byId = new Map(state.all.map((t) => [t.id, t]));
    const put = [];
    incoming.forEach((t) => {
      const cur = byId.get(t.id);
      if (!cur) { added++; put.push(t); byId.set(t.id, t); }
      else if ((t.updatedAt || 0) > (cur.updatedAt || 0)) { updated++; put.push(t); byId.set(t.id, t); }
    });
    if (put.length) await Store.putTrades(put);
    state.all = [...byId.values()];
    return { added, updated };
  }

  function afterBulk() {
    refreshDatalists();
    refreshFilterOptions();
    state.shown = PAGE;
    render();
    fillListEditors();
    updateUsage();
  }

  /* CSV */
  const HEADER_MAP = {
    "file name": "name", "file": "name", "name": "name", "trade": "name", "title": "name",
    "date": "date", "trade idea": "setup", "setup": "setup", "result": "result", "result log": "result",
    "r": "r", "r multiple": "r", "rr": "r", "key takeaways": "takeaways", "takeaways": "takeaways", "notes": "notes",
    "direction": "direction", "entry": "entryTime", "entry time": "entryTime", "exit time": "exitTime",
    "entry approach": "entryApproach", "entry type": "entryType", "symbol": "symbol", "session": "session", "timeframe": "timeframe",
    "trade #": "tradeNo", "trade no": "tradeNo", "entry price": "entryPrice", "stop": "stopPrice", "stop loss": "stopPrice",
    "take profit": "targetPrice", "target": "targetPrice", "exit": "exitPrice", "exit price": "exitPrice", "size": "size", "lots": "size",
    "pnl": "pnl", "p&l": "pnl", "grade": "grade", "execution grade": "grade", "4s passed": "fourS", "4s": "fourS", "tags": "tags", "mistakes / tags": "tags", "mistakes": "tags",
    "mode": "mode", "macro trend": "macroTrend", "macro trend (m15)": "macroTrend", "micro trend": "microTrend", "micro trend (m1)": "microTrend",
    "range state": "rangeState", "range size": "rangeSize", "range size (pts)": "rangeSize", "stacks": "stacks", "level hold/break": "levelAction", "hold/break": "levelAction", "news nearby": "news", "news": "news",
    "signal candle": "signal", "signal": "signal", "sl basis": "slBasis", "followed plan": "followedPlan", "exit reason": "exitReason",
    "mfe r": "mfeR", "mfe": "mfeR", "mae r": "maeR", "mae": "maeR", "hit 1r first": "hit1R", "emotion": "emotion",
  };

  function parseDate(s) {
    s = (s || "").trim();
    let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return m[1] + "-" + m[2].padStart(2, "0") + "-" + m[3].padStart(2, "0");
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return m[3] + "-" + m[1].padStart(2, "0") + "-" + m[2].padStart(2, "0");
    if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) return m[1] + "-" + m[2] + "-" + m[3];
    return "";
  }
  function parseTime(s) {
    const m = (s || "").match(/(\d{1,2}):(\d{2})/);
    return m ? m[1].padStart(2, "0") + ":" + m[2] : "";
  }
  function normFourS(s) {
    s = (s || "").trim().toLowerCase();
    return /^(y|yes|true|1|go|passed?)$/.test(s) ? "Yes" : /^(n|no|false|0|no-?go|failed?)$/.test(s) ? "No" : "";
  }
  function normDirection(s) {
    s = (s || "").trim().toLowerCase();
    return s.startsWith("l") || s === "buy" ? "Long" : s.startsWith("s") || s === "sell" ? "Short" : "";
  }

  async function importTable(text) {
    const rows = CSV.parse(text);
    const lower = (rows[0] || []).map((h) => h.trim().toLowerCase());
    if (lower.includes("id") && lower.includes("updated")) {
      // A journal.csv written by this app (export or GitHub sync): merge by id, keep newer edits.
      const incoming = CSV.journalFromCSV(text).map((t) => {
        const cur = state.all.find((x) => x.id === t.id);
        if (!lower.includes("journal")) { if (state.book === "crypto") t.book = "crypto"; else delete t.book; }
        return Object.assign({}, t, { charts: cur ? cur.charts || [] : t.charts.map((c) => ({ id: c.id, caption: c.caption })) });
      });
      const r = await mergeTrades(incoming);
      afterBulk();
      return { added: r.added, updated: r.updated, skipped: 0 };
    }
    if (rows.length < 2) throw new Error("Need a header row and at least one trade.");
    const header = rows[0].map((h) => HEADER_MAP[h.trim().toLowerCase().replace(/^[^a-z0-9#&]+/, "")] || null);
    if (!header.includes("name") && !(header.includes("symbol") && header.includes("date"))) {
      throw new Error("Couldn't find a 'file name' column, or 'symbol' and 'date' columns.");
    }
    const byName = new Map(state.trades.map((t) => [tradeName(t), t]));
    let added = 0, updated = 0, skipped = 0;
    const put = [];
    rows.slice(1).forEach((cells) => {
      const raw = {};
      header.forEach((k, i) => { if (k && cells[i] != null) raw[k] = cells[i].trim(); });
      const t = {};
      if (raw.name) {
        const m = raw.name.match(/^\s*([A-Za-z0-9.]+)\s*-\s*(\d{8})\s*T(\d+)/i);
        if (m) { t.symbol = m[1].toUpperCase(); t.date = parseDate(m[2]); t.tradeNo = Number(m[3]); }
      }
      if (raw.symbol) t.symbol = raw.symbol.toUpperCase();
      if (raw.date) t.date = parseDate(raw.date) || t.date;
      if (raw.tradeNo) t.tradeNo = Number(raw.tradeNo) || t.tradeNo;
      if (!t.symbol || !t.date) { skipped++; return; }
      t.tradeNo = t.tradeNo || 1;
      ["setup", "result", "takeaways", "notes", "entryApproach", "entryType", "session", "timeframe", "grade",
        "macroTrend", "microTrend", "rangeState", "levelAction", "signal", "slBasis", "exitReason", "emotion"].forEach((k) => { if (raw[k] != null) t[k] = raw[k]; });
      if (raw.mode != null) t.mode = /^b/i.test(raw.mode) ? "Backtest" : /^d/i.test(raw.mode) ? "Demo" : /^l/i.test(raw.mode) ? "Live" : "";
      ["news", "followedPlan", "hit1R"].forEach((k) => { if (raw[k] != null) t[k] = normFourS(raw[k]); });
      if (raw.stacks != null) { t.stacks = raw.stacks.split(/[,;]/).map((s) => s.trim()).filter(Boolean); t.stackCount = t.stacks.length; }
      if (raw.direction != null) t.direction = normDirection(raw.direction);
      if (raw.fourS != null) t.fourS = normFourS(raw.fourS);
      if (raw.entryTime != null) t.entryTime = parseTime(raw.entryTime);
      if (raw.exitTime != null) t.exitTime = parseTime(raw.exitTime);
      ["r", "entryPrice", "stopPrice", "targetPrice", "exitPrice", "size", "pnl", "rangeSize", "mfeR", "maeR"].forEach((k) => { if (raw[k] != null) t[k] = num(raw[k].replace(/[^0-9.\-]/g, "")); });
      if (raw.tags != null) t.tags = raw.tags.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
      const name = tradeName(t);
      const cur = byName.get(name);
      const now = Date.now();
      if (cur) {
        const merged = Object.assign({}, cur, t, { id: cur.id, charts: cur.charts || [], updatedAt: now });
        byName.set(name, merged); put.push(merged); updated++;
      } else {
        const nt = Object.assign({ id: uid(), charts: [], tags: [], createdAt: now, updatedAt: now }, state.book === "crypto" ? { book: "crypto" } : {}, t);
        byName.set(name, nt); put.push(nt); added++;
      }
    });
    await Store.putTrades(put);
    upsertAll(put);
    afterBulk();
    return { added, updated, skipped };
  }

  function exportCSV() {
    const text = CSV.journalToCSV(sorted(state.trades).reverse());
    download((state.book === "crypto" ? "crypto-journal-" : "trading-journal-") + todayISO() + ".csv", new Blob([text], { type: "text/csv" }));
  }

  /* ---------- Settings panel ---------- */
  const LIST_FIELDS = { symbols: "l-symbols", cryptoSymbols: "l-cryptoSymbols", setups: "l-setups", approaches: "l-approaches", types: "l-types", sessions: "l-sessions", tags: "l-tags", stacks: "l-stacks" };
  function fillListEditors() {
    Object.entries(LIST_FIELDS).forEach(([k, id]) => { if ($(id)) $(id).value = (state.lists[k] || []).join("\n"); });
  }

  /* Exit plan editor (Settings → Exit plan). Edits a draft; Save stores it for new trades. */
  let planDraft = null;
  function fillPlanEditor() {
    planDraft = Tranches.clonePlan(state.plan);
    $("set-tranches-state").textContent = state.plan.enabled ? state.plan.tranches.map((x) => x.pct + "% @" + x.target + "R").join(" · ") : "Single exit";
    renderPlanEditor();
  }
  function renderPlanEditor() {
    const p = planDraft;
    $("s-tr-enabled").checked = p.enabled;
    $("s-tr-be").checked = p.beAfterTP1;
    document.querySelectorAll('input[name="trCount"]').forEach((el) => { el.checked = Number(el.value) === p.tranches.length; });
    $("s-tr-rows").innerHTML = p.tranches.map((x, i) =>
      '<div class="tr-row" data-i="' + i + '"><b class="tr-name">TP' + (i + 1) + "</b>" +
      '<label class="tr-in">Size<span class="tr-unit"><input data-plan="pct" type="number" min="1" max="100" step="any" value="' + esc(x.pct) + '" aria-label="TP' + (i + 1) + ' size in percent">%</span></label>' +
      '<label class="tr-in">Target<span class="tr-unit"><input data-plan="target" type="number" step="any" value="' + esc(x.target == null ? "" : x.target) + '" aria-label="TP' + (i + 1) + ' target in R">R</span></label></div>').join("");
    planSummary();
  }
  function planSummary() {
    const p = planDraft, sum = Tranches.pctSum(p.tranches);
    const sc = Tranches.scenarios(p.tranches, p.beAfterTP1).filter((x) => x.id !== "sl" && x.id !== "be");
    $("s-tr-summary").innerHTML = (Math.abs(sum - 100) > 0.01 ? '<span class="err">Sizes add up to ' + esc(sum) + "%, not 100%.</span> " : "") +
      sc.map((x) => esc(x.label) + " pays <b>" + esc(fmtR(x.r)) + "</b>").join(" · ") + ". A full stop is −1R.";
  }
  async function savePlan() {
    const p = planDraft;
    if (Math.abs(Tranches.pctSum(p.tranches) - 100) > 0.01) { toast("Tranche sizes must add up to 100%."); return; }
    if (p.tranches.some((x) => x.target == null)) { toast("Give each tranche a target in R."); return; }
    state.plan = Tranches.clonePlan(p);
    await Store.setMeta("exitPlan", state.plan);
    fillPlanEditor();
    toast("Exit plan saved. New trades start with it.");
  }

  async function updateUsage() {
    const est = await Store.estimate();
    const charts = state.all.reduce((n, t) => n + (t.charts || []).length, 0);
    const last = await Store.getMeta("lastBackup", null);
    const crypto = state.all.filter((t) => bookOf(t) === "crypto").length;
    const parts = PUBLIC ? [state.all.length + " trades", charts + " charts"]
      : [(state.all.length - crypto) + " index trades", crypto + " crypto trades", charts + " charts"];
    if (est && est.usage != null) parts.push((est.usage / 1048576).toFixed(1) + " MB used");
    parts.push(last ? "last backup " + new Date(last).toLocaleString() : "no backup exported yet");
    $("storage-usage").textContent = parts.join(" · ");
  }

  /* Settings → Save your journal: show the panel for one destination. */
  async function renderDestPanels(selectKind) {
    const d = await activeDest();
    const kind = selectKind || d.kind || (FileSync.driveSupported() ? "drive" : FileSync.localSupported() ? "local" : "github");
    document.querySelectorAll('input[name="syncKind"]').forEach((el) => { el.checked = el.value === kind; });
    ["drive", "local", "github"].forEach((k) => { $("sk-panel-" + k).hidden = k !== kind; });
    const driveOk = FileSync.driveSupported(), driveOn = d.kind === "drive" && d.on;
    $("drive-off").hidden = driveOk;
    $("drive-connect-row").hidden = !driveOk || driveOn;
    $("drive-actions").hidden = !driveOn;
    const localOk = FileSync.localSupported(), localOn = d.kind === "local" && d.on;
    $("local-off").hidden = localOk;
    $("local-connect-row").hidden = !localOk || localOn;
    $("local-actions").hidden = !localOn;
    if (kind === "drive") FileSync.drivePreload();
    const other = d.on && d.kind !== kind ? "You're saving to " + DEST_NAMES[d.kind] + " now. Connecting here switches to this instead." : "";
    const line = (id, on) => { const el = $(id); el.className = "small" + (on ? " ok" : ""); el.textContent = on ? "Saving to " + d.label + "." : other; };
    line("drive-status", driveOn);
    line("local-status", localOn);
    if (kind === "github" && other && !$("sync-status").textContent) { $("sync-status").className = "small"; $("sync-status").textContent = other; }
  }
  /** Run a Drive or folder action with its buttons disabled and progress in its status line. */
  async function withDest(statusId, btnIds, fn) {
    const st = (m, c) => { const el = $(statusId); el.textContent = m; el.className = "small " + (c || ""); };
    btnIds.forEach((id) => { $(id).disabled = true; });
    try { await fn(st); } catch (e) { if (e && e.name === "AbortError") st(""); else { console.error(e); st(e.message || String(e), "err"); } }
    finally { btnIds.forEach((id) => { $(id).disabled = false; }); }
  }
  async function destOf(kind) {
    const d = await activeDest();
    if (d.kind !== kind || !d.on) throw new Error(kind === "drive" ? "Connect Google Drive first." : "Choose a folder first.");
    return d;
  }
  async function useDest(kind, values) {
    for (const [k, v] of Object.entries(values || {})) await Store.setMeta(k, v);
    await Store.setMeta("syncKind", kind);
    providerCache = { key: null, p: null };
    await refreshSyncUI();
  }
  function bindDestinations() {
    document.querySelectorAll('input[name="syncKind"]').forEach((el) => el.addEventListener("change", () => { $("sync-status").textContent = ""; renderDestPanels(el.value); }));
    const DRIVE_BTNS = ["btn-drive-connect", "btn-drive-push", "btn-drive-pull", "btn-drive-forget"];
    const LOCAL_BTNS = ["btn-local-pick", "btn-local-push", "btn-local-pull", "btn-local-change", "btn-local-forget"];
    const pushAll = (kind, statusId, btns) => withDest(statusId, btns, async (st) => {
      const r = await FileSync.pushAll(providerFor(await destOf(kind)), state.all, (id) => Store.getChart(id), (m) => st(m));
      await setPending(new Set());
      st("Done: " + r.added + " added, " + r.updated + " updated, " + r.uploaded + " charts saved. " + FileSync.CSV_NAME + " now has " + r.total + " trades.", "ok");
    });
    const pull = (kind, statusId, btns) => withDest(statusId, btns, async (st) => {
      const r = await FileSync.pull(providerFor(await destOf(kind)), (id) => Store.hasChart(id), (rec) => Store.putChart(rec), (m) => st(m));
      const res = await mergeTrades(r.trades);
      afterBulk();
      st("Loaded: " + res.added + " new, " + res.updated + " updated, " + r.downloaded + " charts.", "ok");
    });

    $("btn-drive-connect").addEventListener("click", () => withDest("drive-status", DRIVE_BTNS, async (st) => {
      st("Waiting for Google sign-in…");
      const cfg = Object.assign({}, await Store.getMeta("drive", null));
      await FileSync.driveProvider(cfg).connect();
      await useDest("drive", { drive: cfg });
      await renderDestPanels("drive");
      st("Connected to Google Drive" + (cfg.email ? " (" + cfg.email + ")" : "") + ". New and edited trades are saved to " + cfg.folderName + " › " + FileSync.CSV_NAME +
        ". Click Upload all trades to add the trades already in this browser.", "ok");
    }));
    $("btn-drive-push").addEventListener("click", () => pushAll("drive", "drive-status", DRIVE_BTNS));
    $("btn-drive-pull").addEventListener("click", () => pull("drive", "drive-status", DRIVE_BTNS));
    $("btn-drive-forget").addEventListener("click", async () => {
      FileSync.driveSignOut();
      await Store.setMeta("syncKind", null);
      await refreshSyncUI();
      await renderDestPanels("drive");
      $("drive-status").textContent = "Disconnected. Your files stay in Google Drive.";
    });

    const pickFolder = () => withDest("local-status", LOCAL_BTNS, async (st) => {
      const dir = await window.showDirectoryPicker({ id: "trading-journal", mode: "readwrite" });
      await useDest("local", { localDir: dir });
      await renderDestPanels("local");
      st("Saving to the folder " + dir.name + ". Click Upload all trades to add the trades already in this browser.", "ok");
    });
    $("btn-local-pick").addEventListener("click", pickFolder);
    $("btn-local-change").addEventListener("click", pickFolder);
    $("btn-local-push").addEventListener("click", () => pushAll("local", "local-status", LOCAL_BTNS));
    $("btn-local-pull").addEventListener("click", () => pull("local", "local-status", LOCAL_BTNS));
    $("btn-local-forget").addEventListener("click", async () => {
      await Store.deleteMeta("localDir");
      await Store.setMeta("syncKind", null);
      await refreshSyncUI();
      await renderDestPanels("local");
      $("local-status").textContent = "Disconnected. The files in the folder are kept.";
    });
  }

  async function loadSyncForm() {
    const cfg = await Store.getMeta("sync", {});
    $("s-owner").value = cfg.owner || "";
    $("s-repo").value = cfg.repo || "";
    $("s-branch").value = cfg.branch || "";
    $("s-token").value = cfg.token || "";
    $("s-auto").checked = cfg.autoSync !== false;
    $("s-public").checked = !!cfg.allowPublic;
  }
  function syncFormCfg() {
    return { owner: $("s-owner").value.trim(), repo: $("s-repo").value.trim(), branch: $("s-branch").value.trim(), token: $("s-token").value.trim(),
      autoSync: $("s-auto").checked, allowPublic: $("s-public").checked };
  }

  /* Trades saved locally but not yet written to GitHub. */
  async function pendingIds() { return new Set(await Store.getMeta("syncPending", [])); }
  async function setPending(set) {
    await Store.setMeta("syncPending", [...set]);
    refreshSyncUI();
  }

  /* ---------- Where the journal is saved: GitHub, Google Drive or a folder on this computer ---------- */
  const DEST_NAMES = { github: "GitHub", drive: "Google Drive", local: "folder" };
  let providerCache = { key: null, p: null };
  /** The destination in use. kind comes from Settings; on is true when trades are saved there automatically. */
  async function activeDest() {
    const gh = await Store.getMeta("sync", null);
    let kind = await Store.getMeta("syncKind", null);
    if (!kind && Sync.isConfigured(gh)) kind = "github";
    if (kind === "github") {
      const on = Sync.isConfigured(gh) && gh.autoSync !== false;
      return { kind, on, cfg: gh, label: on ? gh.owner + "/" + gh.repo + "/" + Sync.csvPath("indices") : "" };
    }
    if (kind === "drive") {
      const cfg = await Store.getMeta("drive", null);
      const on = !!(FileSync.driveSupported() && cfg && cfg.folderId);
      return { kind, on, cfg, label: on ? "Google Drive › " + cfg.folderName + " › " + FileSync.CSV_NAME + (cfg.email ? " (" + cfg.email + ")" : "") : "" };
    }
    if (kind === "local") {
      const dir = await Store.getMeta("localDir", null);
      const on = !!(dir && FileSync.localSupported());
      return { kind, on, dir, label: on ? "the folder " + dir.name + " › " + FileSync.CSV_NAME : "" };
    }
    return { kind: null, on: false, label: "" };
  }
  /** A file provider for Drive or a local folder (kept between calls so Drive file ids stay cached). */
  function providerFor(d) {
    const key = d.kind === "drive" ? "drive:" + d.cfg.folderId : d.kind === "local" ? d.dir : null;
    if (providerCache.key !== key) providerCache = { key, p: d.kind === "drive" ? FileSync.driveProvider(d.cfg) : FileSync.localProvider(d.dir) };
    return providerCache.p;
  }

  /** After a local save or delete, write the change to the chosen destination. */
  async function autoSync(trade, deleted) {
    const d = await activeDest();
    if (!d.on) return;
    const where = DEST_NAMES[d.kind];
    const pending = await pendingIds();
    try {
      if (d.kind === "github") {
        if (deleted) await Sync.deleteTrade(d.cfg, trade);
        else {
          const r = await Sync.saveTrade(d.cfg, trade, (id) => Store.getChart(id));
          toast((r.isNew ? "Added " : "Updated ") + tradeName(trade) + " in " + d.cfg.repo + "/" + Sync.csvPath(bookOf(trade)));
        }
      } else {
        const p = providerFor(d);
        if (deleted) await FileSync.deleteTrade(p, trade);
        else {
          const r = await FileSync.saveTrade(p, trade, (id) => Store.getChart(id));
          toast((r.isNew ? "Added " : "Updated ") + tradeName(trade) + " in " + (d.kind === "drive" ? "Google Drive" : d.dir.name + "/" + FileSync.CSV_NAME));
        }
      }
      pending.delete(trade.id);
    } catch (e) {
      console.error(e);
      if (!deleted) pending.add(trade.id);
      toast("Saved in this browser, but " + where + " failed: " + (e.message || e) + " Use Upload all trades to retry.", 7000);
    }
    await setPending(pending);
  }
  function syncStatus(msg, cls) {
    const el = $("sync-status");
    el.textContent = msg;
    el.className = "small " + (cls || "");
  }
  async function withSync(fn) {
    const cfg = syncFormCfg();
    const btns = ["btn-sync-save", "btn-push", "btn-pull"].map($);
    btns.forEach((b) => { b.disabled = true; });
    try { await fn(cfg); } catch (e) { syncStatus(e.message || String(e), "err"); }
    finally { btns.forEach((b) => { b.disabled = false; }); }
  }

  /* ---------- Example data ---------- */
  function drawExampleChart(seed, dirLong) {
    const W = 1600, H = 900;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    g.fillStyle = "#131722"; g.fillRect(0, 0, W, H);
    g.strokeStyle = "#1f2633"; g.lineWidth = 1;
    for (let x = 0; x < W; x += 80) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y < H; y += 60) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    let rnd = seed;
    const rand = () => { rnd = (rnd * 9301 + 49297) % 233280; return rnd / 233280; };
    let p = 450;
    const n = 70, cw = (W - 120) / n;
    for (let i = 0; i < n; i++) {
      const drift = (i > 40 ? (dirLong ? -6 : 6) : (rand() - 0.5) * 4);
      const o = p, cl = p + drift + (rand() - 0.5) * 30;
      const hi = Math.min(o, cl) - rand() * 18, lo = Math.max(o, cl) + rand() * 18;
      const up = cl < o;
      g.strokeStyle = g.fillStyle = up ? "#26a69a" : "#ef5350";
      const x = 40 + i * cw;
      g.beginPath(); g.moveTo(x + cw / 2, hi); g.lineTo(x + cw / 2, lo); g.stroke();
      g.fillRect(x + 2, Math.min(o, cl), cw - 4, Math.max(2, Math.abs(cl - o)));
      p = cl;
    }
    g.strokeStyle = "#f5c451"; g.setLineDash([8, 6]); g.lineWidth = 2;
    g.beginPath(); g.moveTo(40 + 38 * cw, 0); g.lineTo(40 + 38 * cw, H); g.stroke();
    g.setLineDash([]);
    g.fillStyle = "#c9d1e0"; g.font = "28px sans-serif";
    g.fillText("EXAMPLE CHART · " + (dirLong ? "Long" : "Short") + " · entry at dashed line", 40, 50);
    return new Promise((res) => c.toBlob(res, "image/png"));
  }

  async function loadExamples() {
    const d = new Date();
    const iso = (back) => { const x = new Date(d); x.setDate(x.getDate() - back); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };
    const crypto = state.book === "crypto";
    const ex = crypto ? [
      { symbol: "BTC", date: iso(3), direction: "Long", setup: "IR Range Trade Setup", entryApproach: "Transition", entryType: "Level Re-break Entry", session: "Asia", timeframe: "M5",
        macroTrend: "Up", microTrend: "Up", entryTime: "09:35", exitTime: "11:10", entryPrice: 96200, stopPrice: 95800, targetPrice: 97000, exitPrice: 97000, result: "TP@11:10", takeaways: "Example: H1 uptrend, M5 re-break of the range high, held to 2R.", tags: ["Example"], grade: "A" },
      { symbol: "ETH", date: iso(2), direction: "Short", setup: "OR Swing Continuation Setup", entryApproach: "Semi-Aggressive", entryType: "Swing Confirmation", session: "US Open", timeframe: "M5",
        macroTrend: "Up", microTrend: "Down", entryTime: "22:40", exitTime: "23:05", entryPrice: 3620, stopPrice: 3645, exitPrice: 3645, result: "-1R@23:05", takeaways: "Example: shorted against the H1 trend and got stopped.", tags: ["Example", "Early entry"], grade: "C" },
      { symbol: "BTC", date: iso(1), direction: "Short", setup: "OR Breakout / Breakdown Continuation Setup", entryApproach: "Transition", entryType: "Level Re-break Entry", session: "EU Open", timeframe: "M5",
        macroTrend: "Down", microTrend: "Down", entryTime: "16:20", r: 0, result: "BE@17:02", takeaways: "Example: moved to breakeven after 1R, stopped at entry.", tags: ["Example"], grade: "B" },
    ] : [
      { symbol: "US100", date: iso(3), direction: "Short", setup: "OR Swing Continuation Setup", entryApproach: "Transition", entryType: "Level Re-break Entry", session: "US Open", timeframe: "M1",
        entryTime: "22:39", exitTime: "22:52", entryPrice: 21050, stopPrice: 21070, targetPrice: 21010, exitPrice: 21010, result: "TP1@22:44, TP2@22:52", tranches: [{ pct: 50, target: 1, r: 1 }, { pct: 50, target: 2, r: 2 }], r: 1.5, takeaways: "Example: clean break of the range low, half off at 1R, rest at 2R.", tags: ["Example"], grade: "A" },
      { symbol: "US30", date: iso(2), direction: "Long", setup: "IR Swing Continuation Setup", entryApproach: "Semi-Aggressive", entryType: "Swing Confirmation", session: "US Open", timeframe: "M1",
        entryTime: "22:30", exitTime: "22:41", entryPrice: 44210, stopPrice: 44180, exitPrice: 44180, result: "-1R@22:41", takeaways: "Example: entered before confirmation and got stopped.", tags: ["Example", "Early entry"], grade: "C" },
      { symbol: "GER40", date: iso(1), direction: "Long", setup: "OR Swing Continuation Setup", entryApproach: "Transition", entryType: "Level Re-break Entry", session: "EU Open", timeframe: "M1",
        entryTime: "16:12", tranches: [{ pct: 50, target: 1, r: 1 }, { pct: 50, target: 2, r: 0 }], r: 0.5, result: "TP1@16:19, BE@16:27", takeaways: "Example: half off at 1R, stop to breakeven, rest closed at entry.", tags: ["Example"], grade: "B" },
    ];
    if (PUBLIC) {
      const pick = (key, i) => { const l = state.lists[key] || []; return l.length ? l[i % l.length] : ""; };
      ex.forEach((x, i) => { x.setup = pick("setups", i); x.entryApproach = pick("approaches", i); x.entryType = pick("types", i); x.session = pick("sessions", i + 1); if (x.symbol === "GER40") x.symbol = "DE40"; });
    }
    const put = [];
    for (let i = 0; i < ex.length; i++) {
      const blob = await drawExampleChart(17 + i * 31, ex[i].direction === "Long");
      const cid = uid();
      if (blob) await Store.putChart({ id: cid, blob, type: "image/png", created: Date.now() });
      put.push(Object.assign({ id: uid(), tradeNo: 1, charts: blob ? [{ id: cid, caption: B().tf + " entry (example)" }] : [], createdAt: Date.now(), updatedAt: Date.now() }, crypto ? { book: "crypto" } : {}, ex[i]));
    }
    await Store.putTrades(put);
    state.all = state.all.concat(put);
    afterBulk();
    toast("Loaded 3 example trades. Delete them any time.");
  }

  /* ---------- Events ---------- */
  function bind() {
    $("btn-new").addEventListener("click", () => openEditor(null));
    const openSettings = async (github) => {
      fillListEditors(); fillPlanEditor(); updateUsage(); syncStatus(""); await loadSyncForm(); await renderDestPanels();
      $("wipe-confirm").hidden = true;
      if (github) $("set-github").open = true;
      $("settings").showModal();
      if (github && !$("s-token").value) $("s-owner").focus();
    };
    $("btn-settings").addEventListener("click", () => openSettings(false));
    $("sync-pill").addEventListener("click", () => openSettings(true));
    document.querySelector('[data-view="journal"]').addEventListener("click", (e) => {
      const a = e.target.closest("[data-action]");
      if (!a) return;
      const act = a.dataset.action;
      if (act === "new") openEditor(null);
      if (act === "sample") loadExamples();
      if (act === "github") openSettings(true);
      if (act === "clear-filters") clearFilters();
    });
    $("guide-hide").addEventListener("click", () => {
      ui.guideHidden = true; ui.guidePinned = false;
      Store.setMeta("guideHidden", true).catch(() => {}); Store.setMeta("guidePinned", false).catch(() => {});
      renderGuide();
      toast("Guide hidden. Bring it back any time from Settings → Show getting started guide.", 5000);
    });
    $("btn-show-guide").addEventListener("click", () => {
      ui.guideHidden = false; ui.guidePinned = true;
      Store.setMeta("guideHidden", false).catch(() => {}); Store.setMeta("guidePinned", true).catch(() => {});
      renderGuide();
      $("settings").close();
      ITJ.go("journal");
      window.scrollTo({ top: 0, behavior: "smooth" });
      toast("Getting started guide is back on the Journal tab.");
    });
    $("btn-filters").addEventListener("click", () => {
      const open = $("filter-panel").hidden;
      $("filter-panel").hidden = !open;
      $("btn-filters").setAttribute("aria-expanded", String(open));
    });
    // Editor quick picks
    $("sym-chips").addEventListener("click", (e) => {
      const b = e.target.closest("[data-sym]"); if (!b) return;
      $("e-symbol").value = b.dataset.sym;
      $("e-symbol").dispatchEvent(new Event("change", { bubbles: true }));
      updateEditorTitle();
    });
    $("e-useTranches").addEventListener("change", (e) => {
      state.editor.tranches = e.target.checked ? planTranches(state.plan.tranches.length > 1 ? state.plan : Tranches.DEFAULT_PLAN) : null;
      if (!e.target.checked) $("e-r").value = "";
      renderTranches();
    });
    $("tr-add").addEventListener("click", () => { if (state.editor.tranches.length < Tranches.MAX) setTrancheCount(state.editor.tranches.length + 1); });
    $("tranche-box").addEventListener("click", onTrancheClick);
    $("r-chips").addEventListener("click", (e) => {
      if ($("e-r").readOnly) { toast("R comes from the tranche fills. Change those, or untick Scale out in tranches."); return; }
      const b = e.target.closest("[data-r]"); if (!b) return;
      $("e-r").value = b.dataset.r;
      updateEditorTitle();
    });
    $("tag-chips").addEventListener("click", (e) => {
      const b = e.target.closest("[data-tag]"); if (!b) return;
      const tags = $("e-tags").value.split(",").map((x) => x.trim()).filter(Boolean);
      const i = tags.findIndex((x) => x.toLowerCase() === b.dataset.tag.toLowerCase());
      if (i >= 0) tags.splice(i, 1); else tags.push(b.dataset.tag);
      $("e-tags").value = tags.join(", ");
      updateEditorTitle();
    });
    $("entry-form").addEventListener("click", (e) => {
      const b = e.target.closest("[data-pick] [data-v]");
      if (b) onPick(b.closest("[data-pick]").dataset.pick, b.dataset.v);
    });
    $("ed-copy-last").addEventListener("click", copyLastTrade);
    $("ed-save-next").addEventListener("click", () => saveEditor(null, true));
    $("dropzone").addEventListener("click", (e) => { if (!e.target.closest("button")) $("e-files").click(); });

    ["f-search", "f-mode", "f-symbol", "f-setup", "f-direction", "f-outcome", "f-from", "f-to", "f-charts"].forEach((id) =>
      $(id).addEventListener(id === "f-search" ? "input" : "change", () => { state.shown = PAGE; render(); }));
    $("f-reset").addEventListener("click", clearFilters);
    $("btn-more").addEventListener("click", () => { state.shown += PAGE; render(); });

    document.querySelector(".journal thead").addEventListener("click", (e) => {
      const th = e.target.closest("th[data-sort]");
      if (!th) return;
      const key = th.dataset.sort;
      state.sort = { key, dir: state.sort.key === key ? -state.sort.dir : key === "date" || key === "r" ? -1 : 1 };
      render();
    });
    $("rows").addEventListener("click", (e) => { const tr = e.target.closest("tr[data-id]"); if (tr) openReview(tr.dataset.id); });
    $("rows").addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const tr = e.target.closest("tr[data-id]");
      if (tr) { e.preventDefault(); openReview(tr.dataset.id); }
    });

    // Review
    $("rv-close").addEventListener("click", () => $("review").close());
    $("rv-prev").addEventListener("click", () => stepReview(-1));
    $("rv-next").addEventListener("click", () => stepReview(1));
    $("rv-edit").addEventListener("click", () => { const t = state.trades.find((x) => x.id === state.review.id); if (t) openEditor(t); });
    $("rv-stage").addEventListener("click", (e) => {
      const a = e.target.closest("[data-action]");
      if (!a) return;
      if (a.dataset.action === "lightbox") {
        const t = state.trades.find((x) => x.id === state.review.id);
        const c = t.charts[state.review.chart] || {};
        openLightbox(a.src, tradeName(t) + (c.caption ? " · " + c.caption : ""));
      }
      if (a.dataset.action === "edit-add-chart") { const t = state.trades.find((x) => x.id === state.review.id); openEditor(t); }
    });
    $("rv-thumbs").addEventListener("click", (e) => {
      const b = e.target.closest("[data-chart-index]");
      if (b) { state.review.chart = Number(b.dataset.chartIndex); renderReview(); }
    });
    $("review").addEventListener("click", (e) => { if (e.target === $("review")) $("review").close(); });

    // Lightbox
    $("lb-close").addEventListener("click", closeLightbox);
    $("lb-zoomin").addEventListener("click", () => zoom(1.25));
    $("lb-zoomout").addEventListener("click", () => zoom(0.8));
    $("lb-fit").addEventListener("click", () => { lb.fit = true; applyZoom(); });
    $("lb-img").addEventListener("dblclick", () => { if (lb.fit) zoom(1); else { lb.fit = true; applyZoom(); } });
    $("lb-canvas").addEventListener("wheel", (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 0.9); } }, { passive: false });
    let drag = null;
    $("lb-canvas").addEventListener("pointerdown", (e) => {
      if (lb.fit) return;
      drag = { x: e.clientX, y: e.clientY, sl: $("lb-canvas").scrollLeft, st: $("lb-canvas").scrollTop };
      $("lb-canvas").classList.add("dragging");
    });
    window.addEventListener("pointermove", (e) => {
      if (!drag) return;
      $("lb-canvas").scrollLeft = drag.sl - (e.clientX - drag.x);
      $("lb-canvas").scrollTop = drag.st - (e.clientY - drag.y);
    });
    window.addEventListener("pointerup", () => { drag = null; $("lb-canvas").classList.remove("dragging"); });

    // Editor
    $("entry-form").addEventListener("submit", saveEditor);
    $("ed-close").addEventListener("click", closeEditor);
    $("ed-cancel").addEventListener("click", closeEditor);
    $("editor").addEventListener("cancel", (e) => { e.preventDefault(); closeEditor(); });
    $("entry-form").addEventListener("input", (e) => {
      if (!state.editor) return;
      if (e.target.dataset && e.target.dataset.ci === "caption") {
        const i = Number(e.target.closest(".chart-item").dataset.index);
        state.editor.charts[i].caption = e.target.value;
        return;
      }
      onTrancheInput(e);
      updateEditorTitle();
    });
    ["e-symbol", "e-date"].forEach((id) => $(id).addEventListener("change", () => {
      if (!state.editor || !state.editor.isNew) return;
      $("e-tradeNo").value = nextTradeNo($("e-symbol").value.trim().toUpperCase(), $("e-date").value, state.editor.trade.id);
      updateEditorTitle();
    }));
    $("ed-delete").addEventListener("click", () => { $("ed-confirm").hidden = false; $("ed-delete").hidden = true; });
    $("ed-delete-no").addEventListener("click", () => { $("ed-confirm").hidden = true; $("ed-delete").hidden = false; });
    $("ed-delete-yes").addEventListener("click", deleteCurrent);
    $("btn-browse").addEventListener("click", () => $("e-files").click());
    $("e-files").addEventListener("change", (e) => { addFiles(e.target.files); e.target.value = ""; });
    const dz = $("dropzone");
    dz.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("e-files").click(); } });
    ["dragenter", "dragover"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add("over"); }));
    ["dragleave", "drop"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove("over"); }));
    dz.addEventListener("drop", (e) => { if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });
    $("chart-list").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-ci]");
      if (!b) return;
      const i = Number(b.closest(".chart-item").dataset.index);
      const ed = state.editor;
      if (b.dataset.ci === "remove") {
        const [c] = ed.charts.splice(i, 1);
        if (c.isNew) { if (c.url) URL.revokeObjectURL(c.url); } else ed.removed.push(c.id);
      } else if (b.dataset.ci === "main") {
        const [c] = ed.charts.splice(i, 1);
        ed.charts.unshift(c);
      }
      renderChartList();
    });

    // Paste screenshots: into the open editor, or start a new trade from the journal
    document.addEventListener("paste", (e) => {
      const files = [...((e.clipboardData && e.clipboardData.files) || [])].filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      if ($("editor").open && state.editor) { e.preventDefault(); addFiles(files); }
      else if ((ITJ.activeTool === "journal" || ITJ.activeTool === "crypto") && !$("settings").open) { e.preventDefault(); openEditor(null, { _files: files }); }
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (!$("lightbox").hidden) {
        if (e.key === "Escape") { e.preventDefault(); closeLightbox(); }
        if (e.key === "+" || e.key === "=") zoom(1.25);
        if (e.key === "-") zoom(0.8);
        return;
      }
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || "");
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if ($("review").open) {
        if (e.key === "ArrowLeft") stepReview(-1);
        if (e.key === "ArrowRight") stepReview(1);
        if (e.key === "e" || e.key === "E") $("rv-edit").click();
        if (e.key === "f" || e.key === "F") { const img = $("rv-stage").querySelector("img"); if (img) img.click(); }
        return;
      }
      if (!document.querySelector("dialog[open]") && (ITJ.activeTool === "journal" || ITJ.activeTool === "crypto") && (e.key === "n" || e.key === "N")) { e.preventDefault(); openEditor(null); }
    });

    // Settings
    $("st-close").addEventListener("click", () => $("settings").close());
    $("btn-export").addEventListener("click", exportBackup);
    $("btn-export-csv").addEventListener("click", exportCSV);
    $("in-restore").addEventListener("change", (e) => { if (e.target.files[0]) restoreBackup(e.target.files[0]); e.target.value = ""; });
    const runImport = async (text) => {
      $("csv-status").className = "small";
      $("csv-status").textContent = "Importing…";
      try {
        const r = await importTable(text);
        $("csv-status").className = "small ok";
        $("csv-status").textContent = "Imported: " + r.added + " new, " + r.updated + " updated" + (r.skipped ? ", " + r.skipped + " skipped (no symbol or date)" : "") + ".";
      } catch (err) { $("csv-status").className = "small err"; $("csv-status").textContent = err.message; }
    };
    $("in-csv").addEventListener("change", async (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) runImport(await f.text()); });
    $("btn-paste-import").addEventListener("click", () => { const v = $("in-paste").value; if (v.trim()) runImport(v); });
    $("set-tranches").addEventListener("input", (e) => {
      const k = e.target.dataset && e.target.dataset.plan;
      if (k) { planDraft.tranches[Number(e.target.closest(".tr-row").dataset.i)][k] = k === "pct" ? num(e.target.value) || 0 : num(e.target.value); planSummary(); }
    });
    $("set-tranches").addEventListener("change", (e) => {
      if (e.target.id === "s-tr-enabled") planDraft.enabled = e.target.checked;
      else if (e.target.id === "s-tr-be") planDraft.beAfterTP1 = e.target.checked;
      else if (e.target.name === "trCount") {
        const n = Number(e.target.value), split = Tranches.evenSplit(n), tr = planDraft.tranches;
        while (tr.length < n) tr.push({ pct: 0, target: (num((tr[tr.length - 1] || {}).target) || 0) + 1 });
        tr.length = n; tr.forEach((x, i) => { x.pct = split[i]; });
        renderPlanEditor();
        return;
      } else return;
      planSummary();
    });
    $("btn-tr-save").addEventListener("click", savePlan);
    $("btn-tr-reset").addEventListener("click", () => { planDraft = Tranches.clonePlan(Tranches.DEFAULT_PLAN); renderPlanEditor(); toast("Reset to 50% at 1R, 50% at 2R. Click Save exit plan to keep it."); });
    $("btn-lists-save").addEventListener("click", async () => {
      Object.entries(LIST_FIELDS).forEach(([k, id]) => { if ($(id)) state.lists[k] = [...new Set($(id).value.split("\n").map((s) => s.trim()).filter(Boolean))]; });
      await Store.setMeta("lists", state.lists);
      refreshDatalists();
      toast("Lists saved");
    });
    $("btn-wipe").addEventListener("click", () => { $("wipe-confirm").hidden = false; $("wipe-text").value = ""; $("wipe-text").focus(); });
    $("btn-wipe-yes").addEventListener("click", async () => {
      if ($("wipe-text").value.trim() !== "DELETE") { toast("Type DELETE to confirm."); return; }
      await Store.wipeTrades();
      urlCache.forEach((u) => URL.revokeObjectURL(u)); urlCache.clear();
      state.all = [];
      $("wipe-confirm").hidden = true;
      afterBulk();
      toast("All trades deleted from this browser");
    });

    // Sync
    $("btn-sync-save").addEventListener("click", () => withSync(async (cfg) => {
      syncStatus("Checking repository…");
      const repo = await Sync.check(cfg, true);
      await Store.setMeta("sync", cfg);
      await Store.setMeta("syncKind", "github");
      providerCache = { key: null, p: null };
      refreshSyncUI();
      syncStatus("Connected to " + repo.full_name + (repo.private ? " (private)" : " (PUBLIC)") + ". Settings saved." +
        (cfg.autoSync ? " New and edited trades will be saved to " + Sync.csvPath("indices") + (PUBLIC ? "" : " (crypto: " + Sync.csvPath("crypto") + ")") + "." : ""), "ok");
    }));
    $("btn-push").addEventListener("click", () => withSync(async (cfg) => {
      await Store.setMeta("sync", cfg);
      const r = await Sync.pushAll(cfg, state.all, (id) => Store.getChart(id), (m) => syncStatus(m));
      await setPending(new Set());
      syncStatus("Done: " + r.added + " added, " + r.updated + " updated, " + r.uploaded + " charts uploaded. " +
        r.files.map((f) => f.path + " now has " + f.total + " trades").join(", ") + ".", "ok");
    }));
    $("btn-pull").addEventListener("click", () => withSync(async (cfg) => {
      await Store.setMeta("sync", cfg);
      const r = await Sync.pull(cfg, (id) => Store.hasChart(id), (rec) => Store.putChart(rec), (m) => syncStatus(m));
      const res = await mergeTrades(r.trades);
      afterBulk();
      syncStatus("Downloaded: " + res.added + " new, " + res.updated + " updated, " + r.downloaded + " charts.", "ok");
    }));
    ["s-auto", "s-public"].forEach((id) => $(id).addEventListener("change", async () => {
      const cfg = await Store.getMeta("sync", null);
      if (cfg) { cfg.autoSync = $("s-auto").checked; cfg.allowPublic = $("s-public").checked; await Store.setMeta("sync", cfg); refreshSyncUI(); }
    }));
    $("btn-sync-forget").addEventListener("click", async () => {
      const cfg = await Store.getMeta("sync", {});
      delete cfg.token;
      await Store.setMeta("sync", cfg);
      $("s-token").value = "";
      syncStatus("Disconnected. The token was removed from this browser.", "ok");
      refreshSyncUI();
    });

    let resizeT = null;
    window.addEventListener("resize", () => { clearTimeout(resizeT); resizeT = setTimeout(() => renderCurve(computeStats(filtered())), 150); });
  }

  /* ---------- Your name (public edition, Settings → Your name) ---------- */
  function applyName(name) {
    const el = $("brand-owner");
    if (!el) return;
    el.textContent = name || el.dataset.default || "";
    el.hidden = !el.textContent;
    if ($("s-name")) $("s-name").value = name || "";
    if ($("set-profile-state")) $("set-profile-state").textContent = name ? name : "optional";
  }
  async function loadName() {
    if (!PUBLIC) return;
    try { applyName(await Store.getMeta("profileName", "")); } catch (e) { applyName(""); }
    $("btn-name-save").addEventListener("click", async () => {
      const name = $("s-name").value.replace(/\s+/g, " ").trim().slice(0, 60);
      await Store.setMeta("profileName", name);
      applyName(name);
      toast(name ? "Name saved" : "Name cleared");
    });
  }

  /* ---------- Switching between the index and crypto journals ---------- */
  function setBook(book) {
    book = book === "crypto" ? "crypto" : "indices";
    $("book-head").hidden = book !== "crypto";
    $("btn-new").title = "New " + (book === "crypto" ? "crypto " : "") + "trade (N)";
    if (book === state.book) return;
    state.book = book;
    // Filters are per view; symbols and setups differ between the two journals.
    ["f-search", "f-mode", "f-symbol", "f-setup", "f-direction", "f-outcome", "f-from", "f-to"].forEach((id) => { $(id).value = ""; });
    $("f-charts").checked = false;
    state.shown = PAGE;
    refreshDatalists();
    refreshFilterOptions();
    render();
    refreshSyncUI();
  }

  /* ---------- Register as a tool ---------- */
  ITJ.journal = {
    /** Open the trade form. book "crypto" opens it in the Crypto Journal. */
    openNew: (prefill, book) => {
      const b = book === "crypto" || book === "indices" ? book : state.book;
      setBook(b); ITJ.go(BOOKS[b].tab); openEditor(null, prefill);
    },
    lists: () => state.lists,
    /** Trades of one journal ("indices" or "crypto"); defaults to the journal on screen. */
    trades: (book) => state.all.filter((t) => bookOf(t) === (book || state.book)),
    book: () => state.book,
    setBook,
    bookOf,
    timeframes: (book) => ({ macro: BOOKS[book || state.book].macro, micro: BOOKS[book || state.book].micro }),
    rOf, tradeName, modeOf, stacksOf, slBasisOf, stackCount, minutesInTrade, plannedRR, num,
    playbookSetups: () => PLAYBOOK_SETUPS.slice(),
  };

  ITJ.registerTool({
    id: "journal",
    label: "Journal",
    order: 0,
    mount() { bind(); bindDestinations(); load(); loadName(); },
    onShow() { setBook("indices"); },
  });
  if (!PUBLIC) ITJ.registerTool({
    id: "crypto",
    label: "Crypto Journal",
    view: "journal",
    order: 1,
    onShow() { setBook("crypto"); },
  });
})();
