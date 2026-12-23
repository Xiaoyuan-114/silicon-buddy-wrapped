import { qualifiedToolName } from "../tool-evidence.mjs";
import fs from "node:fs";
import path from "node:path";
import { createEmptyAdapterResult } from "../schema.mjs";
import { countMoodAndTopics, hashProjectKey } from "../redact.mjs";
import {
  addAssistantEmDashes,
  addMood,
  isFileOlderThanRange,
  isTimestampInYear,
  listInstalledSkillsDir,
  openSqliteReadOnly,
  parseTimestampMs,
  safeStat,
  streamJsonl,
  sumFileSizesBytes,
  uriToLocalPath,
} from "./utils.mjs";

const ANTIGRAVITY_APP_DIRS = ["antigravity", "antigravity-cli", "antigravity-ide"];

export function discoverAntigravity(homeDir) {
  const geminiRoot = path.join(homeDir, ".gemini");
  return discoverBrains(ANTIGRAVITY_APP_DIRS.map((name) => path.join(geminiRoot, name)));
}

export function discoverBrains(appDirs) {
  const files = [];
  const summaryDbs = [];
  const paths = [];

  for (const appDir of appDirs) {
    const brainDir = path.join(appDir, "brain");
    const summaryDb = path.join(appDir, "conversation_summaries.db");

    if (fs.existsSync(summaryDb)) summaryDbs.push(summaryDb);
    if (!fs.existsSync(brainDir)) continue;

    let foundInDir = false;
    try {
      for (const convId of fs.readdirSync(brainDir)) {
        // Strictly read ONLY plaintext transcript.jsonl; never touch .pb or binary state
        const transcript = path.join(brainDir, convId, ".system_generated", "logs", "transcript.jsonl");
        if (fs.existsSync(transcript)) {
          files.push(transcript);
          foundInDir = true;
        }
      }
    } catch {
      // ignore
    }
    if (foundInDir) paths.push(brainDir);
  }

  const allFiles = [...files, ...summaryDbs];
  return {
    detected: files.length > 0,
    files,
    summaryDbs,
    totalBytes: sumFileSizesBytes(allFiles),
    paths,
  };
}

export async function scanAntigravity(homeDir, { year = 2026, orcaDiscovery } = {}) {
  const result = createEmptyAdapterResult("antigravity");
  const disc = discoverAntigravity(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  const installedSet = new Set(listInstalledSkillsDir(path.join(homeDir, ".gemini", "config", "skills")));
  for (const appName of ANTIGRAVITY_APP_DIRS) {
    for (const sk of listInstalledSkillsDir(path.join(homeDir, ".gemini", appName, "skills"))) {
      installedSet.add(sk);
    }
  }
  result.installedSkills = [...installedSet];

  // A synced copy of a private profile must not show up twice.
  const privateIds = new Set((orcaDiscovery?.files || []).map(conversationId));
  disc.files = disc.files.filter((file) => !privateIds.has(conversationId(file)));
  return scanBrains(disc, result, year);
}

export function conversationId(file) {
  return file.split(path.sep).at(-4);
}

export async function scanBrains(disc, result, year) {
  const harness = result.harness;
  const prefix = harness === "orca" ? "orca:antigravity" : "antigravity";
  // Read conversation_summaries.db (if present, read-only) for workspace project mapping & subagent nesting_depth
  const workspaceByConv = new Map();
  const nestedConvIds = new Set();

  for (const dbPath of disc.summaryDbs) {
    const opened = await openSqliteReadOnly(dbPath);
    if (!opened?.db) continue;
    const { db } = opened;
    try {
      const tables = new Set(
        db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name)
      );
      if (!tables.has("conversation_summaries")) continue;
      const cols = new Set(
        db.prepare("PRAGMA table_info(conversation_summaries)").all().map((c) => c.name)
      );
      if (!cols.has("conversation_id")) continue;
      const select = [
        "conversation_id",
        cols.has("workspace_uris") ? "workspace_uris" : "NULL as workspace_uris",
        cols.has("nesting_depth") ? "nesting_depth" : "0 as nesting_depth",
      ].join(", ");

      const rows = db.prepare(`SELECT ${select} FROM conversation_summaries`).all();
      for (const r of rows) {
        if (!r.conversation_id) continue;
        if (Number(r.nesting_depth || 0) > 0) {
          nestedConvIds.add(String(r.conversation_id));
        }
        if (typeof r.workspace_uris === "string" && r.workspace_uris.trim()) {
          try {
            const uris = JSON.parse(r.workspace_uris);
            if (Array.isArray(uris) && typeof uris[0] === "string") {
              const localPath = uriToLocalPath(uris[0]);
              const pHash = hashProjectKey(localPath, result.projectLabels);
              if (pHash) workspaceByConv.set(String(r.conversation_id), pHash);
            }
          } catch {
            // ignore malformed JSON
          }
        }
      }
    } catch {
      // ignore schema differences
    } finally {
      db.close();
    }
  }

  const seenConvIds = new Set();

  for (const file of disc.files) {
    const st = safeStat(file);
    if (isFileOlderThanRange(st, year)) continue;

    const convId = conversationId(file);
    if (seenConvIds.has(convId)) continue;
    seenConvIds.add(convId);

    if (nestedConvIds.has(convId)) continue;
    const projectHash = workspaceByConv.get(convId) || null;

    let startedAt = Infinity;
    let endedAt = 0;
    let userTurns = 0;
    let assistantTurns = 0;
    const seenCalls = new Set();
    let toolCalls = 0;
    let consecutiveTools = 0;
    let maxConsecutiveTools = 0;

    await streamJsonl(file, (obj) => {
      const ts = parseTimestampMs(obj.created_at || obj.timestamp);
      if (!ts || !isTimestampInYear(ts, year)) return;

      if (obj.type === "USER_INPUT" && obj.source === "USER_EXPLICIT") {
        userTurns += 1;
        consecutiveTools = 0;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        result.events.push({
          ts,
          harness,
          role: "user",
          sessionId: `${prefix}:${convId}`,
          projectHash,
        });
        if (typeof obj.content === "string") {
          addMood(result.mood, obj.content, { countMoodAndTopics, quirks: result.quirks, ts });
        }
      } else if (obj.type === "PLANNER_RESPONSE") {
        assistantTurns += 1;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        result.events.push({
          ts,
          harness,
          role: "assistant",
          sessionId: `${prefix}:${convId}`,
          projectHash,
        });
        if (typeof obj.content === "string") addAssistantEmDashes(result.quirks, obj.content);
        if (Array.isArray(obj.tool_calls) && obj.tool_calls.length > 0) {
          const calls = obj.tool_calls.filter(tc => {
            if (!tc || typeof tc !== "object") return false;
            const id = tc.id || tc.call_id;
            if (!id) return true;
            if (seenCalls.has(id)) return false;
            seenCalls.add(id);
            return true;
          });
          toolCalls += calls.length;
          consecutiveTools += calls.length;
          if (consecutiveTools > maxConsecutiveTools) maxConsecutiveTools = consecutiveTools;
          for (const tc of calls) {
            let tName = qualifiedToolName(tc?.name || tc?.function?.name, tc?.namespace ?? tc?.function?.namespace);
            const rawArgs = tc?.arguments || tc?.args || tc?.function?.arguments || "";
            if (tName === "call_mcp_tool") {
              try {
                const parsedArgs = typeof rawArgs === "string" ? JSON.parse(rawArgs) : rawArgs;
                const srv = parsedArgs?.ServerName || parsedArgs?.serverName || parsedArgs?.server;
                const tn = parsedArgs?.ToolName || parsedArgs?.toolName || parsedArgs?.tool;
                if (typeof srv === "string" && typeof tn === "string") {
                  const server = srv.trim().replace(/^"([^"]+)"$/, "$1");
                  tName = qualifiedToolName(tn, "mcp__" + server);
                }
              } catch {
                // Keep raw name on malformed args
              }
            }
            result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
          }
        }
      }
    });

    if (userTurns > 0 || assistantTurns > 0) {
      result.sessions.push({
        id: `${prefix}:${convId}`,
        harness,
        projectHash,
        startedAt: startedAt === Infinity ? endedAt : startedAt,
        endedAt: Math.max(endedAt, startedAt === Infinity ? 0 : startedAt),
        userTurns,
        assistantTurns,
        toolCalls,
        maxConsecutiveTools,
        models: {},
        hasTokenData: false,
      });
    }
  }

  return result;
}
