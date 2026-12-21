import os from "node:os";
import { HARNESS_META, createEmptyAdapterResult } from "../schema.mjs";
import { resolveTimeRange, setActiveTimeZone } from "./utils.mjs";
import { discoverGrokBot, scanGrokBot, discoverMuse, scanMuse } from "./pa.mjs";
import {
  discoverClaude,
  scanClaude,
  discoverQoder,
  scanQoder,
  discoverQoderCN,
  scanQoderCN,
  discoverQwenWork,
  scanQwenWork,
} from "./claude.mjs";
import { discoverOrca, scanOrca } from "./orca.mjs";
import { discoverCodex, scanCodex } from "./codex.mjs";
import { discoverGeminiCli, scanGeminiCli } from "./gemini.mjs";
import { discoverAntigravity, scanAntigravity } from "./antigravity.mjs";
import { discoverCursor, scanCursor } from "./cursor.mjs";
import {
  discoverWorkBuddy,
  scanWorkBuddy,
  discoverCodeBuddy,
  scanCodeBuddy,
} from "./workbuddy.mjs";
import { discoverHermes, scanHermes } from "./hermes.mjs";
import { discoverOpenClaw, scanOpenClaw } from "./openclaw.mjs";
import {
  discoverOpenCode,
  scanOpenCode,
  discoverZCode,
  scanZCode,
  discoverMiMoCode,
  scanMiMoCode,
  discoverKilo,
  scanKilo,
} from "./opencode.mjs";
import { discoverDsh, scanDsh } from "./dsh.mjs";
import {
  discoverPi,
  scanPi,
  discoverMiniMax,
  scanMiniMax,
} from "./pi-family.mjs";
import {
  discoverDroid,
  scanDroid,
  discoverKiro,
  scanKiro,
  discoverKimi,
  scanKimi,
  discoverQwen,
  scanQwen,
  discoverGrok,
  scanGrok,
  discoverCopilot,
  scanCopilot,
  discoverGoose,
  scanGoose,
  discoverAmp,
  scanAmp,
  discoverZed,
  scanZed,
} from "./extra-cli.mjs";

export const ADAPTERS = [
  // Core & Claude-format family
  { id: "claude", discover: discoverClaude, scan: scanClaude },
  { id: "codex", discover: discoverCodex, scan: scanCodex },
  { id: "orca", discover: discoverOrca, scan: scanOrca },
  { id: "gemini", discover: discoverGeminiCli, scan: scanGeminiCli },
  { id: "hermes", discover: discoverHermes, scan: scanHermes },
  { id: "dsh", discover: discoverDsh, scan: scanDsh },
  { id: "openclaw", discover: discoverOpenClaw, scan: scanOpenClaw },
  // OpenCode SQLite family
  { id: "opencode", discover: discoverOpenCode, scan: scanOpenCode },
  { id: "zcode", discover: discoverZCode, scan: scanZCode },
  { id: "mimocode", discover: discoverMiMoCode, scan: scanMiMoCode },
  { id: "kilo", discover: discoverKilo, scan: scanKilo },
  // Tencent Buddy JSONL family
  { id: "workbuddy", discover: discoverWorkBuddy, scan: scanWorkBuddy },
  { id: "codebuddy", discover: discoverCodeBuddy, scan: scanCodeBuddy },
  // IDE / Agent workspaces
  { id: "cursor", discover: discoverCursor, scan: scanCursor },
  { id: "antigravity", discover: discoverAntigravity, scan: scanAntigravity },
  // Claude-format domestic family
  { id: "qoder", discover: discoverQoder, scan: scanQoder },
  { id: "qodercn", discover: discoverQoderCN, scan: scanQoderCN },
  { id: "qwenwork", discover: discoverQwenWork, scan: scanQwenWork },
  // Pi runtime JSONL family
  { id: "pi", discover: discoverPi, scan: scanPi },
  { id: "minimax", discover: discoverMiniMax, scan: scanMiniMax },
  // Extra local-first CLI / IDE harnesses
  { id: "droid", discover: discoverDroid, scan: scanDroid },
  { id: "kiro", discover: discoverKiro, scan: scanKiro },
  { id: "kimi", discover: discoverKimi, scan: scanKimi },
  { id: "qwen", discover: discoverQwen, scan: scanQwen },
  { id: "grok", discover: discoverGrok, scan: scanGrok },
  { id: "copilot", discover: discoverCopilot, scan: scanCopilot },
  { id: "goose", discover: discoverGoose, scan: scanGoose },
  { id: "amp", discover: discoverAmp, scan: scanAmp },
  { id: "zed", discover: discoverZed, scan: scanZed },
  // Cloud Personal Agents (Beta opt-in)
  { id: "grokbot", discover: discoverGrokBot, scan: scanGrokBot },
  { id: "muse", discover: discoverMuse, scan: scanMuse },
];

export function discoverAllHarnesses(homeDir = os.homedir(), { include } = {}) {
  const allow = include?.length ? new Set(include) : null;
  return ADAPTERS.filter((a) => !allow || allow.has(a.id)).map((a) => {
    const disc = a.discover(homeDir);
    if (a.id === "orca" && allow) {
      // Include the cost of inspecting shared logs when their native adapters
      // are not listed. File names alone cannot confirm the session owner.
      for (const [id, discover] of [["codex", discoverCodex], ["claude", discoverClaude]]) {
        if (allow.has(id)) continue;
        const shared = discover(homeDir);
        if (!shared.detected) continue;
        disc.files.push(...shared.files);
        disc.paths.push(...shared.paths);
        disc.totalBytes += shared.totalBytes;
      }
    }
    return {
      id: a.id,
      name: HARNESS_META[a.id]?.name || a.id,
      tier: HARNESS_META[a.id]?.tier || "T2",
      kind: HARNESS_META[a.id]?.kind || "local",
      detected: disc.detected,
      fileCount: disc.files.length,
      totalBytes: disc.totalBytes,
      paths: disc.paths.map((p) => p.replace(homeDir, "~")),
      ...(disc.hint ? { hint: disc.hint } : {}),
    };
  });
}

export async function scanAllHarnesses({
  homeDir = os.homedir(),
  year = String(new Date().getFullYear()),
  from = null,
  to = null,
  days = null,
  tz = null,
  timeRange = null,
  include,
  onProgress,
} = {}) {
  const effectiveRange = timeRange || resolveTimeRange({ year, from, to, days, tz });
  const effectiveTz = tz || effectiveRange?.timeZone || null;
  const allow = include?.length ? new Set(include) : null;
  const targets = ADAPTERS.filter((a) => !allow || allow.has(a.id));
  const results = [];
  // Per-scan state only. Claude and Codex precede Orca in the registry.
  const orca = !allow || allow.has("orca") ? createEmptyAdapterResult("orca") : null;
  const orcaDiscovery = (orca || allow?.has("antigravity")) ? discoverOrca(homeDir) : null;
  const sources = new Set(targets.map((a) => a.id));

  const prevTz = setActiveTimeZone(effectiveTz);
  try {
    for (let i = 0; i < targets.length; i++) {
      const adapter = targets[i];
      if (onProgress) {
        onProgress({
          step: i + 1,
          total: targets.length,
          harness: adapter.id,
          name: HARNESS_META[adapter.id]?.name || adapter.id,
        });
      }
      try {
        const res = await adapter.scan(homeDir, { year: effectiveRange, orca, sources, orcaDiscovery });
        results.push(res);
      } catch (err) {
        results.push({
          harness: adapter.id,
          detected: false,
          discoveredPaths: [],
          warnings: [`扫描 ${adapter.id} 时遇到异常已自动跳过：${err?.message || String(err)}`],
          sessions: [],
          events: [],
          tokenRecords: [],
          mood: {
            politeCount: 0,
            frustratedCount: 0,
            politeTurnCount: 0,
            frustratedTurnCount: 0,
            nightUserTurns: 0,
            nightFrustratedTurns: 0,
            userMessageCharsTotal: 0,
            userMessageCountForChars: 0,
            topics: {},
          },
          toolBreakdown: {},
          projectLabels: {},
          installedSkills: [],
          skillUsage: {},
          quirks: {
            continueCount: 0,
            bugPanicCount: 0,
            pleaseHelpCount: 0,
            emDashCount: 0,
          },
        });
      }
    }
  } finally {
    setActiveTimeZone(prevTz);
  }

  return results;
}
