/* Risk / Reward: position size calculator for crypto (spot / USDT perps) and CFD / FX.
   Sizes the trade from the technical stop so a loss costs only the chosen risk, costs included.
   Settings are remembered in this browser; prices are not. */
(function () {
  "use strict";
  const { esc, fmtNum, toast } = ITJ;
  const KEY = "itj.rr.v2";

  const n = (v) => (v === "" || v == null || !isFinite(Number(v)) ? null : Number(v));
  const dpOf = (...vals) => Math.min(8, Math.max(2, ...vals.map((v) => (String(v == null ? "" : v).split(".")[1] || "").length)));
  const floorTo = (x, step) => Math.floor(x / step + 1e-9) * step;
  const stepDp = (step) => (String(step).split(".")[1] || "").length;

  const CRYPTO_SYMBOLS = ["BTCUSDT", "ETHUSDT", "SOLUSDT"];
  const RISK_CHIPS = [0.5, 1, 2, 3];
  const LEV_CRYPTO = [3, 5, 10, 20, 50];
  const LEV_CFD = [5, 10, 20, 30, 100];
  const MMR = 0.005; // maintenance margin used for the liquidation estimate (isolated)

  const INSTRUMENTS = {
    index: { label: "Index CFD (e.g. US100, DE40)", pipLabel: "Point size", unit: "pts" },
    fxQuote: { label: "Forex (xxx/USD, e.g. EUR/USD)", pipLabel: "Pip size", unit: "pips" },
    fxBase: { label: "Forex (USD/xxx, e.g. USD/JPY)", pipLabel: "Pip size", unit: "pips" },
    other: { label: "Other CFD (gold, oil, stocks)", pipLabel: "Tick size", unit: "ticks" },
  };
  const CONV = {
    same: "Price is in my account currency",
    base: "My account currency is the base (USD/xxx)",
    rate: "Other: enter a conversion rate",
  };
  // Index presets: 1 lot = 1 x index price, moves counted in points. Spread and commission are broker-specific.
  const CFD_PRESETS = {
    HK50: { inst: "index", contract: 1, pip: 1, spread: 6, commission: 0, conv: "rate", rate: 0.128 },
    DE40: { inst: "index", contract: 1, pip: 1, spread: 1, commission: 0, conv: "rate", rate: 1.08 },
    US30: { inst: "index", contract: 1, pip: 1, spread: 2, commission: 0, conv: "same", rate: 1 },
    US100: { inst: "index", contract: 1, pip: 1, spread: 1, commission: 0, conv: "same", rate: 1 },
    US500: { inst: "index", contract: 1, pip: 1, spread: 0.5, commission: 0, conv: "same", rate: 1 },
    EURUSD: { inst: "fxQuote", contract: 100000, pip: 0.0001, spread: 1, commission: 7, conv: "same", rate: 1 },
  };

  const DEFAULTS = {
    type: "cfd", direction: "Long",
    crypto: { symbol: "BTCUSDT", capital: 1000, riskPct: 1, leverage: 10, feePct: 0.05 },
    cfd: { symbol: "US100", currency: "USD", capital: 1000, riskPct: 1, leverage: 20, lotStep: 0.01, stopOut: 50 },
    specs: {},
  };

  function loadPrefs() {
    let p = {};
    try { p = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* ignore */ }
    return { type: p.type || DEFAULTS.type, direction: p.direction || DEFAULTS.direction,
      crypto: Object.assign({}, DEFAULTS.crypto, p.crypto), cfd: Object.assign({}, DEFAULTS.cfd, p.cfd), specs: Object.assign({}, p.specs) };
  }
  const savePrefs = (p) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* storage blocked */ } };
  const specFor = (p, sym) => Object.assign({ inst: "index", contract: 1, pip: 1, spread: 0, commission: 0, conv: "same", rate: 1 }, CFD_PRESETS[sym], p.specs[sym]);

  /* ---------- Math ---------- */
  function base(i) {
    const o = { errors: [], warnings: [] };
    const entry = n(i.entry), stop = n(i.stop), tp = n(i.tp), capital = n(i.capital), pct = n(i.riskPct);
    if (entry == null || stop == null) return o;
    const long = i.direction === "Long";
    const dist = long ? entry - stop : stop - entry;
    if (!(entry > 0)) { o.errors.push("Entry must be above zero."); return o; }
    if (dist <= 0) { o.errors.push(long ? "For a long, the stop must be below the entry." : "For a short, the stop must be above the entry."); return o; }
    Object.assign(o, { entry, stop, long, dist, stopPct: (dist / entry) * 100, capital, riskTarget: capital != null && pct != null ? (capital * pct) / 100 : null });
    if (tp != null) {
      const gain = long ? tp - entry : entry - tp;
      if (gain <= 0) o.errors.push(long ? "For a long, the take profit must be above the entry." : "For a short, the take profit must be below the entry.");
      else { o.tp = tp; o.gain = gain; }
    }
    return o;
  }

  function calcCrypto(i) {
    const o = base(i);
    if (o.dist == null) return o;
    const fee = (n(i.feePct) || 0) / 100, lev = n(i.leverage) || 1;
    const feeUnit = fee * (o.entry + o.stop);
    o.lev = lev;
    if (o.riskTarget == null || o.riskTarget <= 0) return o;
    o.qty = o.riskTarget / (o.dist + feeUnit);
    o.risk = o.qty * (o.dist + feeUnit);
    o.fees = o.qty * feeUnit;
    o.notional = o.qty * o.entry;
    o.margin = o.notional / lev;
    o.minLev = o.capital ? Math.max(1, o.notional / o.capital) : null;
    o.liq = o.long ? o.entry * (1 - 1 / lev + MMR) : o.entry * (1 + 1 / lev - MMR);
    if (o.gain != null) { o.profit = o.qty * (o.gain - fee * (o.entry + o.tp)); o.rr = o.profit / o.risk; }
    if (lev > 1 && (o.long ? o.liq >= o.stop : o.liq <= o.stop)) o.warnings.push("Liquidation (" + fmtNum(o.liq, dpOf(i.entry)) + ") comes before your stop. Lower the leverage or tighten the stop.");
    if (o.capital != null && o.margin > o.capital) o.warnings.push("Margin needed is more than your capital. Raise the leverage to at least " + fmtNum(Math.ceil(o.minLev * 10) / 10, 1) + "x or risk less.");
    return o;
  }

  function calcCfd(i) {
    const o = base(i);
    if (o.dist == null) return o;
    const pip = n(i.pip), contract = n(i.contract), step = n(i.lotStep) || 0.01, lev = n(i.leverage) || 1;
    if (!pip || !contract) { o.errors.push("Enter the contract size and " + INSTRUMENTS[i.inst].pipLabel.toLowerCase() + "."); return o; }
    const conv = i.conv === "base" ? 1 / o.entry : i.conv === "rate" ? n(i.rate) : 1;
    if (!conv) { o.errors.push("Enter the conversion rate (1 unit of the price currency in your account currency)."); return o; }
    const spread = n(i.spread) || 0, comm = n(i.commission) || 0;
    o.lev = lev; o.unit = INSTRUMENTS[i.inst].unit;
    o.stopPips = o.dist / pip;
    o.pipValueLot = contract * pip * conv;
    const costLot = (o.stopPips + spread) * o.pipValueLot + comm;
    if (o.riskTarget == null || o.riskTarget <= 0) return o;
    o.lotsExact = o.riskTarget / costLot;
    o.lots = Number(floorTo(o.lotsExact, step).toFixed(stepDp(step)));
    o.step = step;
    if (o.lots <= 0) { o.errors.push("Your risk is smaller than one lot step (" + step + " lot would risk " + fmtNum(costLot * step, 2) + "). Risk more or use a smaller lot step."); return o; }
    o.units = o.lots * contract;
    o.pipValue = o.lots * o.pipValueLot;
    o.costs = o.lots * (spread * o.pipValueLot + comm);
    o.risk = o.lots * costLot;
    o.notional = o.units * o.entry * conv;
    o.margin = o.notional / lev;
    o.minLev = o.capital ? Math.max(1, o.notional / o.capital) : null;
    o.marginLevelAtStop = o.capital != null ? ((o.capital - o.risk) / o.margin) * 100 : null;
    if (o.gain != null) { o.gainPips = o.gain / pip; o.profit = o.lots * ((o.gainPips - spread) * o.pipValueLot - comm); o.rr = o.profit / o.risk; }
    const stopOut = n(i.stopOut);
    if (stopOut != null && o.marginLevelAtStop != null && o.marginLevelAtStop <= stopOut) o.warnings.push("Margin level at your stop (" + fmtNum(o.marginLevelAtStop, 0) + "%) is at or below the stop-out level. The broker could close you out first.");
    if (o.capital != null && o.margin > o.capital) o.warnings.push("Margin needed is more than your capital.");
    return o;
  }

  /* ---------- View ---------- */
  const STYLE = `
  .rr2 { display: flex; flex-direction: column; gap: 16px; }
  .rr2 .rr-layout { display: grid; grid-template-columns: minmax(0, 520px) minmax(0, 1fr) minmax(240px, 320px); gap: 16px; align-items: start; }
  @media (max-width: 1280px) { .rr2 .rr-layout { grid-template-columns: minmax(0, 480px) minmax(0, 1fr); } .rr2 .rr-check { grid-column: 1 / -1; } }
  @media (max-width: 860px) { .rr2 .rr-layout { grid-template-columns: 1fr; } }
  .rr2 .card { gap: 12px; }
  .rr2 .rr-toggles { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .rr2 .rr-toggles .seg { width: 100%; display: grid; grid-template-columns: 1fr 1fr; }
  .rr2 .rr-toggles .seg label { text-align: center; padding: 9px 10px; font-weight: 600; }
  .rr2 .seg input#rr-long:checked + label { background: var(--win); color: var(--win-fg, #fff); }
  .rr2 .seg input#rr-short:checked + label { background: var(--loss); color: #fff; }
  .rr2 .rr-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 16px; align-items: start; }
  .rr2 .rr-col { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
  @media (max-width: 520px) { .rr2 .rr-cols { grid-template-columns: 1fr; } }
  .rr2 .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .rr2 .pair:has(> [hidden]) { grid-template-columns: 1fr; }
  .rr2 label { min-width: 0; }
  .rr2 .inwrap { position: relative; display: block; }
  .rr2 .inwrap input { width: 100%; padding-right: 46px; }
  .rr2 .inwrap .suf { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); font-size: 0.75rem; color: var(--muted); pointer-events: none; }
  .rr2 .chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .rr2 .hint { font-size: 0.78rem; color: var(--muted); margin: 0; }
  .rr2 .rr-actions { display: flex; gap: 8px; flex-wrap: wrap; }
  .rr2 select { width: 100%; }
  .rr2 .rr-badge { display: inline-block; width: fit-content; padding: 4px 12px; border-radius: 999px; font-weight: 700; font-size: 0.85rem; background: var(--win-soft); color: var(--win); }
  .rr2 .rr-badge.short { background: var(--loss-soft); color: var(--loss); }
  .rr2 .rr-hero-label { color: var(--muted); font-size: 0.88rem; margin: 2px 0 0; }
  .rr2 .rr-hero { font: 800 clamp(1.9rem, 4vw, 2.7rem)/1.1 var(--font-display); letter-spacing: -0.01em; margin: 0; }
  .rr2 .rr-hero-sub { color: var(--muted); margin: 0; font-size: 0.95rem; }
  .rr2 .rr-metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border-top: 1px solid var(--line); }
  @media (max-width: 640px) { .rr2 .rr-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .rr2 .rr-m { padding: 12px 12px 12px 0; border-bottom: 1px solid var(--line); display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .rr2 .rr-m + .rr-m { padding-left: 12px; border-left: 1px solid var(--line); }
  .rr2 .rr-m:nth-child(4n+1) { border-left: 0; padding-left: 0; }
  @media (max-width: 640px) { .rr2 .rr-m:nth-child(2n+1) { border-left: 0; padding-left: 0; } .rr2 .rr-m:nth-child(2n) { border-left: 1px solid var(--line); padding-left: 12px; } }
  .rr2 .rr-m .l { font-size: 0.78rem; color: var(--muted); }
  .rr2 .rr-m .v { font: 700 1.12rem/1.2 var(--font-body); white-space: nowrap; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .rr2 .rr-m .s { font-size: 0.76rem; color: var(--muted); }
  .rr2 .pos { color: var(--win); } .rr2 .neg { color: var(--loss); }
  .rr2 .rr-bar { position: relative; height: 92px; margin: 4px 8px 0; }
  .rr2 .rr-bar .track { position: absolute; left: 0; right: 0; top: 44px; height: 6px; border-radius: 3px; background: var(--surface-2); }
  .rr2 .rr-bar .seg-risk, .rr2 .rr-bar .seg-rew { position: absolute; top: 44px; height: 6px; }
  .rr2 .rr-bar .seg-risk { background: var(--loss); } .rr2 .rr-bar .seg-rew { background: var(--win); }
  .rr2 .rr-bar .tick { position: absolute; top: 34px; width: 2px; height: 26px; margin-left: -1px; background: var(--fg); }
  .rr2 .rr-bar .tick.sl { background: var(--loss); } .rr2 .rr-bar .tick.tp { background: var(--win); } .rr2 .rr-bar .tick.liq { background: var(--muted); }
  .rr2 .rr-bar .lab { position: absolute; transform: translateX(-50%); text-align: center; font-size: 0.74rem; line-height: 1.2; white-space: nowrap; }
  .rr2 .rr-bar .lab b { display: block; font-size: 0.78rem; }
  .rr2 .rr-bar .lab.up { top: 0; } .rr2 .rr-bar .lab.down { top: 62px; }
  .rr2 .rr-bar .lab.sl { color: var(--loss); } .rr2 .rr-bar .lab.tp { color: var(--win); } .rr2 .rr-bar .lab.liq { color: var(--muted); }
  .rr2 .rr-note { margin: 0; padding: 10px 14px; border-radius: 8px; border-left: 3px solid var(--loss); background: var(--loss-soft); font-size: 0.88rem; }
  .rr2 .rr-note.warn { border-left-color: var(--warn-fg); background: var(--warn-bg); color: var(--warn-fg); }
  .rr2 .rr-empty { color: var(--muted); margin: 0; }
  .rr2 .rr-check h3 { margin: 0; font-size: 1rem; }
  .rr2 .rr-check ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .rr2 .rr-check label { display: flex; flex-direction: row; gap: 10px; align-items: flex-start; color: var(--fg); font-size: 0.9rem; font-weight: 400; line-height: 1.35; padding: 4px 0; cursor: pointer; }
  .rr2 .rr-check input { width: 17px; height: 17px; flex: none; margin: 1px 0 0; accent-color: var(--win); }
  .rr2 .rr-check .ready { font-size: 0.82rem; color: var(--muted); margin: 0; }
  .rr2 .rr-check .ready.ok { color: var(--win); font-weight: 600; }
  .rr2 details.rr-how summary { cursor: pointer; font-weight: 600; }
  .rr2 details.rr-how ul { margin: 8px 0 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; font-size: 0.9rem; color: var(--muted); max-width: 900px; }
  .rr2 [hidden] { display: none !important; }
  `;

  const field = (label, id, attrs, suffix) =>
    '<label>' + label + '<span class="inwrap"><input id="' + id + '" type="number" step="any" inputmode="decimal"' + (attrs || "") + ">" +
    (suffix ? '<span class="suf" data-suf="' + id + '">' + esc(suffix) + "</span>" : "") + "</span></label>";

  function formHtml() {
    return `
      <form class="card rr-form" id="rr-form" novalidate>
        <div class="rr-toggles">
          <span class="seg" role="radiogroup" aria-label="Market">
            <input type="radio" name="rr-type" id="rr-t-crypto" value="crypto"><label for="rr-t-crypto">Crypto</label>
            <input type="radio" name="rr-type" id="rr-t-cfd" value="cfd"><label for="rr-t-cfd">CFD / FX</label>
          </span>
          <span class="seg" role="radiogroup" aria-label="Direction">
            <input type="radio" name="rr-dir" id="rr-long" value="Long"><label for="rr-long">Long ▲</label>
            <input type="radio" name="rr-dir" id="rr-short" value="Short"><label for="rr-short">Short ▼</label>
          </span>
        </div>
        <div class="chips" id="rr-presets" role="group" aria-label="Symbol presets"></div>
        <div class="rr-cols">
          <div class="rr-col">
            <div class="pair">
              <label>Symbol<input id="rr-symbol" autocomplete="off"></label>
              <label class="cfd-only">Account currency<input id="rr-ccy" autocomplete="off" maxlength="6"></label>
            </div>
            <label class="cfd-only">Instrument type<select id="rr-inst">${Object.entries(INSTRUMENTS).map(([k, v]) => '<option value="' + k + '">' + esc(v.label) + "</option>").join("")}</select></label>
            ${field("Capital", "rr-capital", "", "USD")}
            ${field("Risk per trade", "rr-risk", "", "%")}
            <div class="chips" id="rr-risk-chips">${RISK_CHIPS.map((r) => '<button type="button" class="chip-btn" data-risk="' + r + '">' + r + "%</button>").join("")}</div>
            <div class="pair">${field("Entry price", "rr-entry")}${field("Stop loss", "rr-stop")}</div>
            ${field("Leverage", "rr-lev", "", "×")}
            <div class="chips" id="rr-lev-chips"></div>
            <p class="hint" id="rr-lev-hint"></p>
          </div>
          <div class="rr-col">
            ${field('Take profit <span class="muted">(optional)</span>', "rr-tp")}
            <div class="crypto-only">${field("Fee per side", "rr-fee", "", "%")}<p class="hint">Typical taker fee ≈ 0.05%.</p></div>
            <div class="pair cfd-only">${field("Contract size / lot", "rr-contract")}${field('<span id="rr-pip-label">Pip size</span>', "rr-pip")}</div>
            <div class="pair cfd-only">${field("Spread", "rr-spread", "", "pips")}${field("Commission / lot", "rr-comm", "", "USD")}</div>
            <div class="pair cfd-only">${field("Lot step", "rr-step", "", "lot")}${field("Stop-out level", "rr-stopout", "", "%")}</div>
            <label class="cfd-only">Price currency vs account currency<select id="rr-conv">${Object.entries(CONV).map(([k, v]) => '<option value="' + k + '">' + esc(v) + "</option>").join("")}</select></label>
            <div class="cfd-only" id="rr-rate-wrap">${field("Conversion rate", "rr-rate")}</div>
            <p class="hint cfd-only" id="rr-conv-hint"></p>
            <p class="hint cfd-only">Commission is per lot, round trip. Check contract size, pip size and stop-out in your broker's contract specs.</p>
          </div>
        </div>
        <div class="rr-actions">
          <button type="button" class="btn ghost" data-act="clear">Clear</button>
          <button type="button" class="btn ghost" data-act="sample-long">Sample long</button>
          <button type="button" class="btn ghost" data-act="sample-short">Sample short</button>
        </div>
      </form>`;
  }

  const CHECKS = [
    "This trade matches my plan and setup. It is not FOMO.",
    "I am not trying to win back the last loss (no revenge trading).",
    "My stop is placed at the technical level, and I will not move it further away.",
    "__accept__",
    "I am calm, rested and not trading out of boredom.",
  ];

  ITJ.registerTool({
    id: "risk-reward",
    label: "Risk / Reward",
    order: 10,
    mount(el) {
      const style = document.createElement("style");
      style.textContent = STYLE;
      document.head.appendChild(style);
      const p = loadPrefs();
      el.classList.add("rr2");
      el.innerHTML =
        '<div class="tool-head"><div><h2>Position size calculator</h2><p>Size every trade from your technical stop loss so a loss costs only the risk you chose, costs included. For crypto (spot and USDT perps) and CFD / FX, including the index CFDs.</p></div></div>' +
        '<div class="rr-layout">' + formHtml() +
        '<section class="card rr-out" id="rr-out" aria-live="polite"></section>' +
        '<aside class="card rr-check"><h3>Before you click buy or sell</h3><ul id="rr-checks"></ul><p class="ready" id="rr-ready"></p>' +
        '<div class="rr-actions"><button type="button" class="btn ghost" data-act="copy">Copy trade summary</button>' +
        '<button type="button" class="btn primary" data-act="log">Log trade in journal</button></div></aside></div>' +
        '<details class="card rr-how"><summary>How it calculates</summary><ul>' +
        "<li><b>Risk amount</b> = capital × risk %. The position is sized so that hitting the stop loses about that amount, costs included.</li>" +
        "<li><b>Crypto:</b> size (coins) = risk ÷ (stop distance + fee × (entry + stop)). Position value = size × entry. Margin = position value ÷ leverage. Profit at TP is net of entry and exit fees.</li>" +
        "<li><b>Est. liquidation</b> (crypto, isolated) ≈ entry × (1 − 1/leverage + 0.5%) for longs, entry × (1 + 1/leverage − 0.5%) for shorts. Exchanges differ, so treat it as a guide.</li>" +
        "<li><b>CFD / FX:</b> value of one pip (or point) per lot = contract size × pip size × conversion to your account currency. Lots = risk ÷ ((stop in pips + spread) × pip value + commission), rounded down to the lot step.</li>" +
        "<li><b>Margin</b> = lots × contract size × entry (in account currency) ÷ leverage. <b>Margin level at stop</b> = (capital − loss at stop) ÷ margin. If that is near the broker's stop-out level, you can be closed out before your stop.</li>" +
        "<li><b>Min leverage needed</b> = position value ÷ capital: the lowest leverage that lets your capital open the full size.</li>" +
        "<li>Not included: swap / financing for positions held overnight, slippage and funding rates. For planning only, not financial advice.</li>" +
        "</ul></details>";

      const $ = (id) => el.querySelector("#" + id);
      const checks = new Set();
      const mode = () => p[p.type];

      function fillForm() {
        const m = mode(), cfd = p.type === "cfd";
        $("rr-t-" + p.type).checked = true;
        $(p.direction === "Short" ? "rr-short" : "rr-long").checked = true;
        el.querySelectorAll(".cfd-only").forEach((x) => { x.hidden = !cfd; });
        el.querySelectorAll(".crypto-only").forEach((x) => { x.hidden = cfd; });
        $("rr-symbol").value = m.symbol || "";
        $("rr-capital").value = m.capital == null ? "" : m.capital;
        $("rr-risk").value = m.riskPct == null ? "" : m.riskPct;
        $("rr-lev").value = m.leverage == null ? "" : m.leverage;
        if (cfd) {
          $("rr-ccy").value = m.currency || "USD";
          $("rr-step").value = m.lotStep;
          $("rr-stopout").value = m.stopOut == null ? "" : m.stopOut;
          fillSpec(m.symbol);
        } else $("rr-fee").value = m.feePct == null ? "" : m.feePct;
        const presets = cfd ? Object.keys(CFD_PRESETS) : CRYPTO_SYMBOLS;
        $("rr-presets").innerHTML = presets.map((s) => '<button type="button" class="chip-btn" data-sym="' + esc(s) + '">' + esc(s) + "</button>").join("");
        $("rr-lev-chips").innerHTML = (cfd ? LEV_CFD : LEV_CRYPTO).map((v) => '<button type="button" class="chip-btn" data-lev="' + v + '">' + (cfd ? "1:" + v : v + "×") + "</button>").join("");
        $("rr-lev-hint").textContent = cfd ? "1:30 is typical for FX majors and 1:20 for indices at retail brokers. Limits vary by regulator." : "Leverage changes the margin, not the risk. Risk is set by the stop.";
        $("rr-entry").placeholder = cfd ? "21050" : "100";
        $("rr-stop").placeholder = cfd ? "21030" : "97";
        $("rr-tp").placeholder = cfd ? "21090" : "109";
      }

      function fillSpec(sym) {
        const s = specFor(p, sym);
        $("rr-inst").value = s.inst; $("rr-contract").value = s.contract; $("rr-pip").value = s.pip;
        $("rr-spread").value = s.spread; $("rr-comm").value = s.commission; $("rr-conv").value = s.conv; $("rr-rate").value = s.rate;
      }

      const read = () => {
        const cfd = p.type === "cfd";
        return {
          type: p.type, direction: (el.querySelector('input[name="rr-dir"]:checked') || {}).value || "Long",
          symbol: $("rr-symbol").value.trim().toUpperCase(), currency: cfd ? ($("rr-ccy").value.trim().toUpperCase() || "USD") : "USDT",
          capital: $("rr-capital").value, riskPct: $("rr-risk").value, entry: $("rr-entry").value, stop: $("rr-stop").value, tp: $("rr-tp").value,
          leverage: $("rr-lev").value, feePct: $("rr-fee").value,
          inst: $("rr-inst").value, contract: $("rr-contract").value, pip: $("rr-pip").value, spread: $("rr-spread").value, commission: $("rr-comm").value,
          lotStep: $("rr-step").value, stopOut: $("rr-stopout").value, conv: $("rr-conv").value, rate: $("rr-rate").value,
        };
      };

      function remember(i) {
        p.direction = i.direction;
        const m = mode();
        Object.assign(m, { symbol: i.symbol, capital: n(i.capital), riskPct: n(i.riskPct), leverage: n(i.leverage) });
        if (i.type === "crypto") m.feePct = n(i.feePct);
        else {
          Object.assign(m, { currency: i.currency, lotStep: n(i.lotStep) || 0.01, stopOut: n(i.stopOut) });
          if (i.symbol) p.specs[i.symbol] = { inst: i.inst, contract: n(i.contract), pip: n(i.pip), spread: n(i.spread) || 0, commission: n(i.commission) || 0, conv: i.conv, rate: n(i.rate) };
        }
        savePrefs(p);
      }

      let last = null;
      function update() {
        const i = read(), cfd = i.type === "cfd";
        remember(i);
        const ccy = i.currency;
        el.querySelectorAll('[data-suf="rr-capital"],[data-suf="rr-comm"]').forEach((x) => { x.textContent = ccy; });
        if (cfd) {
          const inst = INSTRUMENTS[i.inst] || INSTRUMENTS.index;
          $("rr-pip-label").textContent = inst.pipLabel;
          el.querySelector('[data-suf="rr-spread"]').textContent = inst.unit;
          $("rr-rate-wrap").hidden = i.conv !== "rate";
          $("rr-conv-hint").textContent = i.conv === "same" ? "1 unit of the price currency = 1 " + ccy + "." :
            i.conv === "base" ? "Pip value is converted with the entry price (e.g. USD/JPY on a USD account)." :
            "Enter how much 1 unit of the price currency is worth in " + ccy + " (e.g. DE40 in EUR on a USD account: EUR/USD ≈ 1.08).";
        }
        el.querySelectorAll("[data-sym]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sym === i.symbol)));
        el.querySelectorAll("[data-risk]").forEach((b) => b.setAttribute("aria-pressed", String(n(b.dataset.risk) === n(i.riskPct))));
        el.querySelectorAll("[data-lev]").forEach((b) => b.setAttribute("aria-pressed", String(n(b.dataset.lev) === n(i.leverage))));

        const o = cfd ? calcCfd(i) : calcCrypto(i);
        last = { i, o };
        renderOut(i, o);
        renderChecks(i, o);
      }

      function renderOut(i, o) {
        const out = $("rr-out"), cfd = i.type === "cfd", ccy = i.currency, pdp = dpOf(i.entry, i.stop, i.tp);
        const money = (v) => fmtNum(v, 2) + " " + ccy;
        const ofCap = (v) => (o.capital ? fmtNum((v / o.capital) * 100, 2) + "% of capital" : "");
        const badge = '<span class="rr-badge' + (i.direction === "Short" ? " short" : "") + '">' + esc(i.direction) + (i.symbol ? " · " + esc(i.symbol) : "") + "</span>";
        if (o.dist == null || o.risk == null) {
          out.innerHTML = badge + '<p class="rr-empty">' + (o.errors[0] ? esc(o.errors[0]) : o.dist == null ? "Enter your capital, risk, entry and stop loss to size the trade." : "Enter your capital and risk % to size the trade.") + "</p>";
          return;
        }
        const m = (l, v, s, cls) => '<div class="rr-m"><span class="l">' + esc(l) + '</span><span class="v ' + (cls || "") + '">' + esc(v) + '</span><span class="s">' + esc(s || "") + "</span></div>";
        const lev = cfd ? "1:" + fmtNum(o.lev, 0) : fmtNum(o.lev, 0) + "× leverage";
        let sub, metrics;
        if (cfd) {
          const ldp = stepDp(o.step);
          sub = "Trade " + fmtNum(o.lots, ldp) + " lots (" + fmtNum(o.units, o.units < 10 ? 2 : 0) + " units) · controls a " + money(o.notional) + " position" + (o.capital ? " · " + fmtNum((o.margin / o.capital) * 100, 1) + "% of capital" : "");
          metrics = [
            m("Lot size", fmtNum(o.lots, ldp) + " lots", fmtNum(o.units, o.units < 10 ? 2 : 0) + " units · " + lev),
            m("Risk if stopped", money(o.risk), ofCap(o.risk), "neg"),
            m("Stop distance", fmtNum(o.stopPips, 1) + " " + o.unit, fmtNum(o.stopPct, 2) + "% from entry"),
            m("Value per " + o.unit.replace(/s$/, ""), money(o.pipValue), fmtNum(o.pipValueLot, 2) + " " + ccy + " per lot"),
            m("Reward : risk", o.rr != null ? "1 : " + fmtNum(o.rr, 2) : "–", o.rr != null ? "net of spread & commission" : "add a take profit", o.rr != null ? "pos" : ""),
            m("Profit at TP", o.profit != null ? money(o.profit) : "–", o.profit != null ? ofCap(o.profit) : "", o.profit != null ? "pos" : ""),
            m("Margin level at stop", o.marginLevelAtStop != null ? fmtNum(o.marginLevelAtStop, 0) + "%" : "–", n(i.stopOut) != null ? "stop-out at " + fmtNum(n(i.stopOut), 0) + "%" : "", o.warnings.length ? "neg" : ""),
            m("Spread + commission", money(o.costs), "round trip"),
          ];
        } else {
          const qdp = o.qty >= 100 ? 2 : o.qty >= 1 ? 3 : 4;
          sub = (o.capital ? fmtNum((o.margin / o.capital) * 100, 1) + "% of capital · " : "") + "controls a " + money(o.notional) + " position (" + fmtNum(o.qty, qdp) + " coins at " + fmtNum(o.entry, pdp) + ")";
          metrics = [
            m("Position size", money(o.notional), fmtNum(o.qty, qdp) + " units · " + lev),
            m("Risk if stopped", money(o.risk), ofCap(o.risk), "neg"),
            m("Stop distance", fmtNum(o.stopPct, 2) + "%", fmtNum(o.dist, pdp) + " per unit"),
            m("Min leverage needed", o.minLev != null ? fmtNum(o.minLev, 1) + "×" : "–", "to open full size"),
            m("Reward : risk", o.rr != null ? "1 : " + fmtNum(o.rr, 2) : "–", o.rr != null ? "net of fees" : "add a take profit", o.rr != null ? "pos" : ""),
            m("Profit at TP", o.profit != null ? money(o.profit) : "–", o.profit != null ? ofCap(o.profit) : "", o.profit != null ? "pos" : ""),
            m("Est. liquidation", o.lev > 1 ? fmtNum(o.liq, pdp) : "none", o.lev > 1 ? "isolated, approx." : "no leverage", o.warnings.some((w) => w.startsWith("Liq")) ? "neg" : ""),
            m("Fees (round trip)", money(o.fees), "if stopped out"),
          ];
        }
        out.innerHTML = badge +
          '<p class="rr-hero-label">Margin required · your money to open</p>' +
          '<p class="rr-hero">' + esc(money(o.margin)) + "</p>" +
          '<p class="rr-hero-sub">' + esc(sub) + "</p>" +
          '<div class="rr-metrics">' + metrics.join("") + "</div>" +
          priceBar(o, pdp, !cfd) +
          o.errors.map((e) => '<p class="rr-note">' + esc(e) + "</p>").join("") +
          o.warnings.map((w) => '<p class="rr-note">' + esc(w) + "</p>").join("") +
          (cfd ? '<p class="rr-note warn">Holding overnight adds swap (financing), which isn\'t included.</p>' : '<p class="rr-note warn">Perpetual funding payments aren\'t included.</p>');
      }

      function priceBar(o, pdp, showLiq) {
        const pts = [{ k: "sl", label: "SL", v: o.stop }, { k: "en", label: "Entry", v: o.entry }];
        if (o.tp != null) pts.push({ k: "tp", label: "TP", v: o.tp });
        if (showLiq && o.lev > 1) pts.push({ k: "liq", label: "Liq", v: o.liq });
        const vals = pts.map((x) => x.v), lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
        const pad = (hi - lo) * 0.04 || 1;
        const x = (v) => (((v - (lo - pad)) / (hi - lo + 2 * pad)) * 100).toFixed(2) + "%";
        const span = (a, b, cls) => '<span class="' + cls + '" style="left:' + x(Math.min(a, b)) + ";width:calc(" + x(Math.max(a, b)) + " - " + x(Math.min(a, b)) + ')"></span>';
        let h = '<div class="rr-bar" aria-hidden="true"><span class="track"></span>' + span(o.stop, o.entry, "seg-risk") + (o.tp != null ? span(o.entry, o.tp, "seg-rew") : "");
        pts.forEach((p2) => {
          const up = p2.k !== "en" && p2.k !== "liq" ? p2.k === "sl" || p2.k === "tp" : false;
          h += '<span class="tick ' + p2.k + '" style="left:' + x(p2.v) + '"></span>' +
            '<span class="lab ' + p2.k + " " + (p2.k === "en" ? "down" : up ? "up" : "up") + '" style="left:' + x(p2.v) + '"><b>' + p2.label + "</b>" + esc(fmtNum(p2.v, pdp)) + "</span>";
        });
        return h + "</div>";
      }

      function renderChecks(i, o) {
        const lose = o.risk != null ? fmtNum(o.risk, 2) + " " + i.currency : "my planned risk";
        $("rr-checks").innerHTML = CHECKS.map((c, k) => '<li><label><input type="checkbox" data-check="' + k + '"' + (checks.has(k) ? " checked" : "") + "><span>" +
          esc(c === "__accept__" ? "I accept losing " + lose + " if I am wrong." : c) + "</span></label></li>").join("");
        updateReady();
      }

      function updateReady() {
        const ok = checks.size === CHECKS.length;
        $("rr-ready").textContent = ok ? "All clear. Execute the plan." : CHECKS.length - checks.size + " of " + CHECKS.length + " left to tick";
        $("rr-ready").classList.toggle("ok", ok);
      }

      function summary() {
        const { i, o } = last || {};
        if (!o || o.risk == null) return "";
        const ccy = i.currency, pdp = dpOf(i.entry, i.stop, i.tp), cfd = i.type === "cfd";
        const lines = [
          (i.symbol || "Trade") + " " + i.direction.toUpperCase() + (cfd ? " (CFD)" : " (crypto)"),
          "Entry " + fmtNum(o.entry, pdp) + " · SL " + fmtNum(o.stop, pdp) + (o.tp != null ? " · TP " + fmtNum(o.tp, pdp) : ""),
          cfd ? "Size " + fmtNum(o.lots, stepDp(o.step)) + " lots (" + fmtNum(o.units, o.units < 10 ? 2 : 0) + " units)" : "Size " + fmtNum(o.qty, 4) + " coins (" + fmtNum(o.notional, 2) + " " + ccy + ")",
          "Leverage " + (cfd ? "1:" : "") + fmtNum(o.lev, 0) + (cfd ? "" : "x") + " · Margin " + fmtNum(o.margin, 2) + " " + ccy,
          "Risk " + fmtNum(o.risk, 2) + " " + ccy + " (" + fmtNum(n(i.riskPct), 2) + "% of " + fmtNum(o.capital, 2) + ")",
        ];
        if (o.rr != null) lines.push("R:R 1:" + fmtNum(o.rr, 2) + " net · Profit at TP " + fmtNum(o.profit, 2) + " " + ccy);
        if (!cfd && o.lev > 1) lines.push("Est. liquidation " + fmtNum(o.liq, pdp));
        lines.push("Checklist " + checks.size + "/" + CHECKS.length);
        return lines.join("\n");
      }

      function sample(dir) {
        p.direction = dir;
        const cfd = p.type === "cfd";
        if (cfd) {
          p.cfd.symbol = "US100";
          fillForm();
          $("rr-capital").value = 1000; $("rr-risk").value = 1; $("rr-lev").value = 20;
          if (dir === "Long") { $("rr-entry").value = 21050; $("rr-stop").value = 21030; $("rr-tp").value = 21110; }
          else { $("rr-entry").value = 21050; $("rr-stop").value = 21070; $("rr-tp").value = 20990; }
        } else {
          fillForm();
          $("rr-capital").value = 1000; $("rr-risk").value = 1; $("rr-lev").value = 10; $("rr-fee").value = 0.05;
          if (dir === "Long") { $("rr-entry").value = 100; $("rr-stop").value = 97; $("rr-tp").value = 109; }
          else { $("rr-entry").value = 100; $("rr-stop").value = 103; $("rr-tp").value = 91; }
        }
        update();
      }

      el.addEventListener("input", (e) => {
        if (e.target.name === "rr-type" || e.target.dataset.check != null) return;
        update();
      });
      el.addEventListener("change", (e) => {
        if (e.target.name === "rr-type") {
          remember(read());
          p.type = e.target.value;
          ["rr-entry", "rr-stop", "rr-tp"].forEach((id) => { $(id).value = ""; });
          fillForm(); update(); return;
        }
        if (e.target.dataset.check != null) {
          const k = Number(e.target.dataset.check);
          if (e.target.checked) checks.add(k); else checks.delete(k);
          updateReady(); return;
        }
        if (e.target.id === "rr-symbol" && p.type === "cfd") fillSpec(e.target.value.trim().toUpperCase());
        if (e.target.id === "rr-inst") {
          const fx = e.target.value === "fxQuote" || e.target.value === "fxBase";
          if (fx && n($("rr-contract").value) === 1) { $("rr-contract").value = 100000; $("rr-pip").value = e.target.value === "fxBase" ? 0.01 : 0.0001; }
          if (e.target.value === "fxBase") $("rr-conv").value = "base";
        }
        update();
      });
      el.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        if (b.dataset.sym) {
          $("rr-symbol").value = b.dataset.sym;
          if (p.type === "cfd") fillSpec(b.dataset.sym);
          update();
        } else if (b.dataset.risk) { $("rr-risk").value = b.dataset.risk; update(); }
        else if (b.dataset.lev) { $("rr-lev").value = b.dataset.lev; update(); }
        else if (b.dataset.act === "clear") {
          ["rr-entry", "rr-stop", "rr-tp"].forEach((id) => { $(id).value = ""; });
          checks.clear(); update();
        } else if (b.dataset.act === "sample-long") sample("Long");
        else if (b.dataset.act === "sample-short") sample("Short");
        else if (b.dataset.act === "copy") {
          const text = summary();
          if (!text) { toast("Enter a trade first."); return; }
          (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast("Trade summary copied"), () => {
            const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select();
            try { document.execCommand("copy"); toast("Trade summary copied"); } catch (err) { toast("Couldn't copy. Select the numbers manually."); }
            ta.remove();
          });
        } else if (b.dataset.act === "log") {
          const { i, o } = last || {};
          if (!o || o.dist == null) { toast(o && o.errors[0] ? o.errors[0] : "Enter entry and stop first."); return; }
          const crypto = i.type === "crypto";
          ITJ.journal.openNew({
            // Crypto trades go to the Crypto Journal, named by coin (BTC-USDT-SWAP -> BTC).
            symbol: crypto && i.symbol ? i.symbol.replace(/[-_/]?USDT?(-SWAP)?$/i, "") || i.symbol : i.symbol, direction: i.direction, entryPrice: o.entry, stopPrice: o.stop, targetPrice: o.tp != null ? o.tp : null,
            size: i.type === "cfd" ? o.lots || null : o.qty != null ? Math.round(o.qty * 10000) / 10000 : null,
          }, crypto ? "crypto" : "indices");
        }
      });

      fillForm();
      update();
    },
  });
})();
