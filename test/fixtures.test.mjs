import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
import { discoverAllHarnesses, scanAllHarnesses } from "../src/adapters/index.mjs";
import { resolveTimeRange } from "../src/adapters/utils.mjs";
import { aggregateResults, extractLocalLabels, stripSummaryForDisk } from "../src/aggregate.mjs";
import { buildDemoBundle } from "../src/demo.mjs";
import { formatEvalMarkdown, formatEvalTerminal } from "../src/eval-report.mjs";
import { startLocalServer } from "../src/server.mjs";
import { buildPortableHtml } from "../src/bundle-html.mjs";
import { buildViewModel } from "../src/web/export.js";

function mkTempHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "sbw-test-"));
}

function writeJsonl(filePath, objects) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, objects.map((o) => JSON.stringify(o)).join("\n") + "\n", "utf8");
}

test("All 10 local-first adapters parse accurately with dedup, redaction, and zero credential leakage", async () => {
  const home = mkTempHome();
  try {
    const SECRET_CANARY = "sk-ant-SUPERSECRET-CANARY-99999";
    const PRIVATE_PATH_CANARY = "/Users/secret-corp-proj/internal-payroll";
    const RAW_SENTENCE_CANARY = "这是绝不能出现在summary里的私密句子";

    // 1. Claude Code (streaming dedup + 30-day history.jsonl backfill)
    writeJsonl(path.join(home, ".claude/projects/demo-proj/sess-1.jsonl"), [
      {
        type: "user",
        timestamp: "2026-11-10T18:30:00.000Z", // 02:30 next day in +08:00
        cwd: PRIVATE_PATH_CANARY,
        message: { role: "user", content: `谢谢你帮我修一下 bug，${RAW_SENTENCE_CANARY}` },
      },
      // Duplicate assistant streaming chunk with same message.id — MUST NOT double count
      {
        type: "assistant",
        timestamp: "2026-11-10T18:30:05.000Z",
        cwd: PRIVATE_PATH_CANARY,
        message: {
          id: "msg_dup_1",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [{ type: "tool_use", name: "Bash" }],
          usage: {
            input_tokens: 1000,
            cache_creation_input_tokens: 2000,
            cache_read_input_tokens: 40000,
            output_tokens: 200,
          },
        },
      },
      {
        type: "assistant",
        timestamp: "2026-11-10T18:30:09.000Z",
        cwd: PRIVATE_PATH_CANARY,
        message: {
          id: "msg_dup_1",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [
            { type: "tool_use", name: "Edit" },
            { type: "tool_use", name: "mcp__figma__get_design" },
            { type: "tool_use", name: "Skill", input: { skill: "anthropic-skills:frontend-design" } },
          ],
          usage: {
            input_tokens: 1000,
            cache_creation_input_tokens: 2000,
            cache_read_input_tokens: 40000,
            output_tokens: 500, // Final higher output_tokens wins
          },
        },
      },
    ]);
    fs.mkdirSync(path.join(home, ".claude/skills/frontend-design"), { recursive: true });
    fs.writeFileSync(path.join(home, ".claude/skills/frontend-design/SKILL.md"), "fixture");
    fs.mkdirSync(path.join(home, ".claude/skills/unused-skill"), { recursive: true });
    fs.writeFileSync(path.join(home, ".claude/skills/unused-skill/SKILL.md"), "fixture");
    writeJsonl(path.join(home, ".claude/history.jsonl"), [
      {
        display: "不对，重写这个模块",
        timestamp: Date.parse("2026-06-15T10:00:00.000Z"),
        project: PRIVATE_PATH_CANARY,
      },
    ]);
    // Decoy credential file that must never be touched
    fs.writeFileSync(path.join(home, ".claude/auth.json"), JSON.stringify({ apiKey: SECRET_CANARY }));

    // 2. Codex CLI (monotonic token_count dedup + non-cached input subtraction)
    writeJsonl(path.join(home, ".codex/sessions/2026/10/20/rollout-abc.jsonl"), [
      { type: "session_meta", timestamp: "2026-10-20T08:00:00.000Z", payload: { id: "cx1", cwd: PRIVATE_PATH_CANARY } },
      {
        type: "response_item",
        timestamp: "2026-10-20T08:00:00.500Z",
        // Developer prompt lists available skills — MUST NOT be false-counted as invoked!
        payload: { type: "message", role: "developer", content: [{ type: "input_text", text: "Available: /skills/phantom-unused/SKILL.md" }] },
      },
      { type: "turn_context", timestamp: "2026-10-20T08:00:01.000Z", payload: { model: "gpt-5.4", cwd: PRIVATE_PATH_CANARY } },
      {
        type: "response_item",
        timestamp: "2026-10-20T08:00:02.000Z",
        payload: { type: "message", role: "user", content: [{ type: "input_text", text: "please fix api" }] },
      },
      {
        type: "response_item",
        timestamp: "2026-10-20T08:00:05.000Z",
        payload: { type: "function_call", name: "exec_command", arguments: "{}" },
      },
      {
        type: "event_msg",
        timestamp: "2026-10-20T08:00:06.000Z",
        payload: {
          type: "token_count",
          info: {
            total_token_usage: { input_tokens: 10000, cached_input_tokens: 8000, output_tokens: 600, total_tokens: 10600 },
            last_token_usage: { input_tokens: 10000, cached_input_tokens: 8000, output_tokens: 600, total_tokens: 10600 },
          },
        },
      },
      // Repeated identical total_token_usage heartbeat — must NOT double count
      {
        type: "event_msg",
        timestamp: "2026-10-20T08:00:07.000Z",
        payload: {
          type: "token_count",
          info: {
            total_token_usage: { input_tokens: 10000, cached_input_tokens: 8000, output_tokens: 600, total_tokens: 10600 },
            last_token_usage: { input_tokens: 10000, cached_input_tokens: 8000, output_tokens: 600, total_tokens: 10600 },
          },
        },
      },
    ]);

    // 3. Gemini CLI
    const gemChat = path.join(home, ".gemini/tmp/abc1234567/chats/chat-1.json");
    fs.mkdirSync(path.dirname(gemChat), { recursive: true });
    fs.writeFileSync(
      gemChat,
      JSON.stringify({
        sessionId: "g1",
        projectHash: "abc1234567",
        messages: [
          { type: "user", timestamp: "2026-09-01T09:00:00.000Z", content: "thanks build ui" },
          {
            type: "gemini",
            timestamp: "2026-09-01T09:00:10.000Z",
            model: "gemini-4-pro",
            toolCalls: [{ name: "write_file" }],
            tokens: { input: 3000, cached: 1000, output: 400, thoughts: 100 },
          },
        ],
      })
    );

    // 4. Hermes Agent SQLite
    fs.mkdirSync(path.join(home, ".hermes"), { recursive: true });
    const hdb = new DatabaseSync(path.join(home, ".hermes/state.db"));
    hdb.exec(`
      CREATE TABLE sessions (id TEXT PRIMARY KEY, source TEXT, model TEXT, cwd TEXT, started_at REAL, ended_at REAL, message_count INT, tool_call_count INT, input_tokens INT, output_tokens INT, cache_read_tokens INT, cache_write_tokens INT, reasoning_tokens INT);
      CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, role TEXT, content TEXT, tool_calls TEXT, tool_name TEXT, timestamp REAL);
    `);
    const hTs = Date.parse("2026-08-12T12:00:00.000Z") / 1000;
    hdb.prepare("INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").run(
      "hs1", "cli", "claude-sonnet-5", PRIVATE_PATH_CANARY, hTs, hTs + 60, 2, 3, 1500, 300, 5000, 0, 0
    );
    hdb.prepare("INSERT INTO messages (session_id, role, content, tool_calls, tool_name, timestamp) VALUES (?,?,?,?,?,?)").run(
      "hs1", "user", "辛苦了，帮我跑个脚本", null, null, hTs
    );
    hdb.prepare("INSERT INTO messages (session_id, role, content, tool_calls, tool_name, timestamp) VALUES (?,?,?,?,?,?)").run(
      "hs1",
      "assistant",
      "",
      JSON.stringify([{ function: { name: "skill_view", arguments: JSON.stringify({ name: "humanizer" }) } }]),
      null,
      hTs + 10
    );
    hdb.close();

    // 5. WorkBuddy v5.x SQLite (with session_usage)
    fs.mkdirSync(path.join(home, ".workbuddy"), { recursive: true });
    const wdb = new DatabaseSync(path.join(home, ".workbuddy/workbuddy.db"));
    wdb.exec(`
      CREATE TABLE sessions (id TEXT PRIMARY KEY, cwd TEXT, model TEXT, created_at INT, updated_at INT, last_activity_at INT, deleted_at INT, mode TEXT);
      CREATE TABLE session_usage (session_id TEXT PRIMARY KEY, used INT, size INT, updated_at INT, credit_json TEXT);
    `);
    const wTs = Date.parse("2026-11-19T14:00:00.000Z");
    wdb.prepare("INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?)").run(
      "wb1", PRIVATE_PATH_CANARY, "hunyuan-turbo", wTs, wTs + 30000, wTs + 30000, null, "craft"
    );
    wdb.prepare("INSERT INTO session_usage VALUES (?,?,?,?,?)").run(
      "wb1", 2500, 128000, wTs + 30000, JSON.stringify({ inputTokens: 2000, outputTokens: 500 })
    );
    wdb.close();

    // 6. Cursor state.vscdb (with decoy auth token in ItemTable)
    const cursorDir = path.join(home, "Library/Application Support/Cursor/User/globalStorage");
    fs.mkdirSync(cursorDir, { recursive: true });
    const cdb = new DatabaseSync(path.join(cursorDir, "state.vscdb"));
    cdb.exec(`
      CREATE TABLE ItemTable (key TEXT UNIQUE, value BLOB);
      CREATE TABLE cursorDiskKV (key TEXT UNIQUE, value BLOB);
    `);
    cdb.prepare("INSERT INTO ItemTable VALUES (?, ?)").run("cursorAuth/accessToken", SECRET_CANARY);
    const cTs = Date.parse("2026-07-10T11:00:00.000Z");
    cdb.prepare("INSERT INTO cursorDiskKV VALUES (?, ?)").run(
      "composerData:comp1",
      JSON.stringify({ composerId: "comp1", createdAt: cTs, modelConfig: { modelName: "claude-sonnet-5" } })
    );
    cdb.prepare("INSERT INTO cursorDiskKV VALUES (?, ?)").run(
      "bubbleId:comp1:b1",
      JSON.stringify({ type: 1, createdAt: cTs, text: "great job!" })
    );
    cdb.close();

    // 7. Antigravity plaintext transcript.jsonl + decoy encrypted .pb
    writeJsonl(path.join(home, ".gemini/antigravity/brain/conv-1/.system_generated/logs/transcript.jsonl"), [
      { type: "USER_INPUT", source: "USER_EXPLICIT", created_at: "2026-11-18T15:00:00.000Z", content: "写个 markdown 报告" },
      {
        type: "PLANNER_RESPONSE",
        created_at: "2026-11-18T15:00:10.000Z",
        tool_calls: [
          { name: "read_file" },
          { name: "write_file" },
          { name: "call_mcp_tool", arguments: { ServerName: "canva_canva", ToolName: "edit-design" } },
        ],
      },
    ]);
    fs.writeFileSync(path.join(home, ".gemini/antigravity/brain/conv-1/secret.pb"), Buffer.from(SECRET_CANARY));

    // 8. OpenClaw JSONL
    writeJsonl(path.join(home, ".openclaw/agents/main/sessions/oc1.jsonl"), [
      { timestamp: "2026-05-05T10:00:00.000Z", cwd: PRIVATE_PATH_CANARY, role: "user", content: "thanks check server" },
      {
        timestamp: "2026-05-05T10:00:05.000Z",
        role: "assistant",
        model: "deepseek-r1",
        content: [{ type: "toolCall", name: "shell" }],
        usage: { input: 1000, output: 200, cacheRead: 500 },
      },
    ]);

    // 9. OpenCode SQLite
    const ocDir = path.join(home, ".local/share/opencode");
    fs.mkdirSync(ocDir, { recursive: true });
    const odb = new DatabaseSync(path.join(ocDir, "opencode.db"));
    odb.exec(`
      CREATE TABLE session (id TEXT PRIMARY KEY, directory TEXT, time_created INT, time_updated INT);
      CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, time_created INT, data TEXT);
      CREATE TABLE part (id TEXT PRIMARY KEY, session_id TEXT, data TEXT);
    `);
    const oTs = Date.parse("2026-04-04T09:00:00.000Z");
    odb.prepare("INSERT INTO session VALUES (?,?,?,?)").run("ocs1", PRIVATE_PATH_CANARY, oTs, oTs + 5000);
    odb.prepare("INSERT INTO message VALUES (?,?,?,?)").run("m1", "ocs1", oTs, JSON.stringify({ role: "user" }));
    odb.prepare("INSERT INTO message VALUES (?,?,?,?)").run(
      "m2",
      "ocs1",
      oTs + 2000,
      JSON.stringify({ role: "assistant", modelID: "qwen3-coder", tokens: { input: 800, output: 300, cache: { read: 200, write: 0 } } })
    );
    odb.prepare("INSERT INTO part VALUES (?,?,?)").run("p1", "ocs1", JSON.stringify({ type: "tool", tool: "grep" }));
    odb.close();

    // 10. DSH (DeepSeek Harness zstd-compressed session.v4.jsonl.zstd + skill tool call + em-dashes)
    const dshSessDir = path.join(home, ".dsh/sessions/--demo--/session-dsh-1");
    fs.mkdirSync(dshSessDir, { recursive: true });
    fs.mkdirSync(path.join(home, ".dsh/skills/dsh-helper"), { recursive: true });
    fs.writeFileSync(path.join(home, ".dsh/skills/dsh-helper/SKILL.md"), "fixture");
    const dshTs = Date.parse("2026-10-04T09:00:00.000Z"); // National Day holiday!
    const dshLines = [
      { type: "session", version: 4, id: "dsh-1", createdAt: dshTs, cwd: PRIVATE_PATH_CANARY },
      { type: "request/header", time: dshTs + 10, data: { header: { config: { model: "deepseek-flash" } } } },
      { type: "user/message", time: dshTs + 20, data: { content: [{ type: "text", text: "继续帮我修一下报错" }] } },
      {
        type: "assistant/message",
        time: dshTs + 50,
        data: {
          message: { content: [{ type: "text", text: "好的——我们来一步步定位——没问题。" }] },
          usage: { inputTokens: 900, outputTokens: 200, cacheReadTokens: 300, cacheWriteTokens: 0, totalTokens: 1400 },
        },
      },
      { type: "tool/call", time: dshTs + 60, data: { name: "skill", arguments: JSON.stringify({ name: "dsh-helper" }) } },
    ]
      .map((o) => JSON.stringify(o))
      .join("\n") + "\n";
    fs.writeFileSync(path.join(dshSessDir, "session.v4.jsonl.zstd"), zlib.zstdCompressSync(Buffer.from(dshLines, "utf8")));

    // Run discovery + full scan + aggregate
    const discovered = discoverAllHarnesses(home);
    assert.equal(discovered.filter((d) => d.detected).length, 10, "All 10 harnesses should be detected");

    const results = await scanAllHarnesses({ homeDir: home, year: 2026 });
    const summary = aggregateResults(results, { year: 2026, isDemo: false });

    assert.equal(summary.harnesses.length, 10, "All 10 harnesses should appear in summary");

    // Verify exact non-cached token deduplication math (+ DSH: 900 in + 200 out = 1100):
    // Previous 9: 15200 + DSH 1100 = 16300
    assert.equal(summary.tokens.billableNewTokens, 16300);
    // Total cacheReadTokens: 54700 + DSH 300 = 55000
    assert.equal(summary.tokens.cacheReadTokens, 55000);

    // Verify DSH skill, holiday hit (国庆 10-04), seasons, quirks (em-dash), awards, and dual tones
    assert.ok(summary.skills.topSkills.some((s) => s.name === "dsh-helper" && s.count === 1));
    assert.ok(summary.holidays.hits.some((h) => h.id === "national"));
    assert.equal(summary.seasons.length, 4);
    assert.ok(summary.quirks.emDashCount >= 2);
    assert.ok(summary.quirks.continueCount >= 1);
    assert.equal(summary.awards, undefined, "Legacy awards alias of trophies must be removed");
    assert.ok(summary.defaultNarrative.tones.deadpan.letter && summary.defaultNarrative.tones.fieldnotes.letter && summary.defaultNarrative.tones.telemetry.letter);

    // Verify Claude 30-day gap warning fired
    assert.ok(
      summary.coverage.warnings.some((w) => w.includes("30 天")),
      "Should transparently warn about Claude 30-day cleanup gap"
    );

    // Verify mood regex counted both polite and frustrated locally
    assert.ok(summary.mood.politeCount >= 4);
    assert.ok(summary.mood.frustratedCount >= 1);

    // Verify Skill capture: real invocations counted, Codex developer-prompt decoy NOT counted
    assert.ok(summary.skills.installedCount >= 2);
    assert.ok(summary.skills.topSkills.some((s) => s.name === "anthropic-skills:frontend-design" && s.count === 1));
    assert.ok(!summary.skills.topSkills.some((s) => s.name === "humanizer"), "skill_view is a documentation read");
    assert.ok(!summary.skills.topSkills.some((s) => s.name === "phantom-unused"), "Must ignore developer prompt skill lists");

    // Keep explicit service identifiers intact, including repeated namespace components
    const extNames = (summary.foreman.externalTools || []).map((t) => t.name);
    assert.ok(extNames.includes("figma"), `Expected figma MCP tool in externalTools, got: ${JSON.stringify(extNames)}`);
    assert.ok(extNames.includes("canva_canva"), `Expected canva_canva MCP tool in externalTools, got: ${JSON.stringify(extNames)}`);
    for (const nativeTool of ["Bash", "Edit", "exec_command", "write_file", "read_file", "shell", "grep", "skill_view", "skill"]) {
      assert.ok(!extNames.includes(nativeTool), `Native built-in tool ${nativeTool} must be excluded from externalTools`);
    }

    // Verify peakTokenDay & 算力巅峰 / Peak Burn milestone
    assert.ok(summary.rhythm.peakTokenDay && summary.rhythm.peakTokenDay.date && summary.rhythm.peakTokenDay.billableNewTokens > 0);
    assert.ok(summary.rhythm.peakTokenDay.shareOfPeriodPct > 0, "peakTokenDay must expose explicit shareOfPeriodPct");
    assert.equal("sharePct" in summary.rhythm.peakTokenDay, false, "peakTokenDay should not use ambiguous sharePct");
    assert.ok(summary.notableDays.zh.some((d) => d.id === "peak_tokens" && d.tag === "算力巅峰"), "ZH notableDays must include 算力巅峰");
    assert.ok(summary.notableDays.en.some((d) => d.id === "peak_tokens" && d.tag === "Peak Burn"), "EN notableDays must include Peak Burn");

    // Disk summary written for LLM must strip cache-savings/cache-hit & deprecated brand fields
    const diskSummary = stripSummaryForDisk(summary);
    for (const bannedKey of ["cacheReadTokens", "cacheWriteTokens", "totalTokensIncludingCache", "cacheHitRatio", "cacheSavedUSD", "cacheSavedCNY", "luckinCups"]) {
      assert.equal(bannedKey in diskSummary.tokens, false, `Disk summary.tokens must not expose ${bannedKey}`);
    }
    assert.ok(diskSummary.tokens.billableNewTokens > 0 && diskSummary.tokens.apiEquivalentUSD >= 0);
    assert.ok(diskSummary.harnesses.every((h) => !("cacheReadTokens" in h)), "Disk summary.harnesses must strip cacheReadTokens");

    // Verify Model ranking includes provider & sharePct
    assert.ok(summary.models.length >= 4);
    assert.ok(summary.models[0].provider && summary.models[0].sharePct > 0);

    // CRITICAL PRIVACY ASSERTION: zero secrets, zero real paths, zero raw sentences in summary.json
    const serialized = JSON.stringify(summary);
    assert.ok(!serialized.includes(SECRET_CANARY), "Must never leak credentials");
    assert.ok(!serialized.includes(PRIVATE_PATH_CANARY), "Must never leak real filesystem paths");
    assert.ok(!serialized.includes(RAW_SENTENCE_CANARY), "Must never leak raw user sentences");
    assert.ok(summary.tokens.lotrTrilogies >= 0, "Should compute lotrTrilogies cultural anchor");
    assert.ok(Array.isArray(summary.holidays.globalHits), "Should compute globalHolidays alongside Chinese holidays");
    assert.equal(summary.level, undefined, "RPG level must be removed from summary");
    assert.equal(summary.trophies, undefined, "Trophies must be removed from summary");
    assert.equal(summary.trophiesEn, undefined, "EN trophies must be removed from summary");
    assert.ok(Array.isArray(summary.notableDays?.zh) && summary.notableDays.zh.length >= 1, "Should compute ZH notableDays");
    assert.ok(Array.isArray(summary.notableDays?.en) && summary.notableDays.en.length >= 1, "Should compute EN notableDays");
    assert.ok(summary.rhythm.longestStreakStart && summary.rhythm.longestStreakEnd, "Should record longest streak date range");
    for (const lang of ["zh", "en"]) {
      for (const tone of ["deadpan", "fieldnotes", "telemetry"]) {
        const slot = summary.defaultNarrative?.i18n?.[lang]?.[tone];
        assert.ok(slot && slot.personaTitle && slot.letter, `Missing defaultNarrative.i18n.${lang}.${tone}`);
      }
    }
    const defaultNarrStr = JSON.stringify(summary.defaultNarrative);
    assert.ok(!/多核|七核|破折号受害者|赛博松鼠|铁血甲方|包工头|牛马|风扇|回本|薅穿/.test(defaultNarrStr), "Default narrative must stay cliché-free");
    assert.ok(!/[—–!！]/.test(JSON.stringify(summary.defaultNarrative.i18n)), "Built-in copy must not contain em-dashes or exclamation marks");
    assert.ok(!/[—–]/.test(JSON.stringify(summary.notableDays)), "Milestone copy must not contain em-dashes");
    assert.ok(summary.defaultNarrative?.tones?.deadpan, "Top-level tones.deadpan must exist");

    // v8: Eval Lab diagnostics, dynamic period, and strictly isolated localLabels
    assert.equal(summary.period?.mode, "year");
    assert.equal(summary.period?.displayKey, "2026");
    assert.ok(summary.eval && summary.eval.items.length === 5, "Should compute 5 Agent Health Lab diagnostic items");
    assert.ok(formatEvalTerminal(summary).includes("体检单"));
    assert.ok(formatEvalMarkdown(summary).includes("| 状态 | 指标 |"));
    const localLabels = extractLocalLabels(results, summary);
    for (const v of Object.values(localLabels)) {
      assert.ok(!v.includes("/") && !v.includes("\\"), `localLabels must only hold short folder basenames, got: ${v}`);
    }

    // v8: Rolling date-range filter (--from / --to) narrows fixture cleanly
    const octRange = resolveTimeRange({ from: "2026-10-01", to: "2026-10-31" });
    const octResults = await scanAllHarnesses({ homeDir: home, timeRange: octRange });
    const octSummary = aggregateResults(octResults, { timeRange: octRange, isDemo: false });
    assert.equal(octSummary.period.mode, "range");
    assert.ok(octSummary.totals.sessions > 0 && octSummary.totals.sessions < summary.totals.sessions, "Date-range filter should narrow sessions");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("Local server blocks DNS rebinding Host headers and serves demo API + static assets", async () => {
  const bundle = buildDemoBundle();
  const { server, url, port } = await startLocalServer({
    summary: bundle.summary,
    narrative: bundle.narrative,
    port: 0,
  });

  try {
    const resApi = await fetch(`${url}/api/data`);
    assert.equal(resApi.status, 200);
    const data = await resApi.json();
    assert.equal(data.summary.isDemo, true);
    assert.equal(data.summary.harnesses.length, 5);

    const resHtml = await fetch(`${url}/`);
    assert.equal(resHtml.status, 200);
    const html = await resHtml.text();
    assert.ok(html.includes("硅基搭子总结"));
    assert.ok(html.includes('id="evalModal"') && html.includes('id="aboutModal"') && html.includes('id="posterModal"'));
    assert.ok(html.includes('id="hideSourceToggle"') && !html.includes('id="hideMoodToggle"'));
    assert.ok(html.includes('id="exportWideBentoBtn"') && html.includes('id="exportLongReceiptBtn"'), "16:9 wide bento & 58mm long receipt buttons must be present");
    assert.ok(html.includes("Agent 体检") && html.includes("Beta"));
    assert.ok(html.includes("汇总海报") && html.includes("当前卡片") && html.includes("生成预览") && html.includes('id="vmMusicList"'));
    assert.ok(html.includes("文案风格") && html.includes("视觉主题"), "Topbar must expose voice and theme group labels");
    assert.ok(html.includes("以上微调即时生效，无需保存") && html.includes("复制封面重写指令"), "Rewrite prompt must clarify live edits and avoid save confusion");
    const appJsRes = await fetch(`${url}/app.js`);
    assert.equal(appJsRes.status, 200);
    const appJsText = await appJsRes.text();
    assert.ok(
      appJsText.includes("silicon-buddy-wrapped") && !appJsText.includes("SKILL.md Step 3") && !appJsText.includes("harnesses[0]"),
      "Copied rewrite prompt must stay concise and defer schema/writing rules to SKILL.md"
    );
    assert.ok(html.includes("关于这份报告") && html.includes("隐私说明") && html.includes("@lonelymoon87"), "About modal must use updated headings and bottom-right credit");
    assert.ok(/<section[^>]+id="paSection"[^>]*\bhidden\b/.test(html), "Cloud PA Beta section must be hidden in formal UI");
    assert.ok(!html.includes("非商业开源") && !html.includes("关于与口径"));
    assert.ok(!/小红书|朋友圈|单卡沉浸|本机直出/.test(html), "v10 shell HTML must stay brand-neutral and free of boilerplate");
    // Zero external CDN / analytics scripts
    assert.ok(!/https?:\/\/(fonts\.googleapis|cdn\.|www\.googletagmanager|unpkg\.com)/i.test(html));

    // DNS rebinding Host header check via raw http request
    const http = await import("node:http");
    const status = await new Promise((resolve, reject) => {
      const req = http.request(
        { hostname: "127.0.0.1", port, path: "/api/data", headers: { Host: "evil.example.com" } },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        }
      );
      req.on("error", reject);
      req.end();
    });
    assert.equal(status, 403, "Non-local Host header must be rejected with 403");
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test("Portable single-file HTML bundle has zero external links, zero ESM imports, valid IIFE syntax, and preserves $$ / $&", () => {
  const bundle = buildDemoBundle();
  bundle.narrative.tones.deadpan.roastSummary += " 价格测试 $$100 与 $& 原样保留";
  const html = buildPortableHtml(bundle);
  assert.ok(html.includes("window.__WRAPPED_DATA__"));
  assert.ok(html.includes("$$100 与 $& 原样保留"), "Must not corrupt $$ or $& during String.replace");
  assert.ok(!/<link[^>]+rel=["']stylesheet["']/i.test(html), "All Core stylesheets must be inlined");
  assert.ok(html.includes('[data-theme="acid"]') && html.includes('[data-theme="risograph"]') && html.includes('[data-theme="guofeng"]'), "All 5 visual themes must be inlined in styles");
  assert.ok(!/<script[^>]+type=["']module["']/i.test(html), "Must not use type=module so file:// works cleanly");
  assert.ok(!/^\s*import\s+[\s\S]*?from\s+["']\.\//m.test(html), "Must strip relative ESM imports");
  assert.ok(!/https?:\/\/(fonts\.googleapis|cdn\.|unpkg\.com)/i.test(html), "Must have zero external CDNs");
  assert.ok(html.includes('data-theme="receipt"'), "Default skin must be receipt (热敏小票)");
  assert.ok(!html.includes('id="watermarkToggle"'), "Footer credit toggle must be removed");
  assert.ok(html.includes('id="themeReceiptBtn"') && html.includes('id="themeInkBtn"'), "Core theme swatch buttons must be present");
  assert.ok(!html.includes('id="themeMoyueBtn"'), "Moyue swatch button must be removed");
  assert.ok(html.includes('id="toneDeadpanBtn"') && html.includes('id="toneFieldnotesBtn"') && html.includes('id="toneTelemetryBtn"'), "3 canonical tone buttons must be present");
  assert.ok(!html.includes('id="toneUnhingedBtn"'), "Legacy unhinged tone button must be removed");
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1, "Must bundle into exactly one inline <script>");
  assert.doesNotThrow(() => new vm.Script(scripts[0][1], { filename: "portable.js" }));

  // Lean summary.json (without defaultNarrative/seasons/holidays/quirks) must hydrate lazily
  const { defaultNarrative: _dn, seasons: _se, holidays: _ho, quirks: _qu, ...lean } = bundle.summary;
  const leanHtml = buildPortableHtml({ summary: lean, narrative: null });
  assert.ok(leanHtml.includes('"defaultNarrative"'), "buildPortableHtml must lazily hydrate defaultNarrative for lean summaries");

  // View model invariants (GitHub attribution toggle, letter without P.S., symmetric date range, updated subtitles, no card captions)
  const vmDefaultZh = buildViewModel({ summary: bundle.summary, narrative: bundle.narrative, lang: "zh", tone: "deadpan", theme: "receipt", options: {} });
  assert.equal(vmDefaultZh.footRight, "由 silicon-buddy-wrapped skill 生成");
  const vmDefaultEn = buildViewModel({ summary: bundle.summary, narrative: bundle.narrative, lang: "en", tone: "deadpan", theme: "receipt", options: {} });
  assert.equal(vmDefaultEn.footRight, "Made with silicon-buddy-wrapped");
  const vmHiddenSrc = buildViewModel({ summary: bundle.summary, narrative: bundle.narrative, lang: "zh", tone: "deadpan", theme: "receipt", options: { hideSource: true } });
  assert.equal(vmHiddenSrc.footRight, "");
  assert.ok(html.includes('id="exportWideBentoBtn"') && html.includes('id="exportLongReceiptBtn"') && html.includes('id="posterModeControl"') && html.includes('id="posterCopyCaptionBtn"'), "Single-image wide bento & 58mm receipt modal controls must be bundled");
  assert.ok(html.includes('id="videoMusicSelect"') && html.includes('id="videoMusicPreviewBtn"') && html.includes('id="videoMusicImportBtn"'), "Multi-style video music controls must be bundled");
  assert.equal(vmDefaultZh.letter.title, "致亲爱的碳基搭子");
  assert.equal(vmDefaultZh.letter.ps, "");
  assert.equal(vmDefaultZh.arena.sub, "按会话与对话轮次排位");
  assert.equal(vmDefaultZh.models.title, "模型封神榜");
  assert.equal(vmDefaultZh.models.sectionLabel, "上榜模型");
  assert.equal(vmDefaultZh.projects.title, "核心项目榜");
  assert.equal(vmDefaultZh.projects.projsLabel, "投入最深项目");
  assert.equal(vmDefaultZh.toolkit.title, "工具技能榜");
  assert.ok(vmDefaultZh.toolkit.bannerLead.includes("单次会话最长调用工具"));
  assert.equal(vmDefaultZh.toolkit.bannerSub, vmDefaultZh.toolkit.harness);
  assert.equal(vmDefaultZh.milestones.sub, "值得纪念的日子");
  assert.equal(vmDefaultZh.milestones.gridLabel, "纪念日");
  assert.ok(vmDefaultZh.receipt.heroLabel.includes("消耗词元"));
  assert.ok(vmDefaultZh.receipt.badge.includes("抵得上") && !vmDefaultZh.receipt.badge.includes("翻完"));
  assert.equal(vmDefaultZh.receipt.rows[vmDefaultZh.receipt.rows.length - 2][0], "主力搭子");
  assert.equal(vmDefaultZh.receipt.rows[vmDefaultZh.receipt.rows.length - 1][0], "主力模型");
  assert.equal(vmDefaultZh.trophies, undefined);
  assert.equal(vmDefaultZh.level, undefined);
  assert.equal(vmDefaultZh.receipt.caption, "");
  assert.equal(vmDefaultZh.arena.caption, "");
  assert.equal(vmDefaultZh.models.caption, "");
  assert.equal(vmDefaultZh.projects.caption, "");
  assert.equal(vmDefaultZh.toolkit.caption, "");
  assert.equal(vmDefaultZh.milestones.caption, "");
  assert.deepEqual(vmDefaultZh.captions, {});
  assert.equal(vmDefaultZh.projects.tip, undefined);
  assert.ok(!vmDefaultZh.milestones.stats.includes("峰值时刻"), "milestones stats should omit single-day peak hour");
  assert.match(vmDefaultZh.exactRange, /^\d{4}\.\d{2}\.\d{2}\s+–\s+\d{4}\.\d{2}\.\d{2}$/);
  assert.match(vmDefaultZh.footLeft, /\d{4}\.\d{2}\.\d{2}\s+–\s+\d{4}\.\d{2}\.\d{2}$/);
  assert.ok(vmDefaultZh.toolkit.note.includes("无法判断自定义或预装"));
  assert.equal(vmDefaultZh.letter.sign, "Gemini Neon · 硅基搭子");
  assert.equal(vmDefaultZh.letter.harnessName, "");

  // Keep the author’s chosen signature even if a different client leads the report.
  const customSignNarr = structuredClone(bundle.narrative);
  customSignNarr.demoLetters.zh.letterSign = "替你翻了翻日历的搭子";
  const vmSignSync = buildViewModel({ summary: bundle.summary, narrative: customSignNarr, lang: "zh", tone: "fieldnotes", theme: "receipt", options: {} });
  assert.equal(vmSignSync.letter.sign, "替你翻了翻日历的搭子");

  const vmHiddenSourceEn = buildViewModel({
    summary: bundle.summary,
    narrative: bundle.narrative,
    lang: "en",
    tone: "warm", // legacy key must seamlessly remap to fieldnotes
    theme: "receipt",
    options: { hideSource: true },
  });
  assert.equal(vmHiddenSourceEn.footRight, "");
  assert.equal(vmHiddenSourceEn.letter.title, "MEMO · CLOSING DISPATCH");
  assert.equal(vmHiddenSourceEn.letter.ps, "");
});

test("Family & extra adapters (18 new + upgraded WorkBuddy/Cursor/Antigravity/DSH) parse accurately with dedup & zero leakage", async () => {
  const home = mkTempHome();
  try {
    const SECRET_CANARY = "sk-family-SUPERSECRET-88888";
    const PRIVATE_PATH_CANARY = "/Users/secret-corp-proj/top-secret-alpha";
    const RAW_SENTENCE_CANARY = "这是绝不能出现在summary里的家族测试密文";

    // A. Upgraded WorkBuddy JSONL (`providerData.rawUsage` dedup across repeated items) + CodeBuddy sibling
    writeJsonl(path.join(home, ".workbuddy/projects/p1/wb-local.jsonl"), [
      {
        type: "message",
        id: "u1",
        sessionId: "wb-sess-1",
        timestamp: "2026-08-01T10:00:00.000Z",
        cwd: PRIVATE_PATH_CANARY,
        role: "user",
        content: `谢谢帮我改代码，${RAW_SENTENCE_CANARY}`,
      },
      {
        type: "function_call",
        id: "fc1",
        callId: "call_1",
        sessionId: "wb-sess-1",
        timestamp: "2026-08-01T10:00:02.000Z",
        name: "mcp__github__list_prs",
        providerData: {
          messageId: "resp_wb_1",
          requestModelName: "claude-sonnet-5",
          rawUsage: { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 500 },
        },
      },
      // Repeated rawUsage for same providerData.messageId — MUST deduplicate!
      {
        type: "message",
        id: "a1",
        sessionId: "wb-sess-1",
        timestamp: "2026-08-01T10:00:04.000Z",
        role: "assistant",
        content: "已处理",
        providerData: {
          messageId: "resp_wb_1",
          requestModelName: "claude-sonnet-5",
          rawUsage: { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 500 },
        },
      },
    ]);

    writeJsonl(path.join(home, ".codebuddy/projects/p1/cb-1.jsonl"), [
      { type: "message", sessionId: "cb1", timestamp: "2026-08-02T10:00:00.000Z", cwd: PRIVATE_PATH_CANARY, role: "user", content: "thanks refactor" },
      {
        type: "message",
        sessionId: "cb1",
        timestamp: "2026-08-02T10:00:05.000Z",
        role: "assistant",
        content: "done",
        providerData: { messageId: "cb_m1", requestModelName: "deepseek-r1", rawUsage: { input_tokens: 600, output_tokens: 200 } },
      },
    ]);

    // B. Upgraded Cursor (`bubbleId` tokenCount + `~/.cursor/projects/*/agent-transcripts/*.jsonl` dedup)
    const cursorDir = path.join(home, "Library/Application Support/Cursor/User/globalStorage");
    fs.mkdirSync(cursorDir, { recursive: true });
    const cdb = new DatabaseSync(path.join(cursorDir, "state.vscdb"));
    cdb.exec("CREATE TABLE ItemTable (key TEXT UNIQUE, value BLOB); CREATE TABLE cursorDiskKV (key TEXT UNIQUE, value BLOB);");
    cdb.prepare("INSERT INTO ItemTable VALUES (?, ?)").run("cursorAuth/accessToken", SECRET_CANARY);
    const cTs = Date.parse("2026-08-03T11:00:00.000Z");
    cdb.prepare("INSERT INTO cursorDiskKV VALUES (?, ?)").run(
      "composerData:comp-ide",
      JSON.stringify({ composerId: "comp-ide", createdAt: cTs, modelConfig: { modelName: "gpt-5.4" } })
    );
    cdb.prepare("INSERT INTO cursorDiskKV VALUES (?, ?)").run(
      "bubbleId:comp-ide:b1",
      JSON.stringify({ type: 1, createdAt: cTs, text: "please help" })
    );
    cdb.prepare("INSERT INTO cursorDiskKV VALUES (?, ?)").run(
      "bubbleId:comp-ide:b2",
      JSON.stringify({ type: 2, createdAt: cTs + 5000, modelInfo: { modelName: "gpt-5.4" }, tokenCount: { inputTokens: 700, outputTokens: 150 } })
    );
    cdb.close();
    // Duplicate IDE transcript (must be skipped) + distinct CLI transcript (must be counted)
    writeJsonl(path.join(home, ".cursor/projects/demo-repo/agent-transcripts/comp-ide.jsonl"), [
      { role: "user", timestamp: "2026-08-03T11:00:00.000Z", message: { content: "duplicate" } },
    ]);
    writeJsonl(path.join(home, ".cursor/projects/demo-repo/agent-transcripts/cli-only-1.jsonl"), [
      { role: "user", timestamp: "2026-08-04T11:00:00.000Z", message: { content: "run tests" } },
      { role: "assistant", timestamp: "2026-08-04T11:00:05.000Z", message: { content: [{ type: "tool_use", name: "mcp__linear__list_issues" }] } },
    ]);

    // C. Upgraded Antigravity (`conversation_summaries.db` workspace mapping + nested subagent exclusion)
    fs.mkdirSync(path.join(home, ".gemini/antigravity"), { recursive: true });
    const agdb = new DatabaseSync(path.join(home, ".gemini/antigravity/conversation_summaries.db"));
    agdb.exec("CREATE TABLE conversation_summaries (conversation_id TEXT, workspace_uris TEXT, nesting_depth INT);");
    agdb.prepare("INSERT INTO conversation_summaries VALUES (?,?,?)").run("main-conv", JSON.stringify([`file://${PRIVATE_PATH_CANARY}`]), 0);
    agdb.prepare("INSERT INTO conversation_summaries VALUES (?,?,?)").run("sub-conv", JSON.stringify([`file://${PRIVATE_PATH_CANARY}`]), 1);
    agdb.close();
    writeJsonl(path.join(home, ".gemini/antigravity/brain/main-conv/.system_generated/logs/transcript.jsonl"), [
      { type: "USER_INPUT", source: "USER_EXPLICIT", created_at: "2026-08-05T09:00:00.000Z", content: "build feature" },
      { type: "PLANNER_RESPONSE", created_at: "2026-08-05T09:00:10.000Z", tool_calls: [{ name: "read_file" }] },
    ]);
    writeJsonl(path.join(home, ".gemini/antigravity/brain/sub-conv/.system_generated/logs/transcript.jsonl"), [
      { type: "USER_INPUT", source: "USER_EXPLICIT", created_at: "2026-08-05T09:00:02.000Z", content: "nested prompt should not count as user turn" },
    ]);

    // D. Upgraded DSH (`.v4.` + unversioned duplicate file dedup)
    const dshDir = path.join(home, ".dsh/sessions/proj/s1");
    fs.mkdirSync(dshDir, { recursive: true });
    const dshBody = [
      { type: "session", id: "dsh-dedup", createdAt: Date.parse("2026-08-06T09:00:00.000Z"), cwd: PRIVATE_PATH_CANARY },
      { type: "request/context", data: { model: "deepseek-chat" } },
      { type: "user/message", time: Date.parse("2026-08-06T09:00:01.000Z"), data: { content: "hi" } },
      { type: "assistant/message", time: Date.parse("2026-08-06T09:00:05.000Z"), data: { usage: { inputTokens: 400, outputTokens: 100 } } },
    ].map((o) => JSON.stringify(o)).join("\n") + "\n";
    fs.writeFileSync(path.join(dshDir, "session.jsonl"), dshBody);
    fs.writeFileSync(path.join(dshDir, "session.v4.jsonl"), dshBody); // MUST be skipped

    // E. OpenCode family siblings: ZCode (with real_user filter + folded cache), MiMo Code, Kilo Code
    function mkOpenCodeDb(dbPath, { model, origin = "real_user", folded = false }) {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      const db = new DatabaseSync(dbPath);
      db.exec(`
        CREATE TABLE session (id TEXT PRIMARY KEY, directory TEXT, parent_id TEXT, time_created INT, time_updated INT);
        CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, time_created INT, data TEXT);
        CREATE TABLE part (id TEXT PRIMARY KEY, session_id TEXT, message_id TEXT, time_created INT, data TEXT);
      `);
      const ts = Date.parse("2026-08-07T09:00:00.000Z");
      db.prepare("INSERT INTO session VALUES (?,?,?,?,?)").run("s1", PRIVATE_PATH_CANARY, null, ts, ts + 4000);
      db.prepare("INSERT INTO message VALUES (?,?,?,?)").run("mu1", "s1", ts, JSON.stringify({ role: "user", semantics: { origin } }));
      if (origin === "real_user") {
        // Hidden injected system reminder in ZCode must be ignored
        db.prepare("INSERT INTO message VALUES (?,?,?,?)").run("mu_sys", "s1", ts + 500, JSON.stringify({ role: "user", semantics: { origin: "reminder" } }));
      }
      const tokens = folded
        ? { input: 1000, output: 200, cache: { read: 600, write: 0 }, total: 1200 } // folded: 400 uncached + 600 cacheRead + 200 out
        : { input: 500, output: 150, cache: { read: 100, write: 0 } };
      db.prepare("INSERT INTO message VALUES (?,?,?,?)").run("ma1", "s1", ts + 1000, JSON.stringify({ role: "assistant", modelID: model, tokens }));
      db.prepare("INSERT INTO part VALUES (?,?,?,?,?)").run("p1", "s1", "ma1", ts + 1500, JSON.stringify({ type: "tool", tool: "skill", state: { input: { skill: "code-review" } } }));
      db.close();
    }
    mkOpenCodeDb(path.join(home, ".zcode/cli/db/db.sqlite"), { model: "glm-5", origin: "real_user", folded: true });
    mkOpenCodeDb(path.join(home, ".local/share/mimocode/mimocode.db"), { model: "mimo-v2", origin: null });
    mkOpenCodeDb(path.join(home, ".local/share/kilo/kilo.db"), { model: "claude-sonnet-5", origin: null });

    // F. Claude-format domestic family: Qoder, Qoder CN, 千问办公 (migration cross-file dedup!)
    const qRowUser = { type: "user", uuid: "u-shared-1", sessionId: "qw-s1", timestamp: "2026-08-08T09:00:00.000Z", cwd: PRIVATE_PATH_CANARY, message: { role: "user", content: "写周报" } };
    const qRowAsst = { type: "assistant", sessionId: "qw-s1", timestamp: "2026-08-08T09:00:05.000Z", cwd: PRIVATE_PATH_CANARY, message: { id: "qw-a1", role: "assistant", model: "qwen3-max", content: [{ type: "text", text: "好的" }] } };
    writeJsonl(path.join(home, ".qoder/projects/p1/q1.jsonl"), [{ ...qRowUser, sessionId: "q1", uuid: "qu1" }, { ...qRowAsst, sessionId: "q1" }]);
    writeJsonl(path.join(home, ".qoder-cn/projects/p1/qcn1.jsonl"), [{ ...qRowUser, sessionId: "qcn1", uuid: "qcnu1" }, { ...qRowAsst, sessionId: "qcn1" }]);
    // Same session migrated between .qoderworkcn and .qwenworkcn — must deduplicate to 1 user turn!
    writeJsonl(path.join(home, ".qwenworkcn/projects/p1/qw1.jsonl"), [qRowUser, qRowAsst]);
    writeJsonl(path.join(home, ".qoderworkcn/projects/p1/qw1.jsonl"), [qRowUser, qRowAsst]);

    // G. Pi runtime family: Pi + MiniMax Code
    writeJsonl(path.join(home, ".pi/agent/sessions/pi-1.jsonl"), [
      { type: "session", id: "pi1", cwd: PRIVATE_PATH_CANARY },
      { type: "model_change", modelId: "claude-sonnet-5" },
      { type: "message", id: "pm1", timestamp: "2026-08-09T09:00:00.000Z", message: { role: "user", content: "hello pi" } },
      { type: "message", id: "pm2", timestamp: "2026-08-09T09:00:05.000Z", message: { role: "assistant", content: [{ type: "toolCall", name: "bash" }], usage: { input: 300, output: 100 } } },
    ]);
    writeJsonl(path.join(home, ".minimax/v2/sessions/mm-1/ledger.jsonl"), [
      { kind: "session.created", sessionId: "mm1", record: { workspaceDir: PRIVATE_PATH_CANARY, title: "Feature" } },
      {
        kind: "message.pi_history_appended",
        sessionId: "mm1",
        eventId: "ev1",
        timestamp: "2026-08-10T09:00:00.000Z",
        messages: [
          { role: "user", content: "build minimax", timestamp: "2026-08-10T09:00:00.000Z" },
          { role: "assistant", model: "minimax-m2", content: "ok", timestamp: "2026-08-10T09:00:05.000Z", usage: { input: 450, output: 120 } },
        ],
      },
    ]);

    // H. Extra 9 local-first CLI / IDE harnesses
    // 1. Factory Droid
    writeJsonl(path.join(home, ".factory/sessions/d1.jsonl"), [
      { type: "session_start", id: "dr1", cwd: PRIVATE_PATH_CANARY },
      { type: "message", timestamp: "2026-08-11T09:00:00.000Z", message: { role: "user", content: [{ type: "text", text: "fix build" }] } },
      { type: "message", timestamp: "2026-08-11T09:00:05.000Z", message: { role: "assistant", content: [{ type: "tool_use", name: "Edit" }] } },
    ]);
    fs.writeFileSync(
      path.join(home, ".factory/sessions/d1.settings.json"),
      JSON.stringify({ model: "claude-opus-5", tokenUsage: { inputTokens: 800, outputTokens: 200, thinkingTokens: 50, cacheReadTokens: 100 } })
    );

    // 2. Kiro CLI
    fs.mkdirSync(path.join(home, ".kiro/sessions/cli"), { recursive: true });
    fs.writeFileSync(
      path.join(home, ".kiro/sessions/cli/k1.json"),
      JSON.stringify({
        session_id: "kiro1",
        cwd: PRIVATE_PATH_CANARY,
        created_at: "2026-08-12T09:00:00.000Z",
        session_state: { conversation_metadata: { user_turn_metadatas: [{ end_timestamp: "2026-08-12T09:00:10.000Z", model: "claude-sonnet-5" }] } },
      })
    );
    writeJsonl(path.join(home, ".kiro/sessions/cli/k1.jsonl"), [
      { kind: "Prompt", data: { content: "write test" } },
      { kind: "AssistantMessage", data: { content: [{ kind: "toolUse", data: { name: "fs_write" } }] } },
    ]);

    // 3. Kimi Code
    writeJsonl(path.join(home, ".kimi/sessions/proj/ks1/wire.jsonl"), [
      { type: "TurnBegin", timestamp: "2026-08-13T09:00:00.000Z", payload: { user_input: "optimize sql" } },
      { type: "usage.record", usage_scope: "turn", timestamp: "2026-08-13T09:00:05.000Z", model: "kimi-code/kimi-k2.6", usage: { input_other: 500, output: 150, input_cache_read: 200 } },
    ]);

    // 4. Qwen Code
    writeJsonl(path.join(home, ".qwen/projects/proj/chats/qc1.jsonl"), [
      { type: "user", timestamp: "2026-08-14T09:00:00.000Z", cwd: PRIVATE_PATH_CANARY, content: "explain code" },
      { type: "assistant", timestamp: "2026-08-14T09:00:05.000Z", model: "qwen3-coder", usageMetadata: { promptTokenCount: 700, cachedContentTokenCount: 200, candidatesTokenCount: 180, thoughtsTokenCount: 40 } },
    ]);

    // 5. Grok Build
    writeJsonl(path.join(home, ".grok/sessions/%2FUsers%2Fdemo%2Fapp/g1/updates.jsonl"), [
      { params: { sessionId: "gr1", _meta: { agentTimestampMs: Date.parse("2026-08-15T09:00:00.000Z") }, update: { sessionUpdate: "user_message_chunk", _meta: { promptIndex: 0 }, content: { text: "ship it" } } } },
      { params: { sessionId: "gr1", _meta: { agentTimestampMs: Date.parse("2026-08-15T09:00:05.000Z"), eventId: "e1" }, update: { sessionUpdate: "turn_completed", usage: { modelUsage: { "grok-4": { inputTokens: 600, outputTokens: 200 } } } } } },
    ]);

    // 6. Copilot CLI
    fs.mkdirSync(path.join(home, ".copilot"), { recursive: true });
    const copdb = new DatabaseSync(path.join(home, ".copilot/session-store.db"));
    copdb.exec("CREATE TABLE sessions (id TEXT, cwd TEXT); CREATE TABLE turns (id INT, session_id TEXT, user_message TEXT, timestamp TEXT);");
    copdb.prepare("INSERT INTO sessions VALUES (?,?)").run("cp1", PRIVATE_PATH_CANARY);
    copdb.prepare("INSERT INTO turns VALUES (?,?,?,?)").run(1, "cp1", "how to rebase", "2026-08-16T09:00:00.000Z");
    copdb.close();

    // 7. Goose
    fs.mkdirSync(path.join(home, ".local/share/goose/sessions"), { recursive: true });
    const gdb = new DatabaseSync(path.join(home, ".local/share/goose/sessions/sessions.db"));
    gdb.exec("CREATE TABLE sessions (id TEXT, working_dir TEXT, model_config_json TEXT, created_at TEXT, accumulated_input_tokens INT, accumulated_output_tokens INT, accumulated_total_tokens INT);");
    gdb.prepare("INSERT INTO sessions VALUES (?,?,?,?,?,?,?)").run("gs1", PRIVATE_PATH_CANARY, JSON.stringify({ model_name: "claude-sonnet-5" }), "2026-08-17T09:00:00.000Z", 500, 150, 650);
    gdb.close();

    // 8. Amp
    const ampDir = path.join(home, ".local/share/amp/threads");
    fs.mkdirSync(ampDir, { recursive: true });
    fs.writeFileSync(
      path.join(ampDir, "T-amp1.json"),
      JSON.stringify({
        id: "T-amp1",
        cwd: PRIVATE_PATH_CANARY,
        messages: [{ role: "user", timestamp: "2026-08-18T09:00:00.000Z", content: "refactor auth" }],
        usageLedger: { events: [{ id: "e1", timestamp: "2026-08-18T09:00:05.000Z", model: "claude-opus-5", tokens: { inputTokens: 400, outputTokens: 120 } }] },
      })
    );

    // 9. Zed
    fs.mkdirSync(path.join(home, "Library/Application Support/Zed/threads"), { recursive: true });
    const zdb = new DatabaseSync(path.join(home, "Library/Application Support/Zed/threads/threads.db"));
    zdb.exec("CREATE TABLE threads (id TEXT, created_at TEXT, folder_paths TEXT, parent_id TEXT);");
    zdb.prepare("INSERT INTO threads VALUES (?,?,?,?)").run("zt1", "2026-08-19T09:00:00.000Z", JSON.stringify([PRIVATE_PATH_CANARY]), null);
    zdb.prepare("INSERT INTO threads VALUES (?,?,?,?)").run("zt-sub", "2026-08-19T09:01:00.000Z", JSON.stringify([PRIVATE_PATH_CANARY]), "zt1"); // sub-thread ignored
    zdb.close();

    const discovered = discoverAllHarnesses(home);
    assert.equal(discovered.filter((d) => d.kind !== "pa").length, 29, "Registry should expose all 29 local-first harnesses");
    assert.equal(discovered.filter((d) => d.kind === "pa").length, 2, "Registry should expose 2 Cloud PA (Beta) adapters");
    const detectedIds = discovered.filter((d) => d.detected).map((d) => d.id);
    assert.equal(detectedIds.length, 22, `Expected 22 harnesses in this fixture, got ${detectedIds.length}: ${detectedIds.join(",")}`);

    const results = await scanAllHarnesses({ homeDir: home, year: 2026 });
    const summary = aggregateResults(results, { year: 2026, isDemo: false });

    const byId = Object.fromEntries(summary.harnesses.map((h) => [h.id, h]));
    // Verify deduplication & upgrades
    assert.equal(byId.workbuddy.billableNewTokens, 1500, "WorkBuddy providerData.rawUsage must dedup to 1200+300");
    assert.equal(byId.cursor.sessions, 2, "Cursor should count 1 IDE + 1 distinct CLI session (skipping duplicate IDE transcript)");
    assert.equal(byId.cursor.billableNewTokens, 850, "Cursor bubbleId tokenCount should count 700+150");
    assert.equal(byId.antigravity.sessions, 1, "Antigravity must exclude nesting_depth > 0 subagent from session count");
    assert.equal(byId.dsh.sessions, 1, "DSH must deduplicate .v4. alongside unversioned file");
    assert.equal(byId.dsh.billableNewTokens, 500, "DSH deduped tokens should be 400+100");
    assert.equal(byId.zcode.userTurns, 1, "ZCode must ignore non-real_user reminder turns");
    assert.equal(byId.zcode.billableNewTokens, 600, "ZCode folded cache should yield 400 uncached + 200 output = 600");
    assert.equal(byId.zcode.cacheReadTokens, 600, "ZCode folded cache should keep 600 cacheRead");
    assert.equal(byId.qwenwork.userTurns, 1, "QwenWork migration copies must deduplicate to 1 user turn");
    assert.equal(byId.zed.sessions, 1, "Zed must ignore sub-threads with parent_id");
    for (const id of [
      "codebuddy", "mimocode", "kilo", "qoder", "qodercn", "pi", "minimax",
      "droid", "kiro", "kimi", "qwen", "grok", "copilot", "goose", "amp", "zed",
    ]) {
      assert.ok(byId[id], `Expected harness ${id} in summary.harnesses, got: ${Object.keys(byId).join(",")}`);
    }

    // Zero secret / path / raw sentence leakage across all 22 active harnesses
    const serialized = JSON.stringify(summary);
    assert.ok(!serialized.includes(SECRET_CANARY), "Must never leak Cursor auth token");
    assert.ok(!serialized.includes(PRIVATE_PATH_CANARY), "Must never leak full paths");
    assert.ok(!serialized.includes(RAW_SENTENCE_CANARY), "Must never leak raw user prompts");

    // Antigravity workspace_uris should surface short basename in localLabels only
    const labels = extractLocalLabels(results, summary);
    assert.ok(Object.values(labels).includes("top-secret-alpha"), "Local labels should map workspace basename locally");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("Regression suite: EN <$100 crash, hideCost in eval, Codex preamble, Hermes tool dedup & cross-month, invalid dates, empty state & snapshots", async () => {
  // 1. Low-spend English report ($12.34) must not throw RangeError
  const demo = buildDemoBundle();
  const lowSpendSummary = structuredClone(demo.summary);
  lowSpendSummary.tokens.apiEquivalentUSD = 12.34;
  lowSpendSummary.tokens.apiEquivalentCNY = 89;
  const vmLowEn = buildViewModel({
    summary: lowSpendSummary,
    narrative: demo.narrative,
    lang: "en",
    tone: "warm",
    theme: "receipt",
    options: { hideCost: false },
  });
  assert.equal(vmLowEn.receipt.costValue, "$12.34");

  // 2. hideCost must strip (~$...) from Agent Checkup even in alias mode (not only mosaic)
  const vmHideCostEval = buildViewModel({
    summary: demo.summary,
    narrative: demo.narrative,
    lang: "zh",
    tone: "warm",
    theme: "receipt",
    options: { privacyMode: "alias", hideCost: true },
  });
  const reworkItem = vmHideCostEval.eval.items.find((it) => it.id === "rework");
  assert.ok(reworkItem && !reworkItem.value.includes("$") && !reworkItem.diag.includes("$"), `hideCost must redact $ in eval, got: ${JSON.stringify(reworkItem)}`);

  // 3. Invalid calendar dates & reversed ranges must throw cleanly
  assert.throws(() => resolveTimeRange({ from: "2026-02-30" }), /无效日期/);
  assert.throws(() => resolveTimeRange({ from: "2026-11-20", to: "2026-11-10" }), /晚于/);

  // 3b. Full calendar year or current-year YTD --from/--to normalizes to mode="year"; partial year stays mode="range"
  const fixedNow = new Date("2026-11-25T10:00:00+08:00");
  const ytdNorm = resolveTimeRange({ from: "2026-01-01", to: "2026-11-25", tz: "Asia/Shanghai", now: fixedNow });
  assert.equal(ytdNorm.mode, "year");
  assert.equal(ytdNorm.displayKey, "2026");
  assert.equal(ytdNorm.labelZh, "2026 年度");
  const fullPastNorm = resolveTimeRange({ from: "2025-01-01", to: "2025-12-31", now: fixedNow });
  assert.equal(fullPastNorm.mode, "year");
  assert.equal(fullPastNorm.displayKey, "2025");
  const halfYear = resolveTimeRange({ from: "2026-01-01", to: "2026-06-30", now: fixedNow });
  assert.equal(halfYear.mode, "range");
  assert.equal(halfYear.displayKey, "01–06");

  // 4. Codex injected preamble + Hermes 2x tool dedup & cross-month boundary
  const home = mkTempHome();
  try {
    writeJsonl(path.join(home, ".codex/sessions/2026/10/10/rollout-1.jsonl"), [
      { type: "session_meta", timestamp: "2026-10-10T08:00:00.000Z", payload: { id: "cx-reg", cwd: "/Users/demo/my-app" } },
      { type: "response_item", timestamp: "2026-10-10T08:00:01.000Z", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "<environment_context><cwd>/Users/demo/my-app</cwd></environment_context>" }] } },
      { type: "response_item", timestamp: "2026-10-10T08:00:02.000Z", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "# AGENTS.md instructions for repo" }] } },
      { type: "response_item", timestamp: "2026-10-10T08:00:03.000Z", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "real human request" }] } },
    ]);

    fs.mkdirSync(path.join(home, ".hermes"), { recursive: true });
    const hdb = new DatabaseSync(path.join(home, ".hermes/state.db"));
    hdb.exec(`
      CREATE TABLE sessions (id TEXT PRIMARY KEY, source TEXT, model TEXT, cwd TEXT, started_at REAL, ended_at REAL, message_count INT, tool_call_count INT, input_tokens INT, output_tokens INT, cache_read_tokens INT, cache_write_tokens INT, reasoning_tokens INT);
      CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, role TEXT, content TEXT, tool_calls TEXT, tool_name TEXT, timestamp REAL);
    `);
    const sepTs = Date.parse("2026-09-28T10:00:00.000Z") / 1000;
    const octTs = Date.parse("2026-10-05T10:00:00.000Z") / 1000;
    const novTs = Date.parse("2026-11-02T10:00:00.000Z") / 1000;
    hdb.prepare("INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").run(
      "h-cross", "cli", "claude-sonnet-5", "/Users/demo/my-app", sepTs, novTs, 4, 1, 500, 100, 0, 0, 0
    );
    hdb.prepare("INSERT INTO messages (session_id, role, content, tool_calls, tool_name, timestamp) VALUES (?,?,?,?,?,?)").run("h-cross", "user", "oct prompt", null, null, octTs);
    hdb.prepare("INSERT INTO messages (session_id, role, content, tool_calls, tool_name, timestamp) VALUES (?,?,?,?,?,?)").run("h-cross", "assistant", "", JSON.stringify([{ function: { name: "read_file", arguments: "{}" } }]), null, octTs + 5);
    // Hermes tool return row for the exact same read_file call — MUST NOT double count!
    hdb.prepare("INSERT INTO messages (session_id, role, content, tool_calls, tool_name, timestamp) VALUES (?,?,?,?,?,?)").run("h-cross", "tool", "file body", null, "read_file", octTs + 6);
    hdb.prepare("INSERT INTO messages (session_id, role, content, tool_calls, tool_name, timestamp) VALUES (?,?,?,?,?,?)").run("h-cross", "user", "nov prompt out of oct range", null, null, novTs);
    hdb.close();

    const octRange = resolveTimeRange({ from: "2026-10-01", to: "2026-10-31" });
    const octRes = await scanAllHarnesses({ homeDir: home, timeRange: octRange, include: ["codex", "hermes"] });
    const octSum = aggregateResults(octRes, { timeRange: octRange, isDemo: false });
    const byId = Object.fromEntries(octSum.harnesses.map((h) => [h.id, h]));

    assert.equal(byId.codex.userTurns, 1, "Codex must exclude injected environment_context and AGENTS.md blocks");
    assert.equal(byId.hermes.sessions, 1, "Hermes cross-month session active in Oct must be included");
    assert.equal(byId.hermes.userTurns, 1, "Hermes Oct scan must exclude Nov user turns");
    assert.equal(octSum.foreman.totalToolCalls, 1, "Hermes assistant.tool_calls + role=tool must count as 1, not 2");
    assert.equal(octSum.foreman.maxConsecutiveTools, 1, "Hermes maxConsecutiveTools must not double count tool returns");
    const sumMonthlyTurns = octSum.rhythm.monthlyActivity.reduce((s, m) => s + m.userTurns, 0);
    assert.equal(octSum.totals.userTurns, sumMonthlyTurns, "totals.userTurns must equal sum of monthly userTurns");
    assert.ok(octSum.eval.items.some((it) => it.labelZh === "短会话占比"), "Eval should use 短会话占比");
    assert.ok(octSum.eval.items.some((it) => it.labelZh === "深夜纠偏词漂移"), "Eval should use 深夜纠偏词漂移");

    // 5. Empty 2025 range: no trophies/level, no "2026" hardcode, no "1 位搭子共度 0 小时", stale local-labels.json removed
    const range2025 = resolveTimeRange({ year: "2025" });
    const res2025 = await scanAllHarnesses({ homeDir: home, timeRange: range2025, include: ["codex", "hermes"] });
    const sum2025 = aggregateResults(res2025, { timeRange: range2025, isDemo: false });
    assert.equal(sum2025.totals.sessions, 0);
    assert.equal(sum2025.trophies, undefined, "Trophies must remain removed on empty report");
    assert.equal(sum2025.level, undefined, "Level must remain removed on empty report");
    const narr2025 = JSON.stringify(sum2025.defaultNarrative);
    assert.ok(!narr2025.includes("2026"), "2025 narrative must never hardcode 2026");
    assert.ok(!narr2025.includes("共度 0 小时"), "Empty report must not say 共度 0 小时");

    // 6. Non-2026 active period must not hardcode 2026 in built-in flex / unhinged copy
    const active2025 = structuredClone(octSum);
    active2025.year = "2025";
    active2025.period = resolveTimeRange({ year: "2025" });
    const { buildDefaultNarrative } = await import("../src/aggregate.mjs");
    const narrActive2025 = JSON.stringify(buildDefaultNarrative(active2025));
    assert.ok(!narrActive2025.includes("2026 年度") && !narrActive2025.includes("NO BRAKES 2026"), "Built-in flex/unhinged must use dynamic period label");

    // 7. CLI snapshot isolation & stale local-labels.json cleanup
    const { execFileSync } = await import("node:child_process");
    const cliPath = path.resolve(__dirname, "../bin/cli.mjs");
    execFileSync(process.execPath, [cliPath, "--scan-only", "--home", home, "--year", "2026", "--include", "codex"], { stdio: "pipe" });
    const rootLabels = path.join(home, ".silicon-buddy-wrapped/local-labels.json");
    const snap2026Labels = path.join(home, ".silicon-buddy-wrapped/runs/2026/local-labels.json");
    assert.ok(fs.existsSync(rootLabels), "2026 scan should write root local-labels.json");
    assert.ok(fs.existsSync(snap2026Labels), "2026 scan should write isolated runs/2026/local-labels.json");

    // Now run an empty 2025 scan — stale root local-labels.json MUST be removed while runs/2026 stays intact!
    execFileSync(process.execPath, [cliPath, "--scan-only", "--home", home, "--year", "2025", "--include", "codex"], { stdio: "pipe" });
    assert.ok(!fs.existsSync(rootLabels), "Empty 2025 scan must remove stale root local-labels.json");
    assert.ok(fs.existsSync(snap2026Labels), "Earlier 2026 snapshot labels must remain isolated and intact");
    const sum2025Disk = JSON.parse(fs.readFileSync(path.join(home, ".silicon-buddy-wrapped/runs/2025/summary.json"), "utf8"));
    assert.equal(sum2025Disk.reportId, "2025");
    assert.equal(sum2025Disk.snapshotPath, "~/.silicon-buddy-wrapped/runs/2025/summary.json");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("Multi-machine --export / --merge preserves privacy, joins cross-OS projects, connects streaks & deduplicates packets", async () => {
  const { execFileSync } = await import("node:child_process");
  const cliPath = path.resolve(__dirname, "../bin/cli.mjs");
  const homeA = mkTempHome();
  const homeB = mkTempHome();
  const transferDir = mkTempHome();

  try {
    // Machine A (macOS): active 2026-10-01 & 2026-10-02 on /Users/alice/work/shared-repo
    // Includes a synced Codex session "sync-dup" with 1 turn + a fake .env credential file that must never be read
    fs.mkdirSync(path.join(homeA, ".codex"), { recursive: true });
    fs.writeFileSync(path.join(homeA, ".codex/.env"), "OPENAI_API_KEY=sk-machine-a-secret-9999", "utf8");
    writeJsonl(path.join(homeA, ".codex/sessions/2026/10/01/rollout-a1.jsonl"), [
      { type: "session_meta", timestamp: "2026-10-01T09:00:00.000Z", payload: { id: "a-s1", cwd: "/Users/alice/work/shared-repo" } },
      { type: "response_item", timestamp: "2026-10-01T09:00:10.000Z", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "TOP_SECRET_PROMPT_ALPHA fix build" }] } },
      { type: "event_msg", timestamp: "2026-10-01T09:01:00.000Z", payload: { type: "token_count", info: { total_token_usage: { input_tokens: 1000, cached_input_tokens: 200, output_tokens: 400, reasoning_output_tokens: 50 } } } },
    ]);
    writeJsonl(path.join(homeA, ".codex/sessions/2026/10/02/rollout-a2.jsonl"), [
      { type: "session_meta", timestamp: "2026-10-02T10:00:00.000Z", payload: { id: "a-s2", cwd: "/Users/alice/work/shared-repo" } },
      { type: "response_item", timestamp: "2026-10-02T10:00:10.000Z", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "ship day two" }] } },
    ]);
    writeJsonl(path.join(homeA, ".codex/sessions/2026/10/02/rollout-sync.jsonl"), [
      { type: "session_meta", timestamp: "2026-10-02T11:00:00.000Z", payload: { id: "sync-dup", cwd: "/Users/alice/work/shared-repo" } },
      { type: "response_item", timestamp: "2026-10-02T11:00:10.000Z", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "sync turn 1" }] } },
    ]);

    // Machine B (Linux): active 2026-10-03 & 2026-10-04 on /home/bob/code/shared-repo (Claude)
    // and /home/bob/code/linux-only (Claude), plus richer synced Codex session "sync-dup" (3 turns)
    writeJsonl(path.join(homeB, ".claude/projects/-home-bob-code-shared-repo/b-s1.jsonl"), [
      {
        type: "user",
        sessionId: "b-s1",
        cwd: "/home/bob/code/shared-repo",
        timestamp: "2026-10-03T08:00:00.000Z",
        message: { role: "user", content: "TOP_SECRET_PROMPT_BETA continue refactor" },
      },
      {
        type: "assistant",
        sessionId: "b-s1",
        cwd: "/home/bob/code/shared-repo",
        timestamp: "2026-10-03T08:01:00.000Z",
        message: {
          id: "msg-b1",
          model: "claude-sonnet-4-5-20250929",
          role: "assistant",
          content: [{ type: "text", text: "done" }],
          usage: { input_tokens: 2000, cache_creation_input_tokens: 300, cache_read_input_tokens: 500, output_tokens: 600 },
        },
      },
    ]);
    writeJsonl(path.join(homeB, ".claude/projects/-home-bob-code-linux-only/b-s2.jsonl"), [
      {
        type: "user",
        sessionId: "b-s2",
        cwd: "/home/bob/code/linux-only",
        timestamp: "2026-10-04T09:00:00.000Z",
        message: { role: "user", content: "linux specific task" },
      },
      {
        type: "assistant",
        sessionId: "b-s2",
        cwd: "/home/bob/code/linux-only",
        timestamp: "2026-10-04T09:01:00.000Z",
        message: {
          id: "msg-b2",
          model: "claude-sonnet-4-5-20250929",
          role: "assistant",
          content: [{ type: "text", text: "done" }],
          usage: { input_tokens: 1500, cache_creation_input_tokens: 0, cache_read_input_tokens: 100, output_tokens: 300 },
        },
      },
    ]);
    writeJsonl(path.join(homeB, ".codex/sessions/2026/10/02/rollout-sync.jsonl"), [
      { type: "session_meta", timestamp: "2026-10-02T11:00:00.000Z", payload: { id: "sync-dup", cwd: "/home/bob/code/shared-repo" } },
      { type: "response_item", timestamp: "2026-10-02T11:00:10.000Z", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "sync turn 1" }] } },
      { type: "response_item", timestamp: "2026-10-02T11:02:10.000Z", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "sync turn 2" }] } },
      { type: "response_item", timestamp: "2026-10-02T11:04:10.000Z", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "sync turn 3" }] } },
    ]);

    const pktDefaultPath = path.join(transferDir, "work-linux.sbw.json");
    const pktStrictPath = path.join(transferDir, "work-linux-strict.sbw.json");
    const pktAPath = path.join(transferDir, "mac-a.sbw.json");

    // 1. Export Machine B (default: keeps short basenames only; zero full paths/prompts/secrets)
    execFileSync(
      process.execPath,
      [cliPath, "--export", "--home", homeB, "--year", "2026", "--include", "claude,codex", "--label", "work-linux", "--out", pktDefaultPath],
      { stdio: "pipe" }
    );
    const pktDefaultRaw = fs.readFileSync(pktDefaultPath, "utf8");
    const pktDefault = JSON.parse(pktDefaultRaw);
    assert.equal(pktDefault.kind, "silicon-buddy-scan-packet");
    assert.equal(pktDefault.deviceLabel, "work-linux");
    assert.equal(pktDefault.includeLabels, true);
    assert.ok(pktDefaultRaw.includes("shared-repo") && pktDefaultRaw.includes("linux-only"), "Default --export keeps short basenames");
    assert.ok(!pktDefaultRaw.includes("/home/bob"), "Packet must never leak full paths");
    assert.ok(!pktDefaultRaw.includes("TOP_SECRET_PROMPT_BETA"), "Packet must never leak raw prompt text");
    assert.ok(!pktDefaultRaw.includes("discoveredPaths"), "Packet must strip discoveredPaths");

    // 2. Export Machine B with --no-labels (strict: strips even short folder basenames, keeps one-way join keys)
    execFileSync(
      process.execPath,
      [cliPath, "--export", "--no-labels", "--home", homeB, "--year", "2026", "--include", "claude,codex", "--label", "work-linux-strict", "--out", pktStrictPath],
      { stdio: "pipe" }
    );
    const pktStrictRaw = fs.readFileSync(pktStrictPath, "utf8");
    const pktStrict = JSON.parse(pktStrictRaw);
    assert.equal(pktStrict.includeLabels, false);
    assert.ok(!pktStrictRaw.includes("shared-repo") && !pktStrictRaw.includes("linux-only"), "--export --no-labels must strip all project basenames");
    assert.ok(Object.keys(pktStrict.projectJoinKeys).length >= 2, "--export --no-labels must retain one-way projectJoinKeys");
    assert.equal(pktStrict.packetId, pktDefault.packetId, "Same underlying scan with/without --no-labels must share content packetId");

    // 3. Merge Machine A local scan + Machine B strict packet (zero labels from B!)
    const mergedOut = path.join(homeA, ".silicon-buddy-wrapped/merged-summary.json");
    execFileSync(
      process.execPath,
      [cliPath, "--scan-only", "--home", homeA, "--year", "2026", "--include", "claude,codex", "--label", "mac-main", "--merge", pktStrictPath, "--out", mergedOut],
      { stdio: "pipe" }
    );
    const mergedRaw = fs.readFileSync(mergedOut, "utf8");
    const mergedSum = JSON.parse(mergedRaw);
    const mergedLabels = JSON.parse(fs.readFileSync(path.join(path.dirname(mergedOut), "local-labels.json"), "utf8"));

    assert.equal(mergedSum.coverage.deviceCount, 2);
    assert.deepEqual(mergedSum.coverage.deviceLabels, ["mac-main", "work-linux-strict"]);
    assert.equal(mergedSum.projects.totalProjects, 2, "Cross-OS /Users/alice/work/shared-repo and /home/bob/code/shared-repo must merge into 1 project even under --no-labels");
    assert.equal(mergedSum.rhythm.monthlyActivity[9].activeDays, 4, "Merged active days across Oct 1-4 must be 4");
    assert.equal(mergedSum.rhythm.longestStreakDays, 4, "Streak Oct 1-2 (Mac) + Oct 3-4 (Linux) must connect to 4 consecutive days");

    const byHarness = Object.fromEntries(mergedSum.harnesses.map((h) => [h.id, h]));
    assert.equal(byHarness.codex.sessions, 3, "Synced duplicate session sync-dup must deduplicate (a-s1, a-s2, sync-dup)");
    assert.equal(byHarness.codex.userTurns, 5, "Deduplicated sync-dup must keep Machine B's richer 3 turns (1 + 1 + 3 = 5)");
    assert.equal(byHarness.claude.sessions, 2);

    // Privacy check on merged summary.json vs local-labels.json
    for (const forbidden of ["shared-repo", "linux-only", "/Users/alice", "/home/bob", "TOP_SECRET_PROMPT", "sk-machine-a-secret"]) {
      assert.ok(!mergedRaw.includes(forbidden), `Merged summary.json must never contain "${forbidden}"`);
    }
    assert.ok(Object.values(mergedLabels).includes("shared-repo"), "Primary local-labels.json must recover shared-repo for the merged canonical project");

    // 4. Directory --merge <dir> --no-local + duplicate packetId deduplication
    const dirOut = path.join(transferDir, "dir-merged-summary.json");
    execFileSync(
      process.execPath,
      [cliPath, "--scan-only", "--no-local", "--home", homeA, "--year", "2026", "--merge", transferDir, "--out", dirOut],
      { stdio: "pipe" }
    );
    const dirSum = JSON.parse(fs.readFileSync(dirOut, "utf8"));
    assert.equal(dirSum.totals.sessions, 3, "Identical packetId (default + strict in same dir) must deduplicate to 3 sessions without double counting");
    assert.ok(dirSum.coverage.warnings.some((w) => w.includes("重复导入")), "Duplicate packetId must emit a clear warning");

    // 5. Self-reimport protection: exporting Machine A and merging it back into Machine A skips duplicate
    execFileSync(
      process.execPath,
      [cliPath, "--export", "--home", homeA, "--year", "2026", "--include", "codex", "--label", "mac-dup", "--out", pktAPath],
      { stdio: "pipe" }
    );
    const selfMergeOut = path.join(homeA, ".silicon-buddy-wrapped/self-merge.json");
    execFileSync(
      process.execPath,
      [cliPath, "--scan-only", "--home", homeA, "--year", "2026", "--include", "codex", "--merge", pktAPath, "--out", selfMergeOut],
      { stdio: "pipe" }
    );
    const selfSum = JSON.parse(fs.readFileSync(selfMergeOut, "utf8"));
    assert.equal(selfSum.totals.sessions, 3, "Re-importing local machine's own packet must not double-count sessions");
    assert.equal(selfSum.coverage.deviceCount, undefined, "Self-reimport skipped -> deviceCount stays 1 (omitted)");
    assert.ok(selfSum.coverage.warnings.some((w) => w.includes("完全一致")), "Self-reimport must emit transparent warning");
  } finally {
    fs.rmSync(homeA, { recursive: true, force: true });
    fs.rmSync(homeB, { recursive: true, force: true });
    fs.rmSync(transferDir, { recursive: true, force: true });
  }
});

test("Task 1: Custom public owner name renders safely across locales, stays decoupled from project redaction, and never writes to summary.json", async () => {
  const { escHtml } = await import("../src/web/export.js");
  const demo = buildDemoBundle();

  // 1. Empty owner keeps exact default copy
  const vmEmptyZh = buildViewModel({ summary: demo.summary, narrative: demo.narrative, lang: "zh", theme: "receipt", options: { customOwner: "" } });
  const vmEmptyEn = buildViewModel({ summary: demo.summary, narrative: demo.narrative, lang: "en", theme: "receipt", options: { customOwner: "   " } });
  assert.equal(vmEmptyZh.persona.ownerTag, "");
  assert.equal(vmEmptyZh.letter.title, "致亲爱的碳基搭子");
  assert.equal(vmEmptyEn.persona.ownerTag, "");
  assert.equal(vmEmptyEn.letter.title, "MEMO · CLOSING DISPATCH");

  // 2. Chinese nickname + decoupled from mosaic redaction
  const vmZh = buildViewModel({
    summary: demo.summary,
    narrative: demo.narrative,
    lang: "zh",
    theme: "receipt",
    options: { customOwner: "陈同学", privacyMode: "redact" },
  });
  assert.equal(vmZh.persona.ownerName, "陈同学");
  assert.equal(vmZh.persona.ownerTag, "陈同学 的硅基搭子");
  assert.equal(vmZh.letter.title, "致 陈同学");
  assert.equal(vmZh.projects.projects[0].redacted, true, "Project names remain redacted while owner stays visible");
  assert.equal(vmZh.headRight, `陈同学 的硅基搭子 · ${vmZh.year}`, "Card header right must reflect custom owner");
  const { getSkinHeader } = await import("../src/web/export.js");
  assert.equal(getSkinHeader("receipt", "cover", "zh", vmZh.year, { deck: vmZh.deck, ownerName: "陈同学" }).rightText, `陈同学 的硅基搭子 · ${vmZh.year}`);
  assert.ok(getSkinHeader("ink", "cover", "zh", vmZh.year, { deck: vmZh.deck, ownerName: "陈同学" }).rightText.includes("陈同学"));

  // 3. English normal & long nickname + Emoji codepoint truncation safety
  const vmEn = buildViewModel({
    summary: demo.summary,
    narrative: demo.narrative,
    lang: "en",
    theme: "receipt",
    options: { customOwner: "Alex_Chen_2026" },
  });
  assert.equal(vmEn.persona.ownerTag, "Alex_Chen_2026's Silicon Buddy");
  assert.equal(vmEn.letter.title, "Alex_Chen_2026");

  const vmEnLong = buildViewModel({
    summary: demo.summary,
    narrative: demo.narrative,
    lang: "en",
    theme: "ink",
    options: { customOwner: "SuperLongHandle_2026" },
  });
  assert.equal(vmEnLong.persona.ownerTag, "By SuperLongHandle_2026");

  const emojiOwner = "🚀".repeat(25);
  const vmEmoji = buildViewModel({
    summary: demo.summary,
    narrative: demo.narrative,
    lang: "zh",
    theme: "ink",
    options: { customOwner: emojiOwner },
  });
  assert.equal(Array.from(vmEmoji.persona.ownerName).length, 20, "Emoji owner must truncate by Unicode code points, not broken UTF-16 surrogates");
  assert.ok(!/[\uD800-\uDFFF]/.test(vmEmoji.persona.ownerName.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, "")), "No lone surrogates");

  // 4. XSS escaping & portable HTML bundling with defaultOwner
  const xssPayload = "<script>alert(1)</script>";
  const escaped = escHtml(xssPayload);
  assert.ok(!escaped.includes("<script>") && escaped.includes("&lt;script&gt;"));
  const html = buildPortableHtml({
    summary: demo.summary,
    narrative: demo.narrative,
    localLabels: demo.localLabels,
    defaultOwner: "陈同学</script>",
  });
  assert.ok(html.includes('"defaultOwner":"陈同学<\\/script>"'), "Portable HTML must safely escape defaultOwner JSON");
  assert.ok(!JSON.stringify(demo.summary).includes("陈同学"), "Owner must never mutate summary object");
});

test("Task 2: Cloud PA (Beta) adapters (Meta Muse & Grok Bot), dual-view isolation, --export --tz under TZ=UTC, and role gatekeeper", async () => {
  const { execFileSync } = await import("node:child_process");
  const { aggregateDualPaViews } = await import("../src/aggregate.mjs");
  const { buildScanPacket } = await import("../src/packet.mjs");
  const { isForbiddenSecretFile } = await import("../src/redact.mjs");
  const cliPath = path.resolve(__dirname, "../bin/cli.mjs");
  const home = mkTempHome();
  const outDir = mkTempHome();

  try {
    // 1. Local baseline harness (Codex) so we prove local-only view stays 100% pure
    writeJsonl(path.join(home, ".codex/sessions/2026/10/10/rollout-local.jsonl"), [
      { type: "session_meta", timestamp: "2026-10-10T06:00:00.000Z", payload: { id: "cx-local-1", cwd: "/Users/demo/my-local-repo" } },
      { type: "response_item", timestamp: "2026-10-10T06:01:00.000Z", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "build local app" }] } },
    ]);

    // 2. Meta Muse VM fixture (~/agents/agent-uuid-1/sessions/sess-1.jsonl)
    // Includes:
    // - session_header
    // - daytime Beijing user turn: 2026-10-10T01:30:00Z (= 09:30 Asia/Shanghai; MUST NOT count as late-night under --tz Asia/Shanghai!)
    // - late-night Beijing user turn: 2026-10-09T18:30:00Z (= 2026-10-10 02:30 Asia/Shanghai; MUST count as 02:30 on 2026-10-10!)
    // - compaction_checkpoint (MUST be skipped!)
    // - scheduler.cron at 03:55 Beijing on 2026-10-11 (2026-10-10T19:55:00Z) with usage (MUST NOT create fake active day or latestNight, but keeps usage!)
    // - runtime.self_improvement at 04:20 Beijing on 2026-10-12 (MUST be skipped!)
    const museSessionFile = path.join(home, "agents/agent-u1/sessions/muse-s1.jsonl");
    writeJsonl(museSessionFile, [
      { type: "session_header", session_id: "muse-s1", model: "llama-4-muse" },
      {
        type: "item",
        timestamp: "2026-10-10T01:30:00.000Z",
        item: { role: "user", content: "please check my morning calendar" },
      },
      {
        type: "item",
        timestamp: "2026-10-10T01:30:20.000Z",
        item: {
          role: "assistant",
          content: "Checked — you have two meetings.",
          tool_calls: [{ name: "mcp__gcal__list_events", arguments: "{}" }],
        },
      },
      {
        type: "item",
        timestamp: "2026-10-09T18:30:00.000Z",
        item: { role: "user", content: "still broken please fix my travel note" },
      },
      {
        type: "compaction_checkpoint",
        timestamp: "2026-10-10T02:00:00.000Z",
        summary: "compacted previous turns",
        item: { role: "user", content: "compacted fake turn must be ignored" },
      },
      {
        type: "item",
        source: "scheduler.cron",
        timestamp: "2026-10-10T19:55:00.000Z",
        item: {
          role: "user",
          content: "cron heartbeat check",
          usage: { input_tokens: 300, output_tokens: 100 },
        },
      },
      {
        type: "item",
        source: "runtime.self_improvement",
        timestamp: "2026-10-11T20:20:00.000Z",
        item: { role: "user", content: "background self improvement must be skipped" },
      },
    ]);

    // 3. Grok Bot fixture: Forever Box JSONL + symlinked sand-data + desktop sand-client-persistence blob + forbidden secrets
    const grokForeverFile = path.join(home, "agent-data/agent-transcripts/agent-g1/agent-g1.jsonl");
    writeJsonl(grokForeverFile, [
      { type: "hidden_wake", hidden: true, timestamp: "2026-10-14T19:45:00.000Z", role: "user", content: "hidden wake must be ignored" },
      { timestamp: "2026-10-10T03:00:00.000Z", role: "user", content: "summarize today's AI news" },
      {
        timestamp: "2026-10-10T03:00:15.000Z",
        role: "assistant",
        content: [
          { type: "tool_use", name: "mcp__web__digest", input: { q: "ai" } },
          { type: "tool_use", name: "send_message", input: { message: "Here is your digest." } },
        ],
      },
    ]);
    // Symlink sand-data -> agent-data to verify deduplication (no 2x double counting!)
    fs.symlinkSync(path.join(home, "agent-data"), path.join(home, "sand-data"));

    // Desktop sand-client-persistence cache (binary-framed JSON slice + forbidden meta/secret files)
    const persistDir = path.join(home, "Library/Application Support/Grok Bot/sand-client-persistence");
    fs.mkdirSync(persistDir, { recursive: true });
    // Forbidden secret files & account-slot blob MUST never be read
    fs.writeFileSync(path.join(home, "Library/Application Support/Grok Bot/sand-secrets.json"), JSON.stringify({ token: "GROK_SECRET_CANARY_999" }), "utf8");
    fs.writeFileSync(path.join(home, "Library/Application Support/Grok Bot/Cookies"), "GROK_COOKIE_CANARY_888", "utf8");
    fs.writeFileSync(
      path.join(persistDir, "onqw4zbomnwgszlooqxhg3djmnss4y3mnfsw45bnnvsxiyjomfrwg33vnz2c243mn52a.blob"),
      JSON.stringify({ messages: [{ role: "user", timestamp: "2026-10-10T04:00:00.000Z", content: "GROK_ACCOUNT_SLOT_CANARY" }] }),
      "utf8"
    );
    // Valid recent desktop cache slice (with binary header prefix)
    const cacheSlicePayload = JSON.stringify({
      id: "desktop-thread-1",
      messages: [
        { role: "user", timestamp: "2026-10-10T04:10:00.000Z", content: "draft a quick reply" },
        { role: "assistant", timestamp: "2026-10-10T04:10:12.000Z", tool_calls: [{ name: "send_message", arguments: JSON.stringify({ text: "Done!" }) }] },
      ],
    });
    fs.writeFileSync(
      path.join(persistDir, "recent-ui-slice.blob"),
      Buffer.concat([Buffer.from([0x00, 0x01, 0xff, 0x10]), Buffer.from(cacheSlicePayload, "utf8"), Buffer.from([0x00, 0xfe])])
    );

    assert.equal(isForbiddenSecretFile("/tmp/sand-secrets.json"), true);
    assert.equal(isForbiddenSecretFile("/tmp/Cookies"), true);
    assert.equal(isForbiddenSecretFile("/tmp/Trust Tokens"), true);

    // Run full scan in memory with explicit Asia/Shanghai timezone
    const results = await scanAllHarnesses({ homeDir: home, year: 2026, tz: "Asia/Shanghai", include: ["codex", "muse", "grokbot"] });
    const dual = aggregateDualPaViews(results, { year: 2026, timeZone: "Asia/Shanghai", isDemo: false });

    // 4. Local-only view (PA Beta OFF) MUST be 100% pure (zero Muse / Grok Bot)
    assert.equal(dual.hasPaData, true);
    assert.deepEqual(dual.summary.harnesses.map((h) => h.id), ["codex"], "PA OFF view must only include local Codex");
    assert.equal(dual.summary.totals.sessions, 1);
    assert.equal(dual.summary.eval.sample.totalAdapters, 29, "PA OFF checkup must keep 29 local adapter baseline");

    // 5. PA-enabled view (PA Beta ON) merges Muse + Grok Bot cleanly
    const paById = Object.fromEntries(dual.paSummary.harnesses.map((h) => [h.id, h]));
    assert.ok(paById.muse, "PA ON must include Meta Muse");
    assert.ok(paById.grokbot, "PA ON must include Grok Bot");
    assert.equal(paById.muse.userTurns, 2, "Muse must count 2 real user turns (skipping compaction_checkpoint, scheduler.cron, runtime.self_improvement)");
    assert.equal(paById.muse.billableNewTokens, 400, "Muse cron usage token record should be preserved without creating fake turns");
    assert.equal(paById.grokbot.sessions, 2, "Grok Bot must count 1 Forever Box JSONL (deduping symlink) + 1 desktop persistence slice");
    assert.equal(paById.grokbot.userTurns, 2, "Grok Bot must skip hidden_wake & account-slot blob");
    assert.equal(paById.grokbot.toolCalls, 1, "Grok Bot send_message must NOT inflate toolCalls (only mcp__web__digest counts)");
    assert.equal(paById.grokbot.assistantTurns, 2, "Grok Bot send_message must count as assistant reply turns");

    // Verify readable project names directly in topProjects (no ugly Project #A for PA default workspaces!)
    const projAliases = dual.paSummary.projects.topProjects.map((p) => p.alias);
    assert.ok(projAliases.includes("Muse Project"), `Expected Muse Project directly in aliases, got: ${projAliases.join(", ")}`);
    assert.ok(projAliases.includes("Grok Bot"), `Expected Grok Bot directly in aliases, got: ${projAliases.join(", ")}`);
    const vmPaAlias = buildViewModel({
      summary: dual.paSummary,
      narrative: dual.paSummary.defaultNarrative,
      localLabels: dual.paLocalLabels,
      lang: "zh",
      options: { privacyMode: "alias" },
    });
    const displayedNames = vmPaAlias.projects.projects.map((p) => p.name);
    assert.ok(displayedNames.includes("Muse Project") && displayedNames.includes("Grok Bot"), "PA projects stay clear and readable");

    // Verify cron/hidden_wake did NOT pollute latestNight or activeDays (only 2026-10-10 is active!)
    assert.equal(dual.paSummary.coverage.activeDays, 1, "Cron on Oct 11/12 & hidden wake on Oct 14 must NOT create fake active days");
    assert.equal(dual.paSummary.rhythm.latestNight?.date, "2026-10-10");
    assert.equal(dual.paSummary.rhythm.latestNight?.time, "02:30", "Latest night must be 02:30 Asia/Shanghai (not cron 03:55 or UTC 01:30)");

    // Verify zero secret leakage
    const paSerialized = JSON.stringify(dual.paSummary);
    assert.ok(!paSerialized.includes("GROK_SECRET_CANARY_999") && !paSerialized.includes("GROK_COOKIE_CANARY_888") && !paSerialized.includes("GROK_ACCOUNT_SLOT_CANARY"));

    // 6. CLI --export --tz Asia/Shanghai under TZ=UTC -> --merge --no-local under TZ=UTC
    const vmPacketPath = path.join(outDir, "muse-vm.sbw.json");
    execFileSync(
      process.execPath,
      [cliPath, "--export", "--home", home, "--year", "2026", "--include", "muse", "--label", "muse-vm", "--tz", "Asia/Shanghai", "--out", vmPacketPath],
      { stdio: "pipe", env: { ...process.env, TZ: "UTC" } }
    );
    const vmPacket = JSON.parse(fs.readFileSync(vmPacketPath, "utf8"));
    assert.equal(vmPacket.timeZone, "Asia/Shanghai", "Exported packet must record target IANA timezone");
    const museAdapter = vmPacket.adapters.find((a) => a.harness === "muse");
    assert.equal(museAdapter.mood.nightUserTurns, 1, "Under TZ=UTC with --tz Asia/Shanghai, only 02:30 Beijing counts as night (not 09:30 Beijing / 01:30 UTC)");
    assert.equal(museAdapter.tokenRecords[0].date, "2026-10-11", "2026-10-10T19:55Z is 2026-10-11 in Asia/Shanghai");

    const utcMergedSumPath = path.join(outDir, "utc-merged-summary.json");
    execFileSync(
      process.execPath,
      [cliPath, "--scan-only", "--no-local", "--home", home, "--year", "2026", "--merge", vmPacketPath, "--out", utcMergedSumPath],
      { stdio: "pipe", env: { ...process.env, TZ: "UTC" } }
    );
    const utcPaDisk = JSON.parse(fs.readFileSync(path.join(outDir, "pa-summary.json"), "utf8"));
    assert.equal(utcPaDisk.rhythm.hourCounts[9], 1, "01:30Z must bucket to hour 9 (Asia/Shanghai)");
    assert.equal(utcPaDisk.rhythm.hourCounts[2], 1, "18:30Z must bucket to hour 2 (Asia/Shanghai)");
    assert.equal(utcPaDisk.rhythm.latestNight?.time, "02:30", "Latest night must be 02:30 Asia/Shanghai even when running under TZ=UTC");

    // 7. Patch 2: unknown/background event roles must NEVER be coerced to "user" or fabricate active days
    const badPkt = buildScanPacket([
      {
        harness: "muse",
        detected: true,
        warnings: [],
        sessions: [],
        events: [
          { ts: Date.parse("2026-10-20T03:00:00.000Z"), harness: "muse", role: "cron", sessionId: "s-bg" },
          { ts: Date.parse("2026-10-21T03:00:00.000Z"), harness: "muse", sessionId: "s-unknown" },
        ],
        tokenRecords: [],
        mood: {},
        toolBreakdown: {},
        projectLabels: {},
        installedSkills: [],
        skillUsage: {},
        quirks: {},
      },
    ]);
    assert.equal(badPkt.adapters[0].events.length, 0, "Unknown/non-interactive roles must never be coerced to user in packet");
    const badAgg = aggregateResults([
      {
        harness: "muse",
        detected: true,
        warnings: [],
        sessions: [],
        events: [
          { ts: Date.parse("2026-10-20T03:00:00.000Z"), harness: "muse", role: "cron", sessionId: "s-bg" },
          { ts: Date.parse("2026-10-21T03:00:00.000Z"), harness: "muse", sessionId: "s-unknown" },
        ],
        tokenRecords: [],
      },
    ], { year: 2026 });
    assert.equal(badAgg.coverage.activeDays, 0, "Non-interactive or missing role events must never create fake active days");

    // 8. Portable single-file HTML bundles dual views cleanly with valid IIFE syntax
    const htmlWithPa = buildPortableHtml({
      summary: dual.summary,
      narrative: dual.summary.defaultNarrative,
      localLabels: dual.localLabels,
      paSummary: dual.paSummary,
      paLocalLabels: dual.paLocalLabels,
    });
    assert.ok(htmlWithPa.includes('"paSummary":') && htmlWithPa.includes("Muse Project") && htmlWithPa.includes("Grok Bot"));
    assert.ok(htmlWithPa.includes('id="paToggle"') && htmlWithPa.includes('popover="hint"'));
    const scriptMatch = htmlWithPa.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(scriptMatch, "Single-file HTML must contain inline script");
    new vm.Script(scriptMatch[1]);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test("Controlled writing engine: insights extraction, zero-slop defaults & demo, surgical sanitizer, project alias rendering, and SKILL.md metadata", async () => {
  const {
    CANONICAL_TONES,
    buildControlledDefaultNarrative,
    computeNarrativeInsights,
    lintAndNormalizeNarrative,
  } = await import("../src/narrative-engine.mjs");

  const demo = buildDemoBundle();
  assert.ok(Array.isArray(demo.summary.insights) && demo.summary.insights.length >= 4, "Demo summary must expose ranked cross-metric insights[]");
  assert.ok(demo.summary.narrativeBank?.suggestedYearKeywords?.zh?.length >= 3, "Demo summary must expose suggested ZH yearKeywords");
  assert.ok(demo.summary.narrativeBank?.suggestedYearKeywords?.en?.length >= 3, "Demo summary must expose suggested EN yearKeywords");
  assert.equal(demo.summary.narrativeBank?.allowedYearKeywords, undefined, "Demo summary must not expose misleading allowedYearKeywords");

  // 1. Built-in defaults and demo copy must pass sanitizer with 0 fixes across all 3 voices × 2 languages
  const freshDefault = buildControlledDefaultNarrative(demo.summary);
  const defaultLint = lintAndNormalizeNarrative(freshDefault, demo.summary);
  assert.deepEqual(defaultLint.fixes, [], `Built-in default narrative must pass with 0 fixes, got: ${JSON.stringify(defaultLint.fixes)}`);

  const demoLint = lintAndNormalizeNarrative(demo.narrative, demo.summary);
  assert.deepEqual(demoLint.fixes, [], `Demo narrative must pass with 0 fixes, got: ${JSON.stringify(demoLint.fixes)}`);

  // 2. Fallback grammar & edge-case guards: no "明下午", no "我是 $0", no "这一段", dynamic rolling-window wording
  const edgeSummary = structuredClone(demo.summary);
  delete edgeSummary.defaultNarrative;
  edgeSummary.period = { mode: "days", days: 30, displayKey: "30D", labelZh: "近 30 天", labelEn: "LAST 30D", fileSlug: "days-30" };
  edgeSummary.harnesses[0] = { ...edgeSummary.harnesses[0], hasTokenData: false, billableNewTokens: 0, apiEquivalentUSD: 0 };
  edgeSummary.rhythm.hourCounts = new Array(24).fill(5);
  edgeSummary.rhythm.hourCounts[15] = 180;
  edgeSummary.rhythm.hourCounts[0] = 160;
  edgeSummary.insights = computeNarrativeInsights(edgeSummary);
  const edgeDefault = buildControlledDefaultNarrative(edgeSummary);
  const edgeStr = JSON.stringify(edgeDefault);
  assert.ok(!edgeStr.includes("明下午") && !edgeStr.includes("明零点"), "Fallback must never produce broken time phrasing like 明下午");
  assert.ok(!edgeStr.includes("我是 $0") && !edgeStr.includes("I come to $0"), "Fallback must never compare a $0 non-token lead harness against paid harnesses");
  assert.ok(!edgeStr.includes("这一段"), "Fallback must use natural period phrasing instead of awkward 这一段");
  assert.ok(edgeStr.includes("这 30 天") && edgeStr.includes("last 30 days"), "Rolling 30-day window must use natural 30-day wording");

  // 3. Empty-year summary fallback must also pass cleanly with 0 fixes
  const emptySummary = structuredClone(demo.summary);
  delete emptySummary.defaultNarrative;
  emptySummary.totals = { sessions: 0, userTurns: 0, assistantTurns: 0, totalTurns: 0, estimatedActiveHours: 0, toolCalls: 0, maxConsecutiveTools: 0, uniqueProjects: 0 };
  emptySummary.coverage.activeDays = 0;
  emptySummary.harnesses = [];
  emptySummary.models = [];
  emptySummary.projects = { totalProjects: 0, oneShotSessions: 0, topProjects: [] };
  emptySummary.insights = computeNarrativeInsights(emptySummary);
  const emptyDefault = buildControlledDefaultNarrative(emptySummary);
  const emptyLint = lintAndNormalizeNarrative(emptyDefault, emptySummary);
  assert.deepEqual(emptyLint.fixes, [], `Empty-year default narrative must pass with 0 fixes, got: ${JSON.stringify(emptyLint.fixes)}`);

  // 4. Non-destructive surgical sanitizer: cleans punctuation/salutation IN-PLACE while preserving Agent creativity & guarding Card 09 attribution
  const agentRaw = {
    source: "agent-crafted",
    authorModel: "test-llm",
    defaultLang: "zh",
    defaultTone: "roast", // legacy tone key -> deadpan
    i18n: {
      zh: {
        roast: {
          yearKeyword: "造梦", // creative 2-char ZH keyword MUST be preserved (no pool prison!)
          personaTitle: "把主力项目磨透的人",
          personaBadge: "CUSTOM BADGE",
          personaSubtitle: "装了 68 个技能——常用的就那十几个", // em-dash cleaned in-place!
          coverObservation: "214 天里你大部分时候问完就走——只在 Project #A 上死磕了 912 轮！！", // em-dash + !! cleaned in-place, NOT replaced with fallback!
          closingNote: "亲爱的碳基搭子：今年我一共接了你 684 个会话，陪你走了很久。", // hard factual bug: total 684 sessions attributed to Claude (268) -> fallback
          letterSign: "替你改过 93 版的",
          highlights: ["自定义海报亮点 1", "自定义海报亮点 2"],
        },
        warm: {
          yearKeyword: "太长了不合印章", // >2 CJK chars -> invalid geometry -> fallback
          coverObservation: "214 个活跃日里，你把 912 轮集中押在 Project #A 上。",
          closingNote: "亲爱的碳基搭子：这一年我接了你 268 个会话，最晚一次停在 10 月 24 日凌晨 3 点 47 分。",
        },
      },
      en: {
        flex: {
          yearKeyword: "HUSTLE", // creative 6-letter EN keyword MUST be preserved!
          coverObservation: "214 active days — mostly in Project #A!!", // em-dash + !! -> telemetry cleans to commas & period in-place!
          closingNote: "DEAR CARBON PARTNER, — I handled 268 of your sessions across 162 days!", // salutation stripped & ! cleaned in-place!
        },
      },
    },
  };

  const linted = lintAndNormalizeNarrative(agentRaw, demo.summary);
  assert.equal(linted.narrative.defaultTone, "deadpan", "Legacy roast defaultTone must normalize to deadpan");
  assert.deepEqual(Object.keys(linted.narrative.i18n.zh), CANONICAL_TONES);

  const zhDeadpan = linted.narrative.i18n.zh.deadpan;
  const fbZhDeadpan = demo.summary.defaultNarrative.i18n.zh.deadpan;
  assert.equal(zhDeadpan.yearKeyword, "造梦", "Creative 2-char ZH keyword must be preserved");
  assert.equal(zhDeadpan.personaBadge, "CUSTOM BADGE", "Agent custom personaBadge must be preserved");
  assert.equal(zhDeadpan.personaSubtitle, "装了 68 个技能，常用的就那十几个", "Em-dash must be replaced in-place with comma");
  assert.equal(zhDeadpan.roastSummary, "214 天里你大部分时候问完就走，只在 Project #A 上死磕了 912 轮！", "Agent prose must be preserved with in-place punctuation cleanup, never nuked to fallback");
  assert.equal(zhDeadpan.letter, fbZhDeadpan.letter, "Total-session misattribution in Card 09 must still fall back");
  assert.equal(zhDeadpan.letterSign, "硅基搭子 · 本地统计", "Reject the signature together with a misattributed legacy letter");
  assert.equal(zhDeadpan.localNote, true);
  assert.deepEqual(zhDeadpan.highlights, ["自定义海报亮点 1", "自定义海报亮点 2"], "Agent highlights must be preserved");
  assert.ok(linted.fixes.some((f) => f.slot === "closingNote" && f.reason === "letter_attributes_total_sessions_to_lead"));

  // Oversized keyword falls back cleanly while valid prose stays intact
  assert.equal(linted.narrative.i18n.zh.fieldnotes.yearKeyword, demo.summary.defaultNarrative.i18n.zh.fieldnotes.yearKeyword);
  assert.ok(linted.narrative.i18n.zh.fieldnotes.roastSummary.includes("912 轮"));

  // EN telemetry: creative keyword preserved, em-dash/!!/legacy salutation cleaned in-place
  const enTel = linted.narrative.i18n.en.telemetry;
  assert.equal(enTel.yearKeyword, "HUSTLE");
  assert.equal(enTel.roastSummary, "214 active days, mostly in Project #A.");
  assert.equal(enTel.letter, "I handled 268 of your sessions across 162 days.");

  // 5. Project #A prose & project-list replacement across all 3 privacy modes (personal / alias / redact)
  // A legacy, alias-bearing draft is intentionally different from the fixed public demo.
  const aliasData = structuredClone(demo);
  delete aliasData.narrative.demoLetters;
  aliasData.narrative.i18n.zh.deadpan.letter = "在 Project #A 一起做过的改动。";
  aliasData.narrative.i18n.en.deadpan.letter = "Our work on Project #A.";
  aliasData.summary.rhythm.latestNight = { date: "2026-06-12", time: "00:02", projectAlias: "Project #A", harnessName: "Codex" };
  const vmPersonal = buildViewModel({ ...aliasData, lang: "zh", tone: "deadpan", options: { privacyMode: "personal" } });
  const vmAlias = buildViewModel({ ...aliasData, lang: "zh", tone: "deadpan", options: { privacyMode: "alias" } });
  const vmAliasEn = buildViewModel({ ...aliasData, lang: "en", tone: "deadpan", options: { privacyMode: "alias" } });
  const vmRedact = buildViewModel({ ...aliasData, lang: "zh", tone: "deadpan", options: { privacyMode: "redact" } });
  assert.ok(vmPersonal.persona.roast.includes("agent-eval-bench") && !vmPersonal.persona.roast.includes("Project #A"), "Personal mode must replace Project #A in cover copy");
  assert.ok(vmPersonal.letter.text.includes("agent-eval-bench") && !vmPersonal.letter.text.includes("Project #A"), "Personal mode must replace Project #A in letter copy");
  assert.ok(vmAlias.persona.roast.includes("神秘项目 A") && !vmAlias.persona.roast.includes("Project #A"), "ZH alias mode must render friendly 神秘项目 A in cover prose");
  assert.ok(vmAlias.letter.text.includes("神秘项目 A") && !vmAlias.letter.text.includes("Project #A"), "ZH alias mode must render friendly 神秘项目 A in letter prose");
  assert.equal(vmAlias.projects.projects[0].name, "神秘项目 A", "ZH alias mode must render 神秘项目 A on Projects card");
  assert.equal(vmAlias.milestones.metaProject, "神秘项目 A", "ZH alias mode must render 神秘项目 A on Milestones card");
  assert.ok(vmAliasEn.persona.roast.includes("Project A") && !vmAliasEn.persona.roast.includes("Project #A"), "EN alias mode must render Project A (no #) in cover prose");
  assert.ok(vmAliasEn.letter.text.includes("Project A") && !vmAliasEn.letter.text.includes("Project #A"), "EN alias mode must render Project A (no #) in letter prose");
  assert.equal(vmAliasEn.projects.projects[0].name, "Project A", "EN alias mode must render Project A (no #) on Projects card");
  assert.equal(vmAliasEn.milestones.metaProject, "Project A", "EN alias mode must render Project A (no #) on Milestones card");
  assert.ok(vmRedact.persona.roast.includes("头号项目") && !vmRedact.persona.roast.includes("Project #A"), "Redact mode must use natural phrase instead of Project #A in ZH prose");

  const { redactMosaicCells } = await import("../src/web/export.js");
  const mosaicA = redactMosaicCells("demo-a", 120, 16);
  const mosaicA2 = redactMosaicCells("demo-a", 120, 16);
  assert.deepEqual(mosaicA, mosaicA2, "Pixel-block mosaic must be deterministic for the same seed");
  assert.equal(mosaicA.rows, 4, "Standard 16px mosaic should use 4 rows of 4px pixel blocks");
  assert.ok(mosaicA.cells.length > 20 && new Set(mosaicA.cells.map((c) => c.a)).size >= 4, "Mosaic cells must have varied monochrome ink opacities");

  const vmRedactEn = buildViewModel({ ...aliasData, lang: "en", tone: "deadpan", options: { privacyMode: "redact" } });
  assert.ok(vmRedactEn.persona.roast.includes("your main repo") && !vmRedactEn.persona.roast.includes("Project #A"), "Redact mode must use natural phrase instead of Project #A in EN prose");

  // 6. SKILL.md frontmatter description must stay <= 1024 characters for Codex CLI compatibility
  const skillMd = fs.readFileSync(path.resolve(__dirname, "../SKILL.md"), "utf8");
  const fmMatch = skillMd.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(fmMatch, "SKILL.md must have YAML frontmatter");
  const descMatch = fmMatch[1].match(/description:\s*>-\n([\s\S]*?)(?:\n[a-zA-Z0-9_-]+:|\s*$)/);
  assert.ok(descMatch, "SKILL.md frontmatter must have folded description");
  const descText = descMatch[1].replace(/^\s+/gm, "").replace(/\n+/g, " ").trim();
  assert.ok(descText.length <= 1024, `SKILL.md description must be <= 1024 chars for Codex CLI, got ${descText.length}`);
});

test("Node 18+ compatibility fallbacks (SQLite python3/cli + zstd cli), share summary, and multi-style video music", async () => {
  const { openSqliteReadOnly, streamZstdJsonl } = await import("../src/adapters/utils.mjs");
  const { buildShareSummaryText } = await import("../src/web/export.js");
  const { VIDEO_EDITIONS, VIDEO_MUSIC_TRACKS, getVideoMusicLabel, resolveVideoMusicTrack } = await import("../src/web/video.js");
  const { VID_AUDIO_BANK } = await import("../src/web/video-audio-data.js");

  const home = mkTempHome();
  try {
    // 1. SQLite read-only fallback backends (python3 stdlib sqlite3 & sqlite3 CLI & graceful none)
    const dbPath = path.join(home, "compat.sqlite");
    const seedDb = new DatabaseSync(dbPath);
    seedDb.exec("CREATE TABLE items (id TEXT, score INTEGER, raw BLOB)");
    seedDb.prepare("INSERT INTO items (id, score, raw) VALUES (?, ?, ?)").run("alpha", 42, Buffer.from("hello-utf8", "utf8"));
    seedDb.prepare("INSERT INTO items (id, score, raw) VALUES (?, ?, ?)").run("beta", 99, Buffer.from('{"k":"v"}', "utf8"));
    seedDb.close();

    for (const backend of ["node", "python3", "sqlite3"]) {
      const opened = await openSqliteReadOnly(dbPath, { forceBackend: backend });
      assert.ok(opened && opened.db && !opened.error, `SQLite backend ${backend} should open cleanly: ${opened?.error}`);
      const allRows = opened.db.prepare("SELECT id, score, raw FROM items ORDER BY score ASC").all();
      assert.equal(allRows.length, 2, `Backend ${backend} should return 2 rows`);
      assert.equal(allRows[0].id, "alpha");
      assert.equal(allRows[0].score, 42);
      const raw0 = allRows[0].raw instanceof Uint8Array ? Buffer.from(allRows[0].raw).toString("utf8") : String(allRows[0].raw);
      assert.equal(raw0, "hello-utf8");
      const oneRow = opened.db.prepare("SELECT id, score FROM items WHERE id = ?").get("beta");
      assert.equal(oneRow?.id, "beta");
      assert.equal(oneRow?.score, 99);
      const missingRow = opened.db.prepare("SELECT id FROM items WHERE id = ?").get("does-not-exist");
      assert.equal(missingRow, undefined);
      opened.db.close();
    }

    const noneOpened = await openSqliteReadOnly(dbPath, { forceBackend: "none" });
    assert.ok(noneOpened && noneOpened.error && !noneOpened.db, "Missing SQLite backend must return graceful error object without throwing");

    // 2. Zstd streaming fallback (node built-in + zstd CLI + graceful none)
    const zstdPath = path.join(home, "compat.jsonl.zstd");
    const sampleJsonl = `${JSON.stringify({ type: "session", id: "z1" })}\n${JSON.stringify({ type: "msg", text: "ok" })}\n`;
    fs.writeFileSync(zstdPath, zlib.zstdCompressSync(Buffer.from(sampleJsonl, "utf8")));

    const nodeObjs = [];
    await streamZstdJsonl(zstdPath, (o) => nodeObjs.push(o), { forceBackend: "node" });
    assert.equal(nodeObjs.length, 2);
    assert.equal(nodeObjs[0].id, "z1");

    const cliObjs = [];
    await streamZstdJsonl(zstdPath, (o) => cliObjs.push(o), { forceBackend: "cli" });
    assert.equal(cliObjs.length, 2);
    assert.equal(cliObjs[1].text, "ok");

    await assert.rejects(() => streamZstdJsonl(zstdPath, () => {}, { forceBackend: "none" }), /zstd/);

    // 3. package.json Node 18+ engines & npm files whitelist
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../package.json"), "utf8"));
    assert.match(pkg.engines.node, />=18\./, "package.json must allow Node >= 18");
    assert.ok(Array.isArray(pkg.files) && pkg.files.includes("bin/") && pkg.files.includes("src/"), "package.json must declare clean npm files list");

    // 4. Share summary text (ZH/EN + hideCost + hideSource + customOwner)
    const demo = buildDemoBundle();
    const vmZh = buildViewModel({ summary: demo.summary, narrative: demo.narrative, lang: "zh", options: { customOwner: "陈同学" } });
    const shareZh = buildShareSummaryText(vmZh);
    assert.ok(shareZh.includes("陈同学 的硅基搭子") && shareZh.includes("lonelymoon87/silicon-buddy-wrapped") && !shareZh.includes("npx ") && shareZh.includes("$2,847"));

    const vmHide = buildViewModel({ summary: demo.summary, narrative: demo.narrative, lang: "en", options: { hideCost: true, hideSource: true } });
    const shareEnHidden = buildShareSummaryText(vmHide);
    assert.ok(!shareEnHidden.includes("$2,846") && !shareEnHidden.includes("lonelymoon87/silicon-buddy-wrapped") && shareEnHidden.includes("#SiliconBuddy"));

    // 5. Core studio CC-BY video music bank (all 8 tracks) & 3 pacing editions
    assert.equal(VIDEO_MUSIC_TRACKS.length, 9, "Should expose auto + all 8 Core CC-BY studio music styles");
    assert.equal(VIDEO_EDITIONS.length, 3, "Should expose 3 selectable pacing/motion editions (kinetic / cinema / snappy)");
    for (const tid of ["lofi", "synthwave", "electro", "indie", "guofeng", "bossa", "shuffle", "minimal"]) {
      const tr = VID_AUDIO_BANK[tid];
      assert.ok(
        tr && ["CC-BY-3.0", "CC-BY-4.0"].includes(tr.license) && tr.title && tr.artist && tr.bpm >= 75 && tr.b64 && tr.b64.length > 10000,
        `Embedded CC-BY track ${tid} must be present`
      );
    }
    assert.equal(resolveVideoMusicTrack("auto", "receipt"), "lofi");
    assert.equal(resolveVideoMusicTrack("auto", "ink"), "synthwave");
    assert.equal(resolveVideoMusicTrack("auto", "acid"), "electro");
    assert.equal(resolveVideoMusicTrack("auto", "risograph"), "indie");
    assert.equal(resolveVideoMusicTrack("auto", "guofeng"), "guofeng");
    assert.equal(resolveVideoMusicTrack("minimal", "receipt"), "minimal");
    assert.equal(resolveVideoMusicTrack("bossa", "receipt"), "bossa");
    assert.equal(resolveVideoMusicTrack("shuffle", "receipt"), "shuffle");
    assert.equal(resolveVideoMusicTrack("custom", "receipt"), "custom");
    assert.ok(/深夜吉他/.test(getVideoMusicLabel("auto", "ink", false)));
    assert.ok(/红墙/.test(getVideoMusicLabel("auto", "guofeng", false)));
    assert.ok(getVideoMusicLabel("custom", "receipt", true, "my-track.mp3").includes("my-track.mp3"));
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("Static audit: scanner, CLI, and plugin host code contain zero outbound network calls", () => {
  const root = path.resolve(__dirname, "..");
  const filesToAudit = [
    path.join(root, "bin/cli.mjs"),
    path.join(root, "src/node-version.mjs"),
    path.join(root, "src/open-browser.mjs"),
    path.join(root, "src/aggregate.mjs"),
    path.join(root, "src/narrative-engine.mjs"),
    path.join(root, "src/packet.mjs"),
    path.join(root, "src/pricing.mjs"),
    path.join(root, "src/redact.mjs"),
    path.join(root, "src/checkup-preview.mjs"),
    path.join(root, "plugins/silicon-buddy-wrapped/bin/cli.mjs"),
    path.join(root, "packages/dsh/lib/index.js"),
    path.join(root, "packages/dsh/lib/core-bridge.js"),
    ...fs
      .readdirSync(path.join(root, "src/adapters"))
      .filter((f) => f.endsWith(".mjs"))
      .map((f) => path.join(root, "src/adapters", f)),
  ];

  for (const f of filesToAudit) {
    assert.ok(fs.existsSync(f), `Required audited file is missing: ${f}`);
    const code = fs.readFileSync(f, "utf8");
    assert.ok(!/\bfetch\s*\(/.test(code), `${f} must not call fetch()`);
    assert.ok(!/\bhttps?\.(get|request)\s*\(/.test(code), `${f} must not make outbound HTTP requests`);
    assert.ok(!/\bnew\s+WebSocket\s*\(/.test(code), `${f} must not open WebSocket connections`);
    assert.ok(!/node:https|node:dgram|node:tls|node:net/.test(code), `${f} must not import outbound network modules`);
  }
});

test("Tone order defaults to fieldnotes, Card 06 uses 核心项目榜, and Palace Red (guofeng) aligns all 9 classical titles across headers, view model, and video chapters", async () => {
  const { CANONICAL_TONES, DEFAULT_TONE, normalizeToneKey: engineNormTone } = await import("../src/narrative-engine.mjs");
  const {
    CARD_IDS,
    CARD_META,
    SKIN_SPECS,
    TONE_KEYS,
    getSkinHeader,
    getToneOptions,
    normalizeToneKey,
  } = await import("../src/web/export.js");
  await import("../src/web/themes-art.js");
  const { getVideoChapters } = await import("../src/web/video.js");

  // 1. Canonical tone order & default = fieldnotes
  assert.deepEqual(CANONICAL_TONES, ["fieldnotes", "telemetry", "deadpan"]);
  assert.deepEqual(TONE_KEYS, ["fieldnotes", "telemetry", "deadpan"]);
  assert.equal(DEFAULT_TONE, "fieldnotes");
  assert.equal(engineNormTone(), "fieldnotes");
  assert.equal(engineNormTone("unknown"), "fieldnotes");
  assert.equal(normalizeToneKey(), "fieldnotes");
  assert.equal(normalizeToneKey("unknown"), "fieldnotes");
  assert.equal(getToneOptions({}, {}).defaultTone, "fieldnotes");

  const demo = buildDemoBundle();
  assert.equal(demo.narrative.defaultTone, "fieldnotes");
  assert.equal(getToneOptions(demo.narrative, demo.summary).defaultTone, "fieldnotes");
  const vmDefaultTone = buildViewModel({ summary: demo.summary, narrative: demo.narrative, lang: "zh", theme: "receipt" });
  assert.equal(vmDefaultTone.tone, "fieldnotes");

  const indexHtml = fs.readFileSync(path.resolve(__dirname, "../src/web/index.html"), "utf8");
  const idxFieldnotes = indexHtml.indexOf('id="toneFieldnotesBtn"');
  const idxTelemetry = indexHtml.indexOf('id="toneTelemetryBtn"');
  const idxDeadpan = indexHtml.indexOf('id="toneDeadpanBtn"');
  assert.ok(idxFieldnotes > 0 && idxFieldnotes < idxTelemetry && idxTelemetry < idxDeadpan, "index.html tone buttons must follow fieldnotes -> telemetry -> deadpan");
  assert.match(indexHtml, /id="toneFieldnotesBtn"[^>]*class="seg-btn active"[^>]*aria-pressed="true"/);

  // 2. Card 06 generic Chinese name = 核心项目榜 (EN stays Project Roll Call)
  assert.equal(CARD_META.projects.kicker, "PROJECTS · 核心项目榜");
  assert.equal(SKIN_SPECS.acid.kickerMap.zh.projects.kicker, "核心项目榜");
  assert.equal(SKIN_SPECS.risograph.kickerMap.zh.projects.kicker, "核心项目榜");
  assert.equal(vmDefaultTone.projects.title, "核心项目榜");
  const vmEn = buildViewModel({ summary: demo.summary, narrative: demo.narrative, lang: "en", theme: "receipt" });
  assert.equal(vmEn.projects.title, "Project Roll Call");
  const chReceipt = getVideoChapters(false, "receipt");
  assert.ok(chReceipt.some((c) => c.label === "核心项目榜"), "Receipt video chapters must use 核心项目榜");

  // 3. Palace Red (guofeng) 9 cards classical scroll titles & internal titles
  const expectedGuofengZh = {
    cover: "人物志",
    sbti: "御批品鉴",
    receipt: "户部钱粮簿",
    arena: "群英谱",
    models: "天工神机榜",
    projects: "工部营建录",
    toolkit: "百工秘籍志",
    milestones: "寅夜记事历",
    letter: "尺素手札",
  };
  const cnNums = ["壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖"];
  CARD_IDS.forEach((cid, i) => {
    assert.equal(SKIN_SPECS.guofeng.kickerMap.zh[cid], expectedGuofengZh[cid], `guofeng kickerMap.zh.${cid}`);
    const hd = getSkinHeader("guofeng", cid, "zh", demo.summary.year, { deck: CARD_IDS });
    assert.equal(hd.kickerText, `卷${cnNums[i]} · ${expectedGuofengZh[cid]}`, `guofeng header for ${cid}`);
  });

  const vmGf = buildViewModel({ summary: demo.summary, narrative: demo.narrative, lang: "zh", theme: "guofeng" });
  assert.equal(vmGf.sbti.headerTitle, "御批品鉴");
  assert.equal(vmGf.sbti.coverBandKicker, "SBTI · 御批品鉴");
  assert.equal(vmGf.receipt.storeBrand, "户部算力钱粮簿");
  assert.equal(vmGf.arena.title, "群英谱");
  assert.equal(vmGf.models.title, "天工神机榜");
  assert.equal(vmGf.projects.title, "工部营建录");
  assert.equal(vmGf.toolkit.title, "百工秘籍志");
  assert.equal(vmGf.milestones.title, "寅夜记事历");
  assert.equal(vmGf.letter.title, "尺素手札");
  assert.equal(vmGf.letter.postmarkSub, "尺素手札");

  const chGf = getVideoChapters(false, "guofeng");
  assert.deepEqual(
    chGf.map((c) => c.label),
    ["人物志", "御批品鉴", "户部钱粮簿", "群英谱 & 天工神机榜", "工部营建录", "百工秘籍志", "寅夜记事历", "尺素手札"]
  );
});

test("Narrative engine anti-convergence regressions: signal separation, fallback guards, sanitizer attribution/shape/salutation, CLI missing --narrative, and SKILL.md", async () => {
  const { spawnSync } = await import("node:child_process");
  const {
    ALLOWED_YEAR_KEYWORDS,
    YEAR_KEYWORD_POOLS,
    buildControlledDefaultNarrative,
    buildNarrativeBank,
    computeNarrativeInsights,
    lintAndNormalizeNarrative,
    selectPosterHighlights,
  } = await import("../src/narrative-engine.mjs");

  const demo = buildDemoBundle();

  // 1. Single-project (totalProjects = 1) & dispersed multi-project (totalProjects = 25, topProjPct = 8%)
  const singleProjSummary = structuredClone(demo.summary);
  delete singleProjSummary.defaultNarrative;
  singleProjSummary.totals.sessions = 80;
  singleProjSummary.totals.userTurns = 400;
  singleProjSummary.rhythm.longestStreakDays = 3;
  singleProjSummary.projects = {
    totalProjects: 1,
    oneShotSessions: 50,
    topProjects: [{ alias: "Project #A", hash: "p1", sessions: 60, userTurns: 400, activeDays: 20, primaryHarness: "Claude" }],
  };
  singleProjSummary.insights = computeNarrativeInsights(singleProjSummary);
  assert.ok(!singleProjSummary.insights.some((x) => x.id === "oneturn_vs_deepfocus"), "Single-project summary must not trigger oneturn_vs_deepfocus");
  const singleDef = buildControlledDefaultNarrative(singleProjSummary);
  const singleStr = JSON.stringify(singleDef);
  assert.ok(!singleStr.includes("路过 1 个项目") && !singleStr.includes("耐心留给了同一个地方") && !singleStr.includes("The patience went into"));
  assert.ok(!singleStr.includes("亲爱的碳基搭子："), "Fallback letter body must not duplicate Card 09 salutation header");
  assert.ok(!/[—–!！]/.test(JSON.stringify(singleDef.i18n)), "Single-project fallback must not contain em-dashes or exclamation marks");
  assert.deepEqual(lintAndNormalizeNarrative(singleDef, singleProjSummary).fixes, []);

  const dispersedSummary = structuredClone(demo.summary);
  delete dispersedSummary.defaultNarrative;
  dispersedSummary.totals.sessions = 100;
  dispersedSummary.totals.userTurns = 1000;
  dispersedSummary.rhythm.longestStreakDays = 3;
  dispersedSummary.projects = {
    totalProjects: 25,
    oneShotSessions: 65,
    topProjects: [{ alias: "Project #A", hash: "p1", sessions: 12, userTurns: 80, activeDays: 10, primaryHarness: "Claude" }],
  };
  dispersedSummary.insights = computeNarrativeInsights(dispersedSummary);
  assert.ok(!dispersedSummary.insights.some((x) => x.id === "oneturn_vs_deepfocus"), "Dispersed multi-project (topProjPct = 8%) must not trigger oneturn_vs_deepfocus");
  const dispersedDef = buildControlledDefaultNarrative(dispersedSummary);
  const dispersedStr = JSON.stringify(dispersedDef);
  assert.ok(!dispersedStr.includes("路过") && !dispersedStr.includes("耐心留给了同一个地方") && !dispersedStr.includes("The patience went into"));
  assert.ok(!/[—–!！]/.test(JSON.stringify(dispersedDef.i18n)));
  assert.deepEqual(lintAndNormalizeNarrative(dispersedDef, dispersedSummary).fixes, []);

  // 2. Independent signalTypes for top_project_concentration & skills_installed_vs_used; oneturn_vs_deepfocus suppresses duplicate top_project_concentration
  assert.ok(YEAR_KEYWORD_POOLS.top_project_concentration && YEAR_KEYWORD_POOLS.skills_installed_vs_used);
  assert.ok(ALLOWED_YEAR_KEYWORDS.zh.has(YEAR_KEYWORD_POOLS.top_project_concentration.zh[0]));
  assert.ok(ALLOWED_YEAR_KEYWORDS.en.has(YEAR_KEYWORD_POOLS.skills_installed_vs_used.en[0]));

  const concSummary = structuredClone(demo.summary);
  delete concSummary.defaultNarrative;
  concSummary.totals.sessions = 100;
  concSummary.totals.userTurns = 500;
  concSummary.rhythm.longestStreakDays = 3;
  concSummary.rhythm.hourCounts = new Array(24).fill(5);
  concSummary.eval.metrics.nightDriftRatio = 1.0;
  concSummary.skills = { installedCount: 30, usedCount: 5, totalInvocations: 12, topSkills: [] };
  concSummary.projects = {
    totalProjects: 6,
    oneShotSessions: 20,
    topProjects: [{ alias: "Project #A", hash: "p1", sessions: 40, userTurns: 200, activeDays: 25, primaryHarness: "Claude" }],
  };
  const concInsights = computeNarrativeInsights(concSummary);
  concSummary.insights = concInsights;
  const topConc = concInsights.find((x) => x.id === "top_project_concentration");
  const skillsIns = concInsights.find((x) => x.id === "skills_installed_vs_used");
  assert.equal(topConc?.signalType, "top_project_concentration");
  assert.equal(skillsIns?.signalType, "skills_installed_vs_used");
  const concBank = buildNarrativeBank(concSummary, concInsights);
  assert.ok(concBank.suggestedYearKeywords.zh.length >= 4 && concBank.suggestedYearKeywords.en.length >= 4);
  const concDef = buildControlledDefaultNarrative(concSummary);
  assert.ok(!JSON.stringify(concDef).includes("路过") && !JSON.stringify(concDef).includes("耐心留给了同一个地方"));
  assert.ok(!/[—–!！]/.test(JSON.stringify(concDef.i18n)));
  assert.deepEqual(lintAndNormalizeNarrative(concDef, concSummary).fixes, []);

  const oneTurnSummary = structuredClone(concSummary);
  oneTurnSummary.projects.oneShotSessions = 65; // 65% one-shot + 40% topProj -> high strength (93)
  const otInsights = computeNarrativeInsights(oneTurnSummary);
  oneTurnSummary.insights = otInsights;
  const ot = otInsights.find((x) => x.id === "oneturn_vs_deepfocus");
  assert.ok(ot, "High one-shot + concentrated #1 project should trigger oneturn_vs_deepfocus");
  assert.equal(ot.strength, 93);
  assert.ok(ot.factZh.includes("没有第二轮用户输入") && !ot.factZh.includes("关窗") && !ot.factZh.includes("多数"));
  assert.ok(ot.factEn.includes("had no second user turn"));
  assert.ok(!otInsights.some((x) => x.id === "top_project_concentration"), "oneturn_vs_deepfocus must suppress duplicate top_project_concentration");
  const otDef = buildControlledDefaultNarrative(oneTurnSummary);
  const otStr = JSON.stringify(otDef);
  assert.ok(otStr.includes("没有第二轮") && !otStr.includes("多数") && !otStr.includes("关窗") && !otStr.includes("Mostly One Prompt") && !otStr.includes("The patience went into"));
  assert.ok(!/[—–!！]/.test(JSON.stringify(otDef.i18n)));
  assert.deepEqual(lintAndNormalizeNarrative(otDef, oneTurnSummary).fixes, []);

  // Contrast signals (e.g. sessions_vs_apiequiv 92, oneturn_vs_deepfocus 84) outrank generic longest_streak (82) and peak_bimodal (81)
  const midOneTurnSummary = structuredClone(oneTurnSummary);
  midOneTurnSummary.projects.oneShotSessions = 50; // 50% one-shot
  midOneTurnSummary.projects.topProjects[0].userTurns = 150; // 30% topProj -> mid strength (84)
  midOneTurnSummary.rhythm.longestStreakDays = 35; // >=30d -> strength 82
  midOneTurnSummary.rhythm.longestStreakStart = "2026-09-01";
  midOneTurnSummary.rhythm.longestStreakEnd = "2026-10-05";
  midOneTurnSummary.rhythm.hourCounts[15] = 100;
  midOneTurnSummary.rhythm.hourCounts[23] = 80; // bimodal -> strength 81
  const midInsights = computeNarrativeInsights(midOneTurnSummary);
  midOneTurnSummary.insights = midInsights;
  const midOt = midInsights.find((x) => x.id === "oneturn_vs_deepfocus");
  const midStreak = midInsights.find((x) => x.id === "longest_streak");
  const midBimodal = midInsights.find((x) => x.id === "peak_bimodal");
  assert.equal(midOt?.strength, 84);
  assert.equal(midStreak?.strength, 82);
  assert.equal(midBimodal?.strength, 81);
  assert.ok(
    midInsights.indexOf(midOt) < midInsights.indexOf(midStreak) &&
      midInsights.indexOf(midStreak) < midInsights.indexOf(midBimodal),
    "oneturn_vs_deepfocus (84) must rank ahead of longest_streak (82) and peak_bimodal (81)"
  );
  const midDef = buildControlledDefaultNarrative(midOneTurnSummary);
  assert.equal(midDef.i18n.zh.deadpan.personaBadge, "SELECTIVE FOCUS", "mid-band oneturn_vs_deepfocus (84) outranks peak_bimodal (81)");

  // Stronger contrast signal (sessions_vs_apiequiv 92) still beats mid-band oneturn_vs_deepfocus (84) in deadpan cover
  const splitStackSummary = structuredClone(midOneTurnSummary);
  splitStackSummary.tokens.apiEquivalentUSD = 400;
  splitStackSummary.harnesses = [
    { ...splitStackSummary.harnesses[0], id: "cursor", name: "Cursor", sessions: 70, apiEquivalentUSD: 80, hasTokenData: true },
    { ...splitStackSummary.harnesses[1], id: "claude-code", name: "Claude Code", sessions: 30, apiEquivalentUSD: 320, hasTokenData: true },
  ];
  const splitInsights = computeNarrativeInsights(splitStackSummary);
  splitStackSummary.insights = splitInsights;
  assert.equal(splitInsights[0]?.id, "sessions_vs_apiequiv");
  const splitDef = buildControlledDefaultNarrative(splitStackSummary);
  assert.equal(splitDef.i18n.zh.deadpan.personaBadge, "SPLIT STACK", "deadpan fallback must follow insight strength order instead of hardcoding oneTurn first");
  assert.equal(splitDef.i18n.en.deadpan.personaBadge, "SPLIT STACK", "EN deadpan fallback must follow insight strength order");

  // selectPosterHighlights deduplicates by signalType as well as card
  const dupSignalHighlights = selectPosterHighlights(
    oneTurnSummary,
    [
      { id: "a", card: "arena", signalType: "sessions_vs_apiequiv", factZh: "事实 A", factEn: "Fact A" },
      { id: "b", card: "models", signalType: "sessions_vs_apiequiv", factZh: "事实 B", factEn: "Fact B" },
      { id: "c", card: "cover", signalType: "peak_bimodal", factZh: "事实 C", factEn: "Fact C" },
    ],
    "zh"
  );
  assert.equal(dupSignalHighlights.length, 3);
  assert.ok(dupSignalHighlights.includes("事实 A") && dupSignalHighlights.includes("事实 C") && !dupSignalHighlights.includes("事实 B"));

  // Card 09 fallback letter: do not substitute global totals when sender count is 0, and require matching maxConsecutiveHarness
  const zeroSenderSummary = structuredClone(demo.summary);
  delete zeroSenderSummary.defaultNarrative;
  delete zeroSenderSummary.insights;
  zeroSenderSummary.harnesses[0] = { ...zeroSenderSummary.harnesses[0], sessions: 0, activeDays: 0 };
  zeroSenderSummary.foreman.maxConsecutiveTools = 88;
  zeroSenderSummary.foreman.maxConsecutiveHarness = "Codex";
  const zeroSenderDef = buildControlledDefaultNarrative(zeroSenderSummary);
  assert.ok(!zeroSenderDef.i18n.zh.fieldnotes.letter.includes("684"), "Zero-session sender must not silently substitute global total sessions");
  assert.ok(!zeroSenderDef.i18n.zh.fieldnotes.letter.includes("214"), "Zero-day sender must not silently substitute global activeDays");
  assert.ok(!zeroSenderDef.i18n.zh.fieldnotes.letter.includes("88 步"), "Sender letter must not claim another harness's maxConsecutiveTools");

  // 3. lintAndNormalizeNarrative: (a) unwrapped root shapes, (b) session-unit attribution guard, (c) EN salutation word boundary
  const rootTonesRaw = {
    defaultLang: "zh",
    fieldnotes: {
      title: "根节点田野标题",
      subtitle: "你今年一直守在同一条主线上",
      coverObservation: "根节点 fieldnotes 正文保留。",
      closingNote: "今年我接了你 268 个会话。",
    },
    telemetry: {
      personaTitle: "根节点实录标题",
      personaSubtitle: "你跨 5 款工具跑完 684 场会话",
      coverObservation: "根节点 telemetry 正文保留。",
      closingNote: "今年我接了你 268 个会话。",
    },
    deadpan: {
      personaTitle: "根节点冷面标题",
      personaSubtitle: "下午三点和晚上十点各有一波高峰",
      coverObservation: "根节点 deadpan 正文保留。",
      closingNote: "今年我接了你 268 个会话。",
    },
  };
  const lintRootTones = lintAndNormalizeNarrative(rootTonesRaw, demo.summary);
  assert.equal(lintRootTones.narrative.i18n.zh.fieldnotes.personaTitle, "根节点田野标题");
  assert.equal(lintRootTones.narrative.i18n.zh.fieldnotes.personaSubtitle, "你今年一直守在同一条主线上");
  assert.equal(lintRootTones.narrative.i18n.zh.fieldnotes.roastSummary, "根节点 fieldnotes 正文保留。");
  assert.equal(lintRootTones.narrative.i18n.zh.telemetry.personaTitle, "根节点实录标题");
  assert.equal(lintRootTones.narrative.i18n.zh.deadpan.personaTitle, "根节点冷面标题");

  const langRootRaw = {
    defaultLang: "zh",
    zh: {
      fieldnotes: {
        personaTitle: "无外层 i18n 的标题",
        personaSubtitle: "你这 30 天节奏很稳",
        coverObservation: "无外层 i18n 的观察正文保留。",
        closingNote: "这段时间我接了你 268 个会话。",
      },
    },
  };
  const lintLangRoot = lintAndNormalizeNarrative(langRootRaw, demo.summary);
  assert.equal(lintLangRoot.narrative.i18n.zh.fieldnotes.personaTitle, "无外层 i18n 的标题");
  assert.equal(lintLangRoot.narrative.i18n.zh.fieldnotes.roastSummary, "无外层 i18n 的观察正文保留。");

  const attrSummary = structuredClone(demo.summary);
  delete attrSummary.defaultNarrative;
  delete attrSummary.insights;
  attrSummary.totals.sessions = 68;
  attrSummary.harnesses = [
    { ...demo.summary.harnesses[0], sessions: 30 },
    { ...demo.summary.harnesses[1], sessions: 38 },
  ];
  const attrFallback = buildControlledDefaultNarrative(attrSummary);
  for (const okLetter of [
    "今年我们在主项目上一起磨了 684 轮，配合很顺。",
    "本机一共装了 68 个技能，常用的就那十几个。",
    "最晚一次停在 10 月 24 日凌晨 3 点，屏幕还亮着。",
    "全端合计 68 场会话，我在其中陪你推完了主线改动。",
  ]) {
    const res = lintAndNormalizeNarrative({ defaultLang: "zh", i18n: { zh: { fieldnotes: { closingNote: okLetter } } } }, attrSummary);
    assert.equal(res.narrative.i18n.zh.fieldnotes.letter, okLetter, `Safe letter must be preserved: ${okLetter}`);
    assert.ok(!res.fixes.some((f) => f.reason === "letter_attributes_total_sessions_to_lead"));
  }
  const badLetterRes = lintAndNormalizeNarrative(
    { defaultLang: "zh", i18n: { zh: { fieldnotes: { closingNote: "今年我一共接了你 68 个会话，有事随时开窗。" } } } },
    attrSummary
  );
  assert.equal(badLetterRes.narrative.i18n.zh.fieldnotes.letter, attrFallback.i18n.zh.fieldnotes.letter);
  assert.ok(badLetterRes.fixes.some((f) => f.slot === "closingNote" && f.reason === "letter_attributes_total_sessions_to_lead"));

  const friendshipRes = lintAndNormalizeNarrative(
    { defaultLang: "en", i18n: { en: { fieldnotes: { closingNote: "Dear friendship built over time across 268 sessions." } } } },
    demo.summary
  );
  assert.equal(friendshipRes.narrative.i18n.en.fieldnotes.letter, "Dear friendship built over time across 268 sessions.");
  assert.ok(!friendshipRes.fixes.some((f) => f.reason === "stripped_legacy_salutation"));

  // 4. CLI --html --summary <valid> --narrative <nonexistent> exits non-zero with error message
  const cliPath = path.resolve(__dirname, "../bin/cli.mjs");
  const tmpDir = mkTempHome();
  try {
    const validSummaryPath = path.join(tmpDir, "summary.json");
    const missingNarrPath = path.join(tmpDir, "does-not-exist-narrative.json");
    const outHtmlPath = path.join(tmpDir, "out.html");
    fs.writeFileSync(validSummaryPath, JSON.stringify(stripSummaryForDisk(demo.summary)), "utf8");
    const proc = spawnSync(
      process.execPath,
      [cliPath, "--html", "--no-open", "--summary", validSummaryPath, "--narrative", missingNarrPath, "--out", outHtmlPath],
      { encoding: "utf8" }
    );
    assert.notEqual(proc.status, 0, "Missing --narrative path must return non-zero exit code");
    assert.ok((proc.stderr + proc.stdout).trim().length > 0, "Missing --narrative must print an error message");
    assert.ok(!fs.existsSync(outHtmlPath), "Missing --narrative must not silently write fallback HTML");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 5. SKILL.md anti-convergence assertions
  const skillMd = fs.readFileSync(path.resolve(__dirname, "../SKILL.md"), "utf8");
  assert.ok(!skillMd.includes("你路过 121 个仓库"), "SKILL.md must not include the hardcoded anchor example");
  assert.ok(!skillMd.includes("全程见证者"), "SKILL.md must not use banned word 见证 in telemetry guidance");
  const modeDMatch = skillMd.match(/##\s+Mode D[\s\S]*?(?=\n##\s+|$)/);
  assert.ok(modeDMatch && modeDMatch[0].includes("--narrative"), "SKILL.md Mode D must explicitly pass --narrative");
});

test("Copy architecture overhaul: senderDossier isolation, buildNarrativeInput whitelist, light/steady insights, Mode D blacklist CLI, duplicate-noun sanitizer, zero-之人 fallback, Card 01 kicker, and SKILL.md", async () => {
  const { spawnSync } = await import("node:child_process");
  const { aggregateResults, stripSummaryForDisk } = await import("../src/aggregate.mjs");
  const {
    ALLOWED_YEAR_KEYWORDS,
    YEAR_KEYWORD_POOLS,
    buildControlledDefaultNarrative,
    buildNarrativeInput,
    computeNarrativeInsights,
    lintAndNormalizeNarrative,
  } = await import("../src/narrative-engine.mjs");
  const { CARD_META, CARD_META_EN, SKIN_SPECS } = await import("../src/web/export.js");
  const { getVideoChapters } = await import("../src/web/video.js");

  // 1. senderDossier single-source accuracy & multi-tool attribution isolation
  //    harnesses[0] = Claude Code (daytime only, peaks on 2026-04-10 in projA, longest session 24 turns / 19 tools)
  //    harnesses[1] = Codex (owns the ONLY late-night event at 03:42 on 2026-04-12 in projB + higher API USD!)
  const makeTs = (iso) => Date.parse(iso);
  const claudeEvents = [];
  for (let i = 0; i < 12; i++) {
    claudeEvents.push({
      ts: makeTs(`2026-04-10T10:${String(i).padStart(2, "0")}:00+08:00`),
      role: "user",
      harness: "claude",
      sessionId: "cl-peak-1",
      projectHash: "hash-a",
    });
  }
  for (let i = 0; i < 6; i++) {
    claudeEvents.push({
      ts: makeTs(`2026-04-10T15:${String(i).padStart(2, "0")}:00+08:00`),
      role: "user",
      harness: "claude",
      sessionId: "cl-peak-2",
      projectHash: "hash-a",
    });
  }
  for (let i = 0; i < 24; i++) {
    claudeEvents.push({
      ts: makeTs(`2026-03-15T14:${String(i).padStart(2, "0")}:00+08:00`),
      role: "user",
      harness: "claude",
      sessionId: "cl-long",
      projectHash: "hash-c",
    });
  }
  // Note: 2026-03-15 has 24 user turns in 1 session -> Claude's own peak day is 2026-03-15 (24 turns, hash-c),
  // whereas on 2026-04-12 Codex has 35 turns + a 03:42 late-night event -> global busiestDay is 2026-04-12 & global latestNight is Codex!
  const codexEvents = [
    {
      ts: makeTs("2026-04-12T03:42:00+08:00"),
      role: "user",
      harness: "codex",
      sessionId: "cx-night",
      projectHash: "hash-b",
    },
  ];
  for (let i = 0; i < 34; i++) {
    codexEvents.push({
      ts: makeTs(`2026-04-12T16:${String(i).padStart(2, "0")}:00+08:00`),
      role: "user",
      harness: "codex",
      sessionId: "cx-day",
      projectHash: "hash-b",
    });
  }

  const trapSummary = aggregateResults(
    [
      {
        harness: "claude",
        detected: true,
        sessions: [
          { id: "cl-early", harness: "claude", startedAt: makeTs("2026-02-02T09:30:00+08:00"), userTurns: 4, assistantTurns: 4, toolCalls: 12, maxConsecutiveTools: 5, projectHash: "hash-a", hasTokenData: true, models: { "claude-sonnet-4": 4 } },
          { id: "cl-long", harness: "claude", startedAt: makeTs("2026-03-15T14:00:00+08:00"), userTurns: 24, assistantTurns: 24, toolCalls: 95, maxConsecutiveTools: 19, projectHash: "hash-c", hasTokenData: true, models: { "claude-sonnet-4": 24 } },
          { id: "cl-peak-1", harness: "claude", startedAt: makeTs("2026-04-10T10:00:00+08:00"), userTurns: 12, assistantTurns: 12, toolCalls: 30, maxConsecutiveTools: 8, projectHash: "hash-a", hasTokenData: true, models: { "claude-sonnet-4": 12 } },
          { id: "cl-peak-2", harness: "claude", startedAt: makeTs("2026-04-10T15:00:00+08:00"), userTurns: 6, assistantTurns: 6, toolCalls: 15, maxConsecutiveTools: 4, projectHash: "hash-a", hasTokenData: true, models: { "claude-sonnet-4": 6 } },
          { id: "cl-extra-1", harness: "claude", startedAt: makeTs("2026-04-11T11:00:00+08:00"), userTurns: 3, assistantTurns: 3, toolCalls: 6, maxConsecutiveTools: 2, projectHash: "hash-a", hasTokenData: true, models: { "claude-sonnet-4": 3 } },
          { id: "cl-extra-2", harness: "claude", startedAt: makeTs("2026-04-13T11:00:00+08:00"), userTurns: 3, assistantTurns: 3, toolCalls: 6, maxConsecutiveTools: 2, projectHash: "hash-a", hasTokenData: true, models: { "claude-sonnet-4": 3 } },
        ],
        events: [
          { ts: makeTs("2026-02-02T09:30:00+08:00"), role: "user", harness: "claude", sessionId: "cl-early", projectHash: "hash-a" },
          ...claudeEvents,
        ],
        tokenRecords: [
          { harness: "claude", model: "claude-sonnet-4", date: "2026-03-15", inputTokens: 1_000_000, outputTokens: 200_000, cacheWriteTokens: 0, cacheReadTokens: 0 },
        ],
        quirks: { continueCount: 17, bugPanicCount: 194, pleaseHelpCount: 12, emDashCount: 5 },
      },
      {
        harness: "codex",
        detected: true,
        sessions: [
          { id: "cx-night", harness: "codex", startedAt: makeTs("2026-04-12T03:42:00+08:00"), userTurns: 1, assistantTurns: 1, toolCalls: 80, maxConsecutiveTools: 73, projectHash: "hash-b", hasTokenData: true, models: { "gpt-5.4": 1 } },
          { id: "cx-day", harness: "codex", startedAt: makeTs("2026-04-12T16:00:00+08:00"), userTurns: 34, assistantTurns: 34, toolCalls: 60, maxConsecutiveTools: 14, projectHash: "hash-b", hasTokenData: true, models: { "gpt-5.4": 34 } },
        ],
        events: codexEvents,
        tokenRecords: [
          { harness: "codex", model: "gpt-5.4", date: "2026-04-12", inputTokens: 12_000_000, outputTokens: 3_000_000, cacheWriteTokens: 0, cacheReadTokens: 0 },
        ],
        quirks: { continueCount: 4, bugPanicCount: 25, pleaseHelpCount: 2, emDashCount: 0 },
      },
    ],
    { year: "2026", timeZone: "Asia/Shanghai" }
  );

  assert.equal(trapSummary.harnesses[0].id, "claude", "Claude Code must be harnesses[0]");
  assert.equal(trapSummary.rhythm.latestNight?.harness, "codex", "Global latestNight belongs to Codex");
  assert.equal(trapSummary.rhythm.busiestDay?.date, "2026-04-12", "Global busiestDay belongs to Codex (35 turns)");

  const d = trapSummary.senderDossier;
  assert.ok(d, "summary.senderDossier must be populated");
  assert.equal(d.senderId, "claude");
  assert.equal(d.senderName, "Claude Code");
  assert.equal(d.sessions, 6);
  assert.equal(d.firstMetDate, "2026-02-02");
  assert.equal(d.ownLatestNight, null, "Claude had NO late-night events so ownLatestNight MUST be null (never inherit Codex's 03:42!)");
  assert.equal(d.ownPeakDay?.date, "2026-03-15", "Claude's own peak day must ignore Codex's 2026-04-12 spike");
  assert.equal(d.ownPeakDay?.userTurns, 24);
  assert.equal(d.ownPeakDay?.topProjectAlias, "Project #C");
  assert.equal(d.longestSession?.date, "2026-03-15");
  assert.equal(d.longestSession?.userTurns, 24);
  assert.equal(d.longestSession?.maxConsecutiveTools, 19, "Must use Claude's own session maxConsecutiveTools (19), never Codex's 73!");
  assert.equal(d.longestSession?.projectAlias, "Project #C");
  assert.ok(d.rivalSplit && d.rivalSplit.rivalName === "Codex", "rivalSplit must surface Codex USD/session contrast");
  assert.equal(d.rivalSplit.senderSessions, 6);
  assert.equal(d.rivalSplit.rivalSessions, 2);
  assert.ok(d.rivalSplit.rivalUsd > d.rivalSplit.senderUsd && d.rivalSplit.usdSharePct >= 70);
  assert.equal(d.rivalSplit.allToolsUsd, +Number(trapSummary.tokens.apiEquivalentUSD).toFixed(2), "rivalSplit must include allToolsUsd denominator");
  assert.equal(d.rivalSplit.rivalShareOfAllToolsUsdPct, d.rivalSplit.usdSharePct, "rivalShareOfAllToolsUsdPct must match backwards-compatible usdSharePct");

  const diskTrap = stripSummaryForDisk(trapSummary);
  assert.deepEqual(diskTrap.senderDossier, trapSummary.senderDossier, "stripSummaryForDisk must preserve senderDossier cleanly");
  assert.ok(diskTrap.sbti && diskTrap.notableDays && diskTrap.eval && diskTrap.insights[0]?.factZh, "summary.json must keep sbti, notableDays, eval, and insights[].factZh intact");

  // 1b. Cross-tool sessionId collision must NOT leak rival userTurns into senderDossier.ownLatestNight.turnsInSession
  const sharedSidSummary = aggregateResults(
    [
      {
        harness: "claude",
        detected: true,
        sessions: [
          { id: "shared-sid-1", harness: "claude", startedAt: makeTs("2026-06-01T02:15:00+08:00"), userTurns: 5, assistantTurns: 5, toolCalls: 10, maxConsecutiveTools: 3, projectHash: "hash-a" },
          { id: "cl-other", harness: "claude", startedAt: makeTs("2026-06-02T10:00:00+08:00"), userTurns: 90, assistantTurns: 90, toolCalls: 40, maxConsecutiveTools: 5, projectHash: "hash-a" },
        ],
        events: [
          { ts: makeTs("2026-06-01T02:15:00+08:00"), role: "user", harness: "claude", sessionId: "shared-sid-1", projectHash: "hash-a" },
        ],
        tokenRecords: [],
      },
      {
        harness: "codex",
        detected: true,
        sessions: [
          { id: "shared-sid-1", harness: "codex", startedAt: makeTs("2026-06-01T14:00:00+08:00"), userTurns: 77, assistantTurns: 77, toolCalls: 10, maxConsecutiveTools: 3, projectHash: "hash-b" },
        ],
        events: [],
        tokenRecords: [],
      },
    ],
    { year: "2026", timeZone: "Asia/Shanghai" }
  );
  assert.equal(sharedSidSummary.harnesses[0].id, "claude");
  assert.equal(
    sharedSidSummary.senderDossier?.ownLatestNight?.turnsInSession,
    5,
    "senderDossier.ownLatestNight.turnsInSession must read strictly from senderSessions even on cross-tool sessionId collision"
  );

  // 2. Light / steady user insights (steady_daytime_cadence + light_quick_lookup)
  const lightSessions = [];
  const lightEvents = [];
  for (let day = 1; day <= 9; day++) {
    const dk = `2026-05-${String(day).padStart(2, "0")}`;
    const sessCount = day <= 5 ? 2 : 1; // 14 sessions total across 9 days
    for (let s = 0; s < sessCount; s++) {
      const sid = `lt-${day}-${s}`;
      const turns = s === 0 && day <= 4 ? 2 : 1; // 10 one-shot sessions out of 14 (71%), avg 1.3 turns
      lightSessions.push({
        id: sid,
        harness: "claude",
        startedAt: makeTs(`${dk}T${10 + s * 4}:15:00+08:00`),
        userTurns: turns,
        assistantTurns: turns,
        toolCalls: turns,
        maxConsecutiveTools: 1,
        projectHash: "hash-light",
        hasTokenData: false,
      });
      for (let t = 0; t < turns; t++) {
        lightEvents.push({
          ts: makeTs(`${dk}T${10 + s * 4}:${15 + t}:00+08:00`),
          role: "user",
          harness: "claude",
          sessionId: sid,
          projectHash: "hash-light",
        });
      }
    }
  }
  const lightSummary = aggregateResults(
    [{ harness: "claude", detected: true, sessions: lightSessions, events: lightEvents, tokenRecords: [] }],
    { year: "2026", timeZone: "Asia/Shanghai" }
  );
  const lightIds = lightSummary.insights.map((x) => x.id);
  assert.ok(lightIds.includes("steady_daytime_cadence"), `Daytime-only regular user must emit steady_daytime_cadence, got: ${lightIds}`);
  assert.ok(lightIds.includes("light_quick_lookup"), `Small-sample quick-lookup user must emit light_quick_lookup, got: ${lightIds}`);

  // 3. buildNarrativeInput strict whitelist stripping
  const demo = buildDemoBundle();
  const niTrap = buildNarrativeInput(trapSummary);
  assert.equal(niTrap.sbti, undefined, "narrative-input must strip sbti");
  assert.equal(niTrap.narrativeBank, undefined, "narrative-input must strip narrativeBank/suggestedYearKeywords");
  assert.equal(niTrap.notableDays, undefined, "narrative-input must strip notableDays prose");
  assert.equal(niTrap.eval, undefined, "narrative-input must strip eval diagZh/fixZh");
  assert.equal(niTrap.defaultNarrative, undefined, "narrative-input must strip defaultNarrative");
  assert.equal(niTrap.mood?.topTopics, undefined, "narrative-input must strip mood.topTopics labels");
  assert.deepEqual(Object.keys(niTrap.quirks), ["continueCount"], "narrative-input quirks must include ONLY continueCount (exclude bugPanicCount!)");
  assert.equal(niTrap.quirks.continueCount, 21);
  assert.equal(niTrap.quirks.bugPanicCount, undefined);
  assert.ok(niTrap.evidence.length > 0, "narrative-input must preserve structured evidence[]");
  for (const ev of niTrap.evidence) {
    assert.equal(ev.factZh, undefined, "evidence[] must strip factZh");
    assert.equal(ev.factEn, undefined, "evidence[] must strip factEn");
    assert.ok(ev.id && ev.allowedClaim && ev.metrics && typeof ev.strength === "number", "evidence[] must retain id/allowedClaim/metrics/strength");
  }
  assert.equal(niTrap.senderDossier?.ownLatestNight, null, "narrative-input must preserve isolated senderDossier");
  assert.equal(niTrap.senderDossier?.rivalSplit?.allToolsUsd, d.rivalSplit.allToolsUsd, "narrative-input rivalSplit must expose allToolsUsd");
  assert.equal(niTrap.senderDossier?.rivalSplit?.rivalShareOfAllToolsUsdPct, d.rivalSplit.rivalShareOfAllToolsUsdPct, "narrative-input rivalSplit must expose rivalShareOfAllToolsUsdPct");
  assert.equal("usdSharePct" in (niTrap.senderDossier?.rivalSplit || {}), false, "narrative-input rivalSplit must omit ambiguous usdSharePct key");
  const splitEvidence = niTrap.evidence.find((e) => e.id === "sessions_vs_apiequiv");
  assert.ok(splitEvidence, "trapSummary should surface sessions_vs_apiequiv evidence");
  assert.equal(splitEvidence.metrics.allToolsUsd, Math.round(trapSummary.tokens.apiEquivalentUSD), "sessions_vs_apiequiv.metrics must expose allToolsUsd");
  assert.equal(niTrap.rhythm.busiestDay, undefined, "narrative-input rhythm must not leak global busiestDay");
  assert.equal(niTrap.rhythm.latestNight, undefined, "narrative-input rhythm must not leak global latestNight");
  assert.ok(niTrap.rhythm.activeHourSpan && typeof niTrap.rhythm.activeHourSpan.earliestHour === "number", "narrative-input must expose activeHourSpan");
  const niTrapRaw = JSON.stringify(niTrap);
  assert.ok(!niTrapRaw.includes("bugPanicCount") && !niTrapRaw.includes("suggestedYearKeywords") && !niTrapRaw.includes("diagZh") && !niTrapRaw.includes("火力最猛") && !niTrapRaw.includes('"usdSharePct"'));

  const niDemo = buildNarrativeInput(demo.summary);
  assert.ok(niDemo.models.length <= 3, "narrative-input models must cap at top 3");
  assert.ok(niDemo.projects.topProjects.length <= 3, "narrative-input topProjects must cap at top 3");
  assert.equal(niDemo.senderDossier?.rivalSplit?.allToolsUsd, 2846.5, "demo narrative-input rivalSplit must expose allToolsUsd");
  assert.equal(niDemo.senderDossier?.rivalSplit?.rivalShareOfAllToolsUsdPct, 26, "demo narrative-input rivalSplit must expose rivalShareOfAllToolsUsdPct");
  assert.equal("usdSharePct" in (niDemo.senderDossier?.rivalSplit || {}), false, "demo narrative-input rivalSplit must omit ambiguous usdSharePct key");

  // Legacy summary.json without allToolsUsd/rivalShareOfAllToolsUsdPct or without senderDossier must still project unambiguously
  const legacyMultiToolSummary = {
    ...structuredClone(demo.summary),
    tokens: { ...demo.summary.tokens, apiEquivalentUSD: 2512 },
    senderDossier: {
      ...structuredClone(demo.summary.senderDossier),
      rivalSplit: {
        rivalName: "Claude Code",
        senderSessions: 312,
        rivalSessions: 118,
        senderUsd: 318,
        rivalUsd: 1961,
        usdSharePct: 78,
      },
    },
  };
  const niLegacy = buildNarrativeInput(legacyMultiToolSummary);
  assert.deepEqual(niLegacy.senderDossier?.rivalSplit, {
    rivalName: "Claude Code",
    senderSessions: 312,
    rivalSessions: 118,
    senderUsd: 318,
    rivalUsd: 1961,
    allToolsUsd: 2512,
    rivalShareOfAllToolsUsdPct: 78,
  });
  const noDossierSummary = { ...structuredClone(demo.summary), senderDossier: null };
  const niFallback = buildNarrativeInput(noDossierSummary);
  assert.equal(niFallback.senderDossier?.rivalSplit?.allToolsUsd, 2846.5, "fallback senderDossier must include allToolsUsd");
  assert.equal(niFallback.senderDossier?.rivalSplit?.rivalShareOfAllToolsUsdPct, 26, "fallback senderDossier must include rivalShareOfAllToolsUsdPct");
  assert.equal("usdSharePct" in (niFallback.senderDossier?.rivalSplit || {}), false, "fallback narrative-input rivalSplit must omit ambiguous usdSharePct key");

  // 4. Mode D rewriteBlacklist (direct + CLI --narrative-input --prior) & --scan-only writes narrative-input.json
  const niRewrite = buildNarrativeInput(demo.summary, { priorNarrative: demo.narrative });
  assert.ok(niRewrite.rewriteBlacklist, "Mode D buildNarrativeInput must include rewriteBlacklist");
  assert.ok(niRewrite.rewriteBlacklist.usedTitles.includes(demo.narrative.i18n.zh.fieldnotes.personaTitle));
  assert.ok(niRewrite.rewriteBlacklist.usedKeywords.includes(demo.narrative.i18n.zh.deadpan.yearKeyword));
  assert.ok(niRewrite.rewriteBlacklist.usedAngles.includes("longest_streak"), "rewriteBlacklist must infer usedAngles from prior draft");
  assert.ok(!JSON.stringify(niRewrite.rewriteBlacklist).includes("912 轮"), "rewriteBlacklist must NOT dump full prior prose");

  const cliPath = path.resolve(__dirname, "../bin/cli.mjs");
  const tmpDir = mkTempHome();
  try {
    const sumPath = path.join(tmpDir, "summary.json");
    const priorPath = path.join(tmpDir, "narrative.json");
    const niOutPath = path.join(tmpDir, "narrative-input.json");
    fs.writeFileSync(sumPath, JSON.stringify(stripSummaryForDisk(demo.summary), null, 2), "utf8");
    fs.writeFileSync(priorPath, JSON.stringify(demo.narrative, null, 2), "utf8");

    const cliNi = spawnSync(
      process.execPath,
      [cliPath, "--narrative-input", "--summary", sumPath, "--prior", priorPath, "--out", niOutPath],
      { encoding: "utf8" }
    );
    assert.equal(cliNi.status, 0, `--narrative-input must succeed, stderr: ${cliNi.stderr}`);
    const parsedNi = JSON.parse(fs.readFileSync(niOutPath, "utf8"));
    assert.ok(parsedNi.rewriteBlacklist?.usedTitles?.length >= 3);
    assert.equal(parsedNi.sbti, undefined);
    assert.equal(parsedNi.quirks?.bugPanicCount, undefined);

    // --scan-only writes narrative-input.json alongside summary.json and inside runs/<slug>/
    const scanHome = path.join(tmpDir, "scan-home");
    fs.mkdirSync(scanHome, { recursive: true });
    const scanOut = path.join(scanHome, ".silicon-buddy-wrapped/summary.json");
    const cliScan = spawnSync(
      process.execPath,
      [cliPath, "--scan-only", "--home", scanHome, "--year", "2026", "--out", scanOut],
      { encoding: "utf8", env: { ...process.env, HOME: scanHome } }
    );
    assert.equal(cliScan.status, 0, `--scan-only must succeed, stderr: ${cliScan.stderr}`);
    const siblingNi = path.join(path.dirname(scanOut), "narrative-input.json");
    const snapNi = path.join(scanHome, ".silicon-buddy-wrapped/runs/2026/narrative-input.json");
    assert.ok(fs.existsSync(scanOut), "summary.json must be written");
    assert.ok(fs.existsSync(siblingNi), "sibling narrative-input.json must be written by --scan-only");
    assert.ok(fs.existsSync(snapNi), "snapshot narrative-input.json must be written by --scan-only");
    const parsedSiblingNi = JSON.parse(fs.readFileSync(siblingNi, "utf8"));
    assert.equal(parsedSiblingNi.sbti, undefined);
    assert.ok(Object.prototype.hasOwnProperty.call(parsedSiblingNi, "evidence"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 5. Duplicate project-noun sanitizer (Project #A 项目 / 仓库 / repo -> Project #A) + 3-state privacy check
  const dupRaw = {
    defaultLang: "zh",
    i18n: {
      zh: {
        fieldnotes: {
          personaTitle: "盯紧主线，逐日推进",
          personaSubtitle: "在 Project #A 项目23天连更，从不间断",
          coverObservation: "你在 Project #A 仓库912轮持续投入。另一边 Project #B 工程只碰了几天。",
          closingNote: "10 月 24 日凌晨，你在 Project #A 项目里和我拉扯了 28 轮，之后 Project #B 代码库也顺手收尾了。",
          letterSign: "Claude Code · 深夜搭子",
        },
      },
      en: {
        fieldnotes: {
          personaSubtitle: "23 straight days inside Project #A repo",
          coverObservation: "You spent 912 turns in Project #A project. Meanwhile Project #B repository stayed light.",
          closingNote: "On Oct 24 we pushed 28 turns inside Project #A repo before wrapping up.",
        },
      },
    },
  };
  const dupLint = lintAndNormalizeNarrative(dupRaw, demo.summary);
  assert.equal(dupLint.narrative.i18n.zh.fieldnotes.personaSubtitle, "在 Project #A 23天连更，从不间断");
  assert.equal(dupLint.narrative.i18n.zh.fieldnotes.roastSummary, "你在 Project #A 912轮持续投入。另一边 Project #B 只碰了几天。");
  assert.equal(dupLint.narrative.i18n.zh.fieldnotes.letter, "10 月 24 日凌晨，你在 Project #A 里和我拉扯了 28 轮，之后 Project #B 也顺手收尾了。");
  assert.equal(dupLint.narrative.i18n.en.fieldnotes.personaSubtitle, "23 straight days inside Project #A");
  assert.equal(dupLint.narrative.i18n.en.fieldnotes.roastSummary, "You spent 912 turns in Project #A. Meanwhile Project #B stayed light.");
  assert.ok(dupLint.fixes.some((f) => f.reason === "deduped_project_noun"));

  const vmDupRedactZh = buildViewModel({
    summary: demo.summary,
    narrative: dupLint.narrative,
    lang: "zh",
    tone: "fieldnotes",
    options: { privacyMode: "redact" },
  });
  assert.ok(
    vmDupRedactZh.persona.subtitle.includes("头号项目") && !vmDupRedactZh.persona.subtitle.includes("Project #A"),
    `Adjacent digits after stripped ZH project noun must still redact cleanly: ${vmDupRedactZh.persona.subtitle}`
  );
  assert.ok(
    vmDupRedactZh.persona.roast.includes("头号项目") && !vmDupRedactZh.persona.roast.includes("Project #A") && !vmDupRedactZh.persona.roast.includes("头号项目项目") && !vmDupRedactZh.persona.roast.includes("头号项目仓库"),
    `Redact ZH prose must never double-noun or leak Project #A: ${vmDupRedactZh.persona.roast}`
  );
  assert.ok(
    vmDupRedactZh.letter.text.includes("头号项目") && !vmDupRedactZh.letter.text.includes("头号项目项目"),
    `Redact ZH letter must never double-noun: ${vmDupRedactZh.letter.text}`
  );
  const vmDupRedactEn = buildViewModel({
    summary: demo.summary,
    narrative: dupLint.narrative,
    lang: "en",
    tone: "fieldnotes",
    options: { privacyMode: "redact" },
  });
  assert.ok(
    vmDupRedactEn.persona.roast.includes("your main repo") && !vmDupRedactEn.persona.roast.includes("your main repo repo") && !vmDupRedactEn.persona.roast.includes("your main repo project"),
    `Redact EN prose must never double-noun: ${vmDupRedactEn.persona.roast}`
  );

  // 6. Zero "……之人" in built-in fallback & demo, and zero bureaucratic words in YEAR_KEYWORD_POOLS
  for (const s of [demo.summary, trapSummary, lightSummary]) {
    const def = buildControlledDefaultNarrative(s);
    const json = JSON.stringify(def.i18n);
    assert.ok(!json.includes("之人"), `Built-in fallback must never emit 之人: ${json}`);
    assert.deepEqual(lintAndNormalizeNarrative(def, s).fixes, []);
  }
  assert.ok(!JSON.stringify(demo.narrative.i18n).includes("之人"), "Demo narrative must not contain 之人");
  for (const bannedKw of ["在岗", "实录", "常驻", "精算", "复核"]) {
    assert.ok(!ALLOWED_YEAR_KEYWORDS.zh.has(bannedKw), `Bureaucratic stamp word ${bannedKw} must be removed from YEAR_KEYWORD_POOLS`);
  }
  assert.ok(YEAR_KEYWORD_POOLS.steady_daytime_cadence && YEAR_KEYWORD_POOLS.light_quick_lookup);

  // 7. Card 01 kicker = SNAPSHOT · 年度切片 while Palace Red classical 人物志 & SBTI banner stay intact
  assert.equal(CARD_META.cover.kicker, "SNAPSHOT · 年度切片");
  assert.equal(CARD_META_EN.cover.kicker, "SNAPSHOT · AT A GLANCE");
  assert.equal(SKIN_SPECS.acid.kickerMap.zh.cover.kicker, "年度切片");
  assert.equal(SKIN_SPECS.risograph.kickerMap.zh.cover.kicker, "年度切片图录");
  assert.equal(SKIN_SPECS.guofeng.kickerMap.zh.cover, "人物志", "Palace Red classical title 人物志 must remain intact");
  const chReceipt = getVideoChapters(false, "receipt");
  assert.equal(chReceipt[0].label, "年度切片", "Receipt video chapter 01 must use 年度切片");
  const vmCover = buildViewModel({ summary: demo.summary, narrative: demo.narrative, lang: "zh", theme: "receipt" });
  assert.ok(vmCover.sbti?.code === "FOMO" && vmCover.sbti?.coverBandKicker, "Card 01 SBTI banner must remain 100% intact");

  // 8. SKILL.md overhaul hygiene: zero in-domain micro-exemplars, zero negative-mention anchoring, narrative-input.json & Mode D --prior
  const skillMd = fs.readFileSync(path.resolve(__dirname, "../SKILL.md"), "utf8");
  assert.ok(!skillMd.includes("之人"), "SKILL.md must never mention 之人 (not even negatively)");
  assert.ok(!skillMd.includes("某个凌晨"), "SKILL.md must not include 某个凌晨 micro-exemplar");
  assert.ok(!skillMd.includes("某次深耕"), "SKILL.md must not include 某次深耕 micro-exemplar");
  assert.ok(!skillMd.includes("一本正经开麦"), "SKILL.md must not include 一本正经开麦 micro-exemplar");
  assert.ok(skillMd.includes("narrative-input.json"), "SKILL.md Step 3 must read narrative-input.json");
  const modeDSec = skillMd.match(/##\s+Mode D[\s\S]*?(?=\n##\s+|$)/);
  assert.ok(modeDSec && modeDSec[0].includes("--narrative-input") && modeDSec[0].includes("--prior"), "SKILL.md Mode D must refresh narrative-input.json via --narrative-input --prior");
});

test("Single-statement editorial cover & cand-c letter: no subtitle backfill, legacy compat, Palace Red slip guard, Canvas exports, video caption, and SKILL.md", async () => {
  const {
    CANONICAL_TONES,
    buildControlledDefaultNarrative,
    lintAndNormalizeNarrative,
  } = await import("../src/narrative-engine.mjs");
  const {
    SKIN_IDS,
    getCoverTitleMeta,
    getThemeHooks,
    renderCardToCanvas,
    renderLongReceiptCanvas,
    renderMomentsPosterCanvas,
    renderWideBentoCanvas,
  } = await import("../src/web/export.js");
  await import("../src/web/themes-art.js");
  const { vidCardSubtitle } = await import("../src/web/video.js");

  const demo = buildDemoBundle();

  // 1. Built-in fallback & demo covers emit single-statement title + empty subtitle across all 3 voices & ZH/EN
  const freshDef = buildControlledDefaultNarrative(demo.summary);
  for (const [label, narr] of [
    ["fallback", freshDef],
    ["demo", demo.narrative],
  ]) {
    for (const lang of ["zh", "en"]) {
      for (const tone of CANONICAL_TONES) {
        const slot = narr.i18n[lang][tone];
        assert.equal(slot.personaSubtitle, "", `${label}.${lang}.${tone}.personaSubtitle must be empty`);
        assert.ok(slot.personaTitle && !slot.personaTitle.includes("之人") && !slot.personaTitle.includes("档案"), `${label}.${lang}.${tone}.personaTitle must stay natural`);
        const meta = getCoverTitleMeta(slot.personaTitle, slot.personaSubtitle, lang === "en");
        assert.equal(meta.isStatement, true, `${label}.${lang}.${tone} cover should trigger single-statement typography: ${slot.personaTitle}`);
      }
    }
    assert.deepEqual(lintAndNormalizeNarrative(narr, demo.summary).fixes, [], `${label} narrative must pass sanitizer with 0 fixes`);
  }

  // 2. lintAndNormalizeNarrative & buildViewModel NEVER silently backfill personaSubtitle from legacy fallback when Agent supplies personaTitle
  const legacySummary = structuredClone(demo.summary);
  legacySummary.defaultNarrative.i18n.zh.fieldnotes.personaSubtitle = "旧版副标题不该被静默回填";
  legacySummary.defaultNarrative.i18n.en.fieldnotes.personaSubtitle = "Legacy subtitle must never leak back";

  const singleStatementRaw = {
    source: "agent-crafted",
    defaultLang: "zh",
    defaultTone: "fieldnotes",
    i18n: {
      zh: {
        fieldnotes: {
          yearKeyword: "理顺",
          personaTitle: "你习惯在下午两点前后坐下来，把手头的事一件件理顺。",
          coverObservation: "214 个活跃日里，你把 912 轮对话留在 Project #A。五款本机工具轮流上阵，手里的主线一直没偏。",
          closingNote: "10 月 24 日凌晨 3 点 47 分，你还在 Project #A 里和我一口气推完 28 轮才收手。前后 162 天里我接了你 268 场会话，那些难啃的改动都是这样一轮一轮磨出来的。",
          letterSign: "Claude Code · 深夜搭子",
        },
        telemetry: {
          yearKeyword: "双班",
          personaTitle: "你的一天有两次开工，一次在午后，一次在快要睡下之前。",
          personaSubtitle: "",
          coverObservation: "累计活跃 214 天、684 场会话。单次最长自主执行 47 步，Project #A 独占 912 轮。",
          closingNote: "10 月 24 日 03:47 在 Project #A 连续推进 28 轮，这是我这边最晚的一次记录。",
          letterSign: "Claude Code · 主力引擎",
        },
      },
      en: {
        fieldnotes: {
          yearKeyword: "STEADY",
          personaTitle: "Your workday runs two shifts, one at 3 PM and a second at 10 PM.",
          coverObservation: "You showed up on 214 active days across 5 local tools. Most of your depth stayed in Project #A.",
          closingNote: "At 3:47 AM on Oct 24 we pushed 28 turns together inside Project #A before calling it a night.",
          letterSign: "Claude Code · Night Partner",
        },
      },
    },
  };

  const lintSingle = lintAndNormalizeNarrative(singleStatementRaw, legacySummary);
  assert.equal(lintSingle.narrative.i18n.zh.fieldnotes.personaSubtitle, "", "Omitted personaSubtitle must stay empty when personaTitle is supplied");
  assert.equal(lintSingle.narrative.i18n.zh.telemetry.personaSubtitle, "", "Explicit empty personaSubtitle must stay empty");
  assert.equal(lintSingle.narrative.i18n.en.fieldnotes.personaSubtitle, "", "EN omitted personaSubtitle must stay empty");

  // Direct buildViewModel against legacySummary (even with un-linted raw narrative) must ALSO avoid legacy subtitle backfill
  const vmDirectSingleZh = buildViewModel({ summary: legacySummary, narrative: singleStatementRaw, lang: "zh", tone: "fieldnotes", theme: "guofeng" });
  assert.equal(vmDirectSingleZh.persona.subtitle, "", "resolveNarrative must not backfill legacy personaSubtitle onto single-statement cover");
  const vmDirectSingleEn = buildViewModel({ summary: legacySummary, narrative: singleStatementRaw, lang: "en", tone: "fieldnotes", theme: "receipt" });
  assert.equal(vmDirectSingleEn.persona.subtitle, "", "EN resolveNarrative must not backfill legacy personaSubtitle");

  // Legacy narrative WITH explicit non-empty personaSubtitle remains 100% backwards-compatible
  const legacyNarrRaw = {
    defaultLang: "zh",
    i18n: {
      zh: {
        fieldnotes: {
          personaTitle: "白昼起笔，深夜返场",
          personaSubtitle: "下午 3 点开工——晚上 10 点又回来返场",
          coverObservation: "五款工具并肩推进，主线集中在 Project #A。",
          closingNote: "今年我在你这边接了 268 场会话。",
        },
      },
    },
  };
  const lintLegacy = lintAndNormalizeNarrative(legacyNarrRaw, demo.summary);
  assert.equal(lintLegacy.narrative.i18n.zh.fieldnotes.personaSubtitle, "下午 3 点开工，晚上 10 点又回来返场");
  const vmLegacyGf = buildViewModel({ summary: demo.summary, narrative: lintLegacy.narrative, lang: "zh", tone: "fieldnotes", theme: "guofeng" });
  assert.equal(vmLegacyGf.persona.subtitle, "下午 3 点开工，晚上 10 点又回来返场");

  // 3. Palace Red (guofeng) HTML omits .cv-slip when personaSubtitle === "" and keeps .cv-slip for legacy dual-line narratives
  const gfHooks = getThemeHooks("guofeng");
  assert.equal(gfHooks.dom.useVerticalSlip(vmDirectSingleZh), false, "Palace Red must disable vertical slip when subtitle is empty");
  assert.equal(gfHooks.dom.renderCoverIdentity(vmDirectSingleZh, ""), null, "Palace Red must not render empty .cv-slip container when subtitle is empty");
  assert.equal(gfHooks.dom.useVerticalSlip(vmLegacyGf), true, "Palace Red must retain vertical slip when legacy subtitle is present");
  const legacyGfHtml = gfHooks.dom.renderCoverIdentity(vmLegacyGf, "");
  assert.ok(legacyGfHtml && legacyGfHtml.includes('class="cv-slip"') && legacyGfHtml.includes(vmLegacyGf.persona.subtitle));

  // 4. Video cover caption uses p.title directly when p.subtitle is empty, prefers p.subtitle for legacy narratives, and truncates extreme titles gently
  assert.equal(vidCardSubtitle("cover", vmDirectSingleZh), vmDirectSingleZh.persona.title, "ZH video cover caption must display single-statement p.title");
  assert.equal(vidCardSubtitle("cover", vmDirectSingleEn), vmDirectSingleEn.persona.title, "EN video cover caption must display single-statement p.title");
  assert.equal(vidCardSubtitle("cover", vmLegacyGf), vmLegacyGf.persona.subtitle, "Legacy video cover caption must still prefer p.subtitle");
  const extremeVm = structuredClone(vmDirectSingleZh);
  extremeVm.persona.title = "这是一句故意写得非常非常长的测试封面句子用来确认视频字幕在极端长度下只会温和截断而不会溢出画布边界超过四十四字";
  const extremeCap = vidCardSubtitle("cover", extremeVm);
  assert.ok(Array.from(extremeCap).length <= 44 && extremeCap.endsWith("…"), `Extreme cover title should truncate gently: ${extremeCap}`);

  // 5. getCoverTitleMeta classification
  assert.equal(getCoverTitleMeta("深夜八爪鱼", "", false).isStatement, false, "Short custom title without subtitle keeps large headline styling");
  assert.equal(getCoverTitleMeta("你习惯在下午两点前后坐下来，把手头的事一件件理顺。", "", false).isLongStatement, true);
  assert.equal(getCoverTitleMeta("白昼起笔，深夜返场", "下午 3 点和晚上 10 点", false).isStatement, false, "Legacy dual-line title keeps legacy sizing");

  // 6. Canvas exporters (Card 01, 9:16 Poster, 16:9 Wide Bento, 58mm Long Receipt) render cleanly across ALL 5 themes × ZH/EN without truncating single-statement headlines
  const prevDoc = globalThis.document;
  const prevPath2D = globalThis.Path2D;
  const makeMockCanvas = () => {
    const drawnTexts = [];
    const ctx = {
      font: "14px sans-serif",
      fillStyle: "#000",
      strokeStyle: "#000",
      lineWidth: 1,
      globalAlpha: 1,
      globalCompositeOperation: "source-over",
      textAlign: "left",
      textBaseline: "alphabetic",
      save() {},
      restore() {},
      scale() {},
      translate() {},
      rotate() {},
      transform() {},
      setTransform() {},
      clip() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      arcTo() {},
      ellipse() {},
      quadraticCurveTo() {},
      bezierCurveTo() {},
      rect() {},
      roundRect() {},
      fill() {},
      stroke() {},
      fillRect() {},
      strokeRect() {},
      clearRect() {},
      setLineDash() {},
      drawImage() {},
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w) * Math.max(1, h) * 4), width: w, height: h }),
      putImageData() {},
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      createPattern: () => ({}),
      getTransform: () => ({ a: 1, b: 0 }),
      measureText(str) {
        const m = String(ctx.font || "").match(/(\d+(?:\.\d+)?)px/);
        const px = m ? Number(m[1]) : 14;
        let w = 0;
        for (const ch of Array.from(String(str ?? ""))) {
          w += /[\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/.test(ch) ? px : px * 0.56;
        }
        return { width: w };
      },
      fillText(str) {
        drawnTexts.push(String(str ?? ""));
      },
      strokeText(str) {
        drawnTexts.push(String(str ?? ""));
      },
    };
    return {
      width: 0,
      height: 0,
      _drawnTexts: drawnTexts,
      getContext: () => ctx,
    };
  };
  globalThis.document = { createElement: () => makeMockCanvas() };
  globalThis.Path2D = class Path2D {};
  try {
    for (const lang of ["zh", "en"]) {
      const expectedTitle = singleStatementRaw.i18n[lang].fieldnotes.personaTitle;
      for (const theme of SKIN_IDS) {
        const state = {
          summary: demo.summary,
          narrative: lintSingle.narrative,
          localLabels: demo.localLabels,
          lang,
          tone: "fieldnotes",
          theme,
          options: {},
        };
        const coverCanvas = renderCardToCanvas("cover", state);
        const posterCanvas = renderMomentsPosterCanvas(state);
        const bentoCanvas = renderWideBentoCanvas(state);
        const receiptCanvas = renderLongReceiptCanvas(state);
        for (const [kind, cvs] of [
          ["cover", coverCanvas],
          ["poster", posterCanvas],
          ["bento", bentoCanvas],
          ["receipt", receiptCanvas],
        ]) {
          const joined = cvs._drawnTexts.join(lang === "en" ? " " : "");
          const snippet = expectedTitle.slice(0, 12);
          assert.ok(joined.includes(snippet), `${kind} (${theme}/${lang}) must draw cover statement`);
          const titleEndSnippet = expectedTitle.slice(-6);
          assert.ok(joined.includes(titleEndSnippet), `${kind} (${theme}/${lang}) must NOT truncate single-statement cover title: missing "${titleEndSnippet}"`);
          assert.ok(
            !cvs._drawnTexts.some((t) => t.includes(snippet.slice(0, 6)) && t.endsWith("…")),
            `${kind} (${theme}/${lang}) cover statement line must never end with ellipsis`
          );
        }
      }
    }
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
    if (prevPath2D === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = prevPath2D;
  }

  // 7. Portable HTML bundle includes all 5 theme .is-statement CSS rules, bumped title maxlength, and valid IIFE JS
  const portable = buildPortableHtml({ summary: demo.summary, narrative: lintSingle.narrative, localLabels: demo.localLabels });
  assert.ok(portable.includes(".card-cover .cv-title.is-statement"), "Portable HTML must bundle single-statement cover CSS");
  for (const theme of ["ink", "acid", "risograph", "guofeng"]) {
    assert.ok(portable.includes(`html[data-theme="${theme}"] .card-cover .cv-title.is-statement`), `Portable HTML must style .cv-title.is-statement for ${theme}`);
  }
  assert.ok(portable.includes('maxlength="36"'), "Custom title input maxlength must accommodate 14-26+ ZH char statements");
  const scriptMatches = [...portable.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.equal(scriptMatches.length, 1);
  assert.doesNotThrow(() => new vm.Script(scriptMatches[0][1], { filename: "portable-statement.js" }));

  // 8. SKILL.md single-statement cover + single-scene Card 09 schema & hygiene checks
  const skillMd = fs.readFileSync(path.resolve(__dirname, "../SKILL.md"), "utf8");
  assert.ok(skillMd.includes("14–26 ZH chars") && skillMd.includes("9–16 EN words"), "SKILL.md must specify single-statement cover length budget");
  assert.ok(skillMd.includes("Omit `personaSubtitle`"), "SKILL.md must instruct omitting personaSubtitle");
  assert.ok(skillMd.includes("--letter-prompt") && skillMd.includes("--letter-review"), "Personal letters require the independent writer and local review");
  assert.ok(!skillMd.includes("年度档案") && !skillMd.includes("签字备案"), "SKILL.md must not include bureaucratic archive framing");
  const jsonBlockMatch = skillMd.match(/```json\n([\s\S]*?)\n```/);
  assert.ok(jsonBlockMatch, "SKILL.md must contain a Step 3 JSON schema block");
  assert.ok(!jsonBlockMatch[1].includes("personaSubtitle"), "SKILL.md JSON schema block must omit personaSubtitle (report fields only)");
  assert.ok(!/closingNote|letterSign/.test(jsonBlockMatch[1]), "Reporting session must not draft the personal letter");
  for (const field of ["yearKeyword", "personaTitle", "coverObservation", "runId"]) {
    assert.ok(jsonBlockMatch[1].includes(`"${field}"`), `SKILL.md JSON schema block must include ${field}`);
  }
});

test("Native English storefront polish regressions: video caption tokens/prompts, SBTI 404 plural & fallback units, zero jargon leaks, and SKILL.md EN guardrails", async () => {
  const { buildShareSummaryText, buildVideoDescriptionText } = await import("../src/web/export.js");
  const { buildSbtiViewModel, SBTI_CATALOG } = await import("../src/web/sbti-catalog.js");

  const demo = buildDemoBundle();

  // 1. Video description accurately branches tokens vs prompts and pluralizes local agent count
  const vmTokEn = buildViewModel({ summary: demo.summary, narrative: demo.narrative, lang: "en", tone: "fieldnotes", theme: "receipt" });
  const descTok = buildVideoDescriptionText(vmTokEn, "00:00 Cover");
  assert.ok(descTok.includes("5 local agents · 96.4M tokens"), `Token video caption mismatch: ${descTok}`);

  const promptOnlySummary = structuredClone(demo.summary);
  promptOnlySummary.tokens = { billableNewTokens: 0, cacheReadTokens: 0, apiEquivalentUSD: 0, apiEquivalentCNY: 0 };
  promptOnlySummary.harnesses = [demo.summary.harnesses[0]];
  promptOnlySummary.totals.userTurns = 312;
  promptOnlySummary.coverage.activeDays = 1;
  promptOnlySummary.foreman = { ...promptOnlySummary.foreman, maxConsecutiveTools: 0 };
  const vmPromptEn = buildViewModel({ summary: promptOnlySummary, narrative: demo.narrative, lang: "en", tone: "fieldnotes", theme: "receipt" });
  const descPrompt = buildVideoDescriptionText(vmPromptEn, "00:00 Cover");
  assert.ok(descPrompt.includes("1 local agent · 312 prompts"), `Prompt-only video caption must say prompts & singular agent: ${descPrompt}`);
  assert.equal(descPrompt.includes("tokens"), false, "Prompt-only video caption must never say tokens");

  // 2. Share summary omits 0-step chain, renders longest run when > 0, pluralizes properly, and uses native CTA
  const shareTokEn = buildShareSummaryText(vmTokEn);
  assert.ok(shareTokEn.includes(`longest run: ${demo.summary.foreman.maxConsecutiveTools} tool calls`), `Expected longest run in EN share summary: ${shareTokEn}`);
  assert.ok(shareTokEn.includes("Generate yours — point your coding agent at this repo:"), `Expected native CTA in EN share summary: ${shareTokEn}`);
  assert.equal(shareTokEn.includes("Send this repo to your Agent"), false);
  assert.equal(shareTokEn.includes("-step max chain"), false);

  const sharePromptEn = buildShareSummaryText(vmPromptEn);
  assert.ok(sharePromptEn.includes("1 local agent · 1 active day"), `Expected singular agent/day in EN share summary: ${sharePromptEn}`);
  assert.equal(/longest run|max chain/i.test(sharePromptEn), false, `Zero maxSteps must omit chain segment: ${sharePromptEn}`);

  // 3. SBTI 404 singular/plural formatting & accurate 15-session / 3-day threshold guidance
  const tinySummary = structuredClone(demo.summary);
  delete tinySummary.sbti;
  tinySummary.totals.sessions = 1;
  tinySummary.coverage.activeDays = 1;
  const sb404Deadpan = buildSbtiViewModel(tinySummary, { lang: "en", tone: "deadpan", theme: "receipt" });
  const sb404Fieldnotes = buildSbtiViewModel(tinySummary, { lang: "en", tone: "fieldnotes", theme: "receipt" });
  assert.equal(sb404Deadpan.code, "404");
  assert.ok(sb404Deadpan.roast.includes("1 session across 1 day"), `404 deadpan must pluralize cleanly: ${sb404Deadpan.roast}`);
  assert.equal(/\b1 (sessions|days)\b/.test(sb404Deadpan.roast), false);
  assert.ok(sb404Fieldnotes.roast.includes("15 sessions across 3 active days"), `404 fieldnotes must state both thresholds: ${sb404Fieldnotes.roast}`);
  assert.ok(sb404Deadpan.whyLine.includes("1 session across 1 day"), `404 whyLine must pluralize cleanly: ${sb404Deadpan.whyLine}`);
  assert.equal(sb404Deadpan.gauges[0].stat, "1 session");
  assert.equal(sb404Deadpan.gauges[1].stat, "1 day");

  // 4. SBTI assistantPerUser fallback (when toolsPerTurn === 0) NEVER claims tool calls / tools per turn
  const noToolsSummary = structuredClone(demo.summary);
  noToolsSummary.sbti = {
    ...demo.summary.sbti,
    version: 3,
    code: "QWDA",
    base: "QWDA",
    isHidden: false,
    alsoFlagged: [],
    status: "ready",
    metrics: {
      ...demo.summary.sbti.metrics,
      toolsPerTurn: 0,
      assistantPerUser: 2.4,
      totalProjects: 6,
    },
  };
  for (const tone of ["deadpan", "fieldnotes", "telemetry"]) {
    const sbNoTools = buildSbtiViewModel(noToolsSummary, { lang: "en", tone, theme: "receipt" });
    assert.equal(/tool calls|tools\/turn|tools_per_turn|tool steps/i.test(sbNoTools.roast), false, `No-tool fallback roast (${tone}) must not claim tool calls: ${sbNoTools.roast}`);
    assert.equal(/tool calls|tools\/turn/i.test(sbNoTools.whyLine), false, `No-tool fallback whyLine must not claim tool calls: ${sbNoTools.whyLine}`);
    assert.equal(sbNoTools.gauges[3].stat, "2.4 replies/turn");
    assert.ok(sbNoTools.whyLine.includes("2.4 replies/turn"));
  }
  const sbNoToolsDeadpan = buildSbtiViewModel(noToolsSummary, { lang: "en", tone: "deadpan", theme: "receipt" });
  assert.ok(sbNoToolsDeadpan.roast.includes("2.4 agent turns per user turn"), `Expected accurate fallback unit in deadpan roast: ${sbNoToolsDeadpan.roast}`);
  const sbNoToolsTel = buildSbtiViewModel(noToolsSummary, { lang: "en", tone: "telemetry", theme: "receipt" });
  assert.ok(sbNoToolsTel.roast.includes("replies_per_turn=2.4"), `Expected replies_per_turn in telemetry roast: ${sbNoToolsTel.roast}`);

  // 5. No leaked internal jargon or broken EN strings in demo view-model, SBTI, or portable UI bundle
  const vmSerialized = JSON.stringify([
    vmTokEn,
    buildViewModel({ summary: demo.summary, narrative: demo.narrative, lang: "en", tone: "deadpan", theme: "acid" }),
    buildViewModel({ summary: demo.summary, narrative: demo.narrative, lang: "en", tone: "telemetry", theme: "ink" }),
    buildSbtiViewModel(noToolsSummary, { lang: "en", tone: "deadpan", theme: "receipt" }),
  ]);
  for (const banned of [
    "Neff",
    "912t",
    "#1 Project Depth",
    "LATEST WATCH",
    "PEAK FLOW HOUR",
    "Peak Flow Hour",
    "opened a local window",
    "pushed 28 straight turns",
    "happened quietly",
    "Stall Nudge",
    "149x",
    "Night Correction Drift",
    "Rework Friction",
    "Autonomy Depth",
    "No multi-agent sessions recorded",
    "Generated by silicon-buddy-wrapped skill",
  ]) {
    assert.equal(vmSerialized.includes(banned), false, `Polished EN view-model must not contain "${banned}"`);
  }
  assert.equal(vmTokEn.projects.trio[1].u, "");
  assert.equal(vmTokEn.projects.trio[1].l, "Turns in #1 Repo");
  assert.equal(vmTokEn.milestones.label, "BUSIEST HOUR");
  const lateSummary = structuredClone(demo.summary);
  lateSummary.rhythm.latestNight = { date: "2026-06-12", time: "00:02", harnessName: "Codex" };
  const vmLateEn = buildViewModel({ summary: lateSummary, narrative: demo.narrative, lang: "en", tone: "fieldnotes", theme: "receipt" });
  assert.equal(vmLateEn.milestones.label, "LATEST SESSION");

  const portableHtml = buildPortableHtml({ summary: demo.summary, narrative: demo.narrative, localLabels: demo.localLabels });
  for (const bannedUi of [
    "Ready for X / Bilibili",
    "Audition 5s music",
    "Rewrite all copy? Copy prompt",
    "top priority stamps",
    "zero hit. Pure 4-axis DNA!",
    "meaningful hidden code overrides your headline",
    "Send this repo to your Agent",
    "model(s)",
    "LATEST WATCH",
    "PEAK FLOW HOUR",
    "Peak Flow Hour",
  ]) {
    assert.equal(portableHtml.includes(bannedUi), false, `Bundled UI must not contain "${bannedUi}"`);
  }

  // 6. Praised English highlights remain intact
  assert.ok(SBTI_CATALOG.FOMO.roast.en.deadpan.includes("I'm not jealous. I just keep the logs."));
  assert.ok(SBTI_CATALOG.ZZZZ.roast.en.deadpan.includes("Not sleeping was supposed to be MY feature."));
  assert.ok(SBTI_CATALOG.SUDO.roast.en.deadpan.includes("I'd file an HR complaint, except you are HR."));
  assert.ok(SBTI_CATALOG["PLZ!"].roast.en.deadpan.includes("Best client I've worked with all year."));
  assert.ok(SBTI_CATALOG.QFDC.roast.en.deadpan.includes("Full custody of the keyboard."));
  assert.ok(SBTI_CATALOG.QWDC.roast.en.deadpan.includes("In, out, next tab."));
  assert.ok(SBTI_CATALOG.LWNC.roast.en.deadpan.includes("Zero tabs ever closed."));
  assert.ok(SBTI_CATALOG.LWNA.roast.en.deadpan.includes("Eight arms, zero chill."));
  assert.equal(vmTokEn.skills.sub, "Saved to disk vs. actually invoked");
  assert.ok(portableHtml.includes("Export finished. Nothing saved to disk yet."));

  // 7. SKILL.md includes English closing, unit clarity, tool-perspective sign, and Mode D Card 09 swap guardrails
  const skillMd = fs.readFileSync(path.resolve(__dirname, "../SKILL.md"), "utf8");
  assert.ok(skillMd.includes("stop one sentence earlier"), "SKILL.md must include English stop-one-sentence-earlier closing rule");
  assert.ok(skillMd.includes("explicit units"), "SKILL.md must require explicit units when two metrics share a sentence");
  assert.ok(skillMd.includes("own identity") && skillMd.includes("--letter-file"), "Real signatures must survive handoff");
  assert.ok(skillMd.includes("keep the confirmed letter unchanged"), "Rewriting a cover must preserve approval");
});

test("Card 05 unified Top 5 (+ Other) stacked monthly bar chart, Claude stats-cache isolation, cross-year buckets, and 5-skin Canvas export", async () => {
  const { SKIN_IDS, SKIN_MODEL_PALETTES, buildViewModel, fmtBarCompact, layoutStackedSegments, renderCardToCanvas, renderLongReceiptCanvas } = await import("../src/web/export.js");
  await import("../src/web/themes-art.js");
  const { resolveTimeRange } = await import("../src/adapters/utils.mjs");
  const { aggregateResults, stripSummaryForDisk } = await import("../src/aggregate.mjs");
  const { rollupTokenRecords } = await import("../src/packet.mjs");
  const { buildDemoBundle } = await import("../src/demo.mjs");

  // 1. Demo bundle consistency: Top 5 + Other (6 rows), 1:1 color sync across all 5 skins, every month has totalText + chart totalLabel
  const demo = buildDemoBundle();
  assert.ok(demo.summary.rhythm.modelTimeline, "Demo summary must expose rhythm.modelTimeline");
  const diskDemo = stripSummaryForDisk(demo.summary);
  assert.deepEqual(diskDemo.rhythm.modelTimeline, demo.summary.rhythm.modelTimeline, "stripSummaryForDisk must keep rhythm.modelTimeline");
  assert.deepEqual(diskDemo.modelsOther, demo.summary.modelsOther, "stripSummaryForDisk must keep modelsOther");

  for (const theme of SKIN_IDS) {
    for (const lang of ["zh", "en"]) {
      const vm = buildViewModel({ summary: demo.summary, narrative: demo.narrative, lang, theme });
      assert.equal(vm.models.rows.length, 6, `Demo ${theme}/${lang} must unify to 5 models + 1 Other row`);
      assert.equal(vm.models.rows[5].isOther, true, "6th row must be Other summary row");
      assert.equal(vm.models.rows[5].color, SKIN_MODEL_PALETTES[theme].other);
      for (let i = 0; i < 5; i++) {
        assert.equal(vm.models.rows[i].color, SKIN_MODEL_PALETTES[theme].slots[i], `Row ${i} must match skin slot ${i}`);
      }
      assert.ok(vm.models.chart && vm.models.chart.buckets.length === 11, "Demo chart must have 11 monthly buckets");
      assert.ok(vm.models.chart.totalLabel.includes("96.4M"), `Chart total label must include 96.4M, got ${vm.models.chart.totalLabel}`);
      for (const b of vm.models.chart.buckets) {
        assert.ok(b.totalText && b.totalText.length > 0, `Every month bucket (${b.label}) must expose its monthly token label`);
        for (const seg of b.segments) {
          const expectedColor = seg.slot < 5 ? SKIN_MODEL_PALETTES[theme].slots[seg.slot] : SKIN_MODEL_PALETTES[theme].other;
          assert.equal(seg.color, expectedColor, `Segment slot ${seg.slot} must match top row color 1:1`);
        }
      }
    }
  }

  // 2. Cross-year (--all) buckets use explicit YYYY-MM (never fold same month across years) & <= 5 models emit no Other row
  const crossYearSummary = aggregateResults(
    [
      {
        harness: "codex",
        detected: true,
        sessions: [
          { id: "c1", harness: "codex", startedAt: Date.parse("2025-11-10T10:00:00Z"), userTurns: 5, assistantTurns: 5, toolCalls: 2, hasTokenData: true, models: { "gpt-5": 5 } },
          { id: "c2", harness: "codex", startedAt: Date.parse("2026-01-12T10:00:00Z"), userTurns: 5, assistantTurns: 5, toolCalls: 2, hasTokenData: true, models: { "gpt-5.4": 5 } },
          { id: "c3", harness: "codex", startedAt: Date.parse("2026-11-15T10:00:00Z"), userTurns: 5, assistantTurns: 5, toolCalls: 2, hasTokenData: true, models: { "gpt-5.4": 5 } },
        ],
        events: [
          { ts: Date.parse("2025-11-10T10:00:00Z"), harness: "codex", role: "user", sessionId: "c1" },
          { ts: Date.parse("2026-01-12T10:00:00Z"), harness: "codex", role: "user", sessionId: "c2" },
          { ts: Date.parse("2026-11-15T10:00:00Z"), harness: "codex", role: "user", sessionId: "c3" },
        ],
        tokenRecords: [
          { harness: "codex", model: "gpt-5", date: "2025-11-10", inputTokens: 1_000_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 200_000 },
          { harness: "codex", model: "gpt-5.4", date: "2026-01-12", inputTokens: 2_000_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 500_000 },
          { harness: "codex", model: "gpt-5.4", date: "2026-11-15", inputTokens: 3_000_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 600_000 },
        ],
      },
    ],
    { timeRange: resolveTimeRange({ all: true }) }
  );
  const cyTl = crossYearSummary.rhythm.modelTimeline;
  assert.ok(cyTl && cyTl.granularity === "month");
  assert.ok(cyTl.buckets.length <= 12, "Multi-year timeline must cap at latest 12 months");
  assert.equal(cyTl.buckets.some((b) => b.key === "2026-11" && b.totalTokens === 3_600_000), true, "2026-11 must not fold 2025-11 tokens");
  assert.equal(crossYearSummary.modelsOther, undefined, "<= 5 models must not emit modelsOther");
  const vmCross = buildViewModel({ summary: crossYearSummary, lang: "zh", theme: "receipt" });
  assert.equal(vmCross.models.rows.length, 2);
  assert.equal(vmCross.models.rows.some((r) => r.isOther), false);

  // 3. Short 30-day rolling window automatically switches to weekly granularity
  const shortSummary = aggregateResults(
    [
      {
        harness: "claude",
        detected: true,
        sessions: [
          { id: "w1", harness: "claude", startedAt: Date.parse("2026-11-04T10:00:00Z"), userTurns: 4, assistantTurns: 4, toolCalls: 2, hasTokenData: true, models: { "claude-opus-5-5": 4 } },
          { id: "w2", harness: "claude", startedAt: Date.parse("2026-11-18T10:00:00Z"), userTurns: 4, assistantTurns: 4, toolCalls: 2, hasTokenData: true, models: { "gpt-5.4": 4 } },
        ],
        events: [
          { ts: Date.parse("2026-11-04T10:00:00Z"), harness: "claude", role: "user", sessionId: "w1" },
          { ts: Date.parse("2026-11-18T10:00:00Z"), harness: "claude", role: "user", sessionId: "w2" },
        ],
        tokenRecords: [
          { harness: "claude", model: "claude-opus-5-5", date: "2026-11-04", inputTokens: 1_200_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 300_000 },
          { harness: "claude", model: "gpt-5.4", date: "2026-11-18", inputTokens: 2_500_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 500_000 },
        ],
      },
    ],
    { timeRange: resolveTimeRange({ days: 30, nowMs: Date.parse("2026-11-30T12:00:00Z") }) }
  );
  assert.equal(shortSummary.rhythm.modelTimeline?.granularity, "week", "30-day window must use weekly buckets");
  assert.ok(shortSummary.rhythm.modelTimeline.buckets.length >= 3);

  // 4. Claude stats-cache fallback (both new cumulativeFallback and legacy packet signature) never fabricates peakTokenDay or timeline spike, while keeping total tokens
  const legacySnapshotSummary = aggregateResults(
    [
      {
        harness: "claude",
        detected: true,
        sessions: [
          { id: "hist-1", harness: "claude", startedAt: Date.parse("2026-03-10T10:00:00Z"), userTurns: 12, assistantTurns: 0, toolCalls: 0, hasTokenData: false, models: {} },
        ],
        events: [
          { ts: Date.parse("2026-03-10T10:00:00Z"), harness: "claude", role: "user", sessionId: "hist-1" },
        ],
        tokenRecords: [
          { harness: "claude", model: "claude-opus-5-5", date: "2026-11-29", inputTokens: 50_000_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 10_000_000 },
        ],
      },
    ],
    { year: "2026" }
  );
  assert.equal(legacySnapshotSummary.tokens.billableNewTokens, 60_000_000, "Total tokens from stats-cache snapshot must still be preserved");
  assert.equal(legacySnapshotSummary.rhythm.peakTokenDay, null, "Cumulative stats-cache snapshot must never fabricate peakTokenDay");
  assert.equal(legacySnapshotSummary.rhythm.modelTimeline, undefined, "Cumulative stats-cache snapshot must never fabricate modelTimeline");

  // 5. Claude 30-day pruned earlier months emit ONE compact leading gap bucket (01–09) before detailed Oct–Nov bars
  const prunedGapSummary = aggregateResults(
    [
      {
        harness: "claude",
        detected: true,
        sessions: [
          { id: "h-jan", harness: "claude", startedAt: Date.parse("2026-01-15T10:00:00Z"), userTurns: 8, assistantTurns: 0, toolCalls: 0, hasTokenData: false, models: {} },
          { id: "h-sep", harness: "claude", startedAt: Date.parse("2026-09-10T10:00:00Z"), userTurns: 8, assistantTurns: 0, toolCalls: 0, hasTokenData: false, models: {} },
          { id: "p-oct", harness: "claude", startedAt: Date.parse("2026-10-12T10:00:00Z"), userTurns: 10, assistantTurns: 10, toolCalls: 4, hasTokenData: true, models: { "claude-sonnet-5": 10 } },
          { id: "p-nov", harness: "claude", startedAt: Date.parse("2026-11-12T10:00:00Z"), userTurns: 12, assistantTurns: 12, toolCalls: 5, hasTokenData: true, models: { "claude-opus-5-5": 12 } },
        ],
        events: [
          { ts: Date.parse("2026-01-15T10:00:00Z"), harness: "claude", role: "user", sessionId: "h-jan" },
          { ts: Date.parse("2026-09-10T10:00:00Z"), harness: "claude", role: "user", sessionId: "h-sep" },
          { ts: Date.parse("2026-10-12T10:00:00Z"), harness: "claude", role: "user", sessionId: "p-oct" },
          { ts: Date.parse("2026-11-12T10:00:00Z"), harness: "claude", role: "user", sessionId: "p-nov" },
        ],
        tokenRecords: [
          { harness: "claude", model: "claude-sonnet-5", date: "2026-10-12", inputTokens: 3_000_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 500_000 },
          { harness: "claude", model: "claude-opus-5-5", date: "2026-11-12", inputTokens: 6_000_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 1_000_000 },
        ],
      },
    ],
    { year: "2026" }
  );
  const gapTl = prunedGapSummary.rhythm.modelTimeline;
  assert.ok(gapTl && gapTl.buckets.length === 3, "Pruned Jan-Sep + logged Oct-Nov must collapse into 1 gap + 2 real buckets");
  assert.equal(gapTl.buckets[0].isGap, true);
  assert.equal(gapTl.buckets[0].label, "01–09");

  // 6. Deterministic peakTokenDay tie-break (order-independent: later date wins)
  const recA = { harness: "codex", model: "gpt-5.4", date: "2026-05-01", inputTokens: 1_000_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 0 };
  const recB = { harness: "codex", model: "gpt-5.4", date: "2026-08-01", inputTokens: 1_000_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 0 };
  const tie1 = aggregateResults([{ harness: "codex", detected: true, sessions: [], events: [], tokenRecords: [recA, recB] }], { year: "2026" });
  const tie2 = aggregateResults([{ harness: "codex", detected: true, sessions: [], events: [], tokenRecords: [recB, recA] }], { year: "2026" });
  assert.equal(tie1.rhythm.peakTokenDay.date, "2026-08-01");
  assert.equal(tie2.rhythm.peakTokenDay.date, "2026-08-01");

  // 7. Canvas 2D Card 05 & Long Receipt render cleanly across all 5 skins × ZH/EN and paint every month's token label + chart total
  const prevDoc = globalThis.document;
  const prevPath2D = globalThis.Path2D;
  const makeMockCanvas = () => {
    const drawnTexts = [];
    const ctx = {
      font: "14px sans-serif",
      fillStyle: "#000",
      strokeStyle: "#000",
      lineWidth: 1,
      globalAlpha: 1,
      globalCompositeOperation: "source-over",
      textAlign: "left",
      textBaseline: "alphabetic",
      save() {},
      restore() {},
      scale() {},
      translate() {},
      rotate() {},
      transform() {},
      setTransform() {},
      clip() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      arcTo() {},
      ellipse() {},
      quadraticCurveTo() {},
      bezierCurveTo() {},
      rect() {},
      roundRect() {},
      fill() {},
      stroke() {},
      fillRect() {},
      strokeRect() {},
      clearRect() {},
      setLineDash() {},
      drawImage() {},
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w) * Math.max(1, h) * 4), width: w, height: h }),
      putImageData() {},
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      createPattern: () => ({}),
      getTransform: () => ({ a: 1, b: 0 }),
      measureText(str) {
        const m = String(this.font).match(/(\d+(?:\.\d+)?)px/);
        const sz = m ? Number(m[1]) : 14;
        return { width: Array.from(String(str || "")).length * sz * 0.62 };
      },
      fillText(str) {
        drawnTexts.push(String(str));
      },
      strokeText() {},
    };
    return {
      width: 0,
      height: 0,
      _drawnTexts: drawnTexts,
      getContext: () => ctx,
    };
  };
  globalThis.Path2D = class MockPath2D {};
  globalThis.document = { createElement: () => makeMockCanvas() };
  try {
    for (const theme of SKIN_IDS) {
      for (const lang of ["zh", "en"]) {
        const stateObj = { summary: demo.summary, narrative: demo.narrative, localLabels: demo.localLabels, lang, tone: "fieldnotes", theme };
        const cModels = renderCardToCanvas("models", stateObj);
        const joinedCompact = cModels._drawnTexts.join("");
        const joined = cModels._drawnTexts.join(" | ");
        assert.ok(joinedCompact.includes("96.4M"), `Canvas Card 05 (${theme}/${lang}) must draw chart total 96.4M`);
        assert.ok(joined.includes("4.8M") && joined.includes("13.4M") && joined.includes("6.7M"), `Canvas Card 05 (${theme}/${lang}) must draw monthly token counts for every month, not just peak`);
        const cLong = renderLongReceiptCanvas(stateObj);
        assert.ok(cLong._drawnTexts.length > 0, `Long receipt (${theme}/${lang}) must render cleanly with Other row`);
      }
    }
  } finally {
    globalThis.document = prevDoc;
    globalThis.Path2D = prevPath2D;
  }

  // 8. Stacked bar height proportionality (zero peak overflow, zero short-bar inflation) & fmtBarCompact boundaries
  const peakLaid = layoutStackedSegments(
    [
      { ratio: 7.0 / 13.4, color: "#1" },
      { ratio: 4.9 / 13.4, color: "#2" },
      { ratio: 0.5 / 13.4, color: "#3" },
      { ratio: 0.7 / 13.4, color: "#4" },
      { ratio: 0.2 / 13.4, color: "#5" },
      { ratio: 0.1 / 13.4, color: "#6" },
    ],
    112
  );
  assert.ok(Math.abs(peakLaid.totalH - 112) < 0.01, "Peak bar must land exactly at plotH without overflow");
  const peakSegSum = peakLaid.items.reduce((acc, it) => acc + it.h, 0);
  assert.ok(Math.abs(peakSegSum - peakLaid.totalH) < 0.01, "Sum of peak segments must equal totalH exactly");
  assert.ok(peakLaid.items[5].h >= 1.49, "Tiny sliver in peak bar remains visible without overflowing plotH");

  const shortLaid = layoutStackedSegments(
    [
      { ratio: 0.01, color: "#1" },
      { ratio: 0.01, color: "#2" },
      { ratio: 0.01, color: "#3" },
      { ratio: 0.01, color: "#4" },
      { ratio: 0.005, color: "#5" },
      { ratio: 0.005, color: "#6" },
    ],
    112
  );
  assert.ok(Math.abs(shortLaid.totalH - 5.6) < 0.01, "Small 5% bar must stay strictly proportional (never 6x inflated)");

  assert.equal(fmtBarCompact(999_600), "1.0M");
  assert.equal(fmtBarCompact(99_960_000), "100M");
  assert.equal(fmtBarCompact(9_960), "10K");

  // 9. Packet rollupTokenRecords preserves cumulativeFallback; multi-date merged legacy Claude snapshots stay isolated
  const rolledFallback = rollupTokenRecords([
    { harness: "claude", model: "claude-opus-5-5", date: "", cumulativeFallback: true, inputTokens: 1_000_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 200_000 },
  ]);
  assert.equal(rolledFallback.length, 1);
  assert.equal(rolledFallback[0].cumulativeFallback, true);
  assert.equal(rolledFallback[0].date, "");

  const mergedLegacyClaude = aggregateResults(
    [
      {
        harness: "claude",
        detected: true,
        sessions: [
          { id: "h-a", harness: "claude", startedAt: Date.parse("2026-03-10T10:00:00Z"), userTurns: 5, assistantTurns: 0, toolCalls: 0, hasTokenData: false, models: {} },
          { id: "h-b", harness: "claude", startedAt: Date.parse("2026-07-10T10:00:00Z"), userTurns: 5, assistantTurns: 0, toolCalls: 0, hasTokenData: false, models: {} },
        ],
        events: [
          { ts: Date.parse("2026-03-10T10:00:00Z"), harness: "claude", role: "user", sessionId: "h-a" },
          { ts: Date.parse("2026-07-10T10:00:00Z"), harness: "claude", role: "user", sessionId: "h-b" },
        ],
        tokenRecords: [
          { harness: "claude", model: "claude-opus-5-5", date: "2026-05-01", inputTokens: 10_000_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 1_000_000 },
          { harness: "claude", model: "claude-opus-5-5", date: "2026-08-01", inputTokens: 12_000_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 1_000_000 },
        ],
      },
    ],
    { year: "2026" }
  );
  assert.equal(mergedLegacyClaude.rhythm.peakTokenDay, null, "Merged legacy Claude snapshots across 2 dates must stay isolated from peakTokenDay");
  assert.equal(mergedLegacyClaude.rhythm.modelTimeline, undefined, "Merged legacy Claude snapshots must not fabricate modelTimeline");

  // 10. >12 months truncation & undated fallback expose honest chart total labels; custom <=45d range uses weekly buckets
  const longSpanRecords = [];
  for (let i = 0; i < 14; i++) {
    const y = i < 3 ? 2025 : 2026;
    const m = i < 3 ? 10 + i : i - 2;
    longSpanRecords.push({
      harness: "codex",
      model: "gpt-5.4",
      date: `${y}-${String(m).padStart(2, "0")}-10`,
      inputTokens: 1_000_000,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      outputTokens: 0,
    });
  }
  const longSpanSummary = aggregateResults(
    [{ harness: "codex", detected: true, sessions: [], events: [], tokenRecords: longSpanRecords }],
    { timeRange: resolveTimeRange({ year: "all" }) }
  );
  assert.equal(longSpanSummary.rhythm.modelTimeline.truncated, true);
  assert.equal(longSpanSummary.rhythm.modelTimeline.buckets.length, 12);
  const longSpanVmZh = buildViewModel({ summary: longSpanSummary, narrative: demo.narrative, lang: "zh", theme: "receipt" });
  const longSpanVmEn = buildViewModel({ summary: longSpanSummary, narrative: demo.narrative, lang: "en", theme: "receipt" });
  assert.ok(longSpanVmZh.models.chart.totalLabel.startsWith("近12月 "), `Truncated ZH chart total must indicate 近12月, got ${longSpanVmZh.models.chart.totalLabel}`);
  assert.ok(longSpanVmEn.models.chart.totalLabel.startsWith("LAST 12M "), `Truncated EN chart total must indicate LAST 12M, got ${longSpanVmEn.models.chart.totalLabel}`);

  const customRangeSummary = aggregateResults(
    [
      {
        harness: "codex",
        detected: true,
        sessions: [],
        events: [],
        tokenRecords: [
          { harness: "codex", model: "gpt-5.4", date: "2026-10-22", inputTokens: 1_000_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 0 },
          { harness: "codex", model: "gpt-5.4", date: "2026-11-12", inputTokens: 2_000_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 0 },
        ],
      },
    ],
    { timeRange: resolveTimeRange({ from: "2026-10-20", to: "2026-11-18" }) }
  );
  assert.equal(customRangeSummary.rhythm.modelTimeline.granularity, "week", "Custom <=45d --from/--to range should use weekly buckets");

  const mixedUndatedSummary = aggregateResults(
    [
      {
        harness: "claude",
        detected: true,
        sessions: [],
        events: [],
        tokenRecords: [
          { harness: "claude", model: "claude-opus-5-5", date: "", cumulativeFallback: true, inputTokens: 50_000_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 0 },
        ],
      },
      {
        harness: "codex",
        detected: true,
        sessions: [],
        events: [],
        tokenRecords: [
          { harness: "codex", model: "gpt-5.4", date: "2026-09-10", inputTokens: 5_000_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 0 },
          { harness: "codex", model: "gpt-5.4", date: "2026-10-10", inputTokens: 6_000_000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 0 },
        ],
      },
    ],
    { year: "2026" }
  );
  assert.equal(mixedUndatedSummary.rhythm.modelTimeline.hasUndatedTokens, true);
  const mixedVmZh = buildViewModel({ summary: mixedUndatedSummary, narrative: demo.narrative, lang: "zh", theme: "receipt" });
  const mixedVmEn = buildViewModel({ summary: mixedUndatedSummary, narrative: demo.narrative, lang: "en", theme: "receipt" });
  assert.ok(mixedVmZh.models.chart.totalLabel.startsWith("明细 "), `Mixed undated ZH label should clarify 明细, got ${mixedVmZh.models.chart.totalLabel}`);
  assert.ok(mixedVmEn.models.chart.totalLabel.startsWith("DATED "), `Mixed undated EN label should clarify DATED, got ${mixedVmEn.models.chart.totalLabel}`);
});

test("v0.1.6 safety & export regressions: default alias privacy, pure English SBTI, and fenced/broken narrative fallback", async () => {
  const { spawnSync } = await import("node:child_process");
  const demo = buildDemoBundle();
  const secretRepo = "zz-secret-repo-test-991";
  const fakeLabels = { ...demo.localLabels, "Project #A": secretRepo };

  // 1. Default export with localLabels must hide real repo names (alias mode)
  const vmDefault = buildViewModel({ summary: demo.summary, narrative: demo.narrative, localLabels: fakeLabels, lang: "en", tone: "deadpan", options: {} });
  assert.equal(vmDefault.privacyMode, "alias");
  assert.ok(!JSON.stringify(vmDefault).includes(secretRepo), "Default export must not leak local repo short name");

  // 2. Explicit personal mode must reveal real repo names
  const vmPersonal = buildViewModel({ summary: demo.summary, narrative: demo.narrative, localLabels: fakeLabels, lang: "en", tone: "deadpan", options: { privacyMode: "personal" } });
  assert.equal(vmPersonal.privacyMode, "personal");
  assert.ok(JSON.stringify(vmPersonal).includes(secretRepo), "Explicit personal mode must show real repo short name");

  // 3. English SBTI ZZZZ must never emit Chinese altTitle
  const zzzzSummary = { ...demo.summary, sbti: { ...demo.summary.sbti, code: "ZZZZ", isHidden: true, base: "QWNA" } };
  const vmEn = buildViewModel({ summary: zzzzSummary, narrative: demo.narrative, localLabels: fakeLabels, lang: "en", tone: "fieldnotes", options: {} });
  assert.equal(vmEn.sbti.altTitle, "");
  assert.ok(!/[\u4e00-\u9fff]/.test(`${vmEn.sbti.title} ${vmEn.sbti.altTitle} ${vmEn.sbti.roast}`));

  // 4. Fenced and malformed narrative.json files fall back cleanly without aborting HTML generation
  const cliPath = path.resolve(__dirname, "../bin/cli.mjs");
  const tmpDir = mkTempHome();
  try {
    const sPath = path.join(tmpDir, "summary.json");
    const fencedPath = path.join(tmpDir, "fenced-narrative.json");
    const brokenPath = path.join(tmpDir, "broken-narrative.json");
    const out1 = path.join(tmpDir, "out-fenced.html");
    const out2 = path.join(tmpDir, "out-broken.html");
    fs.writeFileSync(sPath, JSON.stringify(stripSummaryForDisk(demo.summary)), "utf8");
    fs.writeFileSync(fencedPath, "```json\n" + JSON.stringify(demo.narrative) + "\n```", "utf8");
    fs.writeFileSync(brokenPath, "{ malformed json", "utf8");
    const r1 = spawnSync(process.execPath, [cliPath, "--html", "--no-open", "--summary", sPath, "--narrative", fencedPath, "--out", out1], { encoding: "utf8" });
    assert.equal(r1.status, 0, "Fenced narrative.json should succeed");
    assert.ok(fs.existsSync(out1), "Fenced narrative.json should emit HTML");
    const r2 = spawnSync(process.execPath, [cliPath, "--html", "--no-open", "--summary", sPath, "--narrative", brokenPath, "--out", out2], { encoding: "utf8" });
    assert.equal(r2.status, 0, "Malformed narrative.json should gracefully fall back to built-in copy");
    assert.ok(fs.existsSync(out2), "Malformed narrative.json fallback should emit HTML");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Card 09 candid closingNote upgrade: single-sender baseline habit anchors in senderDossier & SKILL.md guardrails", async () => {
  const { buildNarrativeInput } = await import("../src/narrative-engine.mjs");
  const makeTs = (iso) => Date.parse(iso);
  // harnesses[0] = Claude Code: 6 sessions (4 one-shots => 67%, total 12 turns => avg 2.0),
  // peak hour 15:00 Asia/Shanghai, active Feb 01 -> Feb 20 (18 silent days between),
  // while rival Codex has 03:00 late-night bursts and zero gap.
  const isolatedSummary = aggregateResults(
    [
      {
        harness: "claude",
        detected: true,
        sessions: [
          { id: "c1", harness: "claude", startedAt: makeTs("2026-02-01T15:10:00+08:00"), userTurns: 1, assistantTurns: 1, toolCalls: 2, maxConsecutiveTools: 1, projectHash: "h-a" },
          { id: "c2", harness: "claude", startedAt: makeTs("2026-02-01T15:40:00+08:00"), userTurns: 1, assistantTurns: 1, toolCalls: 1, maxConsecutiveTools: 1, projectHash: "h-a" },
          { id: "c3", harness: "claude", startedAt: makeTs("2026-02-20T15:05:00+08:00"), userTurns: 6, assistantTurns: 6, toolCalls: 8, maxConsecutiveTools: 4, projectHash: "h-a" },
          { id: "c4", harness: "claude", startedAt: makeTs("2026-02-20T15:30:00+08:00"), userTurns: 1, assistantTurns: 1, toolCalls: 1, maxConsecutiveTools: 1, projectHash: "h-a" },
          { id: "c5", harness: "claude", startedAt: makeTs("2026-02-21T15:15:00+08:00"), userTurns: 2, assistantTurns: 2, toolCalls: 3, maxConsecutiveTools: 2, projectHash: "h-a" },
          { id: "c6", harness: "claude", startedAt: makeTs("2026-02-22T10:15:00+08:00"), userTurns: 1, assistantTurns: 1, toolCalls: 1, maxConsecutiveTools: 1, projectHash: "h-a" },
        ],
        events: [
          { ts: makeTs("2026-02-01T15:10:00+08:00"), role: "user", harness: "claude", sessionId: "c1", projectHash: "h-a" },
          { ts: makeTs("2026-02-01T15:40:00+08:00"), role: "user", harness: "claude", sessionId: "c2", projectHash: "h-a" },
          { ts: makeTs("2026-02-20T15:05:00+08:00"), role: "user", harness: "claude", sessionId: "c3", projectHash: "h-a" },
          { ts: makeTs("2026-02-20T15:30:00+08:00"), role: "user", harness: "claude", sessionId: "c4", projectHash: "h-a" },
          { ts: makeTs("2026-02-21T15:15:00+08:00"), role: "user", harness: "claude", sessionId: "c5", projectHash: "h-a" },
          { ts: makeTs("2026-02-22T10:15:00+08:00"), role: "user", harness: "claude", sessionId: "c6", projectHash: "h-a" },
        ],
        tokenRecords: [],
      },
      {
        harness: "codex",
        detected: true,
        sessions: [
          { id: "x1", harness: "codex", startedAt: makeTs("2026-02-10T03:00:00+08:00"), userTurns: 5, assistantTurns: 5, toolCalls: 5, maxConsecutiveTools: 2, projectHash: "h-b" },
        ],
        events: [
          { ts: makeTs("2026-02-10T03:00:00+08:00"), role: "user", harness: "codex", sessionId: "x1", projectHash: "h-b" },
          { ts: makeTs("2026-02-10T03:05:00+08:00"), role: "user", harness: "codex", sessionId: "x1", projectHash: "h-b" },
          { ts: makeTs("2026-02-10T03:10:00+08:00"), role: "user", harness: "codex", sessionId: "x1", projectHash: "h-b" },
          { ts: makeTs("2026-02-10T03:15:00+08:00"), role: "user", harness: "codex", sessionId: "x1", projectHash: "h-b" },
          { ts: makeTs("2026-02-10T03:20:00+08:00"), role: "user", harness: "codex", sessionId: "x1", projectHash: "h-b" },
          { ts: makeTs("2026-02-10T03:25:00+08:00"), role: "user", harness: "codex", sessionId: "x1", projectHash: "h-b" },
          { ts: makeTs("2026-02-10T03:30:00+08:00"), role: "user", harness: "codex", sessionId: "x1", projectHash: "h-b" },
        ],
        tokenRecords: [],
      },
    ],
    { year: "2026", timeZone: "Asia/Shanghai" }
  );

  assert.equal(isolatedSummary.harnesses[0].id, "claude");
  const sd = isolatedSummary.senderDossier;
  assert.equal(sd.ownAvgTurns, 2);
  assert.equal(sd.ownOneShotPct, 67);
  assert.equal(sd.ownPeakHour, 15, "ownPeakHour must reflect Claude's 15:00 peak and ignore Codex's 03:00 events");
  assert.deepEqual(
    sd.longestQuietGap,
    { days: 18, resumeDate: "2026-02-20" },
    "longestQuietGap must count silent days strictly for Claude (ignoring Codex activity on Feb 10)"
  );

  const ni = buildNarrativeInput(stripSummaryForDisk(isolatedSummary));
  assert.equal(ni.senderDossier.ownAvgTurns, 2);
  assert.equal(ni.senderDossier.ownOneShotPct, 67);
  assert.equal(ni.senderDossier.ownPeakHour, 15);
  assert.deepEqual(ni.senderDossier.longestQuietGap, { days: 18, resumeDate: "2026-02-20" });

  // SKILL.md Card 09 candor & baseline-vs-moment guidance check
  const skillMd = fs.readFileSync(path.resolve(__dirname, "../SKILL.md"), "utf8");
  assert.ok(skillMd.includes("--disable memories") && skillMd.includes("without parent history"), "Writer must start isolated");
  assert.ok(skillMd.includes("--letter-lock") && skillMd.includes("Stop until the user confirms"), "No automatic lock");
  assert.ok(skillMd.includes("Barnum-effect flattery"), "SKILL.md must guard against generic Barnum-effect flattery");
  assert.ok(skillMd.includes("Memory Letter Mode"), "SKILL.md must document opt-in Memory Letter Mode");
});

test("Two-page long letter pagination & post-generation redaction (Memory Letter Mode)", async () => {
  const { lintAndNormalizeNarrative, postRedactProse } = await import("../src/narrative-engine.mjs");
  const { buildViewModel, splitLetterPages, getSkinHeader } = await import("../src/web/export.js");
  const demo = buildDemoBundle();
  const labels = {
    "Project #A": "silicon-buddy-wrapped",
    "Project #B": "science-video-workflow",
  };

  // 1. Post-redaction reverse-maps real project names to Project #X and scrubs paths/emails/secrets while keeping paragraphs
  const rawMemoryLetter = [
    "今年从二月开始，你在 silicon-buddy-wrapped 里和我磨了整整九十八轮，顺手在 /Users/alice/dev/secret.txt 里留了笔记，还发过给 alice@example.com 的草稿，甚至贴过一段 sk-proj-abcdefghijklmnop12345678。",
    "到了秋天，你又转去折腾 science-video-workflow，平时习惯快进快出，四分之三的窗口一轮就结束，平均每场也就三轮。",
    "可真碰到你在意的那一件事，你反而能对着同一个窗口沉住气反复打磨，连着九十六天一天也没断过。",
    "年底了，别总急着开下一个新窗口。这一年你已经证明过自己能跑多远，偶尔合上电脑歇一天也没什么关系。",
  ].join("\n\n");

  const pr = postRedactProse(rawMemoryLetter, labels, "zh");
  assert.equal(pr.redactedSecrets, true);
  assert.equal(pr.normalizedLabels, true);
  assert.ok(pr.text.includes("Project #A"), "real project short name must reverse-map to Project #A");
  assert.ok(pr.text.includes("Project #B"), "second project short name must reverse-map to Project #B");
  assert.ok(!pr.text.includes("silicon-buddy-wrapped"), "real repo name must be normalized in stored prose");
  assert.ok(!pr.text.includes("/Users/alice"), "absolute home path must be scrubbed");
  assert.ok(!pr.text.includes("alice@example.com"), "email must be scrubbed");
  assert.ok(!pr.text.includes("sk-proj-"), "API key token must be scrubbed");

  const linted = lintAndNormalizeNarrative(
    {
      source: "agent-crafted",
      letterMode: "memory",
      defaultLang: "zh",
      defaultTone: "fieldnotes",
      i18n: {
        zh: {
          fieldnotes: {
            yearKeyword: "长明",
            personaTitle: "你在多个搭子之间来回切换，最忙总在零点",
            coverObservation: "九月六号起连续九十六天开工，白天常驻接活，重活则交给长链路。",
            closingNote: rawMemoryLetter,
            letterSign: "Codex · 案头旧搭子",
          },
        },
      },
    },
    demo.summary,
    { localLabels: labels }
  );

  assert.equal(linted.narrative.letterMode, "memory");
  assert.ok(linted.narrative.i18n.zh.fieldnotes.letter.includes("\n\n"), "multi-paragraph breaks must be preserved in closingNote");
  assert.ok(!linted.narrative.i18n.zh.fieldnotes.letter.includes("silicon-buddy-wrapped"));

  // 2. Long letter auto-paginates into 2 stationery cards (10-card deck) while short letters stay 1 page (9-card deck)
  const pages = splitLetterPages(linted.narrative.i18n.zh.fieldnotes.letter, false);
  assert.equal(pages.length, 2, "long multi-paragraph letter must split cleanly into 2 pages");
  assert.equal(splitLetterPages("一段简短的百字收尾回信，用来确认短回信保持单页九张卡。", false).length, 1);

  // 3. Personal mode restores real names live; Alias / Redact modes mask them cleanly across BOTH pages
  const vmPersonal = buildViewModel({
    summary: demo.summary,
    narrative: linted.narrative,
    localLabels: labels,
    lang: "zh",
    tone: "fieldnotes",
    options: { privacyMode: "personal" },
  });
  assert.equal(vmPersonal.deck.length, 10);
  assert.equal(vmPersonal.deck[8], "letter");
  assert.equal(vmPersonal.deck[9], "letter2");
  assert.equal(vmPersonal.letter.hasPage2, true);
  assert.ok(vmPersonal.letter.text.includes("silicon-buddy-wrapped"), "personal mode must display real project name on page 1");
  assert.ok(vmPersonal.letter2.text.length > 40, "page 2 must carry the closing half of the letter");
  assert.ok(vmPersonal.letter.videoText.length > 0 && vmPersonal.letter.videoText.length < vmPersonal.letter.fullText.length, "videoText must extract a concise closing highlight");

  const vmAlias = buildViewModel({
    summary: demo.summary,
    narrative: linted.narrative,
    localLabels: labels,
    lang: "zh",
    tone: "fieldnotes",
    options: { privacyMode: "alias" },
  });
  assert.ok(!vmAlias.letter.text.includes("silicon-buddy-wrapped"), "alias mode must hide real project names inside letter page 1");
  assert.ok(!vmAlias.letter2.text.includes("science-video-workflow"), "alias mode must hide real project names inside letter page 2");
  assert.ok(vmAlias.letter.text.includes("神秘项目 A"), "alias mode must show masked alias");

  // 4. All 5 skins resolve headers cleanly for letter2
  for (const skin of ["receipt", "ink", "acid", "risograph", "guofeng"]) {
    const hd = getSkinHeader(skin, "letter2", "zh", "2026", { deck: vmPersonal.deck });
    assert.ok(hd && hd.summaryKicker, `skin ${skin} must resolve header for letter2`);
  }
});
