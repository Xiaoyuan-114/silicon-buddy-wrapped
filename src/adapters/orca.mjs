import fs from "node:fs";
import path from "node:path";
import { createEmptyAdapterResult } from "../schema.mjs";
import { conversationId, discoverAntigravity, discoverBrains, scanBrains } from "./antigravity.mjs";
import { scanClaude } from "./claude.mjs";
import { safeStat } from "./utils.mjs";
import { scanCodex } from "./codex.mjs";

// The desktop client shares native Codex and Claude logs. Only its private
// Antigravity profiles contribute extra files to the discovery totals.
export function discoverOrca(homeDir) {
  const root = path.join(homeDir, "Library", "Application Support", "orca");
  const profiles = path.join(root, "agy-sessions");
  let dirs = [];
  try {
    dirs = fs.readdirSync(profiles, { withFileTypes: true })
      .filter((entry) => entry.isDirectory()).map((entry) => path.join(profiles, entry.name));
  } catch { /* No private Antigravity profiles. */ }
  const brains = discoverBrains(dirs);
  const detected = brains.detected || fs.existsSync(path.join(root, "agent-session-domain.db"))
    || fs.existsSync(path.join(root, "codex-runtime-home"));
  return {
    ...brains, detected, paths: detected ? [root] : [],
    hint: "与 Codex、Claude Code 共用的记录在扫描时按来源分流，文件大小只计一次。",
  };
}

export async function scanOrca(homeDir, { year = String(new Date().getFullYear()), orca, sources = new Set(), orcaDiscovery } = {}) {
  const result = orca || createEmptyAdapterResult("orca");
  // Normal full scans have already routed these two sources in one pass.
  // A filtered scan must use the same routing, even without an app directory.
  if (!sources.has("claude")) await scanClaude(homeDir, { year, orca: result, orcaOnly: true });
  if (!sources.has("codex")) await scanCodex(homeDir, { year, orca: result, orcaOnly: true });
  const disc = orcaDiscovery || discoverOrca(homeDir);
  if (disc.files.length) {
    // Prefer a more complete mirror of a known Orca conversation without
    // importing unrelated native Antigravity threads.
    const privateIds = new Set(disc.files.map(conversationId));
    const files = new Map();
    for (const file of [...disc.files, ...discoverAntigravity(homeDir).files]) {
      const id = conversationId(file);
      if (!privateIds.has(id)) continue;
      const current = files.get(id);
      if (!current || (safeStat(file)?.size || 0) > (safeStat(current)?.size || 0)) files.set(id, file);
    }
    await scanBrains({ ...disc, files: [...files.values()] }, result, year);
  }
  result.detected = disc.detected || result.sessions.length > 0 || result.tokenRecords.length > 0;
  result.discoveredPaths = disc.paths;
  return result;
}
