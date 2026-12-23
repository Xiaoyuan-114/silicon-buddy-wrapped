#!/usr/bin/env node
/**
 * Single source of truth synchronization & drift checker for multi-harness plugin manifests.
 *
 * Usage:
 *   node scripts/sync-manifests.mjs [--root <dir>]
 *   node scripts/sync-manifests.mjs --check [--root <dir>]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const CHECK_ONLY = argv.includes("--check");

function readFlag(name, fallback = null) {
  const idx = argv.indexOf(name);
  if (idx >= 0 && argv[idx + 1] && !argv[idx + 1].startsWith("--")) return argv[idx + 1];
  const eq = argv.find((a) => a.startsWith(`${name}=`));
  if (eq) return eq.slice(name.length + 1);
  return fallback;
}

const ROOT = path.resolve(readFlag("--root", path.resolve(__dirname, "..")));
const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const VERSION = rootPkg.version;
const LICENSE = rootPkg.license;

const drift = [];

function syncTextFile(relPath, expectedContent) {
  const fullPath = path.join(ROOT, relPath);
  const current = fs.existsSync(fullPath) ? fs.readFileSync(fullPath, "utf8") : null;
  if (current === expectedContent) return;
  if (CHECK_ONLY) {
    drift.push(relPath);
    return;
  }
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, expectedContent, "utf8");
}

function syncJsonVersion(relPath, mutate) {
  const fullPath = path.join(ROOT, relPath);
  if (!fs.existsSync(fullPath)) {
    if (CHECK_ONLY) drift.push(`${relPath} (missing)`);
    return;
  }
  const parsed = JSON.parse(fs.readFileSync(fullPath, "utf8"));
  mutate(parsed);
  const next = JSON.stringify(parsed, null, 2) + "\n";
  syncTextFile(relPath, next);
}

const MARKETPLACE_DESC = "Official self-hosted marketplace for Silicon Buddy Wrapped.";
const PLUGIN_SUMMARY_DESC =
  "Local-first cross-harness Agent Wrapped across 29 coding agent harnesses: 5 art themes, 8 CC-BY tracks, 16+4 SBTI, card/video exports, and built-in Agent Checkup (Beta).";

// 1. Sync Claude Code plugin & marketplace manifests
syncJsonVersion(".claude-plugin/plugin.json", (obj) => {
  obj.version = VERSION;
  obj.license = LICENSE;
  obj.skills = ["./"];
  obj.description =
    "Local-first cross-harness Agent Wrapped across 29 coding agent harnesses: agent-crafted 3-voice narrative, offline HTML report, 5 art themes, 8 CC-BY tracks, 16+4 SBTI, card/video exports, and built-in Agent Checkup (Beta).";
});

syncJsonVersion(".claude-plugin/marketplace.json", (obj) => {
  obj.description = MARKETPLACE_DESC;
  if (Array.isArray(obj.plugins) && obj.plugins[0]) {
    obj.plugins[0].name = "silicon-buddy-wrapped";
    obj.plugins[0].source = "./";
    obj.plugins[0].description = PLUGIN_SUMMARY_DESC;
  }
});

// 2. Sync Codex marketplace & plugin manifests
syncJsonVersion(".agents/plugins/marketplace.json", (obj) => {
  obj.name = "silicon-buddy-wrapped";
  obj.description = MARKETPLACE_DESC;
  if (!obj.interface || typeof obj.interface !== "object") obj.interface = {};
  obj.interface.displayName = "Silicon Buddy Wrapped";
  if (Array.isArray(obj.plugins) && obj.plugins[0]) {
    obj.plugins[0].name = "silicon-buddy-wrapped";
    obj.plugins[0].description = PLUGIN_SUMMARY_DESC;
    obj.plugins[0].source = {
      source: "local",
      path: "./plugins/silicon-buddy-wrapped",
    };
  }
});

syncJsonVersion("plugins/silicon-buddy-wrapped/.codex-plugin/plugin.json", (obj) => {
  obj.version = VERSION;
  obj.license = LICENSE;
  obj.description = PLUGIN_SUMMARY_DESC;
  if (obj.interface && typeof obj.interface === "object") {
    obj.interface.shortDescription = "Local Agent Wrapped & SBTI";
    obj.interface.longDescription =
      "Read-only local scan across 29 coding agent harnesses with agent-crafted bilingual narrative, 5 art themes, 8 CC-BY tracks, 16+4 SBTI, 30fps story video exports, and built-in Agent Checkup (Beta).";
    obj.interface.defaultPrompt = [
      "Generate my Silicon Buddy Wrapped for this year",
      "Show my 30-day Silicon Buddy Wrapped and Agent Checkup pulse",
      "Export a redacted .sbw.json packet for multi-machine merge",
    ];
  }
});

// 3. Sync DSH thin-wrapper package manifest (required)
const dshPkgRel = "packages/dsh/package.json";
if (!fs.existsSync(path.join(ROOT, dshPkgRel))) {
  console.error(`❌ Required DSH manifest missing: ${dshPkgRel}`);
  process.exit(1);
}
syncJsonVersion(dshPkgRel, (obj) => {
  obj.version = VERSION;
  obj.license = LICENSE;
  obj.description =
    "DeepSeek Harness (DSH) bundle plugin for Silicon Buddy Wrapped — registers the local wrapped skill (5 art themes, 8 CC-BY tracks, 16+4 SBTI, Agent Checkup Beta) and mounts an isolated Silicon Buddy panel inside DSH Web and Desktop.";
  if (!obj.dependencies || typeof obj.dependencies !== "object") {
    if (CHECK_ONLY) {
      drift.push(`${dshPkgRel} (missing dependencies.silicon-buddy-wrapped)`);
      return;
    }
    obj.dependencies = {};
  }
  if (!("silicon-buddy-wrapped" in obj.dependencies)) {
    if (CHECK_ONLY) {
      drift.push(`${dshPkgRel} (missing dependencies.silicon-buddy-wrapped)`);
      return;
    }
  }
  obj.dependencies["silicon-buddy-wrapped"] = `^${VERSION}`;
});

// 4. Sync logo SVG and LICENSE into Codex plugin and DSH bundle
const logoSvg = fs.readFileSync(path.join(ROOT, "assets/logo.svg"), "utf8");
syncTextFile("plugins/silicon-buddy-wrapped/assets/logo.svg", logoSvg);
syncTextFile("packages/dsh/icon.svg", logoSvg);
const licenseText = fs.readFileSync(path.join(ROOT, "LICENSE"), "utf8");
syncTextFile("packages/dsh/LICENSE", licenseText);

// 5. Sync SKILL.md for Codex subdirectory plugin
const rootSkill = fs.readFileSync(path.join(ROOT, "SKILL.md"), "utf8");
syncTextFile("plugins/silicon-buddy-wrapped/skills/silicon-buddy-wrapped/SKILL.md", rootSkill);
// The host reads the reply schema next to the plugin launcher, before that
// launcher can delegate to the installed CLI.
syncTextFile("plugins/silicon-buddy-wrapped/bin/letter-reply.schema.json",
  fs.readFileSync(path.join(ROOT, "bin/letter-reply.schema.json"), "utf8"));

// 6. Sync frontend version strings (src/web/app.js & src/web/index.html)
function syncRegexFile(relPath, pattern, replacer, label) {
  const fullPath = path.join(ROOT, relPath);
  if (!fs.existsSync(fullPath)) {
    if (CHECK_ONLY) {
      drift.push(`${relPath} (missing)`);
      return;
    }
    console.error(`❌ Required web source missing: ${relPath}`);
    process.exit(1);
  }
  const current = fs.readFileSync(fullPath, "utf8");
  if (!pattern.test(current)) {
    console.error(`❌ Expected version anchor (${label}) not found in ${relPath}`);
    process.exit(1);
  }
  const next = current.replace(pattern, replacer);
  syncTextFile(relPath, next);
}

syncRegexFile(
  "src/web/app.js",
  /^const APP_VERSION = "v[^"]+";$/m,
  `const APP_VERSION = "v${VERSION}";`,
  "APP_VERSION"
);

syncRegexFile(
  "src/web/index.html",
  /(<span id="aboutVersion">)v[^<]+(<\/span>)/,
  `$1v${VERSION}$2`,
  "aboutVersion"
);

if (CHECK_ONLY) {
  if (drift.length > 0) {
    console.error("❌ Plugin manifest / web version / asset drift detected. Run `npm run sync:manifests`:");
    for (const file of drift) console.error(`   - ${file}`);
    process.exit(1);
  }
  console.log(`✅ All plugin manifests, web versions & assets are synced to v${VERSION} (${LICENSE}).`);
} else {
  console.log(`✅ Synced plugin manifests, web versions & assets to v${VERSION} (${LICENSE}).`);
}
