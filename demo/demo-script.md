# QuoteGuard — demo video script (≤ 3 minutes)

Target: a judge who has never seen the project. One story: an agent about to
swap blind, QuoteGuard checks first. Every number on screen is from a live
run on 11 Dec 2026 — nothing staged.

## 0:00–0:20 — The problem
- "AI agents trade on Solana all day. They take a Jupiter quote and trust it."
- "But a quote can fill far from the real market price — and the agent never
  knows. On 11 Dec, a 10-billion BONK quote came back $114.56 below the
  CoinGecko market value, across 4 hops."
- Show: title card / dashboard.

## 0:20–0:55 — The CLI check (live)
- Run: `node src/cli.mjs check --in SOL --out USDC --amount-human 1`
- Read the output out loud: PASS, 58.256508 USDC, gap +0.486%, price impact
  0.00012%, route BisonFi, shortfall -$0.28.
- Point at the sources line: every number cites its CoinGecko/Jupiter
  endpoint. "Nothing here is invented."
- Show: terminal (screenshot 02-cli.png / live terminal).

## 0:55–1:25 — The big-size case (why it matters)
- Run: `node src/cli.mjs check --in BONK --out USDC --amount-human 10000000000`
- "Same command, bigger size: the onchain gap -0.611% would FLAG on its own —
  but the CoinGecko market price puts the gap at -0.467%, so the verdict
  softens to PASS. The agent sees the disagreement BEFORE trading — that's
  the whole product."
- "And the guard does flag when the market agrees: the dashboard history
  holds a real FLAG from earlier today — 10B BONK, gap -0.56%, shortfall
  $103.53, 03:25 UTC."
- Mention exit codes: 0 PASS / 1 FLAG / 2 BLOCK, so an agent can gate itself.

## 1:25–1:55 — The honest bit (grounding)
- "CoinGecko's onchain BONK price ($0.00000188) sat above the market price
  ($0.00000187) while the market moved — and earlier onchain SOL lagged the
  market by ~1% while SOL fell. A naive guard would block good trades on a
  stale reference."
- Show the disagreement lines in the output: onchain vs market gap, verdict
  softened to PASS, reason stated. "QuoteGuard reports the disagreement
  instead of hiding it."

## 1:55–2:25 — MCP + dashboard
- MCP: `quoteguard_check` called by an agent, same verdict back as JSON.
- Dashboard: `node src/dashboard.mjs` — run a check in the form, history
  shows verdicts, gaps, routes and sources. "Data by CoinGecko API" on the page.

## 2:25–2:50 — How to run + close
- "Node 22, zero dependencies, no keys needed to start. Add a CoinGecko
  Analyst key in .env and the long tail unlocks."
- "Read-only: it prices routes, it never trades."
- Close on repo URL + "built for the Long Tail AI Agents track."

## Recording notes
- Record terminal + browser at 1280×720. Keep each command's output on
  screen long enough to read. Do not edit the numbers.
- If live prices move between takes, that is fine — say the numbers are live.
