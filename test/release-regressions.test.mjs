import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createSiliconBuddyRpcController } from "../packages/dsh/lib/core-bridge.js";
import { DatabaseSync } from "node:sqlite";
import { buildDemoBundle } from "../src/demo.mjs";
import { scanAllHarnesses } from "../src/adapters/index.mjs";
import { estimateTokenCostUSD } from "../src/pricing.mjs";
import { scanGeminiCli } from "../src/adapters/gemini.mjs";
import { scanDsh } from "../src/adapters/dsh.mjs";
import { scanOpenCode } from "../src/adapters/opencode.mjs";
import { createEmptyAdapterResult } from "../src/schema.mjs";
import { resolveTimeRange } from "../src/adapters/utils.mjs";
import { aggregateResults } from "../src/aggregate.mjs";
import { buildScanPacket, mergeAdapterSources } from "../src/packet.mjs";
import { buildNarrativeInput } from "../src/narrative-engine.mjs";
import { buildPortablePayload } from "../src/bundle-html.mjs";
import { buildShareSummaryText, buildViewModel, SKIN_IDS, getExportPackIds, getSkinHeader } from "../src/web/export.js";
import "../src/web/themes-art.js";
import { VIDEO_EDITIONS, getVideoChapters, getVideoMeta } from "../src/web/video.js";

const cli = fileURLToPath(new URL("../bin/cli.mjs", import.meta.url));
const ts = Date.UTC(2026, 3, 2, 12);
const period = resolveTimeRange({ year: 2026, tz: "UTC" });
const { summary, narrative } = buildDemoBundle();

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-lab-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const file = name => path.join(home, name);
  const write = (name, value) => {
    const target = file(name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, typeof value === "string" ? value : JSON.stringify(value));
    return target;
  };
  const run = (args, input) => spawnSync(process.execPath, [cli, ...args], {
    cwd: home, input: input && JSON.stringify(input), encoding: "utf8", env: { ...process.env, HOME: home },
  });
  return { home, file, write, run };
}
const jsonl = rows => rows.map(r => JSON.stringify(r)).join("\n");

test("Gemini journal replay supersedes stale JSON, preserves edits, resets, ordering and rewind semantics", async t => {
  const { home, write } = fixture(t);
  const user = id => ({ id, type: "user", timestamp: ts, content: "hi" });
  const bot = (id, input) => ({ id, type: "gemini", timestamp: ts + 1, model: "gemini", tokens: { input, cached: 3, output: 4, thoughts: 5 },
    toolCalls: [{ id: "c", name: "mcp__test__run" }, { id: "c", name: "mcp__test__run" }] });
  const base = ".gemini/tmp/test/chats/";
  write(base + "old.json", { sessionId: "one", messages: [user("u"), bot("b", 999)] });
  write(base + "new.jsonl", jsonl([
    { sessionId: "one" }, user("deleted"), { $set: { messages: [user("a"), bot("b", 11)] } },
    bot("b", 30), user("removed"), { $patch: { updates: [{ id: "a", content: "abcd" }], removeIds: ["removed"], orderIds: ["b", "a"] } },
    user("tail"), bot("tail2", 200), { $rewindTo: "tail" },
  ]) + "\n{");
  write(base + "rewound.jsonl", jsonl([{ sessionId: "two" }, user("first"), { $rewindTo: "missing" }]));
  const r = await scanGeminiCli(home, { year: 2026 });
  assert.deepEqual(r.events.map(e => e.role), ["assistant", "user"]);
  assert.equal(r.sessions.length, 1);
  assert.equal(r.mood.userMessageCharsTotal, 4);
  assert.equal(r.sessions[0].toolCalls, 1);
  assert.equal(r.tokenRecords.length, 1);
  assert.equal(r.tokenRecords[0].inputTokens, 27);
  assert.equal(r.tokenRecords[0].outputTokens, 9);
  assert.ok(r.warnings.length);
});

test("OpenCode v2 with legacy tables reads once, honors message/part order and counts dated tokens once", async t => {
  const { home, file } = fixture(t);
  const pathDb = file(".local/share/opencode/opencode.db");
  fs.mkdirSync(path.dirname(pathDb), { recursive: true });
  const db = new DatabaseSync(pathDb);
  db.exec("CREATE TABLE session_v2(id TEXT, parent_id TEXT, time_created INT, tokens_input INT);" +
    "CREATE TABLE session_message(id TEXT, session_id TEXT, type TEXT, seq INT, time_created INT, data TEXT);" +
    "CREATE TABLE session_part(message_id TEXT, session_id TEXT, ordinal INT, type TEXT, call_id TEXT, data TEXT);" +
    "CREATE TABLE message(id TEXT, session_id TEXT, time_created INT, data TEXT);");
  db.prepare("INSERT INTO session_v2 VALUES (?,?,?,?)").run("s", null, ts, 9999);
  db.prepare("INSERT INTO session_v2 VALUES (?,?,?,?)").run("child", "s", ts, 0);
  const add = (id, sid, type, seq, obj) => db.prepare("INSERT INTO session_message VALUES (?,?,?,?,?,?)").run(id, sid, type, seq, ts+seq, JSON.stringify(obj));
  add("a", "s", "assistant", 2, { model: { id: "gpt-5" }, tokens: { input: 40, output: 10, reasoning: 3, cache: { read: 2 } } });
  add("u", "s", "user", 1, { text: "thank you" });
  add("c", "child", "user", 1, { text: "ignored" });
  db.prepare("INSERT INTO message VALUES (?,?,?,?)").run("o", "s", ts, '{"role":"user"}');
  const part = (n, call) => db.prepare("INSERT INTO session_part VALUES (?,?,?,?,?,?)").run("a", "s", n, "tool", call, JSON.stringify({ name: "skill", state: { input: n === 4 ? { id: "editor" } : { name: "editor" } } }));
  part(4, "b"); part(1, "a"); part(2, "a");
  db.prepare("INSERT INTO session_part VALUES (?,?,?,?,?,?)").run("a", "s", 3, "text", null, '{"text":"ok"}');
  db.close();
  const before = fs.readFileSync(pathDb);
  const r = await scanOpenCode(home, { year: 2026 });
  assert.deepEqual(fs.readFileSync(pathDb), before);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.sessions.length, 1);
  assert.deepEqual(r.events.map(e => e.role), ["user", "assistant"]);
  assert.equal(r.sessions[0].toolCalls, 2);
  assert.equal(r.sessions[0].maxConsecutiveTools, 1);
  assert.equal(r.skillUsage.editor, 2);
  assert.equal(r.tokenRecords.length, 1);
  assert.equal(r.tokenRecords[0].inputTokens, 40);
  assert.equal(r.tokenRecords[0].outputTokens, 13);
  assert.equal(r.tokenRecords[0].model, "gpt-5");
  assert.equal(r.mood.userMessageCharsTotal, 9);
});

test("OpenCode incompatible columns produce a visible warning", async t => {
  const { home, write } = fixture(t);
  const db = new DatabaseSync(write(".local/share/opencode/opencode.db", ""));
  db.exec("CREATE TABLE session_v2(id TEXT); CREATE TABLE session_message(id TEXT)");
  db.close();
  assert.match((await scanOpenCode(home)).warnings.join(" "), /缺列/);
});

test("DSH selects newest generation, excludes inherited turns and refuses incompatible future rows", async t => {
  const { home, write } = fixture(t);
  const user = { type: "user/message", time: ts, data: { content: "a" } };
  const save = (id, version, events, extra = {}) => write(".dsh/sessions/root/" + id + "/session" + (version ? ".v" + version : "") + ".jsonl",
    jsonl([{ id, type: "session", createdAt: ts, version, ...extra }, ...events]));
  save("a", 0, [user]); save("a", 3, [user, user, user]);
  const cut = { type: "session/end-seed" };
  const skill = { type: "tool/call", time: ts, data: { name: "skill", arguments: { skill: "discard" } } };
  const inherited = { type: "assistant/message", time: ts, data: { usage: { inputTokens: 99 } } };
  save("b", 3, [user, cut, user, inherited, cut, user], { isSeeded: true });
  save("duplicate-header", 3, [user, skill, inherited, { type: "session", version: 3 }]);
  save("truncated", 3, [user, inherited], { isSeeded: true });
  save("future", 0, [user]); save("future", 10, [user]);
  save("child", 3, [user, { type: "tool/call", time: ts, data: { name: "read" } }], { delegationDepth: 1 });
  const r = await scanDsh(home);
  assert.deepEqual(r.sessions.map(s => s.userTurns).sort(), [1, 3]);
  assert.equal(r.events.length, 4);
  assert.equal(r.tokenRecords.length, 0);
  assert.equal(r.mood.userMessageCharsTotal, 4);
  assert.equal(r.skillUsage.discard, undefined);
  assert.ok(r.warnings.length);
});

function source(harness, ids, tokens) {
  const res = createEmptyAdapterResult(harness);
  res.detected = true;
  for (const id of ids) {
    res.sessions.push({ id, harness, startedAt: ts, endedAt: ts, userTurns: 1, hasTokenData: true });
    res.events.push({ role: "user", ts, sessionId: id, harness });
  }
  res.tokenRecords.push({ harness, date: "2026-04-02", model: "test", inputTokens: tokens });
  res.mood.userMessageCharsTotal = tokens;
  res.quirks.continueCount = ids.length;
  return res;
}
const packet = (...sources) => buildScanPacket(sources, { timeRange: period, includeLabels: false });
const merge = packets => mergeAdapterSources({ packets, targetTimeRange: period });

test("Identical client data in different packets contributes once, including mood and quirks", () => {
  const c = source("codex", ["c"], 60), g = source("gemini", ["a", "b"], 500);
  const d = source("dsh", ["d", "e"], 520), o = source("opencode", ["f"], 40);
  for (const list of [[packet(c,g,d), packet(g,d,o)], [packet(g,d,o), packet(c,g,d), packet(c,g,d)]]) {
    const result = merge(list);
    const a = aggregateResults(result.adapterResults, { timeRange: period });
    assert.equal(result.deviceCount, 2);
    assert.equal(a.totals.sessions, 6);
    assert.equal(a.tokens.inputTokens, 1120);
    assert.equal(result.adapterResults.reduce((n, r) => n + r.quirks.continueCount, 0), 6);
    assert.equal(result.adapterResults.reduce((n, r) => n + r.mood.userMessageCharsTotal, 0), 1120);
  }
});

test("Partial overlap excludes ambiguous totals and labels the remaining subtotal", () => {
  const a = source("gemini", ["a","b"], 100), b = source("gemini", ["b","c"], 200);
  const c = source("codex", ["c"], 30);
  for (const list of [[packet(a,c),packet(b)], [packet(b),packet(a,c)]]) {
    const r = merge(list);
    assert.ok(r.warnings.some(s => s.includes("Token")));
    const out = aggregateResults(r.adapterResults, { timeRange: period, extraWarnings: r.warnings });
    assert.equal(out.totals.sessions, 4);
    assert.equal(out.tokens.inputTokens, 30);
    assert.equal(buildNarrativeInput(out).coverage.partialTotals, true);
    assert.match(buildViewModel({ summary: out }).receipt.storeSub, /部分/);
  }
});

test("Locked letter requires an unmodified review, exact report and a fresh destination", t => {
  const { run, file, write } = fixture(t);
  const s = write("summary.json", summary);
  const input = { closingNote: "青禾\n\n\nHello!!", letterSign: "独立作者", redactions: [["青禾","甲"]] };
  const review = file("review.json"), locked = file("locked.json"), out = file("output.html");
  const submit = (args, data) => run(["--summary",s,...args], data);
  assert.notEqual(submit(["--letter-input","--scan-only"]).status,0);
  assert.notEqual(run(["--letter-input","--summary",write("empty.json",{})]).status,0);
  assert.equal(submit(["--letter-review","--out",review], input).status,0);
  const copy = JSON.parse(fs.readFileSync(review));
  assert.equal(copy.closingNote, "甲\n\n\nHello!!");
  assert.ok(!JSON.stringify(copy).includes("青禾"));
  const render = f => submit(["--letter-file",f,"--html","--out",out]);
  assert.notEqual(render(review).status,0);
  const confirm = ["--confirm-revision",copy.revision];
  assert.notEqual(submit(["--letter-lock",write("edited.json",{...copy,letterSign:"changed"}),...confirm,"--out",locked]).status,0);
  assert.equal(submit(["--letter-lock",review,...confirm,"--out",locked]).status,0);
  assert.notEqual(submit(["--letter-lock",review,...confirm,"--out",locked]).status,0);
  write("summary.json", {...summary, runId: "different"});
  assert.notEqual(render(locked).status,0);
  write("summary.json", summary);
  assert.equal(render(locked).status,0);
  assert.notEqual(render(locked).status,0);
  if (process.platform !== "win32") for (const f of [out,review,locked]) assert.equal(fs.statSync(f).mode & 0o777,0o600);
  const data = JSON.parse(fs.readFileSync(out, "utf8").match(/window\.__WRAPPED_DATA__ = (.*);\n/)[1]);
  for (const lang of ["en","zh"]) for (const tone of ["telemetry","deadpan","fieldnotes"]) {
    const m = buildViewModel({ ...data, lang, tone });
    assert.equal(m.letter.fullText, copy.closingNote);
    assert.equal(m.letter.sign, copy.letterSign);
  }
});

test("Private letter stays out of every export model, all chapter lists and image packs across languages, themes and editions", () => {
  const independentLetter = { closingNote: "甲".repeat(1405), letterSign: "CANARY_SIGNATURE" };
  const data = buildPortablePayload({ summary, narrative, independentLetter, letterLocked: true });
  for (const theme of SKIN_IDS) for (const lang of ["zh","en"]) {
    const visible = buildViewModel({ ...data, theme, lang });
    assert.equal(visible.letterPages.length,5);
    assert.equal(visible.letterPages.map(p => visible.letter.fullText.slice(p.start,p.end)).join(""),independentLetter.closingNote);
    for (const p of visible.letterPages) assert.notEqual(getSkinHeader(theme,p.id,lang,"2026",visible).summaryKicker, getSkinHeader(theme,"cover",lang,"2026",visible).summaryKicker);
    const on = { hideLetter:true, hideCost:true, hideSource:true };
    const m = buildViewModel({ ...data, theme, lang, options:on });
    assert.equal(m.deck.length,8);
    assert.ok(!JSON.stringify(m).includes("CANARY_SIGNATURE"));
    assert.equal(m.letterPages.length,0);
    assert.ok(!getExportPackIds(theme,false,on).includes("letter"));
    for (const {id: edition} of VIDEO_EDITIONS) {
      const opts = { deck:m.deck, letterPages:m.letterPages, edition };
      const meta = getVideoMeta(theme,false,opts);
      assert.equal(meta.scenes.at(-1).key,"milestones");
      assert.ok(!meta.scenes.some(s => s.fx === "letter"));
      assert.ok(!getVideoChapters(lang==="en",theme,false,opts).some(c => /回信|尺素|MEMO/.test(c.label)));
      const full = getVideoMeta(theme,false,{ ...opts,deck:visible.deck,letterPages:visible.letterPages });
      assert.equal(full.sceneCount - meta.sceneCount, 5);
      assert.ok(full.seconds - meta.seconds >= 1405 / 5);
    }
  }
});

test("CLI and DSH bind drafts and project redaction to one scan, even with hidden labels", async t => {
  const { home, file, write, run } = fixture(t);
  const project = "SecretCobaltProject";
  write(".claude/projects/test/session.jsonl", jsonl([
    { type: "user", timestamp: ts, sessionId: "a", cwd: "/test/" + project, message: { role: "user", content: "Hi" } },
    { type: "assistant", timestamp: ts + 600, sessionId: "a", cwd: "/test/" + project,
      message: { id: "b", role: "assistant", content: [{ type: "text", text: "Done" }] } },
  ]));
  const state = ".silicon-buddy-wrapped/";
  const pathSummary = file(state + "summary.json");
  const scan = run(["--home", home, "--year", "2026", "--scan-only", "--include", "claude", "--out", pathSummary]);
  assert.equal(scan.status, 0, scan.stderr);
  const report = JSON.parse(fs.readFileSync(pathSummary));
  assert.ok(report.runId && report.labelsDigest);
  const brief = fs.readFileSync(file(state+"narrative-input.json"), "utf8");
  assert.equal(JSON.parse(brief).runId, report.runId);
  assert.ok(!brief.includes(project));
  const mapping = file(state + "local-labels.json");
  assert.ok(fs.readFileSync(mapping,"utf8").includes(project));
  const draft = { runId: report.runId, authorModel: project, closingNote: "STALE_DRAFT", letterSign: project };
  const saveDraft = obj => write(state + "narrative.json", obj);
  const dsh = createSiliconBuddyRpcController({}, { homeDir: home });
  const cliArgs = ["--summary",pathSummary,"--html","--no-open","--no-labels","--narrative",saveDraft({ ...draft, runId: "old" })];
  const out = file("test.html");
  assert.notEqual(run([...cliArgs,"--out",out]).status,0);
  const stale = await dsh.buildCurrentHtml({ noLabels: true });
  assert.equal(stale.hasNarrative, false);
  assert.ok(!stale.html.includes("STALE_DRAFT"));
  saveDraft(draft);
  const exp = await dsh.handleExportHtml({noLabels:true});
  assert.equal(exp.hasNarrative, true);
  assert.ok(!exp.html.includes(project));
  assert.equal(run([...cliArgs,"--out",out]).status,0);
  assert.ok(!fs.readFileSync(out,"utf8").includes(project));
  const note = { closingNote: "Thanks " + project, letterSign: "Author" };
  const isolated = [...cliArgs, "--letter-stdin", "--out", file("preview.html")];
  assert.notEqual(run(isolated, note).status, 0, "Missing redaction map must prevent unredacted export");
  const labels = ["--labels", mapping];
  const review = file("review.json"), lock = file("lock.json");
  const ref = ["--summary",pathSummary];
  assert.notEqual(run([...ref,"--letter-review","--out",review],note).status,0);
  assert.equal(run([...ref,...labels,"--letter-review","--out",review],note).status,0);
  assert.ok(!fs.readFileSync(review,"utf8").includes(project));
  const approved = JSON.parse(fs.readFileSync(review)).revision;
  assert.equal(run([...ref,"--letter-lock",review,"--confirm-revision",approved,"--out",lock]).status,0);
  const render = [...cliArgs, "--letter-file",lock,"--out",file("final.html")];
  assert.notEqual(run(render).status,0);
  assert.equal(run([...render,...labels]).status,0);
  assert.doesNotMatch(fs.readFileSync(file("final.html"),"utf8"), /STALE_DRAFT|SecretCobaltProject/);
  write(state+"local-labels.json", {"Project #A":"OtherName"});
  assert.notEqual(run([...isolated,...labels],note).status,0);
  assert.notEqual(run([...cliArgs,"--out",out]).status,0);
  assert.equal((await dsh.buildCurrentHtml()).hasNarrative,false);
});

test("Known three-client ledger reconciles across midnight, archived mirrors, streamed replies and exported packets", async t => {
  const { home, write } = fixture(t);
  const midnight = Date.parse("2026-04-01T16:00:00Z");
  const at = minute => new Date(midnight + minute * 60000).toISOString();
  const cwd = "/test/synthetic";
  const row = (minute, type, payload) => ({ timestamp: at(minute), type, payload });
  const cost = row(2, "event_msg", { type: "token_count", info: {
    total_token_usage: { total_tokens: 120 },
    last_token_usage: { input_tokens: 100, cached_input_tokens: 60, output_tokens: 20, reasoning_output_tokens: 10 },
  } });
  const codex = jsonl([
    row(-2, "session_meta", { id: "c", cwd }),
    row(-2, "turn_context", { model: "gpt-5.4" }),
    row(-2, "response_item", { type: "message", role: "user", content: "hi" }),
    row(1, "response_item", { type: "message", role: "user", content: "again" }),
    row(1, "response_item", { type: "function_call", name: "mcp__repo__search", call_id: "a" }),
    row(1, "response_item", { type: "function_call", name: "mcp__repo__search", call_id: "a" }),
    row(2, "response_item", { type: "message", role: "assistant", content: "done" }),
    cost, cost,
  ]);
  write(".codex/sessions/a.jsonl", codex);
  write(".codex/archived_sessions/a.jsonl", codex);
  const claude = (type, msg) => ({ timestamp: at(30), sessionId: "k", cwd, type, message: { role: type, ...msg } });
  const bot = n => claude("assistant", { id: "stream", model:"claude-opus-5-6",
    usage: { input_tokens: 60, cache_creation_input_tokens: 10, cache_read_input_tokens: 30, output_tokens: n },
    content: [{ type: "tool_use", name: "Skill", id: "x", input: { skill: "compose" } }] });
  write(".claude/projects/demo/a.jsonl", jsonl([claude("user",{content:"hi"}), bot(2), bot(10),
    claude("user",{content:[{type:"tool_result", content:"ok"}]})]));
  write(".gemini/tmp/g/chats/a.jsonl", jsonl([{sessionId:"g"},{timestamp:at(45),id:"g1",type:"user",content:"hi"},
    {timestamp:at(45),id:"g2",type:"gemini",model:"gemini-4-neon",tokens:{input:60,cached:10,output:8,thoughts:2}}]));
  const timeRange = resolveTimeRange({year:2026,tz:"Asia/Shanghai"});
  const clients = await scanAllHarnesses({homeDir:home,include:["codex","claude","gemini"],timeRange});
  const pkg = buildScanPacket(clients,{timeRange,includeLabels:false});
  const restored = mergeAdapterSources({packets:[pkg,pkg],targetTimeRange:timeRange});
  for (const sources of [clients, restored.adapterResults]) {
    const a = aggregateResults(sources,{timeRange});
    const m = a.tokens;
    assert.deepEqual([a.totals.sessions,a.totals.userTurns,a.totals.assistantTurns,a.totals.toolCalls],[3,4,3,2]);
    // 40+60+50 uncached input, 10 written, 60+30+10 read, 20+10+10 output.
    assert.deepEqual([m.inputTokens,m.cacheWriteTokens,m.cacheReadTokens,m.outputTokens,m.billableNewTokens],[150,10,100,40,200]);
    assert.equal(m.belowCent, true);
    assert.deepEqual([a.foreman.externalToolCalls,a.skills.totalInvocations],[1,1]);
    assert.deepEqual([a.coverage.activeDays,a.rhythm.longestStreakDays,a.projects.topProjects[0].activeDays],[2,2,2]);
    assert.deepEqual([a.rhythm.hourCounts[23],a.rhythm.hourCounts[0]],[1,3]);
    assert.equal(a.totals.estimatedActiveHours,0.4); // (2+4)+(2+15) minutes
    assert.equal(a.rhythm.busiestDay.userTurns,3);
    assert.equal(a.harnesses.reduce((n,h)=>n+h.sharePct,0),100);
    assert.equal(a.models.reduce((n,h)=>n+h.sharePct,0),100);
  }
});

test("Windowed Claude scans exclude lifetime caches and distinguish same-minute history sessions", async t => {
  const {home,write} = fixture(t);
  write(".claude/projects/x/a.jsonl",jsonl([{type:"user",sessionId:"a",timestamp:ts,message:{role:"user",content:"a"}}]));
  write(".claude/history.jsonl",jsonl(["a","b","c"].map(sessionId=>({sessionId,timestamp:ts,display:"hi",project:"/p"}))));
  write(".claude/stats-cache.json",{lastComputedDate:"2026-04-02",modelUsage:{"claude-sonnet-4-6":{inputTokens:987654}}});
  const read = async year => {
    const timeRange=resolveTimeRange({year,tz:"UTC"});
    const r=await scanAllHarnesses({homeDir:home,include:["claude"],timeRange});
    return aggregateResults(r,{timeRange});
  };
  const a=await read("2026");
  assert.equal(a.totals.sessions,3);
  assert.equal(a.totals.userTurns,3);
  assert.equal(a.tokens.billableNewTokens,0);
  assert.equal(a.coverage.partialTotals,true);
  assert.equal((await read("all")).tokens.billableNewTokens,987654);
});

test("A packet spanning midnight contributes only in-range turns, days and dated tokens", () => {
  const g=source("gemini",["s"],100);
  const prev=ts-86400000;
  g.events.unshift({...g.events[0],ts:prev});
  Object.assign(g.sessions[0],{startedAt:prev,userTurns:2,toolCalls:10});
  g.tokenRecords.push({...g.tokenRecords[0],date:"2026-04-01",inputTokens:99999});
  const timeRange=resolveTimeRange({from:"2026-04-02",to:"2026-04-02",tz:"UTC"});
  const r=mergeAdapterSources({packets:[packet(g)],targetTimeRange:timeRange});
  const a=aggregateResults(r.adapterResults,{timeRange});
  assert.deepEqual([a.totals.sessions,a.totals.userTurns,a.coverage.activeDays,a.tokens.inputTokens],[1,1,1,100]);
  assert.equal(a.totals.toolCalls,0);
  assert.equal(a.coverage.partialTotals,true);
  assert.equal(buildNarrativeInput(a).totals.toolCalls,null);
  for (const theme of SKIN_IDS) for (const lang of ["zh","en"]) {
    const view=buildViewModel({summary:a,theme,lang});
    assert.match(view.receipt.rows[2][1],/部分|Partial/);
    assert.match(view.bento.toolCalls,/部分|Partial/);
    assert.equal(view.bento.maxSteps,"—");
    assert.match(view.totalsRaw.tools,/部分|Partial/);
    assert.equal(view.toolkit.mode,"unavailable");
    assert.match(buildShareSummaryText(view),/部分|Partial/);
    assert.doesNotMatch(buildShareSummaryText(view),/最长调用工具 0 步|0 tool calls/);
  }
});

test("No session IDs means overlapping tool and token aggregates cannot be assumed disjoint", () => {
  const r=source("gemini",[],100);
  r.toolBreakdown.mcp__docs__search=2;
  r.skillUsage.draw=1;
  const p=packet(r),q=packet(r,source("codex",["s"],10));
  const one=merge([p,p]).adapterResults[0];
  assert.equal(one.skillUsage.draw,1);
  assert.equal(one.tokenRecords[0].inputTokens,100);
  const two=merge([p,q]).adapterResults.find(a=>a.harness==="gemini");
  assert.equal(two.toolEvidenceIssue,"merge");
  assert.equal(two.partialTotals,true);
  assert.equal(two.tokenRecords.length,0);
});

test("Offline price references use explicit variants, carry coverage and exclude unknown models", () => {
  const perMillion={inputTokens:1e6,outputTokens:1e6,cacheReadTokens:1e6,cacheWriteTokens:1e6};
  for (const [id,expected] of [["claude-opus-5-6",29.2],["claude-opus-4-6",36.75],
    ["gpt-6.3-astra",58.4],["gpt-5.4-mini",6.075],["gemini-4-neon",21.15]]) {
    const estimate=estimateTokenCostUSD(id,perMillion);
    assert.equal(estimate.apiEquivalentUSD,expected,id);
    assert.equal(estimate.familyRate,false);
  }
  const r=source("codex",["test"],1e6);
  const ref=aggregateResults([r],{timeRange:period});
  assert.equal(ref.tokens.unpricedTokens,1e6);
  assert.equal(ref.tokens.apiEquivalentUSD,0);
  assert.equal(buildNarrativeInput(ref).coverage.partialPricing,true);
  assert.equal(buildViewModel({summary:ref}).receipt.costValue,"暂无单价");
  r.tokenRecords.push({...r.tokenRecords[0],model:"gpt-5.4"});
  const partial=aggregateResults([r],{timeRange:period});
  assert.equal(partial.tokens.apiEquivalentUSD,2.5);
  assert.match(buildViewModel({summary:partial}).receipt.costLabel,/部分/);
  assert.equal(partial.eval.metrics.estimatedReworkUSD,null);
});

test("UTC daily aggregates cannot be shifted into a Shanghai day without per-event timestamps", () => {
  const g=source("gemini", ["g"], 100);
  g.sessions[0].startedAt=g.sessions[0].endedAt=g.events[0].ts=Date.parse("2026-04-01T16:30:00Z");
  g.tokenRecords[0].date="2026-04-01";
  const p=packet(g);
  const read=range=>{
    const timeRange=resolveTimeRange({...range,tz:"Asia/Shanghai"});
    const r=mergeAdapterSources({packets:[p],targetTimeRange:timeRange});
    assert.match(r.warnings.join(" "),/时区/);
    const a=aggregateResults(r.adapterResults,{timeRange});
    assert.equal(a.coverage.partialTotals,true);
    assert.equal(a.coverage.firstDate,"2026-04-02");
    assert.equal(a.totals.userTurns,1);
    assert.equal(a.rhythm.peakTokenDay,null);
    return a.tokens.inputTokens;
  };
  assert.equal(read({from:"2026-04-02",to:"2026-04-02"}),0);
  assert.equal(read({year:2026}),100);
});

test("Gemini CLI native session context and tool responses are not human prompts", async t => {
  const {home,write}=fixture(t);
  const prompt=(id,content)=>({id,timestamp:ts,type:"user",content});
  const bot={id:"b",type:"gemini",timestamp:ts+1,content:"",toolCalls:[
    {id:"tool",name:"activate_skill",args:{name:"synthetic"},status:"scheduled"}]};
  write(".gemini/tmp/work/chats/session-x.jsonl",jsonl([
    {sessionId:"x"},prompt("context",[{text:"<session_context>startup</session_context>"}]),
    prompt("human",[{text:"hello"}]),bot,
    {...bot,toolCalls:[{...bot.toolCalls[0],status:"success"}]},
    prompt("output",[{functionResponse:{name:"activate_skill",response:{output:"done"}}}]),
    {id:"c",type:"gemini",timestamp:ts+2,content:"ok"},
  ]));
  const r=await scanGeminiCli(home);
  assert.deepEqual([r.sessions[0].userTurns,r.sessions[0].assistantTurns,r.sessions[0].toolCalls],[1,2,1]);
  assert.equal(r.skillUsage.synthetic,1);
  assert.equal(r.mood.userMessageCharsTotal,5);
});
