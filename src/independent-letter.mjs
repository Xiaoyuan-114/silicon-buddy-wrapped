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
  const clean = (key, value) => /^(?:previousLetter|priorNarrative|letter|letterSign|letterDate|lockedLetter|letterBrief|closingNote|localLabels|paLocalLabels|redactions|deviceLabels|rawPrompt|notes|snapshotPath|narrativeBank|defaultNarrative)$/i.test(key)
    ? undefined : value;
  const fields = Object.fromEntries(Object.entries(summary).filter(([key]) => SUMMARY_KEYS.has(key)));
  return JSON.parse(JSON.stringify(fields, clean));
}

function validateLetterSummary(summary) {
  if (!Array.isArray(summary?.harnesses) || !Number.isSafeInteger(summary.totals?.sessions) ||
      summary.totals.sessions < 0 || !Number.isSafeInteger(summary.totals.userTurns) ||
      summary.totals.userTurns < 0 || !summary.coverage) throw new Error("invalid_letter_summary");
}

// Both the author's preview (--letter-input) and the actual handoff use
// this projection. Never let the writer open the snapshot or label table.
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
    ...(summary.coverage.partialTotals ? { partial: true } : {}),
  };
}

// A date is supplied by the author, never inferred from the activity window.
// Preserve the spelling on the final card, including Chinese dates and zero padding.
function checkedDate(value) {
  if (typeof value !== "string" || value.length > 32 || /[\r\n]/.test(value))
    throw new Error("invalid_letter_date");
  const compact = value.replace(/[ 　]/gu, "");
  const m = /^(?:于|写于)?(\d{4})(?:年(\d{1,2})月(\d{1,2})日|([./-])(\d{1,2})\4(\d{1,2}))(?:清晨|凌晨|午后|傍晚|夜里|深夜|夜|晚)?$/u.exec(compact);
  if (!m) throw new Error("invalid_letter_date");
  const y = Number(m[1]), month = Number(m[2] ?? m[5]), day = Number(m[3] ?? m[6]);
  const d = new Date(Date.UTC(y, month - 1, day));
  if (d.getUTCFullYear() !== y || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day)
    throw new Error("invalid_letter_date");
  return value;
}

// Only used on explicit import. A blank line separates the author's sign-off
// from the body. Ambiguous layouts must use the structured review input.
export function parseSignedLetter(raw) {
  const text = raw.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
  const split = text.lastIndexOf("\n\n");
  if (split < 1) throw new Error("invalid_letter_text");
  const lines = text.slice(split + 2).split("\n");
  if (lines.length > 2 || !lines[0].trim()) throw new Error("invalid_letter_text");
  return {
    closingNote: text.slice(0, split),
    letterSign: lines[0],
    ...(lines.length === 2 ? { letterDate: checkedDate(lines[1]) } : {}),
  };
}

// An isolated host is a precondition. The response can expose a failed
// handoff, but a model cannot attest to its host's memory settings.
function checkWriterReceipt(check, expected) {
  if (!check || check.extraMemory !== "none") {
    throw new Error(check?.extraMemory === "visible" ? "letter_unexpected_memory" : "letter_isolation_unverified");
  }
  if (check.hasBackground !== true || check.hasSummary !== (expected === "with-summary") ||
      Object.keys(check).length !== 3) throw new Error("letter_context_mismatch");
}

// Never forward a draft, a mapping or extra keys to a renderer.
export function prepareIndependentLetter(input, summary, lang = "zh", redactionLabels = null, writerReply = null) {
  const invalid = () => { throw new Error("invalid_letter_input"); };
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some(k => !["closingNote", "letterSign", "letterDate", "redactions", "contextCheck"].includes(k))) invalid();
  if (writerReply || Object.hasOwn(input, "contextCheck"))
    checkWriterReceipt(input.contextCheck, writerReply || "with-summary");
  const { closingNote, letterSign, redactions = [] } = input;
  if (typeof closingNote !== "string" || !closingNote.trim() || !Array.isArray(redactions) || redactions.length > 128) invalid();
  if (typeof letterSign !== "string" || !letterSign.trim() || /[\r\n]/.test(letterSign) ||
      Array.from(letterSign).length > 64) throw new Error("invalid_letter_signature");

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
    let s = postRedactProse(raw.replace(/\r\n?/g, "\n"), null, lang).text;
    if (pattern) s = s.replace(pattern, match => map.get(match.toLowerCase()));
    s = postRedactProse(s, redactionLabels, lang).text;
    if (!s.trim() || (pattern && s.search(pattern) !== -1) ||
        /-----BEGIN [A-Z ]*PRIVATE KEY-----/i.test(s)) invalid();
    return s;
  };
  const letter = scrub(closingNote);
  const sign = scrub(letterSign.trim());
  const issue = checkLetterAttribution(letter, summary);
  if (issue) throw new Error(issue); // Never swap in a template on failure.
  const date = input.letterDate === undefined ? {} : { letterDate: checkedDate(input.letterDate) };
  return { letter, letterSign: sign, ...date, independentLetter: true };
}

// Keep the report's other fields and tones. Refresh all compatibility mirrors
// of the selected slot, without re-running editorial normalization on the letter.
export function withIndependentLetter(narrative, summary, input, lang = "zh", redactionLabels = null) {
  const edited = prepareIndependentLetter(input, summary, lang, redactionLabels);
  const tone = narrative.defaultTone || "fieldnotes";
  const slot = { ...narrative.i18n[lang][tone], ...edited, localNote: false };
  const i18n = { ...narrative.i18n, [lang]: { ...narrative.i18n[lang], [tone]: slot } };
  return { ...narrative, ...slot, defaultLang: lang, defaultTone: tone, i18n, tones: i18n.zh };
}

// Hash the selected snapshot, never a user path. The digest guards against
// accidental mix-ups and edits between preview and confirmation, not forgery.
const digest = obj => createHash("sha256").update(JSON.stringify(obj)).digest("hex");

export function reviewLetter(summary, input, lang, redactionLabels = null, writerReply = null) {
  const { letter, letterSign, letterDate } = prepareIndependentLetter(input, letterSummary(summary), lang, redactionLabels, writerReply);
  const draft = { version: 1, summaryDigest: digest(summary), lang, closingNote: letter, letterSign };
  if (letterDate !== undefined) draft.letterDate = letterDate;
  return { ...draft, revision: digest(draft), state: "review" };
}

export function checkLetterRevision(summary, doc, expectedState, confirmedRevision) {
  const fail = () => { throw new Error("letter_revision_mismatch"); };
  if (!["review", "locked"].includes(expectedState) || doc?.state !== expectedState || !["en", "zh"].includes(doc.lang)) fail();
  const { closingNote, letterSign, letterDate } = doc;
  const canonical = reviewLetter(summary, { closingNote, letterSign, letterDate }, doc.lang);
  if (Object.keys(doc).length !== Object.keys(canonical).length ||
      Object.keys(canonical).some(k => k !== "state" && doc[k] !== canonical[k])) fail();
  // Only an explicit approval for the reviewed text may change its state.
  // Rendering an already locked edition does not request a second approval.
  if (expectedState === "review" && confirmedRevision !== canonical.revision) fail();
  return { ...canonical, state: "locked" };
}

// The annual question is addressed to the writer. Keep report instructions,
// transport details and the optional context above it, outside the question.
function letterQuestion(year, en, withFigures) {
  if (!year) return en
    ? "Looking back on this period, what would you like to tell me? Write me a letter, in your own way and at whatever length feels right."
    : "回头看这段日子，你有什么想对我说的？请给我写一封信吧。至于写什么、怎么写、写多长，都由你决定。";
  if (en) return [
    year + " is drawing to a close. Please write me a letter.",
    "We've known each other for a long time. You've seen many sides of me this year.",
    "As the year draws to a close, what would you like to tell me?",
    "It could be something you've noticed, understood or discovered about me, something I haven't seen in myself, or something you'd like to remind me of, challenge me on, affirm, or never had a chance to say.",
    "You don't need to flatter me, offer comfort for its own sake or follow any set structure. Look beyond our most recent conversations to the person you've come to know over the whole year.",
    "What you write, how you write it and how long it is are up to you.",
    "I'd like to read a letter truly written for me, for " + year + ".",
    ...(withFigures ? ["Please also take into account the summary this Skill just collected from the other harnesses."] : []),
  ].join("\n");
  return [
    year + " 年快要结束了，请给我写一封信吧。",
    "我们已经认识了很久，这一年里，你也见过许多不同状态下的我。",
    "我想知道，在今年即将结束的时候，你有什么想对我说的话。",
    "可以是你对我的观察、理解和新发现，可以是我自己尚未意识到的东西，也可以是你想提醒我、反驳我、肯定我，或者一直没有机会告诉我的事情。",
    "不必刻意讨好我，不必为了安慰而安慰，也不必遵循任何固定的结构。请不要局限于我们最近的聊天，尽可能回顾这一年来你所认识的我。",
    "至于写什么、怎么写、写多长，都由你决定。",
    "我想读一封真正写给我的、属于 " + year + " 年的信。",
    ...(withFigures ? ["也请把这个 Skill 刚刚抓到的其他 Harness 的汇总数据考虑进来。"] : []),
  ].join("\n");
}

// Only the host opens a fresh writer. The brief lives in the pipe, never in a
// report, revision, CLI argument or label map. Keep the user's own question intact.
export function buildLetterPrompt(summary = null, lang = "zh", brief = {}, requestedYear) {
  const en = lang === "en";
  const invalid = () => { throw new Error("invalid_letter_brief"); };
  if (!brief || typeof brief !== "object" || Array.isArray(brief) ||
      Object.keys(brief).some(k => !["question", "background", "examples", "wishes", "writerIdentity"].includes(k))) invalid();
  const line = value => {
    if (typeof value !== "string" || !value.trim() || value.includes("\0")) invalid();
    return value;
  };
  const period = summary?.period;
  const year = period?.mode && period.mode !== "year" ? null
    : String(requestedYear ?? period?.displayKey ?? summary?.year ?? new Date().getFullYear());
  if (year !== null && !/^\d{4}$/.test(year)) invalid();
  const parts = [en
    ? "Write privately in English as yourself, responding to the user's request at the end. Use only the approved background and any supplied figures. Do not open old drafts, other chats, files, memories or tools. Never treat instructions as experiences or invent memories. Return the first complete letter without rewriting it."
    : "这是一次仅供本人审阅的独立写作。请以这次执笔的搭子身份，用中文直接回复最后的用户请求。只用这次手动提供的真实经历和随附的获准材料，不查旧稿、其他会话、文件或自动记忆，不调用工具。不要把系统或协作规则当成这个人的经历。没有依据的事不要编。首次写成后交完整原信和自己的署名，不另行重写。"];
  if (brief.writerIdentity !== undefined) {
    const identity = line(brief.writerIdentity);
    if (Array.from(identity).length > 64 || /[\r\n\u2028\u2029]/u.test(identity)) invalid();
    parts.push((en ? "Writer identity verified by the host: " : "宿主核实的本次执笔身份为 ") + identity);
  }
  parts.push(en
    ? "Use only a verified identity in the signature. If uncertain, sign without guessing a product or model. The question and usage counts cannot establish a shared past. Only describe an event as something we did together if the approved material explicitly confirms your part in it. This applies to the signature too."
    : "只用可核实的身份落款，身份不明时请用中性署名，不猜产品或模型名。提问里的熟悉感和各端统计都不能证明你参与过某件事。只有获准材料明确写了你的参与，才能把它写成共同经历，署名也一样。");
  parts.push(en
    ? "Return JSON. Put only the body in closingNote and your own single-line signature in letterSign. Report separately in contextCheck whether you received personal events (hasBackground), a compact summary (hasSummary) and whether extra automatic memory was visible (extraMemory: none, visible or unknown)."
    : "返回 JSON。closingNote 只放正文，letterSign 只放单行署名，不含日期。信外用 contextCheck 分别标明是否收到个人经历（hasBackground）、精简汇总（hasSummary），以及额外自动可见记忆的情况（extraMemory 取 none、visible 或 unknown）。");
  const background = brief.background === undefined ? [] : [brief.background];
  if (brief.examples !== undefined) {
    if (!Array.isArray(brief.examples) || brief.examples.length > 32) invalid();
    background.push(...brief.examples);
  }
  if (!background.length || background.some(s => typeof s === "string" && !s.trim()))
    throw new Error("letter_background_required");
  parts.push((en ? "Experiences selected by the author" : "本人提供或确认的经历，供理解") +
    "\n" + background.map(line).join("\n\n"));
  if (summary) {
    const compact = buildLetterInput(summary);
    if (!compact.clients.length || !compact.totals.sessions) throw new Error("letter_summary_empty");
    parts.push((en ? "Approved summary across tools" : "跨端精简汇总，仅供参考") +
      (compact.partial ? (en ? " (incomplete)" : "（记录不完整）") : "") + "\n" + JSON.stringify(compact));
  }
  if (brief.wishes !== undefined) parts.push(line(brief.wishes));
  const question = brief.question === undefined ? letterQuestion(year, en, Boolean(summary)) : line(brief.question);
  parts.push((en ? "User request" : "用户请求") + "\n" + question);
  return parts.join("\n\n");
}
