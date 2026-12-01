/* Risk/Reward & position size calculator.
   Example of a toolkit module: it mounts into its own view and can hand levels to the journal. */
(function () {
  "use strict";
  const { esc, fmtNum, toast } = ITJ;
  const KEY = "itj.rr.v1";

  // Value of a 1-point move for 1 lot, in account currency. Broker-specific: editable and remembered.
  const DEFAULT_POINT_VALUE = { US100: 1, US30: 1, US500: 1, GER40: 1, DE40: 1, HK50: 1 };

  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }
  function savePrefs(p) {
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* storage blocked: fine */ }
  }

  const n = (v) => (v === "" || v == null || !isFinite(Number(v)) ? null : Number(v));

  function calc(i) {
    const out = { errors: [] };
    const entry = n(i.entry), stop = n(i.stop), target = n(i.target);
    if (entry == null || stop == null) { out.errors.push("Enter an entry and a stop loss."); return out; }
    const long = i.direction === "Long";
    const riskPts = long ? entry - stop : stop - entry;
    if (riskPts <= 0) { out.errors.push(long ? "For a long, the stop must be below the entry." : "For a short, the stop must be above the entry."); return out; }
    out.riskPts = riskPts;
    if (target != null) {
      const rewardPts = long ? target - entry : entry - target;
      if (rewardPts <= 0) out.errors.push(long ? "For a long, the target must be above the entry." : "For a short, the target must be below the entry.");
      else { out.rewardPts = rewardPts; out.rr = rewardPts / riskPts; out.breakevenWin = 1 / (1 + out.rr); }
    }
    const balance = n(i.balance), pct = n(i.riskPct), fixed = n(i.riskFixed), pv = n(i.pointValue), step = n(i.lotStep) || 0.01;
    out.riskAmount = i.riskMode === "fixed" ? fixed : balance != null && pct != null ? (balance * pct) / 100 : null;
    if (out.riskAmount != null && pv) {
      const raw = out.riskAmount / (riskPts * pv);
      out.lotsRaw = raw;
      out.lots = Math.floor(raw / step + 1e-9) * step;
      out.actualRisk = out.lots * riskPts * pv;
      if (out.rewardPts != null) out.rewardAmount = out.lots * out.rewardPts * pv;
      if (out.lots <= 0) out.errors.push("Risk is too small for the minimum lot step. Widen the risk or reduce the lot step.");
    }
    out.levels = [1, 1.5, 2, 3].map((r) => ({ r, price: long ? entry + riskPts * r : entry - riskPts * r }));
    out.entry = entry; out.stop = stop; out.target = target; out.long = long;
    return out;
  }

  function ladder(o) {
    if (o.riskPts == null) return "";
    const prices = [o.stop, o.entry, o.target != null && o.rewardPts ? o.target : o.levels[2].price];
    const hi = Math.max.apply(null, prices), lo = Math.min.apply(null, prices);
    const pad = (hi - lo) * 0.12 || 1;
    const H = 260, W = 300, top = 12, bot = H - 12;
    const y = (p) => top + ((hi + pad - p) / (hi - lo + 2 * pad)) * (bot - top);
    const tgt = o.target != null && o.rewardPts ? o.target : null;
    const zone = (a, b, cls) => '<rect class="' + cls + '" x="96" width="110" y="' + Math.min(y(a), y(b)).toFixed(1) + '" height="' + Math.abs(y(a) - y(b)).toFixed(1) + '"/>';
    const line = (p, label, cls) => '<line class="' + cls + '" x1="86" x2="216" y1="' + y(p).toFixed(1) + '" y2="' + y(p).toFixed(1) + '"/>' +
      '<text x="222" y="' + (y(p) + 4).toFixed(1) + '">' + esc(label) + "</text>" +
      '<text x="80" y="' + (y(p) + 4).toFixed(1) + '" text-anchor="end" class="px">' + esc(fmtNum(p, 2)) + "</text>";
    return '<svg class="ladder" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Trade levels">' +
      zone(o.entry, o.stop, "z-risk") + (tgt != null ? zone(o.entry, tgt, "z-reward") : "") +
      line(o.stop, "Stop", "l-stop") + line(o.entry, "Entry", "l-entry") + (tgt != null ? line(tgt, "Target", "l-target") : "") + "</svg>";
  }

  const STYLE = `
  .rr .seg { margin-top: 2px; }
  .rr .result-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
  .rr .metric { border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 2px; }
  .rr .metric .label { font-size: 0.75rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; font-weight: 600; }
  .rr .metric .value { font: 600 1.3rem/1.2 var(--font-mono); font-variant-numeric: tabular-nums; }
  .rr .metric .sub { font-size: 0.8rem; color: var(--muted); }
  .rr .metric.hero { background: var(--accent-soft); border-color: transparent; }
  .rr .viz { display: grid; grid-template-columns: 300px minmax(0, 1fr); gap: 16px; align-items: start; }
  .rr .ladder { width: 100%; max-width: 300px; height: auto; }
  .rr .ladder text { fill: var(--fg); font: 12px var(--font-body); }
  .rr .ladder text.px { fill: var(--muted); font: 11px var(--font-mono); }
  .rr .z-risk { fill: var(--loss-soft); }
  .rr .z-reward { fill: var(--win-soft); }
  .rr .l-stop { stroke: var(--loss); stroke-width: 2; }
  .rr .l-entry { stroke: var(--fg); stroke-width: 2; }
  .rr .l-target { stroke: var(--win); stroke-width: 2; }
  .rr table { border-collapse: collapse; width: 100%; font-size: 0.88rem; }
  .rr th, .rr td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--line); }
  .rr td.num, .rr th.num { text-align: right; font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
  .rr .errors { color: var(--loss); }
  .rr .radio-row { display: flex; gap: 14px; flex-wrap: wrap; }
  .rr .radio-row label { flex-direction: row; align-items: center; gap: 6px; color: var(--fg); }
  .rr .radio-row input { width: auto; }
  @media (max-width: 640px) { .rr .viz { grid-template-columns: 1fr; } }
  `;

  ITJ.registerTool({
    id: "risk-reward",
    label: "Risk / Reward",
    order: 10,
    mount(el) {
      const style = document.createElement("style");
      style.textContent = STYLE;
      document.head.appendChild(style);
      const p = Object.assign({ symbol: "US100", direction: "Long", balance: 10000, riskMode: "pct", riskPct: 0.5, riskFixed: 50, lotStep: 0.01, pointValues: {} }, loadPrefs());
      const symbols = (ITJ.journal && ITJ.journal.lists().symbols) || Object.keys(DEFAULT_POINT_VALUE);
      el.classList.add("rr");
      el.innerHTML = `
        <div class="tool-head">
          <div><h2>Risk / Reward</h2><p>Size the position from your risk, see the R:R and where 1R, 2R and 3R sit, then log the trade with these levels.</p></div>
        </div>
        <div class="tool-grid">
          <form class="card" id="rr-form" novalidate>
            <div class="grid g2">
              <label>Symbol<input id="rr-symbol" list="dl-symbols" value="${esc(p.symbol)}" autocomplete="off"></label>
              <div class="field"><span>Direction</span>
                <span class="seg" role="radiogroup" aria-label="Direction">
                  <input type="radio" name="rr-dir" id="rr-long" value="Long"${p.direction === "Long" ? " checked" : ""}><label for="rr-long">Long</label>
                  <input type="radio" name="rr-dir" id="rr-short" value="Short"${p.direction === "Short" ? " checked" : ""}><label for="rr-short">Short</label>
                </span>
              </div>
            </div>
            <div class="grid g3">
              <label>Entry<input id="rr-entry" type="number" step="any" inputmode="decimal" placeholder="21050"></label>
              <label>Stop loss<input id="rr-stop" type="number" step="any" inputmode="decimal" placeholder="21030"></label>
              <label>Target<input id="rr-target" type="number" step="any" inputmode="decimal" placeholder="21090"></label>
            </div>
            <div class="radio-row" role="radiogroup" aria-label="Risk mode">
              <label><input type="radio" name="rr-mode" value="pct"${p.riskMode !== "fixed" ? " checked" : ""}> Risk % of balance</label>
              <label><input type="radio" name="rr-mode" value="fixed"${p.riskMode === "fixed" ? " checked" : ""}> Fixed amount</label>
            </div>
            <div class="grid g3">
              <label>Balance<input id="rr-balance" type="number" step="any" inputmode="decimal" value="${esc(p.balance)}"></label>
              <label>Risk %<input id="rr-pct" type="number" step="any" inputmode="decimal" value="${esc(p.riskPct)}"></label>
              <label>Risk amount<input id="rr-fixed" type="number" step="any" inputmode="decimal" value="${esc(p.riskFixed)}"></label>
            </div>
            <div class="grid g2">
              <label title="Check your broker's contract specification">Value per point, 1 lot<input id="rr-pv" type="number" step="any" inputmode="decimal"></label>
              <label>Lot step<input id="rr-step" type="number" step="any" inputmode="decimal" value="${esc(p.lotStep)}"></label>
            </div>
            <p class="muted small">Point value and lot step depend on your broker's contract spec. They are remembered per symbol in this browser.</p>
            <div class="row">
              <button class="btn primary" type="button" id="rr-log">Log trade with these levels</button>
              <button class="btn ghost" type="button" id="rr-clear">Clear prices</button>
            </div>
          </form>
          <div class="card" id="rr-out" aria-live="polite"></div>
        </div>`;

      const $ = (id) => el.querySelector("#" + id);
      const pvFor = (sym) => (p.pointValues[sym] != null ? p.pointValues[sym] : DEFAULT_POINT_VALUE[sym] != null ? DEFAULT_POINT_VALUE[sym] : 1);
      $("rr-pv").value = pvFor(p.symbol);

      const read = () => ({
        symbol: $("rr-symbol").value.trim().toUpperCase(),
        direction: (el.querySelector('input[name="rr-dir"]:checked') || {}).value || "Long",
        entry: $("rr-entry").value, stop: $("rr-stop").value, target: $("rr-target").value,
        riskMode: (el.querySelector('input[name="rr-mode"]:checked') || {}).value || "pct",
        balance: $("rr-balance").value, riskPct: $("rr-pct").value, riskFixed: $("rr-fixed").value,
        pointValue: $("rr-pv").value, lotStep: $("rr-step").value,
      });

      function update() {
        const i = read();
        $("rr-pct").disabled = i.riskMode === "fixed";
        $("rr-balance").disabled = i.riskMode === "fixed";
        $("rr-fixed").disabled = i.riskMode !== "fixed";
        Object.assign(p, { symbol: i.symbol, direction: i.direction, riskMode: i.riskMode, balance: n(i.balance), riskPct: n(i.riskPct), riskFixed: n(i.riskFixed), lotStep: n(i.lotStep) || 0.01 });
        if (i.symbol && n(i.pointValue) != null) p.pointValues[i.symbol] = n(i.pointValue);
        savePrefs(p);

        const o = calc(i);
        const out = $("rr-out");
        if (o.riskPts == null) {
          out.innerHTML = '<p class="muted">Enter entry and stop loss to see position size and R:R.</p>' + (o.errors.length && (i.entry || i.stop) ? '<p class="errors small">' + esc(o.errors[0]) + "</p>" : "");
          return;
        }
        const m = (label, value, sub, hero) => '<div class="metric' + (hero ? " hero" : "") + '"><span class="label">' + esc(label) + '</span><span class="value">' + esc(value) + "</span>" + (sub ? '<span class="sub">' + esc(sub) + "</span>" : "") + "</div>";
        const dp = (o.lots != null && n(i.lotStep) != null) ? Math.max(0, (String(i.lotStep).split(".")[1] || "").length) : 2;
        out.innerHTML =
          '<div class="result-grid">' +
          m("Position size", o.lots != null ? fmtNum(o.lots, dp) + " lots" : "–", o.lotsRaw != null ? "exact " + fmtNum(o.lotsRaw, 3) : "set risk and point value", true) +
          m("R : R", o.rr != null ? "1 : " + fmtNum(o.rr, 2) : "–", o.breakevenWin != null ? "needs " + Math.round(o.breakevenWin * 100) + "% win rate to break even" : "add a target") +
          m("Risk", o.actualRisk != null ? fmtNum(o.actualRisk, 2) : o.riskAmount != null ? fmtNum(o.riskAmount, 2) : "–", fmtNum(o.riskPts, 2) + " pts to stop") +
          m("Reward", o.rewardAmount != null ? fmtNum(o.rewardAmount, 2) : "–", o.rewardPts != null ? fmtNum(o.rewardPts, 2) + " pts to target" : "") +
          "</div>" +
          (o.errors.length ? '<p class="errors small">' + o.errors.map(esc).join("<br>") + "</p>" : "") +
          '<div class="viz">' + ladder(o) +
          '<div><table><thead><tr><th>Level</th><th class="num">Price</th><th class="num">Points</th><th class="num">P&amp;L</th></tr></thead><tbody>' +
          o.levels.map((l) => "<tr><td>" + l.r + 'R</td><td class="num">' + esc(fmtNum(l.price, 2)) + '</td><td class="num">' + esc(fmtNum(o.riskPts * l.r, 2)) +
            '</td><td class="num">' + (o.actualRisk != null ? esc(fmtNum(o.actualRisk * l.r, 2)) : "–") + "</td></tr>").join("") +
          '<tr><td>Stop</td><td class="num">' + esc(fmtNum(o.stop, 2)) + '</td><td class="num">' + esc(fmtNum(-o.riskPts, 2)) + '</td><td class="num">' + (o.actualRisk != null ? esc(fmtNum(-o.actualRisk, 2)) : "–") + "</td></tr>" +
          "</tbody></table></div></div>";
      }

      el.addEventListener("input", update);
      el.addEventListener("change", (e) => {
        if (e.target.id === "rr-symbol") $("rr-pv").value = pvFor($("rr-symbol").value.trim().toUpperCase());
        update();
      });
      $("rr-clear").addEventListener("click", () => { ["rr-entry", "rr-stop", "rr-target"].forEach((id) => { $(id).value = ""; }); update(); });
      $("rr-log").addEventListener("click", () => {
        const i = read(), o = calc(i);
        if (o.riskPts == null) { toast(o.errors[0] || "Enter entry and stop first."); return; }
        ITJ.journal.openNew({
          symbol: i.symbol, direction: i.direction, entryPrice: n(i.entry), stopPrice: n(i.stop),
          targetPrice: o.rewardPts ? n(i.target) : null, size: o.lots || null,
        });
      });
      if (!symbols.includes(p.symbol)) { /* custom symbol is fine */ }
      update();
    },
  });
})();
