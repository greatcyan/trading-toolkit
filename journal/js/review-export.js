/* Share for review: builds one self-contained, read-only HTML report of the journal (trades, stats,
   per-setup breakdown and the chart images embedded as base64). The file needs no site, no token and
   no network: the reviewer just opens it in a browser. */
(function () {
  "use strict";
  const { esc, toast } = ITJ;

  const FIELDS = [
    ["Mode", "mode"], ["Session", "session"], ["Setup", "setup"], ["Direction", "direction"],
    ["Entry time", "entryTime"], ["Exit time", "exitTime"], ["Trend", (t) => (t.macroTrend || t.microTrend ? (t.macroTrend || "–") + " / " + (t.microTrend || "–") : "")],
    ["Range", (t) => [t.rangeState, t.rangeSize != null && t.rangeSize !== "" ? t.rangeSize + " pts" : ""].filter(Boolean).join(" · ")],
    ["Stacks", (t) => (Array.isArray(t.stacks) && t.stacks.length ? t.stacks.join(", ") : "")], ["At the level", "levelAction"], ["News nearby", "news"],
    ["Entry approach", "entryApproach"], ["Entry type", "entryType"], ["Signal candle", "signal"], ["SL basis", "slBasis"],
    ["Entry", "entryPrice"], ["Stop loss", "stopPrice"], ["Take profit", "targetPrice"], ["Exit price", "exitPrice"],
    ["How it ended", "exitReason"], ["Tranches", (t) => (window.Tranches && Tranches.used(t) ? Tranches.describe(t.tranches) : "")], ["Result log", "result"], ["Hit 1R first", "hit1R"],
    ["MFE / MAE", (t) => (t.mfeR != null || t.maeR != null ? (t.mfeR != null ? t.mfeR + "R" : "–") + " / " + (t.maeR != null ? t.maeR + "R" : "–") : "")],
    ["Followed plan", "followedPlan"], ["4S passed", "fourS"], ["Grade", "grade"], ["Emotion", (t) => (t.emotion ? t.emotion + " / 5" : "")],
  ];

  const blobToDataURL = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const modeOf = (t) => t.mode || "Live";

  function filtered(opts) {
    return ITJ.journal.trades(opts.book).filter((t) => t.date &&
      (!opts.from || t.date >= opts.from) && (!opts.to || t.date <= opts.to) &&
      (opts.mode === "All" || modeOf(t) === opts.mode));
  }

  async function build(opts) {
    const J = ITJ.journal;
    const tf = J.timeframes(opts.book);
    const list = filtered(opts).sort((a, b) => ((a.date || "") + (a.entryTime || "") < (b.date || "") + (b.entryTime || "") ? -1 : 1));
    const charts = {};
    let images = 0;
    if (opts.charts) {
      for (const t of list) for (const c of t.charts || []) {
        const rec = await Store.getChart(c.id);
        if (rec && rec.blob) { charts[c.id] = await blobToDataURL(rec.blob); images++; }
      }
    }
    const trades = list.map((t) => ({
      name: J.tradeName(t), date: t.date, symbol: t.symbol, r: J.rOf(t), tags: t.tags || [],
      takeaways: t.takeaways || "", notes: t.notes || "", direction: t.direction || "", setup: t.setup || "", mode: modeOf(t),
      details: FIELDS.map(([label, key]) => [label === "Trend" ? "Trend " + tf.macro + " / " + tf.micro : label, typeof key === "function" ? key(t) : t[key]]).filter(([, v]) => v != null && v !== ""),
      charts: (t.charts || []).filter((c) => charts[c.id]).map((c) => ({ id: c.id, caption: c.caption || "" })),
    }));
    const owner = (document.querySelector(".brand-owner") || {}).textContent || "";
    const data = { owner, book: opts.book === "crypto" ? "Crypto" : "", exportedAt: new Date().toISOString(), from: opts.from, to: opts.to, mode: opts.mode, trades, charts };
    return { html: reportHTML(data), count: trades.length, images };
  }

  /* ---------- The report file ---------- */
  function reportHTML(data) {
    const json = JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
    const title = (data.book === "Crypto" ? "Crypto journal review" : "Trading journal review") + (data.owner ? " · " + data.owner : "");
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${esc(title)}</title>
<style>${REPORT_CSS}</style>
</head>
<body>
<header class="top"><div><h1>${data.book === "Crypto" ? "Crypto journal review" : "Trading journal review"}</h1><p id="meta"></p></div><span class="ro">Read-only</span></header>
<main>
<section class="kpis" id="kpis"></section>
<section class="card"><h2>By setup</h2><div id="setups"></div></section>
<section class="card"><h2>Trades <span class="muted" id="count"></span></h2><input id="q" type="search" placeholder="Search trades, setups, notes"><div id="list"></div></section>
<p class="foot">Exported from the Trading Toolkit journal. This file is read-only and works offline.</p>
</main>
<div class="sheet" id="sheet" hidden><div class="sheet-in" role="dialog" aria-modal="true" aria-labelledby="d-title">
<div class="sheet-head"><div><div class="eyebrow" id="d-eyebrow"></div><h2 id="d-title"></h2></div>
<div class="nav"><button id="d-prev" type="button">← Prev</button><button id="d-next" type="button">Next →</button><button id="d-close" type="button" aria-label="Close">✕</button></div></div>
<div class="sheet-body"><div class="charts" id="d-charts"></div><aside id="d-info"></aside></div></div></div>
<div class="zoom" id="zoom" hidden><img alt="" id="zoom-img"></div>
<script type="application/json" id="data">${json}</script>
<script>${REPORT_JS}</script>
</body>
</html>`;
  }

  const REPORT_CSS = `
:root{--bg:#f6f2ec;--surface:#fffdf9;--surface-2:#f1ebe2;--line:#e5ddd1;--fg:#23201d;--muted:#736a61;--accent:#e5603f;--win:#16935f;--loss:#d24a35;--win-soft:#def3e8;--loss-soft:#fbe2dc;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#161412;--surface:#211e1c;--surface-2:#2a2724;--line:#36322e;--fg:#f3eee7;--muted:#a59c92;--accent:#ff7452;--win:#5fd49b;--loss:#ff6a55;--win-soft:#18302a;--loss-soft:#3a1f1a;color-scheme:dark}}
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.45 system-ui,-apple-system,"Segoe UI",Inter,sans-serif}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding:22px 28px 8px;max-width:1300px;margin:0 auto}
.top h1{margin:0;font-size:1.5rem}.top p{margin:4px 0 0;color:var(--muted)}
.ro{border:1px solid var(--line);border-radius:999px;padding:4px 12px;font-size:.8rem;color:var(--muted);white-space:nowrap}
main{max-width:1300px;margin:0 auto;padding:8px 28px 40px;display:flex;flex-direction:column;gap:16px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:16px;overflow:auto}
.card h2{margin:0 0 10px;font-size:1rem}.muted{color:var(--muted);font-weight:400}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
.kpi{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:12px 14px}
.kpi span{display:block;font-size:.75rem;color:var(--muted);text-transform:uppercase;letter-spacing:.05em}.kpi b{font-size:1.35rem}
.pos{color:var(--win)}.neg{color:var(--loss)}
table{border-collapse:collapse;width:100%;font-size:.9rem}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);white-space:nowrap}
th{font-size:.72rem;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
td.wrap{white-space:normal;min-width:220px;color:var(--muted)}
tbody tr.row{cursor:pointer}tbody tr.row:hover{background:var(--surface-2)}
.thumb{width:72px;height:42px;object-fit:cover;border-radius:6px;border:1px solid var(--line);display:block;background:var(--surface-2)}
#q{width:100%;max-width:360px;margin:0 0 10px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--fg);font:inherit}
.dir{font-size:.8rem;font-weight:600}.dir.Long{color:var(--win)}.dir.Short{color:var(--loss)}
.sheet{position:fixed;inset:0;background:rgb(0 0 0/.55);display:flex;justify-content:center;align-items:stretch;padding:2vh 2vw;z-index:10}
.sheet-in{background:var(--surface);border-radius:14px;width:100%;max-width:1500px;display:flex;flex-direction:column;overflow:hidden}
.sheet-head{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 18px;border-bottom:1px solid var(--line)}
.sheet-head h2{margin:2px 0 0;font-size:1.15rem}.eyebrow{font-size:.75rem;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
.nav{display:flex;gap:6px}.nav button{border:1px solid var(--line);background:var(--surface);color:var(--fg);border-radius:8px;padding:6px 12px;font:inherit;cursor:pointer}
.sheet-body{display:grid;grid-template-columns:minmax(0,1fr) 360px;min-height:0;flex:1;overflow:hidden}
.charts{overflow:auto;padding:14px;display:flex;flex-direction:column;gap:12px;background:var(--surface-2)}
.charts figure{margin:0}.charts img{width:100%;border-radius:8px;cursor:zoom-in;display:block;background:#fff}
.charts figcaption{font-size:.85rem;color:var(--muted);margin-top:4px}
#d-info{overflow:auto;padding:16px;border-left:1px solid var(--line)}
.bigr{font-size:2rem;font-weight:800;margin:0 0 8px}
dl{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;margin:0;font-size:.9rem}dt{color:var(--muted)}dd{margin:0;overflow-wrap:anywhere}
.note{margin-top:14px}.note h4{margin:0 0 4px;font-size:.8rem;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}.note p{margin:0;white-space:pre-wrap}
.tag{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:2px 9px;margin:0 4px 4px 0;font-size:.8rem}
.empty{color:var(--muted);padding:30px;text-align:center}
.zoom{position:fixed;inset:0;background:rgb(0 0 0/.92);display:flex;align-items:center;justify-content:center;z-index:20;cursor:zoom-out}
.zoom img{max-width:96vw;max-height:94vh;object-fit:contain}
.foot{color:var(--muted);font-size:.8rem;text-align:center}
@media (max-width:860px){.sheet-body{grid-template-columns:1fr;overflow:auto}.charts{overflow:visible}#d-info{border-left:0;border-top:1px solid var(--line);overflow:visible}.top,main{padding-left:14px;padding-right:14px}}
`;

  // Runs inside the report. Plain ES2017, no network access (blocked by the CSP above).
  const REPORT_JS = `
(function(){
"use strict";
var D=JSON.parse(document.getElementById("data").textContent);
var $=function(id){return document.getElementById(id);};
var esc=function(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});};
var fmtR=function(r){if(r==null||!isFinite(r))return "–";var n=Math.round(r*100)/100;return (n>0?"+":"")+n+"R";};
var cls=function(r){return r>0.0001?"pos":r<-0.0001?"neg":"";};
function sum(list){var w=0,l=0,b=0,net=0,gw=0,gl=0,n=0,cum=0,peak=0,dd=0;list.forEach(function(t){if(t.r==null)return;n++;net+=t.r;cum+=t.r;peak=Math.max(peak,cum);dd=Math.max(dd,peak-cum);if(t.r>0.05){w++;gw+=t.r;}else if(t.r<-0.05){l++;gl-=t.r;}else b++;});
return {n:n,w:w,l:l,b:b,net:net,wr:w+l?w/(w+l):null,avg:n?net/n:null,pf:gl>0?gw/gl:gw>0?Infinity:null,dd:dd};}
var period=(D.from||D.to)?(D.from||"start")+" to "+(D.to||"today"):"all dates";
$("meta").textContent=(D.owner?D.owner+" · ":"")+D.trades.length+" trades · "+period+" · "+(D.mode==="All"?"all modes":D.mode+" only")+" · exported "+new Date(D.exportedAt).toLocaleString();
var s=sum(D.trades);
var k=function(l,v,c,sub){return '<div class="kpi"><span>'+esc(l)+'</span><b class="'+(c||"")+'">'+esc(v)+'</b>'+(sub?'<div class="muted" style="font-size:.8rem">'+esc(sub)+'</div>':"")+'</div>';};
$("kpis").innerHTML=k("Trades",D.trades.length,"",s.w+"W · "+s.l+"L · "+s.b+" BE")+k("Win rate",s.wr==null?"–":Math.round(s.wr*100)+"%","","excl. breakeven")+k("Avg R",fmtR(s.avg),cls(s.avg),"expectancy")+k("Net R",s.n?fmtR(s.net):"–",cls(s.net))+k("Profit factor",s.pf==null?"–":s.pf===Infinity?"∞":s.pf.toFixed(2))+k("Max drawdown",s.n?"-"+s.dd.toFixed(2)+"R":"–",s.dd>0?"neg":"");
var groups={};D.trades.forEach(function(t){var g=t.setup||"(no setup)";(groups[g]=groups[g]||[]).push(t);});
var rows=Object.keys(groups).map(function(g){var x=sum(groups[g]);x.g=g;x.count=groups[g].length;return x;}).sort(function(a,b){return b.net-a.net;});
$("setups").innerHTML=rows.length?'<table><thead><tr><th>Setup</th><th class="num">Trades</th><th class="num">Win rate</th><th class="num">Avg R</th><th class="num">Net R</th></tr></thead><tbody>'+rows.map(function(r){return "<tr><td>"+esc(r.g)+'</td><td class="num">'+r.count+'</td><td class="num">'+(r.wr==null?"–":Math.round(r.wr*100)+"%")+'</td><td class="num '+cls(r.avg)+'">'+fmtR(r.avg)+'</td><td class="num '+cls(r.net)+'">'+(r.n?fmtR(r.net):"–")+"</td></tr>";}).join("")+"</tbody></table>":'<p class="empty">No trades.</p>';
var order=D.trades.slice().reverse(),shown=order,cur=-1;
function renderList(){$("count").textContent="("+shown.length+")";
$("list").innerHTML=shown.length?'<table><thead><tr><th>Chart</th><th>Trade</th><th>Direction</th><th>Setup</th><th class="num">R</th><th>Key takeaway</th></tr></thead><tbody>'+shown.map(function(t,i){var c=t.charts[0];return '<tr class="row" data-i="'+i+'"><td>'+(c?'<img class="thumb" alt="" src="'+D.charts[c.id]+'">':'<span class="thumb"></span>')+"</td><td><b>"+esc(t.name)+'</b><div class="muted" style="font-size:.8rem">'+esc(t.mode)+'</div></td><td><span class="dir '+esc(t.direction)+'">'+esc(t.direction||"–")+"</span></td><td>"+esc(t.setup||"–")+'</td><td class="num '+cls(t.r)+'"><b>'+fmtR(t.r)+'</b></td><td class="wrap">'+esc(t.takeaways)+"</td></tr>";}).join("")+"</tbody></table>":'<p class="empty">No trades match.</p>';}
function open(i){cur=i;var t=shown[i];if(!t)return;
$("d-eyebrow").textContent=[t.mode,t.date].filter(Boolean).join(" · ");$("d-title").textContent=t.name;
$("d-charts").innerHTML=t.charts.length?t.charts.map(function(c,j){return '<figure><img alt="Chart '+(j+1)+'" src="'+D.charts[c.id]+'"><figcaption>'+esc((j+1)+". "+(c.caption||"Chart"))+"</figcaption></figure>";}).join(""):'<p class="empty">No chart attached.</p>';
$("d-info").innerHTML='<p class="bigr '+cls(t.r)+'">'+(t.r===0?"BE · 0R":fmtR(t.r))+"</p><dl>"+t.details.map(function(d){return "<dt>"+esc(d[0])+"</dt><dd>"+esc(d[1])+"</dd>";}).join("")+"</dl>"+
(t.tags.length?'<div class="note"><h4>Mistakes / tags</h4>'+t.tags.map(function(g){return '<span class="tag">'+esc(g)+"</span>";}).join("")+"</div>":"")+
(t.takeaways?'<div class="note"><h4>Key takeaways</h4><p>'+esc(t.takeaways)+"</p></div>":"")+(t.notes?'<div class="note"><h4>Notes</h4><p>'+esc(t.notes)+"</p></div>":"");
$("d-prev").disabled=i<=0;$("d-next").disabled=i>=shown.length-1;$("sheet").hidden=false;$("d-charts").scrollTop=0;}
function close(){$("sheet").hidden=true;cur=-1;}
$("list").addEventListener("click",function(e){var r=e.target.closest("tr.row");if(r)open(Number(r.dataset.i));});
$("d-prev").onclick=function(){open(cur-1);};$("d-next").onclick=function(){open(cur+1);};$("d-close").onclick=close;
$("sheet").addEventListener("click",function(e){if(e.target===$("sheet"))close();});
$("d-charts").addEventListener("click",function(e){if(e.target.tagName==="IMG"){$("zoom-img").src=e.target.src;$("zoom").hidden=false;}});
$("zoom").onclick=function(){$("zoom").hidden=true;};
document.addEventListener("keydown",function(e){if(!$("zoom").hidden){if(e.key==="Escape")$("zoom").hidden=true;return;}if($("sheet").hidden)return;if(e.key==="Escape")close();if(e.key==="ArrowLeft"&&cur>0)open(cur-1);if(e.key==="ArrowRight"&&cur<shown.length-1)open(cur+1);});
$("q").addEventListener("input",function(){var q=this.value.trim().toLowerCase();shown=!q?order:order.filter(function(t){return [t.name,t.setup,t.takeaways,t.notes,t.tags.join(" "),t.details.map(function(d){return d[1];}).join(" ")].join(" ").toLowerCase().indexOf(q)>=0;});renderList();});
renderList();
})();
`;

  /* ---------- Export dialog ---------- */
  let dlg = null;
  function dialog() {
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.className = "review-share";
    dlg.setAttribute("aria-label", "Share for review");
    dlg.innerHTML = `
      <form method="dialog" class="rs-form">
        <h2>Share for review</h2>
        <p class="muted small">Creates one HTML file with your trades, stats and chart images. Your reviewer opens it in any browser, even offline. It is read-only and holds no GitHub token.</p>
        <div class="rs-grid">
          <label${window.ITJ_EDITION === "public" ? " hidden" : ""}>Journal<select id="rs-book"><option value="indices">Indices</option><option value="crypto">Crypto</option></select></label>
          <label>From<input type="date" id="rs-from"></label>
          <label>To<input type="date" id="rs-to"></label>
          <label>Mode<select id="rs-mode"><option>All</option><option>Live</option><option>Demo</option><option>Backtest</option></select></label>
        </div>
        <div class="chips" id="rs-quick">
          <button type="button" class="chip-btn" data-days="7">Last 7 days</button>
          <button type="button" class="chip-btn" data-days="30">Last 30 days</button>
          <button type="button" class="chip-btn" data-days="0">All dates</button>
        </div>
        <label class="rs-check"><input type="checkbox" id="rs-charts" checked> Include chart images</label>
        <p class="rs-count" id="rs-count"></p>
        <div class="row rs-actions">
          <button class="btn ghost" value="cancel" type="submit">Cancel</button>
          <button class="btn primary" type="button" id="rs-go">Download review file</button>
        </div>
      </form>`;
    document.body.appendChild(dlg);
    const style = document.createElement("style");
    style.textContent = `
      dialog.review-share { width: min(520px, 94vw); max-height: 90vh; padding: 0; border-radius: 14px; margin: auto; background: var(--surface); color: var(--fg); border: 1px solid var(--line); box-shadow: var(--shadow); }
      dialog.review-share::backdrop { background: rgb(8 10 16 / 0.55); }
      .review-share .rs-form { padding: 20px; display: flex; flex-direction: column; gap: 12px; }
      .review-share h2 { margin: 0; font-size: 1.15rem; }
      .review-share p { margin: 0; }
      .review-share .rs-grid { display: grid; grid-template-columns: 1fr 1fr 1fr 1fr; gap: 10px; }
      @media (max-width: 480px) { .review-share .rs-grid { grid-template-columns: 1fr 1fr; } }
      .review-share .chips { display: flex; gap: 6px; flex-wrap: wrap; }
      .review-share .rs-check { flex-direction: row; align-items: center; gap: 8px; color: var(--fg); font-size: 0.9rem; }
      .review-share .rs-check input { width: auto; }
      .review-share .rs-count { font-weight: 600; }
      .review-share .rs-actions { justify-content: flex-end; }`;
    document.head.appendChild(style);
    const $ = (id) => dlg.querySelector("#" + id);
    const opts = () => ({ book: $("rs-book").value, from: $("rs-from").value, to: $("rs-to").value, mode: $("rs-mode").value, charts: $("rs-charts").checked });
    const count = () => {
      const list = filtered(opts());
      const imgs = list.reduce((n, t) => n + (t.charts || []).length, 0);
      $("rs-count").textContent = list.length + " trade" + (list.length === 1 ? "" : "s") + (opts().charts ? " · " + imgs + " chart image" + (imgs === 1 ? "" : "s") : "");
      $("rs-go").disabled = !list.length;
    };
    dlg.addEventListener("input", count);
    dlg.addEventListener("change", count);
    $("rs-quick").addEventListener("click", (e) => {
      const b = e.target.closest("[data-days]");
      if (!b) return;
      const days = Number(b.dataset.days);
      if (!days) { $("rs-from").value = ""; $("rs-to").value = ""; }
      else { const d = new Date(); d.setDate(d.getDate() - days + 1); $("rs-from").value = d.toISOString().slice(0, 10); $("rs-to").value = today(); }
      count();
    });
    $("rs-go").addEventListener("click", async () => {
      $("rs-go").disabled = true;
      toast("Building review file…");
      try {
        const o = opts();
        const { html, count: n, images } = await build(o);
        const name = (o.book === "crypto" ? "crypto-journal-review-" : "trading-journal-review-") + (o.mode === "All" ? "" : o.mode.toLowerCase() + "-") + (o.from || o.to ? (o.from || "start") + "_to_" + (o.to || today()) : today()) + ".html";
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
        a.download = name;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        toast("Review file ready: " + n + " trades, " + images + " images");
        dlg.close();
      } catch (e) { toast("Couldn't build the review file: " + e.message, 6000); }
      $("rs-go").disabled = false;
    });
    dlg._count = count;
    return dlg;
  }

  function openShare() {
    const d = dialog();
    d.querySelector("#rs-book").value = ITJ.journal.book();
    d._count();
    d.showModal();
  }

  ITJ.shareForReview = openShare;
  ITJ.buildReview = build; // used by tests
  document.addEventListener("click", (e) => { if (e.target.closest("#btn-share-review")) openShare(); });
})();
