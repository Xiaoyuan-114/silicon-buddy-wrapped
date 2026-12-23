import { TOOL_EVIDENCE_VERSION } from "./tool-evidence.mjs";

/**
 * Shared data contract between:
 *  Layer 1 (Deterministic Local Scanner -> summary.json)
 *  Layer 2 (User's Own Agent via SKILL.md -> narrative.json)
 *  Layer 3 (Local 127.0.0.1 Web Viewer & 3:4/9:16 Card Exporter)
 */

export const SUMMARY_SCHEMA_VERSION = "1.0.0";

export const HARNESS_META = {
  claude: {
    id: "claude",
    name: "Claude Code",
    shortName: "Claude",
    color: "#D97757",
    tier: "T1",
    supportsTokens: true,
  },
  codex: {
    id: "codex",
    name: "Codex",
    shortName: "Codex",
    color: "#5E7CFF",
    tier: "T1",
    supportsTokens: true,
  },
  orca: {
    id: "orca",
    name: "Orca",
    shortName: "Orca",
    color: "#008F8C",
    tier: "T1",
    supportsTokens: true, // Only where the underlying runtime records usage.
  },
  gemini: {
    id: "gemini",
    name: "Gemini CLI",
    shortName: "Gemini",
    color: "#4285F4",
    tier: "T1",
    supportsTokens: true,
  },
  hermes: {
    id: "hermes",
    name: "Hermes Agent",
    shortName: "Hermes",
    color: "#8B5CF6",
    tier: "T1",
    supportsTokens: true,
  },
  openclaw: {
    id: "openclaw",
    name: "OpenClaw",
    shortName: "OpenClaw",
    color: "#EF4444",
    tier: "T1",
    supportsTokens: true,
  },
  opencode: {
    id: "opencode",
    name: "OpenCode",
    shortName: "OpenCode",
    color: "#0EA5E9",
    tier: "T1",
    supportsTokens: true,
  },
  workbuddy: {
    id: "workbuddy",
    name: "WorkBuddy",
    shortName: "WorkBuddy",
    color: "#06C896",
    tier: "T1",
    supportsTokens: true, // Local projects/*.jsonl providerData.rawUsage + session_usage
  },
  codebuddy: {
    id: "codebuddy",
    name: "CodeBuddy",
    shortName: "CodeBuddy",
    color: "#6C4DFF",
    tier: "T1",
    supportsTokens: true,
  },
  cursor: {
    id: "cursor",
    name: "Cursor",
    shortName: "Cursor",
    color: "#F59E0B",
    tier: "T2",
    supportsTokens: true, // Partial: reads bubbleId tokenCount when recorded by Cursor
  },
  antigravity: {
    id: "antigravity",
    name: "Antigravity",
    shortName: "Antigravity",
    color: "#EC4899",
    tier: "T2",
    supportsTokens: false,
  },
  dsh: {
    id: "dsh",
    name: "DSH",
    shortName: "DSH",
    color: "#4D6BFE",
    tier: "T1",
    supportsTokens: true,
  },
  // OpenCode SQLite family
  zcode: {
    id: "zcode",
    name: "ZCode",
    shortName: "ZCode",
    color: "#3B82F6",
    tier: "T1",
    supportsTokens: true,
  },
  mimocode: {
    id: "mimocode",
    name: "MiMo Code",
    shortName: "MiMo",
    color: "#F97316",
    tier: "T1",
    supportsTokens: true,
  },
  kilo: {
    id: "kilo",
    name: "Kilo Code",
    shortName: "Kilo",
    color: "#A855F7",
    tier: "T1",
    supportsTokens: true,
  },
  // Claude JSONL family
  qoder: {
    id: "qoder",
    name: "Qoder",
    shortName: "Qoder",
    color: "#14B8A6",
    tier: "T2",
    supportsTokens: false,
  },
  qodercn: {
    id: "qodercn",
    name: "Qoder CN",
    shortName: "Qoder CN",
    color: "#0D9488",
    tier: "T2",
    supportsTokens: false,
  },
  qwenwork: {
    id: "qwenwork",
    name: "千问办公",
    shortName: "千问办公",
    color: "#615CED",
    tier: "T2",
    supportsTokens: false,
  },
  // Pi runtime JSONL family
  pi: {
    id: "pi",
    name: "Pi",
    shortName: "Pi",
    color: "#DB2777",
    tier: "T1",
    supportsTokens: true,
  },
  minimax: {
    id: "minimax",
    name: "MiniMax Code",
    shortName: "MiniMax",
    color: "#E11D48",
    tier: "T1",
    supportsTokens: true,
  },
  // Extra local-first CLI / IDE harnesses
  droid: {
    id: "droid",
    name: "Factory Droid",
    shortName: "Droid",
    color: "#D97706",
    tier: "T1",
    supportsTokens: true,
  },
  kiro: {
    id: "kiro",
    name: "Kiro",
    shortName: "Kiro",
    color: "#7C3AED",
    tier: "T2",
    supportsTokens: false,
  },
  kimi: {
    id: "kimi",
    name: "Kimi Code",
    shortName: "Kimi",
    color: "#334155",
    tier: "T1",
    supportsTokens: true,
  },
  qwen: {
    id: "qwen",
    name: "Qwen Code",
    shortName: "Qwen",
    color: "#615CED",
    tier: "T1",
    supportsTokens: true,
  },
  grok: {
    id: "grok",
    name: "Grok Build",
    shortName: "Grok",
    color: "#374151",
    tier: "T1",
    supportsTokens: true,
  },
  copilot: {
    id: "copilot",
    name: "Copilot CLI",
    shortName: "Copilot",
    color: "#475569",
    tier: "T2",
    supportsTokens: false,
  },
  goose: {
    id: "goose",
    name: "Goose",
    shortName: "Goose",
    color: "#0F766E",
    tier: "T1",
    supportsTokens: true,
  },
  amp: {
    id: "amp",
    name: "Amp",
    shortName: "Amp",
    color: "#DC2626",
    tier: "T1",
    supportsTokens: true,
  },
  zed: {
    id: "zed",
    name: "Zed",
    shortName: "Zed",
    color: "#2563EB",
    tier: "T2",
    supportsTokens: false,
  },
  // Cloud Personal Agents (Beta opt-in via PA toggle)
  grokbot: {
    id: "grokbot",
    name: "Grok Bot",
    shortName: "Grok Bot",
    color: "#111827",
    tier: "T2",
    kind: "pa",
    supportsTokens: false,
  },
  muse: {
    id: "muse",
    name: "Meta Muse",
    shortName: "Meta Muse",
    color: "#0082FB",
    tier: "T2",
    kind: "pa",
    supportsTokens: false,
  },
};

export const PA_PUBLIC_PROJECTS = {
  "pa:grokbot": "Grok Bot",
  "pa:muse": "Muse Project",
};

export function isPaHarness(id) {
  return HARNESS_META[id]?.kind === "pa";
}

export function createEmptyAdapterResult(harnessId) {
  return {
    harness: harnessId,
    detected: false,
    discoveredPaths: [],
    warnings: [],
    /**
     * Normalized sessions:
     * {
     *   id: string,
     *   harness: string,
     *   projectHash: string | null,
     *   startedAt: number (epoch ms),
     *   endedAt: number (epoch ms),
     *   userTurns: number,
     *   assistantTurns: number,
     *   toolCalls: number,
     *   maxConsecutiveTools: number,
     *   models: Record<string, number>, // turns per model
     *   hasTokenData: boolean,
     *   tokenRangeOnly?: boolean
     * }
     */
    sessions: [],
    /**
     * Individual event timestamps (epoch ms) for accurate 24h clock, streaks,
     * active duration heuristic (<15min gap), and late-night "最晚一战".
     * { ts: number, harness: string, role: "user"|"assistant", sessionId: string, projectHash?: string|null }
     */
    events: [],
    /**
     * Model-attributed token records (strictly split non-cached vs cache read):
     * {
     *   harness: string,
     *   model: string,
     *   date: "YYYY-MM-DD",
     *   inputTokens: number,       // uncached input
     *   cacheWriteTokens: number,  // newly created prompt cache
     *   cacheReadTokens: number,   // cached prompt reads
     *   outputTokens: number,      // completion + reasoning
     *   reasoningTokens?: number
     * }
     */
    tokenRecords: [],
    /**
     * Local deterministic mood & topic counts (zero raw text ever kept):
     */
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
    toolEvidenceVersion: TOOL_EVIDENCE_VERSION,
    toolBreakdown: Object.create(null),
    /**
     * Strictly local-only basename map (projectHash -> short folder name, never full paths).
     * Never serialized into LLM-facing summary.json; written separately to 0600 local-labels.json.
     */
    projectLabels: {},
    /**
     * Locally detected skill manifests. Installation source is unknown.
     */
    installedSkills: [],
    /**
     * Explicit skill-tool calls only. This does not imply successful execution.
     */
    skillUsage: Object.create(null),
    /**
     * Local quirky AI-culture counters (zero raw text ever kept)
     */
    quirks: {
      continueCount: 0,
      bugPanicCount: 0,
      pleaseHelpCount: 0,
      emDashCount: 0,
    },
  };
}
