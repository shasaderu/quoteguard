// QuoteGuard dashboard (zero dependencies, node:http).
// Serves one page: run a check from the form, see recent checks with verdicts
// and their CoinGecko/Jupiter sources. Data by CoinGecko API.
//
//   node src/dashboard.mjs            (port 8787, or QUOTEGUARD_PORT)
//   open http://localhost:8787

import { createServer } from "node:http";
import { config } from "./config.mjs";
import { checkQuote, summarize } from "./engine.mjs";
import { loadHistory, saveCheck } from "./store.mjs";

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>QuoteGuard — pre-trade price check for Solana agent trades</title>
<style>
:root{--bg:#0d1117;--card:#161b22;--line:#30363d;--txt:#e6edf3;--mut:#8b949e;--pass:#3fb950;--flag:#d29922;--block:#f85149}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--txt);font:15px/1.55 system-ui,sans-serif}
.wrap{max-width:880px;margin:0 auto;padding:28px 18px 60px}
h1{font-size:26px;margin:0 0 4px}.sub{color:var(--mut);margin:0 0 20px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px;margin:14px 0}
label{display:block;font-size:13px;color:var(--mut);margin:10px 0 4px}
input,select{width:100%;padding:10px;border-radius:8px;border:1px solid var(--line);background:#0d1117;color:var(--txt);font-size:15px}
button{background:#1f6feb;color:#fff;border:0;border-radius:8px;padding:11px 18px;font-size:15px;cursor:pointer;margin-top:14px}
button:hover{background:#388bfd}
.badge{display:inline-block;padding:2px 10px;border-radius:999px;font-weight:700;font-size:13px}
.PASS{background:var(--pass);color:#04160a}.FLAG{background:var(--flag);color:#241a00}.BLOCK{background:var(--block);color:#2b0000}
.meta{color:var(--mut);font-size:13px}.mono{font-family:ui-monospace,monospace;font-size:13px;word-break:break-all}
pre{background:#0d1117;border:1px solid var(--line);border-radius:8px;padding:12px;overflow:auto;font-size:13px}
.foot{color:var(--mut);font-size:13px;margin-top:28px}
a{color:#58a6ff}.empty{color:var(--mut)}
</style></head><body><div class="wrap">
<h1>🛡️ QuoteGuard</h1>
<p class="sub">Pre-trade price check for Solana agent trades. A Jupiter quote is compared against the live CoinGecko onchain price — <b>PASS / FLAG / BLOCK</b>, every number cited. Read-only: nothing is ever traded.</p>
<div class="card"><form id="f">
<label>From token (symbol or mint)</label><input name="input" value="SOL" required>
<label>To token (symbol or mint)</label><input name="output" value="USDC" required>
<label>Amount (human units, e.g. 1 = 1 SOL)</label><input name="amountHuman" value="1" required>
<label>Slippage (bps)</label><input name="slippageBps" value="50">
<button type="submit">Run check</button></form><div id="out"></div></div>
<h2>Recent checks</h2><div id="history"><p class="empty">Loading…</p></div>
<p class="foot">Data by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko API</a> · Quotes by Jupiter · QuoteGuard is a hackathon project for the Superteam Long Tail AI Agents track.</p>
</div><script>
async function load(){const r=await fetch('/api/history');const h=await r.json();
document.getElementById('history').innerHTML=h.length?h.map(c=>'<div class="card"><span class="badge '+c.verdict+'">'+c.verdict+'</span> <b>'+c.input.amountHuman+' '+c.input.symbol+' → '+c.output.amountHuman.toFixed(6)+' '+c.output.symbol+'</b><p class="meta">'+c.checkedAt+' · gap '+c.gapPct.toFixed(3)+'% · impact '+(c.priceImpactPct==null?'?':Number(c.priceImpactPct).toPrecision(2))+'% · route '+(c.route.venues.join(' → ')||'direct')+'</p>'+c.reasons.map(x=>'<div>• '+x+'</div>').join('')+'<p class="meta">Sources: '+c.sources.map(s=>s.kind+' <span class="mono">'+(s.endpoint||'')+'</span>').join(' · ')+'</p></div>').join(''):'<p class="empty">No checks yet — run one above.</p>'}
document.getElementById('f').addEventListener('submit',async e=>{e.preventDefault();
const fd=new FormData(e.target);const out=document.getElementById('out');out.innerHTML='<p>Checking live…</p>';
const r=await fetch('/api/check',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.fromEntries(fd))});
const j=await r.json();out.innerHTML=r.ok?'<pre>'+j.text+'</pre>':'<p style="color:#f85149">Error: '+j.error+'</p>';load()});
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
