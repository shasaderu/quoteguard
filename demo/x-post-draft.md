# X post draft — QuoteGuard (build in public, Long Tail hackathon)

Post from @shiroshaif. Tags required by the listing: @coingecko_api and
@superteam. Keep the numbers to the verified live runs.

---

🛡️ Built QuoteGuard for the @superteam Long Tail hackathon — a pre-trade
price check for Solana agent trades.

An agent takes a Jupiter quote and trusts it. QuoteGuard compares it to the
live @coingecko_api onchain price first: PASS / FLAG / BLOCK, every number
cited.

Real run: 10B BONK → USDC came back $150 below market, 4 hops. FLAG. The
agent sees that BEFORE trading — that's the whole product.

Zero deps, Node 22, read-only (it never trades). MCP tool + CLI + dashboard.

Repo: https://github.com/shasaderu/quoteguard

Data by CoinGecko API. Solana + CoinGecko 🤝

---

Alt shorter version (if the above is too long for one post — post as a thread):

1/ 🛡️ QuoteGuard — I built a pre-trade price check for Solana agent trades
for the @superteam Long Tail hackathon.

2/ Agents take a Jupiter quote and trust it. QuoteGuard checks it against
the live @coingecko_api onchain price first: PASS / FLAG / BLOCK, every
number cited to its source.

3/ Real run: 10B BONK → USDC quoted $150 below market across 4 hops. FLAG.
The agent sees that BEFORE trading.

4/ Node 22, zero deps, read-only — it prices routes, never trades. MCP +
CLI + dashboard. Repo: https://github.com/shasaderu/quoteguard
