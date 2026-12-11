// QuoteGuard check engine.
//   Jupiter quote (what an agent would actually get filled at)
//   vs CoinGecko onchain price (the market reference)
//   -> PASS / FLAG / BLOCK, with every number cited to its source.
//
// The engine never invents a number: if either live call fails, the check
// fails with an error instead of a verdict. A verdict without data would be
// worse than no verdict.

import { config } from "./config.mjs";
import { tokenPrice, onchainPool, simplePrice, KNOWN_COINS } from "./coingecko.mjs";
import { getQuote, resolveMint } from "./jupiter.mjs";

export const VERDICTS = ["PASS", "FLAG", "BLOCK"];
const SEVERITY = { PASS: 0, FLAG: 1, BLOCK: 2 };

// The less severe of two verdicts wins: a quote is only as far from the
// market as its distance to the closest credible CoinGecko reference.
export function combineVerdicts(a, b) {
  return SEVERITY[a] <= SEVERITY[b] ? a : b;
}

export function decideVerdict({ gapPct, priceImpactPct }) {
  const absGap = Math.abs(gapPct);
  if (priceImpactPct != null && priceImpactPct > config.blockPriceImpactPct) {
    return {
      verdict: "BLOCK",
      reasons: [`Jupiter price impact ${priceImpactPct}% exceeds the ${config.blockPriceImpactPct}% block limit`],
    };
  }
  if (absGap <= config.passMaxGap * 100) {
    return { verdict: "PASS", reasons: [`gap ${absGap.toFixed(3)}% is within the ${config.passMaxGap * 100}% pass limit`] };
  }
  if (absGap <= config.flagMaxGap * 100) {
    return {
      verdict: "FLAG",
      reasons: [`gap ${absGap.toFixed(3)}% exceeds the ${config.passMaxGap * 100}% pass limit (review before trading)`],
    };
  }
  return {
    verdict: "BLOCK",
    reasons: [`gap ${absGap.toFixed(3)}% exceeds the ${config.flagMaxGap * 100}% block limit — the quote is far from the CoinGecko market price`],
  };
}

// inAmount is in the input token's base units. amountHuman is optional and,
// when given, is converted using the input token's CoinGecko decimals.
export async function checkQuote({ input, output, amount, amountHuman, slippageBps = 50 }) {
  const checkedAt = new Date().toISOString();
  const inputMint = resolveMint(input);
  const outputMint = resolveMint(output);

  // 1. Market reference first (CoinGecko) — we need decimals anyway.
  const [cgIn, cgOut] = await Promise.all([tokenPrice(inputMint), tokenPrice(outputMint)]);

  let inBase;
  if (amountHuman != null) {
    inBase = Math.round(Number(amountHuman) * 10 ** cgIn.decimals);
  } else if (amount != null) {
    inBase = Number(amount);
  } else {
    throw new Error("checkQuote needs --amount (base units) or --amount-human");
  }
  if (!Number.isFinite(inBase) || inBase <= 0) throw new Error("amount must be a positive number");

  // 2. What the agent would actually get: the Jupiter quote.
  const quote = await getQuote({ inputMint, outputMint, amount: inBase, slippageBps });

  // 3. Math, all in plain units.
  const inHuman = inBase / 10 ** cgIn.decimals;
  const outHuman = Number(quote.outAmount) / 10 ** cgOut.decimals;
  const quotePrice = outHuman / inHuman; // output tokens per 1 input token
  const impliedInputUsd = quotePrice * cgOut.priceUsd;
  const gapPct = ((impliedInputUsd - cgIn.priceUsd) / cgIn.priceUsd) * 100;

  // What the same input would be worth at the CoinGecko price, in output tokens.
  const expectedOutHuman = (inHuman * cgIn.priceUsd) / cgOut.priceUsd;
  const shortfallUsd = (expectedOutHuman - outHuman) * cgOut.priceUsd;

  const { verdict, reasons } = decideVerdict({ gapPct, priceImpactPct: quote.priceImpactPct });
  const allReasons = [...reasons];
  let finalVerdict = verdict;

  // Cross-check: CoinGecko's own market price (/simple/price) can disagree
  // with its onchain price — the onchain price is pool-derived and can lag
  // in a fast market (observed live: onchain SOL $58.37 vs market $57.60).
  // When both references exist, the verdict is the less severe of the two
  // gaps, and any disagreement is reported, never hidden.
  let gapMarketPct = null;
  let referenceDisagreementPct = null;
  try {
    const inCoin = KNOWN_COINS[inputMint];
    const outCoin = KNOWN_COINS[outputMint];
    if (inCoin) {
      const [mIn, mOut] = await Promise.all([
        simplePrice(inCoin.coinId),
        outCoin ? simplePrice(outCoin.coinId) : Promise.resolve({ priceUsd: cgOut.priceUsd }),
      ]);
      const impliedMarketUsd = quotePrice * mOut.priceUsd;
      gapMarketPct = ((impliedMarketUsd - mIn.priceUsd) / mIn.priceUsd) * 100;
      referenceDisagreementPct = ((cgIn.priceUsd - mIn.priceUsd) / mIn.priceUsd) * 100;
      const marketVerdict = decideVerdict({ gapPct: gapMarketPct, priceImpactPct: quote.priceImpactPct }).verdict;
      finalVerdict = combineVerdicts(verdict, marketVerdict);
      if (finalVerdict !== verdict) {
        // The onchain reason no longer describes the final verdict — relabel it.
        allReasons[0] = `onchain reference gap ${gapPct.toFixed(3)}% would ${verdict} on its own`;
        allReasons.push(
          `CoinGecko market price ($${mIn.priceUsd}) puts the gap at ${gapMarketPct.toFixed(3)}% — verdict softened to ${finalVerdict} (reference disagreement, see below)`,
        );
      }
      if (Math.abs(referenceDisagreementPct) > config.passMaxGap * 100) {
        allReasons.push(
          `CoinGecko sources disagree: onchain ${cgIn.symbol} $${cgIn.priceUsd} vs market $${mIn.priceUsd} (${referenceDisagreementPct.toFixed(2)}%) — the reference price itself is moving`,
        );
      }
    }
  } catch {
    // Cross-check is advisory. If it fails, the onchain verdict stands.
  }
  if (quote.routeHops > 1) {
    allReasons.push(`route crosses ${quote.routeHops} hops (${quote.routePlan.map((s) => s.label).join(" → ")}) — more hops, more ways to slip`);
  }
  if (quote.priceImpactPct != null && quote.priceImpactPct > 0.5) {
    allReasons.push(`Jupiter reports ${quote.priceImpactPct}% price impact on this size`);
  }

  // 4. Liquidity note from the input token's top CoinGecko pool (best effort).
  let liquidity = null;
  try {
    const topPool = cgIn.topPools?.[0];
    if (topPool) {
      const pool = await onchainPool(topPool);
      liquidity = { poolAddress: topPool, name: pool.name, reserveUsd: pool.reserveUsd, volume24hUsd: pool.volume24hUsd, source: pool.source };
      if (liquidity.reserveUsd != null && shortfallUsd > 0 && liquidity.reserveUsd < shortfallUsd * 20) {
        allReasons.push(`top pool reserve ($${Math.round(liquidity.reserveUsd).toLocaleString()}) is thin relative to this trade — expect slip`);
      }
    }
  } catch {
    // Liquidity is a note, not a verdict input. A failed pool lookup must
    // never block a check.
  }

  const sources = [
    { kind: "coingecko-onchain-token", token: cgIn.symbol, ...cgIn.source },
    { kind: "coingecko-onchain-token", token: cgOut.symbol, ...cgOut.source },
    { kind: "jupiter-quote", ...quote.source },
  ];
  if (liquidity) sources.push({ kind: "coingecko-onchain-pool", pool: liquidity.name, ...liquidity.source });

  return {
    id: `qg_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    checkedAt,
    verdict: finalVerdict,
    verdictOnchain: verdict,
    input: { mint: inputMint, symbol: cgIn.symbol, name: cgIn.name, amountBase: String(inBase), amountHuman: inHuman },
    output: { mint: outputMint, symbol: cgOut.symbol, name: cgOut.name, amountBase: quote.outAmount, amountHuman: outHuman },
    prices: {
      coingeckoInputUsd: cgIn.priceUsd,
      coingeckoOutputUsd: cgOut.priceUsd,
      quoteImpliedInputUsd: impliedInputUsd,
      quotePrice, // output tokens per 1 input token
      expectedOutHuman,
    },
    gapPct, // vs the CoinGecko onchain price (primary reference)
    gapMarketPct, // vs the CoinGecko market price (cross-check, null when unavailable)
    referenceDisagreementPct, // onchain vs market, null when unavailable
    shortfallUsd,
    priceImpactPct: quote.priceImpactPct,
    route: { hops: quote.routeHops, venues: quote.routePlan.map((s) => s.label), slippageBps },
    liquidity,
    reasons: allReasons,
    thresholds: { passMaxPct: config.passMaxGap * 100, flagMaxPct: config.flagMaxGap * 100, blockImpactPct: config.blockPriceImpactPct },
    sources,
  };
}

// One-line human summary, used by the CLI and the dashboard.
function fmtUsd(v) {
  if (!Number.isFinite(v)) return "?";
  if (v >= 1) return v.toFixed(4);
  if (v >= 0.01) return v.toFixed(6);
  return v.toPrecision(3);
}

export function summarize(result) {
  const sign = result.gapPct >= 0 ? "+" : "";
  const lines = [
    `${result.verdict} — ${result.input.amountHuman} ${result.input.symbol} → ${result.output.amountHuman.toFixed(6)} ${result.output.symbol}`,
    `  CoinGecko ${result.input.symbol} (onchain): $${fmtUsd(result.prices.coingeckoInputUsd)} | quote-implied: $${fmtUsd(result.prices.quoteImpliedInputUsd)} | gap: ${sign}${result.gapPct.toFixed(3)}%` +
      (result.gapMarketPct != null ? ` (market gap: ${result.gapMarketPct >= 0 ? "+" : ""}${result.gapMarketPct.toFixed(3)}%)` : ""),
    `  Price impact: ${result.priceImpactPct != null ? Number(result.priceImpactPct).toPrecision(2) : "?"}% | route: ${result.route.venues.join(" → ") || "direct"} | shortfall: $${result.shortfallUsd.toFixed(4)}`,
    ...result.reasons.map((r) => `  • ${r}`),
    `  Sources: ${result.sources.map((s) => s.kind).join(", ")} — Data by CoinGecko API`,
  ];
  return lines.join("\n");
}
