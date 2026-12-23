import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { discoverAllHarnesses, scanAllHarnesses } from "../src/adapters/index.mjs";
import { aggregateResults, stripSummaryForDisk } from "../src/aggregate.mjs";
import { resolveAgentIconId } from "../src/web/icons.js";

const now = "2026-12-10T01:00:00Z";
function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-orca-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  function log(name, rows) {
    const file = path.join(home, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, rows.map((row) => JSON.stringify({ timestamp: now, ...row })).join("\n") + "\n");
  }
  const scan = async (...include) => {
    const results = await scanAllHarnesses({ homeDir: home, include, year: "2026", tz: "UTC" });
    assert.ok(!results.some((r) => r.warnings.some((m) => m.includes("异常"))));
    return Object.fromEntries(results.map((r) => [r.harness, r]));
  };
  return { home, log, scan };
}
const meta = (id, fields = {}) => ({ type: "session_meta", payload: { id, source: "vscode", ...fields } });
const user = { type: "response_item", payload: { type: "message", role: "user", content: "PRIVATE_TEXT" } };
const tool = { type: "response_item", payload: { type: "function_call", name: "read" } };
const usage = (total, amount, timestamp = now) => ({
  type: "event_msg", timestamp, payload: { type: "token_count", info: {
    total_token_usage: { total_tokens: total }, last_token_usage: { input_tokens: amount },
  } },
});

test("Orca routes Codex headers once, skips inherited agent history, and separates SQLite projections", async (t) => {
  const { home, log, scan } = fixture(t);
  const originator = "orca_desktop";
  const parent = [meta("main", { originator }), user, tool, usage(9, 9)];
  log(".codex/sessions/2026/live.jsonl", parent);
  log(".codex/archived_sessions/main.jsonl", parent.slice(0, 2));
  log(".codex/sessions/2026/child.jsonl", [
    meta("child", { originator, thread_source: "subagent", session_id: "main", subagent_history_start_ordinal: 5 }),
    ...parent, tool, usage(4, 4),
  ]);
  log(".codex/sessions/2026/native.jsonl", [meta("native", { originator: "Codex Desktop" }), user]);
  const db = new DatabaseSync(path.join(home, ".codex/state_5.sqlite"));
  db.exec(`CREATE TABLE threads (id, created_at, updated_at, cwd, originator);
    INSERT INTO threads VALUES ('main','${now}',NULL,NULL,NULL), ('child','${now}',NULL,NULL,NULL),
      ('pruned','${now}',NULL,NULL,'orca_desktop'), ('native','${now}',NULL,NULL,NULL);`);
  db.close();
  const solo = discoverAllHarnesses(home, { include: ["orca"] })[0];
  const together = discoverAllHarnesses(home, { include: ["orca", "codex"] });
  assert.equal(solo.detected, false);
  assert.equal(solo.totalBytes, together.reduce((sum, entry) => sum + entry.totalBytes, 0));
  const { orca, codex } = await scan("codex", "orca");
  assert.equal(codex.sessions.length, 1);
  assert.equal(orca.sessions.length, 3);
  assert.equal(orca.events.filter((e) => e.role === "user").length, 1);
  assert.equal(orca.events.filter((e) => e.role === "session").length, 1);
  assert.equal(orca.sessions.find(s => s.metadataOnly).userTurns, 0);
  assert.deepEqual(orca.tokenRecords.map((r) => r.inputTokens).sort(), [4, 9]);
  assert.equal(orca.toolBreakdown.read, 2);
  assert.ok(orca.events.every((e) => orca.sessions.some((s) => s.id === e.sessionId)));
  assert.deepEqual((await scan("orca")).orca, orca);
  assert.deepEqual((await scan("codex")).codex, codex);
  assert.equal(resolveAgentIconId("Orca"), "orca");
  const summary = stripSummaryForDisk(aggregateResults([codex, orca], { year: 2026 }));
  assert.ok(!JSON.stringify(summary).includes("PRIVATE_TEXT"));
});

test("Codex uses SQLite for missing originators without overriding explicit native headers", async (t) => {
  const { home, log, scan } = fixture(t);
  log(".codex/sessions/one.jsonl", [meta("one"), user, user]);
  log(".codex/sessions/two.jsonl", [meta("two", { originator: "cli" }), user]);
  const db = new DatabaseSync(path.join(home, ".codex/state_5.sqlite"));
  db.exec(`CREATE TABLE threads (id, created_at, updated_at, cwd, originator);
    INSERT INTO threads VALUES ('one','${now}',NULL,NULL,'orca_desktop'), ('two','${now}',NULL,NULL,'orca_desktop');`);
  db.close();
  const { codex, orca } = await scan("codex", "orca");
  assert.deepEqual(orca.sessions.map((s) => s.userTurns), [2]);
  assert.deepEqual(codex.sessions.map((s) => s.userTurns), [1]);
  assert.deepEqual((await scan("orca")).orca, orca);
  assert.deepEqual((await scan("codex")).codex, codex);
});

test("Shared storage alone is not evidence of Orca in a filtered dry run", async (t) => {
  const { home, log, scan } = fixture(t);
  log(".codex/sessions/test.jsonl", [meta("c", { originator: "Codex Desktop" }), user]);
  const cli = fileURLToPath(new URL("../bin/cli.mjs", import.meta.url));
  const output = execFileSync(process.execPath, [cli, "--dry-run", "--home", home, "--include", "orca"], { encoding: "utf8" });
  assert.match(output, /Orca 仅发现共享目录/);
  assert.match(output, /0\/1 .*1 个可读文件/);
  assert.equal((await scan("orca")).orca.detected, false);
});

test("Year filters keep resumed threads, exclude previous heartbeats, and tolerate legacy SQLite", async (t) => {
  const { home, log, scan } = fixture(t);
  const prev = "2025-12-31T14:00:00Z";
  log(".codex/sessions/2025/rollout.jsonl", [
    meta("old", { originator: "orca_desktop" }), usage(100, 100, prev), usage(100, 100), user, usage(110, 10),
  ]);
  const db = new DatabaseSync(path.join(home, ".codex/state_5.sqlite"));
  db.exec(`CREATE TABLE threads (id, created_at, updated_at, cwd);
    INSERT INTO threads VALUES ('old','${prev}',NULL,NULL), ('resumed','${prev}',NULL,NULL);`);
  db.close();
  const hist = new DatabaseSync(path.join(home, ".codex/thread_history_1.sqlite"));
  hist.exec(`CREATE TABLE thread_turns (thread_id, started_at);
    INSERT INTO thread_turns VALUES ('resumed','${prev}'), ('resumed','${now}');`);
  hist.close();
  const { orca, codex } = await scan("codex", "orca");
  assert.deepEqual(orca.tokenRecords.map((r) => r.inputTokens), [10]);
  assert.equal(codex.sessions[0].userTurns, 1);
  assert.equal(codex.sessions[0].startedAt, Date.parse(now));
});

test("Claude entrypoint wins over anonymous mirrors; explicit client switches and history are isolated", async (t) => {
  const { log, scan } = fixture(t);
  const row = { sessionId: "s", uuid: "q", type: "user", message: { role: "user", content: "private" } };
  log(".claude/projects/a/copy.jsonl", [row]);
  log(".claude/projects/b/s.jsonl", [
    { type: "system" }, { ...row, entrypoint: "orca" },
    { type: "assistant", sessionId: "s", message: { id: "m", role: "assistant", model: "opus", usage: { input_tokens: 22 }, content: [{ type: "tool_use", name: "Read", id: "T" }] } },
    { ...row, uuid: "cli", entrypoint: "cli" },
  ]);
  log(".claude/history.jsonl", [{ sessionId: "s", timestamp: "2026-12-10T01:02:00Z" }]);
  const { orca, claude } = await scan("claude", "orca");
  assert.equal(orca.sessions[0].userTurns, 1);
  assert.equal(orca.sessions[0].assistantTurns, 1);
  assert.equal(orca.toolBreakdown.Read, 1);
  assert.equal(orca.tokenRecords[0].inputTokens, 22);
  assert.equal(claude.sessions.length, 1);
  assert.equal(claude.sessions[0].userTurns, 1);
  assert.equal(claude.tokenRecords.length, 0);
  assert.deepEqual((await scan("orca")).orca, orca);
  assert.deepEqual((await scan("claude")).claude, claude);
});

test("Private Antigravity profiles count roots once, ignore nested prompts and prefer complete mirrors", async (t) => {
  const { home, log, scan } = fixture(t);
  const base = "Library/Application Support/orca/agy-sessions/profile";
  const file = (id) => `brain/${id}/.system_generated/logs/transcript.jsonl`;
  const input = { type: "USER_INPUT", source: "USER_EXPLICIT", content: "hello" };
  log(base + "/" + file("one"), [input]);
  log(base + "/" + file("two"), [input]);
  log(".gemini/antigravity/" + file("one"), [input, input]);
  log(".gemini/antigravity/" + file("three"), [input]);
  const db = new DatabaseSync(path.join(home, base, "conversation_summaries.db"));
  db.exec("CREATE TABLE conversation_summaries (conversation_id, nesting_depth); INSERT INTO conversation_summaries VALUES ('two', 1), ('unrelated', 0);");
  db.close();
  const item = discoverAllHarnesses(home, { include: ["orca"] })[0];
  assert.equal(item.detected, true);
  assert.equal(item.fileCount, 2);
  const { orca, antigravity } = await scan("antigravity", "orca");
  assert.deepEqual(orca.sessions.map((s) => s.userTurns), [2]);
  assert.deepEqual(antigravity.sessions.map((s) => s.userTurns), [1]);
  assert.deepEqual((await scan("orca")).orca, orca);
  assert.deepEqual((await scan("antigravity")).antigravity, antigravity);
});

test("Filtered checkup ignores a stale unfiltered summary", (t) => {
  const { home, log } = fixture(t);
  log(".codex/sessions/test.jsonl", [meta("o", { originator: "orca_desktop" }), user]);
  log(".silicon-buddy-wrapped/summary.json", []);
  const cli = fileURLToPath(new URL("../bin/cli.mjs", import.meta.url));
  const output = execFileSync(process.execPath, [cli, "checkup", "--home", home, "--include", "orca"], { encoding: "utf8" });
  assert.match(output, /Orca|体检/);
});
