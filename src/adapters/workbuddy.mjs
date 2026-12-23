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
  normalizeTokenUsage,
  openSqliteReadOnly,
  parseTimestampMs,
  recordSkillUse,
  safeStat,
  streamJsonl,
  sumFileSizesBytes,
  toLocalDateKey,
  walkFiles,
} from "./utils.mjs";

/**
 * Shared adapter factory for Tencent Buddy family (WorkBuddy & CodeBuddy):
 * both write OpenAI-Agents-style JSONL transcripts under `projects/` with
 * `providerData.rawUsage` + `function_call`, while WorkBuddy also keeps a
 * SQLite index (`workbuddy.db`) covering cloud sessions & `local_skills`.
 */
function createBuddyFamilyAdapter({ id, displayName, rootNames, dbName = null }) {
  function discover(homeDir) {
    const roots = rootNames.map((r) => path.join(homeDir, r)).filter((p) => fs.existsSync(p));
    const dbs = [];
    const jsonlFiles = [];
    for (const r of roots) {
      if (dbName) {
        const db = path.join(r, dbName);
        if (fs.existsSync(db)) dbs.push(db);
      }
      jsonlFiles.push(
        ...walkFiles(path.join(r, "projects"), (f, n) => n.endsWith(".jsonl")),
        ...walkFiles(path.join(r, "workspace", "sessions"), (f, n) => n.endsWith(".jsonl"))
      );
    }

    const files = [...dbs, ...jsonlFiles];
    return {
      detected: roots.length > 0 && files.length > 0,
      files,
      dbs,
      jsonlFiles,
      totalBytes: sumFileSizesBytes(files),
      paths: roots,
    };
  }

  async function scan(homeDir, { year = 2026 } = {}) {
    const result = createEmptyAdapterResult(id);
    const disc = discover(homeDir);
    if (!disc.detected) return result;

    result.detected = true;
    result.discoveredPaths = disc.paths;

    const skillsSet = new Set();
    for (const r of disc.paths) {
      for (const sk of listInstalledSkillsDir(path.join(r, "skills"))) skillsSet.add(sk);
    }

    // Deduplicate across responses & sessions (JSONL takes precedence over DB metadata rows)
    const seenSessionIds = new Set();
    const seenUsageByKey = new Map();
    const seenToolCallIds = new Set();
    const seenPromptIds = new Set();

    // 1. Local JSONL transcripts (`projects/**/*.jsonl`, `workspace/sessions/**/*.jsonl`)
    for (const file of disc.jsonlFiles) {
      const st = safeStat(file);
      if (isFileOlderThanRange(st, year)) continue;

      const fallbackSid = path.basename(file, ".jsonl");
      let sessionId = fallbackSid;
      let projectHash = null;
      let startedAt = Infinity;
      let endedAt = 0;
      let userTurns = 0;
      let assistantTurns = 0;
      let toolCalls = 0;
      let consecutiveTools = 0;
      let maxConsecutiveTools = 0;
      let hasTokenData = false;
      const models = {};

      await streamJsonl(file, (obj) => {
        if (obj.sessionId && typeof obj.sessionId === "string") sessionId = obj.sessionId;
        const ts = parseTimestampMs(obj.timestamp || obj.createdAt || obj.created_at);
        if (!ts || !isTimestampInYear(ts, year)) return;
        if (obj.cwd) projectHash = hashProjectKey(obj.cwd, result.projectLabels) || projectHash;

        const provider = obj.providerData && typeof obj.providerData === "object" ? obj.providerData : null;
        const role = obj.role || obj.message?.role;
        const rawModel =
          provider?.requestModelName ||
          provider?.model ||
          obj.model ||
          obj.message?.model;
        const model = normalizeModelName(rawModel);

        const isMessage = obj.type === "message" || !obj.type;
        if ((isMessage && role === "user") || obj.type === "user") {
          const pid = obj.id ? `${sessionId}:${obj.id}` : null;
          if (pid && seenPromptIds.has(pid)) return;
          if (pid) seenPromptIds.add(pid);

          userTurns += 1;
          consecutiveTools = 0;
          if (ts < startedAt) startedAt = ts;
          if (ts > endedAt) endedAt = ts;
          result.events.push({ ts, harness: id, role: "user", sessionId: `${id}:${sessionId}`, projectHash });
          addMood(result.mood, extractTextFromContent(obj.content ?? obj.message?.content), {
            countMoodAndTopics,
            quirks: result.quirks,
            ts,
          });
        } else if ((isMessage && role === "assistant") || obj.type === "assistant") {
          assistantTurns += 1;
          if (ts < startedAt) startedAt = ts;
          if (ts > endedAt) endedAt = ts;
          if (model !== "unknown") models[model] = (models[model] || 0) + 1;
          result.events.push({ ts, harness: id, role: "assistant", sessionId: `${id}:${sessionId}`, projectHash });
          const aText = extractTextFromContent(obj.content ?? obj.message?.content);
          if (aText) addAssistantEmDashes(result.quirks, aText);
        } else if (obj.type === "function_call" || obj.type === "tool_use" || obj.type === "tool_call") {
          const callId = obj.callId || obj.call_id || obj.id;
          const cid = callId ? JSON.stringify([sessionId, callId]) : null;
          if (!cid || !seenToolCallIds.has(cid)) {
            if (cid) seenToolCallIds.add(cid);
            toolCalls += 1;
            consecutiveTools += 1;
            if (consecutiveTools > maxConsecutiveTools) maxConsecutiveTools = consecutiveTools;
            if (ts < startedAt) startedAt = ts;
            if (ts > endedAt) endedAt = ts;
            const tName = qualifiedToolName(obj.name || obj.tool_name, obj.namespace);
            result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
            if (/^skill$/i.test(tName)) {
              recordSkillUse(result.skillUsage, explicitSkillName(obj.arguments ?? obj.input, obj));
            }
          }
        }

        // Every item of one response may repeat providerData.rawUsage; deduplicate per response ID.
        const rawUsage = provider?.rawUsage || obj.usage || obj.message?.usage;
        if (rawUsage && typeof rawUsage === "object") {
          const norm = normalizeTokenUsage(rawUsage);
          if (norm) {
            hasTokenData = true;
            if (ts < startedAt) startedAt = ts;
            if (ts > endedAt) endedAt = ts;
            if (model !== "unknown" && !models[model]) models[model] = 1;
            const usageKey =
              provider?.messageId ||
              obj.messageId ||
              obj.id ||
              `${sessionId}:${ts}:${norm.inputTokens}:${norm.outputTokens}`;
            const prev = seenUsageByKey.get(usageKey);
            const curTotal = norm.inputTokens + norm.cacheWriteTokens + norm.cacheReadTokens + norm.outputTokens;
            const prevTotal = prev
              ? prev.inputTokens + prev.cacheWriteTokens + prev.cacheReadTokens + prev.outputTokens
              : -1;
            if (!prev || curTotal >= prevTotal) {
              seenUsageByKey.set(usageKey, {
                harness: id,
                model,
                date: toLocalDateKey(ts),
                ...norm,
              });
            }
          }
        }
      });

      if (userTurns > 0 || assistantTurns > 0 || toolCalls > 0 || hasTokenData) {
        seenSessionIds.add(sessionId);
        if (sessionId !== fallbackSid) seenSessionIds.add(fallbackSid);
        result.sessions.push({
          id: `${id}:${sessionId}`,
          harness: id,
          projectHash,
          startedAt: startedAt === Infinity ? endedAt : startedAt,
          endedAt: Math.max(endedAt, startedAt === Infinity ? 0 : startedAt),
          userTurns,
          assistantTurns: Math.max(assistantTurns, hasTokenData ? 1 : 0),
          toolCalls,
          maxConsecutiveTools,
          models,
          hasTokenData,
        });
      }
    }

    for (const rec of seenUsageByKey.values()) {
      result.tokenRecords.push(rec);
    }

    // 2. WorkBuddy SQLite index (`workbuddy.db`) for cloud sessions, `local_skills`, and `session_usage`
    for (const dbPath of disc.dbs) {
      const opened = await openSqliteReadOnly(dbPath);
      if (!opened || opened.error) {
        if (opened?.error) result.warnings.push(`${displayName} 数据库只读打开失败（已跳过）：${opened.error}`);
        continue;
      }

      const { db } = opened;
      try {
        const tables = new Set(
          db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name)
        );

        if (tables.has("local_skills")) {
          try {
            const skRows = db
              .prepare("SELECT name, source, disabled FROM local_skills WHERE disabled = 0")
              .all();
            for (const sk of skRows) {
              if (sk.source && sk.source !== "builtin" && sk.name) skillsSet.add(sk.name);
            }
          } catch {
            // ignore
          }
        }

        const usageMap = new Map();
        if (tables.has("session_usage")) {
          try {
            const uRows = db
              .prepare("SELECT session_id, used, size, updated_at, credit_json FROM session_usage")
              .all();
            for (const u of uRows) usageMap.set(u.session_id, u);
          } catch {
            // ignore
          }
        }

        if (tables.has("sessions")) {
          const sCols = new Set(db.prepare("PRAGMA table_info(sessions)").all().map((c) => c.name));
          const select = [
            "id",
            sCols.has("cwd") ? "cwd" : "NULL as cwd",
            sCols.has("model") ? "model" : "NULL as model",
            sCols.has("created_at") ? "created_at" : "NULL as created_at",
            sCols.has("updated_at") ? "updated_at" : "NULL as updated_at",
            sCols.has("last_activity_at") ? "last_activity_at" : "NULL as last_activity_at",
            sCols.has("deleted_at") ? "deleted_at" : "NULL as deleted_at",
          ].join(", ");

          const rows = db.prepare(`SELECT ${select} FROM sessions`).all();
          for (const r of rows) {
            if (r.deleted_at) continue;
            if (seenSessionIds.has(r.id)) continue; // Already captured with full detail from JSONL
            const startedAt = parseTimestampMs(r.created_at);
            const endedAt =
              parseTimestampMs(r.last_activity_at) || parseTimestampMs(r.updated_at) || startedAt;
            if (!startedAt || !isTimestampInYear(startedAt, year)) continue;

            seenSessionIds.add(r.id);
            const pHash = hashProjectKey(r.cwd, result.projectLabels);
            const model = normalizeModelName(r.model);
            const usage = usageMap.get(r.id);

            let hasTokenData = false;
            if (usage && Number(usage.used || 0) > 0 && usage.credit_json) {
              try {
                const norm = normalizeTokenUsage(JSON.parse(usage.credit_json));
                if (norm) {
                  hasTokenData = true;
                  result.tokenRecords.push({
                    harness: id,
                    model,
                    date: toLocalDateKey(endedAt || startedAt),
                    ...norm,
                  });
                }
              } catch {
                // ignore
              }
            }

            result.sessions.push({
              id: `${id}:${r.id}`,
              harness: id,
              projectHash: pHash,
              startedAt,
              endedAt,
              userTurns: 0,
              assistantTurns: 0,
              toolCalls: 0,
              maxConsecutiveTools: 0,
              models: model !== "unknown" ? { [model]: 1 } : {},
              hasTokenData,
              metadataOnly: true,
            });

            result.events.push({
              ts: startedAt,
              harness: id,
              role: "session",
              sessionId: `${id}:${r.id}`,
              projectHash: pHash,
            });
            if (endedAt && endedAt !== startedAt) {
              result.events.push({
                ts: endedAt,
                harness: id,
                role: "session",
                sessionId: `${id}:${r.id}`,
                projectHash: pHash,
              });
            }
          }
        }
      } catch (err) {
        result.warnings.push(`${displayName} 解析提示：${err?.message || String(err)}`);
      } finally {
        db.close();
      }
    }

    result.installedSkills = [...skillsSet];
    return result;
  }

  return { discover, scan };
}

const workbuddyAdapter = createBuddyFamilyAdapter({
  id: "workbuddy",
  displayName: "WorkBuddy",
  rootNames: [".workbuddy", ".workbuddy-ai"],
  dbName: "workbuddy.db",
});

const codebuddyAdapter = createBuddyFamilyAdapter({
  id: "codebuddy",
  displayName: "CodeBuddy",
  rootNames: [".codebuddy"],
  dbName: null,
});

export const discoverWorkBuddy = workbuddyAdapter.discover;
export const scanWorkBuddy = workbuddyAdapter.scan;
export const discoverCodeBuddy = codebuddyAdapter.discover;
export const scanCodeBuddy = codebuddyAdapter.scan;
