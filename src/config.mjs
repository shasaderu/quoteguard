// QuoteGuard configuration. All values come from the environment so a judge
// can run the project with no secrets, and swapping in a CoinGecko Pro /
// Analyst key is a one-line change in .env (COINGECKO_API_KEY).
//
// .env loading (zero-dep): a .env file in the project root is read at import
// time. It may also point at the key with COINGECKO_KEY_FILE=<path to a file
// containing COINGECKO_API_KEY=...>, so the key itself lives in exactly one
// place. Never commit .env — it is gitignored.
//
// CoinGecko base URL:
//   keyless / Demo plan : https://api.coingecko.com/api/v3
//   Pro / Analyst plan : https://pro-api.coingecko.com/api/v3  (+ x-cg-pro-api-key header)
// Set COINGECKO_BASE_URL explicitly when you use a Pro/Analyst key, or leave
// it unset and the client picks the Pro base automatically when a key exists.

import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

function loadDotEnv() {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const envPath = resolve(root, ".env");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  if (!process.env.COINGECKO_API_KEY && process.env.COINGECKO_KEY_FILE) {
    const keyPath = process.env.COINGECKO_KEY_FILE;
    if (existsSync(keyPath)) {
      for (const line of readFileSync(keyPath, "utf8").split("\n")) {
        const m = line.match(/^\s*COINGECKO_API_KEY\s*=\s*(.*)\s*$/);
        if (m) process.env.COINGECKO_API_KEY = m[1].replace(/^["']|["']$/g, "");
      }
    }
  }
}
loadDotEnv();

export const config = {
  // CoinGecko
  coingeckoBaseUrl:
    process.env.COINGECKO_BASE_URL ||
    (process.env.COINGECKO_API_KEY
      ? "https://pro-api.coingecko.com/api/v3"
      : "https://api.coingecko.com/api/v3"),
  coingeckoApiKey: process.env.COINGECKO_API_KEY || "",
  // Cache TTL for CoinGecko price reads (ms). The keyless public API is rate
  // limited, so repeated checks inside one run reuse a fresh price.
  priceCacheTtlMs: Number(process.env.QUOTEGUARD_PRICE_TTL_MS || 30_000),

  // Jupiter quote APIs. The lite endpoint answers from this environment;
  // v6 is kept as a fallback.
  jupiterQuoteUrls: [
    "https://lite-api.jup.ag/swap/v1/quote",
    "https://quote-api.jup.ag/v6/quote",
  ],

  // Verdict thresholds on |gap| between the Jupiter-implied price and the
  // CoinGecko onchain price, in fractions (0.005 = 0.5%).
  passMaxGap: Number(process.env.QUOTEGUARD_PASS_MAX || 0.005),
  flagMaxGap: Number(process.env.QUOTEGUARD_FLAG_MAX || 0.02),
  // A Jupiter price impact above this also BLOCKs, whatever the gap says.
  blockPriceImpactPct: Number(process.env.QUOTEGUARD_BLOCK_IMPACT_PCT || 2),

  // Dashboard + history
  historyFile:
    process.env.QUOTEGUARD_HISTORY_FILE ||
    new URL("../data/checks.json", import.meta.url).pathname,
  historyMax: Number(process.env.QUOTEGUARD_HISTORY_MAX || 50),
  dashboardPort: Number(process.env.QUOTEGUARD_PORT || 8787),
};
