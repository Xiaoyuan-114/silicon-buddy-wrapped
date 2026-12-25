#!/usr/bin/env node
// Editorial assets, generated only from the public example and bundled stickers.
// Run with PLAYWRIGHT pointing to a local Playwright install and ImageMagick
// on PATH. The normal, dependency-free Pages build uses the checked-in PNG.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildPagesSite } from "./build-pages.mjs";
import { BRAND_LOGO_DATA_URI, DOCTOR_MASCOT_DATA_URI } from "../src/web/icons.js";
import { SBTI_STICKER_BANK } from "../src/web/sbti-mascot-data.js";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || "playwright");
const media = fileURLToPath(new URL("../docs/media/", import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-public-media-"));
const mascot = id => id === "doctor" ? DOCTOR_MASCOT_DATA_URI : SBTI_STICKER_BANK[id];
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ offline: true, reducedMotion: "reduce" });
const errors = [];
page.on("pageerror", error => errors.push(error.message));

async function render(file, width, height, style, html) {
  await page.setViewportSize({ width, height });
  await page.setContent(`<!doctype html><meta charset="UTF-8"><style>
    * { box-sizing:border-box }
    body { margin:0; font-family:Arial,"PingFang SC","Noto Sans CJK SC",sans-serif; color:#19191d }
    img { object-fit:contain }
    ${style}</style>${html}`);
  await page.evaluate(() => document.fonts.ready);
  assert.ok(await page.evaluate(() => [...document.images].every(img => img.naturalWidth) &&
    document.body.scrollHeight <= innerHeight && document.body.scrollWidth <= innerWidth), file);
  const image = await page.screenshot();
  if (file.endsWith(".png")) fs.writeFileSync(path.join(media, file), image);
  else execFileSync("magick", ["png:-", "-quality", "92", path.join(media, file)], { input: image });
}

async function socialPreview() {
  const parade = ["QWDC", "LFNA", "LWNA", "QFDA", "QFNC", "LWDA", "doctor"];
  await render("og-preview.png", 1280, 640, `
    body { background:#f5efe2; border-top:9px solid #c23b22 }
    main { margin:18px 23px; border:2px solid #dfd4bf; height:590px; padding:40px 43px }
    header, section, footer { display:flex; align-items:center }
    header img { width:80px; border-radius:18px; margin:0 30px 0 5px }
    h1 { margin:-17px 0 0; font:700 51px Georgia,serif }
    h1 span { font-size:36px; padding-left:10px }
    p { margin:7px 0 0; font-size:24px; color:#575049 }
    section { justify-content:space-between; height:351px }
    section img { width:151px; filter:drop-shadow(0 6px 10px #3c2a1526) }
    section img:nth-child(4) { width:187px }
    footer { height:96px; border-top:2px solid #dfd4bf; gap:15px; color:#575049; font:18px monospace }
    b { font:bold 17px Arial,sans-serif; border-radius:9px; color:white; padding:13px 21px; background:#c23b22 }
    b:nth-child(2) { background:#2d6a4f } b:nth-child(3) { background:#27272a; margin-right:auto }
  `, `<main>
    <header><img src="${BRAND_LOGO_DATA_URI}"><div>
      <h1>Silicon Buddy Wrapped <span>· 硅基搭子</span></h1>
      <p>Turn your year with AI coding agents into shareable cards and videos.</p>
    </div></header>
    <section>${parade.map(id => `<img src="${mascot(id)}">`).join("")}</section>
    <footer><b>Local analysis</b><b>Optional letter</b><b>Fictional demo · 虚构演示</b>github.com/lonelymoon87/silicon-buddy-wrapped</footer>
  </main>`);
}

async function workflow(lang) {
  const zh = lang === "zh";
  const steps = zh ? [
    ["本机统计", "只读扫描留存记录", "在本机计算会话、项目和工具用量", "本机处理"],
    ["可选回信", "你选经历和跨端摘要", "仅将获准材料交给所选模型执笔", "先核对材料"],
    ["审稿与分享", "确认正文和署名", "隐藏后图片和视频会跳过回信", "原 HTML 仍含正文"],
  ] : [
    ["LOCAL ANALYSIS", "Read saved logs", "Count sessions, projects and tool usage", "ON YOUR DEVICE"],
    ["OPTIONAL LETTER", "Pick what to share", "Your model gets approved material only", "REVIEW THE INPUT"],
    ["REVIEW & SHARE", "Check text and signature", "Hidden letters stay out of images and video", "HTML RETAINS THE TEXT"],
  ];
  await render(`privacy-flow-${lang}.webp`, 1880, 384, `
    main { height:380px; margin:2px; border:3px solid #dfcfb1; background:#f5efe3; border-radius:44px; padding:36px 40px; display:flex; gap:60px }
    div { flex:1; position:relative; padding:30px; background:#fffdf6; border:2px solid #dfcfb1; border-radius:32px }
    div+div::before { content:"→"; position:absolute; left:-55px; top:114px; color:#c23b22; font:bold 48px Arial }
    img { width:116px; float:left; margin-right:20px; filter:drop-shadow(0 5px 8px #3c2a1526) }
    strong { display:block; margin-top:20px; color:#b83218; font:bold 20px monospace }
    h2 { font-size:29px; margin:12px 0 0 } p { font-size:23px; clear:both; margin:49px 0 33px; color:#574e42 }
    b { font:bold 20px monospace; padding:8px 20px; border-radius:12px; background:#f2eada; color:#256248 }
  `, `<main>${steps.map(([label,title,body,note], i) => `<div>
    <img src="${mascot(["QWDC","LFDC","LWNA"][i])}"><strong>STEP 0${i+1} · ${label}</strong><h2>${title}</h2><p>${body}</p><b>${note}</b>
  </div>`).join("")}</main>`);
  const lines = zh ? [
    "在我的电脑上扫描并统计这一年的 Agent 记录。",
    "我会选几件事给模型写回信，材料先让我核对。",
    "本机统计已完成。可直接看报告，也可以选择写一封信。",
    "只把你同意的经历和可选摘要交给你选的模型。",
    "初稿在本机脱敏。核对事实和署名后，再确认这一版。",
    "离线报告 · 统计卡与可选回信",
    "回信按篇幅分页 · 可隐藏后导出图片和视频 · 原始 HTML 仍含正文",
  ] : [
    "Analyze my year with AI coding agents on this device.",
    "Let me review what goes to the model before it writes a letter.",
    "Your local stats are ready. You can stop here or add a letter.",
    "Only approved stories and optional stats go to your chosen model.",
    "After local redaction, check the facts and signature before approval.",
    "Offline report · Activity cards and an optional letter",
    "Hide all letter pages in images and videos. The original HTML keeps the text.",
  ];
  await render(`chat-demo-${lang}.webp`, 1720, 632, `
    body { color:#eaf1fc; background:#10151c; border-radius:36px; overflow:hidden }
    header { text-align:center; font:22px/50px monospace; background:#19212d; color:#adc1dc }
    section { margin:26px 48px; padding:25px 42px 25px 188px; border:2px solid #354961; border-radius:24px; position:relative; font:600 28px/1.5 Arial,sans-serif; background:#1f293b }
    section+section { background:#131921; font:25px/1.65 monospace; color:#7bda94 }
    img, b { position:absolute; left:34px; top:32px; width:115px; text-align:center }
    b { background:#bf391e; border-radius:8px; padding:6px 0; font-size:21px }
    strong { color:#ffbd5d } div { padding:14px 25px; color:white; background:#19212d; margin-top:19px; border:2px solid #354961; border-radius:16px }
    small { color:#becde2; font:22px Arial,sans-serif }
  `, `<header>Silicon Buddy Wrapped · ${zh ? "虚构对话示例" : "Fictional conversation"}</header>
      <section><b>${zh ? "你" : "YOU"}</b>${lines[0]}<br>${lines[1]}</section>
      <section><img src="${mascot("LWDA")}"><strong>${zh ? "硅基搭子" : "SILICON BUDDY"}</strong>
        ${lines.slice(2,5).map(line => "<br>✓ " + line).join("")}
        <div>${lines[5]}<br><small>${lines[6]}</small></div>
      </section>`);
}

async function showcase(site, lang) {
  const zh = lang === "zh";
  const url = pathToFileURL(path.join(site, "index.html"));
  url.searchParams.set("lang", lang);
  const frames = [];
  await page.setViewportSize({ width: 1260, height: 798 });
  await page.goto(url.href);
  await page.waitForSelector("#cardStage article");
  await page.evaluate(() => document.fonts.ready);
  const count = await page.locator(".story-seg").count();
  const firstLetter = await page.locator(".story-seg").evaluateAll(buttons =>
    buttons.findIndex(button => /LETTER|MEMO/.test(button.title)));
  assert.ok(firstLetter > 0 && firstLetter < count - 1);
  const shots = [
    [0, "receipt"], [1, "receipt"], [2, "receipt"], [3, "ink"],
    [5, "risograph"], [7, zh ? "guofeng" : "acid"],
    ...Array.from({ length: count - firstLetter }, (_, i) => [firstLetter + i, "receipt"]),
  ];
  for (const [idx, theme] of shots) {
    await page.locator(`button[data-theme="${theme}"]`).click();
    await page.locator(`.story-seg[data-idx="${idx}"]`).click();
    await page.waitForTimeout(350);
    if (idx >= firstLetter) {
      assert.equal(await page.locator(".lt-blue").count(), 1);
      assert.equal(await page.locator(".lt-gold").count(), 1);
    }
    const file = path.join(tmp, `${lang}-${idx}.png`);
    await page.screenshot({ path: file, animations: "disabled" });
    frames.push("-delay", idx >= firstLetter ? "500" : "160", file);
  }
  execFileSync("magick", [...frames, "-resize", "840x532", "-loop", "0",
    "-layers", "Optimize", path.join(media, `hero-showcase-${lang}.gif`)]);
  await page.setViewportSize({ width: 1280, height: 880 });
  await page.locator("#evalOpenBtn").click();
  const checkup = await page.locator("#evalModal").screenshot({ animations: "disabled" });
  execFileSync("magick", ["png:-", "-quality", "92", path.join(media, `checkup-${lang}.webp`)], { input: checkup });
}

try {
  await socialPreview();
  if (!process.argv.includes("--og-only")) {
    const site = path.join(tmp, "pages");
    buildPagesSite({ outDir: site });
    for (const lang of ["zh", "en"]) {
      await workflow(lang);
      await showcase(site, lang);
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
