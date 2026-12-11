// QuoteGuard MCP server (stdio, JSON-RPC 2.0, zero dependencies).
// Lets any MCP-capable agent call the check engine as tools:
//
//   quoteguard_check  { input, output, amountHuman|amount, slippageBps? }
//   quoteguard_price  { token }
//   quoteguard_history { limit? }
//
// Protocol: initialize -> notifications/initialized -> tools/list, tools/call.
// Run: node src/mcp.mjs   (or: npx quoteguard mcp once installed)
// MCP config snippet (e.g. Claude Code):
//   { "mcpServers": { "quoteguard": { "command": "node", "args": ["/abs/path/to/quoteguard/src/mcp.mjs"] } } }

import { checkQuote, summarize } from "./engine.mjs";
import { tokenPrice } from "./coingecko.mjs";
import { resolveMint } from "./jupiter.mjs";
import { loadHistory, saveCheck } from "./store.mjs";

const TOOLS = [
  {
    name: "quoteguard_check",
    description:
      "Pre-trade price check for a Solana swap. Compares a live Jupiter quote against the live CoinGecko onchain price and returns PASS / FLAG / BLOCK with the gap, shortfall and every number cited to its source endpoint. Read-only: never executes a trade. Use before letting an agent swap.",
    inputSchema: {
      type: "object",
      properties: {
        input: { type: "string", description: "Input token: symbol (SOL, USDC, USDT, BONK, JUP) or Solana mint address" },
        output: { type: "string", description: "Output token: symbol or Solana mint address" },
        amountHuman: { type: "number", description: "Amount in human units, e.g. 1 = 1 SOL (preferred)" },
        amount: { type: "number", description: "Amount in base units, e.g. 1000000000 lamports (alternative to amountHuman)" },
        slippageBps: { type: "number", description: "Slippage tolerance in basis points, default 50" },
      },
      required: ["input", "output"],
    },
  },
  {
    name: "quoteguard_price",
    description: "Live CoinGecko onchain price for a Solana token (symbol or mint address), with FDV, 24h volume and the source endpoint cited.",
    inputSchema: {
      type: "object",
      properties: { token: { type: "string", description: "Token symbol (SOL, USDC, ...) or Solana mint address" } },
      required: ["token"],
    },
  },
  {
    name: "quoteguard_history",
    description: "Recent QuoteGuard checks (verdict, gap, sources) from the local history file.",
    inputSchema: { type: "object", properties: { limit: { type: "number", description: "Max checks to return, default 10" } } },
  },
];

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (line) handleLine(line).catch((e) => sendError(null, -32603, String(e?.message || e)));
  }
});

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}
function sendResult(id, result) {
  send({ jsonrpc: "2.0", id, result });
}
function sendError(id, code, message) {
  send({ jsonrpc: "2.0", id, error: { code, message } });
}
function textResult(text) {
  return { content: [{ type: "text", text }], structuredContent: undefined };
}

async function callTool(name, args) {
  if (name === "quoteguard_check") {
    const result = await checkQuote({
      input: args.input,
      output: args.output,
      amount: args.amount,
      amountHuman: args.amountHuman,
      slippageBps: args.slippageBps ?? 50,
    });
    await saveCheck(result);
    return textResult(summarize(result) + "\n\n" + JSON.stringify(result, null, 2));
  }
  if (name === "quoteguard_price") {
    const t = await tokenPrice(resolveMint(args.token));
    return textResult(
      `${t.symbol} (${t.name}): $${t.priceUsd}\nFDV $${t.fdvUsd?.toLocaleString() ?? "?"} | 24h volume $${t.volume24hUsd?.toLocaleString() ?? "?"}\nSource: CoinGecko ${t.source.endpoint} at ${t.source.fetchedAt} — Data by CoinGecko API`,
    );
  }
  if (name === "quoteguard_history") {
    const history = (await loadHistory()).slice(0, args.limit ?? 10);
    return textResult(JSON.stringify(history, null, 2));
  }
  throw new Error(`unknown tool: ${name}`);
}

async function handleLine(line) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params } = msg;
  if (method === "initialize") {
    return sendResult(id, {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: { name: "quoteguard", version: "1.0.0" },
    });
  }
  if (method === "notifications/initialized" || method?.startsWith("notifications/")) return;
  if (method === "tools/list") return sendResult(id, { tools: TOOLS });
  if (method === "tools/call") {
    try {
      const result = await callTool(params.name, params.arguments || {});
      return sendResult(id, result);
    } catch (err) {
      return sendResult(id, {
        content: [{ type: "text", text: `QuoteGuard error: ${err.message}` }],
        isError: true,
      });
    }
  }
  if (method === "ping") return sendResult(id, {});
  if (id !== undefined) sendError(id, -32601, `method not found: ${method}`);
}
