#!/usr/bin/env node
// QuoteGuard CLI (zero dependencies).
//
//   quoteguard check --in SOL --out USDC --amount-human 1 [--slippage-bps 50]
//   quoteguard check --in <mint> --out <mint> --amount 1000000000
//   quoteguard price --token SOL            (CoinGecko onchain price, cited)
//   quoteguard watch --in SOL --out USDC --amount-human 1 --every 60
//       Re-checks on a schedule and prints only when the verdict changes or
//       is not PASS. Ctrl+C to stop. Read-only: nothing is ever traded.
//
// Set COINGECKO_API_KEY (+ COINGECKO_BASE_URL=https://pro-api.coingecko.com/api/v3)
// in .env to use a Pro/Analyst key. Without a key the public API is used.

import { checkQuote, summarize } from "./engine.mjs";
import { tokenPrice } from "./coingecko.mjs";
import { saveCheck } from "./store.mjs";
import { KNOWN_MINTS } from "./jupiter.mjs";

const USAGE = `QuoteGuard — pre-trade price check for Solana agent trades.

Usage:
  quoteguard check --in <SYMBOL|mint> --out <SYMBOL|mint> --amount-human <n> [--slippage-bps 50]
  quoteguard check --in <SYMBOL|mint> --out <SYMBOL|mint> --amount <base-units>
  quoteguard price --token <SYMBOL|mint>
  quoteguard watch --in <SYMBOL|mint> --out <SYMBOL|mint> --amount-human <n> [--every <seconds, default 60>]

Known symbols: ${Object.keys(KNOWN_MINTS).join(", ")}
Env: COINGECKO_API_KEY, COINGECKO_BASE_URL, QUOTEGUARD_PASS_MAX, QUOTEGUARD_FLAG_MAX.
Read-only: checks prices, never executes a trade. Data by CoinGecko API.`;

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      out[key] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
    } else out._.push(a);
  }
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cmdCheck(args) {
  const result = await checkQuote({
    input: args.in,
    output: args.out,
    amount: args.amount,
    amountHuman: args.amountHuman,
    slippageBps: args.slippageBps ? Number(args.slippageBps) : 50,
  });
  await saveCheck(result);
  if (args.json) console.log(JSON.stringify(result, null, 2));
  else console.log(summarize(result));
  process.exitCode = result.verdict === "BLOCK" ? 2 : result.verdict === "FLAG" ? 1 : 0;
  return result;
}

async function cmdPrice(args) {
  const { resolveMint } = await import("./jupiter.mjs");
  const token = await tokenPrice(resolveMint(args.token));
  console.log(`${token.symbol} (${token.name}): $${token.priceUsd} [via ${token.via}]`);
  console.log(`  FDV $${token.fdvUsd?.toLocaleString() ?? "?"} | 24h volume $${token.volume24hUsd?.toLocaleString() ?? "?"}`);
  console.log(`  Source: CoinGecko ${token.source.endpoint} at ${token.source.fetchedAt}`);
  return token;
}

async function cmdWatch(args) {
  const everySec = Number(args.every || 60);
  if (everySec < 15) throw new Error("--every must be >= 15 (CoinGecko public rate limits)");
  console.log(`Watching ${args.in} → ${args.out} (${args.amountHuman ?? args.amount}) every ${everySec}s — prints on verdict change or non-PASS. Ctrl+C to stop.`);
  let lastVerdict = null;
  for (;;) {
    try {
      const result = await cmdCheck({ ...args, json: false });
      if (result.verdict !== "PASS" || result.verdict !== lastVerdict) {
        console.log(`[${new Date().toISOString()}] ${result.verdict} gap ${result.gapPct.toFixed(3)}%`);
      }
      lastVerdict = result.verdict;
    } catch (err) {
      console.error(`[${new Date().toISOString()}] check failed: ${err.message}`);
    }
    await sleep(everySec * 1000);
  }
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const args = parseArgs(rest);
  try {
    if (cmd === "check") await cmdCheck(args);
    else if (cmd === "price") await cmdPrice(args);
    else if (cmd === "watch") await cmdWatch(args);
    else console.log(USAGE);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exitCode = 3;
  }
}

main();
