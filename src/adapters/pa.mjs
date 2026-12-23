import { firstToolCall, qualifiedToolName } from "../tool-evidence.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createEmptyAdapterResult } from "../schema.mjs";
import { countMoodAndTopics, isForbiddenSecretFile, normalizeModelName } from "../redact.mjs";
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

const PA_MAX_BLOB_BYTES = 20 * 1024 * 1024; // 20 MB per local persistence blob
const GROKBOT_PROJECT_HASH = "pa:grokbot";
const GROKBOT_PROJECT_LABEL = "Grok Bot";
const MUSE_PROJECT_HASH = "pa:muse";
const MUSE_PROJECT_LABEL = "Muse Project";

const SEND_MESSAGE_TOOL_RE = /^(send_message|sendmessage|reply_to_user|reply|post_message|notify_user)$/i;
const HIDDEN_WAKE_RE = /(hidden[_ -]?wake|background[_ -]?wake|heartbeat|system[_ -]?wake|wake[_ -]?event|scheduler\.|cron\.|runtime\.self_improvement)/i;
const FORBIDDEN_PERSISTENCE_KEY_RE = /(secret|auth|token|cookie|password|credential|account-slot|first-run|device-onboarded)/i;
const MUSE_BG_SOURCE_RE = /^(scheduler\.|runtime\.self_improvement|cron\.|background\.|heartbeat|system\.cron)/i;

function decodeBase32Name(rawName) {
  const base = String(rawName || "").replace(/\.blob$/i, "").toLowerCase();
  if (!base || !/^[a-z2-7=]+$/.test(base)) return null;
  const alpha = "abcdefghijklmnopqrstuvwxyz234567";
  let bits = 0;
  let val = 0;
  const out = [];
  for (const ch of base) {
    if (ch === "=") break;
    const idx = alpha.indexOf(ch);
    if (idx < 0) return null;
    val = (val << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((val >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  if (!out.length) return null;
  const decoded = Buffer.from(out).toString("utf8");
  return /^[\x20-\x7e]+$/.test(decoded) ? decoded : null;
}

function dedupeRealPaths(files) {
  const seen = new Set();
  const out = [];
  for (const f of files) {
    let key = path.resolve(f);
    try {
      key = fs.realpathSync(f);
    } catch {
      // keep resolved path when realpath fails
    }
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}

function isHostHome(homeDir) {
  try {
    return path.resolve(homeDir) === path.resolve(os.homedir());
  } catch {
    return false;
  }
}

/**
 * Extracts JSON objects/arrays from either plain JSON or binary-framed desktop persistence blobs.
 * Silently skips unrecognized binary blocks without ever throwing.
 */
function extractJsonSlicesFromBuffer(buf) {
  if (!buf || !buf.length) return [];
  const raw = buf.toString("utf8").trim();
  if (!raw) return [];
  if (raw[0] === "{" || raw[0] === "[") {
    try {
      return [JSON.parse(raw)];
    } catch {
      // Fall through to framed slice scan
    }
  }
  const slices = [];
  let i = 0;
  while (i < raw.length && slices.length < 32) {
    const startObj = raw.indexOf("{", i);
    const startArr = raw.indexOf("[", i);
    const start =
      startObj < 0
        ? startArr
        : startArr < 0
          ? startObj
          : Math.min(startObj, startArr);
    if (start < 0) break;

    const openCh = raw[start];
    const closeCh = openCh === "{" ? "}" : "]";
    let depth = 0;
    let inStr = false;
    let esc = false;
    let end = -1;
    for (let j = start; j < raw.length; j++) {
      const ch = raw[j];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
      } else {
        if (ch === '"') inStr = true;
        else if (ch === openCh) depth += 1;
        else if (ch === closeCh) {
          depth -= 1;
          if (depth === 0) {
            end = j;
            break;
          }
        }
      }
    }
    if (end > start) {
      const candidate = raw.slice(start, end + 1);
      try {
        const parsed = JSON.parse(candidate);
        if (parsed && typeof parsed === "object") slices.push(parsed);
      } catch {
        // Ignore non-JSON binary frame
      }
      i = end + 1;
    } else {
      i = start + 1;
    }
  }
  return slices;
}

function isHiddenWakeRecord(obj) {
  if (!obj || typeof obj !== "object") return false;
  if (obj.hidden === true || obj.isHidden === true || obj.is_hidden === true || obj.background === true || obj.isBackground === true) {
    return true;
  }
  if (obj.meta?.hidden === true || obj.metadata?.hidden === true) return true;
  const tags = [obj.type, obj.kind, obj.event, obj.source, obj.origin, obj.trigger, obj.meta?.source, obj.metadata?.source];
  for (const tag of tags) {
    if (typeof tag === "string" && HIDDEN_WAKE_RE.test(tag)) return true;
  }
  return false;
}

function extractToolCallsFromMessage(obj, msg, seen) {
  const calls = [];
  const rawList = [
    ...(Array.isArray(obj?.tool_calls) ? obj.tool_calls : []),
    ...(Array.isArray(obj?.toolCalls) ? obj.toolCalls : []),
    ...(msg && msg !== obj && Array.isArray(msg.tool_calls) ? msg.tool_calls : []),
    ...(msg && msg !== obj && Array.isArray(msg.toolCalls) ? msg.toolCalls : []),
  ];
  for (const tc of rawList) {
    if (!tc || typeof tc !== "object") continue;
    const name = tc.name || tc.function?.name || tc.tool || "";
    const input = tc.input ?? tc.arguments ?? tc.args ?? tc.function?.arguments ?? null;
    if (name && firstToolCall(seen, tc)) calls.push({ name: qualifiedToolName(name, tc.namespace ?? tc.function?.namespace), input });
  }
  const content = msg?.content ?? obj?.content;
  if (Array.isArray(content)) {
    for (const b of content) {
      if (!b || typeof b !== "object") continue;
      if (b.type === "tool_use" || b.type === "tool_call" || b.type === "function_call") {
        const name = b.name || b.function?.name || "";
        const input = b.input ?? b.arguments ?? b.args ?? null;
        if (name && firstToolCall(seen, b)) calls.push({ name: qualifiedToolName(name, b.namespace ?? b.function?.namespace), input });
      }
    }
  }
  return calls;
}

function extractSendMessageText(input) {
  if (!input) return "";
  if (typeof input === "string") {
    try {
      const parsed = JSON.parse(input);
      if (parsed && typeof parsed === "object") {
        return String(parsed.message || parsed.text || parsed.content || parsed.body || "");
      }
    } catch {
      return input;
    }
    return input;
  }
  if (typeof input === "object") {
    return String(input.message || input.text || input.content || input.body || "");
  }
  return "";
}

// ============================================================================
// 1. Grok Bot (Cloud PA Beta — Desktop persistence cache + Forever Box JSONL)
// ============================================================================

function getGrokBotPersistenceDirs(homeDir) {
  const candidates = [
    path.join(homeDir, "Library/Application Support/Grok Bot/sand-client-persistence"),
    path.join(homeDir, ".config/Grok Bot/sand-client-persistence"),
    path.join(homeDir, "AppData/Roaming/Grok Bot/sand-client-persistence"),
  ];
  return candidates.filter((d) => fs.existsSync(d));
}

function getGrokBotTranscriptDirs(homeDir) {
  const candidates = [
    path.join(homeDir, "agent-data/agent-transcripts"),
    path.join(homeDir, "sand-data/agent-transcripts"),
  ];
  if (isHostHome(homeDir) && path.resolve(homeDir) !== "/home/box") {
    candidates.push("/home/box/agent-data/agent-transcripts");
    candidates.push("/home/box/sand-data/agent-transcripts");
  }
  return dedupeRealPaths(candidates.filter((d) => fs.existsSync(d)));
}

function isGrokBotInstalledLocally(homeDir) {
  const dirs = [
    path.join(homeDir, "Library/Application Support/Grok Bot"),
    path.join(homeDir, ".config/Grok Bot"),
    path.join(homeDir, "AppData/Roaming/Grok Bot"),
  ];
  if (dirs.some((d) => fs.existsSync(d))) return true;
  if (isHostHome(homeDir) && process.platform === "darwin") {
    if (fs.existsSync("/Applications/Grok Bot.app") || fs.existsSync(path.join(homeDir, "Applications/Grok Bot.app"))) {
      return true;
    }
  }
  return false;
}

export function discoverGrokBot(homeDir) {
  const persistenceDirs = getGrokBotPersistenceDirs(homeDir);
  const transcriptDirs = getGrokBotTranscriptDirs(homeDir);

  const blobFiles = [];
  for (const dir of persistenceDirs) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (!ent.isFile() || ent.name.startsWith(".")) continue;
      const full = path.join(dir, ent.name);
      if (isForbiddenSecretFile(full)) continue;
      const decoded = decodeBase32Name(ent.name);
      if (decoded && FORBIDDEN_PERSISTENCE_KEY_RE.test(decoded)) continue;
      if (ent.name.endsWith(".blob") || decoded || ent.name.endsWith(".json")) {
        blobFiles.push(full);
      }
    }
  }

  const transcriptFilesRaw = [];
  for (const dir of transcriptDirs) {
    transcriptFilesRaw.push(...walkFiles(dir, (f, n) => n.endsWith(".jsonl"), { maxDepth: 4 }));
  }
  const transcriptFiles = dedupeRealPaths(transcriptFilesRaw);
  const files = [...transcriptFiles, ...blobFiles];
  const paths = [...transcriptDirs, ...(blobFiles.length > 0 ? persistenceDirs : [])];
  const hint =
    files.length === 0 && isGrokBotInstalledLocally(homeDir)
      ? "检测到 Grok Bot 桌面端，但本机无可用近期会话缓存；如需完整记录，可在 Forever Box 云端 VM 执行 --export --tz Asia/Shanghai 导出 .sbw.json 合并。"
      : null;

  return {
    detected: files.length > 0,
    files,
    transcriptFiles,
    blobFiles,
    totalBytes: sumFileSizesBytes(files),
    paths,
    hint,
  };
}

function collectGrokBotConversationsFromSlice(node, outList, visited = new Set(), depth = 0) {
  if (!node || typeof node !== "object" || depth > 8 || visited.has(node)) return;
  visited.add(node);

  if (Array.isArray(node)) {
    const looksLikeMsgArray =
      node.length > 0 &&
      node.some(
        (el) =>
          el &&
          typeof el === "object" &&
          (typeof el.role === "string" || typeof el.type === "string") &&
          (el.content !== undefined || el.text !== undefined || el.message !== undefined || el.tool_calls !== undefined)
      );
    if (looksLikeMsgArray) {
      outList.push({ id: null, messages: node });
      return;
    }
    for (const item of node) {
      collectGrokBotConversationsFromSlice(item, outList, visited, depth + 1);
    }
    return;
  }

  const msgList =
    (Array.isArray(node.messages) && node.messages) ||
    (Array.isArray(node.turns) && node.turns) ||
    (Array.isArray(node.items) && node.items) ||
    (Array.isArray(node.transcript) && node.transcript) ||
    null;

  if (msgList && msgList.length > 0) {
    const convId = node.id || node.agentId || node.agent_id || node.sessionId || node.session_id || node.threadId || null;
    outList.push({ id: convId ? String(convId) : null, messages: msgList });
  }

  for (const [k, v] of Object.entries(node)) {
    if (k === "messages" || k === "turns" || k === "items" || k === "transcript") continue;
    if (v && typeof v === "object") {
      collectGrokBotConversationsFromSlice(v, outList, visited, depth + 1);
    }
  }
}

export async function scanGrokBot(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("grokbot");
  const disc = discoverGrokBot(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  const projectHash = GROKBOT_PROJECT_HASH;
  result.projectLabels[projectHash] = GROKBOT_PROJECT_LABEL;

  const seenSessionIds = new Set();

  function createSessionAccumulator(sessionId, isSubagent = false) {
    return {
      sessionId,
      isSubagent,
      seenCalls: new Set(),
      startedAt: Infinity,
      endedAt: 0,
      userTurns: 0,
      assistantTurns: 0,
      toolCalls: 0,
      consecutiveTools: 0,
      maxConsecutiveTools: 0,
      hasTokenData: false,
      models: {},
    };
  }

  function consumeGrokRecord(acc, obj, fallbackTs = null) {
    if (!obj || typeof obj !== "object") return;
    if (isHiddenWakeRecord(obj)) return;
    if (obj.type === "compaction_checkpoint" || obj.type === "compaction" || obj.type === "session_header") return;

    const msg = obj.message && typeof obj.message === "object" ? obj.message : obj;
    const ts =
      parseTimestampMs(
        obj.timestamp ?? obj.ts ?? obj.createdAt ?? obj.created_at ?? obj.time ?? msg.timestamp ?? msg.createdAt ?? msg.created_at
      ) || fallbackTs;
    if (!ts || !isTimestampInYear(ts, year)) return;

    const rawType = String(obj.type || obj.kind || "").toLowerCase();
    const rawRole = String(msg.role || obj.role || msg.author || obj.sender || "").toLowerCase();
    const model = normalizeModelName(obj.model || msg.model);

    // Direct send_message primitive (counts as assistant reply, NOT a tool call)
    if (
      SEND_MESSAGE_TOOL_RE.test(rawType) ||
      ((rawType === "tool_use" || rawType === "tool_call" || rawType === "function_call") &&
        SEND_MESSAGE_TOOL_RE.test(String(obj.name || obj.tool || "")))
    ) {
      acc.assistantTurns += 1;
      if (ts < acc.startedAt) acc.startedAt = ts;
      if (ts > acc.endedAt) acc.endedAt = ts;
      result.events.push({ ts, harness: "grokbot", role: "assistant", sessionId: acc.sessionId, projectHash });
      const replyText = extractSendMessageText(obj.input ?? obj.arguments ?? obj.args ?? obj.text ?? obj.content);
      if (replyText) addAssistantEmDashes(result.quirks, replyText);
      if (model !== "unknown") acc.models[model] = (acc.models[model] || 0) + 1;
      return;
    }

    // Standalone non-send_message tool call event
    if (rawType === "tool_use" || rawType === "tool_call" || rawType === "function_call") {
      if (!firstToolCall(acc.seenCalls, obj)) return;
      const tName = qualifiedToolName(obj.name || obj.tool, obj.namespace);
      acc.toolCalls += 1;
      acc.consecutiveTools += 1;
      if (acc.consecutiveTools > acc.maxConsecutiveTools) acc.maxConsecutiveTools = acc.consecutiveTools;
      result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
      return;
    }

    if (rawRole === "user" || rawRole === "human") {
      if (acc.isSubagent) return;
      const text = extractTextFromContent(msg.content ?? msg.text ?? obj.text);
      if (!text.trim()) return;
      acc.userTurns += 1;
      acc.consecutiveTools = 0;
      if (ts < acc.startedAt) acc.startedAt = ts;
      if (ts > acc.endedAt) acc.endedAt = ts;
      result.events.push({ ts, harness: "grokbot", role: "user", sessionId: acc.sessionId, projectHash });
      addMood(result.mood, text, { countMoodAndTopics, quirks: result.quirks, ts });
      return;
    }

    if (rawRole === "assistant" || rawRole === "agent" || rawRole === "model" || rawRole === "bot") {
      const calls = extractToolCallsFromMessage(obj, msg, acc.seenCalls);
      let realTools = 0;
      let sendMsgCount = 0;
      for (const tc of calls) {
        if (SEND_MESSAGE_TOOL_RE.test(tc.name)) {
          sendMsgCount += 1;
          const replyText = extractSendMessageText(tc.input);
          if (replyText) addAssistantEmDashes(result.quirks, replyText);
        } else {
          realTools += 1;
          acc.toolCalls += 1;
          const tName = tc.name;
          result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
        }
      }
      if (realTools > 0) {
        acc.consecutiveTools += realTools;
        if (acc.consecutiveTools > acc.maxConsecutiveTools) acc.maxConsecutiveTools = acc.consecutiveTools;
      }

      const aText = extractTextFromContent(msg.content ?? msg.text ?? obj.text);
      if (aText) addAssistantEmDashes(result.quirks, aText);

      // Count as assistant reply turn (at least 1 turn; send_message wraps replies without inflating toolCalls)
      acc.assistantTurns += Math.max(1, sendMsgCount);
      if (ts < acc.startedAt) acc.startedAt = ts;
      if (ts > acc.endedAt) acc.endedAt = ts;
      result.events.push({ ts, harness: "grokbot", role: "assistant", sessionId: acc.sessionId, projectHash });
      if (model !== "unknown") acc.models[model] = (acc.models[model] || 0) + 1;

      const norm = normalizeTokenUsage(obj.usage || msg.usage || obj.metrics?.usage);
      if (norm) {
        acc.hasTokenData = true;
        result.tokenRecords.push({
          harness: "grokbot",
          model,
          date: toLocalDateKey(ts),
          ...norm,
        });
      }
    }
  }

  function finalizeSession(acc) {
    if (acc.userTurns > 0 || acc.assistantTurns > 0) {
      seenSessionIds.add(acc.sessionId);
      result.sessions.push({
        id: acc.sessionId,
        harness: "grokbot",
        projectHash,
        startedAt: acc.startedAt === Infinity ? acc.endedAt : acc.startedAt,
        endedAt: Math.max(acc.endedAt, acc.startedAt === Infinity ? 0 : acc.startedAt),
        userTurns: acc.userTurns,
        assistantTurns: acc.assistantTurns,
        toolCalls: acc.toolCalls,
        maxConsecutiveTools: acc.maxConsecutiveTools,
        models: acc.models,
        hasTokenData: acc.hasTokenData,
      });
    }
  }

  // 1. Scan Forever Box JSONL transcripts first (canonical source)
  for (const file of disc.transcriptFiles) {
    const st = safeStat(file);
    if (isFileOlderThanRange(st, year)) continue;
    const baseName = path.basename(file, ".jsonl");
    const isSubagent = file.split(path.sep).some((seg) => seg.startsWith("sand-subagent-"));
    const sessionId = `grokbot:${baseName}`;
    if (seenSessionIds.has(sessionId)) continue;
    const acc = createSessionAccumulator(sessionId, isSubagent);
    await streamJsonl(file, (obj) => {
      consumeGrokRecord(acc, obj);
    });
    finalizeSession(acc);
  }

  // 2. Scan local desktop sand-client-persistence slices (best-effort recent UI cache)
  for (const file of disc.blobFiles) {
    const st = safeStat(file);
    if (!st || st.size === 0 || st.size > PA_MAX_BLOB_BYTES) continue;
    if (isFileOlderThanRange(st, year)) continue;

    let buf;
    try {
      buf = fs.readFileSync(file);
    } catch {
      continue;
    }
    const slices = extractJsonSlicesFromBuffer(buf);
    const convs = [];
    for (const slice of slices) {
      collectGrokBotConversationsFromSlice(slice, convs);
    }
    const blobBase = path.basename(file, path.extname(file)).slice(0, 24);
    convs.forEach((conv, idx) => {
      const rawId = conv.id || `cache-${blobBase}-${idx}`;
      const sessionId = `grokbot:${rawId}`;
      if (seenSessionIds.has(sessionId)) return;
      const acc = createSessionAccumulator(sessionId, false);
      for (const m of conv.messages) {
        consumeGrokRecord(acc, m, st.mtimeMs);
      }
      finalizeSession(acc);
    });
  }

  return result;
}

// ============================================================================
// 2. Meta Muse (Cloud PA Beta — Muse Secure VM ~/agents/<id>/sessions/*.jsonl)
// ============================================================================

function isMuseMacAppInstalled(homeDir) {
  if (!isHostHome(homeDir) || process.platform !== "darwin") return false;
  const candidates = [
    "/Applications/Meta Muse.app",
    "/Applications/Muse.app",
    path.join(homeDir, "Applications/Meta Muse.app"),
    path.join(homeDir, "Applications/Muse.app"),
    path.join(homeDir, "Library/Application Support/Meta Muse"),
    path.join(homeDir, "Library/Application Support/Muse"),
  ];
  return candidates.some((p) => fs.existsSync(p));
}

export function discoverMuse(homeDir) {
  const root = path.join(homeDir, "agents");
  const files = fs.existsSync(root)
    ? walkFiles(
        root,
        (fullPath, name) => name.endsWith(".jsonl") && fullPath.split(path.sep).includes("sessions"),
        { maxDepth: 4 }
      )
    : [];
  const hint =
    files.length === 0 && isMuseMacAppInstalled(homeDir)
      ? "检测到本机装有 Meta Muse，但对话日志存于云端 Muse VM；可在 Muse VM 内运行 --export --tz Asia/Shanghai 导出 .sbw.json 后回传本机 --merge 合并。"
      : null;
  return {
    detected: files.length > 0,
    files: dedupeRealPaths(files),
    totalBytes: sumFileSizesBytes(files),
    paths: files.length > 0 ? [root] : [],
    hint,
  };
}

function loadMuseSessionIndex(agentDir) {
  const map = new Map();
  const candidates = [path.join(agentDir, "sessions.json"), path.join(agentDir, "sessions", "sessions.json")];
  for (const p of candidates) {
    if (!fs.existsSync(p) || isForbiddenSecretFile(p)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.sessions) ? parsed.sessions : [];
      for (const s of list) {
        const id = s?.id || s?.session_id || s?.sessionId;
        if (id) map.set(String(id), s);
      }
    } catch {
      // ignore malformed index
    }
  }
  return map;
}

export async function scanMuse(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("muse");
  const disc = discoverMuse(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  const projectHash = MUSE_PROJECT_HASH;
  result.projectLabels[projectHash] = MUSE_PROJECT_LABEL;

  const indexCache = new Map();
  const seenSessions = new Set();

  for (const file of disc.files) {
    const st = safeStat(file);
    if (isFileOlderThanRange(st, year)) continue;

    const sessionsDir = path.dirname(file);
    const agentDir = path.dirname(sessionsDir);
    if (!indexCache.has(agentDir)) {
      indexCache.set(agentDir, loadMuseSessionIndex(agentDir));
    }
    const idxMap = indexCache.get(agentDir);

    let rawSessionId = path.basename(file, ".jsonl");
    let sessionModel = "unknown";
    const metaEntry = idxMap.get(rawSessionId);
    if (metaEntry?.model) sessionModel = normalizeModelName(metaEntry.model);

    let startedAt = Infinity;
    let endedAt = 0;
    let userTurns = 0;
    let assistantTurns = 0;
    let toolCalls = 0;
    let consecutiveTools = 0;
    let maxConsecutiveTools = 0;
    let hasTokenData = false;
    const models = {};
    const pendingEvents = [];
    const seenCalls = new Set();

    await streamJsonl(file, (obj) => {
      if (!obj || typeof obj !== "object") return;
      const recType = String(obj.type || obj.kind || "").toLowerCase();

      // 1. Session header metadata
      if (recType === "session_header" || recType === "header") {
        const hid = obj.session_id || obj.sessionId || obj.id;
        if (hid) rawSessionId = String(hid);
        const hm = normalizeModelName(obj.model || obj.default_model);
        if (hm !== "unknown") sessionModel = hm;
        return;
      }

      // 2. Skip compaction_checkpoint to prevent double-counting compressed summaries
      if (recType === "compaction_checkpoint" || recType === "compaction" || recType === "checkpoint") {
        return;
      }

      // 3. Unwrap item payload (accept standard Muse `type: "item"` and plain message objects)
      const item = recType === "item" && obj.item && typeof obj.item === "object"
        ? obj.item
        : obj.payload && typeof obj.payload === "object"
          ? obj.payload
          : obj;
      if (recType && recType !== "item" && recType !== "message" && recType !== "turn") {
        return;
      }

      const ts = parseTimestampMs(
        obj.timestamp ?? item.timestamp ?? obj.created_at ?? item.created_at ?? obj.ts ?? item.ts ?? obj.createdAt ?? item.createdAt
      );
      if (!ts || !isTimestampInYear(ts, year)) return;

      const model = normalizeModelName(item.model || obj.model || sessionModel);
      const usage = normalizeTokenUsage(item.usage || obj.usage || item.metrics?.usage || obj.metrics?.usage);

      // 4. 2-line anti-pollution filter for machine background jobs (cron / self_improvement)
      const src = obj.source ?? item.source ?? obj.metadata?.source ?? item.metadata?.source ?? "";
      const isBgTask =
        obj.background === true ||
        item.background === true ||
        (typeof src === "string" && MUSE_BG_SOURCE_RE.test(src.trim()));
      if (isBgTask) {
        if (usage) {
          hasTokenData = true;
          result.tokenRecords.push({ harness: "muse", model, date: toLocalDateKey(ts), ...usage });
        }
        return;
      }

      const role = String(item.role || obj.role || item.author || item.sender || "").toLowerCase();
      const itemType = String(item.type || item.kind || "").toLowerCase();

      if (role === "user" || role === "human") {
        const text = extractTextFromContent(item.content ?? item.text ?? item.message);
        if (!text.trim()) return;
        userTurns += 1;
        consecutiveTools = 0;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        pendingEvents.push({ ts, harness: "muse", role: "user", projectHash });
        addMood(result.mood, text, { countMoodAndTopics, quirks: result.quirks, ts });
        return;
      }

      if (role === "assistant" || role === "agent" || role === "model") {
        assistantTurns += 1;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        pendingEvents.push({ ts, harness: "muse", role: "assistant", projectHash });
        if (model !== "unknown") models[model] = (models[model] || 0) + 1;

        const aText = extractTextFromContent(item.content ?? item.text ?? item.message);
        if (aText) addAssistantEmDashes(result.quirks, aText);

        const calls = extractToolCallsFromMessage(obj, item, seenCalls);
        let chunkTools = 0;
        for (const tc of calls) {
          chunkTools += 1;
          toolCalls += 1;
          const tName = tc.name;
          result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
        }
        if (chunkTools > 0) {
          consecutiveTools += chunkTools;
          if (consecutiveTools > maxConsecutiveTools) maxConsecutiveTools = consecutiveTools;
        }
        if (usage) {
          hasTokenData = true;
          result.tokenRecords.push({ harness: "muse", model, date: toLocalDateKey(ts), ...usage });
        }
        return;
      }

      if (itemType === "tool_use" || itemType === "tool_call" || itemType === "function_call") {
        if (!firstToolCall(seenCalls, item)) return;
        const tName = qualifiedToolName(item.name || item.tool, item.namespace);
        toolCalls += 1;
        consecutiveTools += 1;
        if (consecutiveTools > maxConsecutiveTools) maxConsecutiveTools = consecutiveTools;
        result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
      }
    });

    const sid = `muse:${rawSessionId}`;
    if (seenSessions.has(sid)) continue;
    if (userTurns > 0 || assistantTurns > 0) {
      seenSessions.add(sid);
      for (const ev of pendingEvents) {
        result.events.push({ ...ev, sessionId: sid });
      }
      result.sessions.push({
        id: sid,
        harness: "muse",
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
