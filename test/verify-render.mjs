// Offline visual regression. Run with PLAYWRIGHT pointing to an existing local installation.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { buildPortableHtml } from "../src/bundle-html.mjs";
import { buildDemoBundle } from "../src/demo.mjs";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || "playwright");
const proof = process.env.SBW_RENDER_PROOF;
if (proof) fs.mkdirSync(proof, { recursive: true, mode: 0o700 });
const { summary } = buildDemoBundle();
const body = ["甲", "乙", "丙", "丁"].map(s => s.repeat(109) + "。").join("\n\n");
const html = buildPortableHtml({ summary, independentLetter: { closingNote: body, letterSign: "Fixture X" } });
const browser = await chromium.launch({ headless: true, args: ["--disable-background-networking", "--disable-sync"] });
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, offline: true });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const bootUrl = "http://127.0.0.1/synthetic?card=10";
  await page.route(bootUrl, route => route.fulfill({ contentType: "text/html", body: html.replace("/* ===== app.js ===== */",
    "window.testApi=()=>({appState,appRenderAll,appRenderCardHtml,appLayoutCards,buildViewModel,prepareCardMotion,prepareVideoKit,renderVideoFrame,getVideoMeta,getVideoChapters,renderCardToCanvas,renderLongReceiptCanvas,renderWideBentoCanvas,renderMomentsPosterCanvas,SKIN_IDS}); /* ===== app.js ===== */") }));
  await page.goto(bootUrl);
  await page.waitForFunction(() => window.testApi().appState.summary);
  const results = await page.evaluate(async () => {
    await document.fonts.ready;
    const api = window.testApi();
    const { appState, appRenderAll, appRenderCardHtml, appLayoutCards, buildViewModel, prepareCardMotion, SKIN_IDS } = api;
    const data = window.__WRAPPED_DATA__;
    const entry = appState.currentDeck[appState.activeIndex];
    const canvas = document.createElement("canvas");
    canvas.width = 540;
    canvas.height = 720;
    const ctx = canvas.getContext("2d");
    const fill = ctx.fillText.bind(ctx);
    let runs = [];
    ctx.fillText = (str, ...args) => {
      if (ctx.globalAlpha > 0.01) {
        const m = ctx.getTransform();
        const rect = ctx.measureText(str);
        const x = args[0] + rect.actualBoundingBoxRight;
        runs.push({ str, cy: m.f, alpha: ctx.globalAlpha, xRight: x * m.a + m.e, sealLeft: m.e - 23 * (Math.abs(m.a) + Math.abs(m.c)) });
      }
      fill(str, ...args);
    };
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;top:0;left:0;width:100vw;z-index:9000";
    document.body.appendChild(host);
    const stage = document.getElementById("stageView");
    stage.removeAttribute("id");
    host.id = "stageView";
    const normalized = s => s.replace(/\s/g, "");
    const cards = [], seals = [], signatures = [], paragraphs = [];
    for (const theme of SKIN_IDS) for (const lang of ["zh", "en"]) {
      document.documentElement.lang = lang;
      document.documentElement.dataset.theme = theme;
      for (const mode of ["both", "skills-only", "tools-only", "empty", "legacy", "merge"]) {
        const state = { ...data, summary: structuredClone(data.summary), lang, theme, tone: "fieldnotes" };
        const { foreman: fm, skills: sk } = state.summary;
        if (mode === "empty" || mode === "tools-only") sk.topSkills = [];
        if (mode === "empty" || mode === "skills-only") fm.externalTools = [];
        if (mode === "tools-only") fm.externalTools.push(...fm.externalTools.slice(0, 2));
        if (mode === "legacy" || mode === "merge") {
          delete fm.toolEvidenceVersion;
          delete sk.evidenceVersion;
          fm.toolEvidenceIssue = mode;
        }
        const v = buildViewModel(state);
        host.innerHTML = appRenderCardHtml("toolkit", v);
        appLayoutCards(host);
        const el = host.querySelector(".card-body");
        const full = [v.toolkit.sub, ...v.toolkit.missing, v.toolkit.note];
        const a = prepareCardMotion("toolkit", state, 1, 0, v);
        runs = [];
        const y = a.painter(ctx, a.pal, v, { ...a.layout, anim: null }).bottom;
        const text = normalized(runs.map(r => r.str).join(""));
        const domFit = el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1 &&
          host.querySelector("article").getBoundingClientRect().width <= innerWidth + 1;
        const dom = full.every(s => el.textContent.includes(s));
        const painted = full.every(s => text.includes(normalized(s)));
        const ok = domFit && dom && painted && y <= 660.01 && v.toolkit.mode === (["merge", "legacy"].includes(mode) ? "unavailable" : mode);
        cards.push({ theme, lang, mode, y, domFit, dom, painted, ok });
      }
      if (lang === "zh") {
        const state = { ...data, narrative: structuredClone(data.narrative), theme, lang, tone: "fieldnotes" };
        const text = "甲".repeat(1405);
        state.narrative.i18n.zh.fieldnotes.letter = text;
        const v = buildViewModel(state);
        for (const { id: key } of v.letterPages) {
          host.innerHTML = appRenderCardHtml(key, v);
          appLayoutCards(host);
          const body = host.querySelector(".card-body");
          const fit = body.scrollHeight <= body.clientHeight + 1 && body.scrollWidth <= body.clientWidth + 1;
          const m = prepareCardMotion(key, state, 1, 0, v);
          runs = [];
          const bottom = m.painter(ctx, m.pal, v, { ...m.layout, anim: null }).bottom;
          const painted = runs.filter(r => /^甲+$/.test(r.str)).map(r => r.str).join("") === v[key].text;
          paragraphs.push({ theme, key, fit, painted, bottom, metrics: [body.clientHeight, body.scrollHeight, body.clientWidth, body.scrollWidth,
            getComputedStyle(body).getPropertyValue("--f"), getComputedStyle(body).getPropertyValue("--x"),
            ...[...body.children].map(el => el.offsetHeight), getComputedStyle(body.querySelector(".lt-body p")).fontSize], ok: fit && painted && bottom <= 660.01 && v.letterPages.map(p => p.text).join("") === text });
        }
      }
      for (const two of [false, true]) {
        const state = { ...data, narrative: structuredClone(data.narrative), theme, lang, tone: "fieldnotes" };
        const slot = state.narrative.i18n[lang].fieldnotes;
        slot.letter = two ? (lang === "en" ? Array(4).fill("ABC ".repeat(38).trim()).join("\n\n") : data.narrative.letter) : "甲".repeat(109);
        slot.letterSign = "Fixture X";
        slot.independentLetter = true;
        const v = buildViewModel(state);
        const key = v.deck.at(-1), L = v[key];
        const a = prepareCardMotion(key, state, 1, 0, v);
        host.innerHTML = appRenderCardHtml(key, v, { anim: true });
        appLayoutCards(host);
        const foot = host.querySelector(".lt-foot");
        const el = host.querySelector(".card-body");
        const dom = foot.querySelector(".lt-sign").textContent === slot.letterSign &&
          foot.querySelector(".lt-seal-wrap").getBoundingClientRect().left > foot.querySelector(".lt-sign").getBoundingClientRect().right &&
          el.scrollHeight <= el.clientHeight + 1;
        const press = foot.querySelector(".lt-seal-wrap").getAnimations()[0];
        let cssGap = Infinity, cssRight = Infinity;
        if (press) {
          press.pause();
          for (let ms = 180; ms <= 640; ms += 10) {
            press.currentTime = ms;
            const ink = foot.querySelector(".lt-seal").getBoundingClientRect();
            cssRight = Math.min(cssRight, el.getBoundingClientRect().right - ink.right);
            cssGap = Math.min(cssGap, ink.left -
              foot.querySelector(".lt-sign-wrap").getBoundingClientRect().right);
          }
        }
        const end = a.painter(ctx, a.pal, v, { ...a.layout, anim: null }).bottom;
        let minGap = Infinity, samples = 0;
        for (let frame = 0; frame < 90; frame++) {
          runs = [];
          a.painter(ctx, a.pal, v, { ...a.layout, anim: { lt: frame / 30, dur: 3, beatPulse: 0, blink: 0, paceScale: 1 } });
          const seal = runs.find(r => r.cy > 350 && r.sealLeft > 300 && r.sealLeft < 530 && r.alpha > 0.05);
          const sign = runs.find(r => r.str === L.sign);
          const date = runs.find(r => r.str === L.date);
          if (seal && sign && date) {
            samples++;
            minGap = Math.min(minGap, seal.sealLeft - Math.max(sign.xRight, date.xRight));
          }
        }
        const ok = dom && Number.isFinite(cssGap) && cssGap > 0 && cssRight >= 0 && samples > 0 && minGap > 0 && end <= 660.01 && key === (two ? "letter2" : "letter");
        seals.push({ theme, lang, key, dom, samples, minGap, cssGap, cssRight, end, ok });

        slot.letterSign = (lang === "zh" ? "签" : "W").repeat(45);
        const long = buildViewModel(state);
        host.innerHTML = appRenderCardHtml(key, long);
        appLayoutCards(host);
        const div = host.querySelector(".lt-sign");
        const group = host.querySelector(".card-body");
        const fit = div.textContent === slot.letterSign && div.scrollWidth <= div.clientWidth + 1 &&
          group.scrollHeight <= group.clientHeight + 1 && div.getBoundingClientRect().right < host.querySelector(".lt-seal").getBoundingClientRect().left;
        const b = prepareCardMotion(key, state, 1, 0, long);
        runs = [];
        const bottom = b.painter(ctx, b.pal, long, { ...b.layout, anim: null }).bottom;
        const painted = runs.filter(r => /^[签W]+$/.test(r.str)).map(r => r.str).join("") === slot.letterSign;
        signatures.push({ theme, lang, key, bottom, fit, painted, ok: fit && painted && bottom <= 660.01 });
      }
    }
    host.remove();
    stage.id = "stageView";
    Object.assign(appState, { ...data, theme: "risograph", lang: "zh", tone: "fieldnotes", activeIndex: 9, videoMusic: "electro" });
    appRenderAll({ animate: false });
    const opt = { deck: appState.currentDeck, letterPages: api.buildViewModel(appState).letterPages, musicStyle: "electro" };
    const meta = api.getVideoMeta(appState.theme, false, opt);
    const chapters = api.getVideoChapters(false, appState.theme, false, opt);
    const sidebar = document.querySelector("#exportVideoDesc").textContent;
    const kit = await api.prepareVideoKit(appState, { aspect: "16x9", trackId: "electro", withSound: false });
    canvas.width = 1920;
    canvas.height = 1080;
    runs = [];
    const scene = api.renderVideoFrame(ctx, kit, kit.totalSec - 0.2);
    const signed = runs.some(r => r.str === "Fixture X");
    let titleFrames = 0, outroFrames = 0, collisions = 0;
    for (let f = 0; f < 48; f++) {
      runs = [];
      api.renderVideoFrame(ctx, kit, kit.totalSec - 1.6 + f / 30);
      const title = runs.some(r => r.str === kit.M.letter2.title && r.xRight > 1024);
      const tag = runs.some(r => r.str === "#" && r.xRight > 1024);
      if (title) titleFrames++;
      if (tag) outroFrames++;
      if (title && tag) collisions++;
    }
    const video = { entry, titleFrames, outroFrames, collisions, seconds: kit.totalSec, sidebar, scene, signed, chapters: chapters.length,
      ok: entry === "letter2" && titleFrames > 0 && outroFrames > 0 && collisions === 0 && meta.seconds === kit.totalSec && sidebar === Math.round(kit.totalSec) + "s" && scene === chapters.length - 1 &&
        kit.scenes.at(-1).key === "letter2" && signed };
    document.getElementById("exportAllBtn").click();
    return { cards, seals, signatures, paragraphs, video };
  });
  await page.waitForFunction(() => window.testApi().appState.lastAllCardCanvases.length > 0);
  const batch = await page.evaluate(() => window.testApi().appState.lastAllCardCanvases.map(c => c.id));
  // Stop at the browser download boundary. Require a real nonempty PNG
  // Blob for each card, without creating any files in a user download folder.
  await page.evaluate(() => {
    const make = URL.createObjectURL.bind(URL), blobs = new Map();
    URL.createObjectURL = file => {
      const url = make(file);
      blobs.set(url, file);
      return url;
    };
    window.pngs = [];
    HTMLAnchorElement.prototype.click = function () {
      const blob = blobs.get(this.href);
      window.pngs.push({ name: this.download, type: blob?.type, bytes: blob?.size });
    };
    document.getElementById("posterDownloadBtn").click();
  });
  await page.waitForFunction(() => !window.testApi().appState.posterBatchDownloading && window.pngs.length === 10);
  results.pngs = await page.evaluate(() => window.pngs);
  assert.ok(batch.every((key, i) => results.pngs.some(p => p.type === "image/png" && p.bytes > 1000 &&
    p.name.endsWith("-" + String(i + 1).padStart(2, "0") + "-" + key + ".png"))));
  // Switch after building an unmasked preview. Inspect the actual PNG blobs,
  // not just the new badge, and sample every scene in both video geometries.
  results.privacy = await page.evaluate(async () => {
    const api = window.testApi(), st = api.appState;
    const el = document.querySelector("#hideLetterToggle");
    document.querySelector("#posterModal").close();
    const slot = st.narrative.i18n.zh.fieldnotes;
    slot.letter = "私".repeat(1405);
    slot.letterSign = "CANARY_SIGNATURE";
    api.appRenderAll({ animate: false });
    const full = st.currentDeck.length;
    st.activeIndex = full - 1;
    api.appRenderAll({ animate: false });
    const old = new Blob(["old"]);
    st.lastVideo = { blob: old, url: URL.createObjectURL(old) };
    el.click();
    const m = api.buildViewModel(st);
    const noCache = !st.lastVideo && !st.lastPosterCanvas && !st.lastAllCardCanvases.length;
    if (!noCache || !el.checked || !m.hideLetter || m.letter || m.letterPages.length ||
        st.currentDeck.length !== 8 || st.activeIndex !== 7 || document.querySelector(".lt-body")) throw Error("stale letter");
    const leaks = [];
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
      if (/CANARY_SIGNATURE|私{4}/.test(String(value))) leaks.push("paint");
      return fill.call(this, value, ...args);
    };
    const sizes = [];
    for (const draw of [api.renderMomentsPosterCanvas, api.renderWideBentoCanvas, api.renderLongReceiptCanvas,
      ...m.deck.map(id => state => api.renderCardToCanvas(id, state))]) {
      const c = draw(st);
      const blob = await new Promise(resolve => c.toBlob(resolve, "image/png"));
      sizes.push(blob?.size || 0);
    }
    let blocked = 0;
    for (const key of ["letter", "letter2", "letter5"]) {
      try { api.renderCardToCanvas(key, st); } catch (e) { if (e.message === "letter_not_in_export") blocked++; }
    }
    const video = [];
    for (const aspect of ["9x16", "16x9"]) {
      const kit = await api.prepareVideoKit(st, { aspect, trackId: "electro", withSound: false });
      const canvas = document.createElement("canvas");
      canvas.width = kit.G.W;
      canvas.height = kit.G.H;
      const ctx = canvas.getContext("2d");
      let t = 0;
      for (const scene of kit.scenes) {
        api.renderVideoFrame(ctx, kit, t + scene.dur * 0.8);
        t += scene.dur;
      }
      const chapters = api.getVideoChapters(false, m.theme, false, { deck: m.deck, musicStyle: "electro" });
      if (kit.scenes.some(s => s.fx === "letter") || Object.keys(kit.motions).some(k => k.startsWith("letter")) ||
          JSON.stringify(chapters).includes("回信") || chapters.length !== kit.scenes.length ||
          document.querySelector("#exportVideoDesc").textContent !== Math.round(t) + "s") throw Error("video mismatch");
      video.push({ aspect, seconds: t, scenes: kit.scenes.map(s => s.key) });
    }
    CanvasRenderingContext2D.prototype.fillText = fill;
    window.pngs = [];
    document.getElementById("exportAllBtn").click();
    return { full, noCache, sizes, blocked, leaks, video };
  });
  assert.equal(results.privacy.full, 13);
  assert.equal(results.privacy.blocked, 3);
  assert.ok(results.privacy.sizes.length === 11 && results.privacy.sizes.every(n => n > 1000));
  assert.deepEqual(results.privacy.leaks, []);
  await page.waitForFunction(() => window.testApi().appState.lastAllCardCanvases.length === 8);
  await page.evaluate(() => document.getElementById("posterDownloadBtn").click());
  await page.waitForFunction(() => !window.testApi().appState.posterBatchDownloading && window.pngs.length === 8);
  results.privacy.pngs = await page.evaluate(() => window.pngs);
  assert.ok(results.privacy.pngs.every(p => !p.name.includes("letter") && p.bytes > 1000));
  assert.equal(await page.evaluate(() => {
    document.querySelector("#posterModal").close();
    document.querySelector("#hideLetterToggle").click();
    return window.testApi().appState.currentDeck.at(-1);
  }), "letter5");
  // Change the setting while a real MediaRecorder has unmasked frames in flight.
  await page.evaluate(() => {
    const sound = document.querySelector("#videoSoundToggle");
    if (sound.checked) sound.click();
    document.querySelector("#exportVideoBtn").click();
  });
  await page.waitForFunction(() => !document.querySelector("#vmDownloadBtn").disabled);
  await page.evaluate(() => document.querySelector("#vmDownloadBtn").click());
  await page.waitForFunction(() => window.testApi().appState.recording && /生成第|Generating Act/.test(document.querySelector("#vmStatus").textContent));
  await page.evaluate(() => document.querySelector("#hideLetterToggle").click());
  await page.waitForFunction(() => !window.testApi().appState.recording, null, { timeout: 10000 });
  results.privacy.interrupted = await page.evaluate(() => {
    const st = window.testApi().appState;
    const safe = !st.lastVideo && !st.currentDeck.some(id => id.startsWith("letter")) &&
      /隐私设置|Privacy settings/.test(document.querySelector("#vmStatus").textContent);
    document.querySelector("#vmCloseBtn").click();
    document.querySelector("#hideLetterToggle").click();
    return safe;
  });
  assert.equal(results.privacy.interrupted, true);
  // A clipped session cannot supply a dated tool count. Confirm the displayed
  // label survives the DOM, PNG and actual video painter, even for a zero subtotal.
  results.partial = await page.evaluate(async () => {
    const api = window.testApi(), s = structuredClone(window.__WRAPPED_DATA__.summary);
    s.coverage.partialTotals = s.coverage.partialToolCounts = true;
    s.totals.toolCalls = s.foreman.totalToolCalls = s.foreman.maxConsecutiveTools = 0;
    s.foreman.toolEvidenceIssue = "merge";
    delete s.foreman.toolEvidenceVersion;
    const st = { summary:s, theme:"receipt", lang:"zh", options:{hideLetter:true} };
    const m = api.buildViewModel(st);
    const dom = api.appRenderCardHtml("receipt",m).includes("部分缺失");
    const fill = CanvasRenderingContext2D.prototype.fillText;
    const seen = [];
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      seen.push(String(text));
      return fill.call(this,text,...args);
    };
    const has = () => seen.join("").includes("部分缺失") && !seen.some(v => /共 0 次调用|最长调用工具 0 步/.test(v));
    try {
      api.renderCardToCanvas("receipt",st);
      const png = has();
      seen.length = 0;
      const kit = await api.prepareVideoKit(st,{aspect:"16x9",trackId:"electro",withSound:false});
      const c = document.createElement("canvas");
      c.width = kit.G.W;
      c.height = kit.G.H;
      const i = kit.scenes.findIndex(sc => sc.cards.includes("receipt"));
      const at = kit.scenes.slice(0,i).reduce((a,b)=>a+b.dur,0)+kit.scenes[i].dur*0.8;
      api.renderVideoFrame(c.getContext("2d"),kit,at);
      return {dom,png,video:has()};
    } finally { CanvasRenderingContext2D.prototype.fillText=fill; }
  });
  assert.deepEqual(results.partial,{dom:true,png:true,video:true});
  results.batch = batch;
  results.errors = errors;
  if (proof) {
    fs.writeFileSync(path.join(proof, "render.json"), JSON.stringify(results, null, 2));
    for (const mode of ["legacy", "merge", "empty", "both"]) {
      await page.evaluate(mode => {
        const api = window.testApi();
        const s = structuredClone(window.__WRAPPED_DATA__.summary);
        if (mode === "legacy" || mode === "merge") {
          delete s.foreman.toolEvidenceVersion;
          s.foreman.toolEvidenceIssue = mode;
        } else if (mode === "empty") {
          s.foreman.externalTools = [];
          s.skills.topSkills = [];
        }
        const theme = "risograph", lang = mode === "legacy" || mode === "empty" ? "zh" : "en";
        document.documentElement.dataset.theme = theme;
        document.documentElement.lang = lang;
        document.body.innerHTML = '<main style="width:100vw"></main>';
        const host = document.body.firstElementChild;
        host.innerHTML = api.appRenderCardHtml("toolkit", api.buildViewModel({ summary: s, theme, lang }));
        api.appLayoutCards(host);
        for (const a of document.getAnimations()) a.finish();
      }, mode);
      await page.locator("main .card-frame").screenshot({ path: path.join(proof, mode + ".png") });
    }
  }
  const failures = [...results.cards, ...results.seals, ...results.signatures, ...results.paragraphs, results.video].filter(r => !r.ok);
  console.log(JSON.stringify({ cards: results.cards.length, seals: results.seals.length, video: results.video, batch, errors,
    paragraphs: results.paragraphs.length, minCssGap: Math.min(...results.seals.map(r => r.cssGap)), signatures: results.signatures.length, pngs: results.pngs.length,
    minSealGap: Math.min(...results.seals.map(r => r.minGap)), errorsCount: failures.length, failures: failures.slice(0, 5) }));
  assert.equal(failures.length, 0);
  assert.deepEqual(errors, []);
  assert.equal(batch.length, 10);
  assert.equal(batch.at(-1), "letter2");
} finally {
  await browser.close();
}
