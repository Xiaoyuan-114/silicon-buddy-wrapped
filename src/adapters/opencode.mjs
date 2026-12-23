import { explicitSkillName, qualifiedToolName } from "../tool-evidence.mjs";
import fs from "node:fs";
import path from "node:path";
import { createEmptyAdapterResult } from "../schema.mjs";
import { countMoodAndTopics, hashProjectKey, normalizeModelName } from "../redact.mjs";
import {
  addAssistantEmDashes,
  addMood,
  isTimestampInYear,
  normalizeTokenUsage,
  openSqliteReadOnly,
  parseTimestampMs,
  recordSkillUse,
  sumFileSizesBytes,
  toLocalDateKey,
} from "./utils.mjs";

/**
 * Shared adapter factory for the OpenCode SQLite schema family:
 * OpenCode, ZCode, MiMo Code, and Kilo Code all store `session`, `message`
 * (JSON `data` with role/tokens/modelID), and `part` (text/tool calls).
 */
function createOpenCodeFamilyAdapter({ id, displayName, getDbCandidates, filterRealUserOrigin = false }) {
  function discover(homeDir) {
    const candidates = getDbCandidates(homeDir).filter((p) => fs.existsSync(p));
    return {
      detected: candidates.length > 0,
      files: candidates,
      totalBytes: sumFileSizesBytes(candidates),
      paths: candidates,
    };
  }

  async function scan(homeDir, { year = 2026 } = {}) {
    const result = createEmptyAdapterResult(id);
    const disc = discover(homeDir);
    if (!disc.detected) return result;

    result.detected = true;
    result.discoveredPaths = disc.paths;

    const processed = new Set();
    for (const dbPath of disc.files) {
      const opened = await openSqliteReadOnly(dbPath);
      if (!opened || opened.error) {
        if (opened?.error) result.warnings.push(`${displayName} 数据库只读打开失败：${opened.error}`);
        continue;
      }

      const { db } = opened;
      try {
        const tables = new Set(
          db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name)
        );
        const hasV2 = tables.has("session_v2") || tables.has("session_message") || tables.has("session_part");
        if (!hasV2 && !tables.has("message")) {
          result.warnings.push(displayName + " 数据库没有兼容的消息表，已跳过。");
          continue;
        }
        // Table names below are constants, never identifiers from the database.
        // During migration prefer v2 rows, but keep legacy-only sessions.
        for (const modern of [true, false]) {
          const sessionsTable = modern ? "session_v2" : "session";
          const messagesTable = modern ? "session_message" : "message";
          const partsTable = modern ? "session_part" : "part";
          if (modern ? !hasV2 : !tables.has(messagesTable)) continue;
          const columns = table => new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name));
          const sCols = columns(sessionsTable);
          const mCols = columns(messagesTable);
          const pCols = columns(partsTable);
          const has = (cols, keys) => keys.every(key => cols.has(key));
          if (!has(mCols, ["id", "session_id", "data"]) ||
              (modern && (!sCols.has("id") || !has(mCols, ["seq", "type", "time_created"])))) {
            result.warnings.push(displayName + " 消息表缺列，部分会话未纳入。");
            continue;
          }
          const canReadParts = has(pCols, ["session_id", "data"]) &&
            (!modern || has(pCols, ["message_id", "ordinal", "type", "call_id"]));
          if (!canReadParts && (modern || tables.has(partsTable))) {
            result.warnings.push(displayName + " 分段表缺失或不兼容，工具统计可能不完整。");
          }
          const sessionMap = new Map();
          const subSessionIds = new Set();

          if (sCols.has("id")) {
            const sessions = db
              .prepare(
                `SELECT id,
                  ${sCols.has("directory") ? "directory" : "NULL as directory"},
                  ${sCols.has("parent_id") ? "parent_id" : "NULL as parent_id"},
                  ${sCols.has("time_created") ? "time_created" : "NULL as time_created"},
                  ${sCols.has("time_updated") ? "time_updated" : "NULL as time_updated"}
                 FROM ${sessionsTable}`
              )
              .all();

            for (const s of sessions) {
              if (processed.has(s.id)) continue;
              if (s.parent_id) subSessionIds.add(s.id);
              const startedAt = parseTimestampMs(s.time_created);
              const endedAt = parseTimestampMs(s.time_updated) || startedAt;
              // Don't discard yet if time_created is older than range; messages inside may still fall inside range
              sessionMap.set(s.id, {
                id: `${id}:${s.id}`,
                harness: id,
                projectHash: hashProjectKey(s.directory, result.projectLabels),
                startedAt: startedAt && isTimestampInYear(startedAt, year) ? startedAt : Infinity,
                endedAt: endedAt && isTimestampInYear(endedAt, year) ? endedAt : 0,
                _fallbackTs: startedAt || endedAt || null,
                _isSub: Boolean(s.parent_id),
                userTurns: 0,
                assistantTurns: 0,
                toolCalls: 0,
                maxConsecutiveTools: 0,
                models: {},
                hasTokenData: false,
              });
            }
          }

          const userMsgIds = new Map(); // message_id -> { ts, sessionId }
          const assistantMsgIds = new Set();

          {
            const mRows = db
              .prepare(
                `SELECT id, session_id, ${mCols.has("time_created") ? "time_created" : "NULL as time_created"}, data,
                 ${modern ? "type" : "NULL AS type"} FROM ${messagesTable}
                 ${modern ? "ORDER BY session_id, seq" : ""}`
              )
              .all();

            for (const m of mRows) {
              let d = {};
              try {
                d = typeof m.data === "string" ? JSON.parse(m.data) : {};
              } catch {
                continue;
              }
              if (!d || typeof d !== "object" || processed.has(m.session_id)) continue;
              if (modern) d.role = m.type;
              const sid = m.session_id || d.sessionId || d.sessionID;
              if (!sid) continue;

              let sess = sessionMap.get(sid);
              const ts =
                parseTimestampMs(m.time_created || d.time?.created || d.createdAt) ||
                (sess?._fallbackTs ?? null);
              if (!ts || !isTimestampInYear(ts, year)) continue;

              if (!sess) {
                sess = {
                  id: `${id}:${sid}`,
                  harness: id,
                  projectHash: null,
                  startedAt: ts,
                  endedAt: ts,
                  _fallbackTs: ts,
                  _isSub: subSessionIds.has(sid),
                  userTurns: 0,
                  assistantTurns: 0,
                  toolCalls: 0,
                  maxConsecutiveTools: 0,
                  models: {},
                  hasTokenData: false,
                };
                sessionMap.set(sid, sess);
              }

              if (ts < sess.startedAt) sess.startedAt = ts;
              if (ts > sess.endedAt) sess.endedAt = ts;

              if (d.role === "user") {
                if (sess._isSub) continue;
                // ZCode injects automated reminders as user messages unless semantics.origin === "real_user"
                const origin = d.semantics?.origin;
                if (filterRealUserOrigin && origin && origin !== "real_user") continue;

                if (modern && typeof d.text === "string") {
                  addMood(result.mood, d.text, { countMoodAndTopics, quirks: result.quirks, ts });
                }
                userMsgIds.set(m.id, { ts, sessionId: sid });
                sess.userTurns += 1;
                result.events.push({
                  ts,
                  harness: id,
                  role: "user",
                  sessionId: sess.id,
                  projectHash: sess.projectHash,
                });
              } else if (d.role === "assistant" || (modern && d.role === "compaction")) {
                assistantMsgIds.add(m.id);
                const model = normalizeModelName(d.modelID || d.modelId || d.model?.id || d.model?.modelID || d.model);
                if (!sess._isSub && d.role === "assistant") {
                  sess.assistantTurns += 1;
                  if (model !== "unknown") sess.models[model] = (sess.models[model] || 0) + 1;
                  result.events.push({
                    ts,
                    harness: id,
                    role: "assistant",
                    sessionId: sess.id,
                    projectHash: sess.projectHash,
                  });
                }

                const norm = normalizeTokenUsage(d.tokens);
                if (norm) {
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

          if (canReadParts) {
            const pRows = db
              .prepare(modern
                ? `SELECT p.session_id, p.message_id, p.type, p.call_id, p.data,
                      ${pCols.has("time_created") ? "COALESCE(p.time_created, m.time_created)" : "m.time_created"} AS time_created
                   FROM session_part p JOIN session_message m ON m.id=p.message_id AND m.session_id=p.session_id
                   WHERE m.type='assistant' ORDER BY p.session_id, m.seq, p.ordinal`
                : `SELECT session_id, ${pCols.has("message_id") ? "message_id" : "NULL as message_id"},
                   ${pCols.has("time_created") ? "time_created" : "NULL as time_created"}, data FROM part`)
              .all();
            const streakBySession = new Map();
            const seenCalls = new Set();

            for (const p of pRows) {
              const sess = sessionMap.get(p.session_id);
              if (!sess) continue;
              const partTs = parseTimestampMs(p.time_created);
              if (partTs && !isTimestampInYear(partTs, year)) continue;
              if (!partTs && sess.startedAt === Infinity) continue;

              let d = {};
              try {
                d = typeof p.data === "string" ? JSON.parse(p.data) : {};
              } catch {
                continue;
              }
              if (!d || typeof d !== "object") continue;
              if (modern) d.type = p.type;
              if (d.type === "tool") {
                const callId = p.call_id || d.callID || d.call_id || d.callId || (modern && d.id);
                if (callId) {
                  const key = JSON.stringify([p.session_id, callId]);
                  if (seenCalls.has(key)) continue;
                  seenCalls.add(key);
                }
                sess.toolCalls += 1;
                const nextStreak = (streakBySession.get(p.session_id) || 0) + 1;
                streakBySession.set(p.session_id, nextStreak);
                if (nextStreak > sess.maxConsecutiveTools) sess.maxConsecutiveTools = nextStreak;
                const tName = qualifiedToolName(d.tool || d.name, d.namespace);
                result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;

                const inp = d.state?.input || d.input;
                if (tName.toLowerCase() === "skill") {
                  // OpenCode v2 records the skill in state.input.id. The outer
                  // tool ID belongs to the invocation and is never a skill name.
                  const args = modern && inp && typeof inp.id === "string" && !inp.name && !inp.skill
                    ? { ...inp, skill: inp.id } : inp;
                  recordSkillUse(result.skillUsage, explicitSkillName(args, d, d.state));
                }
              } else if (d.type === "text" && typeof d.text === "string" && !d.synthetic) {
                streakBySession.set(p.session_id, 0);
                if (p.message_id && assistantMsgIds.has(p.message_id)) {
                  addAssistantEmDashes(result.quirks, d.text);
                } else if (!p.message_id || userMsgIds.has(p.message_id)) {
                  const uInfo = p.message_id ? userMsgIds.get(p.message_id) : null;
                  addMood(result.mood, d.text, {
                    countMoodAndTopics,
                    quirks: result.quirks,
                    ts: uInfo?.ts || (sess.startedAt === Infinity ? sess.endedAt : sess.startedAt),
                  });
                }
              }
            }
          }

          // Session cumulative counters have no date. Do not add them to message usage.
          for (const [sid, sess] of sessionMap) {
            if (sess.startedAt !== Infinity && (sess.userTurns || sess.assistantTurns || sess.hasTokenData)) processed.add(sid);
            const isSub = sess._isSub;
            delete sess._isSub;
            delete sess._fallbackTs;
            if (!isSub && (sess.userTurns > 0 || sess.assistantTurns > 0)) {
              sess.startedAt = sess.startedAt === Infinity ? sess.endedAt : sess.startedAt;
              sess.endedAt = Math.max(sess.endedAt, sess.startedAt);
              result.sessions.push(sess);
            }
          }
        }
      } catch (err) {
        result.warnings.push(`${displayName} 解析提示：${err?.message || String(err)}`);
      } finally {
        db.close();
      }
    }

    return result;
  }

  return { discover, scan };
}

const opencodeAdapter = createOpenCodeFamilyAdapter({
  id: "opencode",
  displayName: "OpenCode",
  getDbCandidates: (homeDir) => [
    path.join(homeDir, ".local", "share", "opencode", "opencode.db"),
    path.join(homeDir, "Library", "Application Support", "opencode", "opencode.db"),
    path.join(homeDir, "AppData", "Local", "opencode", "opencode.db"),
  ],
});

const zcodeAdapter = createOpenCodeFamilyAdapter({
  id: "zcode",
  displayName: "ZCode",
  filterRealUserOrigin: true,
  getDbCandidates: (homeDir) => [
    path.join(homeDir, ".zcode", "cli", "db", "db.sqlite"),
  ],
});

const mimoAdapter = createOpenCodeFamilyAdapter({
  id: "mimocode",
  displayName: "MiMo Code",
  getDbCandidates: (homeDir) => [
    path.join(homeDir, ".local", "share", "mimocode", "mimocode.db"),
    path.join(homeDir, "Library", "Application Support", "mimocode", "mimocode.db"),
    path.join(homeDir, "AppData", "Local", "mimocode", "mimocode.db"),
  ],
});

const kiloAdapter = createOpenCodeFamilyAdapter({
  id: "kilo",
  displayName: "Kilo Code",
  getDbCandidates: (homeDir) => [
    path.join(homeDir, ".local", "share", "kilo", "kilo.db"),
    path.join(homeDir, "Library", "Application Support", "kilo", "kilo.db"),
    path.join(homeDir, "AppData", "Local", "kilo", "kilo.db"),
  ],
});

export const discoverOpenCode = opencodeAdapter.discover;
export const scanOpenCode = opencodeAdapter.scan;
export const discoverZCode = zcodeAdapter.discover;
export const scanZCode = zcodeAdapter.scan;
export const discoverMiMoCode = mimoAdapter.discover;
export const scanMiMoCode = mimoAdapter.scan;
export const discoverKilo = kiloAdapter.discover;
export const scanKilo = kiloAdapter.scan;
