// QuoteGuard dashboard (zero dependencies, node:http).
// Serves one page: run a check from the form, see the latest verdict as a
// hero, and browse recent checks with their CoinGecko/Jupiter sources.
// Data by CoinGecko API.
//
//   node src/dashboard.mjs            (port 8787, or QUOTEGUARD_PORT)
//   open http://localhost:8787

import { createServer } from "node:http";
import { config } from "./config.mjs";
import { checkQuote, summarize } from "./engine.mjs";
import { loadHistory, saveCheck } from "./store.mjs";

const REPO_URL = "https://github.com/shasaderu/quoteguard";
const PROFILE_URL = "https://superteam.fun/earn/t/shiroshaif";
const COINGECKO_API_URL = "https://www.coingecko.com/en/api";

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>QuoteGuard — pre-trade price check for Solana agent trades</title>
<style>
:root{
  --bg:#0a0f1e; --card:#101a30; --card2:#0c1425; --line:#1f2d4a; --line2:#2a3c5f;
  --txt:#eaf0fa; --mut:#94a3bd; --mut2:#6b7d9c;
  --accent:#10b981; --accent2:#34d399; --accent-dk:#059669;
  --pass:#22c55e; --pass-tx:#4ade80; --flag:#f59e0b; --flag-tx:#fbbf24; --block:#ef4444; --block-tx:#f87171;
  --link:#5eead4;
}
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(1100px 500px at 50% -10%,#12203f 0%,var(--bg) 60%);background-color:var(--bg);color:var(--txt);font:15px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--link);text-decoration:none}a:hover{text-decoration:underline}
/* --- top bar --- */
.topbar{position:sticky;top:0;z-index:10;background:rgba(10,15,30,.88);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.topbar-in{max-width:920px;margin:0 auto;padding:12px 20px;display:flex;align-items:center;gap:16px}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:19px;letter-spacing:-.02em;color:var(--txt)}
.brand svg{width:30px;height:30px;flex:none}
.brand .tag{font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--accent2);background:rgba(16,185,129,.12);border:1px solid rgba(16,185,129,.35);border-radius:999px;padding:3px 9px;margin-left:2px}
nav{margin-left:auto;display:flex;gap:18px;font-size:14px;font-weight:600}
nav a{color:var(--mut)}nav a:hover{color:var(--txt);text-decoration:none}
/* --- layout --- */
.wrap{max-width:920px;margin:0 auto;padding:34px 20px 40px}
.hero h1{font-size:34px;line-height:1.15;letter-spacing:-.03em;margin:6px 0 10px}
.eyebrow{font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--accent2);margin:0}
.sub{color:var(--mut);font-size:16px;max-width:640px;margin:0 0 18px}
.sub b{color:var(--txt)}
.badges{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 26px}
.trust{display:inline-flex;align-items:center;gap:7px;font-size:13px;font-weight:600;color:#d1fae5;background:rgba(16,185,129,.10);border:1px solid rgba(16,185,129,.30);border-radius:999px;padding:6px 12px}
.trust .tick{color:var(--accent2);font-weight:800}
/* --- stats --- */
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:0 0 22px}
.stat{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px}
.stat .n{font-size:26px;font-weight:800;letter-spacing:-.02em;line-height:1.1}
.stat .l{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--mut);margin-top:2px}
.stat .s{font-size:12px;color:var(--mut2);margin-top:1px}
/* --- cards --- */
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px;margin:16px 0}
.card-head{display:flex;align-items:baseline;gap:10px;margin-bottom:14px}
.card-head h2{font-size:18px;margin:0;letter-spacing:-.01em}
.card-head .hint{font-size:13px;color:var(--mut)}
label{display:block;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--mut);margin:0 0 6px}
input{width:100%;padding:12px 14px;border-radius:10px;border:1px solid var(--line2);background:var(--card2);color:var(--txt);font-size:16px;font-weight:600}
input:focus{outline:2px solid var(--accent);outline-offset:1px;border-color:var(--accent)}
.pair{display:grid;grid-template-columns:1fr 44px 1fr;gap:10px;align-items:end}
.swap{align-self:end;width:44px;height:48px;border-radius:12px;border:1px solid var(--line2);background:var(--card2);color:var(--accent2);font-size:20px;cursor:pointer}
.swap:hover{border-color:var(--accent)}
.quick{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:14px 0 4px;font-size:13px;color:var(--mut)}
.quick button{border:1px solid var(--line2);background:transparent;color:var(--txt);border-radius:999px;padding:5px 12px;font-size:13px;font-weight:600;cursor:pointer}
.quick button:hover{border-color:var(--accent);color:var(--accent2)}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:12px}
.primary{display:block;width:100%;margin-top:18px;background:var(--accent-dk);color:#fff;border:0;border-radius:12px;padding:14px;font-size:16px;font-weight:700;cursor:pointer;letter-spacing:.01em}
.primary:hover{background:var(--accent)}
.primary:disabled{opacity:.6;cursor:wait}
/* --- verdict hero --- */
.hero-verdict{border-radius:16px;padding:22px;margin:16px 0;border:1px solid}
.hero-verdict.PASS{background:linear-gradient(135deg,rgba(34,197,94,.16),rgba(34,197,94,.04));border-color:rgba(34,197,94,.45)}
.hero-verdict.FLAG{background:linear-gradient(135deg,rgba(245,158,11,.16),rgba(245,158,11,.04));border-color:rgba(245,158,11,.45)}
.hero-verdict.BLOCK{background:linear-gradient(135deg,rgba(239,68,68,.16),rgba(239,68,68,.04));border-color:rgba(239,68,68,.45)}
.hero-verdict .v-word{font-size:44px;font-weight:900;letter-spacing:-.03em;line-height:1}
.hero-verdict.PASS .v-word{color:var(--pass-tx)}.hero-verdict.FLAG .v-word{color:var(--flag-tx)}.hero-verdict.BLOCK .v-word{color:var(--block-tx)}
.hero-verdict .v-gap{font-size:22px;font-weight:800;margin-top:4px}
.hero-verdict .v-pair{font-size:16px;font-weight:700;margin-top:2px}
.hero-verdict .v-meta{color:var(--mut);font-size:13px;margin-top:8px}
.kv{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:14px}
.kv>div{background:rgba(10,15,30,.55);border:1px solid var(--line);border-radius:10px;padding:9px 11px}
.kv .k{font-size:11px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--mut)}
.kv .v{font-size:15px;font-weight:700;margin-top:1px;word-break:break-word}
.reasons{margin:12px 0 0;padding:0;list-style:none}
.reasons li{padding:5px 0 5px 20px;position:relative;color:#dbe4f3}
.reasons li:before{content:"•";position:absolute;left:4px;color:var(--accent2)}
details{margin-top:12px}details summary{cursor:pointer;color:var(--mut);font-size:13px}
pre{background:var(--card2);border:1px solid var(--line);border-radius:10px;padding:12px;overflow:auto;font-size:12.5px;line-height:1.55;margin:10px 0 0;white-space:pre-wrap;word-break:break-word}
/* --- history --- */
.section-title{font-size:20px;letter-spacing:-.01em;margin:30px 0 4px}
.section-sub{color:var(--mut);font-size:13px;margin:0 0 6px}
.hist{padding:18px 20px}
.hist-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.badge{display:inline-block;padding:3px 11px;border-radius:999px;font-weight:800;font-size:12px;letter-spacing:.05em}
.badge.PASS{background:rgba(34,197,94,.16);color:var(--pass-tx);border:1px solid rgba(34,197,94,.45)}
.badge.FLAG{background:rgba(245,158,11,.16);color:var(--flag-tx);border:1px solid rgba(245,158,11,.45)}
.badge.BLOCK{background:rgba(239,68,68,.16);color:var(--block-tx);border:1px solid rgba(239,68,68,.45)}
.hist-pair{font-weight:700;font-size:15px}
.hist-time{margin-left:auto;font-size:12.5px;color:var(--mut2)}
.hist-gap{font-size:14px;margin:10px 0 2px}.hist-gap b{font-size:17px}
.route-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 2px}
.vchip{font-size:12px;font-weight:600;color:#c7d2e8;background:var(--card2);border:1px solid var(--line);border-radius:999px;padding:3px 10px}
.mints{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:var(--mut2);margin:8px 0 0}
.srcs{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px;align-items:center}
.srcs .lbl{font-size:12px;color:var(--mut);font-weight:700;letter-spacing:.05em;text-transform:uppercase;margin-right:2px}
.schip{font-size:12px;font-weight:700;border-radius:999px;padding:4px 11px;border:1px solid}
.schip.cg{color:#a7f3d0;background:rgba(16,185,129,.10);border-color:rgba(16,185,129,.35)}
.schip.jup{color:#bae6fd;background:rgba(56,189,248,.10);border-color:rgba(56,189,248,.35)}
.schip:hover{text-decoration:none;filter:brightness(1.2)}
.empty{color:var(--mut)}
.err{color:var(--block-tx);font-weight:600}
/* --- footer --- */
.foot{border-top:1px solid var(--line);margin-top:34px;padding-top:18px;color:var(--mut);font-size:13px}
.foot .links{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:8px}
.foot .links a{font-weight:600}
@media(max-width:640px){.hero h1{font-size:27px}.stats{grid-template-columns:1fr 1fr}.kv{grid-template-columns:1fr 1fr}.pair{grid-template-columns:1fr;}.swap{width:100%;height:38px}.row2{grid-template-columns:1fr}nav .opt{display:none}}
</style></head><body>
<header class="topbar"><div class="topbar-in">
<a class="brand" href="${REPO_URL}" target="_blank" rel="noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="sg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#34d399"/><stop offset="1" stop-color="#0ea5a5"/></linearGradient></defs><path d="M12 1.8l8 3.1v6.1c0 5.1-3.4 9.5-8 11.2C7.4 20.5 4 16.1 4 11V4.9l8-3.1z" fill="url(#sg)"/><path d="M8.3 12.1l2.5 2.5 4.9-5.4" stroke="#052e1b" stroke-width="2.1" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>QuoteGuard <span class="tag">Solana · AI Agents</span></a>
<nav><a href="${REPO_URL}" target="_blank" rel="noreferrer">GitHub</a><a href="${PROFILE_URL}" target="_blank" rel="noreferrer">Superteam</a><a href="${COINGECKO_API_URL}" target="_blank" rel="noreferrer" class="opt">CoinGecko API</a></nav>
</div></header>
<div class="wrap">
<section class="hero">
<p class="eyebrow">CoinGecko × Superteam · Long Tail Hackathon</p>
<h1>Check the price before your agent trades.</h1>
<p class="sub">QuoteGuard compares a live <b>Jupiter quote</b> against the live <b>CoinGecko market price</b> and returns a grounded verdict — <b>PASS / FLAG / BLOCK</b>. Every number is cited to its source.</p>
<div class="badges">
<span class="trust"><span class="tick">✓</span> Read-only — never trades</span>
<span class="trust"><span class="tick">✓</span> No wallet connection needed</span>
<span class="trust"><span class="tick">✓</span> Data by CoinGecko API</span>
</div>
</section>
<section class="stats" id="stats"></section>
<section class="card"><div class="card-head"><h2>New check</h2><span class="hint">Live Jupiter quote vs CoinGecko price</span></div>
<form id="f">
<div class="pair">
<div><label for="in">From token</label><input id="in" name="input" value="SOL" required autocomplete="off" spellcheck="false"></div>
<button type="button" class="swap" id="swap" title="Swap direction">⇅</button>
<div><label for="out">To token</label><input id="out" name="output" value="USDC" required autocomplete="off" spellcheck="false"></div>
</div>
<div class="quick">Popular pairs:
<button type="button" data-in="SOL" data-out="USDC" data-amt="1">SOL → USDC</button>
<button type="button" data-in="BONK" data-out="USDC" data-amt="10000000000">BONK → USDC</button>
<button type="button" data-in="WIF" data-out="USDC" data-amt="10">WIF → USDC</button>
<button type="button" data-in="USDC" data-out="SOL" data-amt="50">USDC → SOL</button>
</div>
<div class="row2">
<div><label for="amt">Amount</label><input id="amt" name="amountHuman" value="1" required inputmode="decimal"></div>
<div><label for="slip">Slippage (bps)</label><input id="slip" name="slippageBps" value="50" inputmode="numeric"></div>
</div>
<button class="primary" type="submit" id="run">▶&nbsp; Run check</button>
</form><div id="out"></div></section>
<section id="latest"></section>
<h2 class="section-title">Recent checks</h2>
<p class="section-sub">Every verdict below is a real stored check — click a source chip to see where each number came from.</p>
<div id="history"><p class="empty">Loading…</p></div>
<footer class="foot">
<div>Data by <a href="${COINGECKO_API_URL}" target="_blank" rel="noreferrer">CoinGecko API</a> · Quotes by <a href="https://jup.ag" target="_blank" rel="noreferrer">Jupiter</a> · Built for the <b>CoinGecko × Superteam Long Tail Hackathon — AI Agents track</b>.</div>
<div class="links"><a href="${REPO_URL}" target="_blank" rel="noreferrer">GitHub — shasaderu/quoteguard</a><a href="${PROFILE_URL}" target="_blank" rel="noreferrer">Superteam profile — @shiroshaif</a><a href="${COINGECKO_API_URL}" target="_blank" rel="noreferrer">CoinGecko API docs</a></div>
</footer>
</div><script>
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function shortMint(m){m=String(m||'');return m.length>12?m.slice(0,4)+'…'+m.slice(-4):m}
function fmtTime(iso){var d=new Date(iso);if(isNaN(d))return esc(iso);var M=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];return d.getUTCDate()+' '+M[d.getUTCMonth()]+' '+d.getUTCFullYear()+' · '+String(d.getUTCHours()).padStart(2,'0')+':'+String(d.getUTCMinutes()).padStart(2,'0')+' UTC'}
function fmtUsd(v){if(!Number.isFinite(v))return '?';if(v>=1000)return '$'+Math.round(v).toLocaleString();if(v>=1)return '$'+v.toFixed(4);if(v>=0.01)return '$'+v.toFixed(6);return '$'+v.toPrecision(3)}
function srcChips(c){
  var seen={};var out=[];
  (c.sources||[]).forEach(function(s){
    var isJup=s.kind.indexOf('jupiter')===0;
    var label=isJup?'Jupiter quote':(s.kind.indexOf('pool')>=0?'CoinGecko · onchain pool':'CoinGecko · onchain token');
    var cls=isJup?'jup':'cg';
    if(seen[label])return;seen[label]=1;
    var href=s.url||(isJup?'https://jup.ag':'https://www.coingecko.com/en/api');
    var title=esc((s.token?('Token: '+s.token+' · '):'')+(s.endpoint||''));
    out.push('<a class="schip '+cls+'" href="'+esc(href)+'" target="_blank" rel="noreferrer" title="'+title+'">'+esc(label)+'</a>');
  });
  return out.join('');
}
function heroHtml(c,title){
  var gap=c.gapPct>=0?'+':'';
  var kv='<div class="kv">'
    +'<div><div class="k">CoinGecko price</div><div class="v">'+esc(fmtUsd(c.prices.coingeckoInputUsd))+' / '+esc(c.input.symbol)+'</div></div>'
    +'<div><div class="k">Quote-implied</div><div class="v">'+esc(fmtUsd(c.prices.quoteImpliedInputUsd))+' / '+esc(c.input.symbol)+'</div></div>'
    +'<div><div class="k">Shortfall</div><div class="v">'+esc(fmtUsd(c.shortfallUsd))+'</div></div>'
    +'<div><div class="k">Price impact</div><div class="v">'+(c.priceImpactPct==null?'?':Number(c.priceImpactPct).toPrecision(2)+'%')+'</div></div></div>';
  var reasons='<ul class="reasons">'+c.reasons.map(function(r){return '<li>'+esc(r)+'</li>'}).join('')+'</ul>';
  var route=(c.route.venues&&c.route.venues.length)?'<div class="route-chips">'+c.route.venues.map(function(v){return '<span class="vchip">'+esc(v)+'</span>'}).join('<span style="color:var(--mut2)">→</span>')+'</div>':'';
  return '<div class="hero-verdict '+c.verdict+'">'
    +(title?'<div style="font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--mut)">'+esc(title)+'</div>':'')
    +'<div class="v-word">'+c.verdict+'</div>'
    +'<div class="v-gap">gap '+gap+c.gapPct.toFixed(2)+'%</div>'
    +'<div class="v-pair">'+esc(c.input.amountHuman)+' '+esc(c.input.symbol)+' → '+esc(c.output.amountHuman.toFixed(6))+' '+esc(c.output.symbol)+'</div>'
    +'<div class="v-meta">'+esc(fmtTime(c.checkedAt))+' · '+(c.route.hops||1)+' hop'+((c.route.hops||1)>1?'s':'')+' · slippage '+esc(c.route.slippageBps)+' bps</div>'
    +kv+reasons+route
    +'<div class="srcs"><span class="lbl">Sources</span>'+srcChips(c)+'</div>'
    +'</div>';
}
function histCard(c){
  var gap=c.gapPct>=0?'+':'';
  var route=(c.route.venues&&c.route.venues.length)?'<div class="route-chips">'+c.route.venues.map(function(v){return '<span class="vchip">'+esc(v)+'</span>'}).join('<span style="color:var(--mut2)">→</span>')+'</div>':'';
  var reasons='<ul class="reasons">'+c.reasons.slice(0,3).map(function(r){return '<li>'+esc(r)+'</li>'}).join('')+'</ul>';
  return '<div class="card hist"><div class="hist-top"><span class="badge '+c.verdict+'">'+c.verdict+'</span>'
    +'<span class="hist-pair">'+esc(c.input.amountHuman)+' '+esc(c.input.symbol)+' → '+esc(c.output.amountHuman.toFixed(6))+' '+esc(c.output.symbol)+'</span>'
    +'<span class="hist-time">'+esc(fmtTime(c.checkedAt))+'</span></div>'
    +'<div class="hist-gap">Gap <b>'+gap+c.gapPct.toFixed(2)+'%</b> · impact '+(c.priceImpactPct==null?'?':Number(c.priceImpactPct).toPrecision(2))+'% · shortfall '+esc(fmtUsd(c.shortfallUsd))+'</div>'
    +route+reasons
    +'<div class="mints">'+esc(c.input.symbol)+' '+esc(shortMint(c.input.mint))+' → '+esc(c.output.symbol)+' '+esc(shortMint(c.output.mint))+'</div>'
    +'<div class="srcs"><span class="lbl">Sources</span>'+srcChips(c)+'</div></div>';
}
function statsHtml(h){
  if(!h.length)return '';
  var pass=h.filter(function(c){return c.verdict==='PASS'}).length;
  var worst=h.reduce(function(a,c){return Math.abs(c.gapPct)>Math.abs(a.gapPct)?c:a},h[0]);
  var card=function(n,l,s){return '<div class="stat"><div class="n">'+n+'</div><div class="l">'+l+'</div><div class="s">'+s+'</div></div>'};
  return card(h.length,'Checks run','stored on this dashboard')
    +card(Math.round(pass/h.length*100)+'%','PASS rate',pass+' of '+h.length+' checks passed')
    +card((worst.gapPct>=0?'+':'')+worst.gapPct.toFixed(2)+'%','Worst gap',worst.input.symbol+' → '+worst.output.symbol+' · '+worst.verdict);
}
async function load(){
  var r=await fetch('/api/history');var h=await r.json();
  document.getElementById('stats').innerHTML=statsHtml(h);
  document.getElementById('latest').innerHTML=h.length?heroHtml(h[0],'Latest check'):'';
  document.getElementById('history').innerHTML=h.length?h.map(histCard).join(''):'<p class="empty">No checks yet — run one above.</p>';
}
document.getElementById('swap').addEventListener('click',function(){
  var a=document.getElementById('in'),b=document.getElementById('out');var t=a.value;a.value=b.value;b.value=t;
});
document.querySelectorAll('.quick button').forEach(function(btn){
  btn.addEventListener('click',function(){
    document.getElementById('in').value=btn.dataset.in;
    document.getElementById('out').value=btn.dataset.out;
    document.getElementById('amt').value=btn.dataset.amt;
  });
});
document.getElementById('f').addEventListener('submit',async function(e){
  e.preventDefault();
  var fd=new FormData(e.target);var out=document.getElementById('out');var btn=document.getElementById('run');
  btn.disabled=true;out.innerHTML='<p class="empty">Checking live…</p>';
  try{
    var r=await fetch('/api/check',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.fromEntries(fd))});
    var j=await r.json();
    if(!r.ok){out.innerHTML='<p class="err">Error: '+esc(j.error||'check failed')+'</p>';return;}
    out.innerHTML=heroHtml(j.result,'Your check')+'<details><summary>Full text summary</summary><pre>'+esc(j.text)+'</pre></details>';
    load();
  }catch(err){out.innerHTML='<p class="err">Error: '+esc(err.message)+'</p>';}
  finally{btn.disabled=false;}
});
load();
</script></body></html>`;

const server = createServer(async (req, res) => {
  try {
    if (req.url === "/" || req.url === "/index.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(PAGE);
    }
    if (req.url === "/api/history") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(await loadHistory()));
    }
    if (req.url === "/api/check" && req.method === "POST") {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
      const result = await checkQuote({
        input: body.input,
        output: body.output,
        amountHuman: body.amountHuman,
        amount: body.amount,
        slippageBps: Number(body.slippageBps || 50),
      });
      await saveCheck(result);
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ text: summarize(result), result }));
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "not found" }));
  } catch (err) {
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: err.message }));
  }
});

server.listen(config.dashboardPort, () => {
  console.log(`QuoteGuard dashboard: http://localhost:${config.dashboardPort}`);
});
