import { firstToolCall, qualifiedToolName } from "../tool-evidence.mjs";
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
  normalizeTokenUsage,
  openSqliteReadOnly,
  parseTimestampMs,
  safeStat,
  streamJsonl,
  sumFileSizesBytes,
  toLocalDateKey,
  walkFiles,
} from "./utils.mjs";

function getCursorDbPaths(homeDir) {
  const candidates = [
    // macOS
    path.join(homeDir, "Library/Application Support/Cursor/User/globalStorage/state.vscdb"),
    // Linux
    path.join(homeDir, ".config/Cursor/User/globalStorage/state.vscdb"),
    // Windows
    path.join(homeDir, "AppData/Roaming/Cursor/User/globalStorage/state.vscdb"),
  ];
  return candidates.filter((p) => fs.existsSync(p));
}

function getCursorTranscriptFiles(homeDir) {
  const projectsRoot = path.join(homeDir, ".cursor", "projects");
  if (!fs.existsSync(projectsRoot)) return [];
  return walkFiles(
    projectsRoot,
    (fullPath, name) => name.endsWith(".jsonl") && fullPath.split(path.sep).includes("agent-transcripts")
  );
}

export function discoverCursor(homeDir) {
  const dbs = getCursorDbPaths(homeDir);
  const transcripts = getCursorTranscriptFiles(homeDir);
  const files = [...dbs, ...transcripts];
  const paths = [...dbs];
  if (transcripts.length > 0) paths.push(path.join(homeDir, ".cursor", "projects"));
  return {
    detected: files.length > 0,
    files,
    dbs,
    transcripts,
    totalBytes: sumFileSizesBytes(files),
    paths,
  };
}

function extractInlineCursorTimestamp(text) {
  if (!text || typeof text !== "string") return null;
  const m = text.match(/<timestamp>([^<]+)<\/timestamp>/i);
  if (!m) return null;
  let raw = m[1].trim();
  // Normalize "(UTC+8)" / "(UTC-5)" style suffix into parseable GMT offset
  const tzMatch = raw.match(/\s*\(UTC\s*([+-]?\d{1,2})\)\s*$/i);
  if (tzMatch) {
    const h = Number(tzMatch[1]);
    const sign = h >= 0 ? "+" : "-";
    const padH = String(Math.abs(h)).padStart(2, "0");
    raw = `${raw.slice(0, tzMatch.index).trim()} GMT${sign}${padH}00`;
  }
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Strictly reads ONLY `composerData:*` and `bubbleId:*` from `cursorDiskKV`
 * plus local `~/.cursor/projects/<project>/agent-transcripts/*.jsonl` transcripts.
 * NEVER reads ItemTable, auth tokens, or calls any remote Cursor API.
 */
export async function scanCursor(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("cursor");
  const disc = discoverCursor(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  const seenComposerIds = new Set();

  // 1. IDE Composer chats in globalStorage/state.vscdb (`cursorDiskKV` ONLY)
  for (const dbPath of disc.dbs) {
    const opened = await openSqliteReadOnly(dbPath);
    if (!opened || opened.error) {
      result.warnings.push(`Cursor state.vscdb 只读打开失败（已跳过，可关闭 Cursor 后重试）：${opened?.error || "unknown"}`);
      continue;
    }

    const { db } = opened;
    try {
      const hasDiskKv = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'cursorDiskKV'")
        .get();
      if (!hasDiskKv) continue;

      const sessionMap = new Map();
      const seenCalls = new Set();

      // Read composerData:* for session creation timestamps & model metadata
      const compRows = db
        .prepare("SELECT key, value FROM cursorDiskKV WHERE key LIKE 'composerData:%'")
        .all();

      for (const row of compRows) {
        const composerId = String(row.key).slice("composerData:".length);
        seenComposerIds.add(composerId);
        const raw = Buffer.isBuffer(row.value) ? row.value.toString("utf8") : String(row.value || "");
        if (!raw || raw[0] !== "{") continue;
        let data;
        try {
          data = JSON.parse(raw);
        } catch {
          continue;
        }

        const createdAt = parseTimestampMs(data.createdAt || data.lastUpdatedAt);
        const updatedAt = parseTimestampMs(data.lastUpdatedAt) || createdAt;
        if (!createdAt || !isTimestampInYear(createdAt, year)) continue;

        const model = normalizeModelName(
          data.modelConfig?.modelName || data.modelName || data.model
        );
        const pHash = data.workspacePath ? hashProjectKey(data.workspacePath, result.projectLabels) : null;
        sessionMap.set(composerId, {
          id: `cursor:${composerId}`,
          harness: "cursor",
          projectHash: pHash,
          startedAt: createdAt,
          endedAt: updatedAt || createdAt,
          userTurns: 0,
          assistantTurns: 0,
          toolCalls: 0,
          maxConsecutiveTools: 0,
          models: model !== "unknown" ? { [model]: 1 } : {},
          hasTokenData: false,
          _defaultModel: model !== "unknown" ? model : null,
          _streak: 0,
        });
      }

      // Read bubbleId:* for per-turn timestamps, user/assistant split, tokenCount, tool calls & local mood
      const bubbleRows = db
        .prepare("SELECT key, value FROM cursorDiskKV WHERE key LIKE 'bubbleId:%'")
        .all();

      for (const row of bubbleRows) {
        // Key format: bubbleId:<composerId>:<bubbleId>
        const parts = String(row.key).split(":");
        const composerId = parts[1];
        if (!composerId) continue;
        seenComposerIds.add(composerId);

        const raw = Buffer.isBuffer(row.value) ? row.value.toString("utf8") : String(row.value || "");
        if (!raw || raw[0] !== "{") continue;
        let b;
        try {
          b = JSON.parse(raw);
        } catch {
          continue;
        }

        const ts = parseTimestampMs(
          b.createdAt || b.timingInfo?.clientStartTime || b.timingInfo?.clientEndTime
        );
        let sess = sessionMap.get(composerId);
        if (!sess) {
          if (!ts || !isTimestampInYear(ts, year)) continue;
          sess = {
            id: `cursor:${composerId}`,
            harness: "cursor",
            projectHash: null,
            startedAt: ts,
            endedAt: ts,
            userTurns: 0,
            assistantTurns: 0,
            toolCalls: 0,
            maxConsecutiveTools: 0,
            models: {},
            hasTokenData: false,
            _defaultModel: null,
            _streak: 0,
          };
          sessionMap.set(composerId, sess);
        }

        const effectiveTs = ts || sess.startedAt;
        if (effectiveTs && isTimestampInYear(effectiveTs, year)) {
          if (effectiveTs < sess.startedAt) sess.startedAt = effectiveTs;
          if (effectiveTs > sess.endedAt) sess.endedAt = effectiveTs;
        }

        // Cursor bubble type: 1 = user, 2 = assistant
        if (b.type === 1) {
          sess.userTurns += 1;
          sess._streak = 0;
          if (effectiveTs && isTimestampInYear(effectiveTs, year)) {
            result.events.push({
              ts: effectiveTs,
              harness: "cursor",
              role: "user",
              sessionId: sess.id,
              projectHash: sess.projectHash,
            });
          }
          if (typeof b.text === "string" && b.text.trim()) {
            addMood(result.mood, b.text, { countMoodAndTopics, quirks: result.quirks, ts: effectiveTs });
          }
        } else if (b.type === 2) {
          sess.assistantTurns += 1;
          const m = normalizeModelName(b.modelInfo?.modelName || b.modelType || sess._defaultModel);
          if (m !== "unknown") sess.models[m] = (sess.models[m] || 0) + 1;
          if (effectiveTs && isTimestampInYear(effectiveTs, year)) {
            result.events.push({
              ts: effectiveTs,
              harness: "cursor",
              role: "assistant",
              sessionId: sess.id,
              projectHash: sess.projectHash,
            });
          }
          if (typeof b.text === "string" && b.text) {
            addAssistantEmDashes(result.quirks, b.text);
          }

          // Extract per-bubble token counts when Cursor recorded them
          if (b.tokenCount && typeof b.tokenCount === "object" && effectiveTs && isTimestampInYear(effectiveTs, year)) {
            const norm = normalizeTokenUsage(b.tokenCount);
            if (norm) {
              sess.hasTokenData = true;
              result.tokenRecords.push({
                harness: "cursor",
                model: m !== "unknown" ? m : "cursor-auto",
                date: toLocalDateKey(effectiveTs),
                ...norm,
              });
            }
          }

          if (b.toolFormerData?.name && firstToolCall(seenCalls, b.toolFormerData, sess.id)) {
            sess.toolCalls += 1;
            sess._streak += 1;
            if (sess._streak > sess.maxConsecutiveTools) sess.maxConsecutiveTools = sess._streak;
            const tName = qualifiedToolName(b.toolFormerData.name, b.toolFormerData.namespace);
            result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
          }
        }
      }

      for (const sess of sessionMap.values()) {
        delete sess._streak;
        delete sess._defaultModel;
        if (sess.userTurns === 0 && sess.assistantTurns === 0) {
          sess.metadataOnly = true;
          result.events.push({
            ts: sess.startedAt,
            harness: "cursor",
            role: "session",
            sessionId: sess.id,
            projectHash: sess.projectHash,
          });
        }
        result.sessions.push(sess);
      }
    } catch (err) {
      result.warnings.push(`Cursor 解析提示：${err?.message || String(err)}`);
    } finally {
      db.close();
    }
  }

  // 2. Cursor Agent CLI / background transcripts (~/.cursor/projects/*/agent-transcripts/*.jsonl)
  // Skip any session already represented in state.vscdb to prevent double counting.
  for (const file of disc.transcripts) {
    const st = safeStat(file);
    if (isFileOlderThanRange(st, year)) continue;

    const sid = path.basename(file, ".jsonl");
    if (seenComposerIds.has(sid)) continue;
    seenComposerIds.add(sid);

    const segs = file.split(path.sep);
    const pIdx = segs.lastIndexOf("projects");
    const projectDir = pIdx >= 0 && segs[pIdx + 1] ? segs[pIdx + 1] : "";
    const projectHash =
      projectDir && projectDir !== "empty-window"
        ? hashProjectKey(`/${projectDir.replace(/-/g, "/")}`, result.projectLabels)
        : null;

    let currentTs = st?.mtimeMs || null;
    let startedAt = Infinity;
    let endedAt = 0;
    let userTurns = 0;
    let assistantTurns = 0;
    let toolCalls = 0;
    const seenCalls = new Set();
    let consecutiveTools = 0;
    let maxConsecutiveTools = 0;
    let hasTokenData = false;
    const models = {};

    await streamJsonl(file, (obj) => {
      const role = obj.role || obj.message?.role;
      const content = obj.message?.content ?? obj.content;
      const text = extractTextFromContent(content);
      const parsedTs =
        parseTimestampMs(obj.timestamp || obj.createdAt) ||
        extractInlineCursorTimestamp(text) ||
        currentTs;
      if (parsedTs) currentTs = parsedTs;
      if (!parsedTs || !isTimestampInYear(parsedTs, year)) return;

      if (role === "user") {
        userTurns += 1;
        consecutiveTools = 0;
        if (parsedTs < startedAt) startedAt = parsedTs;
        if (parsedTs > endedAt) endedAt = parsedTs;
        result.events.push({
          ts: parsedTs,
          harness: "cursor",
          role: "user",
          sessionId: `cursor:${sid}`,
          projectHash,
        });
        addMood(result.mood, text, { countMoodAndTopics, quirks: result.quirks, ts: parsedTs });
      } else if (role === "assistant") {
        assistantTurns += 1;
        if (parsedTs < startedAt) startedAt = parsedTs;
        if (parsedTs > endedAt) endedAt = parsedTs;
        const m = normalizeModelName(obj.model || obj.message?.model);
        if (m !== "unknown") models[m] = (models[m] || 0) + 1;
        result.events.push({
          ts: parsedTs,
          harness: "cursor",
          role: "assistant",
          sessionId: `cursor:${sid}`,
          projectHash,
        });
        if (text) addAssistantEmDashes(result.quirks, text);

        if (Array.isArray(content)) {
          let chunkTools = 0;
          for (const b of content) {
            if (b && (b.type === "tool_use" || b.type === "toolCall") && firstToolCall(seenCalls, b)) {
              chunkTools += 1;
              toolCalls += 1;
              const tName = qualifiedToolName(b.name, b.namespace);
              result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
            }
          }
          if (chunkTools > 0) {
            consecutiveTools += chunkTools;
            if (consecutiveTools > maxConsecutiveTools) maxConsecutiveTools = consecutiveTools;
          }
        }

        const u = obj.usage || obj.message?.usage;
        const norm = normalizeTokenUsage(u);
        if (norm) {
          hasTokenData = true;
          result.tokenRecords.push({
            harness: "cursor",
            model: m !== "unknown" ? m : "cursor-auto",
            date: toLocalDateKey(parsedTs),
            ...norm,
          });
        }
      }
    });

    if (userTurns > 0 || assistantTurns > 0) {
      result.sessions.push({
        id: `cursor:${sid}`,
        harness: "cursor",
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
