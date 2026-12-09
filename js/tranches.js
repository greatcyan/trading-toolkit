/* Tranche exits (scaling out): shared by the journal, CSV sync, analytics and the review export.
   A trade that scales out stores t.tranches = [{ pct, target, r }]:
     pct    share of the position closed by this tranche (all tranches add up to 100)
     target planned exit in R (TP1 at 1R, TP2 at 2R, ...)
     r      where it actually closed, in R (null while still open)
   Trades without t.tranches are single-exit trades, exactly as before. */
(function () {
  "use strict";
  const MAX = 3;
  const DEFAULT_PLAN = { enabled: true, beAfterTP1: true, tranches: [{ pct: 50, target: 1 }, { pct: 50, target: 2 }] };
  const num = (v) => (v === "" || v == null || !isFinite(Number(v)) ? null : Number(v));
  const round = (n, dp) => { const f = Math.pow(10, dp == null ? 2 : dp); return Math.round(n * f) / f; };

  function clonePlan(plan) {
    const p = plan && Array.isArray(plan.tranches) && plan.tranches.length ? plan : DEFAULT_PLAN;
    return {
      enabled: p.enabled !== false,
      beAfterTP1: p.beAfterTP1 !== false,
      tranches: p.tranches.slice(0, MAX).map((x) => ({ pct: num(x.pct) || 0, target: num(x.target) })),
    };
  }

  /** Split 100% evenly over n tranches (50/50, 34/33/33). */
  function evenSplit(n) {
    const base = Math.floor(100 / n);
    return Array.from({ length: n }, (_, i) => base + (i < 100 - base * n ? 1 : 0));
  }

  const used = (t) => Array.isArray(t && t.tranches) && t.tranches.length > 0;
  const filled = (list) => (list || []).filter((x) => num(x.r) != null);
  const pctSum = (list) => (list || []).reduce((a, x) => a + (num(x.pct) || 0), 0);

  /** Realized R from the filled tranches, weighted by their %. null when nothing is filled yet. */
  function realizedR(list) {
    const f = filled(list);
    if (!f.length) return null;
    return round(f.reduce((a, x) => a + ((num(x.pct) || 0) / 100) * num(x.r), 0));
  }
  /** Share of the position still open, in %. */
  const openPct = (list) => Math.max(0, round(pctSum(list) - pctSum(filled(list)), 1));
  /** R if every tranche reaches its target. */
  const plannedR = (list) => round((list || []).reduce((a, x) => a + ((num(x.pct) || 0) / 100) * (num(x.target) || 0), 0));
  /** Did tranche i close at (or beyond) its target? */
  const hit = (x) => num(x.r) != null && num(x.target) != null && num(x.r) >= num(x.target) - 1e-9;

  /** One-tap outcomes for a plan: stopped out, breakeven, each TP then the rest at BE (or stop), all targets. */
  function scenarios(list, beAfterTP1) {
    const n = (list || []).length;
    if (!n) return [];
    const out = [
      { id: "sl", label: "Stopped out", fills: list.map(() => -1), exitReason: "SL" },
      { id: "be", label: "Breakeven", fills: list.map(() => 0), exitReason: "BE" },
    ];
    for (let k = 1; k < n; k++) {
      const rest = beAfterTP1 ? 0 : -1;
      out.push({ id: "tp" + k, label: "TP" + k + " then " + (beAfterTP1 ? "BE" : "SL"),
        fills: list.map((x, i) => (i < k ? num(x.target) : rest)), exitReason: beAfterTP1 ? "BE" : "SL" });
    }
    out.push({ id: "all", label: n === 1 ? "Target hit" : "All targets", fills: list.map((x) => num(x.target)), exitReason: "TP" });
    out.forEach((s) => { s.r = realizedR(list.map((x, i) => ({ pct: x.pct, r: s.fills[i] }))); });
    return out;
  }

  /** Short text for a fill: "TP", "BE", "SL" or "+0.8R". */
  function fillLabel(x) {
    const r = num(x.r);
    if (r == null) return "open";
    if (hit(x)) return "TP";
    if (Math.abs(r) < 1e-9) return "BE";
    if (Math.abs(r + 1) < 1e-9) return "SL";
    return (r > 0 ? "+" : "") + round(r) + "R";
  }
  /** "TP1 50% @1R: TP · TP2 50% @2R: BE" for the review panel and report. */
  function describe(list) {
    return (list || []).map((x, i) => "TP" + (i + 1) + " " + x.pct + "% @" + (num(x.target) == null ? "?" : x.target) + "R: " + fillLabel(x)).join(" · ");
  }

  /* CSV: "tranche plan" = "50%@1R; 50%@2R", "tranche exits" = "1; 0" (empty item = still open). */
  const planToText = (list) => (list || []).map((x) => x.pct + "%@" + (num(x.target) == null ? "" : x.target) + "R").join("; ");
  const exitsToText = (list) => (filled(list).length ? list.map((x) => (num(x.r) == null ? "" : x.r)).join("; ") : "");
  function fromText(planText, exitsText) {
    const plan = String(planText || "").split(";").map((s) => s.trim()).filter(Boolean).map((s) => {
      const m = /^(-?[\d.]+)\s*%?\s*@?\s*(-?[\d.]*)\s*R?$/i.exec(s);
      return m ? { pct: num(m[1]) || 0, target: num(m[2]), r: null } : null;
    }).filter(Boolean).slice(0, MAX);
    if (!plan.length) return null;
    const ex = String(exitsText || "").split(";").map((s) => num(s.trim()));
    plan.forEach((x, i) => { x.r = ex[i] == null ? null : ex[i]; });
    return plan;
  }

  window.Tranches = { MAX, DEFAULT_PLAN, clonePlan, evenSplit, used, filled, pctSum, realizedR, openPct, plannedR, hit,
    scenarios, fillLabel, describe, planToText, exitsToText, fromText };
})();
