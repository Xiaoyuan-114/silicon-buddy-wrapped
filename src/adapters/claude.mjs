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
  parseTimestampMs,
  recordSkillUse,
  safeStat,
  streamJsonl,
  STOP_JSONL,
  sumFileSizesBytes,
  toLocalDateKey,
  walkFiles,
} from "./utils.mjs";

const CLAUDE_BUILTIN_SLASH = new Set([
  "model", "clear", "exit", "quit", "help", "status", "compact", "login", "logout",
  "cost", "config", "mcp", "doctor", "memory", "permissions", "resume", "rewind",
  "usage", "stats", "vim", "bug", "init", "plugin", "plugins", "agents", "hooks",
  "context", "rename", "export", "copy", "add-dir", "ide", "terminal-setup",
]);

/**
 * Shared adapter factory for Claude-Code-format JSONL transcripts:
 * Claude Code (~/.claude), Qoder (~/.qoder), Qoder CN (~/.qoder-cn),
 * and 千问办公 / QoderWork CN (~/.qwenworkcn + ~/.qoderworkcn).
 * Cross-file deduplication by sessionId, user uuid, tool_use id, and message id
 * cleanly handles migrated/resumed copies without double counting.
 */
function createClaudeFamilyAdapter({ id, rootNames, includeHistory = false, includeStatsCache = false }) {
  function discover(homeDir) {
    const roots = rootNames.map((r) => path.join(homeDir, r)).filter((p) => fs.existsSync(p));
    if (roots.length === 0) {
      return {
        detected: false,
        files: [],
        projectFiles: [],
        historyFile: null,
        statsCacheFile: null,
        totalBytes: 0,
        paths: [],
      };
    }

    const projectFiles = [];
    for (const root of roots) {
      projectFiles.push(...walkFiles(path.join(root, "projects"), (f, n) => n.endsWith(".jsonl")));
    }

    const primaryRoot = roots[0];
    const historyFile = includeHistory ? path.join(primaryRoot, "history.jsonl") : null;
    const statsCacheFile = includeStatsCache ? path.join(primaryRoot, "stats-cache.json") : null;

    const files = [...projectFiles];
    const hasHistory = historyFile && fs.existsSync(historyFile);
    const hasStatsCache = statsCacheFile && fs.existsSync(statsCacheFile);
    if (hasHistory) files.push(historyFile);
    if (hasStatsCache) files.push(statsCacheFile);

    return {
      detected: files.length > 0,
      files,
      projectFiles,
      historyFile: hasHistory ? historyFile : null,
      statsCacheFile: hasStatsCache ? statsCacheFile : null,
      totalBytes: sumFileSizesBytes(files),
      paths: roots,
    };
  }

  async function scan(homeDir, { year = 2026, orca, orcaOnly = false } = {}) {
    const result = createEmptyAdapterResult(id);
    const disc = discover(homeDir);
    if (!disc.detected) return result;

    result.detected = true;
    result.discoveredPaths = disc.paths;

    const installedSet = new Set();
    for (const root of disc.paths) {
      for (const sk of listInstalledSkillsDir(path.join(root, "skills"))) installedSet.add(sk);
    }
    result.installedSkills = [...installedSet];

    // Cross-file deduplication maps (important for resumed sessions and QwenWork migration copies)
    const orcaSessions = new Set();
    // Learn the entrypoint from transcript headers before consuming mirrored
    // copies. The first few rows can be bookkeeping without any entrypoint.
    if (id === "claude") {
      for (const file of disc.projectFiles) {
        if (isFileOlderThanRange(safeStat(file), year)) continue;
        await streamJsonl(file, (obj) => {
          if (obj.entrypoint === "orca") orcaSessions.add(obj.sessionId || path.basename(file, ".jsonl"));
          if (obj.entrypoint || obj.type === "user" || obj.type === "assistant") return STOP_JSONL;
        });
      }
    }
    const seenUsageByMessageId = new Map();
    const seenUserPromptUuids = new Set();
    const seenToolUseIds = new Set();
    const sessionMap = new Map();
    const coveredTimestampsFromProjects = new Set();
    const projectSessionTimestamps = [];
    const seenAssistantMsgIds = new Set();

    for (const file of disc.projectFiles) {
      const st = safeStat(file);
      if (isFileOlderThanRange(st, year)) continue;

      const fallbackSid = path.basename(file, ".jsonl");
      const relFolder = path.basename(path.dirname(file));

      const entrypoints = new Map();

      function getOrCreateSession(sid, cwd, target) {
        const key = target === orca ? `orca:claude:${sid}` : `${id}:${sid}`;
        let sess = sessionMap.get(key);
        if (!sess) {
          const fallbackProjectHash = hashProjectKey(relFolder, target.projectLabels);
          sess = {
            id: key,
            harness: target.harness,
            projectHash: cwd ? hashProjectKey(cwd, target.projectLabels) || fallbackProjectHash : fallbackProjectHash,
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
          sessionMap.set(key, sess);
        } else if (cwd) {
          sess.projectHash = hashProjectKey(cwd, target.projectLabels) || sess.projectHash;
        }
        return sess;
      }

      await streamJsonl(file, (obj) => {
        const sid = obj.sessionId && typeof obj.sessionId === "string" ? obj.sessionId : fallbackSid;
        if (id === "claude" && obj.entrypoint) {
          entrypoints.set(sid, obj.entrypoint);
          if (obj.entrypoint === "orca") orcaSessions.add(sid);
        }
        const isOrca = entrypoints.has(sid) ? entrypoints.get(sid) === "orca" : orcaSessions.has(sid);
        const target = isOrca ? orca : result;
        if (!target || (orcaOnly && target !== orca)) return;
        const ts = parseTimestampMs(obj.timestamp);
        if (!ts || !isTimestampInYear(ts, year)) return;

        const cwd = typeof obj.cwd === "string" ? obj.cwd : null;

        if (obj.type === "user" && obj.message?.role === "user") {
          if (obj.isSidechain === true || obj.isMeta === true || obj.isCompactSummary === true) return;
          const content = obj.message.content;
          const isToolResultOnly =
            Array.isArray(content) &&
            content.length > 0 &&
            content.every((b) => b && typeof b === "object" && b.type === "tool_result");
          if (isToolResultOnly) return;

          if (obj.uuid) {
            const uKey = `${sid}:${obj.uuid}`;
            if (seenUserPromptUuids.has(uKey)) return;
            seenUserPromptUuids.add(uKey);
          }

          const sess = getOrCreateSession(sid, cwd, target);
          sess.userTurns += 1;
          sess._consecutiveTools = 0;
          if (ts < sess.startedAt) sess.startedAt = ts;
          if (ts > sess.endedAt) sess.endedAt = ts;
          if (target === result) {
            projectSessionTimestamps.push(ts);
            coveredTimestampsFromProjects.add(Math.floor(ts / 60000));
          }
          target.events.push({
            ts,
            harness: target.harness,
            role: "user",
            sessionId: sess.id,
            projectHash: sess.projectHash,
          });
          const text = extractTextFromContent(content);
          addMood(target.mood, text, { countMoodAndTopics, quirks: target.quirks, ts });
          if (typeof content === "string") {
            const cm = content.match(/<command-name>\/?([^<\s]+)<\/command-name>/);
            if (cm && !CLAUDE_BUILTIN_SLASH.has(cm[1].toLowerCase())) {
              recordSkillUse(target.skillUsage, cm[1]);
            }
          }
        } else if (obj.type === "assistant" && obj.message?.role === "assistant") {
          const sess = getOrCreateSession(sid, cwd, target);
          if (ts < sess.startedAt) sess.startedAt = ts;
          if (ts > sess.endedAt) sess.endedAt = ts;

          const msg = obj.message;
          const model = normalizeModelName(msg.model || obj.requestedModel);
          const msgKey = msg.id || obj.requestId || `${sid}:${ts}:${obj.uuid || ""}`;

          if (!seenAssistantMsgIds.has(msgKey)) {
            seenAssistantMsgIds.add(msgKey);
            sess.assistantTurns += 1;
            if (model !== "unknown") {
              sess.models[model] = (sess.models[model] || 0) + 1;
            }
            target.events.push({
              ts,
              harness: target.harness,
              role: "assistant",
              sessionId: sess.id,
              projectHash: sess.projectHash,
            });
          }

          // Count tool_use blocks & assistant em-dashes in content
          if (Array.isArray(msg.content)) {
            let toolsInChunk = 0;
            for (const block of msg.content) {
              if (block && block.type === "text" && typeof block.text === "string") {
                addAssistantEmDashes(target.quirks, block.text);
              } else if (block && block.type === "tool_use") {
                if (block.id) {
                  if (seenToolUseIds.has(block.id)) continue;
                  seenToolUseIds.add(block.id);
                }
                toolsInChunk += 1;
                sess.toolCalls += 1;
                const tName = String(block.name || "tool").slice(0, 80);
                target.toolBreakdown[tName] = (target.toolBreakdown[tName] || 0) + 1;
                if (tName === "Skill" && block.input?.skill) {
                  recordSkillUse(target.skillUsage, block.input.skill);
                } else if (block.input) {
                  const pathArg = block.input.file_path || block.input.path || block.input.command || "";
                  for (const sk of extractSkillFromPathText(String(pathArg))) {
                    recordSkillUse(target.skillUsage, sk);
                  }
                }
              }
            }
            if (toolsInChunk > 0) {
              sess._consecutiveTools += toolsInChunk;
              if (sess._consecutiveTools > sess.maxConsecutiveTools) {
                sess.maxConsecutiveTools = sess._consecutiveTools;
              }
            }
          }

          // Track deduplicated token usage (skip synthetic placeholders; take max output_tokens for same message id)
          if (msg.model !== "<synthetic>" && msg.usage && typeof msg.usage === "object") {
            const u = msg.usage;
            const inputTokens = Number(u.input_tokens || 0);
            const cacheWriteTokens = Number(u.cache_creation_input_tokens || 0);
            const cacheReadTokens = Number(u.cache_read_input_tokens || 0);
            const outputTokens = Number(u.output_tokens || 0);
            const reasoningTokens = Number(u.output_tokens_details?.thinking_tokens || 0);

            if (inputTokens + cacheWriteTokens + cacheReadTokens + outputTokens > 0) {
              sess.hasTokenData = true;
              const prev = seenUsageByMessageId.get(msgKey);
              if (!prev || outputTokens >= prev.outputTokens) {
                seenUsageByMessageId.set(msgKey, {
                  harness: target.harness,
                  model,
                  date: toLocalDateKey(ts),
                  inputTokens,
                  cacheWriteTokens,
                  cacheReadTokens,
                  outputTokens,
                  reasoningTokens,
                });
              }
            }
          }
        }
      });
    }

    for (const sess of sessionMap.values()) {
      delete sess._consecutiveTools;
      if (sess.userTurns > 0 || sess.assistantTurns > 0) {
        sess.startedAt = sess.startedAt === Infinity ? sess.endedAt : sess.startedAt;
        sess.endedAt = Math.max(sess.endedAt, sess.startedAt);
        (sess.harness === "orca" ? orca : result).sessions.push(sess);
      }
    }

    for (const rec of seenUsageByMessageId.values()) {
      (rec.harness === "orca" ? orca : result).tokenRecords.push(rec);
    }

    if (orcaOnly) return result;

    // Backfill earlier months from ~/.claude/history.jsonl (unaffected by 30-day cleanupPeriodDays!)
    let backfilledCount = 0;
    const earliestProjectTs = projectSessionTimestamps.length
      ? Math.min(...projectSessionTimestamps)
      : Infinity;
    let earliestHistoryTs = Infinity;

    if (disc.historyFile) {
      const historyBuckets = new Map();
      await streamJsonl(disc.historyFile, (obj) => {
        const ts = parseTimestampMs(obj.timestamp);
        if (!ts || !isTimestampInYear(ts, year)) return;
        if (ts < earliestHistoryTs) earliestHistoryTs = ts;

        if (orcaSessions.has(obj.sessionId)) return;
        const minuteBucket = Math.floor(ts / 60000);
        if (coveredTimestampsFromProjects.has(minuteBucket)) return;

        backfilledCount += 1;
        const pHash = hashProjectKey(obj.project, result.projectLabels);
        const dayKey = toLocalDateKey(ts);
        const bucketKey = `${dayKey}:${pHash || "none"}`;
        let bucket = historyBuckets.get(bucketKey);
        if (!bucket) {
          bucket = {
            id: `${id}-history:${bucketKey}`,
            harness: id,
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
          historyBuckets.set(bucketKey, bucket);
        }
        bucket.userTurns += 1;
        if (ts < bucket.startedAt) bucket.startedAt = ts;
        if (ts > bucket.endedAt) bucket.endedAt = ts;

        result.events.push({
          ts,
          harness: id,
          role: "user",
          sessionId: bucket.id,
          projectHash: pHash,
        });

        if (typeof obj.display === "string") {
          addMood(result.mood, obj.display, { countMoodAndTopics, quirks: result.quirks, ts });
        }
      });

      for (const b of historyBuckets.values()) {
        result.sessions.push(b);
      }
    }

    if (
      includeHistory &&
      earliestHistoryTs < Infinity &&
      earliestProjectTs < Infinity &&
      earliestProjectTs - earliestHistoryTs > 15 * 86400 * 1000
    ) {
      result.warnings.push(
        `Claude Code 默认每 30 天清理旧会话明细：活跃/熬夜记录已通过 history.jsonl 回溯至 ${toLocalDateKey(earliestHistoryTs)}，Token 明细覆盖自 ${toLocalDateKey(earliestProjectTs)} 起。`
      );
    } else if (includeHistory && backfilledCount > 0 && earliestProjectTs === Infinity) {
      result.warnings.push(
        `Claude Code 本地详细会话已被清理，当前活跃记录通过 history.jsonl 回溯（共 ${backfilledCount} 条），不含逐条 Token 明细。`
      );
    }

    if (!orcaSessions.size && result.tokenRecords.length === 0 && disc.statsCacheFile) {
      try {
        const sc = JSON.parse(fs.readFileSync(disc.statsCacheFile, "utf8"));
        const lastDate = sc.lastComputedDate || `${year}-01-01`;
        const inRange =
          year === "all" ||
          (typeof year === "object"
            ? isTimestampInYear(Date.parse(lastDate), year)
            : String(lastDate).startsWith(String(year)));
        if (inRange) {
          const usage = sc.modelUsage || {};
          for (const [modelName, u] of Object.entries(usage)) {
            const inputTokens = Number(u.inputTokens || 0);
            const outputTokens = Number(u.outputTokens || 0);
            const cacheReadTokens = Number(u.cacheReadInputTokens || 0);
            const cacheWriteTokens = Number(u.cacheCreationInputTokens || 0);
            if (inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens > 0) {
              result.tokenRecords.push({
                harness: id,
                model: normalizeModelName(modelName),
                date: "",
                cumulativeFallback: true,
                inputTokens,
                cacheWriteTokens,
                cacheReadTokens,
                outputTokens,
              });
            }
          }
        }
      } catch {
        // Ignore malformed stats-cache
      }
    }

    return result;
  }

  return { discover, scan };
}

const claudeAdapter = createClaudeFamilyAdapter({
  id: "claude",
  rootNames: [".claude"],
  includeHistory: true,
  includeStatsCache: true,
});

const qoderAdapter = createClaudeFamilyAdapter({
  id: "qoder",
  rootNames: [".qoder"],
});

const qoderCnAdapter = createClaudeFamilyAdapter({
  id: "qodercn",
  rootNames: [".qoder-cn"],
});

// 千问办公 migrated from QoderWork CN and kept the old folder; ids overlap & deduplicate cleanly.
const qwenWorkAdapter = createClaudeFamilyAdapter({
  id: "qwenwork",
  rootNames: [".qwenworkcn", ".qoderworkcn"],
});

export const discoverClaude = claudeAdapter.discover;
export const scanClaude = claudeAdapter.scan;
export const discoverQoder = qoderAdapter.discover;
export const scanQoder = qoderAdapter.scan;
export const discoverQoderCN = qoderCnAdapter.discover;
export const scanQoderCN = qoderCnAdapter.scan;
export const discoverQwenWork = qwenWorkAdapter.discover;
export const scanQwenWork = qwenWorkAdapter.scan;
