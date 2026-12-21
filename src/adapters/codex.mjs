import fs from "node:fs";
import path from "node:path";
import { createEmptyAdapterResult } from "../schema.mjs";
import { countMoodAndTopics, hashProjectKey, normalizeModelName } from "../redact.mjs";
import {
  addAssistantEmDashes,
  addMood,
  extractSkillFromPathText,
  extractTextFromContent,
  isFileOlderThanRange,
  isTimestampInYear,
  listInstalledSkillsDir,
  openSqliteReadOnly,
  parseTimestampMs,
  recordSkillUse,
  safeStat,
  streamJsonl,
  STOP_JSONL,
  sumFileSizesBytes,
  toLocalDateKey,
  walkFiles,
} from "./utils.mjs";

export function discoverCodex(homeDir) {
  const root = path.join(homeDir, ".codex");
  if (!fs.existsSync(root)) return { detected: false, files: [], totalBytes: 0, paths: [] };

  const sessionFiles = [
    ...walkFiles(path.join(root, "sessions"), (f, n) => n.endsWith(".jsonl")),
    ...walkFiles(path.join(root, "archived_sessions"), (f, n) => n.endsWith(".jsonl")),
  ];
  const stateDb = path.join(root, "state_5.sqlite");
  const historyDb = path.join(root, "thread_history_1.sqlite");
  const files = [...sessionFiles];
  if (fs.existsSync(stateDb)) files.push(stateDb);
  if (fs.existsSync(historyDb)) files.push(historyDb);

  return {
    detected: files.length > 0,
    files,
    sessionFiles,
    stateDb: fs.existsSync(stateDb) ? stateDb : null,
    historyDb: fs.existsSync(historyDb) ? historyDb : null,
    totalBytes: sumFileSizesBytes(files),
    paths: [root],
  };
}

async function readThreadIndex(stateDb) {
  if (!stateDb) return [];
  const opened = await openSqliteReadOnly(stateDb);
  if (!opened?.db) return [];
  const { db } = opened;
  try {
    const columns = new Set(db.prepare("PRAGMA table_info(threads)").all().map((c) => c.name));
    const origin = columns.has("originator") ? "originator" : "NULL AS originator";
    return db.prepare(`SELECT id, created_at, updated_at, cwd, ${origin} FROM threads`).all();
  } catch {
    return []; // Unknown schema. Transcripts are still usable.
  } finally {
    db.close();
  }
}

export async function scanCodex(homeDir, { year = 2026, orca, orcaOnly = false } = {}) {
  const result = createEmptyAdapterResult("codex");
  const disc = discoverCodex(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;
  result.installedSkills = listInstalledSkillsDir(path.join(homeDir, ".codex", "skills"));
  const installedSkillSet = new Set(result.installedSkills.map((s) => s.toLowerCase()));

  const seenSessionIds = new Set();
  const threads = await readThreadIndex(disc.stateDb);
  const orcaIds = new Set(threads.filter((r) => r.originator === "orca_desktop").map((r) => r.id));

  // A rollout can span New Year. Filter on event dates, not its creation folder.
  // Prefer the most complete copy if the same thread exists in archives.
  const files = disc.sessionFiles.map((file) => ({ file, stat: safeStat(file) }));
  files.sort((a, b) => (b.stat?.size || 0) - (a.stat?.size || 0));
  for (const { file, stat } of files) {
    if (isFileOlderThanRange(stat, year)) continue;
    let target = orcaOnly ? null : result;
    let sessionId = `codex:${path.basename(file, ".jsonl")}`;
    let headerSeen = false;
    let ordinal = -1;
    let historyStart = 0;
    let projectHash = null;
    let currentModel = "gpt-5";
    let startedAt = Infinity;
    let endedAt = 0;
    let userTurns = 0;
    let assistantTurns = 0;
    let toolCalls = 0;
    let consecutiveTools = 0;
    let maxConsecutiveTools = 0;
    let hasTokenData = false;
    let prevTotalTokens = 0;
    const models = {};

    await streamJsonl(file, (obj) => {
      if (++ordinal < historyStart) return;
      const ts = parseTimestampMs(obj.timestamp || obj.payload?.timestamp);
      if (obj.type === "session_meta" && obj.payload) {
        // Children inherit earlier session_meta rows and may share a parent
        // session_id. The first id is the actual SQLite thread primary key.
        if (headerSeen) return;
        headerSeen = true;
        const meta = obj.payload;
        const threadId = meta.id || meta.session_id || path.basename(file, ".jsonl");
        if (seenSessionIds.has(threadId)) return STOP_JSONL;
        seenSessionIds.add(threadId);
        // Explicit transcript metadata wins. Some older transcripts only
        // carry a thread ID, with ownership recorded in the SQLite index.
        const isOrca = meta.originator ? meta.originator === "orca_desktop" : orcaIds.has(threadId);
        if (isOrca) target = orca;
        if (!target) return STOP_JSONL;
        sessionId = `${isOrca ? "orca:codex" : "codex"}:${threadId}`;
        if (meta.thread_source === "subagent" && Number.isSafeInteger(meta.subagent_history_start_ordinal)) {
          historyStart = meta.subagent_history_start_ordinal;
        }
        if (meta.cwd) projectHash = hashProjectKey(meta.cwd, target.projectLabels);
        return;
      }
      if (!target) return;

      if (obj.type === "turn_context" && obj.payload) {
        if (obj.payload.model) currentModel = normalizeModelName(obj.payload.model);
        if (obj.payload.cwd) projectHash = hashProjectKey(obj.payload.cwd, target.projectLabels) || projectHash;
        return;
      }

      if (!ts) return;
      if (!isTimestampInYear(ts, year)) {
        // A repeated heartbeat at the start of the range is not fresh usage.
        if (obj.type === "event_msg" && obj.payload?.type === "token_count") {
          const prior = Number(obj.payload.info?.total_token_usage?.total_tokens);
          if (prior > prevTotalTokens) prevTotalTokens = prior;
        }
        return;
      }

      if (obj.type === "response_item" && obj.payload) {
        const p = obj.payload;
        if (p.type === "message" && p.role === "user") {
          const text = extractTextFromContent(p.content).trim();
          const hasImage = Array.isArray(p.content) && p.content.some((b) => b && (b.type === "input_image" || b.type === "image"));
          // Skip Codex-injected context/instruction preamble blocks BEFORE counting user turns or events
          const isInjectedPreamble =
            !hasImage &&
            (!text ||
              /^(<environment_context>|# AGENTS\.md|<INSTRUCTIONS>|<permissions instructions>|<collaboration_mode>|<user_instructions>|<turn_aborted>)/i.test(
                text
              ));
          if (isInjectedPreamble) return;

          userTurns += 1;
          consecutiveTools = 0;
          if (ts < startedAt) startedAt = ts;
          if (ts > endedAt) endedAt = ts;
          target.events.push({
            ts,
            harness: target.harness,
            role: "user",
            sessionId,
            projectHash,
          });
          if (text) {
            addMood(target.mood, text, { countMoodAndTopics, quirks: target.quirks, ts });
            // Capture explicit $skill-name invocations matching known skills
            const sm = text.matchAll(/\$([a-zA-Z0-9][a-zA-Z0-9_-]{2,40})\b/g);
            for (const m of sm) {
              if (installedSkillSet.has(m[1].toLowerCase())) {
                recordSkillUse(target.skillUsage, m[1]);
              }
            }
          }
        } else if (p.type === "message" && p.role === "assistant") {
          assistantTurns += 1;
          if (ts < startedAt) startedAt = ts;
          if (ts > endedAt) endedAt = ts;
          if (currentModel !== "unknown") {
            models[currentModel] = (models[currentModel] || 0) + 1;
          }
          target.events.push({
            ts,
            harness: target.harness,
            role: "assistant",
            sessionId,
            projectHash,
          });
          addAssistantEmDashes(target.quirks, extractTextFromContent(p.content));
        } else if (
          p.type === "function_call" ||
          p.type === "custom_tool_call" ||
          p.type === "local_shell_call"
        ) {
          toolCalls += 1;
          consecutiveTools += 1;
          if (consecutiveTools > maxConsecutiveTools) maxConsecutiveTools = consecutiveTools;
          const tName = String(p.name || p.type || "tool").slice(0, 80);
          target.toolBreakdown[tName] = (target.toolBreakdown[tName] || 0) + 1;
          // Capture actual SKILL.md reads executed by tool calls (never developer system prompt)
          const argStr = typeof p.arguments === "string" ? p.arguments : JSON.stringify(p.arguments || "");
          for (const sk of extractSkillFromPathText(argStr)) {
            recordSkillUse(target.skillUsage, sk);
          }
          if (ts < startedAt) startedAt = ts;
          if (ts > endedAt) endedAt = ts;
        }
      } else if (obj.type === "event_msg" && obj.payload?.type === "token_count") {
        const info = obj.payload.info;
        if (!info) return;
        const tot = info.total_token_usage;
        const last = info.last_token_usage;
        const cumTotal = Number(tot?.total_tokens || 0);

        // Deduplicate repeated identical total_token_usage heartbeats; only count monotonic advances
        if (cumTotal > prevTotalTokens && last) {
          prevTotalTokens = cumTotal;
          const rawInput = Number(last.input_tokens || 0);
          const cacheRead = Number(last.cached_input_tokens || 0);
          const cacheWrite = Number(last.cache_write_input_tokens || 0);
          const outputTokens = Number(last.output_tokens || 0);
          const reasoningTokens = Number(last.reasoning_output_tokens || 0);
          const nonCachedInput = Math.max(0, rawInput - cacheRead);

          if (nonCachedInput + cacheRead + cacheWrite + outputTokens > 0) {
            hasTokenData = true;
            target.tokenRecords.push({
              harness: target.harness,
              model: currentModel,
              date: toLocalDateKey(ts),
              inputTokens: nonCachedInput,
              cacheWriteTokens: cacheWrite,
              cacheReadTokens: cacheRead,
              outputTokens,
              reasoningTokens,
            });
          }
        }
      }
    });

    if (target && (userTurns > 0 || assistantTurns > 0 || toolCalls > 0)) {
      target.sessions.push({
        id: sessionId,
        harness: target.harness,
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

  // Supplemental read of state_5.sqlite (+ thread_history_1.sqlite turn counts) for threads
  // whose rollout JSONL files were pruned or live only in SQLite projection
  if (threads.length) {
    const threadsWithHistory = new Set();
    const turnTimesByThread = new Map();
    if (disc.historyDb) {
      const hOpened = await openSqliteReadOnly(disc.historyDb);
      if (hOpened?.db) {
        try {
          const tRows = hOpened.db
            .prepare("SELECT thread_id, started_at FROM thread_turns WHERE started_at IS NOT NULL")
            .all();
          for (const tr of tRows) {
            threadsWithHistory.add(tr.thread_id);
            const ts = parseTimestampMs(tr.started_at);
            if (ts && isTimestampInYear(ts, year)) {
              if (!turnTimesByThread.has(tr.thread_id)) turnTimesByThread.set(tr.thread_id, []);
              turnTimesByThread.get(tr.thread_id).push(ts);
            }
          }
        } catch {
          // ignore
        } finally {
          hOpened.db.close();
        }
      }
    }

    for (const r of threads) {
      if (seenSessionIds.has(r.id)) continue;
      const isOrca = r.originator === "orca_desktop";
      const target = isOrca ? orca : orcaOnly ? null : result;
      if (!target) continue;
      const tsList = turnTimesByThread.get(r.id);
      if (!tsList && threadsWithHistory.has(r.id)) continue;
      const startedAt = tsList ? Math.min(...tsList) : parseTimestampMs(r.created_at);
      if (!startedAt || !isTimestampInYear(startedAt, year)) continue;
      const endedAt = tsList ? Math.max(...tsList) : parseTimestampMs(r.updated_at) || startedAt;
      const pHash = hashProjectKey(r.cwd, target.projectLabels);
      const turns = tsList?.length || 1;
      const sessionId = `${isOrca ? "orca:codex" : "codex"}:${r.id}`;

      target.sessions.push({
        id: sessionId,
        harness: target.harness,
        projectHash: pHash,
        startedAt,
        endedAt,
        userTurns: turns,
        assistantTurns: turns,
        toolCalls: 0,
        maxConsecutiveTools: 0,
        models: {},
        hasTokenData: false,
      });

      for (const ts of tsList || [startedAt]) {
        target.events.push({ ts, harness: target.harness, role: "user", sessionId, projectHash: pHash });
      }
    }
  }

  return result;
}
