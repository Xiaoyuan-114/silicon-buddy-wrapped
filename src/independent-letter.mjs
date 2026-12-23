import { createHash } from "node:crypto";
import { postRedactProse, checkLetterAttribution } from "./narrative-engine.mjs";
import { HARNESS_META } from "./schema.mjs";

// A snapshot can carry old letters, cached fallbacks and private sidecars.
// Only the report fields belong in an independent preview. The renderer
// regenerates its fallback copy from these fields.
const SUMMARY_KEYS = new Set([
  "schemaVersion", "year", "period", "generatedAt", "isDemo", "pricingSnapshotDate",
  "coverage", "totals", "tokens", "harnesses", "models", "modelsOther", "rhythm",
  "foreman", "skills", "mood", "projects", "holidays", "seasons", "quirks",
  "notableDays", "eval", "senderDossier", "sbti",
]);

export function letterSummary(summary) {
  validateLetterSummary(summary);
  const clean = (key, value) => /^(?:previousLetter|priorNarrative|letter|letterSign|closingNote|localLabels|paLocalLabels|redactions|deviceLabels|rawPrompt|notes|snapshotPath|narrativeBank|defaultNarrative)$/i.test(key)
    ? undefined : value;
  const fields = Object.fromEntries(Object.entries(summary).filter(([key]) => SUMMARY_KEYS.has(key)));
  return JSON.parse(JSON.stringify(fields, clean));
}

function validateLetterSummary(summary) {
  if (!Array.isArray(summary?.harnesses) || !Number.isSafeInteger(summary.totals?.sessions) ||
      summary.totals.sessions < 0 || !Number.isSafeInteger(summary.totals.userTurns) ||
      summary.totals.userTurns < 0 || !summary.coverage) throw new Error("invalid_letter_summary");
}

// Optional reference only. A statistical leader is not the author of the letter.
export function buildLetterInput(summary) {
  validateLetterSummary(summary);
  const count = v => Number.isSafeInteger(v) && v >= 0 ? v : null;
  const date = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
  const clients = (summary?.harnesses || [])
    .filter(h => typeof h?.id === "string" && Object.hasOwn(HARNESS_META, h.id))
    .map(h => ({ client: HARNESS_META[h.id].name, sessions: count(h.sessions), userTurns: count(h.userTurns), activeDays: count(h.activeDays) }));
  return {
    from: date(summary?.coverage?.firstDate), to: date(summary?.coverage?.lastDate),
    totals: { sessions: count(summary?.totals?.sessions), userTurns: count(summary?.totals?.userTurns), activeDays: count(summary?.coverage?.activeDays) },
    clients,
  };
}

// The writing agent passes only the completed letter, signature and optional
// literal substitutions. Never forward a draft, a mapping or extra keys to a renderer.
export function prepareIndependentLetter(input, summary, lang = "zh", redactionLabels = null) {
  const invalid = () => { throw new Error("invalid_letter_input"); };
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some(k => !["closingNote", "letterSign", "redactions"].includes(k))) invalid();
  const { closingNote, letterSign, redactions = [] } = input;
  if (![closingNote, letterSign].every(s => typeof s === "string" && s.trim()) ||
      /[\r\n]/.test(letterSign) || Array.from(letterSign).length > 64 || !Array.isArray(redactions) || redactions.length > 128) invalid();

  const map = new Map();
  for (const pair of redactions) {
    if (!Array.isArray(pair) || pair.length !== 2 ||
        !pair.every(s => typeof s === "string" && s.trim() && !/[\r\n]/.test(s) && s.length <= 256)) invalid();
    const key = pair[0].trim().toLowerCase();
    if (map.has(key)) invalid();
    map.set(key, pair[1]);
  }
  // Longest literal wins. Callback replacement avoids $& re-inserting a private value.
  const keys = [...map.keys()].sort((a, b) => b.length - a.length);
  const alternatives = keys.map(key => {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return /^[a-z0-9._-]+$/.test(key) ? "(?<![a-z0-9])" + escaped + "(?![a-z0-9])" : escaped;
  });
  const pattern = keys.length ? new RegExp(alternatives.join("|"), "gi") : null;
  const scrub = raw => {
    let s = postRedactProse(raw.trim().replace(/\r\n?/g, "\n"), null, lang).text;
    if (pattern) s = s.replace(pattern, match => map.get(match.toLowerCase()));
    s = postRedactProse(s, redactionLabels, lang).text;
    if (!s.trim() || (pattern && s.search(pattern) !== -1) ||
        /-----BEGIN [A-Z ]*PRIVATE KEY-----/i.test(s)) invalid();
    return s;
  };
  const letter = scrub(closingNote);
  const sign = scrub(letterSign);
  const issue = checkLetterAttribution(letter, summary);
  if (issue) throw new Error(issue); // Never swap in a template on failure.
  return { letter, letterSign: sign, independentLetter: true };
}

// Keep the report's other fields and tones. Refresh all compatibility mirrors
// of the selected slot, without re-running editorial normalization on the letter.
export function withIndependentLetter(narrative, summary, input, lang = "zh", redactionLabels = null) {
  const edited = prepareIndependentLetter(input, summary, lang, redactionLabels);
  const tone = narrative.defaultTone || "fieldnotes";
  const slot = { ...narrative.i18n[lang][tone], ...edited };
  const i18n = { ...narrative.i18n, [lang]: { ...narrative.i18n[lang], [tone]: slot } };
  return { ...narrative, ...slot, defaultLang: lang, defaultTone: tone, i18n, tones: i18n.zh };
}

// Hash the selected snapshot, never a user path. The digest guards against
// accidental mix-ups and edits between preview and confirmation, not forgery.
const digest = obj => createHash("sha256").update(JSON.stringify(obj)).digest("hex");

export function reviewLetter(summary, input, lang, redactionLabels = null) {
  const { letter, letterSign } = prepareIndependentLetter(input, letterSummary(summary), lang, redactionLabels);
  const draft = { version: 1, summaryDigest: digest(summary), lang, closingNote: letter, letterSign };
  return { ...draft, revision: digest(draft), state: "review" };
}

export function checkLetterRevision(summary, doc, expectedState) {
  const fail = () => { throw new Error("letter_revision_mismatch"); };
  if (doc?.state !== expectedState || !["en", "zh"].includes(doc.lang)) fail();
  const { closingNote, letterSign } = doc;
  const canonical = reviewLetter(summary, { closingNote, letterSign }, doc.lang);
  if (Object.keys(doc).length !== Object.keys(canonical).length ||
      Object.keys(canonical).some(k => k !== "state" && doc[k] !== canonical[k])) fail();
  return { ...canonical, state: "locked" };
}

// Only the host opens a writer session. No SDK, shell, or network side effects.
export function buildLetterPrompt(summary = null, lang = "zh") {
  const prompt = lang === "en"
    ? "Write a personal year-end or period letter in English, in your own voice and under your real identity. Use only the supplied figures and approved examples. No tools, past conversations, files or automatic memories. Never invent experiences, speak for the leading client or claim combined totals as yours. Let the letter breathe. Skip rankings, clichés and empty praise. Return only JSON with closingNote (body only) and letterSign (your signature), both strings."
    : "请用中文，以你自己的身份，给一起合作的人写一封年终或指定期间的信。只用本次给出的数字和获准事例，不读文件、不调用工具、不用旧对话或自动记忆。材料不足就少写，别虚构经历，别冒充榜首或把跨工具合计当作自己的经历。用自己的话自然分段，不列榜单，不说套话，不空泛吹捧。只返回 JSON，closingNote 放正文，letterSign 放真实署名，两项都是字符串。";
  return summary ? prompt + "\n" + JSON.stringify(buildLetterInput(summary)) : prompt;
}
