import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { computeSbti, SBTI_ALL_CODES, SBTI_CORE_CODES, SBTI_HIDDEN_CODES } from "../src/sbti.mjs";
import { buildSbtiViewModel, SBTI_CATALOG, SBTI_CORE_TRAY_ORDER, SBTI_EGG_ORDER, SBTI_LETTER_DEFS } from "../src/web/sbti-catalog.js";
import { SBTI_GLYPHS, SBTI_MASCOTS, SBTI_MASCOT_PALS, sbtiGlyphSvg, sbtiMascotSvg, sbtiRingChars } from "../src/web/sbti-mascots.js";
import { buildViewModel, buildShareSummaryText, CARD_IDS, SKIN_IDS } from "../src/web/export.js";
import { getVideoMeta } from "../src/web/video.js";
import { buildDemoBundle } from "../src/demo.mjs";
import { buildPortableHtml } from "../src/bundle-html.mjs";

function makeSummary({
  sessions = 120,
  userTurns = 600,
  assistantTurns = 900,
  toolCalls = null,
  toolsPerTurn = 2.0,
  activeDays = 30,
  oneShotDropPct = 20,
  deepSessionPct = 40,
  projectSizes = [100, 10, 10],
  hourCounts = null,
  lateNightDays = 2,
  latestTime = "01:15",
  politeCount = 15,
  frustratedCount = 10,
  harnesses = null,
  maxChain = 25,
} = {}) {
  const defaultHours = new Array(24).fill(0);
  defaultHours[10] = 200;
  defaultHours[15] = 250;
  defaultHours[17] = 150;
  const projectMap = new Map();
  projectSizes.forEach((cnt, idx) => {
    projectMap.set(`p${idx}`, { hash: `p${idx}`, sessions: cnt, userTurns: cnt * 4 });
  });
  const topProjects = projectSizes.slice(0, 6).map((cnt, idx) => ({
    alias: `Project #${String.fromCharCode(65 + idx)}`,
    hash: `p${idx}`,
    sessions: cnt,
    userTurns: cnt * 4,
    activeDays: Math.max(1, Math.round(activeDays / 2)),
    primaryHarness: "Codex",
  }));
  const harnessList = harnesses || [
    { id: "codex", name: "Codex", shortName: "Codex", sessions: Math.round(sessions * 0.7), sharePct: 70 },
    { id: "claude", name: "Claude Code", shortName: "Claude", sessions: Math.round(sessions * 0.3), sharePct: 30 },
  ];
  const resolvedTools = toolCalls != null ? toolCalls : Math.round(userTurns * toolsPerTurn);
  return {
    summary: {
      year: "2026",
      coverage: { activeDays, spanDays: 90, activeHarnesses: harnessList.map((h) => h.id) },
      totals: {
        sessions,
        userTurns,
        assistantTurns,
        toolCalls: resolvedTools,
        maxConsecutiveTools: maxChain,
        uniqueProjects: projectSizes.length,
      },
      harnesses: harnessList,
      rhythm: {
        hourCounts: hourCounts || defaultHours,
        peakHour: 15,
        lateNightDays,
        lateNightEvents: (hourCounts || defaultHours).slice(0, 5).reduce((a, b) => a + b, 0),
        latestNight: lateNightDays > 0 ? { date: "2026-10-12", time: latestTime, harness: "claude", harnessName: "Claude Code" } : null,
      },
      foreman: { maxConsecutiveTools: maxChain, totalToolCalls: resolvedTools },
      mood: { politeCount, frustratedCount, politenessRatio: 60 },
      quirks: { continueCount: 5, bugPanicCount: 5, pleaseHelpCount: 10, emDashCount: 50 },
      projects: {
        totalProjects: projectSizes.length,
        oneShotSessions: Math.round((sessions * oneShotDropPct) / 100),
        topProjects,
      },
      eval: {
        sample: { sessions, transcriptSessions: sessions, analyzedTurns: userTurns },
        metrics: { oneShotDropPct, deepSessionPct, toolsPerTurn, continueRatePct: 1, continueCount: 5, reworkRatePct: 3.2 },
      },
    },
    projectMap,
  };
}

test("SBTI 404 fallback triggers strictly below 15 sessions or 3 active days without fabricating axes", () => {
  const fewSess = makeSummary({ sessions: 14, activeDays: 10 });
  const r1 = computeSbti(fewSess.summary, { projectMap: fewSess.projectMap });
  assert.equal(r1.code, "404");
  assert.equal(r1.base, null);
  assert.equal(r1.axes, null);
  assert.equal(r1.status, "insufficient");
  assert.equal(r1.reason, "fewSessions");

  const fewDays = makeSummary({ sessions: 30, activeDays: 2 });
  const r2 = computeSbti(fewDays.summary, { projectMap: fewDays.projectMap });
  assert.equal(r2.code, "404");
  assert.equal(r2.reason, "fewActiveDays");
  assert.equal(r2.axes, null);

  const early = makeSummary({ sessions: 20, activeDays: 5, oneShotDropPct: 20, projectSizes: [20] });
  const r3 = computeSbti(early.summary, { projectMap: early.projectMap });
  assert.equal(r3.status, "early");
  assert.notEqual(r3.code, "404");
});

test("SBTI 4-axis MBTI classifier cleanly produces all 16 core 4-letter codes with orthogonal axes", () => {
  assert.equal(SBTI_CORE_CODES.length, 16);
  const dayHours = new Array(24).fill(0);
  dayHours[10] = 300;
  dayHours[14] = 300;
  dayHours[21] = 60; // ~9% evening/night -> D (白天办公 / Daytime)

  const nightHours = new Array(24).fill(0);
  nightHours[11] = 200;
  nightHours[21] = 250;
  nightHours[22] = 200;
  nightHours[23] = 150; // 75% 20:00-04:59, 0% after midnight -> N (深夜修仙)

  const seen = new Set();
  for (const [dLet, oneShotDropPct] of [["Q", 65], ["L", 18]]) {
    for (const [fLet, projectSizes] of [["F", [100, 15, 5]], ["W", [25, 25, 25, 25, 20]]]) {
      for (const [rLet, hourCounts] of [["D", dayHours], ["N", nightHours]]) {
        for (const [aLet, toolsPerTurn] of [["A", 8.5], ["C", 1.4]]) {
          const expected = `${dLet}${fLet}${rLet}${aLet}`;
          const { summary, projectMap } = makeSummary({
            oneShotDropPct,
            projectSizes,
            hourCounts,
            lateNightDays: 0,
            toolsPerTurn,
          });
          const res = computeSbti(summary, { projectMap });
          assert.equal(res.isHidden, false, `${expected} should not trigger hidden override`);
          assert.equal(res.base, expected);
          assert.equal(res.code, expected);
          assert.deepEqual(res.axes.letters, [dLet, fLet, rLet, aLet]);
          seen.add(res.code);
        }
      }
    }
  }
  assert.equal(seen.size, 16);
});

test("Core SBTI (Scheme 1) enables all 4 hidden blind-box overrides (ZZZZ > SUDO > FOMO > PLZ!) and Demo hits FOMO", () => {
  assert.deepEqual(SBTI_HIDDEN_CODES, ["ZZZZ", "SUDO", "FOMO", "PLZ!"]);
  assert.equal(SBTI_ALL_CODES.length, 21);
  assert.deepEqual(SBTI_EGG_ORDER, ["ZZZZ", "SUDO", "FOMO", "PLZ!"]);
  assert.equal(SBTI_CATALOG["PLZ!"].titleZh, "模范甲方");

  const nightHours = new Array(24).fill(0);
  nightHours[0] = 120;
  nightHours[1] = 80;
  nightHours[10] = 400;
  nightHours[15] = 400;
  const fiveHarnesses = [
    { id: "codex", name: "Codex", sessions: 40, sharePct: 30 },
    { id: "claude", name: "Claude Code", sessions: 30, sharePct: 25 },
    { id: "hermes", name: "Hermes Agent", sessions: 20, sharePct: 18 },
    { id: "cursor", name: "Cursor", sessions: 15, sharePct: 14 },
    { id: "dsh", name: "DSH", sessions: 15, sharePct: 13 },
  ];

  const allThree = makeSummary({
    hourCounts: nightHours,
    lateNightDays: 18,
    frustratedCount: 136,
    politeCount: 103,
    harnesses: fiveHarnesses,
    projectSizes: new Array(10).fill(12),
    oneShotDropPct: 60,
    toolsPerTurn: 7.0,
  });
  const resAll = computeSbti(allThree.summary, { projectMap: allThree.projectMap });
  assert.equal(resAll.code, "ZZZZ");
  assert.equal(resAll.isHidden, true);
  assert.ok(SBTI_CORE_CODES.includes(resAll.base));
  assert.deepEqual(resAll.alsoFlagged, ["SUDO", "FOMO"]);

  const polite = makeSummary({ politeCount: 120, frustratedCount: 30, lateNightDays: 1 });
  const resPlz = computeSbti(polite.summary, { projectMap: polite.projectMap });
  assert.equal(resPlz.code, "PLZ!");
  assert.equal(resPlz.alsoFlagged.includes("SUDO"), false);

  // Demo bundle hits FOMO (5 active harnesses) and Palace Red stamps work in Core
  const demo = buildDemoBundle();
  assert.equal(demo.summary.sbti.code, "FOMO");
  assert.equal(demo.summary.sbti.isHidden, true);
  const vmPalace = buildSbtiViewModel(demo.summary, { lang: "zh", tone: "deadpan", theme: "guofeng" });
  assert.equal(vmPalace.code, "FOMO");
  assert.ok(vmPalace.stamp.startsWith("朱批："));
  assert.equal(vmPalace.evidenceTitle, "附片 · 实锤铁证");
  assert.equal(vmPalace.roastLead, "朱批");
  assert.equal(vmPalace.headerTitle, "御批品鉴");
  assert.equal(vmPalace.coverBandKicker, "SBTI · 御批品鉴");
  assert.equal(vmPalace.eggs.length, 4);
  assert.equal(vmPalace.lockedSprite, "MYSTERY");
  assert.equal(vmPalace.codexPillLabel, "SBTI 图鉴 · 16+4 型");
});

test("All 21 SBTI catalog entries (16 core + 4 hidden + 404) render cleanly across ZH/EN, 3 voices, and all 5 Core skins", () => {
  assert.equal(SBTI_ALL_CODES.length, 21);
  assert.deepEqual(SKIN_IDS, ["receipt", "ink", "acid", "risograph", "guofeng"]);
  assert.equal(SBTI_LETTER_DEFS.Q.zh, "惜字如金");
  assert.equal(SBTI_LETTER_DEFS.Q.en, "Quick");
  assert.equal(SBTI_LETTER_DEFS.L.zh, "深度长聊");
  assert.equal(SBTI_LETTER_DEFS.L.en, "Long");
  assert.equal(SBTI_LETTER_DEFS.F.zh, "死磕到底");
  assert.equal(SBTI_LETTER_DEFS.F.en, "Focused");
  assert.equal(SBTI_LETTER_DEFS.W.zh, "到处撒网");
  assert.equal(SBTI_LETTER_DEFS.W.en, "Wide");
  assert.equal(SBTI_LETTER_DEFS.D.zh, "白天办公");
  assert.equal(SBTI_LETTER_DEFS.D.en, "Day");
  assert.equal(SBTI_LETTER_DEFS.N.zh, "深夜修仙");
  assert.equal(SBTI_LETTER_DEFS.N.en, "Night");
  assert.equal(SBTI_LETTER_DEFS.C.zh, "步步微操");
  assert.equal(SBTI_LETTER_DEFS.C.en, "Co-pilot");
  assert.equal(SBTI_LETTER_DEFS.A.zh, "甩手掌柜");
  assert.equal(SBTI_LETTER_DEFS.A.en, "Autopilot");
  assert.equal(SBTI_CATALOG.LOOP, undefined, "LOOP must be removed");

  const demo = buildDemoBundle();

  // Legacy v2 summary.sbti snapshot auto-hydrates to v3 cleanly
  const legacySummary = structuredClone(demo.summary);
  legacySummary.sbti = { version: 2, code: "DFSA", base: "DFSA", isHidden: false, status: "ready" };
  const hydratedVm = buildSbtiViewModel(legacySummary, { lang: "zh", tone: "deadpan", theme: "receipt" });
  assert.ok(SBTI_ALL_CODES.includes(hydratedVm.code), `Legacy v2 snapshot must hydrate to v3 code, got ${hydratedVm.code}`);
  assert.equal(hydratedVm.headerTitle, "搭子眼里的你");
  assert.equal(hydratedVm.gauges[0].leftLabel, "Q 惜字如金 (Quick)");
  assert.equal(hydratedVm.gauges[0].rightLabel, "L 深度长聊 (Long)");
  assert.equal(hydratedVm.gauges[2].leftLabel, "D 白天办公 (Daytime)");
  assert.equal(hydratedVm.gauges[2].rightLabel, "N 深夜修仙 (Night)");

  for (const code of SBTI_ALL_CODES) {
    assert.ok(SBTI_CATALOG[code], `Missing catalog entry for ${code}`);
    const fakeSummary = structuredClone(demo.summary);
    const is404 = code === "404";
    const isHidden = SBTI_HIDDEN_CODES.includes(code);
    fakeSummary.sbti = {
      ...demo.summary.sbti,
      version: 3,
      code,
      base: is404 ? null : isHidden ? "QWNA" : code,
      isHidden,
      alsoFlagged: isHidden ? ["FOMO"] : [],
      status: is404 ? "insufficient" : "ready",
      axes: is404 ? null : { depth: -0.4, focus: 0.3, rhythm: 0.5, autonomy: 0.4, letters: Array.from(isHidden ? "QWNA" : code) },
    };

    for (const lang of ["zh", "en"]) {
      for (const tone of ["deadpan", "fieldnotes", "telemetry"]) {
        for (const theme of SKIN_IDS) {
          const vmObj = buildSbtiViewModel(fakeSummary, { lang, tone, theme });
          assert.equal(vmObj.code, code);
          assert.ok(vmObj.title.length > 0);
          assert.ok(vmObj.roast.length > 0);
          assert.ok(!/\{\w+\}/.test(vmObj.roast), `Uninterpolated placeholder in ${code}/${lang}/${tone}: ${vmObj.roast}`);
          assert.ok(!/[—–]/.test(vmObj.roast), `Em-dash forbidden in SBTI roast (${code}/${lang}/${tone}): ${vmObj.roast}`);
          assert.ok(!/[—–]/.test(vmObj.title), `Em-dash forbidden in SBTI title (${code}/${lang}): ${vmObj.title}`);
        }
      }
    }
  }
});

test("Card 02 is SBTI in the paginated deck, video (3 pacing editions), and share summary without trophy/level remnants", () => {
  assert.equal(CARD_IDS.length, 9);
  assert.equal(CARD_IDS[1], "sbti");
  assert.equal(CARD_IDS.includes("trophies"), false);
  const demo = buildDemoBundle();
  assert.ok(demo.summary.sbti && SBTI_ALL_CODES.includes(demo.summary.sbti.code));
  assert.equal(demo.summary.sbti.version, 3);

  const vmZh = buildViewModel({ summary: demo.summary, narrative: demo.narrative, lang: "zh", tone: "deadpan", theme: "receipt" });
  const vmEn = buildViewModel({ summary: demo.summary, narrative: demo.narrative, lang: "en", tone: "deadpan", theme: "ink" });
  assert.equal(vmZh.deck.length, CARD_IDS.length - 1 + vmZh.letterPages.length);
  assert.equal(vmZh.deck[1], "sbti");
  assert.equal(vmZh.trophies, undefined);
  assert.equal(vmZh.level, undefined);
  assert.ok(vmZh.sbti.code && vmZh.sbti.roast);
  assert.ok(vmEn.sbti.code && vmEn.sbti.roast);
  assert.equal(vmZh.sbti.coverBadgeHint, "第 02 张详览 →");
  assert.equal(vmEn.sbti.coverBadgeHint, "Card 02 →");

  const shareZh = buildShareSummaryText(vmZh);
  const shareEn = buildShareSummaryText(vmEn);
  assert.ok(shareZh.includes(vmZh.sbti.code) && shareZh.includes("#硅基搭子SBTI"));
  assert.ok(shareEn.includes(vmEn.sbti.code) && shareEn.includes("#SiliconBuddySBTI"));
  assert.equal(/LV\.\d+/i.test(shareZh), false, "Share text must not include RPG level");
  assert.equal(/LV\.\d+/i.test(shareEn), false, "Share text must not include RPG level");

  const vMeta = getVideoMeta("receipt", false);
  assert.equal(vMeta.sceneCount, 8);
  assert.equal(vMeta.edition, "kinetic");
  assert.ok(vMeta.seconds >= 30 && vMeta.seconds <= 38, `Default kinetic video should give comfortable dwell time (~33s), got ${vMeta.seconds}`);
  assert.ok(vMeta.scenes.some((s) => s.cards.includes("sbti")));
  assert.equal(vMeta.scenes.some((s) => s.cards.includes("trophies")), false);

  const vCinema = getVideoMeta("receipt", false, { edition: "cinema" });
  const vSnappy = getVideoMeta("receipt", false, { edition: "snappy" });
  assert.equal(vCinema.sceneCount, 8);
  assert.ok(vCinema.seconds > vMeta.seconds, `Cinema (${vCinema.seconds}s) should breathe longer than kinetic (${vMeta.seconds}s)`);
  assert.equal(vSnappy.sceneCount, 6);
  assert.ok(vSnappy.seconds >= 24 && vSnappy.seconds < vMeta.seconds, `Snappy (${vSnappy.seconds}s) should be tighter than kinetic`);
  assert.ok(vSnappy.scenes.some((s) => s.cards.includes("sbti")));
});

test("Core SBTI composable mascot system covers all 22 sprites (16 core + 4 hidden + 404 + MYSTERY), 9 glyphs, and all 5 Core palettes", () => {
  const allMascots = [...SBTI_ALL_CODES, "MYSTERY"];
  assert.equal(allMascots.length, 22);
  const svgs = new Set();
  for (const code of allMascots) {
    assert.ok(SBTI_MASCOTS[code], `Missing mascot definition for ${code}`);
    const svg = sbtiMascotSvg(code, { size: 72 });
    assert.ok(svg.startsWith("<svg ") && svg.endsWith("</svg>"), `Invalid mascot SVG for ${code}`);
    assert.ok(svg.includes('viewBox="-6 -6 76 76"'));
    svgs.add(svg);
  }
  assert.equal(svgs.size, 22, "All 22 Core SBTI mascots must produce distinct vector silhouettes");

  for (const gId of ["bolt", "loop8", "target", "scatter", "sun", "moon", "steer", "auto", "star"]) {
    assert.ok(SBTI_GLYPHS[gId], `Missing glyph ${gId}`);
    const gSvg = sbtiGlyphSvg(gId, { size: 18, active: true });
    assert.ok(gSvg.startsWith("<svg ") && gSvg.includes('viewBox="0 0 24 24"'));
  }

  for (const skin of SKIN_IDS) {
    const pal = SBTI_MASCOT_PALS[skin];
    assert.ok(pal, `Missing mascot palette for ${skin}`);
    for (const tok of ["P", "B", "S", "L", "E", "A", "A2", "K", "T", "bandFill", "bandInk", "bandCode", "bandBorder", "bandTagBg", "bandTagInk", "bandHalo"]) {
      assert.ok(pal[tok], `Missing token ${tok} in ${skin}`);
    }
  }

  const ring = sbtiRingChars("SBTI·QFNA·硅基人格·", 74, 8.2);
  assert.ok(ring.length >= 12);
  assert.equal(ring[0].deg, 0);
});

test("Core SBTI view-model exposes 4 gauges, 16-core grid + 4 eggs, zero repo names, and compiles cleanly in portable HTML", async () => {
  const demo = buildDemoBundle();
  const secretRepo = "super-secret-repo-xyz-999";
  demo.summary.projects.topProjects[0].alias = secretRepo;
  demo.summary.projects.topProjects[0].name = secretRepo;

  const vmZh = buildSbtiViewModel(demo.summary, { lang: "zh", tone: "deadpan", theme: "receipt" });
  const vmEn = buildSbtiViewModel(demo.summary, { lang: "en", tone: "fieldnotes", theme: "ink" });

  for (const vmObj of [vmZh, vmEn]) {
    assert.equal(vmObj.gauges.length, 4);
    assert.equal(vmObj.eggs.length, 4);
    assert.equal(vmObj.coreGallery.length, 16);
    assert.deepEqual(vmObj.coreGallery.map((c) => c.code), SBTI_CORE_TRAY_ORDER);
    assert.ok(vmObj.whyLine.length > 0);
    for (const g of vmObj.gauges) {
      assert.ok(g.leftLabel && g.rightLabel && g.stat);
    }
    const serialized = JSON.stringify(vmObj);
    assert.equal(serialized.includes(secretRepo), false, "SBTI view model must never leak project/repo names");
  }

  const html = await buildPortableHtml({
    summary: demo.summary,
    narrative: demo.narrative,
    localLabels: demo.localLabels,
  });
  assert.ok(html.includes('id="sbtiGuideModal"'), "Portable HTML missing sbtiGuideModal");
  assert.ok(html.includes('id="sbtiCodexBtn"'), "Portable HTML missing sbtiCodexBtn");
  assert.ok(html.includes("SBTI_MASCOTS"), "Portable HTML missing bundled sbti-mascots module");
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length >= 1, "Expected inline app script");
  for (const m of scripts) {
    new vm.Script(m[1]);
  }
});
