// CoinGecko API client (zero dependencies).
// Every number QuoteGuard reports comes from a live call here — nothing is
// invented, and every result carries the endpoint + timestamp it came from
// so a verdict can be traced back to its source.
//
// KEYLESS REALITY (verified live 11 Dec 2026): the keyless public API gates
// most onchain endpoints behind an API key — /onchain/.../tokens/{address}
// answers without a key ONLY for wrapped SOL, and 401s for USDC, BONK, ...,
// as do the multi-token and pools endpoints. /simple/price answers keyless
// for every major coin. So the price resolver below tries the onchain
// endpoint first and falls back to /simple/price for known coins; with a
// CoinGecko API key set (Analyst/Pro) the onchain endpoint is used for every
// token, including the long tail. Swapping in a key is a one-line .env change
// (COINGECKO_API_KEY) — the engine code does not change.
//
// Endpoints used (Solana network id `solana`):
//   GET /onchain/networks/solana/tokens/{address}   (key, or keyless for wSOL)
//       -> price_usd, decimals, fdv_usd, volume_usd.h24, top_pools
//   GET /simple/price?ids={coin}&vs_currencies=usd (keyless fallback)
//   GET /onchain/networks/solana/pools/{pool}       (key; liquidity note)

import { config } from "./config.mjs";

const cache = new Map(); // url -> { at, body }

// Well-known Solana mints, for the keyless /simple/price fallback.
// Decimals are onchain facts (verified against the token endpoint / explorers).
export const KNOWN_COINS = {
  So11111111111111111111111111111111111111112: { symbol: "SOL", name: "Wrapped SOL", coinId: "solana", decimals: 9 },
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { symbol: "USDC", name: "USD Coin", coinId: "usd-coin", decimals: 6 },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { symbol: "USDT", name: "Tether", coinId: "tether", decimals: 6 },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: { symbol: "BONK", name: "Bonk", coinId: "bonk", decimals: 5 },
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: { symbol: "JUP", name: "Jupiter", coinId: "jupiter", decimals: 6 },
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: { symbol: "WIF", name: "dogwifhat", coinId: "dogwifcoin", decimals: 6 },
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R": { symbol: "RAY", name: "Raydium", coinId: "raydium", decimals: 6 },
};

function headers() {
  const h = { accept: "application/json" };
  if (config.coingeckoApiKey) h["x-cg-pro-api-key"] = config.coingeckoApiKey;
  return h;
}

async function get(path, { cacheTtlMs = 0 } = {}) {
  const url = `${config.coingeckoBaseUrl}${path}`;
  if (cacheTtlMs) {
    const hit = cache.get(url);
    if (hit && Date.now() - hit.at < cacheTtlMs) return { ...hit.body, _cached: true, _url: url };
  }
  const res = await fetch(url, { headers: headers() });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.status?.error_message || body?.error || `HTTP ${res.status}`;
    const err = new Error(`CoinGecko ${path} failed: ${msg}`);
    err.status = res.status;
    err.url = url;
    throw err;
  }
  if (cacheTtlMs) cache.set(url, { at: Date.now(), body });
  return { ...body, _cached: false, _url: url };
}

// Full onchain token record. Works with a key for any token; keyless only
// for wrapped SOL (verified live). Throws on 401 for other tokens.
export async function onchainToken(address) {
  const fetchedAt = new Date().toISOString();
  const body = await get(`/onchain/networks/solana/tokens/${address}`, {
    cacheTtlMs: config.priceCacheTtlMs,
  });
  const a = body?.data?.attributes;
  if (!a?.price_usd) throw new Error(`CoinGecko onchain token ${address}: no price_usd in response`);
  const topPools = (body?.data?.relationships?.top_pools?.data || []).map((p) => p.id.replace(/^solana_/, ""));
  return {
    address,
    name: a.name,
    symbol: a.symbol,
    decimals: a.decimals,
    priceUsd: Number(a.price_usd),
    fdvUsd: a.fdv_usd ? Number(a.fdv_usd) : null,
    marketCapUsd: a.market_cap_usd ? Number(a.market_cap_usd) : null,
    volume24hUsd: a.volume_usd?.h24 ? Number(a.volume_usd.h24) : null,
    topPools,
    via: "onchain",
    source: {
      endpoint: `/onchain/networks/solana/tokens/${address}`,
      url: body._url,
      fetchedAt,
      cached: body._cached,
    },
  };
}

// Classic market price endpoint (keyless). `coinId` is a CoinGecko coin id.
export async function simplePrice(coinId) {
  const fetchedAt = new Date().toISOString();
  const body = await get(`/simple/price?ids=${encodeURIComponent(coinId)}&vs_currencies=usd`, {
    cacheTtlMs: config.priceCacheTtlMs,
  });
  const entry = body?.[coinId];
  if (!entry?.usd) throw new Error(`CoinGecko simple price ${coinId}: no usd in response`);
  return {
    coinId,
    priceUsd: Number(entry.usd),
    source: {
      endpoint: `/simple/price?ids=${coinId}&vs_currencies=usd`,
      url: body._url,
      fetchedAt,
      cached: body._cached,
    },
  };
}

// Pool detail, used for the liquidity note on the top pool of a token.
// Needs an API key in practice; callers must treat failure as non-fatal.
export async function onchainPool(poolAddress) {
  const fetchedAt = new Date().toISOString();
  const body = await get(`/onchain/networks/solana/pools/${poolAddress}`);
  const a = body?.data?.attributes;
  if (!a) throw new Error(`CoinGecko onchain pool ${poolAddress}: no attributes in response`);
  return {
    poolAddress,
    name: a.name,
    reserveUsd: a.reserve_in_usd ? Number(a.reserve_in_usd) : null,
    volume24hUsd: a.volume_usd?.h24 ? Number(a.volume_usd.h24) : null,
    priceUsd: a.base_token_price_usd ? Number(a.base_token_price_usd) : null,
    source: {
      endpoint: `/onchain/networks/solana/pools/${poolAddress}`,
      url: body._url,
      fetchedAt,
      cached: false,
    },
  };
}

// The resolver the engine uses. Onchain first; keyless fallback to
// /simple/price for known coins. Long-tail mints without a key fail loudly
// with a clear message instead of a made-up price.
export async function tokenPrice(address) {
  try {
    return await onchainToken(address);
  } catch (err) {
    if (config.coingeckoApiKey || err.status !== 401) throw err;
    const known = KNOWN_COINS[address];
    if (!known) {
      throw new Error(
        `CoinGecko onchain price for ${address} needs an API key (keyless access covers wrapped SOL + major coins only). Set COINGECKO_API_KEY in .env.`,
      );
    }
    const p = await simplePrice(known.coinId);
    return {
      address,
      name: known.name,
      symbol: known.symbol,
      decimals: known.decimals,
      priceUsd: p.priceUsd,
      fdvUsd: null,
      marketCapUsd: null,
      volume24hUsd: null,
      topPools: [],
      via: "simple-price-fallback",
      source: p.source,
    };
  }
}

export function clearCache() {
  cache.clear();
}
