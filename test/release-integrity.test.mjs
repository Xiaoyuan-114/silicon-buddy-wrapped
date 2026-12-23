import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { aggregateResults } from "../src/aggregate.mjs";
import { resolveTimeRange } from "../src/adapters/utils.mjs";
import { buildDemoBundle } from "../src/demo.mjs";
import { buildCheckupPreview, formatCheckupPreviewTerminal } from "../src/checkup-preview.mjs";
import { buildPortableHtml } from "../src/bundle-html.mjs";
import { startLocalServer } from "../src/server.mjs";
import { SBTI_ALL_CODES, SBTI_HIDDEN_CODES } from "../src/sbti.mjs";
import { parseNodeVersion, isNodeVersionSupported, checkNodeVersion } from "../src/node-version.mjs";
import {
  DEFAULT_MAC_BROWSER_BUNDLE_ID,
  isIdeBundleId,
  parseLaunchServicesHttpsHandler,
  parseWinUserChoiceProgId,
  extractWinExeFromOpenCommand,
  resolveBrowserTarget,
  openBrowser,
} from "../src/open-browser.mjs";

// Load Core web modules (all 5 themes, 8 CC-BY tracks, and 16+4 SBTI live natively in Core)
import "../src/web/themes-art.js";
import { SKIN_IDS, PALETTES } from "../src/web/export.js";
import { VIDEO_MUSIC_TRACKS, resolveVideoMusicTrack } from "../src/web/video.js";
import { VID_AUDIO_BANK } from "../src/web/video-audio-data.js";
import { SBTI_MASCOT_PALS, sbtiCollectCodes } from "../src/web/sbti-mascots.js";
import { buildPagesSite, minifyCss, stripJsCommentsAndIndent } from "../scripts/build-pages.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === ".git" || (dir === ROOT && ent.name === "audit") || ent.name === "dist" || ent.name === "node_modules" || ent.name === ".local") continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(full, out);
    else if (ent.isFile()) out.push(full);
  }
  return out;
}

test("Core exposes ALL 5 art themes, 8 CC-BY tracks, 16+4 SBTI (Demo -> FOMO), and accurate 4-dimension Agent Checkup (Beta) preview", () => {
  // 1. All 5 visual themes in Core
  assert.deepEqual(SKIN_IDS, ["receipt", "ink", "acid", "risograph", "guofeng"]);
  assert.deepEqual(Object.keys(PALETTES).sort(), ["acid", "guofeng", "ink", "receipt", "risograph"]);
  assert.deepEqual(Object.keys(SBTI_MASCOT_PALS).sort(), ["acid", "guofeng", "ink", "receipt", "risograph"]);

  const stylesCss = fs.readFileSync(path.join(ROOT, "src/web/styles.css"), "utf8");
  const openBraces = (stylesCss.match(/\{/g) || []).length;
  const closeBraces = (stylesCss.match(/\}/g) || []).length;
  assert.equal(openBraces, closeBraces, "src/web/styles.css must have balanced CSS braces");
  for (const themeId of SKIN_IDS) {
    assert.ok(stylesCss.includes(`[data-theme="${themeId}"]`), `src/web/styles.css must include theme rules for ${themeId}`);
  }

  // 2. All 8 CC-BY studio tracks in Core
  assert.equal(VIDEO_MUSIC_TRACKS.length, 9, "Should expose auto + all 8 CC-BY tracks in Core");
  const expectedTracks = ["bossa", "electro", "guofeng", "indie", "lofi", "minimal", "shuffle", "synthwave"];
  assert.deepEqual(Object.keys(VID_AUDIO_BANK).sort(), expectedTracks);
  for (const tid of expectedTracks) {
    const tr = VID_AUDIO_BANK[tid];
    assert.ok(
      tr && ["CC-BY-3.0", "CC-BY-4.0"].includes(tr.license) && tr.title && tr.artist && tr.bpm >= 75 && tr.b64 && tr.b64.length > 10000,
      `Embedded CC-BY track ${tid} must be present in Core`
    );
  }
  assert.equal(resolveVideoMusicTrack("auto", "receipt"), "lofi");
  assert.equal(resolveVideoMusicTrack("auto", "ink"), "synthwave");
  assert.equal(resolveVideoMusicTrack("auto", "acid"), "electro");
  assert.equal(resolveVideoMusicTrack("auto", "risograph"), "indie");
  assert.equal(resolveVideoMusicTrack("auto", "guofeng"), "guofeng");

  // 3. Full 16+4 SBTI in Core & Demo triggers FOMO
  assert.deepEqual(SBTI_HIDDEN_CODES, ["ZZZZ", "SUDO", "FOMO", "PLZ!"]);
  assert.equal(SBTI_ALL_CODES.length, 21);
  const demo = buildDemoBundle();
  assert.equal(demo.summary.sbti.code, "FOMO", "Demo bundle (5 active harnesses) must trigger FOMO hidden persona in Core");
  assert.equal(demo.summary.sbti.isHidden, true);

  // 4. Accurate 4-dimension Layer-0 Checkup preview (idle skills = 68 - 15 = 53; empty summary -> unknown)
  const preview = buildCheckupPreview({ summary: demo.summary, skipDiskProbe: true });
  assert.equal(preview.isPreview, true);
  assert.equal(preview.departments.length, 4);
  assert.deepEqual(
    preview.departments.map((d) => d.code),
    ["01", "02", "03", "04"]
  );
  assert.deepEqual(
    preview.departments.map((d) => d.id),
    ["exec", "eff", "assets", "collab"]
  );
  assert.equal(preview.zeroUseSkills, 53, "Demo idle skill count must be 68 - 15 = 53");
  assert.ok(preview.departments[2].subZh.includes("53"), "Dept 03 subtitle must report 53 idle skills");
  assert.match(preview.departments[0].headlineZh, /纠偏词/);
  assert.doesNotMatch(preview.departments[0].headlineZh, /\$/, "Keyword hits do not establish a dollar loss");

  const emptyPreview = buildCheckupPreview({
    summary: { totals: { sessions: 0, userTurns: 0 }, harnesses: [], skills: { installedCount: 0, usedCount: 0 } },
    skipDiskProbe: true,
  });
  assert.equal(emptyPreview.overallStatus, "unknown", "Empty summary with 0 sessions must yield unknown overallStatus");
  for (const dept of emptyPreview.departments) {
    assert.equal(dept.status, "unknown", `Empty summary dept ${dept.id} must yield unknown`);
  }

  const term = formatCheckupPreviewTerminal(preview);
  assert.ok(term.includes("[01]") && term.includes("[04]"));
  const upsellRe = new RegExp(["\\bPro\\b", ["Skill", "Pay"].join(""), ["Polar", "sh"].join("\\."), "完整版解锁"].join("|"), "i");
  assert.equal(upsellRe.test(term), false, "Terminal checkup preview must not contain upsell copy");

  // 4b. Demo bundle toolsPerTurn arithmetic self-consistency (18420 / 4820 = 3.8)
  assert.equal(demo.summary.eval.metrics.toolsPerTurn, 3.8, "Demo eval.metrics.toolsPerTurn must match 18420 / 4820 = 3.8");
  const demoAutonomy = demo.summary.eval.items.find((it) => it.id === "autonomy");
  assert.ok(demoAutonomy?.valueZh.includes("3.8x") && demoAutonomy?.valueEn.includes("3.8 calls/turn"));
});

test("Portable HTML & local server sanitize checkup previews, compile valid JS, serve assets, and enforce read-only HTTP methods", async () => {
  const demo = buildDemoBundle();
  const nonPreviewCheckup = {
    isPreview: false,
    unexpectedSecret: "SHOULD_BE_STRIPPED",
  };

  // 1. Portable HTML sanitizes non-preview checkup payloads and compiles valid JS
  const html = buildPortableHtml({
    summary: demo.summary,
    narrative: demo.narrative,
    localLabels: demo.localLabels,
    checkup: nonPreviewCheckup,
  });
  assert.equal(html.includes("SHOULD_BE_STRIPPED"), false, "Portable HTML must sanitize arbitrary checkup objects to Layer-0 preview");
  assert.ok(html.includes('"isPreview":true'), "Portable HTML checkup payload must be a clean Layer-0 preview");
  for (const needle of [
    '[data-theme="acid"]',
    '[data-theme="risograph"]',
    '[data-theme="guofeng"]',
    "themes-art.js",
    "VID_AUDIO_BANK",
    "Acoustic Shuffle",
    "FOMO",
    ".sbti-dna-strip",
    ".ckp-wrap",
  ]) {
    assert.ok(html.includes(needle), `Portable HTML must include Core asset: ${needle}`);
  }
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new vm.Script(scripts[0][1], { filename: "portable-report.js" }));

  // 2. Local server returns 200 on core assets, sanitizes checkup payload, and rejects writes with 405
  const { server, url } = await startLocalServer({
    summary: demo.summary,
    narrative: demo.narrative,
    checkup: nonPreviewCheckup,
    port: 0,
  });
  try {
    for (const ep of ["/", "/api/data", "/styles.css", "/themes-art.js", "/app.js", "/video.js"]) {
      const res = await fetch(`${url}${ep}`);
      assert.equal(res.status, 200, `Local server must return HTTP 200 for ${ep}`);
    }
    const dataRes = await fetch(`${url}/api/data`);
    const data = await dataRes.json();
    assert.equal(data.checkup?.isPreview, true);
    assert.equal(data.checkup?.unexpectedSecret, undefined);

    const missingRes = await fetch(`${url}/nonexistent-asset.js`);
    assert.equal(missingRes.status, 404);

    const postRes = await fetch(`${url}/api/data`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ test: true }),
    });
    assert.equal(postRes.status, 405, "Read-only local server must reject POST with 405");
  } finally {
    await new Promise((r) => server.close(r));
  }

  // 3. CLI `checkup --demo` exits cleanly with Layer-0 numeric pulse showing 53 idle skills
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-cli-checkup-"));
  try {
    const out = execFileSync(process.execPath, [path.join(ROOT, "bin/cli.mjs"), "checkup", "--demo", "--home", tmpHome], {
      encoding: "utf8",
    });
    assert.ok(out.includes("[01]") && out.includes("[04]") && out.includes("53"));
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

test("Repository integrity: zero outbound network in scanner/CLI, zero forbidden remnants, and all README relative links resolve", () => {
  // Dynamically compose forbidden pattern so this test file never triggers raw-string audits
  const forbiddenRe = new RegExp(
    [
      ["pro", "pack"].join("-"),
      ["pro", "loader"].join("-"),
      ["checkup", "provider"].join("-"),
      ["SBW", "EDITION"].join("_"),
      ["SBW", "PRO", "DIR"].join("_"),
      ["SBW", "CHANNEL"].join("_"),
      ["SBW", "PRO", "LOADER"].join("_"),
      ["SBW", "EXT", "LINK"].join("_"),
      ["pro", "Enabled"].join(""),
      ["has", "Full", "Checkup"].join(""),
      ["PRO", "API", "VERSION"].join("_"),
      ["Skill", "Pay"].join(""),
      ["Polar", "sh"].join("\\."),
    ].join("|")
  );

  const violations = [];
  for (const full of walkFiles(ROOT)) {
    if (!/\.(mjs|js|css|html|md|json|yml|yaml|txt)$/.test(full)) continue;
    const rel = path.relative(ROOT, full).replace(/\\/g, "/");
    const content = fs.readFileSync(full, "utf8");
    const m = content.match(forbiddenRe);
    if (m) violations.push(`${rel}: matched "${m[0]}"`);
  }
  assert.deepEqual(violations, [], `Found forbidden remnants in repository:\n${violations.join("\n")}`);

  // Verify zero outbound network in core scanner/CLI/adapters
  const netFiles = [
    path.join(ROOT, "bin/cli.mjs"),
    path.join(ROOT, "src/checkup-preview.mjs"),
    path.join(ROOT, "src/aggregate.mjs"),
    path.join(ROOT, "src/packet.mjs"),
    ...fs.readdirSync(path.join(ROOT, "src/adapters")).filter((f) => f.endsWith(".mjs")).map((f) => path.join(ROOT, "src/adapters", f)),
  ];
  for (const f of netFiles) {
    const code = fs.readFileSync(f, "utf8");
    assert.equal(/\bfetch\s*\(/.test(code), false, `${f} must not call fetch()`);
    assert.equal(/node:https|node:dgram|node:tls|node:net/.test(code), false, `${f} must not import outbound network modules`);
  }

  // Verify 100% of local relative links in README.md and README.zh.md exist
  const stripFenced = (s) => s.replace(/^```[\s\S]*?^```/gm, "");
  for (const readmeRel of ["README.md", "README.zh.md"]) {
    const cleaned = stripFenced(fs.readFileSync(path.join(ROOT, readmeRel), "utf8"));
    const patterns = [
      /\]\(\s*(\.\/[^)\s]+)\s*(?:"[^"]*"|'[^']*')?\s*\)/g,
      /\b(?:src|href|srcset)\s*=\s*"([^"]+)"/g,
      /\b(?:src|href|srcset)\s*=\s*'([^']+)'/g,
    ];
    for (const re of patterns) {
      let m;
      while ((m = re.exec(cleaned)) !== null) {
        for (const cand of m[1].split(",")) {
          const tok = cand.trim().split(/\s+/)[0];
          if (!tok.startsWith("./")) continue;
          const rel = tok.split("#")[0].split("?")[0].replace(/^\.\//, "");
          if (!rel) continue;
          assert.ok(fs.existsSync(path.join(ROOT, rel)), `${readmeRel} references missing local path: ./${rel}`);
        }
      }
    }
  }
});

test("CLI rejects unknown flags & invalid --lang with non-zero exit (never falls through to full scan)", () => {
  const cli = path.join(ROOT, "bin/cli.mjs");
  let unknownErr = null;
  try {
    execFileSync(process.execPath, [cli, "--nonexistent-flag-xyz"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    unknownErr = err;
  }
  assert.ok(unknownErr && unknownErr.status !== 0, "Unknown CLI flag must exit with non-zero status");
  assert.ok(String(unknownErr.stderr || "").includes("--nonexistent-flag-xyz"), "Stderr must report the unknown flag");

  let badLangErr = null;
  try {
    execFileSync(process.execPath, [cli, "--demo", "--lang", "fr"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    badLangErr = err;
  }
  assert.ok(badLangErr && badLangErr.status !== 0, "Invalid --lang must exit with non-zero status");
  assert.ok(String(badLangErr.stderr || "").includes("--lang"), "Stderr must report invalid --lang");
});

test("Card 05 model aggregation retains up to 10 models and handles mixed token + turns-only models without NaN", () => {
  const year = String(new Date().getFullYear());
  const timeRange = resolveTimeRange({ year });
  const tokenRecords = [];
  const sessions = [];
  for (let i = 1; i <= 10; i++) {
    tokenRecords.push({
      model: `model-tok-${String(i).padStart(2, "0")}`,
      date: `${year}-05-10`,
      inputTokens: (11 - i) * 10000,
      outputTokens: (11 - i) * 2000,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
    });
  }
  for (let i = 1; i <= 2; i++) {
    sessions.push({
      id: `turn-only-${i}`,
      harness: "cursor",
      userTurns: 10 + i,
      assistantTurns: 10 + i,
      models: { [`model-turn-only-${i}`]: 10 + i },
      startedAt: Date.parse(`${year}-05-11T10:00:00Z`),
    });
  }
  const summary = aggregateResults(
    [
      {
        harness: "claude",
        name: "Claude Code",
        shortName: "Claude",
        color: "#D97757",
        tier: "T1",
        sessions: [
          {
            id: "s-tok",
            harness: "claude",
            userTurns: 20,
            assistantTurns: 20,
            firstTs: Date.parse(`${year}-05-10T10:00:00Z`),
            lastTs: Date.parse(`${year}-05-10T10:20:00Z`),
          },
        ],
        events: [],
        tokenRecords,
        toolCalls: {},
        projectLabels: {},
        skills: { installed: [], invoked: {} },
      },
      {
        harness: "cursor",
        name: "Cursor",
        shortName: "Cursor",
        color: "#F59E0B",
        tier: "T2",
        sessions,
        events: [],
        tokenRecords: [],
        toolCalls: {},
        projectLabels: {},
        skills: { installed: [], invoked: {} },
      },
    ],
    { timeRange }
  );

  assert.equal(summary.models.length, 10, "aggregateResults must retain top 10 models (matching Card 05)");
  for (const m of summary.models) {
    assert.ok(Number.isFinite(m.sharePct) && m.sharePct >= 0, `Model ${m.model} sharePct must be finite`);
    assert.ok(Number.isFinite(m.apiEquivalentUSD), `Model ${m.model} apiEquivalentUSD must be finite`);
  }

  // Also test mixed token + turns-only within the top 10 (6 token models + 4 turns-only models)
  const mixedSummary = aggregateResults(
    [
      {
        harness: "claude",
        name: "Claude Code",
        shortName: "Claude",
        color: "#D97757",
        tier: "T1",
        sessions: [{ id: "s1", harness: "claude", userTurns: 6, assistantTurns: 6, firstTs: Date.parse(`${year}-05-10T10:00:00Z`), lastTs: Date.parse(`${year}-05-10T10:10:00Z`) }],
        events: [],
        tokenRecords: tokenRecords.slice(0, 6),
        toolCalls: {},
        projectLabels: {},
        skills: { installed: [], invoked: {} },
      },
      {
        harness: "cursor",
        name: "Cursor",
        shortName: "Cursor",
        color: "#F59E0B",
        tier: "T2",
        sessions: [1, 2, 3, 4].map((i) => ({
          id: `t-${i}`,
          harness: "cursor",
          userTurns: 5 + i,
          assistantTurns: 5 + i,
          models: { [`cursor-turn-${i}`]: 5 + i },
          startedAt: Date.parse(`${year}-05-11T10:00:00Z`),
        })),
        events: [],
        tokenRecords: [],
        toolCalls: {},
        projectLabels: {},
        skills: { installed: [], invoked: {} },
      },
    ],
    { timeRange }
  );
  assert.equal(mixedSummary.models.length, 10, "Mixed token + turns-only should retain all 10 models");
  const turnOnlyModel = mixedSummary.models.find((m) => m.model === "cursor-turn-1");
  assert.ok(turnOnlyModel && Number.isFinite(turnOnlyModel.sharePct) && turnOnlyModel.sharePct === 0);
});

test("CLI atomic private file writes tighten pre-existing 0644 files to 0600 and never follow symlinks", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-atomic-0600-"));
  try {
    const cli = path.join(ROOT, "bin/cli.mjs");
    const homeDir = path.join(tmp, "home");
    fs.mkdirSync(homeDir, { recursive: true });
    const exportPath = path.join(tmp, "packet.sbw.json");
    fs.writeFileSync(exportPath, '{"old":true}', { encoding: "utf8", mode: 0o644 });
    if (process.platform !== "win32") {
      fs.chmodSync(exportPath, 0o644);
      assert.equal(fs.statSync(exportPath).mode & 0o777, 0o644);
    }

    execFileSync(
      process.execPath,
      [cli, "--export", "--home", homeDir, "--out", exportPath, "--label", "testbox"],
      { encoding: "utf8" }
    );
    if (process.platform !== "win32") {
      assert.equal(
        fs.statSync(exportPath).mode & 0o777,
        0o600,
        "Overwriting pre-existing 0644 .sbw.json must tighten permissions to 0600"
      );
    }

    // Verify symlink replacement safety
    const decoy = path.join(tmp, "decoy.txt");
    fs.writeFileSync(decoy, "KEEP_ME", { encoding: "utf8", mode: 0o644 });
    fs.rmSync(exportPath, { force: true });
    fs.symlinkSync(decoy, exportPath);
    execFileSync(
      process.execPath,
      [cli, "--export", "--home", homeDir, "--out", exportPath, "--label", "testbox"],
      { encoding: "utf8" }
    );
    assert.equal(fs.readFileSync(decoy, "utf8"), "KEEP_ME", "Atomic private write must never follow symlinks");
    assert.equal(fs.lstatSync(exportPath).isSymbolicLink(), false, "Symlink must be atomically replaced by regular file");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("Node.js >= 18.18 version parser and checkNodeVersion emit friendly bilingual install guidance below 18.18", () => {
  assert.deepEqual(parseNodeVersion("18.18.0"), { major: 18, minor: 18, patch: 0, raw: "18.18.0" });
  assert.deepEqual(parseNodeVersion("v22.14.0-nightly.1"), { major: 22, minor: 14, patch: 0, raw: "22.14.0-nightly.1" });
  assert.deepEqual(parseNodeVersion("18.17"), { major: 18, minor: 17, patch: 0, raw: "18.17" });
  assert.equal(parseNodeVersion("not-a-version"), null);
  assert.equal(parseNodeVersion(null), null);

  assert.equal(isNodeVersionSupported("16.20.2"), false);
  assert.equal(isNodeVersionSupported("18.17.9"), false);
  assert.equal(isNodeVersionSupported("18.18.0"), true);
  assert.equal(isNodeVersionSupported("20.11.1"), true);
  assert.equal(isNodeVersionSupported("22.13.0"), true);
  assert.equal(isNodeVersionSupported("bad"), false);

  const errLogs = [];
  const lowRes = checkNodeVersion({ version: "18.17.1", logError: (m) => errLogs.push(m) });
  assert.equal(lowRes.ok, false);
  assert.equal(errLogs.length, 1);
  assert.ok(errLogs[0].includes("18.18"), "Error message must state >= 18.18 requirement");
  assert.ok(errLogs[0].includes("22 LTS"), "Error message must recommend Node 22 LTS");
  assert.ok(errLogs[0].includes("brew install node"), "Error message must provide macOS Homebrew command");
  assert.ok(errLogs[0].includes("winget install OpenJS.NodeJS.LTS"), "Error message must provide Windows winget command");
  assert.ok(errLogs[0].includes("https://nodejs.org"), "Error message must provide official nodejs.org link");

  const okLogs = [];
  const okRes = checkNodeVersion({ version: "22.13.0", logError: (m) => okLogs.push(m) });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.message, null);
  assert.equal(okLogs.length, 0);
});

test("macOS LaunchServices HTTPS handler parsing keeps real browsers, rejects IDE bundleIds, and openBrowser forces real browsers for local .html", async () => {
  for (const browserId of [
    "com.google.chrome",
    "com.apple.safari",
    "company.thebrowser.browser",
    "com.microsoft.edgemac",
    "org.mozilla.firefox",
    "app.zen-browser.zen",
  ]) {
    assert.equal(isIdeBundleId(browserId), false, `Real browser ${browserId} must not be classified as an IDE`);
  }
  for (const ideId of [
    "com.microsoft.VSCode",
    "com.cursor.Cursor",
    "com.todesktop.230313mzl4w4u92",
    "dev.zed.Zed",
    "com.sublimetext.4",
    "com.apple.dt.Xcode",
    "com.google.antigravity",
  ]) {
    assert.equal(isIdeBundleId(ideId), true, `IDE/editor ${ideId} must be rejected`);
  }

  assert.equal(
    parseLaunchServicesHttpsHandler(
      JSON.stringify({
        LSHandlers: [
          { LSHandlerContentType: "public.html", LSHandlerRoleAll: "com.microsoft.VSCode" },
          { LSHandlerURLScheme: "https", LSHandlerRoleAll: "com.google.chrome", LSHandlerModificationDate: 780858504 },
        ],
      })
    ),
    "com.google.chrome"
  );
  assert.equal(
    parseLaunchServicesHttpsHandler({
      LSHandlers: [
        { LSHandlerURLScheme: "https", LSHandlerRoleAll: "com.apple.safari", LSHandlerModificationDate: 700000000 },
        { LSHandlerURLScheme: "https", LSHandlerRoleAll: "company.thebrowser.browser", LSHandlerModificationDate: 800000000 },
      ],
    }),
    "company.thebrowser.browser"
  );
  for (const ideRole of ["com.microsoft.VSCode", "com.cursor.Cursor", "dev.zed.Zed", "com.sublimetext.4", "com.apple.dt.Xcode", "com.google.antigravity"]) {
    assert.equal(
      parseLaunchServicesHttpsHandler({
        LSHandlers: [{ LSHandlerURLScheme: "https", LSHandlerRoleAll: ideRole }],
      }),
      DEFAULT_MAC_BROWSER_BUNDLE_ID,
      `IDE https handler ${ideRole} must fall back to ${DEFAULT_MAC_BROWSER_BUNDLE_ID}`
    );
  }
  assert.equal(parseLaunchServicesHttpsHandler("{bad json"), DEFAULT_MAC_BROWSER_BUNDLE_ID);
  assert.equal(parseLaunchServicesHttpsHandler({ LSHandlers: [] }), DEFAULT_MAC_BROWSER_BUNDLE_ID);

  const htmlTarget = resolveBrowserTarget("/tmp/my report/agent-wrapped.html");
  assert.equal(htmlTarget.isHtmlFile, true);
  assert.ok(htmlTarget.url.startsWith("file:///") && htmlTarget.url.includes("my%20report/agent-wrapped.html"));
  const httpTarget = resolveBrowserTarget("http://127.0.0.1:41234/");
  assert.equal(httpTarget.isHtmlFile, false);
  assert.equal(httpTarget.url, "http://127.0.0.1:41234/");

  const darwinCalls = [];
  const darwinOk = await openBrowser("/tmp/agent-wrapped.html", {
    platform: "darwin",
    homeDir: "/Users/tester",
    execRunner: async (cmd, args) => {
      darwinCalls.push([cmd, args]);
      if (cmd === "plutil") {
        return {
          ok: true,
          stdout: JSON.stringify({
            LSHandlers: [{ LSHandlerURLScheme: "https", LSHandlerRoleAll: "com.google.chrome" }],
          }),
        };
      }
      return { ok: true, stdout: "" };
    },
  });
  assert.equal(darwinOk.opened, true);
  assert.equal(darwinOk.method, "darwin:open-b:com.google.chrome");
  assert.equal(darwinCalls[0][0], "plutil");
  assert.deepEqual(darwinCalls[1][0], "open");
  assert.equal(darwinCalls[1][1][0], "-b");
  assert.equal(darwinCalls[1][1][1], "com.google.chrome");
  assert.ok(darwinCalls[1][1][2].startsWith("file:///"));

  const cascadeCalls = [];
  const darwinFallback = await openBrowser("/tmp/agent-wrapped.html", {
    platform: "darwin",
    homeDir: "/Users/tester",
    execRunner: async (cmd, args) => {
      cascadeCalls.push([cmd, args]);
      if (cmd === "plutil") return { ok: false, error: "no plist" };
      if (args[0] === "-a" && args[1] === "Safari") return { ok: true, stdout: "" };
      return { ok: false, error: "not available" };
    },
  });
  assert.equal(darwinFallback.opened, true);
  assert.equal(darwinFallback.method, "darwin:open-a:Safari");
  assert.deepEqual(
    cascadeCalls.slice(1).map(([, a]) => a.slice(0, 2)),
    [
      ["-b", "com.apple.safari"],
      ["-a", "Google Chrome"],
      ["-a", "Safari"],
    ]
  );

  const httpCalls = [];
  const darwinHttp = await openBrowser("http://127.0.0.1:8765/", {
    platform: "darwin",
    execRunner: async (cmd, args) => {
      httpCalls.push([cmd, args]);
      return { ok: true, stdout: "" };
    },
  });
  assert.equal(darwinHttp.opened, true);
  assert.equal(darwinHttp.method, "darwin:open");
  assert.deepEqual(httpCalls, [["open", ["http://127.0.0.1:8765/"]]]);

  assert.equal(parseWinUserChoiceProgId("    ProgId    REG_SZ    ChromeHTML\r\n"), "ChromeHTML");
  assert.equal(parseWinUserChoiceProgId("    ProgId    REG_SZ    VSCodeSourceFile\r\n"), null);
  assert.equal(
    extractWinExeFromOpenCommand('    (Default)    REG_SZ    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" -- "%1"'),
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
  );
  const winCalls = [];
  const winFallback = await openBrowser("/tmp/agent-wrapped.html", {
    platform: "win32",
    env: {},
    existsSync: () => false,
    execRunner: async (cmd, args) => {
      winCalls.push([cmd, args]);
      if (cmd === "reg") return { ok: false, error: "missing" };
      return { ok: true, stdout: "" };
    },
  });
  assert.equal(winFallback.opened, true);
  assert.equal(winFallback.method, "win32:cmd-start");
  assert.equal(winCalls[1][0], "cmd");
  assert.deepEqual(winCalls[1][1].slice(0, 3), ["/c", "start", ""]);
  assert.ok(winCalls[1][1][3].startsWith("file:///"));

  const linuxHeadless = await openBrowser("/tmp/agent-wrapped.html", {
    platform: "linux",
    env: {},
  });
  assert.equal(linuxHeadless.opened, false);
  assert.equal(linuxHeadless.method, "linux:no-display");

  const linuxCalls = [];
  const linuxDesktop = await openBrowser("/tmp/agent-wrapped.html", {
    platform: "linux",
    env: { DISPLAY: ":0" },
    spawnRunner: async (cmd, args) => {
      linuxCalls.push([cmd, args]);
      if (cmd === "x-www-browser") return { ok: false, error: "ENOENT" };
      return { ok: true };
    },
  });
  assert.equal(linuxDesktop.opened, true);
  assert.equal(linuxDesktop.method, "linux:xdg-open");
  assert.deepEqual(
    linuxCalls.map(([c]) => c),
    ["x-www-browser", "xdg-open"]
  );
});

test("Static Pages demo build externalizes MP3 audio & WebP stickers, keeps initial critical budget < 350 KB gzip, and preserves syntax", () => {
  // 1. Unit-test JS comment/indent stripper on tricky division, regex, URL, and nested template cases
  const sampleJs = [
    "// leading comment",
    'const url = "https://example.com/a//b/*c*/";',
    "const ratio = (a + b) / c + (d + e) / f;",
    "if (ok) /foo\\/bar/gi.test(url);",
    "const tpl = `line1 // keep\n  ${x ? `inner /* keep */ ${y}` : ''}\n  end`;",
    "let n = 0; n++; const q = n / 2;",
  ].join("\n");
  const stripped = stripJsCommentsAndIndent(sampleJs);
  assert.doesNotThrow(() => new vm.Script(stripped, { filename: "strip-sample.js" }));
  assert.ok(stripped.includes('"https://example.com/a//b/*c*/"'));
  assert.ok(stripped.includes("(a + b) / c + (d + e) / f"));
  assert.ok(stripped.includes("/foo\\/bar/gi.test(url)"));
  assert.ok(stripped.includes("line1 // keep"));
  assert.ok(stripped.includes("inner /* keep */"));
  assert.equal(stripped.includes("leading comment"), false);

  // 2. Unit-test CSS minifier preserves calc() spacing and data URLs
  const sampleCss = '/* hdr */ .box { width: calc(100% - 16px); background: url("data:image/svg+xml;utf8,<svg/>"); }\n';
  const minCss = minifyCss(sampleCss);
  assert.equal(minCss.includes("hdr"), false);
  assert.ok(minCss.includes("calc(100% - 16px)"));
  assert.ok(minCss.includes('url("data:image/svg+xml;utf8,<svg/>")'));

  // 3. sbtiCollectCodes collects only the minimal stickers rendered for a report
  const collected = sbtiCollectCodes({
    code: "FOMO",
    base: "QFNA",
    lockedSprite: "MYSTERY",
    eggs: [
      { code: "FOMO", unlocked: true },
      { code: "ZZZZ", unlocked: false },
    ],
  });
  assert.deepEqual(collected.sort(), ["FOMO", "MYSTERY", "QFNA"]);

  // 4. Full static Pages build in an isolated temp directory
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-pages-test-"));
  try {
    const fakeOg = path.join(tmpDir, "src-og.png");
    fs.writeFileSync(fakeOg, Buffer.from("fake-png-bytes"));
    const outDir = path.join(tmpDir, "pages");

    const metrics = buildPagesSite({ outDir, ogPreviewPath: fakeOg });
    assert.equal(metrics.audioCount, 8);
    assert.equal(metrics.stickerCount, 22);
    assert.ok(
      metrics.initialGzipBytes < 350 * 1024,
      `Initial critical gzip payload should be < 350 KB, got ${(metrics.initialGzipBytes / 1024).toFixed(1)} KB`
    );

    const html = fs.readFileSync(path.join(outDir, "index.html"), "utf8");
    const js = fs.readFileSync(path.join(outDir, metrics.jsFile), "utf8");
    const css = fs.readFileSync(path.join(outDir, metrics.cssFile), "utf8");

    assert.ok(html.includes(`href="./${metrics.cssFile}"`));
    assert.ok(html.includes(`<script defer src="./${metrics.jsFile}"></script>`));
    assert.ok(html.includes('href="./stickers/brand.webp"'));
    assert.ok(html.includes(`href="./stickers/${metrics.activeSbtiCode}.webp"`));
    assert.ok(html.includes("window.__WRAPPED_DATA__="));
    assert.equal(html.includes('href="/styles.css"'), false);
    assert.equal(html.includes('src="/app.js"'), false);
    assert.equal(js.includes("data:image/webp;base64,"), false, "Pages JS must not inline WebP base64 blobs");
    assert.equal(js.includes('"b64":'), false, "Pages JS must not inline MP3 base64 blobs");
    assert.ok(js.includes('"./audio/lofi.mp3"'), "Pages JS must reference external audio tracks");
    assert.ok(js.includes('"./stickers/FOMO.webp"'), "Pages JS must reference external stickers");
    assert.ok(js.includes('"./stickers/PLZ.webp"'), "Pages JS must sanitize PLZ! sticker filename");
    assert.doesNotThrow(() => new vm.Script(js, { filename: metrics.jsFile }));
    assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length);

    for (const trackId of ["lofi", "minimal", "synthwave", "electro", "indie", "guofeng", "bossa", "shuffle"]) {
      const mp3Path = path.join(outDir, "audio", `${trackId}.mp3`);
      assert.ok(fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 100_000, `Missing MP3: ${trackId}`);
    }
    for (const sticker of ["brand.webp", "doctor.webp", "FOMO.webp", "MYSTERY.webp", "PLZ.webp", "404.webp"]) {
      const webpPath = path.join(outDir, "stickers", sticker);
      assert.ok(fs.existsSync(webpPath), `Missing WebP: ${sticker}`);
      const hdr = fs.readFileSync(webpPath).subarray(0, 4).toString("ascii");
      assert.equal(hdr, "RIFF", `${sticker} must have valid RIFF/WebP header`);
    }
    assert.ok(fs.existsSync(path.join(outDir, "favicon.svg")));
    assert.ok(fs.existsSync(path.join(outDir, ".nojekyll")));
    assert.equal(fs.readFileSync(path.join(outDir, "og-preview.png"), "utf8"), "fake-png-bytes");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
