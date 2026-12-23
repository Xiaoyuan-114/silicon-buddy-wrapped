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

// ============================================================================
// 1. Factory Droid (~/.factory/sessions/**/*.jsonl + companion .settings.json)
// ============================================================================

export function discoverDroid(homeDir) {
  const root = path.join(homeDir, ".factory", "sessions");
  const files = walkFiles(root, (f, n) => n.endsWith(".jsonl"));
  return {
    detected: files.length > 0,
    files,
    totalBytes: sumFileSizesBytes(files),
    paths: files.length > 0 ? [root] : [],
  };
}

export async function scanDroid(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("droid");
  const disc = discoverDroid(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  for (const file of disc.files) {
    const st = safeStat(file);
    if (isFileOlderThanRange(st, year)) continue;

    let sessionId = path.basename(file, ".jsonl");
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

    await streamJsonl(file, (obj) => {
      if (obj.type === "session_start") {
        if (obj.id) sessionId = String(obj.id);
        if (obj.cwd) projectHash = hashProjectKey(obj.cwd, result.projectLabels) || projectHash;
        return;
      }
      if (obj.type === "message" && obj.message) {
        const ts = parseTimestampMs(obj.timestamp);
        if (!ts || !isTimestampInYear(ts, year)) return;
        const msg = obj.message;
        const blocks = Array.isArray(msg.content) ? msg.content : [];
        if (msg.role === "user") {
          const text = extractTextFromContent(msg.content);
          if (!text.trim()) return;
          userTurns += 1;
          consecutiveTools = 0;
          if (ts < startedAt) startedAt = ts;
          if (ts > endedAt) endedAt = ts;
          result.events.push({ ts, harness: "droid", role: "user", sessionId: `droid:${sessionId}`, projectHash });
          addMood(result.mood, text, { countMoodAndTopics, quirks: result.quirks, ts });
        } else if (msg.role === "assistant") {
          assistantTurns += 1;
          if (ts < startedAt) startedAt = ts;
          if (ts > endedAt) endedAt = ts;
          result.events.push({ ts, harness: "droid", role: "assistant", sessionId: `droid:${sessionId}`, projectHash });
          const aText = extractTextFromContent(msg.content);
          if (aText) addAssistantEmDashes(result.quirks, aText);

          let chunkTools = 0;
          for (const b of blocks) {
            if (b && b.type === "tool_use" && firstToolCall(seenCalls, b)) {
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
      }
    });

    // Companion .settings.json carries session-level tokenUsage & model
    const settingsPath = file.replace(/\.jsonl$/, ".settings.json");
    if (fs.existsSync(settingsPath)) {
      try {
        const settings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
        const sTs = endedAt || safeStat(settingsPath)?.mtimeMs || null;
        if (sTs && isTimestampInYear(sTs, year) && settings?.tokenUsage) {
          const norm = normalizeTokenUsage(settings.tokenUsage);
          if (norm) {
            const m = normalizeModelName(settings.model);
            if (m !== "unknown") models[m] = (models[m] || 0) + 1;
            hasTokenData = true;
            if (sTs < startedAt) startedAt = sTs;
            if (sTs > endedAt) endedAt = sTs;
            result.tokenRecords.push({
              harness: "droid",
              model: m,
              date: toLocalDateKey(sTs),
              ...norm,
            });
          }
        }
      } catch {
        // ignore malformed settings.json
      }
    }

    if (userTurns > 0 || assistantTurns > 0 || hasTokenData) {
      result.sessions.push({
        id: `droid:${sessionId}`,
        harness: "droid",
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

  return result;
}

// ============================================================================
// 2. Kiro (~/.kiro/sessions/cli/*.json+.jsonl & ~/.kiro/crew/sessions/*.jsonl)
// ============================================================================

export function discoverKiro(homeDir) {
  const cliRoot = path.join(homeDir, ".kiro", "sessions", "cli");
  const crewRoot = path.join(homeDir, ".kiro", "crew", "sessions");
  const cliMetas = walkFiles(cliRoot, (f, n) => n.endsWith(".json"));
  const crewFiles = walkFiles(crewRoot, (f, n) => n.endsWith(".jsonl"));
  const files = [...cliMetas, ...crewFiles];
  const paths = [];
  if (cliMetas.length > 0) paths.push(cliRoot);
  if (crewFiles.length > 0) paths.push(crewRoot);
  return {
    detected: files.length > 0,
    files,
    cliMetas,
    crewFiles,
    totalBytes: sumFileSizesBytes(files),
    paths,
  };
}

export async function scanKiro(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("kiro");
  const disc = discoverKiro(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  for (const metaPath of disc.cliMetas) {
    const st = safeStat(metaPath);
    if (isFileOlderThanRange(st, year)) continue;

    let meta;
    try {
      meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
    } catch {
      continue;
    }
    const sid = meta?.session_id;
    if (!sid) continue;
    const isSub = meta.session_created_reason === "subagent";
    const created = parseTimestampMs(meta.created_at) || st?.mtimeMs || null;
    const projectHash = hashProjectKey(meta.cwd, result.projectLabels);

    const turns = meta.session_state?.conversation_metadata?.user_turn_metadatas;
    const turnTimes = [];
    const models = {};
    let hasTokenData = false;
    let startedAt = Infinity;
    let endedAt = 0;

    if (Array.isArray(turns)) {
      for (const t of turns) {
        const ts = parseTimestampMs(t.end_timestamp) || created;
        if (ts) turnTimes.push(ts);
        if (!ts || !isTimestampInYear(ts, year)) continue;
        const rawModel = typeof t.model === "string" ? t.model : t.model?.model_name;
        const m = normalizeModelName(rawModel);
        if (m !== "unknown") models[m] = (models[m] || 0) + 1;
        const norm = normalizeTokenUsage(t);
        if (norm) {
          hasTokenData = true;
          if (ts < startedAt) startedAt = ts;
          if (ts > endedAt) endedAt = ts;
          result.tokenRecords.push({
            harness: "kiro",
            model: m,
            date: toLocalDateKey(ts),
            ...norm,
          });
        }
      }
    }

    let userTurns = 0;
    let assistantTurns = 0;
    let toolCalls = 0;
    const seenCalls = new Set();
    let consecutiveTools = 0;
    let maxConsecutiveTools = 0;
    let promptIdx = 0;

    const jsonlPath = metaPath.replace(/\.json$/, ".jsonl");
    if (fs.existsSync(jsonlPath)) {
      await streamJsonl(jsonlPath, (line) => {
        const body = line.data || {};
        if (line.kind === "Prompt") {
          const ts = turnTimes[promptIdx] || turnTimes[turnTimes.length - 1] || created;
          promptIdx += 1;
          if (isSub || !ts || !isTimestampInYear(ts, year)) return;
          userTurns += 1;
          consecutiveTools = 0;
          if (ts < startedAt) startedAt = ts;
          if (ts > endedAt) endedAt = ts;
          result.events.push({ ts, harness: "kiro", role: "user", sessionId: `kiro:${sid}`, projectHash });
          addMood(result.mood, extractTextFromContent(body.content), { countMoodAndTopics, quirks: result.quirks, ts });
        } else if (line.kind === "AssistantMessage") {
          const ts = (promptIdx > 0 ? turnTimes[promptIdx - 1] : null) || created;
          if (!ts || !isTimestampInYear(ts, year)) return;
          if (!isSub) {
            assistantTurns += 1;
            if (ts < startedAt) startedAt = ts;
            if (ts > endedAt) endedAt = ts;
            result.events.push({ ts, harness: "kiro", role: "assistant", sessionId: `kiro:${sid}`, projectHash });
          }
          const blocks = Array.isArray(body.content) ? body.content : [];
          let chunkTools = 0;
          for (const b of blocks) {
            if (b && b.kind === "toolUse" && b.data?.name && firstToolCall(seenCalls, b.data)) {
              chunkTools += 1;
              toolCalls += 1;
              const tName = qualifiedToolName(b.data.name, b.data.namespace);
              result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
            }
          }
          if (chunkTools > 0) {
            consecutiveTools += chunkTools;
            if (consecutiveTools > maxConsecutiveTools) maxConsecutiveTools = consecutiveTools;
          }
        }
      });
    }

    if (!isSub && (userTurns > 0 || assistantTurns > 0)) {
      result.sessions.push({
        id: `kiro:${sid}`,
        harness: "kiro",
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

  for (const file of disc.crewFiles) {
    const st = safeStat(file);
    if (isFileOlderThanRange(st, year)) continue;

    const sid = `crew-${path.basename(file, ".jsonl")}`;
    let created = st?.mtimeMs || null;
    let projectHash = null;
    let startedAt = Infinity;
    let endedAt = 0;
    let userTurns = 0;

    await streamJsonl(file, (d) => {
      if (d._type === "metadata") {
        created = parseTimestampMs(d.created_at) || created;
        if (d.project) projectHash = hashProjectKey(d.project, result.projectLabels) || projectHash;
      } else if (d.role === "user") {
        const ts = parseTimestampMs(d.ts || d.timestamp) || created;
        if (!ts || !isTimestampInYear(ts, year)) return;
        userTurns += 1;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        result.events.push({ ts, harness: "kiro", role: "user", sessionId: `kiro:${sid}`, projectHash });
        addMood(result.mood, extractTextFromContent(d.content), { countMoodAndTopics, quirks: result.quirks, ts });
      }
    });

    if (userTurns > 0) {
      result.sessions.push({
        id: `kiro:${sid}`,
        harness: "kiro",
        projectHash,
        startedAt: startedAt === Infinity ? endedAt : startedAt,
        endedAt: Math.max(endedAt, startedAt === Infinity ? 0 : startedAt),
        userTurns,
        assistantTurns: userTurns,
        toolCalls: 0,
        maxConsecutiveTools: 0,
        models: {},
        hasTokenData: false,
      });
    }
  }

  return result;
}

// ============================================================================
// 3. Kimi Code (~/.kimi/sessions/**/wire.jsonl & ~/.kimi-code/sessions/**/wire.jsonl)
// ============================================================================

export function discoverKimi(homeDir) {
  const roots = [
    path.join(homeDir, ".kimi", "sessions"),
    path.join(homeDir, ".kimi-code", "sessions"),
  ].filter((p) => fs.existsSync(p));
  const files = [];
  for (const r of roots) {
    files.push(...walkFiles(r, (f, n) => n === "wire.jsonl"));
  }
  return {
    detected: files.length > 0,
    files,
    totalBytes: sumFileSizesBytes(files),
    paths: roots,
  };
}

export async function scanKimi(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("kimi");
  const disc = discoverKimi(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  for (const file of disc.files) {
    const st = safeStat(file);
    if (isFileOlderThanRange(st, year)) continue;

    const sid = path.basename(path.dirname(file)) || path.basename(file, ".jsonl");
    const projSlug = path.basename(path.dirname(path.dirname(file)));
    let projectHash = projSlug && projSlug !== "sessions" ? hashProjectKey(projSlug, result.projectLabels) : null;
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

    await streamJsonl(file, (line) => {
      const ts = parseTimestampMs(line.time || line.timestamp) || st?.mtimeMs || null;
      if (!ts || !isTimestampInYear(ts, year)) return;
      if (line.cwd) projectHash = hashProjectKey(line.cwd, result.projectLabels) || projectHash;

      const msgType = line.message?.type || line.type;
      const payload = line.message?.payload || line.payload || line;

      if (msgType === "TurnBegin" || msgType === "user_message" || payload?.role === "user") {
        userTurns += 1;
        consecutiveTools = 0;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        result.events.push({ ts, harness: "kimi", role: "user", sessionId: `kimi:${sid}`, projectHash });
        const text = extractTextFromContent(payload?.user_input ?? payload?.content);
        if (text) addMood(result.mood, text, { countMoodAndTopics, quirks: result.quirks, ts });
      } else if ((msgType === "ToolCall" || msgType === "tool_call") && firstToolCall(seenCalls, payload)) {
        toolCalls += 1;
        consecutiveTools += 1;
        if (consecutiveTools > maxConsecutiveTools) maxConsecutiveTools = consecutiveTools;
        const tName = qualifiedToolName(payload?.function?.name || payload?.name, payload?.namespace ?? payload?.function?.namespace);
        result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
      }

      const usage = line.usage || line.message?.payload?.token_usage;
      const isTurn = line.type === "usage.record" ? line.usage_scope === "turn" : Boolean(usage);
      if (usage && isTurn) {
        const norm = normalizeTokenUsage(usage);
        if (norm) {
          hasTokenData = true;
          assistantTurns += 1;
          if (ts < startedAt) startedAt = ts;
          if (ts > endedAt) endedAt = ts;
          const m = normalizeModelName(line.model || line.message?.payload?.model || "kimi-code");
          if (m !== "unknown") models[m] = (models[m] || 0) + 1;
          result.events.push({ ts, harness: "kimi", role: "assistant", sessionId: `kimi:${sid}`, projectHash });
          result.tokenRecords.push({
            harness: "kimi",
            model: m,
            date: toLocalDateKey(ts),
            ...norm,
          });
        }
      }
    });

    if (userTurns > 0 || assistantTurns > 0 || hasTokenData) {
      result.sessions.push({
        id: `kimi:${sid}`,
        harness: "kimi",
        projectHash,
        startedAt: startedAt === Infinity ? endedAt : startedAt,
        endedAt: Math.max(endedAt, startedAt === Infinity ? 0 : startedAt),
        userTurns: Math.max(userTurns, hasTokenData ? 1 : 0),
        assistantTurns: Math.max(assistantTurns, hasTokenData ? 1 : 0),
        toolCalls,
        maxConsecutiveTools,
        models,
        hasTokenData,
      });
    }
  }

  return result;
}

// ============================================================================
// 4. Qwen Code (~/.qwen/projects/*/chats/*.jsonl)
// ============================================================================

export function discoverQwen(homeDir) {
  const root = path.join(homeDir, ".qwen", "projects");
  const files = walkFiles(root, (f, n) => n.endsWith(".jsonl") && f.split(path.sep).includes("chats"));
  return {
    detected: files.length > 0,
    files,
    totalBytes: sumFileSizesBytes(files),
    paths: files.length > 0 ? [root] : [],
  };
}

export async function scanQwen(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("qwen");
  const disc = discoverQwen(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  for (const file of disc.files) {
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

    await streamJsonl(file, (line) => {
      const ts = parseTimestampMs(line.timestamp) || st?.mtimeMs || null;
      if (!ts || !isTimestampInYear(ts, year)) return;
      if (line.cwd) projectHash = hashProjectKey(line.cwd, result.projectLabels) || projectHash;

      if (line.type === "user") {
        userTurns += 1;
        consecutiveTools = 0;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        result.events.push({ ts, harness: "qwen", role: "user", sessionId: `qwen:${sid}`, projectHash });
        const text = extractTextFromContent(line.message?.content ?? line.content);
        if (text) addMood(result.mood, text, { countMoodAndTopics, quirks: result.quirks, ts });
      } else if (line.type === "assistant") {
        assistantTurns += 1;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        const m = normalizeModelName(line.model || line.message?.model || "qwen");
        if (m !== "unknown") models[m] = (models[m] || 0) + 1;
        result.events.push({ ts, harness: "qwen", role: "assistant", sessionId: `qwen:${sid}`, projectHash });

        const parts = line.message?.parts || line.message?.content;
        if (Array.isArray(parts)) {
          let chunkTools = 0;
          for (const p of parts) {
            if (p && (p.functionCall?.name || p.type === "tool_use") && firstToolCall(seenCalls, p.functionCall || p)) {
              chunkTools += 1;
              toolCalls += 1;
              const tName = qualifiedToolName(p.functionCall?.name || p.name, p.functionCall?.namespace ?? p.namespace);
              result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
            } else if (p && typeof p.text === "string") {
              addAssistantEmDashes(result.quirks, p.text);
            }
          }
          if (chunkTools > 0) {
            consecutiveTools += chunkTools;
            if (consecutiveTools > maxConsecutiveTools) maxConsecutiveTools = consecutiveTools;
          }
        }

        const norm = normalizeTokenUsage(line.usageMetadata || line.usage);
        if (norm) {
          hasTokenData = true;
          result.tokenRecords.push({
            harness: "qwen",
            model: m,
            date: toLocalDateKey(ts),
            ...norm,
          });
        }
      }
    });

    if (userTurns > 0 || assistantTurns > 0) {
      result.sessions.push({
        id: `qwen:${sid}`,
        harness: "qwen",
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

// ============================================================================
// 5. Grok Build (~/.grok/sessions/**/updates.jsonl)
// ============================================================================

export function discoverGrok(homeDir) {
  const root = path.join(homeDir, ".grok", "sessions");
  const files = walkFiles(root, (f, n) => n === "updates.jsonl");
  return {
    detected: files.length > 0,
    files,
    totalBytes: sumFileSizesBytes(files),
    paths: files.length > 0 ? [root] : [],
  };
}

export async function scanGrok(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("grok");
  const disc = discoverGrok(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  const seenToolIds = new Set();
  const seenUsageKeys = new Set();

  for (const file of disc.files) {
    const st = safeStat(file);
    if (isFileOlderThanRange(st, year)) continue;

    let cwdRaw = path.basename(path.dirname(path.dirname(file)));
    try {
      cwdRaw = decodeURIComponent(cwdRaw);
    } catch {
      // keep raw
    }
    const projectHash = hashProjectKey(cwdRaw, result.projectLabels);
    const sessionMap = new Map();
    const promptChunks = new Map(); // promptKey -> { sid, ts, text }

    function getSess(sid) {
      let s = sessionMap.get(sid);
      if (!s) {
        s = {
          id: `grok:${sid}`,
          harness: "grok",
          projectHash,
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
        sessionMap.set(sid, s);
      }
      return s;
    }

    await streamJsonl(file, (d) => {
      const params = d.params;
      const update = params?.update;
      const sid = params?.sessionId;
      if (!sid || !update) return;

      const ts = parseTimestampMs(params._meta?.agentTimestampMs ?? d.timestamp) || st?.mtimeMs || null;
      if (!ts || !isTimestampInYear(ts, year)) return;
      const sess = getSess(sid);
      if (ts < sess.startedAt) sess.startedAt = ts;
      if (ts > sess.endedAt) sess.endedAt = ts;

      const kind = update.sessionUpdate;
      if (kind === "user_message_chunk") {
        const idx = update._meta?.promptIndex ?? params._meta?.promptId ?? String(promptChunks.size);
        const pKey = `${sid}#${idx}`;
        let entry = promptChunks.get(pKey);
        if (!entry) {
          entry = { sid, ts, text: "" };
          promptChunks.set(pKey, entry);
        }
        if (typeof update.content?.text === "string") entry.text += update.content.text;
      } else if (kind === "tool_call") {
        const tid = update.toolCallId ? JSON.stringify([sid, update.toolCallId]) : null;
        if (!tid || !seenToolIds.has(tid)) {
          if (tid) seenToolIds.add(tid);
          sess.toolCalls += 1;
          sess._consecutiveTools += 1;
          if (sess._consecutiveTools > sess.maxConsecutiveTools) sess.maxConsecutiveTools = sess._consecutiveTools;
          // Titles may be arbitrary display text, not invocation metadata.
          const tool = update._meta?.["x.ai/tool"];
          const tName = qualifiedToolName(tool?.name, tool?.namespace);
          result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
        }
      } else if (kind === "turn_completed" && update.usage && typeof update.usage === "object") {
        sess.assistantTurns += 1;
        sess._consecutiveTools = 0;
        result.events.push({ ts, harness: "grok", role: "assistant", sessionId: sess.id, projectHash });
        const perModel =
          update.usage.modelUsage && typeof update.usage.modelUsage === "object"
            ? update.usage.modelUsage
            : { grok: update.usage };
        const turnId = params._meta?.eventId || `${sid}:${ts}`;
        for (const [rawM, rawU] of Object.entries(perModel)) {
          const uKey = `${turnId}|${rawM}`;
          if (seenUsageKeys.has(uKey)) continue;
          const norm = normalizeTokenUsage(rawU);
          if (norm) {
            seenUsageKeys.add(uKey);
            const m = normalizeModelName(rawM);
            if (m !== "unknown") sess.models[m] = (sess.models[m] || 0) + 1;
            sess.hasTokenData = true;
            result.tokenRecords.push({
              harness: "grok",
              model: m,
              date: toLocalDateKey(ts),
              ...norm,
            });
          }
        }
      }
    });

    for (const p of promptChunks.values()) {
      const sess = getSess(p.sid);
      sess.userTurns += 1;
      result.events.push({ ts: p.ts, harness: "grok", role: "user", sessionId: sess.id, projectHash });
      if (p.text.trim()) {
        addMood(result.mood, p.text, { countMoodAndTopics, quirks: result.quirks, ts: p.ts });
      }
    }

    for (const sess of sessionMap.values()) {
      delete sess._consecutiveTools;
      if (sess.userTurns > 0 || sess.assistantTurns > 0) {
        sess.startedAt = sess.startedAt === Infinity ? sess.endedAt : sess.startedAt;
        sess.endedAt = Math.max(sess.endedAt, sess.startedAt);
        result.sessions.push(sess);
      }
    }
  }

  return result;
}

// ============================================================================
// 6. GitHub Copilot CLI (~/.copilot/session-store.db)
// ============================================================================

export function discoverCopilot(homeDir) {
  const dbPath = path.join(homeDir, ".copilot", "session-store.db");
  const files = fs.existsSync(dbPath) ? [dbPath] : [];
  return {
    detected: files.length > 0,
    files,
    totalBytes: sumFileSizesBytes(files),
    paths: files,
  };
}

export async function scanCopilot(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("copilot");
  const disc = discoverCopilot(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  for (const dbPath of disc.files) {
    const opened = await openSqliteReadOnly(dbPath);
    if (!opened?.db) continue;
    const { db } = opened;
    try {
      const tables = new Set(
        db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name)
      );
      const cwdBySession = new Map();
      if (tables.has("sessions")) {
        const sCols = new Set(db.prepare("PRAGMA table_info(sessions)").all().map((c) => c.name));
        if (sCols.has("id")) {
          const rows = db
            .prepare(`SELECT id, ${sCols.has("cwd") ? "cwd" : "NULL as cwd"} FROM sessions`)
            .all();
          for (const r of rows) {
            if (r.id && r.cwd && r.cwd !== "/") {
              cwdBySession.set(r.id, hashProjectKey(r.cwd, result.projectLabels));
            }
          }
        }
      }

      const sessionMap = new Map();
      if (tables.has("turns")) {
        const tRows = db.prepare("SELECT session_id, user_message, timestamp FROM turns").all();
        for (const r of tRows) {
          if (!r.session_id) continue;
          const ts = parseTimestampMs(r.timestamp);
          if (!ts || !isTimestampInYear(ts, year)) continue;
          const pHash = cwdBySession.get(r.session_id) || null;
          let sess = sessionMap.get(r.session_id);
          if (!sess) {
            sess = {
              id: `copilot:${r.session_id}`,
              harness: "copilot",
              projectHash: pHash,
              startedAt: ts,
              endedAt: ts,
              userTurns: 0,
              assistantTurns: 0,
              toolCalls: 0,
              maxConsecutiveTools: 0,
              models: {},
              hasTokenData: false,
            };
            sessionMap.set(r.session_id, sess);
          }
          sess.userTurns += 1;
          sess.assistantTurns += 1;
          if (ts < sess.startedAt) sess.startedAt = ts;
          if (ts > sess.endedAt) sess.endedAt = ts;
          result.events.push({ ts, harness: "copilot", role: "user", sessionId: sess.id, projectHash: pHash });
          if (typeof r.user_message === "string" && r.user_message.trim()) {
            addMood(result.mood, r.user_message, { countMoodAndTopics, quirks: result.quirks, ts });
          }
        }
      }

      for (const sess of sessionMap.values()) {
        result.sessions.push(sess);
      }
    } catch (err) {
      result.warnings.push(`Copilot CLI 解析提示：${err?.message || String(err)}`);
    } finally {
      db.close();
    }
  }

  return result;
}

// ============================================================================
// 7. Block Goose (sessions.db)
// ============================================================================

export function discoverGoose(homeDir) {
  const candidates = [
    path.join(homeDir, ".local", "share", "goose", "sessions", "sessions.db"),
    path.join(homeDir, "Library", "Application Support", "goose", "sessions", "sessions.db"),
    path.join(homeDir, ".local", "share", "Block", "goose", "sessions", "sessions.db"),
    path.join(homeDir, "AppData", "Local", "Block", "goose", "sessions", "sessions.db"),
  ].filter((p) => fs.existsSync(p));
  return {
    detected: candidates.length > 0,
    files: candidates,
    totalBytes: sumFileSizesBytes(candidates),
    paths: candidates,
  };
}

export async function scanGoose(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("goose");
  const disc = discoverGoose(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  for (const dbPath of disc.files) {
    const opened = await openSqliteReadOnly(dbPath);
    if (!opened?.db) continue;
    const { db } = opened;
    try {
      const tables = new Set(
        db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name)
      );
      if (!tables.has("sessions")) continue;

      const cols = new Set(db.prepare("PRAGMA table_info(sessions)").all().map((c) => c.name));
      const pickCol = (names, alias) => {
        const present = names.filter((n) => cols.has(n));
        if (present.length === 0) return `0 as ${alias}`;
        return `COALESCE(${present.join(", ")}, 0) as ${alias}`;
      };
      const select = [
        "id",
        cols.has("working_dir") ? "working_dir" : "NULL as working_dir",
        cols.has("model_config_json") ? "model_config_json" : "NULL as model_config_json",
        cols.has("created_at") ? "created_at" : "NULL as created_at",
        cols.has("updated_at") ? "updated_at" : "NULL as updated_at",
        pickCol(["accumulated_input_tokens", "input_tokens"], "input_tokens"),
        pickCol(["accumulated_output_tokens", "output_tokens"], "output_tokens"),
        pickCol(["accumulated_total_tokens", "total_tokens"], "total_tokens"),
      ].join(", ");

      const rows = db.prepare(`SELECT ${select} FROM sessions`).all();
      for (const r of rows) {
        const startedAt = parseTimestampMs(r.created_at);
        const endedAt = parseTimestampMs(r.updated_at) || startedAt;
        if (!startedAt || !isTimestampInYear(startedAt, year)) continue;

        let model = "unknown";
        if (typeof r.model_config_json === "string" && r.model_config_json.trim()) {
          try {
            const cfg = JSON.parse(r.model_config_json);
            model = normalizeModelName(cfg?.model_name || cfg?.model);
          } catch {
            // ignore
          }
        }
        const pHash = hashProjectKey(r.working_dir, result.projectLabels);
        const inputTokens = Math.max(0, Number(r.input_tokens || 0));
        const outputTokens = Math.max(0, Number(r.output_tokens || 0));
        const totalTokens = Math.max(0, Number(r.total_tokens || 0));
        const reasoningTokens = Math.max(0, totalTokens - inputTokens - outputTokens);
        const hasTokenData = inputTokens + outputTokens + reasoningTokens > 0;

        if (hasTokenData) {
          result.tokenRecords.push({
            harness: "goose",
            model,
            date: toLocalDateKey(startedAt),
            inputTokens,
            cacheWriteTokens: 0,
            cacheReadTokens: 0,
            outputTokens: outputTokens + reasoningTokens,
            reasoningTokens,
          });
        }

        result.sessions.push({
          id: `goose:${r.id}`,
          harness: "goose",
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
        result.events.push({ ts: startedAt, harness: "goose", role: "session", sessionId: `goose:${r.id}`, projectHash: pHash });
      }
    } catch (err) {
      result.warnings.push(`Goose 解析提示：${err?.message || String(err)}`);
    } finally {
      db.close();
    }
  }

  return result;
}

// ============================================================================
// 8. Amp (~/.local/share/amp/threads/T-*.json)
// ============================================================================

export function discoverAmp(homeDir) {
  const roots = [
    path.join(homeDir, ".local", "share", "amp", "threads"),
    path.join(homeDir, "Library", "Application Support", "amp", "threads"),
  ].filter((p) => fs.existsSync(p));
  const files = [];
  for (const r of roots) {
    files.push(...walkFiles(r, (f, n) => n.startsWith("T-") && n.endsWith(".json")));
  }
  return {
    detected: files.length > 0,
    files,
    totalBytes: sumFileSizesBytes(files),
    paths: roots,
  };
}

export async function scanAmp(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("amp");
  const disc = discoverAmp(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  for (const file of disc.files) {
    const st = safeStat(file);
    if (isFileOlderThanRange(st, year)) continue;

    let root;
    try {
      root = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      continue;
    }
    if (!root || typeof root !== "object") continue;

    const sid = String(root.id || path.basename(file, ".json"));
    const projectHash = hashProjectKey(root.cwd || root.workspaceRoot, result.projectLabels);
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

    const messages = Array.isArray(root.messages) ? root.messages : [];
    for (const msg of messages) {
      if (!msg || typeof msg !== "object") continue;
      const ts = parseTimestampMs(msg.timestamp || msg.createdAt) || st?.mtimeMs || null;
      if (!ts || !isTimestampInYear(ts, year)) continue;
      if (msg.role === "user") {
        userTurns += 1;
        consecutiveTools = 0;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        result.events.push({ ts, harness: "amp", role: "user", sessionId: `amp:${sid}`, projectHash });
        addMood(result.mood, extractTextFromContent(msg.content), { countMoodAndTopics, quirks: result.quirks, ts });
      } else if (msg.role === "assistant") {
        assistantTurns += 1;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        result.events.push({ ts, harness: "amp", role: "assistant", sessionId: `amp:${sid}`, projectHash });
        if (Array.isArray(msg.content)) {
          let chunkTools = 0;
          for (const b of msg.content) {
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
      }
    }

    const ledgerEvents = Array.isArray(root.usageLedger?.events) ? root.usageLedger.events : [];
    const usageSource = ledgerEvents.length > 0 ? ledgerEvents : messages.filter((m) => m?.role === "assistant");
    for (const entry of usageSource) {
      const ts = parseTimestampMs(entry?.timestamp) || st?.mtimeMs || null;
      if (!ts || !isTimestampInYear(ts, year)) continue;
      const norm = normalizeTokenUsage(entry?.tokens || entry?.usage);
      if (norm) {
        hasTokenData = true;
        const m = normalizeModelName(entry.model || entry.tokens?.model || entry.usage?.model);
        if (m !== "unknown") models[m] = (models[m] || 0) + 1;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        result.tokenRecords.push({
          harness: "amp",
          model: m,
          date: toLocalDateKey(ts),
          ...norm,
        });
      }
    }

    if (userTurns > 0 || assistantTurns > 0 || hasTokenData) {
      result.sessions.push({
        id: `amp:${sid}`,
        harness: "amp",
        projectHash,
        startedAt: startedAt === Infinity ? endedAt : startedAt,
        endedAt: Math.max(endedAt, startedAt === Infinity ? 0 : startedAt),
        userTurns: Math.max(userTurns, hasTokenData ? 1 : 0),
        assistantTurns: Math.max(assistantTurns, hasTokenData ? 1 : 0),
        toolCalls,
        maxConsecutiveTools,
        models,
        hasTokenData,
      });
    }
  }

  return result;
}

// ============================================================================
// 9. Zed Editor Agent Threads (threads.db, read-only index rows)
// ============================================================================

export function discoverZed(homeDir) {
  const candidates = [
    path.join(homeDir, "Library", "Application Support", "Zed", "threads", "threads.db"),
    path.join(homeDir, ".local", "share", "zed", "threads", "threads.db"),
    path.join(homeDir, "AppData", "Local", "Zed", "threads", "threads.db"),
  ].filter((p) => fs.existsSync(p));
  return {
    detected: candidates.length > 0,
    files: candidates,
    totalBytes: sumFileSizesBytes(candidates),
    paths: candidates,
  };
}

export async function scanZed(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("zed");
  const disc = discoverZed(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  for (const dbPath of disc.files) {
    const opened = await openSqliteReadOnly(dbPath);
    if (!opened?.db) continue;
    const { db } = opened;
    try {
      const tables = new Set(
        db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name)
      );
      if (!tables.has("threads")) continue;

      const cols = new Set(db.prepare("PRAGMA table_info(threads)").all().map((c) => c.name));
      const select = [
        "id",
        cols.has("created_at") ? "created_at" : "NULL as created_at",
        cols.has("updated_at") ? "updated_at" : "NULL as updated_at",
        cols.has("folder_paths") ? "folder_paths" : "NULL as folder_paths",
        cols.has("parent_id") ? "parent_id" : "NULL as parent_id",
      ].join(", ");

      const rows = db.prepare(`SELECT ${select} FROM threads`).all();
      for (const r of rows) {
        if (!r.id || r.parent_id) continue; // Ignore sub-threads
        const startedAt = parseTimestampMs(r.created_at);
        const endedAt = parseTimestampMs(r.updated_at) || startedAt;
        if (!startedAt || !isTimestampInYear(startedAt, year)) continue;

        let firstFolder = null;
        if (typeof r.folder_paths === "string" && r.folder_paths.trim()) {
          const raw = r.folder_paths.trim();
          if (raw.startsWith("[")) {
            try {
              const arr = JSON.parse(raw);
              if (Array.isArray(arr) && typeof arr[0] === "string") firstFolder = arr[0];
            } catch {
              // fallback below
            }
          }
          if (!firstFolder) {
            firstFolder = raw.split(/[\n,]/)[0]?.replace(/^[\s["']+|[\s\]"']+$/g, "") || null;
          }
        }
        const pHash = hashProjectKey(firstFolder, result.projectLabels);

        result.sessions.push({
          id: `zed:${r.id}`,
          harness: "zed",
          projectHash: pHash,
          startedAt,
          endedAt,
          userTurns: 0,
          assistantTurns: 0,
          toolCalls: 0,
          maxConsecutiveTools: 0,
          models: {},
          hasTokenData: false,
          metadataOnly: true,
        });
        result.events.push({ ts: startedAt, harness: "zed", role: "session", sessionId: `zed:${r.id}`, projectHash: pHash });
      }
    } catch (err) {
      result.warnings.push(`Zed 解析提示：${err?.message || String(err)}`);
    } finally {
      db.close();
    }
  }

  return result;
}
