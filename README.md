# 🛡️ QuoteGuard

**Pre-trade price check for Solana agent trades.** AI trading agents swap on
Solana through Jupiter — but a quote can fill far from the real market price.
QuoteGuard compares a live Jupiter quote against the live CoinGecko price and
returns a grounded verdict — **PASS / FLAG / BLOCK** — with every number cited
to the CoinGecko or Jupiter endpoint it came from.

Built for the **Superteam Long Tail hackathon, AI Agents track**
(CoinGecko API × Superteam). Author: [shasaderu](https://superteam.fun/earn/t/shiroshaif).

> **Read-only by design.** QuoteGuard prices routes. It never signs, never
> swaps, never moves funds.

![Dashboard](screenshots/01-dashboard.png)

## The problem

An agent that swaps 10B BONK for USDC gets a Jupiter quote — but is that quote
fair? On 11 Dec 2026 a live 10B BONK quote came back **$103.53 below** the
CoinGecko market value across a 4-hop route. Without a check, the agent just
takes it. QuoteGuard is the check that runs first.

## How it works

```
Jupiter quote (what you'd get) ─┐
                                ├─ gap % ─► PASS ≤0.5% | FLAG ≤2% | BLOCK >2%
CoinGecko price (the market) ───┘
```

1. **Quote** — Jupiter lite quote API (`lite-api.jup.ag`, v6 fallback) for the
   exact route, amount and slippage the agent would use.
2. **Reference** — CoinGecko onchain token price
   (`/onchain/networks/solana/tokens/{address}`), cross-checked against the
   CoinGecko market price (`/simple/price`). If CoinGecko's own two prices
   disagree, the verdict says so and softens — a stale reference must never
   block a good trade on its own. (Observed live: onchain SOL $58.37 vs market
   $57.84 while SOL fell — the onchain price lagged ~1%.)
3. **Verdict** — PASS / FLAG / BLOCK, plus price impact, route hops, USD
   shortfall vs the CoinGecko value, a liquidity note from the token's top
   pool, and a `sources[]` array citing every endpoint + timestamp.
4. **Act** — exit codes (0 PASS / 1 FLAG / 2 BLOCK) so an agent can gate its
   own trades, or call it over MCP.

## Quickstart

```bash
git clone https://github.com/shasaderu/quoteguard.git
cd quoteguard
cp .env.example .env        # optional: add COINGECKO_API_KEY (see below)
node src/cli.mjs check --in SOL --out USDC --amount-human 1
```

No install step: **Node ≥ 22, zero dependencies.** No build, no database.

```bash
# Price a token (CoinGecko onchain, cited)
node src/cli.mjs price --token BONK

# Watch a pair on a schedule (prints on verdict change or non-PASS)
node src/cli.mjs watch --in SOL --out USDC --amount-human 1 --every 60

# Dashboard with recent checks
node src/dashboard.mjs        # http://localhost:8787
```

Known symbols: `SOL USDC USDT BONK JUP WIF RAY` — or pass any mint address.

### Example output (live)

```
PASS — 1 SOL → 57.801900 USDC
  CoinGecko SOL (onchain): $58.3712 | quote-implied: $57.8920 | gap: -0.821% (market gap: -0.048%)
  Price impact: 0.0002% | route: Scorch | shortfall: $0.4792
  • onchain reference gap -0.821% would FLAG on its own
  • CoinGecko market price ($57.81) puts the gap at -0.048% — verdict softened to PASS
  • CoinGecko sources disagree: onchain SOL $58.37 vs market $57.81 (0.97%) — the reference price itself is moving
  Sources: coingecko-onchain-token, coingecko-onchain-token, jupiter-quote, coingecko-onchain-pool — Data by CoinGecko API
```

![CLI](screenshots/02-cli.png)

## MCP server (for other agents)

```bash
node src/mcp.mjs
```

Tools: `quoteguard_check {input, output, amountHuman|amount, slippageBps?}`,
`quoteguard_price {token}`, `quoteguard_history {limit?}`. Stdio JSON-RPC 2.0,
no SDK needed. MCP config snippet:

```json
{ "mcpServers": { "quoteguard": { "command": "node", "args": ["/abs/path/to/quoteguard/src/mcp.mjs"] } } }
```

## Dashboard

`node src/dashboard.mjs` serves a one-page dashboard: run a check from the
form and browse recent checks with verdicts, gaps, routes and sources.
History is a local JSON file (`data/checks.json`, last 50 checks).

![History](screenshots/03-dashboard-history.png)

## How CoinGecko API is used

CoinGecko is the core of every verdict — not an add-on. Every number in a
result comes from a live CoinGecko call, and `sources[]` cites the endpoint
and fetch time:

| Use | Endpoint | Notes |
|---|---|---|
| Reference price (primary) | `GET /onchain/networks/solana/tokens/{address}` | `price_usd`, decimals, FDV, 24h volume, top pools. Solana network id `solana`. |
| Cross-check price | `GET /simple/price?ids={coin}&vs_currencies=usd` | Independent market price; catches a lagging onchain reference. |
| Liquidity note | `GET /onchain/networks/solana/pools/{pool}` | Top-pool reserve + volume for the input token. |
| Fallback (keyless) | `/simple/price` via a mint→coin map | Keyless public API gates most onchain endpoints (verified live: onchain answers keyless only for wrapped SOL). With a key, onchain is used for every token. |

**API key:** without one, the project runs on the keyless public API
(`https://api.coingecko.com/api/v3`). With a CoinGecko Analyst/Pro key, set
one line in `.env` and it switches to the Pro API:

```bash
COINGECKO_API_KEY=your_key_here
# optional: COINGECKO_BASE_URL=https://pro-api.coingecko.com/api/v3
# (auto-selected when a key is set; header x-cg-pro-api-key)
```

You can also point at a key file instead of pasting the key:
`COINGECKO_KEY_FILE=/path/to/coingecko-key.env`. Never commit `.env` — it is
gitignored. Data by [CoinGecko API](https://www.coingecko.com/en/api).

## How Solana is used

- **Solana tokens, by mint address.** Every check names real Solana mints
  (SOL, USDC, USDT, BONK, JUP, WIF, RAY or any address you pass).
- **Solana quotes.** Jupiter is Solana's aggregator: the quote is the route an
  agent would actually take on Solana, with real AMM venues (Whirlpool,
  Meteora DLMM, Scorch, BisonFi…) and slot-anchored pricing.
- **Solana onchain data.** Prices, pools, reserves and volumes all come from
  CoinGecko's Solana onchain endpoints (network id `solana`).
- **Read-only.** No wallet, no signing, no transactions — the check happens
  before any trade, so an agent can run it with zero onchain risk.

## Tests

```bash
npm test          # unit tests (offline) + one live end-to-end check
```

Live checks verified 11 Dec 2026: SOL→USDC, USDC→SOL, BONK→USDC,
WIF→USDC (with Analyst key), MCP `initialize → tools/list → tools/call`,
dashboard home/history/check endpoints.

## Demo video

≤3 min walkthrough (2:22, 1280×720): problem → CLI check → FLAG case → MCP
→ dashboard. File: [`demo/demo-video.mp4`](demo/demo-video.mp4) — a
slide-based screencast built from real screenshots and verbatim live CLI
output (silent; narration script below). Script:
[`demo/demo-script.md`](demo/demo-script.md). A live-narrated re-record can
replace it; the numbers in it are real either way.

## Project status

Built 11 Dec 2026 for the Long Tail AI Agents track. Known limits, stated
honestly: the keyless public API gates onchain endpoints for most tokens
(only wrapped SOL answers keyless) — the Analyst key unlocks the long tail;
the onchain reference price can lag the market price in fast markets, which
is why the engine cross-checks it and reports disagreements instead of
hiding them; Jupiter's v6 quote host is unreachable from some networks, so
the lite API is primary with v6 as fallback.

## License

MIT. Data by CoinGecko API.
