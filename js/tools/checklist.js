/* Trading Rules v1.0, then the charting & analysis checklist: What / Where / When / How, then scenario planning and the 4S Go/No-Go.
   Ticks are kept in this browser only (localStorage) and cleared with Reset. */
(function () {
  "use strict";
  const { esc } = ITJ;
  const KEY = "itj.checklist.v1";

  const SECTIONS = [
    {
      id: "what", title: "What?", sub: "Setup and trade idea stacks for the setup",
      items: [
        { id: "key-level", text: "Is there a KEY LEVEL involved? Is there a MINOR LEVEL involved?" },
        { id: "pivot", text: "Is there a PIVOT involved?" },
        { id: "prior-raid", text: "Is there a PRIOR RAID that can fuel the move in the direction you want?" },
        { id: "pa", text: "Is there a PRICE ACTION PATTERN / STRUCTURE supporting the trade idea?" },
        { id: "mas", text: "How are the MAs / trend on both the MACRO (M15) and MICRO (M1)?" },
      ],
    },
    {
      id: "where", title: "Where?", sub: "Areas of the chart",
      items: [
        { id: "volatility", text: "Price should move EASILY AND FAST here (volatility area, path of least resistance)." },
        { id: "targets", text: "1R is almost a given, and 2R is hit with high probability." },
        { id: "stop", text: "A stop can go where it invalidates the trade idea and its confluences." },
      ],
    },
    {
      id: "when", title: "When?", sub: "Timing the entry",
      items: [
        { id: "no-open", text: "Not trading the opening candle (price discovery), except for very specific cases." },
        { id: "close", text: "Confirmed close candle WITH PROPER CONTEXT (bullish or bearish candlestick pattern)." },
        { id: "pricing", text: "Proper pricing from the market: entry AFTER the confirmed close signal." },
      ],
    },
    {
      id: "how", title: "How?", sub: "Execution",
      items: [
        { id: "order", text: "Market order entry with a predetermined Stop Loss and a Limit TP." },
      ],
    },
  ];

  // Trade idea creation & multiple scenario planning: run once the market open data is in.
  const PLAN = [
    {
      id: "scenario", title: "Scenario check", sub: "Analyze and act on new market open data",
      items: [
        { id: "confirm", text: "Is price action actually CONFIRMING or REJECTING the pre-market analysis?" },
        { id: "choosing", text: "From the multiple scenario planning, which scenario is price choosing?" },
        { id: "bias", text: "The market is confirming one of my biases. Trade what you see, not what you think." },
      ],
    },
    {
      id: "4s", title: "4S Go / No-Go", sub: "All 4 checks = GO", go: true,
      items: [
        { id: "setup", text: "SETUP: valid setup with enough stacks (evidence the trade will work)." },
        { id: "signal", text: "SIGNAL: the market says you can execute. ALWAYS A CLOSED CANDLE." },
        { id: "stop", text: "STOP", sub: ["The idea can survive retests, swings and consolidations, if any.", "I am totally fine accepting a loss at the stop placement.", "Not all stacks are involved in the SL placement."] },
        { id: "sell", text: "SELL", sub: ["I can easily sell for the initial business profit: 1R is a given at least.", "Price can reach the target based on navigation."] },
      ],
    },
  ];
  const ALL = SECTIONS.concat(PLAN);

  // Trading Rules v1.0 "Sampung Utos". `then` is the hard consequence, shown highlighted.
  const RULES = {
    title: "Trading Rules v1.0",
    name: "“Sampung Utos”",
    tagline: "Having a simple set of initial rules also helps to easily adhere to them.",
    items: [
      { text: "Not showing up at least 10–15 minutes before session open", then: "= NO TRADE" },
      { text: "Fixed allocation / contract size based on VAR (Value-at-Risk)." },
      { text: "Fixed time & holding period (within 30 mins – 1 hour)." },
      { text: "Max 2 trades per session." },
      { text: "Required prior confirmed candle close signal before execution." },
      { text: "Required selling half rule at 1R." },
      { text: "Required move to breakeven and positive stops based on R-multiple / structures." },
      { text: "Required move of trailstop to 1R–1.5R once price is near 2R." },
      { text: "Required to immediately journal and submit chart annotations (Planned vs. Actual).", then: "No submission = BANNED TO TRADE THE NEXT DAY", note: "(isang chart lang yan pls lang)" },
      { text: "Five straight losing days or weekly circuit breaker hit", then: "= Report to team immediately" },
    ],
  };

  function rulesHtml() {
    return '<section class="card ck-rules"><div class="ck-rules-head"><h3>' + esc(RULES.title) + ' <span>' + esc(RULES.name) + "</span></h3>" +
      '<p class="ck-sub">' + esc(RULES.tagline) + "</p></div><ol>" +
      RULES.items.map((r) => "<li><span>" + esc(r.text) + (r.then ? ' <b class="ck-then">' + esc(r.then) + "</b>" : "") +
        (r.note ? ' <i class="ck-note">' + esc(r.note) + "</i>" : "") + "</span></li>").join("") + "</ol></section>";
  }

  const STYLE = `
  .ck { display: flex; flex-direction: column; gap: 16px; }
  .ck .ck-bar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .ck .ck-progress { flex: 1; min-width: 160px; height: 8px; border-radius: 99px; background: var(--surface-2); overflow: hidden; }
  .ck .ck-progress span { display: block; height: 100%; background: var(--accent); transition: width .2s; }
  .ck .ck-progress.done span { background: var(--win); }
  .ck .ck-count { font: 600 0.85rem/1 var(--font-mono); color: var(--muted); white-space: nowrap; }
  .ck .ck-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 12px; align-items: start; }
  .ck .ck-sec { gap: 8px; }
  .ck .ck-sec.done { border-color: var(--win); }
  .ck .ck-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
  .ck .ck-head h3 { margin: 0; font-size: 1.05rem; }
  .ck .ck-head .ck-n { font: 600 0.78rem/1 var(--font-mono); color: var(--muted); }
  .ck .ck-sec.done .ck-n { color: var(--win); }
  .ck .ck-sub { margin: 0; color: var(--muted); font-size: 0.85rem; }
  .ck ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
  .ck label.ck-item { display: flex; flex-direction: row; margin: 0; font-weight: 400; color: var(--fg); gap: 10px; align-items: flex-start; padding: 7px 8px; border-radius: 8px; cursor: pointer; font-size: 0.93rem; line-height: 1.35; }
  .ck label.ck-item:hover { background: var(--surface-2); }
  .ck input[type=checkbox] { width: 18px; height: 18px; margin: 1px 0 0; flex: none; accent-color: var(--win); cursor: pointer; }
  .ck input:checked + span { color: var(--muted); }
  .ck .ck-item-sub { margin: 4px 0 0; padding-left: 18px; display: flex; flex-direction: column; gap: 2px; font-size: 0.88rem; list-style: disc; }
  .ck h2.ck-part { margin: 6px 0 0; font-size: 1.1rem; }
  .ck .ck-go { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 4px; padding: 10px 12px; border-radius: 8px; background: var(--surface-2); }
  .ck .ck-go b { font: 800 1rem/1 var(--font-mono); padding: 6px 10px; border-radius: 6px; background: var(--be-soft); color: var(--muted); letter-spacing: 0.06em; }
  .ck .ck-go span { font-size: 0.88rem; color: var(--muted); }
  .ck .ck-go.on { background: var(--win-soft); }
  .ck .ck-go.on b { background: var(--win); color: #fff; }
  .ck .ck-go.on span { color: var(--fg); font-weight: 600; }
  .ck .ck-rules { border-left: 4px solid var(--loss); gap: 8px; }
  .ck .ck-rules h3 { margin: 0; font-size: 1.1rem; }
  .ck .ck-rules h3 span { color: var(--loss); }
  .ck .ck-rules ol { margin: 0; padding-left: 30px; columns: 2 420px; column-gap: 40px; font-size: 0.93rem; line-height: 1.4; }
  .ck .ck-rules li { break-inside: avoid; margin-bottom: 7px; }
  .ck .ck-rules li::marker { font: 700 0.9rem var(--font-mono); color: var(--muted); }
  .ck .ck-then { display: inline-block; margin-top: 2px; padding: 1px 7px; border-radius: 5px; background: var(--loss-soft); color: var(--loss); font-weight: 700; }
  .ck .ck-note { color: var(--muted); }
  .ck .ck-quote { margin: 0; font-style: italic; color: var(--muted); font-size: 0.9rem; }
  `;

  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage full or blocked */ } };
  const itemKey = (sec, it) => sec.id + ":" + it.id;
  const total = ALL.reduce((n, s) => n + s.items.length, 0);

  function secHtml(sec, state) {
    return '<section class="card ck-sec" data-sec="' + sec.id + '"><div class="ck-head"><h3>' + esc(sec.title) + '</h3><span class="ck-n"></span></div>' +
      '<p class="ck-sub">' + esc(sec.sub) + "</p><ul>" +
      sec.items.map((it) => {
        const k = itemKey(sec, it);
        const sub = it.sub ? '<ul class="ck-item-sub">' + it.sub.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul>" : "";
        return '<li><label class="ck-item"><input type="checkbox" data-k="' + esc(k) + '"' + (state[k] ? " checked" : "") + "><span>" + esc(it.text) + sub + "</span></label></li>";
      }).join("") + "</ul>" +
      (sec.go ? '<div class="ck-go"><b>NO-GO</b><span></span></div>' : "") + "</section>";
  }

  function render(el) {
    const state = load();
    el.innerHTML =
      '<div class="tool-head"><div><h2>Checklist</h2><p>Charting and analysis checklist. Tick each detail before you take the trade.</p></div></div>' +
      rulesHtml() +
      '<div class="ck-bar"><div class="ck-progress"><span></span></div><span class="ck-count"></span>' +
      '<button type="button" class="btn" data-reset>Reset</button></div>' +
      '<div class="ck-grid">' + SECTIONS.map((sec) => secHtml(sec, state)).join("") + "</div>" +
      '<h2 class="ck-part">Trade idea creation &amp; scenario planning</h2>' +
      '<p class="ck-quote">Trade what you see, not what you think.</p>' +
      '<div class="ck-grid">' + PLAN.map((sec) => secHtml(sec, state)).join("") + "</div>";
    update(el);
  }

  function update(el) {
    const state = load();
    let done = 0;
    ALL.forEach((sec) => {
      const n = sec.items.filter((it) => state[itemKey(sec, it)]).length;
      const all = n === sec.items.length;
      done += n;
      const card = el.querySelector('[data-sec="' + sec.id + '"]');
      card.classList.toggle("done", all);
      card.querySelector(".ck-n").textContent = n + "/" + sec.items.length;
      const go = card.querySelector(".ck-go");
      if (go) {
        go.classList.toggle("on", all);
        go.querySelector("b").textContent = all ? "GO" : "NO-GO";
        go.querySelector("span").textContent = all ? "4 checks. Act and execute on uncertainty." : (sec.items.length - n) + " of 4 checks left";
      }
    });
    el.querySelector(".ck-progress span").style.width = (100 * done / total) + "%";
    el.querySelector(".ck-progress").classList.toggle("done", done === total);
    el.querySelector(".ck-count").textContent = done === total ? "All " + total + " checked" : done + " of " + total + " checked";
  }

  ITJ.registerTool({
    id: "checklist",
    label: "Checklist",
    order: 4,
    mount(el) {
      const style = document.createElement("style");
      style.textContent = STYLE;
      document.head.appendChild(style);
      el.classList.add("ck");
      render(el);
      el.addEventListener("change", (e) => {
        const k = e.target.dataset && e.target.dataset.k;
        if (!k) return;
        const state = load();
        if (e.target.checked) state[k] = true; else delete state[k];
        save(state);
        update(el);
      });
      el.addEventListener("click", (e) => {
        if (!e.target.closest("[data-reset]")) return;
        save({});
        el.querySelectorAll("input[type=checkbox]").forEach((c) => { c.checked = false; });
        update(el);
      });
    },
  });
})();
