// Jupiter quote client (zero dependencies).
// The lite quote endpoint answers from this environment; v6 is tried as a
// fallback. A quote is read-only: it prices a route, it never executes a swap.

import { config } from "./config.mjs";

// Well-known Solana mint addresses, so the CLI accepts symbols too.
export const KNOWN_MINTS = {
  SOL: "So11111111111111111111111111111111111111112",
  WSOL: "So11111111111111111111111111111111111111112",
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  BONK: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  JUP: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
  WIF: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
  RAY: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R",
};

export function resolveMint(input) {
  if (!input) throw new Error("missing mint");
  const upper = input.toUpperCase();
  if (KNOWN_MINTS[upper]) return KNOWN_MINTS[upper];
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(input)) return input;
  throw new Error(`unknown token "${input}" (use a mint address or one of: ${Object.keys(KNOWN_MINTS).join(", ")})`);
}

// amount is in the input token's base units (e.g. lamports for SOL).
export async function getQuote({ inputMint, outputMint, amount, slippageBps = 50 }) {
  const params = new URLSearchParams({
    inputMint,
    outputMint,
    amount: String(amount),
    slippageBps: String(slippageBps),
  });
  let lastError = null;
  for (const base of config.jupiterQuoteUrls) {
    const url = `${base}?${params}`;
    try {
      const res = await fetch(url, { headers: { accept: "application/json" } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${JSON.stringify(body).slice(0, 200)}`);
      if (!body.outAmount) throw new Error("quote response has no outAmount");
      const routePlan = (body.routePlan || []).map((step) => ({
        label: step?.swapInfo?.label || "unknown",
        inputMint: step?.swapInfo?.inputMint,
        outputMint: step?.swapInfo?.outputMint,
        percent: step?.percent ?? null,
      }));
      return {
        inputMint,
        outputMint,
        inAmount: body.inAmount,
        outAmount: body.outAmount,
        otherAmountThreshold: body.otherAmountThreshold,
        priceImpactPct: body.priceImpactPct != null ? Number(body.priceImpactPct) : null,
        swapMode: body.swapMode,
        slippageBps: body.slippageBps,
        routePlan,
        routeHops: routePlan.length,
        contextSlot: body.contextSlot ?? null,
        source: { endpoint: base, url, fetchedAt: new Date().toISOString() },
      };
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error(`Jupiter quote failed on all endpoints: ${lastError?.message}`);
}
