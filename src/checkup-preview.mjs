import { TOOL_EVIDENCE_VERSION } from "./tool-evidence.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Built-in Agent Checkup (Beta) — Fast (<20ms) Read-Only Layer-0 Quick Pulse.
 *
 * Builds an honest 4-dimension numeric snapshot locally from:
 *  1) Already-computed Layer-0 `summary.eval` + `summary.tokens` + `summary.rhythm` + `summary.skills`
 *  2) Lightweight read-only line counts on global agent instruction files (AGENTS.md / CLAUDE.md / GEMINI.md)
 */

const GLOBAL_RULE_CANDIDATES = [
  { label: "~/.claude/CLAUDE.md", rel: [".claude", "CLAUDE.md"] },
  { label: "~/.codex/AGENTS.md", rel: [".codex", "AGENTS.md"] },
  { label: "~/.gemini/GEMINI.md", rel: [".gemini", "GEMINI.md"] },
  { label: "~/.cursor/rules", rel: [".cursor", "rules"] },
  { label: "~/.agents/AGENTS.md", rel: [".agents", "AGENTS.md"] },
];

function countRuleLinesSafe(filePath) {
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size > 512 * 1024) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    return raw ? raw.split(/\r?\n/).length : 0;
  } catch {
    return null;
  }
}

function collectRuleFilePaths(targetPath, depth = 0, out = []) {
  if (depth > 2 || out.length >= 64) return out;
  try {
    const st = fs.statSync(targetPath);
    if (st.isFile()) {
      out.push(targetPath);
      return out;
    }
    if (st.isDirectory()) {
      const entries = fs.readdirSync(targetPath, { withFileTypes: true });
      for (const ent of entries) {
        if (out.length >= 64) break;
        if (ent.name.startsWith(".")) continue;
        const child = path.join(targetPath, ent.name);
        if (ent.isFile() && /\.(mdc|md)$/i.test(ent.name)) {
          out.push(child);
        } else if (ent.isDirectory() && depth < 2) {
          collectRuleFilePaths(child, depth + 1, out);
        }
      }
    }
  } catch {
    // ignore unreadable paths
  }
  return out;
}

function probeGlobalRuleBudget(homeDir) {
  let scanned = 0;
  let over200 = 0;
  let maxLines = 0;
  for (const item of GLOBAL_RULE_CANDIDATES) {
    const full = path.join(homeDir, ...item.rel);
    const files = collectRuleFilePaths(full);
    for (const filePath of files) {
      const lines = countRuleLinesSafe(filePath);
      if (lines == null) continue;
      scanned += 1;
      if (lines > 200) over200 += 1;
      if (lines > maxLines) maxLines = lines;
    }
  }
  return { scanned, over200, maxLines };
}

function worstStatus(list) {
  const rank = { red: 0, yellow: 1, green: 2, unknown: 3 };
  let cur = "green";
  let seen = false;
  for (const st of list) {
    if (!st || !(st in rank)) continue;
    if (!seen || rank[st] < rank[cur]) {
      cur = st;
      seen = true;
    }
  }
  return seen ? cur : "unknown";
}

export function buildCheckupPreview({ summary = null, homeDir = os.homedir(), skipDiskProbe = false, ruleCounts = null } = {}) {
  const s = summary || {};
  const ev = s.eval || {};
  const m = ev.metrics || {};
  const items = Array.isArray(ev.items) ? ev.items : [];
  const itemById = Object.fromEntries(items.map((it) => [it.id, it]));

  const reworkPct = Number(m.reworkRatePct || 0);
  const p90Chain = Number(m.p90Chain || 0);
  const toolsPerTurn = Number(m.toolsPerTurn || 0);
  const continuePct = Number(m.continueRatePct || 0);
  const oneShotPct = Number(m.oneShotDropPct || 0);
  const nightDrift = Number(m.nightDriftRatio || 0);

  const tok = s.tokens || {};
  const inputTotal = Number(tok.inputTokens || 0) + Number(tok.cacheWriteTokens || 0) + Number(tok.cacheReadTokens || 0);
  const cacheHitPct = inputTotal > 0 ? Math.round((Number(tok.cacheReadTokens || 0) / inputTotal) * 100) : null;

  const sk = s.skills || {};
  const installedSkills = s.isDemo || sk.evidenceVersion === TOOL_EVIDENCE_VERSION
    ? Number(sk.installedCount || sk.totalInstalled || 0) : 0;
  // An absent explicit call is not proof a discovered skill was idle.
  const zeroUseSkills = s.isDemo ? Math.max(0, installedSkills - Number(sk.usedCount || 0)) : null;

  const ruleBudget = skipDiskProbe || s.isDemo
    ? { scanned: s.isDemo ? 3 : 0, over200: s.isDemo ? 1 : 0, maxLines: s.isDemo ? 268 : 0 }
    : probeGlobalRuleBudget(homeDir);
  if (skipDiskProbe && !s.isDemo && ruleCounts) {
    for (const k of ["scanned", "over200", "maxLines"]) {
      if (Number.isSafeInteger(ruleCounts[k]) && ruleCounts[k] >= 0) ruleBudget[k] = ruleCounts[k];
    }
  }

  const sessions = Number(s.totals?.sessions || 0);
  const hasSessions = sessions > 0;
  const userTurns = Number(s.totals?.userTurns || 0);
  const avgTurns = sessions > 0 ? +(userTurns / sessions).toFixed(1) : 0;
  const lateNightDays = Number(s.rhythm?.lateNightDays || 0);
  const topHarness = Array.isArray(s.harnesses) && s.harnesses[0] ? s.harnesses[0] : null;

  const execStatus = hasSessions
    ? worstStatus([itemById.rework?.status, itemById.autonomy?.status, itemById.stall?.status])
    : "unknown";
  const effStatus = hasSessions
    ? worstStatus([
        itemById.dropOff?.status,
        cacheHitPct != null ? (cacheHitPct < 45 ? "yellow" : "green") : null,
      ])
    : "unknown";
  const assetsStatus = !hasSessions
    ? "unknown"
    : ruleBudget.over200 > 0
      ? "yellow"
      : zeroUseSkills != null && zeroUseSkills >= 10
        ? "yellow"
        : ruleBudget.scanned > 0 || installedSkills > 0
          ? "green"
          : "unknown";
  const collabStatus = !hasSessions
    ? "unknown"
    : itemById.nightDrift?.status ||
      (nightDrift >= 1.5 ? "yellow" : lateNightDays > 0 || userTurns > 0 ? "green" : "unknown");

  const departments = [
    {
      id: "exec",
      code: "01",
      titleZh: "执行与交付可靠度",
      titleEn: "Execution & Delivery",
      status: execStatus,
      headlineZh: "纠偏词命中 " + reworkPct.toFixed(1) + "%",
      headlineEn: "Correction keywords " + reworkPct.toFixed(1) + "%",
      subZh: `P90 连续 ${p90Chain} 步 · 早停催促 ${continuePct.toFixed(1)}%`,
      subEn: `P90 chain ${p90Chain} · stall nudge ${continuePct.toFixed(1)}%`,
    },
    {
      id: "eff",
      code: "02",
      titleZh: "上下文与运行效率",
      titleEn: "Context & Efficiency",
      status: effStatus,
      headlineZh: cacheHitPct != null ? `缓存读占比 ${cacheHitPct}%` : `每轮工具 ${toolsPerTurn} 步`,
      headlineEn: cacheHitPct != null ? `Cache read ${cacheHitPct}%` : `${toolsPerTurn} tools/turn`,
      subZh: `单轮短会话 ${oneShotPct.toFixed(1)}% · 每轮 ${toolsPerTurn} 步`,
      subEn: `1-turn drop ${oneShotPct.toFixed(1)}% · ${toolsPerTurn} tools/turn`,
    },
    {
      id: "assets",
      code: "03",
      titleZh: "配置与工具资产",
      titleEn: "Config & Tool Assets",
      status: assetsStatus,
      headlineZh: ruleBudget.over200 > 0
        ? `${ruleBudget.over200} 份规则超 200 行 (最高 ${ruleBudget.maxLines})`
        : ruleBudget.scanned > 0
          ? `已检 ${ruleBudget.scanned} 份全局规则 (均 ≤200 行)`
          : installedSkills > 0
            ? `已装 ${installedSkills} 个 Skill`
            : "轻量速检就绪",
      headlineEn: ruleBudget.over200 > 0
        ? `${ruleBudget.over200} rule file(s) >200 lines (max ${ruleBudget.maxLines})`
        : ruleBudget.scanned > 0
          ? `${ruleBudget.scanned} global rule file(s) checked (≤200L)`
          : installedSkills > 0
            ? `${installedSkills} skills installed`
            : "Quick pulse ready",
      subZh: installedSkills > 0
        ? zeroUseSkills == null ? `已装 ${installedSkills} 个 Skill` : `已装 ${installedSkills} 个 Skill · 本期 ${zeroUseSkills} 个 0 调用`
        : "规则体积与闲置扩展基础速检",
      subEn: installedSkills > 0
        ? zeroUseSkills == null ? `${installedSkills} skills installed` : `${installedSkills} installed skills · ${zeroUseSkills} idle this window`
        : "Rule budget & idle extension baseline",
    },
    {
      id: "collab",
      code: "04",
      titleZh: "本人协作节律",
      titleEn: "Collaboration Rhythm",
      status: collabStatus,
      headlineZh: nightDrift > 0 ? `深夜纠偏倍率 ${nightDrift.toFixed(2)}×` : `均 ${avgTurns} 轮/会话`,
      headlineEn: nightDrift > 0 ? `Night drift ${nightDrift.toFixed(2)}×` : `Avg ${avgTurns} turns/chat`,
      subZh: `${lateNightDays} 个深夜活跃${topHarness ? ` · 主力 ${topHarness.shortName || topHarness.name} ${topHarness.sharePct || 0}%` : ""}`,
      subEn: `${lateNightDays} late nights${topHarness ? ` · lead ${topHarness.shortName || topHarness.name} ${topHarness.sharePct || 0}%` : ""}`,
    },
  ];

  const overallStatus = worstStatus(departments.map((d) => d.status));
  const watchCount = departments.filter((d) => d.status === "red" || d.status === "yellow").length;

  return {
    version: "preview-1",
    isPreview: true,
    overallStatus,
    watchCount,
    coverage: {
      totalSessions: sessions,
      activeHarnesses: Array.isArray(s.harnesses) ? s.harnesses.length : 0,
      scannedRuleFiles: ruleBudget.scanned,
    },
    departments,
    ruleBudget,
    zeroUseSkills,
  };
}

export function formatCheckupPreviewTerminal(preview, summary = null) {
  const p = preview || buildCheckupPreview({ summary });
  const icon = { red: "🔴", yellow: "🟡", green: "🟢", unknown: "⚪" };
  const lines = [
    "",
    "🩺 Agent 体检 (Beta) · 轻量数字初诊（Layer-0 速检）",
    "────────────────────────────────────────────",
  ];
  for (const d of p.departments || []) {
    lines.push(`  ${icon[d.status] || "⚪"} [${d.code}] ${d.titleZh.padEnd(10)}  ${d.headlineZh}  (${d.subZh})`);
  }
  lines.push("────────────────────────────────────────────");
  lines.push("");
  return lines.join("\n");
}
