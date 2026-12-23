import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { DatabaseSync } from "node:sqlite";
import { scanAllHarnesses } from "../src/adapters/index.mjs";
import { listInstalledSkillsDir, resolveTimeRange } from "../src/adapters/utils.mjs";
import { aggregateResults, classifyExternalTool } from "../src/aggregate.mjs";
import { buildCheckupPreview } from "../src/checkup-preview.mjs";
import { buildNarrativeInput } from "../src/narrative-engine.mjs";
import { buildPortablePayload } from "../src/bundle-html.mjs";
import { buildScanPacket, mergeAdapterSources } from "../src/packet.mjs";
import { createEmptyAdapterResult } from "../src/schema.mjs";
import { explicitSkillName, qualifiedToolName } from "../src/tool-evidence.mjs";
import { buildViewModel } from "../src/web/export.js";

const timestamp = "2026-04-13T09:20:00Z";
const timeRange = resolveTimeRange({ year: 2026, tz: "UTC" });
function homeFixture(t) {
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-tools-"));
  t.after(() => fs.rmSync(homeDir, { recursive: true, force: true }));
  return {
    homeDir,
    write(name, rows) {
      const file = path.join(homeDir, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, rows.map(o => JSON.stringify({ timestamp, ...o })).join("\n"));
    },
  };
}
function source(id, service = "mcp__one__a", skill = "plug:a", harness = "claude") {
  const res = createEmptyAdapterResult(harness);
  const ts = Date.parse(timestamp);
  res.detected = true;
  res.sessions.push({ id, harness, startedAt: ts, endedAt: ts, toolCalls: 2, userTurns: 1, models: {} });
  res.events.push({ ts, role: "user", sessionId: id, harness });
  res.toolBreakdown[service] = 1;
  res.skillUsage[skill] = 1;
  return res;
}

test("MCP requires positive namespace evidence and explicit Skill records exclude metadata", () => {
  for (const raw of ["js", "read_board", "swarm_wait", "mysterious", "mcp_tool", "mcp__x", "mcp____x",
    "mcp__s__", "mcp://a/b", "mcp/u/x/y", "mcp__email@example.test__x", "functions__js", "/home/x",
    "mcp__sk-proj-abcdefghijklmnopqrstuvwxyz__x"]) {
    assert.equal(classifyExternalTool(raw), null, raw);
  }
  for (const raw of ["mcp__Service_A__js", "mcp:Service_A:js", "mcp/Service_A/js", qualifiedToolName("js", "mcp__Service_A.")]) {
    assert.deepEqual(classifyExternalTool(raw), { name: "Service_A", kind: "mcp" });
  }
  assert.equal(classifyExternalTool(qualifiedToolName("js", "functions")), null);
  for (const invalid of ["{broken", "null", [], { name: "doc", action: "view" }, { name: "pkg", mode: "install" },
    { skill: "foo", source: "cli", origin: "preload" },
    { auto_loaded: true, name: "a" }, { name: "b", source: "auto-load" }, { skill: "a@demo.test" }]) {
    assert.equal(explicitSkillName(invalid), null);
  }
  assert.equal(explicitSkillName({ skill: "system:test" }), "system:test");
});

test("Isolated transcripts distinguish commands, documentation and calls across Claude, Codex, Orca and Antigravity", async t => {
  const { homeDir, write } = homeFixture(t);
  const doc = "/skills/doc-only/SKILL.md";
  const tool = (id, name, input, more = {}) => ({ type: "tool_use", id, name, input, ...more });
  const assistant = (sessionId, ...content) => ({ sessionId, type: "assistant", message: { role: "assistant", content } });
  const a = tool("a", "Skill", { skill: "pluginA:same" });
  write(".claude/projects/x/one.jsonl", [
    { sessionId: "one", type: "user", message: { role: "user", content: "<command-name>/demo</command-name>" } },
    assistant("one", tool("0", "Read", { file_path: doc }), a, a, tool("b", "Skill", { skill: "pluginB:same" }),
      tool("c", "Skill", { skill: "skip" }, { autoLoaded: true }), tool("d", "Skill", { skill: "skip", action: "manage" }),
      tool("e", "Skill", { skill: "skip" }, { namespace: "mcp__Docs" })),
    assistant("one", a), assistant("two", a),
  ]);
  write(".claude/projects/x/two.jsonl", [
    { ...assistant("third", a), entrypoint: "orca" },
  ]);
  const call = (call_id, namespace) => ({ type: "response_item", payload: { type: "function_call", call_id, name: "js", namespace } });
  write(".codex/sessions/one.jsonl", [
    { type: "session_meta", payload: { id: "one" } },
    { type: "response_item", payload: { type: "message", role: "user", content: [{ text: "$skip " + doc }] } },
    call("1", "functions"), call("1", "functions"), call("2", "mcp__Docs"), call("3", "mcp__other"),
    { type: "response_item", payload: { type: "function_call_output", name: "mcp__fake__x", call_id: "2" } },
  ]);
  const wrapper = { id: "wrap", name: "call_mcp_tool", arguments: { ServerName: '"Docs"', ToolName: "js" } };
  write(".gemini/antigravity/brain/example/.system_generated/logs/transcript.jsonl", [
    { type: "USER_INPUT", source: "USER_EXPLICIT", content: doc },
    { type: "PLANNER_RESPONSE", tool_calls: [wrapper, wrapper, { name: "read_board" }, { name: "swarm_wait" },
      { name: "read_file", arguments: { path: doc } }, { name: "write_file", arguments: { text: doc + doc } }] },
  ]);
  const root = path.join(homeDir, ".claude/skills");
  fs.mkdirSync(path.join(root, "no-manifest"), { recursive: true });
  write(".claude/skills/installed/SKILL.md", []);
  write(".claude/skills/.hidden/SKILL.md", []);
  assert.deepEqual(listInstalledSkillsDir(root), ["installed"]);
  const scanned = await scanAllHarnesses({ homeDir, year: "2026", include: ["claude", "codex", "orca", "antigravity"] });
  const summary = aggregateResults(scanned, { timeRange });
  assert.deepEqual(summary.foreman.externalTools.map(t => [t.name, t.count]), [["Docs", 3], ["other", 1]]);
  assert.equal(summary.foreman.externalToolCalls, 4);
  assert.equal(summary.harnesses.find(h => h.id === "codex").toolCalls, 3);
  assert.equal(summary.harnesses.find(h => h.id === "antigravity").toolCalls, 5);
  assert.equal(summary.skills.installedCount, 1);
  assert.equal(summary.skills.installedWithCall, 0);
  assert.equal(summary.skills.totalInvocations, 4);
  assert.deepEqual(summary.skills.topSkills.map(s => [s.name, s.count]), [["pluginA:same", 3], ["pluginB:same", 1]]);
  assert.deepEqual(summary.skills.topSkills[0].harnesses, ["Claude", "Orca"]);
  assert.equal(buildCheckupPreview({ summary, skipDiskProbe: true }).zeroUseSkills, null);
});

test("Hermes use_skill counts once per call ID; view, load, management and tool results do not rank", async t => {
  const { homeDir } = homeFixture(t);
  fs.mkdirSync(path.join(homeDir, ".hermes"));
  const db = new DatabaseSync(path.join(homeDir, ".hermes/state.db"));
  const ts = Date.parse(timestamp) / 1000;
  try {
    db.exec("CREATE TABLE sessions (id TEXT PRIMARY KEY, started_at REAL, ended_at REAL); CREATE TABLE messages (id INTEGER PRIMARY KEY, session_id TEXT, role TEXT, content TEXT, tool_calls TEXT, tool_name TEXT, timestamp REAL)");
    db.prepare("INSERT INTO sessions VALUES ('s',?,?)").run(ts, ts + 1);
    const row = db.prepare("INSERT INTO messages (session_id,role,content,tool_calls,tool_name,timestamp) VALUES ('s',?,'',?,?,?)");
    const call = (name, id, args) => ({ id, function: { name, arguments: JSON.stringify(args || { name: "same" }) } });
    const real = call("use_skill", "a");
    row.run("user", null, null, ts);
    row.run("tool", null, "mcp__early__x", ts);
    row.run("assistant", JSON.stringify([real, real, call("skill_view", "b"), call("load_skill", "c"),
      call("skill_manage", "d"), call("use_skill", "e", { name: "x", autoLoaded: true }), call("use_skill", "f")]), null, ts + 1);
    row.run("tool", null, "mcp__ignored__x", ts + 1);
  } finally { db.close(); }
  const [r] = await scanAllHarnesses({ homeDir, year: "2026", include: ["hermes"] });
  assert.deepEqual({ ...r.skillUsage }, { same: 2 });
  assert.equal(r.sessions[0].toolCalls, 6);
  assert.equal(r.toolBreakdown.mcp__ignored__x, undefined);
  assert.equal(r.toolBreakdown.mcp__early__x, undefined);
  assert.equal(r.sessions[0].maxConsecutiveTools, 6);
});

test("Rank counts cover every group before top-N, distinguish namespaces, and sanitize packet identifiers", () => {
  const r = source("s");
  for (let i = 0; i < 10; i++) {
    r.toolBreakdown["mcp__S" + i + "__method"] = i + 1;
    r.skillUsage["S" + i] = i + 1;
  }
  r.toolBreakdown.mcp__S1__other = 2;
  r.skillUsage.s1 = 2;
  Object.assign(r.toolBreakdown, { "mcp__bad__a": -2, "mcp__x__b": "10", "/Users/SECRET/test": 20, "a@example.test": 12 });
  Object.assign(r.skillUsage, { "/Users/SECRET/test": 20, "sk-proj-abcdefghijabcdefghij": 1, constructor: 1, "bad:name:": 17 });
  const pkt = buildScanPacket([r], { timeRange, includeLabels: false });
  assert.doesNotMatch(JSON.stringify(pkt), /SECRET|example\.test|sk-proj|constructor|bad:name/);
  const summary = aggregateResults([r], { timeRange });
  assert.equal(summary.foreman.externalToolCount, 11);
  assert.equal(summary.foreman.externalToolCalls, 58);
  assert.equal(summary.foreman.externalTools.length, 8);
  assert.equal(summary.skills.totalInvocations, 58);
  assert.equal(summary.skills.usedCount, 11);
  assert.equal(summary.skills.topSkills.length, 8);
  assert.equal(summary.skills.topSkills.find(r => r.name === "S1").count, 4);
  assert.equal(buildViewModel({ summary }).toolkit.tools.length, 4);
  assert.equal(summary.insights.some(x => x.id === "skills_installed_vs_used"), false);
});

test("Overlaps, out-of-range joins and legacy packets stay unknown, disjoint v2 sources add and duplicate packets skip", () => {
  const a = source("same");
  const pkt = other => buildScanPacket([other], { timeRange, includeLabels: false });
  const merge = (localResults, packets) => aggregateResults(mergeAdapterSources({ localResults, packets, targetTimeRange: timeRange }).adapterResults, { timeRange });
  assert.equal(merge([a], [pkt(a)]).skills.totalInvocations, 1);
  assert.equal(merge([a], [pkt(source("different"))]).skills.totalInvocations, 2);
  const copy = source("same", "mcp__other__b");
  const wide = pkt(source("else"));
  wide.period.fromDate = "2025-12-01";
  const old = pkt(source("old"));
  delete old.adapters[0].toolEvidenceVersion;
  for (const [packets, expected] of [[[pkt(copy)], "merge"], [[wide], "merge"], [[old], "legacy"], [[old, wide], "legacy"], [[wide, old], "legacy"]]) {
    const summary = merge([a], packets);
    assert.equal(summary.foreman.toolEvidenceIssue, expected);
    assert.equal(summary.foreman.externalToolCalls, null);
    assert.equal(summary.skills.totalInvocations, null);
    assert.deepEqual(summary.skills.topSkills, []);
    const vm = buildViewModel({ summary });
    assert.equal(vm.toolkit.mode, "unavailable");
    assert.equal(vm.skills.invocations, "—");
    assert.match(vm.toolkit.missing[0], expected === "legacy" ? /旧版混合/ : /跨设备合并/);
  }
});

test("Bilingual cards distinguish old mixed data from a scan with no matching calls", () => {
  const s = aggregateResults([source("x", "unknown")], { timeRange });
  const old = structuredClone(s);
  delete old.foreman.toolEvidenceVersion;
  delete old.skills.evidenceVersion;
  old.foreman.externalTools = [{ name: "legacyMixed", kind: "third_party", count: 11 }];
  old.insights = [{ id: "skills_installed_vs_used", metrics: { unused: 41 } }];
  assert.equal(buildNarrativeInput(old).skills.usedCount, null);
  assert.doesNotMatch(JSON.stringify(buildNarrativeInput(old)), /skills_installed_vs_used/);
  const refreshed = buildPortablePayload({ summary: old });
  assert.equal(refreshed.summary.insights.length, 0);
  assert.equal(refreshed.summary.foreman.externalToolCalls, null);
  assert.equal(refreshed.summary.skills.totalInvocations, null);
  assert.equal(refreshed.summary.foreman.totalToolCalls, old.foreman.totalToolCalls);
  assert.doesNotMatch(JSON.stringify(refreshed), /legacyMixed|plug:a/);
  assert.equal(old.foreman.externalTools[0].name, "legacyMixed");
  for (const lang of ["zh", "en"]) {
    const legacy = buildViewModel({ summary: old, lang });
    assert.equal(legacy.toolkit.mode, "unavailable");
    assert.deepEqual(legacy.toolkit.skills, []);
    assert.deepEqual(legacy.toolkit.tools, []);
    assert.match(legacy.toolkit.missing[0], lang === "zh" ? /旧版混合/ : /Legacy mixed/);
    const empty = buildViewModel({ summary: aggregateResults([], { timeRange }), lang });
    assert.equal(empty.toolkit.mode, "empty");
    assert.equal(empty.toolkit.missing.length, 2);
    assert.equal(empty.toolkit.steps, "");
    assert.match(empty.toolkit.missing.join(" "), lang === "zh" ? /未匹配到/ : /No recognized/);
    const partial = buildViewModel({ summary: s, lang });
    assert.equal(partial.toolkit.mode, "skills-only");
    assert.equal(partial.toolkit.missing.length, 1);
    assert.equal(partial.toolkit.skills[0].name, "plug:a");
  }
});

test("A display title is not a namespace; duplicate envelopes count once, IDs are session scoped", async t => {
  const { homeDir, write } = homeFixture(t);
  const grok = (sid, update) => ({ params: { sessionId: sid, update } });
  write(".grok/sessions/demo/one/updates.jsonl", ["a", "b"].flatMap(sid => [
    grok(sid, { sessionUpdate: "user_message_chunk", content: { text: "x" } }),
    grok(sid, { sessionUpdate: "tool_call", toolCallId: "bad", title: "mcp__display__x" }),
    ...Array(2).fill(grok(sid, { sessionUpdate: "tool_call", toolCallId: "same", _meta: { "x.ai/tool": { name: "mcp__service__op" } } })),
  ]));
  const tc = { type: "tool_use", id: "x", name: "mcp__service__op" };
  write("agents/agent-u1/sessions/one.jsonl", [
    { type: "session_header", session_id: "one" },
    { type: "item", item: { role: "user", content: "x" } },
    { type: "item", tool_calls: [tc], item: { role: "assistant", toolCalls: [tc], content: [tc] } },
    { type: "item", item: tc },
    { type: "item", item: { role: "assistant", content: [{ ...tc, id: "y" }] } },
  ]);
  const scanned = await scanAllHarnesses({ homeDir, year: "2026", include: ["grok", "muse"] });
  const index = Object.fromEntries(scanned.map(s => [s.harness, s]));
  assert.deepEqual({ ...index.grok.toolBreakdown }, { tool: 2, mcp__service__op: 2 });
  assert.equal(index.muse.sessions[0].toolCalls, 2);
  assert.deepEqual({ ...index.muse.toolBreakdown }, { mcp__service__op: 2 });
});

test("Mirrored call IDs in one session collapse, same names without an ID stay separate", async t => {
  const { homeDir, write } = homeFixture(t);
  const method = { type: "tool_use", name: "op", namespace: "mcp__test" };
  const identified = { ...method, id: "id" };
  const message = { role: "assistant", content: [identified, identified, method, method] };
  const rows = [{ type: "message", message: { role: "user", content: "x" } }, { type: "message", message }];
  for (const id of ["one", "two"]) {
    write(".factory/sessions/" + id + ".jsonl", rows);
    write(".openclaw/agents/main/sessions/" + id + ".jsonl", rows);
    write(".pi/agent/sessions/" + id + ".jsonl", rows);
    write(".cursor/projects/demo/agent-transcripts/" + id + ".jsonl", rows.map(r => ({ ...r, role: r.message.role })));
    write(".minimax/v2/sessions/" + id + "/ledger.jsonl", [
      { kind: "message.pi_history_appended", sessionId: id, messages: rows.map(r => r.message) },
    ]);
  }
  const include = ["pi", "minimax", "openclaw", "droid", "cursor"];
  const scanned = await scanAllHarnesses({ homeDir, year: "2026", include });
  assert.equal(scanned.length, include.length);
  for (const r of scanned) {
    assert.deepEqual(r.sessions.map(s => s.toolCalls), [3, 3], r.harness);
    assert.equal(r.toolBreakdown.mcp__test__op, 6, r.harness);
    assert.ok(!JSON.stringify(r.sessions).includes("seenCalls"));
  }
  assert.equal(aggregateResults(scanned, { timeRange }).foreman.externalToolCalls, 30);
});

test("Packet warnings cannot reintroduce local paths, mailbox addresses or credentials into exported reports", () => {
  const res = source("warn");
  const warnings = ["ENOENT /Users/PRIVATE/notes.txt", "qa+PRIVATE@test.invalid", "token sk-proj-PRIVATEabc1234567890"];
  res.warnings = warnings;
  const pkt = buildScanPacket([res], { timeRange, includeLabels: false });
  const summary = aggregateResults([res], { timeRange });
  assert.doesNotMatch(JSON.stringify([pkt, summary]), /PRIVATE|test\.invalid/);
  summary.coverage.warnings = warnings;
  const refreshed = buildPortablePayload({ summary, checkup: {
    isPreview: true, zeroUseSkills: 14, ruleBudget: { scanned: 1, over200: 1, maxLines: 301 },
    departments: [{ id: "assets", subZh: "PRIVATE" }],
  } });
  assert.doesNotMatch(JSON.stringify(refreshed), /PRIVATE|test\.invalid/);
  assert.equal(refreshed.checkup.zeroUseSkills, null);
  assert.equal(refreshed.checkup.ruleBudget.maxLines, 301);
  assert.deepEqual(res.warnings, warnings);
});

test("Structured MCP namespaces take precedence over separators inside method names", () => {
  const key = qualifiedToolName("get__item", "mcp__foo");
  assert.deepEqual(classifyExternalTool(key), { name: "foo", kind: "mcp" });
  assert.equal(explicitSkillName({ skill: "foo" }, { source: "cli", origin: "preload" }), null);
});
