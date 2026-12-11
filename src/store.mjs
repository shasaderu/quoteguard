// Tiny JSON-file history store for the dashboard + watch mode.
// No database, no dependency: a judge can read data/checks.json directly.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { config } from "./config.mjs";

export async function loadHistory() {
  try {
    const raw = await readFile(config.historyFile, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveCheck(result) {
  const history = await loadHistory();
  history.unshift(result);
  const trimmed = history.slice(0, config.historyMax);
  await mkdir(dirname(config.historyFile), { recursive: true });
  await writeFile(config.historyFile, JSON.stringify(trimmed, null, 2));
  return trimmed;
}

export async function clearHistory() {
  await mkdir(dirname(config.historyFile), { recursive: true });
  await writeFile(config.historyFile, "[]");
}
