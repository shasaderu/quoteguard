// QuoteGuard tests. Unit tests run offline; the live test hits the real
// CoinGecko + Jupiter APIs (needs network) and is skipped with
// QUOTEGUARD_SKIP_LIVE=1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { decideVerdict, checkQuote, combineVerdicts } from "../src/engine.mjs";

test("decideVerdict: small gap passes", () => {
  assert.equal(decideVerdict({ gapPct: 0.2, priceImpactPct: 0 }).verdict, "PASS");
  assert.equal(decideVerdict({ gapPct: -0.49, priceImpactPct: 0 }).verdict, "PASS");
});

test("decideVerdict: medium gap flags", () => {
  assert.equal(decideVerdict({ gapPct: 1.2, priceImpactPct: 0 }).verdict, "FLAG");
});

test("decideVerdict: wide gap blocks", () => {
  assert.equal(decideVerdict({ gapPct: 3.5, priceImpactPct: 0 }).verdict, "BLOCK");
  assert.equal(decideVerdict({ gapPct: -5, priceImpactPct: 0 }).verdict, "BLOCK");
});

test("decideVerdict: high price impact blocks even on a small gap", () => {
  assert.equal(decideVerdict({ gapPct: 0.1, priceImpactPct: 3 }).verdict, "BLOCK");
});

test("combineVerdicts: less severe wins", () => {
  assert.equal(combineVerdicts("PASS", "FLAG"), "PASS");
  assert.equal(combineVerdicts("FLAG", "BLOCK"), "FLAG");
  assert.equal(combineVerdicts("BLOCK", "BLOCK"), "BLOCK");
});

test("live: SOL -> USDC check returns a grounded verdict", { skip: !!process.env.QUOTEGUARD_SKIP_LIVE }, async () => {
  const r = await checkQuote({ input: "SOL", output: "USDC", amountHuman: 1 });
  assert.ok(["PASS", "FLAG", "BLOCK"].includes(r.verdict));
  assert.ok(Number.isFinite(r.gapPct));
  assert.ok(r.prices.coingeckoInputUsd > 0);
  assert.ok(r.prices.coingeckoOutputUsd > 0);
  assert.ok(r.sources.length >= 3);
  assert.ok(r.sources.every((s) => s.endpoint && s.fetchedAt));
  assert.ok(r.reasons.length > 0);
});
