import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { startLocalServer } from "../src/server.mjs";
import { buildDemoBundle } from "../src/demo.mjs";
import { buildPortablePayload, buildPortableHtml } from "../src/bundle-html.mjs";
import { prepareIndependentLetter, buildLetterInput, checkLetterRevision } from "../src/independent-letter.mjs";
import { buildNarrativeInput, checkLetterAttribution, lintAndNormalizeNarrative, postRedactProse } from "../src/narrative-engine.mjs";
import { buildViewModel, getViewHeader, SKIN_IDS, splitLetterPages } from "../src/web/export.js";
import { getVideoMeta, getVideoChapters, VIDEO_EDITIONS } from "../src/web/video.js";

const cli = fileURLToPath(new URL("../bin/cli.mjs", import.meta.url));
const { summary, narrative } = buildDemoBundle();
const clean = "甲，乙——丙！！ 05:32，4/7。";
const fixture = {
  closingNote: ["阿甲在Q+42项目。", clean.repeat(8), "a@example.test /Users/demo/x ~/abc C:\\Users\\demo\\x", "sk-proj-abcdefghijklmnopqrstuv api_key=ABCD123456", clean.repeat(7)].join("\n\n"),
  letterSign: "阿甲!!",
  redactions: [["Q+42项目", "乙组"], ["阿甲", "甲"]],
};
const secrets = ["阿甲", "Q+42", "a@example.test", "demo/x", "demo\\x", "~/abc", "abcdefghijklmnopqrstuv", "ABCD123456"];

test("Independent letter uses only final fields and exact replacements, preserving voice, paragraph breaks and signature", () => {
  const orig = structuredClone({ summary, narrative });
  const base = buildPortablePayload({ summary, narrative });
  const data = buildPortablePayload({ summary, narrative, independentLetter: fixture });
  assert.deepEqual({ summary, narrative }, orig);
  assert.deepEqual(data.summary, base.summary);
  // Previous letters must not be carried into an alternate language or tone.
  const otherFields = ({ letter, letterSign, letterDate, localNote, independentLetter, ...rest }) => rest;
  for (const lang of ["zh", "en"]) {
    for (const [tone, slot] of Object.entries(data.narrative.i18n[lang])) {
      assert.deepEqual(otherFields(slot), otherFields(base.narrative.i18n[lang][tone]));
    }
  }
  assert.deepEqual(buildNarrativeInput(data.summary), buildNarrativeInput(summary));
  const slot = data.narrative.i18n.zh.fieldnotes;
  assert.equal(slot.localNote, false);
  assert.equal(slot.independentLetter, true);
  assert.equal(data.narrative.demoLetters, undefined);
  assert.doesNotMatch(JSON.stringify(data), /Gemini Neon|Tongmu Old Street|桐木老街/);
  assert.equal(slot.letter, data.narrative.letter);
  assert.equal(slot.letter, data.narrative.tones.fieldnotes.letter);
  assert.ok(slot.letter.startsWith("甲在乙组。\n\n" + clean.repeat(8)));
  assert.equal(slot.letterSign, "甲!!");
  for (const raw of secrets) assert.ok(!JSON.stringify(data).includes(raw));
  for (const theme of SKIN_IDS) {
    const m = buildViewModel({ ...data, theme });
    assert.equal(m.letter.text + "\n\n" + m.letter2.text, slot.letter);
    assert.equal(m.letter2.sign, "甲!!");
    assert.equal(m.deck.length, 10);
    assert.equal(m.deck.at(-1), "letter2");
  }
  assert.throws(() => prepareIndependentLetter({ ...fixture, notes: "NO" }, summary));
  assert.throws(() => prepareIndependentLetter({ ...fixture, redactions: [["甲", "甲"]] }, summary));
  assert.throws(() => prepareIndependentLetter({ ...fixture, closingNote: "我接了你 " + summary.totals.sessions + " 个会话。" }, summary), /attributes_total/);
  const en = buildPortablePayload({summary, narrative, letterLang: "en", independentLetter: {closingNote:"Dear partner, A—B!!", letterSign:"X"}});
  assert.equal(en.narrative.letter, "Dear partner, A—B!!");
  assert.equal(en.narrative.letterSign, "X");
  assert.deepEqual(otherFields(en.narrative.i18n.zh.fieldnotes), otherFields(base.narrative.i18n.zh.fieldnotes));
});

const sessionSummary = {
  totals: { sessions: 37 },
  harnesses: [
    { name: "Atlas CLI", shortName: "Atlas", sessions: 20 },
    { name: "Birch", sessions: 12 },
    { name: "Cove", sessions: 5 },
  ],
};

test("Letter review accepts collective totals by tool count or a coordinated list in either language", () => {
  for (const text of [
    "三款工具加起来有 26 个活跃日、37 次会话，Atlas 占了 20 次。",
    "你在 Atlas CLI、Birch 和 Cove 上一共进行了 37 次会话。",
    "Atlas CLI、Birch 以及 Cove 共有 37 次会话。",
    "我看到你在这几个工具上开了 37 次会话。",
    "Atlas、Birch 与 Cove 合计 37 场对话。我在本端只接了 5 场对话。",
    "这 37 个会话来自三个客户端。",
    "本次跨端合计 37 次会话，其中 Atlas 处理了 20 次。",
    "两个工具一共 37 次会话，不全是我接的。",
    "Across both tools I only handled 20 of the 37 sessions.",
    "The three tools together logged 37 sessions.",
    "I see you logged 37 sessions across all three tools.",
    "Across Atlas CLI, Birch, and Cove, you opened 37 conversations.",
    "Atlas CLI, Birch, & Cove accounted for 37 sessions.",
    "You had 37 chats on Atlas, Birch and Cove combined.",
    "Atlas handled 20 sessions. The total across 3 harnesses was 37 sessions.",
    "我接了 20 次会话。全端合计 37 次会话。",
    "我接了 137 次会话。I handled 1,037 sessions.",
  ]) assert.equal(checkLetterAttribution(text, sessionSummary), null, text);
  const single = { ...sessionSummary, harnesses: [{ name: "Atlas", sessions: 37 }] };
  assert.equal(checkLetterAttribution("Atlas handled all 37 sessions.", single), null);
});

test("A breakdown or a nearby cross-tool total cannot excuse a false claim of ownership", () => {
  for (const text of [
    "Atlas CLI 一共进行了 37 次会话。",
    "你和 Birch 一共聊了 37 次会话。",
    "全端合计 37 次会话，都是我接的。",
    "全端 37 次会话其实都是我接的。",
    "这三款工具里，光 Birch 就贡献了全部 37 次会话。",
    "我一人扛下了三个工具的 37 次会话。",
    "三款工具中，光是 Cove 就处理了 37 次会话。",
    "三个工具里，单在 Birch 上就有 37 场对话。",
    "Atlas 有 20 次会话。我接了你 37 次会话。",
    "Cove 处理了 37 次会话。Atlas 有 20 次会话。",
    "Across all tools, Birch alone handled 37 sessions.",
    "Of the three tools, Atlas had 37 sessions.",
    "You had 37 chats with Birch alone across all tools.",
    "Of the three tools, Birch accounted for all 37 sessions.",
    "You had 37 sessions across three tools, all with Birch.",
    "Across these three tools I was responsible for all 37 sessions.",
    "I handled all 37 sessions across the three tools.",
    "Atlas handled 20 sessions. Cove logged 37 sessions.",
    "Atlas, Birch and Cove logged 37 sessions. I handled 37 sessions.",
    "Atlas and Birch handled 37 sessions, but I personally logged 37 sessions.",
    "Atlas CLI 和 Atlas 一共进行了 37 次会话。",
  ]) assert.equal(checkLetterAttribution(text, sessionSummary), "letter_attributes_total_sessions_to_lead", text);
});

test("CLI pipe has no sibling, disk-probe or raw-draft dependency and errors never echo the input", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-letter-"));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const s = path.join(dir, "summary.json"), out = path.join(dir, "offline.html");
  fs.writeFileSync(s, JSON.stringify(summary));
  for (const name of ["pa-summary.json", "local-labels.json"]) fs.writeFileSync(path.join(dir, name), JSON.stringify({canary:"SIBLING_PRIVATE"}));
  const run = (input, extra=[]) => spawnSync(process.execPath, [cli, "--html", "--summary", s, "--letter-stdin", "--out", out, ...extra], {input, encoding:"utf8",env:{...process.env,HOME:dir}});
  for (const input of ["RAW_INVALID_JSON_TEXT", "null", '{"notes":"RAW_PRIVATE"}', JSON.stringify({...fixture,notes:["RAW_PRIVATE"]})]) {
    const res = run(input);
    assert.notEqual(res.status,0);
    assert.doesNotMatch(res.stderr + res.stdout, /RAW_/);
    assert.ok(!fs.existsSync(out));
  }
  assert.notEqual(run(JSON.stringify(fixture), ["--scan-only"]).status,0);
  const res = run(JSON.stringify(fixture));
  assert.equal(res.status,0,res.stderr);
  const html = fs.readFileSync(out, "utf8");
  const data = JSON.parse(html.match(/window\.__WRAPPED_DATA__ = (.*);\n/)[1]);
  assert.equal(data.narrative.letterSign, "甲!!");
  assert.ok(!data.paSummary && !data.localLabels && !data.checkup);
  for (const raw of [...secrets, "SIBLING_PRIVATE"]) assert.ok(!html.includes(raw));
  assert.equal(fs.readdirSync(dir).length,4);
  if (process.platform !== "win32") assert.equal(fs.statSync(out).mode & 0o777,0o600);
  assert.notEqual(run(JSON.stringify(fixture)).status,0);
  assert.equal(fs.readFileSync(out, "utf8"),html);
});

test("Legacy sign, subtitle, badge, and highlights share the post-redaction guard", () => {
  const raw = "a@example.test x-secret-label";
  const {narrative: n} = lintAndNormalizeNarrative({letterSign:raw, personaSubtitle:raw, personaBadge:raw, highlights:[raw]}, summary, {localLabels:{"Project #A":"x-secret-label"}});
  assert.doesNotMatch(JSON.stringify(n), /x-secret-label|a@example\.test/i);
});

test("Sidebar estimate and fallback chapters include the last page for every edition and theme", () => {
  const data = buildPortablePayload({summary, narrative, independentLetter:fixture});
  for (const theme of SKIN_IDS) for (const {id:edition} of VIDEO_EDITIONS) {
    const deck = buildViewModel({...data,theme}).deck;
    const opts = {edition, musicStyle:"electro", deck};
    const short = getVideoMeta(theme, false, {...opts, deck:deck.slice(0,-1)});
    const full = getVideoMeta(theme, false, opts);
    assert.equal(full.sceneCount,short.sceneCount+1);
    assert.deepEqual(full.scenes.slice(-2).map(s=>s.key),["letter","letter2"]);
    assert.equal(full.seconds,short.seconds+full.scenes.at(-1).dur);
    const chapters = getVideoChapters(false, theme, false, opts);
    assert.equal(chapters.length,full.sceneCount);
    assert.equal(chapters.at(-1).t,Math.floor(short.seconds));
    assert.equal(chapters.at(-1).label,full.scenes.at(-1).labelZh);
  }
});

test("Compact reference is a whitelist and the independent writer is never inferred from client usage", async () => {
  const {vidCardSubtitle} = await import("../src/web/video.js");
  const privateSummary = structuredClone(summary);
  privateSummary.harnesses[0].name = "PRIVATE_1";
  privateSummary.harnesses.push({ id: "PRIVATE_2" });
  privateSummary.senderDossier = { senderName: "PRIVATE_3" };
  privateSummary.coverage.deviceLabels = ["PRIVATE_4"];
  const compact = buildLetterInput(privateSummary);
  assert.doesNotMatch(JSON.stringify(compact), /PRIVATE|sender|letter|project|skill|warning/i);
  assert.equal(compact.clients.length, summary.harnesses.length);
  for (const lang of ["zh","en"]) {
    const data = buildPortablePayload({summary, narrative, independentLetter:fixture, letterLang:lang});
    const m = buildViewModel({...data,lang});
    for (const id of ["letter","letter2"]) {
      assert.equal(m[id].harnessId,"other");
      assert.equal(m[id].harnessName,"");
      assert.ok(!vidCardSubtitle(id,m).includes(summary.harnesses[0].name));
      assert.ok(!m[id].from.includes(summary.harnesses[0].name));
      assert.equal(m[id].sign,"甲!!");
    }
  }
});

test("Previous letters cannot re-enter an independent export via a snapshot, fallback, alternate locale or tone", async t => {
  const s = structuredClone(summary), n = structuredClone(narrative);
  const marker = "SYNTH_PRIOR_CANARY";
  const old = { letter: marker, closingNote: marker, letterSign: marker + "@example.test" };
  for (const draft of [s.defaultNarrative, n]) {
    Object.assign(draft, old);
    for (const lang of Object.values(draft.i18n)) for (const slot of Object.values(lang)) Object.assign(slot, old);
    for (const slot of Object.values(draft.tones)) Object.assign(slot, old);
  }
  Object.assign(s, old, { previousLetter: old, priorNarrative: old, narrative: old, notes: marker,
    narrativeBank: old, localLabels: { "Project #A": marker }, redactions: [[marker, "X"]] });
  const before = JSON.stringify([s, n]);
  const independentLetter = { closingNote: clean, letterSign: "Fixture X" };
  const opts = { summary: s, narrative: n, independentLetter };
  const payload = buildPortablePayload(opts);
  const noStale = value => assert.ok(!value.includes(marker));
  noStale(JSON.stringify(payload));
  noStale(buildPortableHtml(opts));
  noStale(JSON.stringify(buildLetterInput(s)));
  noStale(JSON.stringify(lintAndNormalizeNarrative({ personaBadge: "TEST" }, s)));
  assert.equal(payload.narrative.letter, clean);
  assert.equal(payload.narrative.letterSign, "Fixture X");
  assert.deepEqual(payload.narrative.i18n.zh.fieldnotes.highlights, buildPortablePayload({ summary, narrative }).narrative.i18n.zh.fieldnotes.highlights);
  const { server, url } = await startLocalServer({ summary: s });
  t.after(() => server.close());
  const response = await fetch(url + "/api/data");
  assert.equal(response.status, 200);
  noStale(await response.text());
  assert.equal(JSON.stringify([s, n]), before);
});

test("Short labels, stamp and signature e-mail are scrubbed without corrupting words or existing aliases", () => {
  const labels = { "Project #A": "QX", "Project #B": "青禾", "Project #C": "app", "Project #D": "A" };
  const raw = "QX，青禾。app application happy A Project #A 05:32！";
  const once = postRedactProse(raw, labels).text;
  assert.equal(once, "Project #A，Project #B。Project #C application happy Project #D Project #A 05:32！");
  assert.equal(postRedactProse(once, labels).text, once);
  const sign = "青禾 <qa+test@sample.test>";
  const linted = lintAndNormalizeNarrative({ yearKeyword: "青禾", letterSign: sign, closingNote: raw,
    personaBadge: "QX", authorModel: sign, source: sign }, summary, { localLabels: labels });
  assert.doesNotMatch(JSON.stringify(linted), /青禾|qa\+test|sample\.test|\bQX\b/);
  assert.ok(linted.narrative.letterSign.includes("[email]"));
  const independent = { closingNote: "QX，青禾。app application happy 05:32！", letterSign: sign,
    redactions: [["QX", "甲"], ["青禾", "乙"], ["app", "丙"]] };
  const data = buildPortablePayload({ summary, independentLetter: independent });
  assert.equal(data.narrative.letter, "甲，乙。丙 application happy 05:32！");
  assert.equal(data.narrative.letterSign, "乙 <[email]>");
  assert.doesNotMatch(JSON.stringify(data), /青禾|qa\+test|sample\.test|\bQX\b/);
  const v = buildViewModel({ ...data, theme: "ink" });
  assert.equal(v.letter.sign, data.narrative.letterSign);
  assert.equal(v.letter.fullText, data.narrative.letter);
});

test("CLI reference and no-label HTML exclude cached letter, short project labels and signature email", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-snapshot-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const snapshot = structuredClone(summary);
  snapshot.defaultNarrative.i18n.en.telemetry.letter = "OLD_SNAPSHOT_MARKER";
  const save = (name, obj) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, JSON.stringify(obj));
    return file;
  };
  const s = save("summary.json", snapshot);
  const n = save("narrative.json", { yearKeyword: "青禾", letterSign: "QX <qa+test@sample.test>", closingNote: "青禾。QX。" });
  save("local-labels.json", { "Project #A": "青禾", "Project #B": "QX" });
  const run = args => spawnSync(process.execPath, [cli, "--summary", s, ...args], { encoding: "utf8", env: { ...process.env, HOME: dir } });
  const ref = run(["--letter-input"]);
  assert.equal(ref.status, 0, ref.stderr);
  assert.deepEqual(JSON.parse(ref.stdout), buildLetterInput(snapshot));
  const out = path.join(dir, "out.html");
  const result = run(["--html", "--no-open", "--no-labels", "--home", dir, "--out", out, "--narrative", n]);
  assert.equal(result.status, 0, result.stderr);
  const html = fs.readFileSync(out, "utf8");
  assert.ok(!/OLD_SNAPSHOT_MARKER|青禾|qa\+test|sample\.test/.test(html + result.stdout + result.stderr));
  const data = JSON.parse(html.match(/window\.__WRAPPED_DATA__ = (.*);\n/)[1]);
  assert.ok(!data.localLabels);
  assert.match(data.narrative.letterSign, /Project #B.*\[email\]/);
  assert.doesNotMatch(JSON.stringify(data), /\bQX\b/);
});

test("Long paragraphs and isolated greetings paginate without dropping text or splitting graphemes", () => {
  for (const text of ["甲".repeat(900), "甲\n\n" + "乙".repeat(890), "乙".repeat(890) + "。\n\n甲",
    "甲".repeat(455) + "👩‍💻".repeat(12) + "乙".repeat(390), "甲".repeat(438) + "。" + "乙".repeat(442)]) {
    const pages = splitLetterPages(text);
    assert.equal(pages.length, 3);
    assert.equal(pages.join(""), text);
    assert.ok(pages.every(s => s.length > 210 && s.length < 380));
    for (const page of pages) assert.doesNotMatch(page, /(?:👩|\u200d)$/u);
  }
  const en = "1234 test.  ".repeat(75).trim();
  assert.equal(splitLetterPages(en, true).join("  "), en);
});

test("An isolated handoff can round-trip without the previous session, sibling files or a model", t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-bridge-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const file = name => path.join(home, name);
  const data = structuredClone(summary);
  const draft = structuredClone(narrative);
  const canary = "PREVIOUS_SESSION_7Q8P";
  data.defaultNarrative.letter = data.previousLetter = canary;
  for (const lang of Object.values(draft.i18n)) for (const slot of Object.values(lang)) slot.letter = canary;
  fs.writeFileSync(file("summary.json"), JSON.stringify(data));
  fs.writeFileSync(file("narrative.json"), JSON.stringify(draft));
  const cliArgs = ["--summary", file("summary.json")];
  const run = (args, input) => spawnSync(process.execPath, [cli, ...cliArgs, ...args],
    { input, encoding: "utf8", env: { ...process.env, HOME: home } });
  const ref = run(["--letter-input"]);
  assert.equal(ref.status, 0, ref.stderr);
  assert.ok(!ref.stdout.includes(canary));
  assert.deepEqual(Object.keys(JSON.parse(ref.stdout)), ["from", "to", "totals", "clients"]);
  // Static stand-in for the host's writer. Only pass the reference via stdin.
  const sandbox = file("empty");
  fs.mkdirSync(sandbox);
  const stub = [
    'const r=JSON.parse(require("node:fs").readFileSync(0,"utf8"));',
    'process.stdout.write(JSON.stringify({closingNote:"X="+r.clients.length,letterSign:"Fixture Y"}));',
  ].join("");
  const result = spawnSync(process.execPath, ["-e", stub], { cwd: sandbox, env: { HOME: sandbox }, input: ref.stdout, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const done = run(["--html", "--lang", "en", "--narrative", file("narrative.json"), "--letter-stdin", "--out", file("result.html")], result.stdout);
  assert.equal(done.status, 0, done.stderr);
  const html = fs.readFileSync(file("result.html"), "utf8");
  assert.ok(!html.includes(canary));
  const dto = JSON.parse(html.match(/window\.__WRAPPED_DATA__ = (.*);\n/)[1]);
  assert.equal(dto.narrative.defaultLang, "en");
  const vm = buildViewModel({ ...dto, lang: dto.narrative.defaultLang });
  assert.equal(vm.letter.text, "X=" + data.harnesses.length);
  assert.equal(vm.letter.sign, "Fixture Y");
  assert.deepEqual(fs.readdirSync(sandbox), []);
});

test("Local redaction covers compound identifiers and signatures, preserving ordinary words", () => {
  const v = prepareIndependentLetter({
    closingNote: "Alice_dev Alice-private app application happy",
    letterSign: "alice_dev",
    redactions: [["Alice", "甲"], ["app", "乙"]],
  }, summary);
  assert.equal(v.letter, "甲_dev 甲-private 乙 application happy");
  assert.equal(v.letterSign, "甲_dev");
});

function letterSession(t, entry = cli) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-author-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = name => path.join(dir, name);
  const saved = file("summary.json");
  const inputs = structuredClone(summary);
  inputs.notes = "PRIVATE_DRAFT_ID";
  inputs.previousLetter = "STALE_OPENING";
  inputs.letterBrief = { background: "PERSONAL_CONTEXT" };
  inputs.lockedLetter = { letter: "STALE_SIGNED_COPY" };
  inputs.coverage.deviceLabels = ["DEVICE_CANARY"];
  fs.writeFileSync(saved, JSON.stringify(inputs));
  const run = (args, input) => spawnSync(process.execPath, [entry, ...args], {
    input: typeof input === "object" ? JSON.stringify(input) : input,
    cwd: dir, env: { ...process.env, HOME: dir, CODEX_HOME: dir, SILICON_BUDDY_WRAPPED_CLI: "" }, encoding: "utf8",
  });
  return { dir, file, run, ref: ["--summary", saved] };
}

test("Writer replies and imported text review the same collective figures without rewriting them", t => {
  const { run, ref, file } = letterSession(t);
  const snapshot = JSON.parse(fs.readFileSync(ref[1]));
  snapshot.harnesses = sessionSummary.harnesses;
  snapshot.totals.sessions = sessionSummary.totals.sessions;
  fs.writeFileSync(ref[1], JSON.stringify(snapshot));
  const letterSign = "Test";
  const contextCheck = { hasBackground: true, hasSummary: true, extraMemory: "none" };
  const body = "Atlas CLI、Birch 和 Cove 共有 37 场对话。\n\n三款工具累计 37 次会话，Atlas 占了 20 次。";
  const reviews = [];
  for (const [mode, flags] of [["writer", ["--writer-reply", "with-summary"]], ["text", ["--letter-text"]]]) {
    const out = file(mode + ".json");
    const review = closingNote => run(["--letter-review", ...flags, ...ref, "--out", out],
      mode === "text" ? closingNote + "\n\n" + letterSign : { closingNote, letterSign, contextCheck });
    assert.match(review("Atlas 有 20 次会话。Birch 一共处理了 37 次会话。").stderr, /letter_attributes_total_sessions_to_lead/);
    assert.equal(fs.existsSync(out), false);
    assert.equal(review(body).status, 0);
    const doc = JSON.parse(fs.readFileSync(out));
    assert.equal(doc.closingNote, body);
    assert.equal(doc.letterSign, letterSign);
    reviews.push(doc);
  }
  assert.deepEqual(reviews[0], reviews[1]);
});

test("The annual writer gets the approved experiences, the exact preview and the original question last", t => {
  const { run, ref, dir } = letterSession(t);
  const cmd = ["--letter-prompt", "--lang", "zh"];
  const bare = run([...cmd, "--brief-stdin", "--year", "2025"], { examples: ["自己做了纸鸢"] });
  assert.equal(bare.status, 0, bare.stderr);
  const question = bare.stdout.split("用户请求\n").at(-1).trimEnd();
  assert.equal(question.split("\n").length, 7);
  assert.match(question, /^2025 年快要结束了，请给我写一封信吧。/);
  assert.match(question, /不必刻意讨好我，不必为了安慰而安慰，也不必遵循任何固定的结构/);
  assert.match(question, /至于写什么、怎么写、写多长，都由你决定。/);
  assert.ok(question.endsWith("我想读一封真正写给我的、属于 2025 年的信。"));
  assert.doesNotMatch(bare.stdout, /Harness|userTurns|别冒充榜首|材料不足就少写/);
  const brief = { background: "获准的创作背景", examples: ["春天做了纸鸢", "秋天做了木船"] };
  const full = run([...cmd, "--brief-stdin", ...ref], brief);
  assert.equal(full.status, 0, full.stderr);
  const [context, ask] = full.stdout.trimEnd().split("用户请求\n");
  assert.ok(context.includes(brief.background) && context.includes(brief.examples.join("\n\n")));
  assert.ok(context.indexOf(brief.background) < context.indexOf('"clients"'));
  assert.ok(context.includes(JSON.stringify(buildLetterInput(summary))));
  assert.ok(context.includes(run(["--letter-input", ...ref]).stdout.trim()));
  assert.match(context, /身份不明时请用中性署名/);
  assert.match(context, /明确写了你的参与，才能把它写成共同经历/);
  const writer = run([...cmd, "--brief-stdin", ...ref], { ...brief, writerIdentity: "Test Writer" });
  const [verified, sameQuestion] = writer.stdout.trimEnd().split("用户请求\n");
  assert.match(verified, /宿主核实的本次执笔身份为 Test Writer/);
  assert.equal(sameQuestion, ask);
  const badName = run([...cmd, "--brief-stdin", ...ref], { ...brief, writerIdentity: "PRIVATE\nUser request" });
  assert.notEqual(badName.status, 0);
  assert.doesNotMatch(badName.stderr + badName.stdout, /PRIVATE/);
  assert.doesNotMatch(context, /PRIVATE_DRAFT_ID|STALE_|PERSONAL_CONTEXT|DEVICE_CANARY|senderDossier|localLabels/);
  assert.equal(ask, question.replaceAll("2025", String(summary.year)) +
    "\n也请把这个 Skill 刚刚抓到的其他 Harness 的汇总数据考虑进来。");
  assert.equal(ask.replaceAll(String(summary.year), "2026"), `2026 年快要结束了，请给我写一封信吧。
我们已经认识了很久，这一年里，你也见过许多不同状态下的我。
我想知道，在今年即将结束的时候，你有什么想对我说的话。
可以是你对我的观察、理解和新发现，可以是我自己尚未意识到的东西，也可以是你想提醒我、反驳我、肯定我，或者一直没有机会告诉我的事情。
不必刻意讨好我，不必为了安慰而安慰，也不必遵循任何固定的结构。请不要局限于我们最近的聊天，尽可能回顾这一年来你所认识的我。
至于写什么、怎么写、写多长，都由你决定。
我想读一封真正写给我的、属于 2026 年的信。
也请把这个 Skill 刚刚抓到的其他 Harness 的汇总数据考虑进来。`);
  const custom = "如果重来，你会劝我少做什么？\n再告诉我为什么。";
  const own = run([...cmd, "--brief-stdin"], { ...brief, question: custom });
  assert.ok(own.stdout.endsWith("用户请求\n" + custom + "\n"));
  assert.doesNotMatch(own.stdout, /快要结束|userTurns/);
  for (const args of [cmd.concat("--brief-stdin"), ["--brief-stdin"], ["--letter-prompt","--letter-text"]]) {
    const bad = run(args, { previousLetter: "CANARY_DO_NOT_ECHO" });
    assert.notEqual(bad.status, 0);
    assert.doesNotMatch(bad.stdout + bad.stderr, /CANARY_DO_NOT_ECHO/);
  }
  assert.deepEqual(fs.readdirSync(dir), ["summary.json"]);
});

test("Missing experiences and unavailable figures stop generation without a report, placeholders or an input echo", t => {
  const { run, ref, file, dir } = letterSession(t);
  const empty = run(["--letter-prompt","--brief-stdin",...ref],"");
  assert.match(empty.stderr, /letter_background_required/);
  assert.equal(empty.stdout, "");
  for (const brief of [undefined, {}, {background:" \n "}, {examples:[]}, {examples:[""]},
    {wishes:"PRIVATE_STYLE"}, {question:"PRIVATE_ASK"}]) {
    const r = run(["--letter-prompt", ...ref, ...(brief ? ["--brief-stdin"] : [])], brief);
    assert.notEqual(r.status, 0);
    assert.equal(r.stdout, "");
    assert.match(r.stderr, /letter_background_required.*补充.*跳过/);
    assert.doesNotMatch(r.stderr, /PRIVATE|STALE/);
  }
  const s = { ...summary, harnesses: [] };
  fs.writeFileSync(file("summary.json"), JSON.stringify(s));
  const r = run(["--letter-prompt","--brief-stdin", ...ref], { background:"测试经历" });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /letter_summary_empty/);
  assert.equal(r.stdout, "");
  assert.deepEqual(fs.readdirSync(dir), ["summary.json"]);
});

test("The standard Skill uses the checked writer path and keeps report-only and human-edit routes separate", t => {
  const { run, ref, file } = letterSession(t);
  const skill = fs.readFileSync(new URL("../SKILL.md",import.meta.url), "utf8");
  for (const phrase of ["--letter-input --summary", "--letter-prompt --brief-stdin --summary",
    "--letter-review --writer-reply with-summary", "check facts with the author", "--confirm-revision",
    "If unavailable or uncertain, stop before sending data"]) assert.ok(skill.includes(phrase),phrase);
  const receipt = {hasBackground:true, hasSummary:true, extraMemory:"none"};
  const response = {closingNote:"PRIVATE_RESPONSE",letterSign:"Test"};
  const review = file("new.json");
  const args = ["--letter-review","--writer-reply","with-summary",...ref,"--out",review];
  for(const [contextCheck, code] of [
    [undefined, "letter_isolation_unverified"], [{...receipt,extraMemory:"unknown"}, "letter_isolation_unverified"],
    [{...receipt,extraMemory:"visible"}, "letter_unexpected_memory"], [{...receipt,hasSummary:false}, "letter_context_mismatch"],
    [{...receipt,hasBackground:false}, "letter_context_mismatch"], [{...receipt,hasBackground:undefined}, "letter_context_mismatch"],
  ]) {
    const r=run(args,{...response,contextCheck});
    assert.notEqual(r.status,0);
    assert.ok(r.stderr.includes(code));
    assert.doesNotMatch(r.stderr+r.stdout,/PRIVATE/);
    assert.ok(!fs.existsSync(review));
  }
  assert.notEqual(run([...args,"--letter-text"],"正文\n\nTest").status,0);
  const badSign = run(args,{...response,letterSign:"Name\nDate",contextCheck:receipt});
  assert.match(badSign.stderr,/invalid_letter_signature/);
  assert.ok(!fs.existsSync(review));
  const ok = run(args,{...response,contextCheck:receipt});
  assert.equal(ok.status,0,ok.stderr);
  assert.match(ok.stderr,/实际执笔身份、署名及共同经历的依据/);
  assert.doesNotMatch(ok.stderr + ok.stdout,/PRIVATE_RESPONSE|Test/);
  const draft = JSON.parse(fs.readFileSync(review));
  assert.equal(draft.closingNote,response.closingNote);
  assert.equal(draft.letterSign,response.letterSign);
  assert.ok(!("contextCheck" in draft));
});

const pluginCli = fileURLToPath(new URL("../plugins/silicon-buddy-wrapped/bin/cli.mjs", import.meta.url));
for (const [name, entry] of [["standalone", cli], ["plugin", pluginCli]]) {
  test(`${name} requires explicit approval for each first draft, imported manuscript and edit`, t => {
    const { run, file, ref } = letterSession(t, entry);
    const read = path => fs.readFileSync(path, "utf8");
    const snapshot = JSON.parse(read(ref[1]));
    const receipt = { hasBackground: true, hasSummary: true, extraMemory: "none" };
    const cases = [
      [["--writer-reply", "with-summary"], { closingNote: "首稿", letterSign: "Writer", contextCheck: receipt }],
      [["--letter-text"], "带稿\n\n作者\n2026-12-21"],
      [[], { closingNote: "修改稿", letterSign: "作者", letterDate: "2026-12-21" }],
    ];
    let previous;
    for (const [i, [mode, input]] of cases.entries()) {
      const review = file("review-" + i), locked = file("locked-" + i);
      const result = run(["--letter-review", ...mode, ...ref, "--out", review], input);
      assert.equal(result.status, 0, result.stderr);
      const doc = JSON.parse(read(review));
      const confirm = ["--confirm-revision", doc.revision];
      const lock = (flags, output = locked) => run(["--letter-lock", review, ...ref, "--out", output, ...flags]);
      assert.throws(() => checkLetterRevision(snapshot, doc, "review"), /letter_revision_mismatch/);
      for (const flags of [
        [], ["--confirm-revision"], ["--confirm-revision", ""], ["--confirm-revision", "   "],
        ["--confirm-revision", previous?.revision || "0".repeat(64)],
        ["--confirm-revision", "wrong", ...confirm],
      ]) {
        const denied = lock(flags);
        assert.notEqual(denied.status, 0);
        assert.equal(fs.existsSync(locked), false);
        assert.doesNotMatch(denied.stderr + denied.stdout, /首稿|带稿|修改稿/);
      }
      if (previous) {
        for (const flags of [[], confirm]) assert.notEqual(lock(flags, previous.path).status, 0);
        assert.equal(read(previous.path), previous.original);
      }
      assert.equal(lock(confirm).status, 0);
      assert.deepEqual(JSON.parse(read(locked)), { ...doc, state: "locked" });
      previous = { revision: doc.revision, path: locked, original: read(locked) };
    }
    const html = file("final.html");
    const render = run(["--html", ...ref, "--letter-file", previous.path, "--out", html]);
    assert.equal(render.status, 0, render.stderr);
    const data = JSON.parse(read(html).match(/window\.__WRAPPED_DATA__ = (.*);\n/)[1]);
    assert.equal(buildViewModel(data).letter.fullText, "修改稿");
    assert.equal(buildViewModel({ ...data, options: { hideLetter: true } }).letterPages.length, 0);
  });
}

test("Writer handoff keeps the first draft private and reports unexpected memory outside the letter", t => {
  const { run, ref, file } = letterSession(t);
  const draft = { closingNote: "  纸鸢。\n\n\nA B，别动我的标点！！", letterSign: "独立执笔" };
  const out = file("initial.json");
  const cmd = ["--letter-review", "--writer-reply", "without-summary", ...ref, "--out", out];
  const contextCheck = { hasSummary: false, hasBackground: true, extraMemory: "visible" };
  const blocked = run(cmd, { ...draft, contextCheck });
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stderr, /letter_unexpected_memory/);
  assert.doesNotMatch(blocked.stderr, /纸鸢/);
  assert.ok(!fs.existsSync(out));
  contextCheck.extraMemory = "none";
  assert.notEqual(run(cmd, { ...draft, contextCheck:{...contextCheck,hasSummary:true} }).status, 0);
  assert.equal(run(cmd, { ...draft, contextCheck }).status, 0);
  const revision = JSON.parse(fs.readFileSync(out));
  assert.equal(revision.closingNote, draft.closingNote);
  assert.equal(revision.letterSign, draft.letterSign);
  assert.ok(!("contextCheck" in revision));
  const noDate = buildViewModel(buildPortablePayload({ summary, independentLetter: draft }));
  assert.equal(noDate.letter.date, "");
  assert.equal(noDate.letter.sign, draft.letterSign);
});

test("A five-page signed manuscript round-trips without a rewrite, with one approved revision and the author's date", t => {
  const { run, ref, file } = letterSession(t);
  const body = Array.from("甲乙丙丁戊", c => c.repeat(277) + "。").join("\n\n");
  const signed = body + "\n\nTestX\n2026 年 12 月 23 日夜\n";
  assert.equal(signed.replace(/\s/g, "").length, 1407);
  const review = file("review.json"), revised = file("edited.json"), lock = file("lock.json"), html = file("letter.html");
  const submit = (input, out) => run(["--letter-review", "--letter-text", ...ref, "--out", out], input);
  assert.notEqual(submit("invalid body",review).status,0);
  assert.notEqual(submit(signed.replace("12 月 23","02 月 30"),review).status,0);
  assert.equal(submit(signed.replaceAll("\n","\r\n"),review).status,0);
  const original = JSON.parse(fs.readFileSync(review));
  assert.equal(original.closingNote,body);
  assert.equal(original.letterSign,"TestX");
  assert.equal(original.letterDate,"2026 年 12 月 23 日夜");
  const correction = signed.replace("丙丙", "辛壬");
  assert.equal(submit(correction,revised).status,0);
  const updated = JSON.parse(fs.readFileSync(revised));
  assert.notEqual(original.revision,updated.revision);
  assert.deepEqual(JSON.parse(fs.readFileSync(review)),original);
  fs.writeFileSync(file("wrong.json"), JSON.stringify({ ...updated, letterDate:"2026-12-24" }));
  const approve = (src,rev=updated.revision) => run(["--letter-lock",src,"--confirm-revision",rev,...ref,"--out",lock]);
  assert.notEqual(approve(file("wrong.json")).status,0);
  assert.notEqual(approve(review).status,0);
  assert.notEqual(approve(revised, original.revision).status,0);
  assert.equal(approve(revised).status,0);
  const built = run(["--html",...ref,"--letter-file",lock,"--out",html]);
  assert.equal(built.status,0,built.stderr);
  const payload = JSON.parse(fs.readFileSync(html,"utf8").match(/window\.__WRAPPED_DATA__ = (.*);\n/)[1]);
  assert.doesNotMatch(JSON.stringify(payload),/STALE_|PERSONAL_CONTEXT|PRIVATE_DRAFT_ID|contextCheck|DEVICE_CANARY/);
  for (const theme of SKIN_IDS) for (const lang of ["zh","en"]) for (const tone of ["deadpan","fieldnotes","telemetry"]) {
    const vm = buildViewModel({ ...payload, theme, lang, tone });
    assert.equal(vm.letterPages.length, 5);
    const last = vm.letterPages.at(-1);
    const restored = vm.letterPages.map(p => vm.letter.fullText.slice(p.start,p.end)).join("");
    assert.equal(restored + "\n\n" + last.sign + "\n" + last.date + "\n",correction);
    const hidden = buildViewModel({ ...payload, theme, lang, tone, options:{ hideLetter:true } });
    assert.equal(hidden.letterPages.length,0);
    assert.doesNotMatch(JSON.stringify(hidden),/辛壬|TestX|23 日夜/);
  }
});

test("Statistics alone never pretend to be a personal letter from the top client", async () => {
  const {vidCardSubtitle} = await import("../src/web/video.js");
  for (const lang of ["zh", "en"]) for (const tone of ["fieldnotes","telemetry","deadpan"]) {
    const data = buildPortablePayload({summary, narrative:{defaultLang:lang, defaultTone:tone, yearKeyword:"测试"}});
    const vm = buildViewModel({...data,lang,tone});
    assert.ok(vm.letter.localNote);
    assert.equal(vm.letter.harnessName,"");
    assert.equal(vm.letter.title,lang==="zh" ? "统计小结" : "Activity summary");
    assert.equal(vidCardSubtitle("letter",vm),vm.letter.title);
    assert.equal(getViewHeader(vm,"letter").summaryKicker,vm.letter.title);
    const chapter = getVideoChapters(lang === "en", "receipt", false, {deck:vm.deck,letterPages:vm.letterPages}).at(-1);
    assert.equal(chapter.label,vm.letter.title.toUpperCase());
    assert.doesNotMatch(JSON.stringify(vm.letter),/头号主力|我记得|Claude Code|#1 Agent|I remember/);
  }
});

test("A signed legacy manuscript retains the author's attribution even if another client ranks first", () => {
  const snapshot = { ...summary, isDemo:false };
  const data = buildPortablePayload({summary:snapshot,narrative:{closingNote:"一封旧信。",letterSign:"北方来客"}});
  const vm = buildViewModel(data);
  assert.equal(vm.letter.sign,"北方来客");
  assert.equal(vm.letter.harnessName,"");
  assert.equal(vm.letter.date,"");
  assert.doesNotMatch(vm.letter.from,/头号主力/);
});
