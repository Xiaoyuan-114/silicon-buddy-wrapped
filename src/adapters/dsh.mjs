import { explicitSkillName, qualifiedToolName } from "../tool-evidence.mjs";
import fs from "node:fs";
import path from "node:path";
import { createEmptyAdapterResult } from "../schema.mjs";
import { countMoodAndTopics, hashProjectKey, normalizeModelName } from "../redact.mjs";
import {
  addAssistantEmDashes,
  addMood,
  extractTextFromContent,
  isFileOlderThanRange,
  isTimestampInYear,
  listInstalledSkillsDir,
  parseTimestampMs,
  recordSkillUse,
  safeStat,
  streamJsonl,
  streamZstdJsonl,
  sumFileSizesBytes,
  toLocalDateKey,
  walkFiles,
} from "./utils.mjs";

export function discoverDsh(homeDir) {
  const root = path.join(homeDir, ".dsh");
  if (!fs.existsSync(root)) return { detected: false, files: [], totalBytes: 0, paths: [] };

  const files = walkFiles(
    path.join(root, "sessions"),
    (f, n) => n.endsWith(".jsonl.zstd") || n.endsWith(".jsonl")
  );
  return {
    detected: files.length > 0,
    files,
    totalBytes: sumFileSizesBytes(files),
    paths: [root],
  };
}

export async function scanDsh(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("dsh");
  const disc = discoverDsh(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;
  result.installedSkills = listInstalledSkillsDir(path.join(homeDir, ".dsh", "skills"));

  // Pick the newest generation by number, never by directory ordering or mtime.
  const generations = new Map();
  for (const file of disc.files) {
    const m = /^session(?:\.v([1-9]\d*))?\.jsonl(?:\.zstd)?$/.exec(path.basename(file));
    const key = m ? path.dirname(file) : file;
    const version = m ? Number(m[1] || 0) : null;
    const prior = generations.get(key);
    if (!prior || version > prior.version) generations.set(key, { file, version });
    else if (version === prior.version) prior.ambiguous = true;
  }
  const warn = () => {
    const msg = "DSH 部分会话代际、编码或继承标记不兼容，已跳过。";
    if (!result.warnings.includes(msg)) result.warnings.push(msg);
  };
  const seenSessions = new Set();
  for (const { file, version, ambiguous } of generations.values()) {
    if (ambiguous || version > 4) { warn(); continue; }
    const st = safeStat(file);
    if (isFileOlderThanRange(st, year)) continue;

    let pending = createEmptyAdapterResult("dsh");
    let sessionId = path.basename(path.dirname(file));
    const projFolder = path.basename(path.dirname(path.dirname(file)));
    let projectHash = hashProjectKey(projFolder, pending.projectLabels);
    let currentModel = "deepseek";
    let delegationDepth = 0;
    let startedAt = Infinity;
    let endedAt = 0;
    let userTurns = 0;
    let assistantTurns = 0;
    const seenCalls = new Set();
    let toolCalls = 0;
    let consecutiveTools = 0;
    let maxConsecutiveTools = 0;
    let hasTokenData = false;
    let models = {};

    let rejected = false;
    let seeded = false;
    let seedFound = false;
    let createdAt = 0;
    let skip = 0;
    let header = false;
    const reader = file.endsWith(".zstd") ? streamZstdJsonl : streamJsonl;
    try {
      await reader(file, (obj) => {
        if (rejected) return;
        if (obj.type === "session") {
          if (header) { rejected = true; return; }
          header = true;
          if ((version != null && obj.version != null && Number(obj.version) !== version) ||
              (obj.id && seenSessions.has(obj.id))) {
            rejected = true;
            warn();
            return;
          }
          // Newer DSH forks mark the inherited prefix with parentSession + seedLength and cut it at session/end-seed.
          seeded = obj.isSeeded === true || Boolean(obj.parentSession);
          skip = seeded ? 0 : Math.max(0, Number(obj.seedLength) || 0);
          if (obj.id) sessionId = obj.id;
          if (obj.delegationDepth != null) delegationDepth = Number(obj.delegationDepth) || 0;
          if (obj.cwd) projectHash = hashProjectKey(obj.cwd, pending.projectLabels) || projectHash;
          const cts = parseTimestampMs(obj.createdAt);
          if (cts && isTimestampInYear(cts, year)) {
            createdAt = cts;
            if (cts < startedAt) startedAt = cts;
            if (cts > endedAt) endedAt = cts;
          }
          return;
        }

        if (version != null && !header) { rejected = true; warn(); return; }
        if (seeded && obj.type === "session/end-seed") {
          // Nested forks retain earlier markers. Only the last cut is authoritative.
          seedFound = true;
          const labels = pending.projectLabels;
          pending = createEmptyAdapterResult("dsh");
          pending.projectLabels = labels;
          currentModel = "deepseek";
          startedAt = createdAt || Infinity;
          endedAt = createdAt;
          userTurns = assistantTurns = toolCalls = consecutiveTools = maxConsecutiveTools = 0;
          hasTokenData = false;
          models = {};
          seenCalls.clear();
          return;
        }
        if (seeded && !seedFound) return;
        if (skip > 0) { skip--; return; }
        if (obj.type === "request/header" || obj.type === "request/context") {
          const m = obj.data?.header?.config?.model || obj.data?.model;
          if (m) currentModel = normalizeModelName(m);
          return;
        }

        const ts = parseTimestampMs(obj.time || obj.time0 || obj.timestamp || obj.createdAt);
        if (!ts || !isTimestampInYear(ts, year)) return;

        if (obj.type === "user/message") {
          if (delegationDepth > 0) return;
          // Only count genuine human turns (ignore internal subagent/system injections when marked)
          const srcKind = obj.data?.source?.kind || obj.data?.source?.type || "";
          if (srcKind && /system|internal|subagent/i.test(String(srcKind))) return;
          userTurns += 1;
          consecutiveTools = 0;
          if (ts < startedAt) startedAt = ts;
          if (ts > endedAt) endedAt = ts;
          pending.events.push({
            ts,
            harness: "dsh",
            role: "user",
            sessionId: `dsh:${sessionId}`,
            projectHash,
          });
          const text = extractTextFromContent(obj.data?.content);
          addMood(pending.mood, text, { countMoodAndTopics, quirks: pending.quirks, ts });
        } else if (obj.type === "assistant/message") {
          if (delegationDepth === 0) {
            assistantTurns += 1;
            if (ts < startedAt) startedAt = ts;
            if (ts > endedAt) endedAt = ts;
            if (currentModel !== "unknown") models[currentModel] = (models[currentModel] || 0) + 1;
            pending.events.push({
              ts,
              harness: "dsh",
              role: "assistant",
              sessionId: `dsh:${sessionId}`,
              projectHash,
            });
          }
          const aText = extractTextFromContent(obj.data?.message?.content);
          if (aText) addAssistantEmDashes(pending.quirks, aText);

          const u = obj.data?.usage || obj.data?.message?.usage;
          if (u && typeof u === "object") {
            const inputTokens = Number(u.inputTokens || u.input_tokens || 0);
            const outputTokens = Number(u.outputTokens || u.output_tokens || 0);
            const cacheReadTokens = Number(u.cacheReadTokens || u.cache_read_tokens || 0);
            const cacheWriteTokens = Number(u.cacheWriteTokens || u.cache_write_tokens || 0);
            if (inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens > 0) {
              hasTokenData = true;
              pending.tokenRecords.push({
                harness: "dsh",
                model: currentModel,
                date: toLocalDateKey(ts),
                inputTokens,
                cacheWriteTokens,
                cacheReadTokens,
                outputTokens,
              });
            }
          }
        } else if (obj.type === "tool/call") {
          const callId = obj.data?.call_id || obj.data?.callId || obj.data?.id;
          if (callId && seenCalls.has(callId)) return;
          if (callId) seenCalls.add(callId);
          toolCalls += 1;
          consecutiveTools += 1;
          if (consecutiveTools > maxConsecutiveTools) maxConsecutiveTools = consecutiveTools;
          const tName = qualifiedToolName(obj.data?.name, obj.data?.namespace);
          pending.toolBreakdown[tName] = (pending.toolBreakdown[tName] || 0) + 1;
          if (tName === "skill") {
            recordSkillUse(pending.skillUsage, explicitSkillName(obj.data.arguments, obj.data));
          }
        }
      });
    } catch {
      warn();
      continue;
    }

    if ((seeded && !seedFound) || skip || rejected || seenSessions.has(sessionId)) { warn(); continue; }
    // Commit after a complete read, so rejected files contribute no partial counts.
    for (const event of pending.events) result.events.push(event);
    for (const record of pending.tokenRecords) result.tokenRecords.push(record);
    for (const field of ["skillUsage", "toolBreakdown", "mood", "quirks"]) {
      for (const [key, value] of Object.entries(pending[field])) {
        if (typeof value === "number") result[field][key] = (result[field][key] || 0) + value;
      }
    }
    for (const [key, value] of Object.entries(pending.mood.topics)) {
      result.mood.topics[key] = (result.mood.topics[key] || 0) + value;
    }
    Object.assign(result.projectLabels, pending.projectLabels);
    seenSessions.add(sessionId);
    if (delegationDepth === 0 && (userTurns > 0 || assistantTurns > 0 || toolCalls > 0)) {
      result.sessions.push({
        id: `dsh:${sessionId}`,
        harness: "dsh",
        projectHash,
        startedAt: startedAt === Infinity ? endedAt : startedAt,
        endedAt: Math.max(endedAt, startedAt === Infinity ? 0 : startedAt),
        userTurns,
        assistantTurns,
        toolCalls,
        maxConsecutiveTools,
        models,
        hasTokenData,
      });
    }
  }

  return result;
}
