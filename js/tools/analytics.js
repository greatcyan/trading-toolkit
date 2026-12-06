/* Analytics: performance breakdowns computed from the journal's trades (R-based). */
(function () {
  "use strict";
  const { esc, fmtR, fmtNum } = ITJ;
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  const DIMENSIONS = [
    { id: "symbol", label: "Symbol", key: (t) => t.symbol },
    { id: "setup", label: "Trade idea", key: (t) => t.setup },
    { id: "direction", label: "Direction", key: (t) => t.direction },
    { id: "weekday", label: "Weekday", key: (t) => (t.date ? DAYS[dateOf(t).getDay()] : ""), order: (k) => DAYS.indexOf(k) },
    { id: "hour", label: "Entry hour", key: (t) => (t.entryTime ? t.entryTime.slice(0, 2) + ":00" : ""), order: (k) => k },
    { id: "session", label: "Session", key: (t) => t.session },
    { id: "grade", label: "Grade", key: (t) => t.grade, order: (k) => k },
    { id: "fourS", label: "4S passed", key: (t) => (t.fourS === "Yes" ? "Passed" : t.fourS === "No" ? "Not passed" : ""), order: (k) => ["Passed", "Not passed", "(not set)"].indexOf(k) },
    { id: "entryApproach", label: "Entry approach", key: (t) => t.entryApproach },
    { id: "entryType", label: "Entry type", key: (t) => t.entryType },
  ];

  const state = { period: "all", symbol: "", dim: "symbol" };

  function dateOf(t) { const [y, m, d] = t.date.split("-").map(Number); return new Date(y, m - 1, d); }
  const sortKey = (t) => (t.date || "") + " " + (t.entryTime || "99:99") + " " + String(t.tradeNo || 0).padStart(3, "0");
  const cls = (v) => (v > 0.0001 ? "pos" : v < -0.0001 ? "neg" : "");

  function summarize(list) {
    let wins = 0, losses = 0, be = 0, net = 0, gw = 0, gl = 0;
    list.forEach((x) => {
      net += x.r;
      if (x.r > 0.05) { wins++; gw += x.r; } else if (x.r < -0.05) { losses++; gl += -x.r; } else be++;
    });
    return {
      n: list.length, wins, losses, be, net,
      winRate: wins + losses ? wins / (wins + losses) : null,
      avg: list.length ? net / list.length : null,
      avgWin: wins ? gw / wins : null, avgLoss: losses ? -gl / losses : null,
      pf: gl > 0 ? gw / gl : gw > 0 ? Infinity : null,
    };
  }

  function dataset() {
    const J = ITJ.journal;
    const now = new Date();
    let from = "";
    if (state.period === "30d" || state.period === "90d") {
      const d = new Date(now); d.setDate(d.getDate() - (state.period === "30d" ? 30 : 90));
      from = d.toISOString().slice(0, 10);
    } else if (state.period === "ytd") from = now.getFullYear() + "-01-01";
    return J.trades()
      .filter((t) => t.date && (!from || t.date >= from) && (!state.symbol || t.symbol === state.symbol))
      .map((t) => ({ t, r: J.rOf(t) }))
      .filter((x) => x.r != null)
      .sort((a, b) => (sortKey(a.t) < sortKey(b.t) ? -1 : 1));
  }

  /* ---------- Charts (SVG, sized to container) ---------- */
  function niceStep(raw) {
    const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const n = raw / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
  }
  function yTicks(min, max, y, x0, x1, unit) {
    const step = niceStep((max - min) / 4 || 1);
    let out = "";
    for (let k = Math.ceil(min / step); k * step <= max + 1e-9; k++) {
      const v = Math.abs(k * step) < 1e-9 ? 0 : k * step;
      const yy = y(v).toFixed(1);
      out += '<line class="an-grid' + (v === 0 ? " zero" : "") + '" x1="' + x0 + '" x2="' + x1 + '" y1="' + yy + '" y2="' + yy + '"/>' +
        '<text class="an-axis" x="' + (x0 - 6) + '" y="' + (Number(yy) + 4) + '" text-anchor="end">' + esc(fmtNum(v, step < 1 ? 1 : 0)) + unit + "</text>";
    }
    return out;
  }

  function equityChart(el, data) {
    if (data.length < 2) { el.innerHTML = '<p class="muted an-empty">Log at least two trades with an R value to see the curve.</p>'; return; }
    const W = Math.max(320, el.clientWidth || 800), H1 = 200, H2 = 80, gap = 18, padL = 46, padR = 12, padT = 10;
    let cum = 0, peak = 0;
    const pts = data.map((x) => { cum += x.r; peak = Math.max(peak, cum); return { x, cum, dd: cum - peak }; });
    const vals = pts.map((p) => p.cum).concat([0]);
    let min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (max - min < 1) { max += 0.5; min -= 0.5; }
    const ddMin = Math.min(-0.5, Math.min.apply(null, pts.map((p) => p.dd)));
    const X = (i) => padL + (i / (pts.length - 1)) * (W - padL - padR);
    const Y = (v) => padT + (1 - (v - min) / (max - min)) * (H1 - padT - 6);
    const top2 = H1 + gap;
    const Y2 = (v) => top2 + (v / ddMin) * (H2 - 6);
    const line = pts.map((p, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(p.cum).toFixed(1)).join(" ");
    const dd = "M" + X(0).toFixed(1) + " " + Y2(0).toFixed(1) + " " + pts.map((p, i) => "L" + X(i).toFixed(1) + " " + Y2(p.dd).toFixed(1)).join(" ") +
      " L" + X(pts.length - 1).toFixed(1) + " " + Y2(0).toFixed(1) + " Z";
    const H = top2 + H2 + 4;
    el.innerHTML = '<div class="an-chart-wrap"><svg viewBox="0 0 ' + W + " " + H + '" width="100%" role="img" aria-label="Cumulative R and drawdown">' +
      yTicks(min, max, Y, padL, W - padR, "R") +
      '<path class="an-line" d="' + line + '"/>' +
      '<circle class="an-end" cx="' + X(pts.length - 1).toFixed(1) + '" cy="' + Y(pts[pts.length - 1].cum).toFixed(1) + '" r="4"/>' +
      '<text class="an-axis" x="' + padL + '" y="' + (top2 - 4) + '">Drawdown</text>' +
      '<line class="an-grid zero" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + Y2(0).toFixed(1) + '" y2="' + Y2(0).toFixed(1) + '"/>' +
      '<path class="an-dd" d="' + dd + '"/>' +
      '<text class="an-axis" x="' + (padL - 6) + '" y="' + (Y2(ddMin) + 4).toFixed(1) + '" text-anchor="end">' + esc(fmtNum(ddMin, 1)) + "R</text>" +
      '<line class="an-cross" id="an-cross" x1="0" x2="0" y1="' + padT + '" y2="' + (H - 4) + '" visibility="hidden"/>' +
      '<rect x="' + padL + '" y="0" width="' + (W - padL - padR) + '" height="' + H + '" fill="transparent" id="an-hit"/>' +
      '</svg><div class="an-tip" id="an-tip" hidden></div></div>';
    const svg = el.querySelector("svg"), tip = el.querySelector("#an-tip"), cross = el.querySelector("#an-cross");
    const J = ITJ.journal;
    el.querySelector("#an-hit").addEventListener("pointermove", (e) => {
      const rect = svg.getBoundingClientRect();
      const sx = ((e.clientX - rect.left) / rect.width) * W;
      const i = Math.max(0, Math.min(pts.length - 1, Math.round(((sx - padL) / (W - padL - padR)) * (pts.length - 1))));
      const p = pts[i];
      cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("visibility", "visible");
      tip.hidden = false;
      tip.innerHTML = "<b>" + esc(J.tradeName(p.x.t)) + "</b><br>Trade: " + esc(fmtR(p.x.r)) + "<br>Total: " + esc(fmtR(p.cum)) +
        (p.dd < 0 ? "<br>Drawdown: " + esc(fmtNum(p.dd, 2)) + "R" : "");
      const left = (X(i) / W) * rect.width;
      tip.style.left = Math.min(rect.width - 170, Math.max(0, left + 10)) + "px";
      tip.style.top = ((Y(p.cum) / H) * rect.height + 8) + "px";
    });
    el.querySelector("#an-hit").addEventListener("pointerleave", () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); });
  }

  /** Vertical bars around zero. items: [{label, value, title}] */
  function barChart(el, items, opts) {
    opts = opts || {};
    if (!items.length) { el.innerHTML = '<p class="muted an-empty">No data yet.</p>'; return; }
    const W = Math.max(280, el.clientWidth || 500), H = opts.height || 180, padL = 40, padR = 8, padT = 10, padB = 22;
    const vals = items.map((d) => d.value).concat([0]);
    let min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (max - min < 1) { max = Math.max(max, 1); }
    const Y = (v) => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
    const slot = (W - padL - padR) / items.length;
    const bw = Math.max(4, Math.min(42, slot - 4));
    const labelEvery = Math.ceil(items.length / Math.floor((W - padL) / 42));
    let bars = "";
    items.forEach((d, i) => {
      const x = padL + i * slot + (slot - bw) / 2;
      const y0 = Y(0), y1 = Y(d.value);
      const h = Math.max(1, Math.abs(y1 - y0));
      const top = Math.min(y0, y1);
      const sign = d.color || (d.value > 0 ? "pos" : d.value < 0 ? "neg" : "zero");
      const r = Math.min(4, bw / 2, h);
      // Rounded on the data end only (away from the zero line)
      const path = d.value >= 0
        ? "M" + x + " " + (top + h) + " V" + (top + r) + " Q" + x + " " + top + " " + (x + r) + " " + top + " H" + (x + bw - r) + " Q" + (x + bw) + " " + top + " " + (x + bw) + " " + (top + r) + " V" + (top + h) + " Z"
        : "M" + x + " " + top + " V" + (top + h - r) + " Q" + x + " " + (top + h) + " " + (x + r) + " " + (top + h) + " H" + (x + bw - r) + " Q" + (x + bw) + " " + (top + h) + " " + (x + bw) + " " + (top + h - r) + " V" + top + " Z";
      bars += '<g class="an-bar ' + sign + '"><title>' + esc(d.title || d.label + ": " + fmtNum(d.value, 2)) + "</title>" +
        '<rect class="an-hitbar" x="' + (padL + i * slot) + '" y="' + padT + '" width="' + slot + '" height="' + (H - padT - padB) + '"/>' +
        '<path d="' + path + '"/></g>';
      if (i % labelEvery === 0) bars += '<text class="an-axis" x="' + (x + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(d.label) + "</text>";
    });
    el.innerHTML = '<svg viewBox="0 0 ' + W + " " + H + '" width="100%" role="img" aria-label="' + esc(opts.aria || "Bar chart") + '">' +
      yTicks(min, max, Y, padL, W - padR, opts.unit || "") + bars + "</svg>";
  }

  function breakdownTable(data, dim) {
    const groups = new Map();
    data.forEach((x) => {
      const k = dim.key(x.t) || "(not set)";
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(x);
    });
    let rows = [...groups.entries()].map(([k, list]) => Object.assign({ k }, summarize(list)));
    if (dim.order) rows.sort((a, b) => (dim.order(a.k) < dim.order(b.k) ? -1 : 1));
    else rows.sort((a, b) => b.net - a.net);
    const maxAbs = Math.max(0.0001, ...rows.map((r) => Math.abs(r.net)));
    return '<div class="an-table-wrap"><table class="an-table"><thead><tr><th>' + esc(dim.label) + '</th><th class="num">Trades</th><th class="num">Win rate</th><th class="num">Avg R</th><th class="num">Net R</th><th class="bar-col" aria-hidden="true"></th></tr></thead><tbody>' +
      rows.map((r) => {
        const w = (Math.abs(r.net) / maxAbs) * 50;
        return "<tr><td>" + esc(r.k) + '</td><td class="num">' + r.n + '</td><td class="num">' + (r.winRate == null ? "–" : Math.round(r.winRate * 100) + "%") +
          '</td><td class="num ' + cls(r.avg) + '">' + esc(fmtR(r.avg)) + '</td><td class="num ' + cls(r.net) + '">' + esc(fmtR(r.net)) +
          '</td><td class="bar-col"><div class="an-hbar"><span class="mid"></span><span class="fill ' + (r.net >= 0 ? "pos" : "neg") + '" style="' +
          (r.net >= 0 ? "left:50%" : "right:50%") + ";width:" + w.toFixed(1) + '%"></span></div></td></tr>';
      }).join("") + "</tbody></table></div>";
  }

  // 4S Go/No-Go: trades marked as passed vs every other trade (not passed or not set).
  function fourSCompare(data) {
    const pass = data.filter((x) => x.t.fourS === "Yes"), rest = data.filter((x) => x.t.fourS !== "Yes");
    if (!pass.length) return '<p class="muted an-empty">Mark trades with <b>4S passed? Yes</b> in the trade form to compare them with the rest.</p>';
    const a = summarize(pass), b = summarize(rest);
    const wr = (x) => (x.winRate == null ? "–" : Math.round(x.winRate * 100) + "%");
    const col = (label, x) => '<div class="an-4s-col"><span class="label">' + esc(label) + '</span><span class="muted small">' + x.n + " trade" + (x.n === 1 ? "" : "s") + "</span>" +
      '<dl><dt>Win rate</dt><dd>' + wr(x) + '</dd><dt>Avg R</dt><dd class="' + cls(x.avg) + '">' + esc(fmtR(x.avg)) + '</dd><dt>Net R</dt><dd class="' + cls(x.net) + '">' + esc(fmtR(x.net)) + "</dd></dl></div>";
    let edge = "";
    if (b.n && a.avg != null && b.avg != null) {
      const d = a.avg - b.avg;
      edge = '<p class="an-4s-edge">4S-passed trades average <b class="' + cls(d) + '">' + esc(fmtNum(Math.abs(d), 2)) + "R</b> per trade " + (d >= 0 ? "more" : "less") + " than the rest" +
        (a.winRate != null && b.winRate != null ? ", with a win rate " + Math.abs(Math.round((a.winRate - b.winRate) * 100)) + " points " + (a.winRate >= b.winRate ? "higher" : "lower") : "") + ".</p>";
    }
    return '<div class="an-4s">' + col("4S passed", a) + col("The rest", b) + "</div>" + edge;
  }

  function tagTable(data, overall) {
    const tags = new Map();
    data.forEach((x) => (x.t.tags || []).forEach((g) => { if (!tags.has(g)) tags.set(g, []); tags.get(g).push(x); }));
    if (!tags.size) return '<p class="muted an-empty">Tag trades with mistakes (Late entry, FOMO…) in the trade form to see what they cost you.</p>';
    const rows = [...tags.entries()].map(([g, list]) => Object.assign({ g }, summarize(list))).sort((a, b) => a.net - b.net);
    return '<div class="an-table-wrap"><table class="an-table"><thead><tr><th>Tag</th><th class="num">Trades</th><th class="num">Win rate</th><th class="num">Avg R</th><th class="num">vs. overall avg</th><th class="num">Net R</th></tr></thead><tbody>' +
      rows.map((r) => {
        const diff = r.avg - (overall.avg || 0);
        return "<tr><td>" + esc(r.g) + '</td><td class="num">' + r.n + '</td><td class="num">' + (r.winRate == null ? "–" : Math.round(r.winRate * 100) + "%") +
          '</td><td class="num ' + cls(r.avg) + '">' + esc(fmtR(r.avg)) + '</td><td class="num ' + cls(diff) + '">' + esc(fmtR(diff)) +
          '</td><td class="num ' + cls(r.net) + '">' + esc(fmtR(r.net)) + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }

  function streaks(data) {
    let bestW = 0, bestL = 0, w = 0, l = 0;
    data.forEach((x) => {
      if (x.r > 0.05) { w++; l = 0; } else if (x.r < -0.05) { l++; w = 0; }
      bestW = Math.max(bestW, w); bestL = Math.max(bestL, l);
    });
    const last = [...data].reverse();
    let cur = 0, kind = "";
    for (const x of last) {
      const k = x.r > 0.05 ? "W" : x.r < -0.05 ? "L" : "";
      if (!k) continue;
      if (!kind) kind = k;
      if (k !== kind) break;
      cur++;
    }
    return { bestW, bestL, cur, kind };
  }

  /* ---------- View ---------- */
  const STYLE = `
  .an .an-4s { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .an .an-4s-col { border: 1px solid var(--line); border-radius: 8px; padding: 12px 14px; display: flex; flex-direction: column; gap: 2px; }
  .an .an-4s-col:first-child { border-color: var(--win); }
  .an .an-4s-col .label { font-weight: 700; }
  .an .an-4s-col dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 8px 0 0; }
  .an .an-4s-col dt { color: var(--muted); font-size: 0.85rem; }
  .an .an-4s-col dd { margin: 0; text-align: right; font: 600 0.95rem/1.2 var(--font-mono); }
  .an .an-4s-col dd.pos { color: var(--win); } .an .an-4s-col dd.neg { color: var(--loss); }
  .an .an-4s-edge { margin: 10px 0 0; font-size: 0.9rem; }
  .an .an-4s-edge b.pos { color: var(--win); } .an .an-4s-edge b.neg { color: var(--loss); }
  .an .an-filters { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
  .an .an-filters select { width: auto; }
  .an .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
  .an .two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; }
  .an .card h3 { font-size: 0.95rem; }
  .an .card-head { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; flex-wrap: wrap; }
  .an .an-empty { padding: 28px 0; text-align: center; }
  .an svg text { font-family: var(--font-mono); }
  .an .an-axis { fill: var(--muted); font-size: 11px; }
  .an .an-grid { stroke: var(--line); stroke-width: 1; }
  .an .an-grid.zero { stroke: var(--muted); stroke-dasharray: 3 3; }
  .an .an-line { fill: none; stroke: var(--accent); stroke-width: 2; stroke-linejoin: round; }
  .an .an-end { fill: var(--accent); stroke: var(--surface); stroke-width: 2; }
  .an .an-dd { fill: var(--loss-soft); stroke: var(--loss); stroke-width: 1.5; }
  .an .an-cross { stroke: var(--muted); stroke-width: 1; }
  .an .an-chart-wrap { position: relative; }
  .an .an-tip { position: absolute; pointer-events: none; background: var(--fg); color: var(--bg); font-size: 0.8rem; padding: 6px 9px; border-radius: 6px; width: 160px; line-height: 1.4; z-index: 2; }
  .an .an-bar path { fill: var(--accent); }
  .an .an-bar.pos path { fill: var(--win); }
  .an .an-bar.neg path { fill: var(--loss); }
  .an .an-bar.zero path { fill: var(--be); }
  .an .an-hitbar { fill: transparent; }
  .an .an-bar:hover .an-hitbar { fill: var(--surface-2); }
  .an .an-table-wrap { overflow-x: auto; }
  .an .an-table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
  .an .an-table th { text-align: left; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); padding: 8px; border-bottom: 1px solid var(--line); white-space: nowrap; }
  .an .an-table td { padding: 7px 8px; border-bottom: 1px solid var(--line); white-space: nowrap; }
  .an .an-table .num { text-align: right; font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
  .an .bar-col { width: 34%; min-width: 120px; }
  .an .an-hbar { position: relative; height: 12px; }
  .an .an-hbar .mid { position: absolute; left: 50%; top: -3px; bottom: -3px; width: 1px; background: var(--line); }
  .an .an-hbar .fill { position: absolute; top: 0; bottom: 0; border-radius: 4px; }
  .an .an-hbar .fill.pos { background: var(--win); border-top-left-radius: 0; border-bottom-left-radius: 0; }
  .an .an-hbar .fill.neg { background: var(--loss); border-top-right-radius: 0; border-bottom-right-radius: 0; }
  .an .dims { display: flex; gap: 6px; flex-wrap: wrap; }
  @media (max-width: 900px) { .an .two { grid-template-columns: 1fr; } }
  `;

  let root = null;
  function render() {
    if (!root || root.hidden) return;
    const J = ITJ.journal;
    const symbols = [...new Set(J.trades().map((t) => t.symbol).filter(Boolean))].sort();
    const sel = root.querySelector("#an-symbol");
    sel.innerHTML = '<option value="">All symbols</option>' + symbols.map((s) => "<option" + (s === state.symbol ? " selected" : "") + ">" + esc(s) + "</option>").join("");
    const data = dataset();
    const s = summarize(data);
    let cum = 0, peak = 0, maxDD = 0;
    data.forEach((x) => { cum += x.r; peak = Math.max(peak, cum); maxDD = Math.max(maxDD, peak - cum); });
    const st = streaks(data);
    const tile = (label, value, sub, c) => '<div class="stat"><span class="label">' + esc(label) + '</span><span class="value ' + (c || "") + '">' + esc(value) + '</span><span class="sub">' + esc(sub || "") + "</span></div>";
    root.querySelector("#an-kpis").innerHTML =
      tile("Net R", s.n ? fmtR(s.net) : "–", s.n + " trades with R", cls(s.net)) +
      tile("Win rate", s.winRate == null ? "–" : Math.round(s.winRate * 100) + "%", s.wins + "W · " + s.losses + "L · " + s.be + " BE") +
      tile("Expectancy", s.avg == null ? "–" : fmtR(s.avg), "average R per trade", cls(s.avg)) +
      tile("Profit factor", s.pf == null ? "–" : s.pf === Infinity ? "∞" : fmtNum(s.pf, 2), "gross win ÷ gross loss") +
      tile("Avg win", s.avgWin == null ? "–" : fmtR(s.avgWin), "avg loss " + (s.avgLoss == null ? "–" : fmtR(s.avgLoss)), s.avgWin ? "pos" : "") +
      tile("Max drawdown", s.n ? "-" + fmtNum(maxDD, 2) + "R" : "–", "largest drop from a peak", maxDD > 0 ? "neg" : "") +
      tile("Longest streaks", st.bestW + "W · " + st.bestL + "L", st.cur ? "now " + st.cur + (st.kind === "W" ? (st.cur === 1 ? " win" : " wins") : (st.cur === 1 ? " loss" : " losses")) + " in a row" : "longest win / loss run");

    equityChart(root.querySelector("#an-equity"), data);

    // Monthly
    const months = new Map();
    data.forEach((x) => { const k = x.t.date.slice(0, 7); months.set(k, (months.get(k) || 0) + x.r); });
    const mItems = [...months.entries()].sort().slice(-18).map(([k, v]) => {
      const [y, m] = k.split("-");
      return { label: MONTHS[Number(m) - 1] + (Number(m) === 1 || months.size <= 12 ? "" : ""), value: v, title: MONTHS[Number(m) - 1] + " " + y + ": " + fmtR(v) };
    });
    barChart(root.querySelector("#an-monthly"), mItems, { unit: "R", aria: "Net R by month" });

    // Distribution
    const bins = new Map();
    for (let b = -3; b <= 5; b += 0.5) bins.set(b, 0);
    data.forEach((x) => { const b = Math.max(-3, Math.min(5, Math.round(x.r * 2) / 2)); bins.set(b, bins.get(b) + 1); });
    const dItems = [...bins.entries()].map(([b, c]) => ({
      label: (b > 0 ? "+" : "") + b, value: c, color: b > 0.05 ? "pos" : b < -0.05 ? "neg" : "zero",
      title: (b <= -3 ? "≤ " : b >= 5 ? "≥ " : "≈ ") + (b > 0 ? "+" : "") + b + "R: " + c + " trade" + (c === 1 ? "" : "s"),
    }));
    barChart(root.querySelector("#an-dist"), data.length ? dItems : [], { aria: "Distribution of R per trade" });

    // Breakdown
    const dim = DIMENSIONS.find((d) => d.id === state.dim);
    root.querySelectorAll("[data-dim]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.dim === state.dim)));
    root.querySelector("#an-breakdown").innerHTML = data.length ? breakdownTable(data, dim) : '<p class="muted an-empty">No trades in this period.</p>';
    root.querySelector("#an-tags").innerHTML = tagTable(data, s);
    root.querySelector("#an-4s").innerHTML = fourSCompare(data);
    root.querySelector("#an-empty-all").hidden = J.trades().length > 0;
  }

  ITJ.registerTool({
    id: "analytics",
    label: "Analytics",
    order: 5,
    mount(el) {
      const style = document.createElement("style");
      style.textContent = STYLE;
      document.head.appendChild(style);
      root = el;
      el.classList.add("an");
      el.innerHTML = `
        <div class="tool-head">
          <div><h2>Analytics</h2><p>What's working and what isn't, measured in R. Pick a period and symbol to focus.</p></div>
          <div class="an-filters">
            <span class="seg" role="radiogroup" aria-label="Period">
              <input type="radio" name="an-period" id="an-p-all" value="all" checked><label for="an-p-all">All</label>
              <input type="radio" name="an-period" id="an-p-30" value="30d"><label for="an-p-30">30D</label>
              <input type="radio" name="an-period" id="an-p-90" value="90d"><label for="an-p-90">90D</label>
              <input type="radio" name="an-period" id="an-p-ytd" value="ytd"><label for="an-p-ytd">This year</label>
            </span>
            <select id="an-symbol" aria-label="Symbol"></select>
          </div>
        </div>
        <div class="card" id="an-empty-all" hidden><p>No trades yet. Log a few trades in the <a href="#journal">Journal</a>, or load the example trades there, and your analytics show up here.</p></div>
        <section class="kpis" id="an-kpis"></section>
        <section class="card">
          <div class="card-head"><h3>Equity curve &amp; drawdown</h3><span class="muted small">Hover to see each trade</span></div>
          <div id="an-equity"></div>
        </section>
        <section class="card">
          <div class="card-head"><h3>Performance by</h3>
            <div class="dims" role="group" aria-label="Group by">${DIMENSIONS.map((d) => '<button type="button" class="chip-btn" data-dim="' + d.id + '">' + esc(d.label) + "</button>").join("")}</div>
          </div>
          <div id="an-breakdown"></div>
        </section>
        <div class="two">
          <section class="card"><div class="card-head"><h3>Net R by month</h3></div><div id="an-monthly"></div></section>
          <section class="card"><div class="card-head"><h3>R per trade</h3><span class="muted small">How often each result happens</span></div><div id="an-dist"></div></section>
        </div>
        <section class="card">
          <div class="card-head"><h3>4S Go / No-Go</h3><span class="muted small">Trades that passed all 4 checks vs the rest</span></div>
          <div id="an-4s"></div>
        </section>
        <section class="card">
          <div class="card-head"><h3>Mistakes &amp; tags</h3><span class="muted small">Costliest first</span></div>
          <div id="an-tags"></div>
        </section>`;
      el.addEventListener("change", (e) => {
        if (e.target.name === "an-period") state.period = e.target.value;
        if (e.target.id === "an-symbol") state.symbol = e.target.value;
        render();
      });
      el.addEventListener("click", (e) => {
        const b = e.target.closest("[data-dim]");
        if (b) { state.dim = b.dataset.dim; render(); }
      });
      let t = null;
      window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(render, 150); });
    },
    onShow() { requestAnimationFrame(render); },
  });
})();
