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
  parseTimestampMs,
  safeStat,
  streamJsonl,
  sumFileSizesBytes,
  toLocalDateKey,
  walkFiles,
} from "./utils.mjs";

/**
 * Shared message processor for agents running the Pi agent runtime
 * (Pi `~/.pi/agent/sessions` JSONL & MiniMax Code `~/.minimax/v2/sessions` ledger.jsonl).
 */
function processPiMessage(msg, { id, sess, fallbackTs, fallbackModel, year, result, seenUsageKeys, msgKey }) {
  if (!msg || typeof msg !== "object") return;
  const ts = parseTimestampMs(msg.timestamp) || fallbackTs;
  if (!ts || !isTimestampInYear(ts, year)) return;

  if (msg.role === "user") {
    sess.userTurns += 1;
    sess._consecutiveTools = 0;
    if (ts < sess.startedAt) sess.startedAt = ts;
    if (ts > sess.endedAt) sess.endedAt = ts;
    result.events.push({
      ts,
      harness: id,
      role: "user",
      sessionId: sess.id,
      projectHash: sess.projectHash,
    });
    addMood(result.mood, extractTextFromContent(msg.content), {
      countMoodAndTopics,
      quirks: result.quirks,
      ts,
    });
  } else if (msg.role === "assistant") {
    sess.assistantTurns += 1;
    if (ts < sess.startedAt) sess.startedAt = ts;
    if (ts > sess.endedAt) sess.endedAt = ts;
    const model = normalizeModelName(msg.model || msg.modelId || fallbackModel);
    if (model !== "unknown") sess.models[model] = (sess.models[model] || 0) + 1;
    result.events.push({
      ts,
      harness: id,
      role: "assistant",
      sessionId: sess.id,
      projectHash: sess.projectHash,
    });
    const aText = extractTextFromContent(msg.content);
    if (aText) addAssistantEmDashes(result.quirks, aText);

    if (Array.isArray(msg.content)) {
      let chunkTools = 0;
      sess._seenCalls ??= new Set();
      for (const b of msg.content) {
        if (b && (b.type === "toolCall" || b.type === "tool_use") && firstToolCall(sess._seenCalls, b)) {
          chunkTools += 1;
          sess.toolCalls += 1;
          const tName = qualifiedToolName(b.name, b.namespace);
          result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
        }
      }
      if (chunkTools > 0) {
        sess._consecutiveTools += chunkTools;
        if (sess._consecutiveTools > sess.maxConsecutiveTools) {
          sess.maxConsecutiveTools = sess._consecutiveTools;
        }
      }
    }

    const norm = normalizeTokenUsage(msg.usage);
    if (norm) {
      const uKey = msgKey || `${sess.id}:${ts}:${norm.inputTokens}:${norm.outputTokens}`;
      if (!seenUsageKeys.has(uKey)) {
        seenUsageKeys.add(uKey);
        sess.hasTokenData = true;
        result.tokenRecords.push({
          harness: id,
          model,
          date: toLocalDateKey(ts),
          ...norm,
        });
      }
    }
  }
}

export function discoverPi(homeDir) {
  const root = path.join(homeDir, ".pi", "agent", "sessions");
  const files = walkFiles(root, (f, n) => n.endsWith(".jsonl"));
  return {
    detected: files.length > 0,
    files,
    totalBytes: sumFileSizesBytes(files),
    paths: files.length > 0 ? [root] : [],
  };
}

export async function scanPi(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("pi");
  const disc = discoverPi(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;
  const seenUsageKeys = new Set();

  for (const file of disc.files) {
    const st = safeStat(file);
    if (isFileOlderThanRange(st, year)) continue;

    let sid = path.basename(file, ".jsonl");
    let currentModel = "unknown";
    const sess = {
      id: `pi:${sid}`,
      harness: "pi",
      projectHash: null,
      startedAt: Infinity,
      endedAt: 0,
      userTurns: 0,
      assistantTurns: 0,
      toolCalls: 0,
      maxConsecutiveTools: 0,
      models: {},
      hasTokenData: false,
      _consecutiveTools: 0,
    };

    await streamJsonl(file, (obj) => {
      if (obj.type === "session") {
        if (obj.id) {
          sid = String(obj.id);
          sess.id = `pi:${sid}`;
        }
        if (obj.cwd) sess.projectHash = hashProjectKey(obj.cwd, result.projectLabels) || sess.projectHash;
      } else if (obj.type === "model_change") {
        if (obj.modelId || obj.model) currentModel = normalizeModelName(obj.modelId || obj.model);
      } else if (obj.type === "message" && obj.message) {
        processPiMessage(obj.message, {
          id: "pi",
          sess,
          fallbackTs: parseTimestampMs(obj.timestamp) || st?.mtimeMs || null,
          fallbackModel: currentModel,
          year,
          result,
          seenUsageKeys,
          msgKey: obj.id ? `${sid}:${obj.id}` : null,
        });
      }
    });

    delete sess._seenCalls;
    delete sess._consecutiveTools;
    if (sess.userTurns > 0 || sess.assistantTurns > 0) {
      sess.startedAt = sess.startedAt === Infinity ? sess.endedAt : sess.startedAt;
      sess.endedAt = Math.max(sess.endedAt, sess.startedAt);
      result.sessions.push(sess);
    }
  }

  return result;
}

export function discoverMiniMax(homeDir) {
  const root = path.join(homeDir, ".minimax", "v2", "sessions");
  const files = walkFiles(root, (f, n) => n === "ledger.jsonl");
  return {
    detected: files.length > 0,
    files,
    totalBytes: sumFileSizesBytes(files),
    paths: files.length > 0 ? [root] : [],
  };
}

export async function scanMiniMax(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("minimax");
  const disc = discoverMiniMax(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  const sessionMap = new Map();
  const seenUsageKeys = new Set();

  function getSess(sid, workspaceDir = null) {
    let sess = sessionMap.get(sid);
    if (!sess) {
      sess = {
        id: `minimax:${sid}`,
        harness: "minimax",
        projectHash: workspaceDir ? hashProjectKey(workspaceDir, result.projectLabels) : null,
        startedAt: Infinity,
        endedAt: 0,
        userTurns: 0,
        assistantTurns: 0,
        toolCalls: 0,
        maxConsecutiveTools: 0,
        models: {},
        hasTokenData: false,
        _consecutiveTools: 0,
      };
      sessionMap.set(sid, sess);
    } else if (workspaceDir && !sess.projectHash) {
      sess.projectHash = hashProjectKey(workspaceDir, result.projectLabels);
    }
    return sess;
  }

  for (const file of disc.files) {
    const st = safeStat(file);
    if (isFileOlderThanRange(st, year)) continue;

    await streamJsonl(file, (obj) => {
      const sid = obj.sessionId;
      if (!sid) return;
      if (obj.kind === "session.created" || obj.kind === "session.metadata_updated") {
        getSess(sid, obj.record?.workspaceDir || obj.record?.cwd);
      } else if (obj.kind === "message.pi_history_appended" && Array.isArray(obj.messages)) {
        const sess = getSess(sid);
        const eventId = obj.eventId || `${sid}:${obj.timestamp || ""}`;
        obj.messages.forEach((m, idx) => {
          processPiMessage(m, {
            id: "minimax",
            sess,
            fallbackTs: parseTimestampMs(obj.timestamp) || st?.mtimeMs || null,
            fallbackModel: "minimax",
            year,
            result,
            seenUsageKeys,
            msgKey: `${eventId}#${idx}`,
          });
        });
      }
    });
  }

  for (const sess of sessionMap.values()) {
    delete sess._seenCalls;
    delete sess._consecutiveTools;
    if (sess.userTurns > 0 || sess.assistantTurns > 0) {
      sess.startedAt = sess.startedAt === Infinity ? sess.endedAt : sess.startedAt;
      sess.endedAt = Math.max(sess.endedAt, sess.startedAt);
      result.sessions.push(sess);
    }
  }

  return result;
}
