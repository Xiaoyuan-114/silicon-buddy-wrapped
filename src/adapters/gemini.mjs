import fs from "node:fs";
import readline from "node:readline";
import { explicitSkillName, qualifiedToolName } from "../tool-evidence.mjs";
import path from "node:path";
import { createEmptyAdapterResult } from "../schema.mjs";
import { countMoodAndTopics, hashProjectKey, normalizeModelName } from "../redact.mjs";
import {
  addMood,
  recordSkillUse,
  isFileOlderThanRange,
  isTimestampInYear,
  parseTimestampMs,
  safeStat,
  sumFileSizesBytes,
  toLocalDateKey,
  walkFiles,
} from "./utils.mjs";

export function discoverGeminiCli(homeDir) {
  const tmpDir = path.join(homeDir, ".gemini", "tmp");
  if (!fs.existsSync(tmpDir)) return { detected: false, files: [], totalBytes: 0, paths: [] };

  const files = walkFiles(
    tmpDir,
    (full, name) => full.includes(`${path.sep}chats${path.sep}`) && /\.jsonl?$/i.test(name)
  );
  return {
    detected: files.length > 0,
    files,
    totalBytes: sumFileSizesBytes(files),
    paths: [tmpDir],
  };
}

// Gemini's journal is a sequence of edits, not a stream of new turns.
// Replay before filtering by date so a later rewind can remove an earlier turn.
async function readChat(file, warn) {
  if (!file.endsWith(".jsonl")) return JSON.parse(await fs.promises.readFile(file, "utf8"));
  const rows = new Map();
  const meta = {};
  const add = m => {
    if (typeof m?.id === "string" && m.id && typeof m.type === "string") rows.set(m.id, m);
  };
  const input = fs.createReadStream(file, "utf8");
  const lines = readline.createInterface({ input, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      if (!line.trim()) continue;
      let r;
      try { r = JSON.parse(line); } catch { warn(); continue; }
      if (!r || typeof r !== "object") continue;
      if (typeof r.$rewindTo === "string") {
        if (!rows.has(r.$rewindTo)) rows.clear();
        else {
          let cut = false;
          for (const key of rows.keys()) {
            if (key === r.$rewindTo) cut = true;
            if (cut) rows.delete(key);
          }
        }
      } else if (r.$patch) {
        const patch = r.$patch;
        for (const edit of [patch, ...(Array.isArray(patch.updates) ? patch.updates : [])]) {
          // Tool result patches don't create calls or change their names.
          if (rows.has(edit?.id) && edit.content !== undefined) rows.get(edit.id).content = edit.content;
        }
        if (Array.isArray(patch.removeIds)) for (const key of patch.removeIds) rows.delete(key);
        if (Array.isArray(patch.orderIds)) {
          for (const key of patch.orderIds) {
            const value = rows.get(key);
            if (value) { rows.delete(key); rows.set(key, value); }
          }
        }
      } else if (r.id && r.type) add(r);
      else {
        const update = r.$set || r;
        if (Array.isArray(update.messages)) {
          if (r.$set) rows.clear();
          update.messages.forEach(add);
        }
        for (const key of ["sessionId", "projectHash", "startTime", "lastUpdated", "model"]) {
          if (typeof update[key] === "string") meta[key] = update[key];
        }
      }
    }
  } finally { lines.close(); input.destroy(); }
  return { ...meta, messages: [...rows.values()] };
}

// Gemini also uses type=user for startup context and function results. Native
// parts carry a bare text field, unlike the typed text blocks in other clients.
function geminiPrompt(message) {
  const raw = message.content;
  const parts = Array.isArray(raw) ? raw : [raw];
  const text = parts.map(p => typeof p === "string" ? p : typeof p?.text === "string" ? p.text : "")
    .filter(Boolean).join("\n").trim();
  if (/^<session_context>[\s\S]*<\/session_context>$/i.test(text)) return null;
  if (!text && !parts.some(p => p?.inlineData || p?.fileData)) return null;
  return text;
}

export async function scanGeminiCli(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("gemini");
  const disc = discoverGeminiCli(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  const seen = new Set();
  const warn = () => {
    if (!result.warnings.length) result.warnings.push("Gemini CLI 部分会话记录损坏或格式不兼容，统计可能不完整。");
  };
  // A migrated journal supersedes the legacy snapshot, even after a full rewind.
  const files = disc.files.map(file => ({ file, st: safeStat(file) }))
    .sort((a, b) => Number(b.file.endsWith(".jsonl")) - Number(a.file.endsWith(".jsonl")) ||
      (b.st?.mtimeMs || 0) - (a.st?.mtimeMs || 0));
  for (const { file, st } of files) {
    if (isFileOlderThanRange(st, year)) continue;

    let data;
    try {
      data = await readChat(file, warn);
      if (!data || !Array.isArray(data.messages)) { warn(); continue; }
    } catch {
      warn();
      continue;
    }

    const sessionId = typeof data.sessionId === "string" && data.sessionId || path.parse(file).name;
    if (seen.has(sessionId)) continue;
    seen.add(sessionId);
    const seenCalls = new Set();
    const projectHash = data.projectHash ? String(data.projectHash).slice(0, 10) : hashProjectKey(path.dirname(path.dirname(file)), result.projectLabels);
    const messages = Array.isArray(data.messages) ? data.messages : [];
    if (messages.length === 0) continue;

    let startedAt = Infinity;
    let endedAt = 0;
    let userTurns = 0;
    let assistantTurns = 0;
    let toolCalls = 0;
    let consecutiveTools = 0;
    let maxConsecutiveTools = 0;
    let hasTokenData = false;
    const models = {};

    for (const m of messages) {
      if (!m || typeof m !== "object") continue;
      const ts = parseTimestampMs(m.timestamp || data.startTime || data.lastUpdated);
      if (!ts || !isTimestampInYear(ts, year)) continue;

      if (m.type === "user" || m.role === "user") {
        const text = geminiPrompt(m);
        if (text == null) continue;
        userTurns += 1;
        consecutiveTools = 0;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        result.events.push({ ts, harness: "gemini", role: "user", sessionId: `gemini:${sessionId}`, projectHash });
        addMood(result.mood, text, { countMoodAndTopics, quirks: result.quirks, ts });
      } else if (m.type === "gemini" || m.role === "model" || m.role === "assistant") {
        assistantTurns += 1;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        const model = normalizeModelName(m.model || data.model || "gemini");
        if (model !== "unknown") models[model] = (models[model] || 0) + 1;
        result.events.push({ ts, harness: "gemini", role: "assistant", sessionId: `gemini:${sessionId}`, projectHash });

        if (Array.isArray(m.toolCalls) && m.toolCalls.length > 0) {
          for (const tc of m.toolCalls) {
            if (!tc || (tc.id && seenCalls.has(tc.id))) continue;
            if (tc.id) seenCalls.add(tc.id);
            toolCalls++;
            maxConsecutiveTools = Math.max(maxConsecutiveTools, ++consecutiveTools);
            const tName = qualifiedToolName(tc.name, tc.namespace);
            result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
            if (tName === "activate_skill") {
              recordSkillUse(result.skillUsage, explicitSkillName(tc.args, tc));
            }
          }
        }

        const t = m.tokens || m.usageMetadata;
        if (t && typeof t === "object") {
          const rawIn = Number(t.input || t.promptTokenCount || 0);
          const cached = Number(t.cached || t.cachedContentTokenCount || 0);
          const out = Number(t.output || t.candidatesTokenCount || 0);
          const thoughts = Number(t.thoughts || t.thoughtsTokenCount || 0);
          const nonCachedIn = Math.max(0, rawIn - cached);
          if (nonCachedIn + cached + out + thoughts > 0) {
            hasTokenData = true;
            result.tokenRecords.push({
              harness: "gemini",
              model,
              date: toLocalDateKey(ts),
              inputTokens: nonCachedIn,
              cacheWriteTokens: 0,
              cacheReadTokens: cached,
              outputTokens: out + thoughts,
              reasoningTokens: thoughts,
            });
          }
        }
      }
    }

    if (userTurns > 0 || assistantTurns > 0) {
      result.sessions.push({
        id: `gemini:${sessionId}`,
        harness: "gemini",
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
