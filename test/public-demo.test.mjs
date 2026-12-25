import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildPagesSite } from "../scripts/build-pages.mjs";
import { ADAPTERS } from "../src/adapters/index.mjs";
import { buildPortablePayload } from "../src/bundle-html.mjs";
import { buildDemoBundle } from "../src/demo.mjs";
import { isPaHarness } from "../src/schema.mjs";
import { startLocalServer } from "../src/server.mjs";
import { buildShareSummaryText, buildVideoDescriptionText, buildViewModel, letterRuns, SKIN_IDS } from "../src/web/export.js";
import "../src/web/themes-art.js";
import { getVideoMeta, VIDEO_EDITIONS } from "../src/web/video.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const hash = data => createHash("sha256").update(data).digest("hex");
const demo = buildDemoBundle();
const payload = buildPortablePayload(demo);
const letters = demo.narrative.demoLetters;

test("The approved fictional letters survive language, tone, theme and PA switches with one highlight pair per page", () => {
  // Pin the approved text, including paragraph breaks, without duplicating the letters.
  assert.equal(hash(letters.zh.letter), "609474a36d3b54ad984df063f63f0b36d149b8a0c2373ec04856478e8b9116d4");
  assert.equal(hash(letters.en.letter), "518bf8275c48e4a1417aaa7798fa4d5dc65b126c4d7411907c22c5622423108b");
  for (const summary of [payload.summary, payload.paSummary]) {
    for (const lang of ["en", "zh"]) for (const theme of SKIN_IDS) {
      for (const tone of ["telemetry", "fieldnotes", "deadpan"]) {
        const args = { summary, narrative: payload.narrative, lang, theme, tone };
        const m = buildViewModel(args);
        const copy = letters[lang];
        assert.equal(m.letter.fullText, copy.letter);
        assert.equal(m.letter.sign, lang === "en" ? "Gemini Neon · Silicon Buddy" : "Gemini Neon · 硅基搭子");
        assert.equal(m.letter.date, "");
        assert.equal(m.letter.harnessName, "");
        assert.deepEqual(m.deck.slice(-3), ["letter", "letter2", "letter3"]);
        assert.equal(m.letterPages.length, 3);
        assert.equal(m.letterPages.map(p => copy.letter.slice(p.start, p.end)).join(""), copy.letter);
        for (const [i, p] of m.letterPages.entries()) {
          assert.equal(p.text, copy.letter.slice(p.start, p.end).trim());
          assert.ok(p.from.includes(copy.subtitle));
          assert.equal(p.emphasis.length, 2);
          const runs = p.text.match(/[\s\S]{1,13}/g).flatMap((line, j) => letterRuns(line, 13 * j, p.emphasis));
          assert.equal(runs.map(r => r.text).join(""), p.text);
          for (const style of ["gold", "blue"]) {
            assert.equal(runs.filter(r => r.style === style).map(r => r.text).join(""), copy[style][i]);
          }
        }
        const hidden = buildViewModel({ ...args, options: { hideLetter: true, hideSource: true } });
        assert.deepEqual(hidden.deck, m.deck.slice(0, -3));
        assert.doesNotMatch(JSON.stringify(hidden), /Gemini Neon|桐木老街|Tongmu Old Street/);
        for (const model of [m, hidden]) {
          assert.equal(model.demoLabel, lang === "en" ? "FICTIONAL DEMO" : "虚构演示");
          for (const value of [model.footLeft, buildShareSummaryText(model), buildVideoDescriptionText(model)]) {
            assert.ok(value.includes(model.demoLabel));
          }
        }
        for (const { id: edition } of VIDEO_EDITIONS) {
          const scenes = model => getVideoMeta(theme, false, { edition, deck: model.deck, letterPages: model.letterPages })
            .scenes.filter(s => s.fx === "letter");
          assert.deepEqual(scenes(hidden), []);
          const pages = scenes(m);
          assert.deepEqual(pages.map(s => s.key), m.deck.slice(-3));
          assert.ok(pages.every(s => s.dur > 30));
        }
      }
    }
  }
});

test("The public preview cannot supply a letter to a personal report", () => {
  const summary = { ...demo.summary, isDemo: false, demoLetters: letters };
  const data = buildPortablePayload({ summary, narrative: demo.narrative });
  assert.doesNotMatch(JSON.stringify(data), /Gemini Neon|桐木老街|Tongmu Old Street|demoLetters/);
  for (const lang of ["zh", "en"]) {
    const m = buildViewModel({ ...data, lang });
    assert.equal(m.letter.localNote, true);
    assert.equal(m.demoLabel, "");
    assert.equal(m.letter.emphasis, undefined);
  }
});

test("Pages, offline --demo --html and the local server deliver the same public manuscript and optional scope", async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-demo-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const outDir = path.join(tmp, "pages");
  buildPagesSite({ outDir });
  const web = fs.readFileSync(path.join(outDir, "index.html"), "utf8");
  const png = fs.readFileSync(path.join(root, "docs/media/og-preview.png"));
  assert.ok(png.equals(fs.readFileSync(path.join(outDir, "og-preview.png"))));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1280, 640]);
  for (const name of ["og:image", "twitter:image"]) {
    assert.ok(web.includes(name + '" content="https://lonelymoon87.github.io/silicon-buddy-wrapped/og-preview.png?v=' + hash(png).slice(0, 8)));
  }
  assert.match(web, /property="og:description" content="[^"]*fictional[^"]*虚构演示/i);
  const file = path.join(tmp, "demo.html");
  execFileSync(process.execPath, [path.join(root, "bin/cli.mjs"), "--demo", "--html", "--no-open", "--home", tmp, "--out", file],
    { cwd: tmp, env: { ...process.env, HOME: tmp } });
  const { url, server } = await startLocalServer(demo);
  t.after(() => server.close());
  const inline = html => JSON.parse(html.match(/window\.__WRAPPED_DATA__\s*=\s*(\{.*\});/)[1]);
  const local = ADAPTERS.filter(a => !isPaHarness(a.id)).length;
  const cloud = ADAPTERS.length - local;
  for (const data of [inline(web), inline(fs.readFileSync(file, "utf8")), await (await fetch(url + "/api/data")).json()]) {
    assert.deepEqual(data.narrative.demoLetters, letters);
    assert.equal(data.summary.eval.sample.totalAdapters, local);
    assert.equal(data.paSummary.eval.sample.totalAdapters, local + cloud);
    assert.doesNotMatch(JSON.stringify(data), /03:47|深夜搭子|late-night partner|28 轮|47 步|47 tool calls/i);
  }
  assert.ok(fs.readFileSync(path.join(root, "README.md"), "utf8").includes(local + " local clients and " + cloud + " optional cloud assistants"));
  assert.ok(fs.readFileSync(path.join(root, "README.zh.md"), "utf8").includes(local + " 款本机客户端，另有 " + cloud + " 款可选云端助手"));
});
