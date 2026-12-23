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
import { prepareIndependentLetter, buildLetterInput } from "../src/independent-letter.mjs";
import { buildNarrativeInput, lintAndNormalizeNarrative, postRedactProse } from "../src/narrative-engine.mjs";
import { buildViewModel, SKIN_IDS, splitLetterPages } from "../src/web/export.js";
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
  const otherFields = ({ letter, letterSign, independentLetter, ...rest }) => rest;
  for (const lang of ["zh", "en"]) {
    for (const [tone, slot] of Object.entries(data.narrative.i18n[lang])) {
      assert.deepEqual(otherFields(slot), otherFields(base.narrative.i18n[lang][tone]));
    }
  }
  assert.deepEqual(buildNarrativeInput(data.summary), buildNarrativeInput(summary));
  const slot = data.narrative.i18n.zh.fieldnotes;
  for (const key of Object.keys(base.narrative.i18n.zh.fieldnotes)) {
    if (key !== "letter" && key !== "letterSign") assert.deepEqual(slot[key], base.narrative.i18n.zh.fieldnotes[key]);
  }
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
