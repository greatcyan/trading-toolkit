/* CSV helpers shared by import/export and GitHub sync.
   The sync file (data/journal.csv) uses JOURNAL_COLUMNS, whose first columns match the
   Obsidian journal headers so the same file can be opened in Excel or imported elsewhere. */
(function () {
  "use strict";

  function parse(text) {
    text = String(text || "").replace(/^﻿/, "");
    const firstLine = text.split(/\r?\n/)[0] || "";
    const counts = { "\t": (firstLine.match(/\t/g) || []).length, ",": (firstLine.match(/,/g) || []).length, ";": (firstLine.match(/;/g) || []).length };
    const d = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    const rows = [];
    let row = [], field = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
        else field += ch;
      } else if (ch === '"' && field === "") q = true;
      else if (ch === d) { row.push(field); field = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(field); field = "";
        if (row.some((c) => c.trim() !== "")) rows.push(row);
        row = [];
      } else field += ch;
    }
    row.push(field);
    if (row.some((c) => c.trim() !== "")) rows.push(row);
    return rows;
  }

  function cell(v) {
    v = v == null ? "" : String(v);
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }

  function stringify(rows) {
    return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
  }

  const n = (v) => (v === "" || v == null || !isFinite(Number(v)) ? null : Number(v));
  const name = (t) => (t.symbol || "?") + " - " + String(t.date || "").replace(/-/g, "") + " T" + (t.tradeNo || 1);
  const SEP = " | ";
  const yn = (v) => (/^y/i.test(v) ? "Yes" : /^n/i.test(v) ? "No" : "");
  // Derived columns, written for spreadsheet use and recalculated on read.
  function plannedR(t) {
    const e = n(t.entryPrice), s = n(t.stopPrice), tp = n(t.targetPrice);
    if (e == null || s == null || tp == null || Math.abs(e - s) === 0) return "";
    return Math.round((Math.abs(tp - e) / Math.abs(e - s)) * 100) / 100;
  }
  function minutes(t) {
    const m = (x) => { const r = /^(\d{1,2}):(\d{2})/.exec(x || ""); return r ? Number(r[1]) * 60 + Number(r[2]) : null; };
    const a = m(t.entryTime), b = m(t.exitTime);
    return a == null || b == null ? "" : (b - a + 1440) % 1440;
  }

  // [header, toCell(trade, ctx), fromCell(value, trade)]
  const JOURNAL_COLUMNS = [
    ["file name", (t) => name(t), null],
    ["date", (t) => t.date, (v, t) => { t.date = v; }],
    ["trade idea", (t) => t.setup, (v, t) => { t.setup = v; }],
    ["result", (t) => t.result, (v, t) => { t.result = v; }],
    ["r", (t) => (t.r == null ? "" : t.r), (v, t) => { t.r = n(v); }],
    ["key takeaways", (t) => t.takeaways, (v, t) => { t.takeaways = v; }],
    ["direction", (t) => t.direction, (v, t) => { t.direction = v; }],
    ["entry", (t) => t.entryTime, (v, t) => { t.entryTime = v; }],
    ["entry approach", (t) => t.entryApproach, (v, t) => { t.entryApproach = v; }],
    ["entry type", (t) => t.entryType, (v, t) => { t.entryType = v; }],
    ["symbol", (t) => t.symbol, (v, t) => { t.symbol = v; }],
    ["trade no", (t) => t.tradeNo, (v, t) => { t.tradeNo = n(v) || 1; }],
    ["session", (t) => t.session, (v, t) => { t.session = v; }],
    ["timeframe", (t) => t.timeframe, (v, t) => { t.timeframe = v; }],
    ["exit time", (t) => t.exitTime, (v, t) => { t.exitTime = v; }],
    ["entry price", (t) => t.entryPrice, (v, t) => { t.entryPrice = n(v); }],
    ["stop loss", (t) => t.stopPrice, (v, t) => { t.stopPrice = n(v); }],
    ["take profit", (t) => t.targetPrice, (v, t) => { t.targetPrice = n(v); }],
    ["exit price", (t) => t.exitPrice, (v, t) => { t.exitPrice = n(v); }],
    ["size", (t) => t.size, (v, t) => { t.size = n(v); }],
    ["p&l", (t) => t.pnl, (v, t) => { t.pnl = n(v); }],
    ["grade", (t) => t.grade, (v, t) => { t.grade = v; }],
    ["4s passed", (t) => t.fourS, (v, t) => { t.fourS = /^y/i.test(v) ? "Yes" : /^n/i.test(v) ? "No" : ""; }],
    ["tags", (t) => (t.tags || []).join("; "), (v, t) => { t.tags = v.split(";").map((s) => s.trim()).filter(Boolean); }],
    ["notes", (t) => t.notes, (v, t) => { t.notes = v; }],
    ["charts", (t, ctx) => (t.charts || []).map((c) => (ctx && ctx.chartPath ? ctx.chartPath(c) : c.id)).join(SEP),
      (v, t) => { t._chartPaths = v ? v.split(SEP.trim()).map((s) => s.trim()).filter(Boolean) : []; }],
    ["chart captions", (t) => (t.charts || []).map((c) => (c.caption || "").replace(/\|/g, "/")).join(SEP),
      (v, t) => { t._chartCaptions = v ? v.split(SEP.trim()).map((s) => s.trim()) : []; }],
    ["id", (t) => t.id, (v, t) => { t.id = v; }],
    ["created", (t) => (t.createdAt ? new Date(t.createdAt).toISOString() : ""), (v, t) => { t.createdAt = v ? Date.parse(v) || null : null; }],
    ["updated", (t) => (t.updatedAt ? new Date(t.updatedAt).toISOString() : ""), (v, t) => { t.updatedAt = v ? Date.parse(v) || 0 : 0; }],
    // Backtesting fields (added Dec 2026). Appended so older files and rows stay valid: missing columns read as empty.
    ["mode", (t) => t.mode, (v, t) => { t.mode = /^b/i.test(v) ? "Backtest" : /^d/i.test(v) ? "Demo" : /^l/i.test(v) ? "Live" : ""; }],
    ["macro trend (m15)", (t) => t.macroTrend, (v, t) => { t.macroTrend = v; }],
    ["micro trend (m1)", (t) => t.microTrend, (v, t) => { t.microTrend = v; }],
    ["range state", (t) => t.rangeState, (v, t) => { t.rangeState = v; }],
    ["range size (pts)", (t) => t.rangeSize, (v, t) => { t.rangeSize = n(v); }],
    ["stacks", (t) => (t.stacks || []).join("; "), (v, t) => { t.stacks = v.split(";").map((s) => s.trim()).filter(Boolean); t.stackCount = t.stacks.length; }],
    ["stack count", (t) => ((t.stacks || []).length ? t.stacks.length : ""), null],
    ["news nearby", (t) => t.news, (v, t) => { t.news = yn(v); }],
    ["signal candle", (t) => t.signal, (v, t) => { t.signal = v; }],
    ["sl basis", (t) => t.slBasis, (v, t) => { t.slBasis = v; }],
    ["followed plan", (t) => t.followedPlan, (v, t) => { t.followedPlan = yn(v); }],
    ["planned r", (t) => plannedR(t), null],
    ["exit reason", (t) => t.exitReason, (v, t) => { t.exitReason = v; }],
    ["mfe r", (t) => t.mfeR, (v, t) => { t.mfeR = n(v); }],
    ["mae r", (t) => t.maeR, (v, t) => { t.maeR = n(v); }],
    ["hit 1r first", (t) => t.hit1R, (v, t) => { t.hit1R = yn(v); }],
    ["minutes in trade", (t) => minutes(t), null],
    ["emotion", (t) => t.emotion, (v, t) => { t.emotion = /^[1-5]$/.test(v) ? v : ""; }],
    // Which journal the row belongs to (added Dec 2026; missing or empty = Indices).
    ["journal", (t) => (t.book === "crypto" ? "Crypto" : "Indices"), (v, t) => { if (/^c/i.test(v)) t.book = "crypto"; else delete t.book; }],
    // Tranche exits (added Dec 2026). Empty on single-exit trades; older files without these columns load as single exits.
    ["tranche plan", (t) => (window.Tranches ? Tranches.planToText(t.tranches) : ""),
      (v, t) => { t._tranchePlan = v; }],
    ["tranche exits", (t) => (window.Tranches ? Tranches.exitsToText(t.tranches) : ""),
      (v, t) => { t._trancheExits = v; }],
    // What price did at the stacked level (added Dec 2026): Hold or Break. Missing or empty = not recorded.
    ["level hold/break", (t) => t.levelAction, (v, t) => { t.levelAction = /^h/i.test(v) ? "Hold" : /^b/i.test(v) ? "Break" : ""; }],
  ];

  function journalToCSV(trades, ctx) {
    const rows = [JOURNAL_COLUMNS.map((c) => c[0])];
    trades.forEach((t) => rows.push(JOURNAL_COLUMNS.map((c) => { const v = c[1](t, ctx); return v == null ? "" : v; })));
    return "﻿" + stringify(rows);
  }

  /** Parse a journal.csv written by journalToCSV. Chart ids come from the file names. */
  function journalFromCSV(text) {
    const rows = parse(text);
    if (!rows.length) return [];
    const header = rows[0].map((h) => h.trim().toLowerCase());
    const idx = JOURNAL_COLUMNS.map((c) => header.indexOf(c[0]));
    return rows.slice(1).map((cells) => {
      const t = { tags: [], charts: [], stacks: [] };
      JOURNAL_COLUMNS.forEach((c, i) => { if (c[2] && idx[i] >= 0) c[2]((cells[idx[i]] || "").trim(), t); });
      const paths = t._chartPaths || [], caps = t._chartCaptions || [];
      t.charts = paths.map((p, i) => ({ id: p.split("/").pop().replace(/\.[a-z0-9]+$/i, ""), caption: caps[i] || "", path: p }));
      delete t._chartPaths; delete t._chartCaptions;
      const tr = window.Tranches && t._tranchePlan ? Tranches.fromText(t._tranchePlan, t._trancheExits) : null;
      if (tr) t.tranches = tr;
      delete t._tranchePlan; delete t._trancheExits;
      return t;
    }).filter((t) => t.id && t.symbol && t.date);
  }

  window.CSV = { parse, stringify, cell, journalToCSV, journalFromCSV, JOURNAL_COLUMNS };
})();
