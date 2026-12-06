/* Setups playbook: lists the trading setups from js/setups-data.js with guidelines, notes,
   reminders and a sample chart slot for each. */
(function () {
  "use strict";
  const { esc } = ITJ;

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
  .su .su-chart { min-height: 90px; display: grid; place-items: center; font-style: italic; }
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
      '<div class="su-sec"><h5>Sample chart</h5><div class="su-empty su-chart">Sample chart not added yet</div></div>' +
      "</article>";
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
      const data = ITJ.setups || { rules: [], groups: [] };
      const list = allSetups(data);

      el.innerHTML =
        '<div class="tool-head"><div><h2>Setups</h2><p>Each setup has space for guidelines, notes, reminders and a sample chart. These will be filled in over time.</p></div></div>' +
        (data.rules.length ? '<section class="su-rules"><h3>Rules</h3><ul>' + data.rules.map((r) => "<li>" + esc(r) + "</li>").join("") + "</ul></section>" : "") +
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
      });
    },
  });
})();
