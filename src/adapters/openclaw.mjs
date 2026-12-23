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

const OPENCLAW_ROOT_NAMES = [".openclaw", ".clawdbot", ".moltbot", ".moldbot"];

export function discoverOpenClaw(homeDir) {
  const roots = OPENCLAW_ROOT_NAMES.map((r) => path.join(homeDir, r)).filter((p) => fs.existsSync(p));
  if (roots.length === 0) return { detected: false, files: [], dbs: [], jsonls: [], totalBytes: 0, paths: [] };

  const dbs = [];
  const jsonls = [];
  for (const root of roots) {
    const scanDir = fs.existsSync(path.join(root, "agents")) ? path.join(root, "agents") : root;
    dbs.push(...walkFiles(scanDir, (f, n) => n.endsWith(".sqlite") || n.endsWith(".db")));
    jsonls.push(...walkFiles(scanDir, (f, n) => n.endsWith(".jsonl")));
  }
  const files = [...dbs, ...jsonls];

  return {
    detected: files.length > 0,
    files,
    dbs,
    jsonls,
    totalBytes: sumFileSizesBytes(files),
    paths: roots,
  };
}

export async function scanOpenClaw(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("openclaw");
  const disc = discoverOpenClaw(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  const seenSessions = new Set();

  // 1. Parse JSONL session transcripts (~/.openclaw/agents/<id>/sessions/*.jsonl)
  for (const file of disc.jsonls) {
    const st = safeStat(file);
    if (isFileOlderThanRange(st, year)) continue;

    const sid = path.basename(file, ".jsonl");
    let projectHash = null;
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

    let currentModel = "unknown";
    await streamJsonl(file, (obj) => {
      if (obj.type === "model_change" || (obj.type === "custom" && obj.customType === "model-snapshot")) {
        const m = obj.data?.modelId || obj.data?.model || obj.modelId || obj.model;
        if (m) currentModel = normalizeModelName(m);
        return;
      }
      const ts = parseTimestampMs(obj.timestamp || obj.message?.timestamp || obj.createdAt || obj.created_at);
      if (!ts || !isTimestampInYear(ts, year)) return;
      if (obj.cwd) projectHash = hashProjectKey(obj.cwd, result.projectLabels) || projectHash;

      const msg = obj.message || obj;
      const role = msg.role || obj.role;
      const model = normalizeModelName(msg.modelId || msg.model || obj.model || currentModel);

      if (role === "user") {
        userTurns += 1;
        consecutiveTools = 0;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        result.events.push({ ts, harness: "openclaw", role: "user", sessionId: `openclaw:${sid}`, projectHash });
        addMood(result.mood, extractTextFromContent(msg.content), { countMoodAndTopics, quirks: result.quirks, ts });
      } else if (role === "assistant") {
        assistantTurns += 1;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        if (model !== "unknown") models[model] = (models[model] || 0) + 1;
        result.events.push({ ts, harness: "openclaw", role: "assistant", sessionId: `openclaw:${sid}`, projectHash });
        const aText = extractTextFromContent(msg.content);
        if (aText) addAssistantEmDashes(result.quirks, aText);

        if (Array.isArray(msg.content)) {
          for (const b of msg.content) {
            if (b && (b.type === "toolCall" || b.type === "tool_use") && firstToolCall(seenCalls, b)) {
              toolCalls += 1;
              consecutiveTools += 1;
              if (consecutiveTools > maxConsecutiveTools) maxConsecutiveTools = consecutiveTools;
              const tName = qualifiedToolName(b.name, b.namespace);
              result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
            }
          }
        }

        const norm = normalizeTokenUsage(msg.usage || obj.usage);
        if (norm) {
          hasTokenData = true;
          result.tokenRecords.push({
            harness: "openclaw",
            model,
            date: toLocalDateKey(ts),
            ...norm,
          });
        }
      }
    });

    if (userTurns > 0 || assistantTurns > 0) {
      seenSessions.add(sid);
      result.sessions.push({
        id: `openclaw:${sid}`,
        harness: "openclaw",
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

  // 2. Parse SQLite runtime store if present (~/.openclaw/agents/<id>/agent/openclaw-agent.sqlite)
  for (const dbPath of disc.dbs) {
    const opened = await openSqliteReadOnly(dbPath);
    if (!opened?.db) continue;
    const { db } = opened;
    try {
      const tables = new Set(
        db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name)
      );
      if (tables.has("sessions")) {
        const cols = new Set(db.prepare("PRAGMA table_info(sessions)").all().map((c) => c.name));
        const idCol = cols.has("id") ? "id" : cols.has("session_id") ? "session_id" : null;
        const tsCol = cols.has("created_at") ? "created_at" : cols.has("updated_at") ? "updated_at" : null;
        if (idCol && tsCol) {
          const rows = db.prepare(`SELECT ${idCol} as id, ${tsCol} as ts FROM sessions`).all();
          for (const r of rows) {
            if (seenSessions.has(String(r.id))) continue;
            const ts = parseTimestampMs(r.ts);
            if (!ts || !isTimestampInYear(ts, year)) continue;
            seenSessions.add(String(r.id));
            result.sessions.push({
              id: `openclaw:${r.id}`,
              harness: "openclaw",
              projectHash: null,
              startedAt: ts,
              endedAt: ts,
              userTurns: 0,
              assistantTurns: 0,
              toolCalls: 0,
              maxConsecutiveTools: 0,
              models: {},
              hasTokenData: false,
              metadataOnly: true,
            });
            result.events.push({ ts, harness: "openclaw", role: "session", sessionId: `openclaw:${r.id}`, projectHash: null });
          }
        }
      }
    } catch {
      // ignore schema differences
    } finally {
      db.close();
    }
  }

  return result;
}
