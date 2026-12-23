import { explicitSkillName, qualifiedToolName } from "../tool-evidence.mjs";
import fs from "node:fs";
import path from "node:path";
import { createEmptyAdapterResult } from "../schema.mjs";
import { countMoodAndTopics, hashProjectKey, normalizeModelName } from "../redact.mjs";
import {
  addAssistantEmDashes,
  addMood,
  isTimestampInYear,
  listInstalledSkillsDir,
  openSqliteReadOnly,
  parseTimestampMs,
  recordSkillUse,
  sumFileSizesBytes,
  toLocalDateKey,
} from "./utils.mjs";

export function discoverHermes(homeDir) {
  const root = path.join(homeDir, ".hermes");
  if (!fs.existsSync(root)) return { detected: false, files: [], totalBytes: 0, paths: [] };

  const dbs = [];
  const mainDb = path.join(root, "state.db");
  if (fs.existsSync(mainDb)) dbs.push(mainDb);

  const profilesDir = path.join(root, "profiles");
  if (fs.existsSync(profilesDir)) {
    try {
      for (const p of fs.readdirSync(profilesDir)) {
        const pDb = path.join(profilesDir, p, "state.db");
        if (fs.existsSync(pDb)) dbs.push(pDb);
      }
    } catch {
      // ignore
    }
  }

  return {
    detected: dbs.length > 0,
    files: dbs,
    dbs,
    totalBytes: sumFileSizesBytes(dbs),
    paths: [root],
  };
}

export async function scanHermes(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("hermes");
  const disc = discoverHermes(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;
  result.installedSkills = listInstalledSkillsDir(path.join(homeDir, ".hermes", "skills"));

  for (const dbPath of disc.dbs) {
    const opened = await openSqliteReadOnly(dbPath);
    if (!opened || opened.error) {
      if (opened?.error) result.warnings.push(`Hermes 数据库只读打开失败（已跳过）：${opened.error}`);
      continue;
    }

    const { db } = opened;
    try {
      const cols = new Set(db.prepare("PRAGMA table_info(sessions)").all().map((c) => c.name));
      const selectCols = [
        "id",
        cols.has("model") ? "model" : "NULL as model",
        cols.has("cwd") ? "cwd" : "NULL as cwd",
        cols.has("started_at") ? "started_at" : "NULL as started_at",
        cols.has("ended_at") ? "ended_at" : "NULL as ended_at",
        cols.has("message_count") ? "message_count" : "0 as message_count",
        cols.has("tool_call_count") ? "tool_call_count" : "0 as tool_call_count",
        cols.has("input_tokens") ? "input_tokens" : "0 as input_tokens",
        cols.has("output_tokens") ? "output_tokens" : "0 as output_tokens",
        cols.has("cache_read_tokens") ? "cache_read_tokens" : "0 as cache_read_tokens",
        cols.has("cache_write_tokens") ? "cache_write_tokens" : "0 as cache_write_tokens",
        cols.has("reasoning_tokens") ? "reasoning_tokens" : "0 as reasoning_tokens",
      ].join(", ");

      const sessions = db.prepare(`SELECT ${selectCols} FROM sessions`).all();
      const sessionMap = new Map();

      for (const s of sessions) {
        const startedAt = parseTimestampMs(s.started_at);
        const endedAt = parseTimestampMs(s.ended_at) || startedAt;
        if (!startedAt) continue;

        const model = normalizeModelName(s.model);
        const pHash = hashProjectKey(s.cwd, result.projectLabels);
        const inputTokens = Number(s.input_tokens || 0);
        const outputTokens = Number(s.output_tokens || 0);
        const cacheReadTokens = Number(s.cache_read_tokens || 0);
        const cacheWriteTokens = Number(s.cache_write_tokens || 0);
        const reasoningTokens = Number(s.reasoning_tokens || 0);
        const hasTokenData = inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens > 0;
        const startedInRange = isTimestampInYear(startedAt, year);

        const normSession = {
          id: `hermes:${s.id}`,
          harness: "hermes",
          projectHash: pHash,
          startedAt: startedInRange ? startedAt : Infinity,
          endedAt: startedInRange && endedAt && isTimestampInYear(endedAt, year) ? endedAt : 0,
          userTurns: 0,
          assistantTurns: 0,
          toolCalls: 0,
          maxConsecutiveTools: 0,
          models: model !== "unknown" ? { [model]: 1 } : {},
          hasTokenData,
          _rawStartedAt: startedAt,
          _rawEndedAt: endedAt,
          _startedInRange: startedInRange,
          _dbToolCalls: Number(s.tool_call_count || 0),
          _hadAnyMessages: false,
          _inRangeActivity: false,
          _hasStructuredToolCalls: false,
          _pendingToken: hasTokenData
            ? {
                harness: "hermes",
                model,
                inputTokens,
                cacheWriteTokens,
                cacheReadTokens,
                outputTokens,
                reasoningTokens,
              }
            : null,
        };
        sessionMap.set(s.id, normSession);
      }

      // Scan messages for accurate in-range timestamps, role counts, deduplicated tool streaks & local mood
      const msgCols = new Set(db.prepare("PRAGMA table_info(messages)").all().map((c) => c.name));
      if (msgCols.has("session_id") && msgCols.has("role")) {
        const rows = db
          .prepare(
            `SELECT session_id, role, content, ${msgCols.has("tool_name") ? "tool_name" : "NULL as tool_name"}, ${msgCols.has("tool_calls") ? "tool_calls" : "NULL as tool_calls"}, timestamp FROM messages ORDER BY session_id, id ASC`
          )
          .all();

        const seenCalls = new Set();
        let lastSessionId = null;
        let streak = 0;

        for (const m of rows) {
          const sess = sessionMap.get(m.session_id);
          if (!sess) continue;
          sess._hadAnyMessages = true;
          if (m.session_id !== lastSessionId) {
            seenCalls.clear();
            lastSessionId = m.session_id;
            streak = 0;
          }

          const ts = parseTimestampMs(m.timestamp);
          // Strictly enforce target time range on every message so cross-period turns never leak!
          if (!ts || !isTimestampInYear(ts, year)) continue;

          sess._inRangeActivity = true;
          if (ts < sess.startedAt) sess.startedAt = ts;
          if (ts > sess.endedAt) sess.endedAt = ts;

          if (m.role === "user") {
            sess.userTurns += 1;
            streak = 0;
            result.events.push({
              ts,
              harness: "hermes",
              role: "user",
              sessionId: sess.id,
              projectHash: sess.projectHash,
            });
            if (typeof m.content === "string") {
              addMood(result.mood, m.content, { countMoodAndTopics, quirks: result.quirks, ts });
            }
          } else if (m.role === "assistant") {
            sess.assistantTurns += 1;
            if (typeof m.content === "string") addAssistantEmDashes(result.quirks, m.content);
            result.events.push({
              ts,
              harness: "hermes",
              role: "assistant",
              sessionId: sess.id,
              projectHash: sess.projectHash,
            });
            if (m.tool_calls) {
              try {
                const calls = typeof m.tool_calls === "string" ? JSON.parse(m.tool_calls) : m.tool_calls;
                if (Array.isArray(calls) && calls.length > 0) {
                  const distinct = calls.filter(c => {
                    if (!c || typeof c !== "object") return false;
                    const id = c?.id || c?.call_id;
                    if (!id) return true;
                    if (seenCalls.has(id)) return false;
                    seenCalls.add(id);
                    return true;
                  });
                  if (!distinct.length) continue;
                  if (!sess._hasStructuredToolCalls) {
                    // A result row can precede the first in-range invocation.
                    // Once the structured stream is present discard all fallback counts.
                    sess.toolCalls = sess.maxConsecutiveTools = streak = 0;
                    sess._hasStructuredToolCalls = true;
                  }
                  sess.toolCalls += distinct.length;
                  streak += distinct.length;
                  if (streak > sess.maxConsecutiveTools) sess.maxConsecutiveTools = streak;
                  for (const c of distinct) {
                    const tName = qualifiedToolName(c?.function?.name || c?.name, c?.namespace ?? c?.function?.namespace);
                    result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
                    if (/^use_skill$/i.test(tName)) {
                      recordSkillUse(result.skillUsage, explicitSkillName(c.function?.arguments ?? c.arguments, c, c.function));
                    }
                  }
                }
              } catch {
                // ignore malformed json
              }
            }
          } else if (m.role === "tool" && m.tool_name) {
            // Only fall back to role="tool" rows when assistant.tool_calls wasn't logged, avoiding 2x double counting
            if (!sess._hasStructuredToolCalls) {
              sess.toolCalls += 1;
              streak += 1;
              if (streak > sess.maxConsecutiveTools) sess.maxConsecutiveTools = streak;
              // A result-only row is a fallback for activity, not invocation evidence.
            }
          }
        }
      }

      for (const sess of sessionMap.values()) {
        const keep = sess._inRangeActivity || (sess._startedInRange && !sess._hadAnyMessages);
        if (!keep) continue;

        if (!sess._inRangeActivity) {
          sess.startedAt = sess._rawStartedAt;
          sess.endedAt = sess._rawEndedAt || sess._rawStartedAt;
          sess.toolCalls = sess._dbToolCalls;
          sess.metadataOnly = true;
          result.events.push({
            ts: sess.startedAt,
            harness: "hermes",
            role: "session",
            sessionId: sess.id,
            projectHash: sess.projectHash,
          });
        } else {
          if (sess.toolCalls === 0 && sess._dbToolCalls > 0 && sess._startedInRange) {
            sess.toolCalls = sess._dbToolCalls;
          }
          sess.startedAt = sess.startedAt === Infinity ? sess.endedAt : sess.startedAt;
          sess.endedAt = Math.max(sess.endedAt, sess.startedAt);
        }

        // Attach session-level token totals once (preferring the session's start range; or in-range activity date if started inside range)
        if (sess._pendingToken && sess._startedInRange) {
          result.tokenRecords.push({
            ...sess._pendingToken,
            date: toLocalDateKey(sess.startedAt),
          });
        }

        delete sess._rawStartedAt;
        delete sess._rawEndedAt;
        delete sess._startedInRange;
        delete sess._dbToolCalls;
        delete sess._hadAnyMessages;
        delete sess._inRangeActivity;
        delete sess._hasStructuredToolCalls;
        delete sess._pendingToken;
        result.sessions.push(sess);
      }
    } catch (err) {
      result.warnings.push(`Hermes 解析出现兼容提示：${err?.message || String(err)}`);
    } finally {
      db.close();
    }
  }

  return result;
}
