import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildDefaultNarrative } from "./aggregate.mjs";
import { buildCheckupPreview } from "./checkup-preview.mjs";
import { buildNarrativeBank, computeNarrativeInsights, lintAndNormalizeNarrative, redactWarnings } from "./narrative-engine.mjs";
import { computeSbti, SBTI_VERSION } from "./sbti.mjs";
import { TOOL_EVIDENCE_VERSION } from "./tool-evidence.mjs";
import { letterSummary, withIndependentLetter } from "./independent-letter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.join(__dirname, "web");

/**
 * Strip local ES module import/export syntax so all web modules can be
 * concatenated into ONE classic IIFE <script> inside a single portable HTML file.
 * Works cleanly under `file://` in Chrome/Safari with ZERO CORS errors.
 */
export function stripEsmModuleSyntax(source) {
  return source
    // Multi-line or single-line relative imports (./ or ../ or ../../):
    .replace(/^\s*import\s+[\s\S]*?from\s+["'](?:\.\.?\/)+[^"']+["']\s*;?\s*$/gm, "")
    // Side-effect relative imports: import "./..."; or import "../...";
    .replace(/^\s*import\s+["'](?:\.\.?\/)+[^"']+["']\s*;?\s*$/gm, "")
    // Named re-exports: export { ... };
    .replace(/^\s*export\s*\{[\s\S]*?\}\s*;?\s*$/gm, "")
    // Leading export / export default keywords
    .replace(/^\s*export\s+default\s+/gm, "")
    .replace(/^\s*export\s+(?=(?:async\s+)?(?:function|const|let|var|class)\b)/gm, "");
}

export function safeInlineJson(obj) {
  return JSON.stringify(obj)
    .replace(/<\/script/gi, "<\\/script")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function hydrateSummaryForRender(snapshot) {
  if (!snapshot || typeof snapshot !== "object") return snapshot;
  // Do not copy stale narrative mirrors or label sidecars from old snapshots.
  // The labels option is the only way to include a separate local label table.
  const summary = { ...snapshot };
  for (const key of ["defaultNarrative", "narrativeBank", "letter", "closingNote", "letterSign", "letterDate", "letterBrief", "lockedLetter", "narrative",
    "demoLetters", "priorNarrative", "previousLetter", "localLabels", "paLocalLabels", "redactions", "notes", "labelsDigest", "runId"]) delete summary[key];
  if (summary.coverage?.warnings) {
    summary.coverage = { ...summary.coverage, warnings: redactWarnings(summary.coverage.warnings) };
  }
  const fm = summary.foreman || {}, sk = summary.skills || {};
  if (fm.toolEvidenceVersion !== TOOL_EVIDENCE_VERSION || sk.evidenceVersion !== TOOL_EVIDENCE_VERSION ||
      !Array.isArray(fm.externalTools) || !Array.isArray(sk.topSkills)) {
    // A cached mixed list is not evidence of either category. Keep client totals.
    const issue = fm.toolEvidenceIssue === "merge" ? "merge" : "legacy";
    summary.foreman = {
      totalToolCalls: fm.totalToolCalls, maxConsecutiveTools: fm.maxConsecutiveTools,
      maxConsecutiveHarness: fm.maxConsecutiveHarness, toolEvidenceVersion: null, toolEvidenceIssue: issue,
      topTools: [], externalTools: [], externalToolCount: null, externalToolCalls: null,
    };
    summary.skills = {
      evidenceVersion: null, installedCount: issue === "merge" ? sk.installedCount ?? null : null,
      installedWithCall: null, usedCount: null, totalInvocations: null, topSkills: [],
    };
  }
  const insights = (Array.isArray(summary.insights) && summary.insights.length ? summary.insights : computeNarrativeInsights(summary))
    .filter(ins => summary.isDemo || ins.id !== "skills_installed_vs_used");
  const narrativeBank = buildNarrativeBank(summary, insights);
  const sbti = summary.sbti && summary.sbti.version === SBTI_VERSION && summary.sbti.code ? summary.sbti : computeSbti(summary);
  const withSignals = { ...summary, insights, narrativeBank, sbti };
  // Never use a previous run's fallback prose as a trusted template.
  return { ...withSignals, defaultNarrative: buildDefaultNarrative(withSignals) };
}

function sanitizeCheckupPreview(ck, hydratedSummary) {
  if (!ck) return null;
  if (!hydratedSummary.isDemo && ck.zeroUseSkills != null) {
    // Old previews also wrote the inferred idle count into the department text.
    return buildCheckupPreview({ summary: hydratedSummary, skipDiskProbe: true, ruleCounts: ck.ruleBudget });
  }
  if (typeof ck === "object" && ck.isPreview === true && Array.isArray(ck.departments)) {
    return {
      version: ck.version || "preview-1",
      isPreview: true,
      overallStatus: ck.overallStatus || "unknown",
      watchCount: Number(ck.watchCount || 0),
      coverage: ck.coverage && typeof ck.coverage === "object" ? ck.coverage : {},
      departments: ck.departments,
      ruleBudget: ck.ruleBudget && typeof ck.ruleBudget === "object" ? ck.ruleBudget : { scanned: 0, over200: 0, maxLines: 0 },
      zeroUseSkills: hydratedSummary.isDemo ? Number(ck.zeroUseSkills || 0) : null,
    };
  }
  return buildCheckupPreview({ summary: hydratedSummary, skipDiskProbe: true });
}

/**
 * Hydrates and sanitizes the inline payload shared by portable HTML reports and static demo builds.
 */
export function buildPortablePayload({
  summary,
  narrative,
  independentLetter = null,
  letterLang = "zh",
  letterLocked = false,
  localLabels = null,
  redactionLabels = localLabels,
  paSummary = null,
  paLocalLabels = null,
  checkup = null,
  defaultShowEval = false,
  defaultOwner = "",
}) {
  const isolated = independentLetter !== null;
  if (isolated && (localLabels || paLocalLabels || paSummary || defaultOwner || checkup)) {
    throw new Error("letter_requires_isolated_input");
  }
  const hydratedSummary = hydrateSummaryForRender(isolated ? letterSummary(summary) : summary);
  // Never hydrate public stationery into a personal report or a reviewed manuscript.
  const demo = narrative?.source === "demo-agent-crafted";
  if (demo && !hydratedSummary.isDemo) narrative = null;
  let effectiveNarrative = narrative
    ? lintAndNormalizeNarrative(narrative, hydratedSummary, { localLabels: redactionLabels, skipLetter: isolated }).narrative
    : hydratedSummary.defaultNarrative;
  if (demo && !isolated && narrative?.demoLetters) effectiveNarrative.demoLetters = narrative.demoLetters;
  if (demo && isolated) effectiveNarrative.authorModel = "";
  if (isolated) {
    effectiveNarrative = withIndependentLetter(effectiveNarrative, hydratedSummary, independentLetter, letterLang, redactionLabels);
    if (letterLocked && (effectiveNarrative.letter !== independentLetter.closingNote ||
        effectiveNarrative.letterSign !== independentLetter.letterSign ||
        effectiveNarrative.letterDate !== independentLetter.letterDate)) throw new Error("letter_revision_mismatch");
    if (letterLocked) effectiveNarrative.lockedLetter = {
      letter: effectiveNarrative.letter, letterSign: effectiveNarrative.letterSign,
      letterDate: effectiveNarrative.letterDate,
      independentLetter: true, originalLang: letterLang,
    };
  }
  const hydratedPaSummary = paSummary ? hydrateSummaryForRender(paSummary) : null;
  const cleanOwner = Array.from(String(defaultOwner || "").replace(/[\r\n\t]+/g, " ").trim()).slice(0, 20).join("");
  const safeCheckup = sanitizeCheckupPreview(checkup, hydratedSummary);

  return {
    summary: hydratedSummary,
    narrative: effectiveNarrative,
    ...(localLabels && Object.keys(localLabels).length ? { localLabels } : {}),
    ...(hydratedPaSummary ? { paSummary: hydratedPaSummary } : {}),
    ...(paLocalLabels && Object.keys(paLocalLabels).length ? { paLocalLabels } : {}),
    ...(safeCheckup ? { checkup: safeCheckup } : {}),
    ...(defaultShowEval ? { defaultShowEval: true } : {}),
    ...(cleanOwner ? { defaultOwner: cleanOwner } : {}),
  };
}

/**
 * Builds a completely self-contained, double-click-openable offline HTML report.
 * Includes inline CSS, inline JS (icons + export + video + checkup preview + app), and inline data payload.
 */
export function buildPortableHtml(opts) {
  const payload = buildPortablePayload(opts);

  let html = fs.readFileSync(path.join(WEB_DIR, "index.html"), "utf8");
  const css = fs.readFileSync(path.join(WEB_DIR, "styles.css"), "utf8");

  const corePreAppOrder = [
    "icons.js",
    "sbti-mascot-data.js",
    "sbti-mascots.js",
    "sbti-catalog.js",
    "export.js",
    "themes-art.js",
    "video-audio-data.js",
    "video.js",
    "checkup-preview.js",
  ];
  const chunks = [];
  for (const file of corePreAppOrder) {
    if (file === "video-audio-data.js") {
      const splitAudioFiles = fs
        .readdirSync(WEB_DIR, { withFileTypes: true })
        .filter((e) => e.isFile() && /^video-audio-.+\.js$/.test(e.name) && e.name !== "video-audio-data.js")
        .map((e) => e.name)
        .sort();
      for (const audioFile of splitAudioFiles) {
        const audioFull = path.join(WEB_DIR, audioFile);
        const audioRaw = fs.readFileSync(audioFull, "utf8");
        chunks.push(`/* ===== ${audioFile} ===== */\n${stripEsmModuleSyntax(audioRaw)}`);
      }
    }
    const full = path.join(WEB_DIR, file);
    if (!fs.existsSync(full)) continue;
    const raw = fs.readFileSync(full, "utf8");
    chunks.push(`/* ===== ${file} ===== */\n${stripEsmModuleSyntax(raw)}`);
  }
  const appFull = path.join(WEB_DIR, "app.js");
  if (fs.existsSync(appFull)) {
    chunks.push(`/* ===== app.js ===== */\n${stripEsmModuleSyntax(fs.readFileSync(appFull, "utf8"))}`);
  }

  const inlineScript = `<script>
window.__WRAPPED_DATA__ = ${safeInlineJson(payload)};
(function () {
"use strict";
${chunks.join("\n\n")}
})();
</script>`;

  html = html.replace(
    /<link\s+rel=["']stylesheet["']\s+href=["']\/styles\.css["']\s*\/?>/i,
    () => `<style>\n${css}\n</style>`
  );
  html = html.replace(
    /<script\s+type=["']module["']\s+src=["']\/app\.js["']\s*><\/script>/i,
    () => inlineScript
  );

  return html;
}
