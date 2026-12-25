/**
 * 硅基搭子年终总结 / Agent Wrapped · Zero-dependency Canvas 2D renderer + shared view model (v6).
 *
 * - DOM cards (app.js), 3:4 PNG cards (1080×1440), 9:16 summary posters (1080×1920),
 *   and 9:16 story videos (video.js) share ONE view model + SKIN_SPECS + layout reference (540×720).
 * - 9-card narrative arc: Persona → SBTI → Receipt → Agents → Models → Projects → Tools & Skills → Milestones → Letter.
 * - Full zh / en cultural localization, 3 voices (fieldnotes / telemetry / deadpan),
 *   and 5 built-in art-direction skins (receipt / ink / acid / risograph / guofeng).
 * - Zero external fonts / images / CDNs.
 *
 * Bundling note: src/bundle-html.mjs concatenates icons.js → sbti-mascots.js → sbti-catalog.js →
 * export.js → themes-art.js → video-audio-data.js → video.js → checkup-preview.js → app.js into ONE IIFE.
 * Every top-level identifier here must remain unique across those files.
 */

import { BRAND_COLORS, drawIcon, resolveAgentIconId, resolveHarnessIconId, resolveToolIconId } from "./icons.js";
import { sbtiDrawGlyph, sbtiDrawMascot, sbtiGetMascotPal, sbtiRingChars } from "./sbti-mascots.js";
import { buildSbtiViewModel } from "./sbti-catalog.js";

export const CARD_W = 540;
export const CARD_H = 720;
const POSTER_H = 960;

export const CARD_IDS = ["cover", "sbti", "receipt", "arena", "models", "projects", "toolkit", "milestones", "letter"];
export const XHS_PACK_IDS = ["cover", "receipt", "sbti", "letter"];
export const TONE_KEYS = ["fieldnotes", "telemetry", "deadpan"];
export const SKIN_IDS = ["receipt", "ink", "acid", "risograph", "guofeng"];

const EXP_LEGACY_TONE_MAP = {
  deadpan: "deadpan",
  roast: "deadpan",
  unhinged: "deadpan",
  fieldnotes: "fieldnotes",
  warm: "fieldnotes",
  telemetry: "telemetry",
  flex: "telemetry",
};

export function normalizeToneKey(tone) {
  const k = String(tone || "").trim().toLowerCase();
  return EXP_LEGACY_TONE_MAP[k] || "fieldnotes";
}

/**
 * Clean 9-card breathing narrative arc across all visual skins:
 * Persona → SBTI → Receipt → Agents → Models → Projects → Tools & Skills → Milestones → Letter.
 */
export const SKIN_DECKS = {
  receipt: [...CARD_IDS],
  ink: [...CARD_IDS],
  acid: [...CARD_IDS],
  risograph: [...CARD_IDS],
  guofeng: [...CARD_IDS],
};

export function getSkinDeck(theme = "receipt", showEval = false, pageCount = 1) {
  const base = [...(SKIN_DECKS[theme] || CARD_IDS)];
  if (showEval === true && !base.includes("eval")) {
    const letterIdx = base.indexOf("letter");
    if (letterIdx >= 0) base.splice(letterIdx, 0, "eval");
    else base.push("eval");
  }
  if (pageCount === 0) return base.filter(id => id !== "letter");
  const count = pageCount === true ? 2 : Number.isSafeInteger(pageCount) ? pageCount : 1;
  for (let page = 2; page <= count; page++) base.push("letter" + page);
  return base;
}

export function getExportPackIds(theme = "receipt", showEval = false, options = {}) {
  const deck = getSkinDeck(theme, showEval, options.hideLetter ? 0 : 1);
  const picked = XHS_PACK_IDS.filter((id) => deck.includes(id));
  for (const id of deck) {
    if (picked.length >= 4) break;
    if (!picked.includes(id)) picked.push(id);
  }
  return picked.slice(0, 4);
}

export const SANS = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
export const SERIF = '"Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", "SimSun", serif';
export const NUM = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", "Segoe UI", Arial, "PingFang SC", "Microsoft YaHei", sans-serif';
export const MONO = '"SF Mono", ui-monospace, Menlo, Consolas, "Liberation Mono", "PingFang SC", "Microsoft YaHei", monospace';

export const ACID_DISPLAY = '"Arial Black", "SF Pro Display", "Helvetica Neue", Impact, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
export const ACID_BODY = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
export const ACID_NUM = '"Arial Black", "SF Pro Display", "Helvetica Neue", Arial, "PingFang SC", sans-serif';

export const RISO_SERIF = 'Georgia, "Iowan Old Style", "Palatino Linotype", "Book Antiqua", "Songti SC", "STSong", "Noto Serif CJK SC", serif';
export const RISO_NUM = 'Georgia, "Times New Roman", "Songti SC", serif';

export const GUOFENG_DISPLAY = '"Songti SC", "STSong", "Kaiti SC", "SimSun", Georgia, serif';
export const GUOFENG_BODY = '"Kaiti SC", "STKaiti", "Songti SC", "FangSong", Georgia, serif';
export const GUOFENG_NUM = 'Georgia, "Times New Roman", "Songti SC", serif';

export const SKIN_LABELS = {
  zh: {
    receipt: "热敏小票",
    ink: "深夜终端",
    acid: "酸性海报",
    risograph: "孔版印画",
    guofeng: "红墙奏折",
  },
  en: {
    receipt: "Receipt",
    ink: "Midnight CLI",
    acid: "Acid Poster",
    risograph: "Riso Zine",
    guofeng: "Palace Red",
  },
};

export const PALETTES = {
  receipt: {
    id: "receipt",
    desk: "#E3DACA",
    paper: "#FBF6EA",
    paperSub: "#F2EADA",
    polaroid: "#FFFDF6",
    photo: "#EFE6D3",
    ink: "#24201A",
    inkSec: "#5F574A",
    inkMuted: "#958B7A",
    rule: "rgba(36, 32, 26, 0.26)",
    hair: "rgba(36, 32, 26, 0.13)",
    accent: "#C23B22",
    accentSoft: "rgba(194, 59, 34, 0.09)",
    accent2: "#2D6A4F",
    accent2Soft: "rgba(45, 106, 79, 0.09)",
    tapeA: "rgba(194, 59, 34, 0.18)",
    tapeB: "rgba(45, 106, 79, 0.18)",
    track: "rgba(36, 32, 26, 0.07)",
    dayBar: "#D2C7B2",
    onAccent: "#FBF6EA",
    stripeB: "#24201A",
    cellShadow: "rgba(60, 42, 18, 0.16)",
    shadowColor: "rgba(60, 42, 18, 0.20)",
    noise: [70, 52, 30],
    noiseAlpha: 0.11,
    edge: "serrated",
    serrated: true,
    isDark: false,
  },
  ink: {
    id: "ink",
    desk: "#0A0C0F",
    paper: "#111418",
    paperSub: "#191E25",
    polaroid: "#1E242C",
    photo: "#0D1014",
    chromeBar: "#1B2028",
    ink: "#E6EDF3",
    inkSec: "#9DA7B3",
    inkMuted: "#768390",
    rule: "rgba(230, 237, 243, 0.22)",
    hair: "rgba(230, 237, 243, 0.11)",
    accent: "#FFB454",
    accentSoft: "rgba(255, 180, 84, 0.13)",
    accent2: "#3FB950",
    accent2Soft: "rgba(63, 185, 80, 0.13)",
    tapeA: "rgba(255, 180, 84, 0.24)",
    tapeB: "rgba(63, 185, 80, 0.24)",
    track: "rgba(230, 237, 243, 0.09)",
    dayBar: "#2B333E",
    onAccent: "#111418",
    stripeB: "#0A0C0F",
    cellShadow: "rgba(0, 0, 0, 0.55)",
    shadowColor: "rgba(0, 0, 0, 0.64)",
    noise: [210, 228, 245],
    noiseAlpha: 0.04,
    edge: "ink",
    noErode: true,
    serrated: false,
    isDark: true,
  },
  acid: {
    id: "acid",
    desk: "#090710",
    paper: "#110D1D",
    paperSub: "#1A142B",
    polaroid: "#211936",
    photo: "#0C0914",
    ink: "#F5F2FF",
    inkSec: "#B8B0CC",
    inkMuted: "#8A80A6",
    rule: "rgba(200, 255, 46, 0.34)",
    hair: "rgba(245, 242, 255, 0.14)",
    accent: "#C8FF2E",
    accentSoft: "rgba(200, 255, 46, 0.12)",
    accent2: "#FF3D9A",
    accent2Soft: "rgba(255, 61, 154, 0.13)",
    tapeA: "rgba(200, 255, 46, 0.26)",
    tapeB: "rgba(255, 61, 154, 0.26)",
    track: "rgba(245, 242, 255, 0.08)",
    dayBar: "#332952",
    onAccent: "#110D1D",
    stripeB: "#1A142B",
    cellShadow: "rgba(0, 0, 0, 0.58)",
    noise: [200, 255, 46],
    noiseAlpha: 0.04,
    edge: "sharp",
    noErode: true,
    serrated: false,
    isDark: true,
  },
  risograph: {
    id: "risograph",
    desk: "#EFE5D4",
    paper: "#FDF6EA",
    paperSub: "#F4EBD9",
    polaroid: "#FFFDF8",
    photo: "#F0E6D2",
    ink: "#162038",
    inkSec: "#42506B",
    inkMuted: "#64728C",
    rule: "rgba(26, 69, 229, 0.26)",
    hair: "rgba(22, 32, 56, 0.12)",
    accent: "#1A45E5",
    accentSoft: "rgba(26, 69, 229, 0.09)",
    accent2: "#D93829",
    accent2Soft: "rgba(217, 56, 41, 0.09)",
    tapeA: "rgba(255, 83, 61, 0.24)",
    tapeB: "rgba(26, 69, 229, 0.18)",
    track: "rgba(26, 69, 229, 0.08)",
    dayBar: "#C5CEE0",
    onAccent: "#FDF6EA",
    stripeB: "#162038",
    cellShadow: "rgba(22, 32, 56, 0.14)",
    shadowColor: "rgba(22, 32, 56, 0.16)",
    risoShift: "#FF533D",
    noise: [26, 69, 229],
    noiseAlpha: 0.09,
    edge: "riso",
    serrated: false,
    isDark: false,
  },
  guofeng: {
    id: "guofeng",
    desk: "#7A2A21",
    paper: "#F4EAD3",
    paperSub: "#ECDDBA",
    polaroid: "#F8F0DC",
    photo: "#E7D8B6",
    ink: "#1F1A17",
    inkSec: "#4B4037",
    inkMuted: "#6E6253",
    rule: "rgba(31, 26, 23, 0.30)",
    hair: "rgba(31, 26, 23, 0.13)",
    accent: "#A8321F",
    accentSoft: "rgba(168, 50, 31, 0.09)",
    accent2: "#1E4F6E",
    accent2Soft: "rgba(30, 79, 110, 0.09)",
    tapeA: "rgba(168, 50, 31, 0.18)",
    tapeB: "rgba(30, 79, 110, 0.18)",
    track: "rgba(30, 79, 110, 0.10)",
    dayBar: "#D3C3A0",
    onAccent: "#F4EAD3",
    stripeB: "#1F1A17",
    cellShadow: "rgba(70, 30, 18, 0.16)",
    shadowColor: "rgba(30, 6, 2, 0.45)",
    shadowBlur: 38,
    shadowOffsetY: 18,
    gold: "#C9A15A",
    goldDeep: "#8A6215",
    malachite: "#2F6B5B",
    deskInk: "#F4EAD3",
    deskInkSec: "rgba(244, 234, 211, 0.84)",
    deskInkMuted: "rgba(244, 234, 211, 0.62)",
    deskAccent: "#E2B85A",
    noise: [110, 70, 40],
    noiseAlpha: 0.10,
    edge: "guofeng",
    serrated: false,
    isDark: false,
  },
};

export const DEFAULT_SKIN_UI = {
  boxR: 6,
  boxRSm: 5,
  boxRXs: 4,
  boxRLg: 8,
  iconBoxR: 8,
  iconBoxRSm: 7,
  iconBoxRLg: 10,
  pillR: 10,
  badgeR: 13,
  totR: 3,
  totInnerRule: true,
  dashedRule: true,
  strokeW: 1,
  strokeWPanel: 1.2,
  strokeWAccent: 1.2,
  trioRuleW: 0.75,
  trioVInset: 12,
  trioDoubleTopRule: false,
  accentRule: false,
  ruleBorder: false,
  boldWeight: 800,
  labelWeight: 700,
  metaItalic: false,
  uppercaseEn: false,
  yearSpacing: -4,
  posterYearSpacing: -3.5,
  wideYearSpacing: -2.5,
  ownerFont: null,
  ownerWeight: 700,
  footFont: null,
  storeBrandFont: null,
  rowKeyFontZh: null,
  codeFont: null,
  codeItalic: false,
  tickerBgAccent: false,
  arenaSegStroke: false,
  letterAvatarSquare: false,
  letterAvatarR: 6,
  letterDoubleRule: true,
  letterQuoteMark: "curly",
  subItalicEn: false,
  videoProgressAccent: false,
  videoTitleZh: "我的硅基搭子总结",
  videoTagEn: "#SiliconBuddy",
  videoSubFontBody: false,
  videoToastR: null,
  sbtiBandInsetX: 0,
  sbtiBandFramed: false,
  sbtiBandBorderW: 1.5,
  sbtiBandKickerAlpha: 0.84,
  sbtiTrackR: null,
  sbtiTrackAlpha: 0.6,
  sbtiFillR: 6.5,
  sbtiKnobStroke: null,
  sbtiPlateAlpha: 0.52,
  sbtiRingAlpha: 0.68,
  sbtiRingColor: null,
  sbtiFramedGlyph: false,
  sbtiPillR: 10,
  sbtiIssR: 4,
  sbtiLinR: 6,
  sbtiHasGhostCode: false,
};

export const SKIN_SPECS = {
  receipt: {
    id: "receipt",
    palette: PALETTES.receipt,
    fonts: { display: SERIF, secTitle: SERIF, body: SANS, quote: SERIF, num: NUM, meta: MONO },
    numItalic: false,
    secTitleWeight: 900,
    subItalic: false,
    chrome: "receipt",
    coverVariant: "receipt",
    sealStyle: "round",
    barStyle: "solid",
    cardRadius: 0,
    ui: { ...DEFAULT_SKIN_UI },
    kickerMap: null,
  },
  ink: {
    id: "ink",
    palette: PALETTES.ink,
    fonts: { display: MONO, secTitle: MONO, body: MONO, quote: MONO, num: MONO, meta: MONO },
    numItalic: false,
    secTitleWeight: 800,
    subItalic: false,
    chrome: "terminal",
    coverVariant: "terminal",
    sealStyle: "terminal",
    barStyle: "segmented",
    cardRadius: 8,
    ui: {
      ...DEFAULT_SKIN_UI,
      badgeR: 3,
      ownerFont: MONO,
      letterAvatarSquare: true,
      letterAvatarR: 6,
      letterQuoteMark: "slash",
      videoToastR: 6,
      sbtiBandFramed: true,
      sbtiRingColor: "#3FB950",
    },
    kickerMap: {
      cover: "whoami --period {year}",
      sbti: "sbti --verdict",
      receipt: "du -sh tokens",
      arena: "ls ./agents",
      models: "top --models",
      videoDuo: "top --agent --model",
      projects: "git log --top-repos",
      toolkit: "which tools && ls ~/.skills",
      skills: "ls ~/.skills",
      eval: "agent-doctor --eval",
      milestones: "git log --dates",
      letter: "cat memo.txt",
      letter2: "cat memo_p2.txt",
      ALL: "./wrapped --all --period {year}",
    },
  },
  acid: {
    id: "acid",
    palette: PALETTES.acid,
    fonts: { display: ACID_DISPLAY, secTitle: ACID_DISPLAY, body: ACID_BODY, quote: ACID_BODY, num: ACID_NUM, meta: MONO },
    numItalic: true,
    secTitleWeight: 900,
    subItalic: false,
    chrome: "acid-banner",
    coverVariant: "brutalist",
    sealStyle: "sticker",
    barStyle: "brutalist",
    cardRadius: 0,
    ui: {
      ...DEFAULT_SKIN_UI,
      boxR: 0,
      boxRSm: 0,
      boxRXs: 0,
      boxRLg: 0,
      iconBoxR: 0,
      iconBoxRSm: 0,
      iconBoxRLg: 0,
      pillR: 0,
      badgeR: 0,
      totR: 0,
      totInnerRule: false,
      dashedRule: false,
      strokeW: 1.5,
      strokeWPanel: 1.5,
      strokeWAccent: 2,
      trioRuleW: 1.6,
      trioVInset: 8,
      accentRule: true,
      ruleBorder: true,
      boldWeight: 900,
      labelWeight: 900,
      uppercaseEn: true,
      ownerFont: ACID_DISPLAY,
      ownerWeight: 900,
      codeFont: ACID_NUM,
      codeItalic: true,
      tickerBgAccent: true,
      arenaSegStroke: true,
      letterAvatarSquare: true,
      letterAvatarR: 0,
      letterDoubleRule: false,
      videoProgressAccent: true,
      videoTagEn: "#SILICONBUDDY",
      videoSubFontBody: true,
      videoToastR: 0,
      sbtiBandKickerAlpha: 0.88,
      sbtiTrackR: 2,
      sbtiTrackAlpha: 0.72,
      sbtiFillR: 1,
      sbtiKnobStroke: "#FF3D9A",
      sbtiRingAlpha: 0.56,
      sbtiRingColor: "#C8FF2E",
      sbtiPillR: 0,
      sbtiIssR: 0,
      sbtiLinR: 0,
      sbtiHasGhostCode: true,
    },
    kickerMap: {
      zh: {
        cover: { no: "ISSUE", kicker: "年度切片" },
        sbti: { no: "ISSUE", kicker: "搭子眼里的你" },
        receipt: { no: "ISSUE", kicker: "算力账单" },
        arena: { no: "ISSUE", kicker: "主力搭子" },
        models: { no: "ISSUE", kicker: "模型封神榜" },
        videoDuo: { no: "FEATURE", kicker: "搭子 & 模型" },
        projects: { no: "ISSUE", kicker: "核心项目榜" },
        toolkit: { no: "ISSUE", kicker: "工具技能榜" },
        skills: { no: "ISSUE", kicker: "技能武器" },
        eval: { no: "DIAG", kicker: "Agent 体检" },
        milestones: { no: "ISSUE", kicker: "特殊的日子" },
        letter: { no: "ISSUE", kicker: "岁末回信" },
        letter2: { no: "ISSUE", kicker: "岁末回信 · 续" },
        ALL: { no: "SPECIAL", kicker: "年度总览" },
      },
      en: {
        cover: { no: "ISSUE", kicker: "SNAPSHOT" },
        sbti: { no: "ISSUE", kicker: "AS SEEN BY YOUR AI" },
        receipt: { no: "ISSUE", kicker: "COMPUTE BILL" },
        arena: { no: "ISSUE", kicker: "AGENT STACK" },
        models: { no: "ISSUE", kicker: "MODEL PANTHEON" },
        videoDuo: { no: "FEATURE", kicker: "AGENT & MODEL" },
        projects: { no: "ISSUE", kicker: "PROJECT ROLL CALL" },
        toolkit: { no: "ISSUE", kicker: "TOOLS & SKILLS" },
        skills: { no: "ISSUE", kicker: "TOP SKILLS" },
        eval: { no: "DIAG", kicker: "AGENT CHECKUP" },
        milestones: { no: "ISSUE", kicker: "NOTABLE DAYS" },
        letter: { no: "ISSUE", kicker: "EOY DISPATCH" },
        letter2: { no: "ISSUE", kicker: "EOY DISPATCH · P2" },
        ALL: { no: "SPECIAL", kicker: "FULL SUMMARY" },
      },
    },
  },
  risograph: {
    id: "risograph",
    palette: PALETTES.risograph,
    fonts: { display: RISO_SERIF, secTitle: RISO_SERIF, body: RISO_SERIF, quote: RISO_SERIF, num: RISO_NUM, meta: RISO_SERIF },
    numItalic: false,
    secTitleWeight: 800,
    subItalic: true,
    chrome: "riso-zine",
    coverVariant: "zine",
    sealStyle: "riso",
    barStyle: "riso",
    cardRadius: 4,
    ui: {
      ...DEFAULT_SKIN_UI,
      metaItalic: true,
      videoProgressAccent: true,
      videoSubFontBody: true,
      sbtiBandFramed: true,
      sbtiBandKickerAlpha: 0.88,
      sbtiPlateAlpha: 0.72,
      sbtiRingAlpha: 0.56,
      sbtiHasGhostCode: true,
    },
    kickerMap: {
      zh: {
        cover: { no: "FIG. 01", kicker: "年度切片图录" },
        sbti: { no: "EDITION 02", kicker: "搭子眼里的你" },
        receipt: { no: "PLATE 03", kicker: "算力标本" },
        arena: { no: "INDEX 04", kicker: "搭子名录" },
        models: { no: "CATALOG 05", kicker: "模型封神榜" },
        videoDuo: { no: "FOCUS", kicker: "搭子与模型" },
        projects: { no: "STUDIO 06", kicker: "核心项目榜" },
        toolkit: { no: "ARCHIVE 07", kicker: "工具技能榜" },
        skills: { no: "ARCHIVE 07", kicker: "技能馆藏" },
        eval: { no: "AUDIT", kicker: "Agent 体检" },
        milestones: { no: "CHRONO 08", kicker: "特殊的日子" },
        letter: { no: "FOLIO 09", kicker: "刊末手札" },
        letter2: { no: "FOLIO 10", kicker: "刊末手札 · 续" },
        ALL: { no: "MONOGRAPH", kicker: "年度独立图录" },
      },
      en: {
        cover: { no: "FIG. 01", kicker: "Annual Snapshot" },
        sbti: { no: "EDITION 02", kicker: "As Seen by Your AI" },
        receipt: { no: "PLATE 03", kicker: "Compute Specimen" },
        arena: { no: "INDEX 04", kicker: "Agent Roster" },
        models: { no: "CATALOG 05", kicker: "Model Pantheon" },
        videoDuo: { no: "FOCUS", kicker: "Top Agent & Model" },
        projects: { no: "STUDIO 06", kicker: "Project Roll Call" },
        toolkit: { no: "ARCHIVE 07", kicker: "Tools & Skills" },
        skills: { no: "ARCHIVE 07", kicker: "Skill Archive" },
        eval: { no: "AUDIT", kicker: "Agent Checkup" },
        milestones: { no: "CHRONO 08", kicker: "Notable Days" },
        letter: { no: "FOLIO 09", kicker: "Closing Letter" },
        letter2: { no: "FOLIO 10", kicker: "Closing Letter · II" },
        ALL: { no: "MONOGRAPH", kicker: "Annual Zine" },
      },
    },
  },
  guofeng: {
    id: "guofeng",
    palette: PALETTES.guofeng,
    fonts: { display: GUOFENG_DISPLAY, secTitle: GUOFENG_DISPLAY, body: GUOFENG_BODY, quote: GUOFENG_BODY, num: GUOFENG_NUM, meta: GUOFENG_DISPLAY },
    numItalic: false,
    secTitleWeight: 900,
    subItalic: false,
    chrome: "guofeng",
    coverVariant: "guofeng",
    sealStyle: "cinnabar-square",
    barStyle: "palace",
    cardRadius: 2,
    ui: {
      ...DEFAULT_SKIN_UI,
      boxR: 2,
      boxRSm: 2,
      boxRLg: 2,
      badgeR: 3,
      yearSpacing: -1,
      posterYearSpacing: -1,
      wideYearSpacing: -1,
      ownerFont: GUOFENG_DISPLAY,
      footFont: GUOFENG_DISPLAY,
      storeBrandFont: GUOFENG_DISPLAY,
      rowKeyFontZh: GUOFENG_BODY,
      trioDoubleTopRule: true,
      letterQuoteMark: "corner",
      subItalicEn: true,
      videoProgressAccent: true,
      videoTitleZh: "硅基搭子 · 红墙奏折",
      videoSubFontBody: true,
      videoToastR: 6,
      sbtiBandInsetX: 22,
      sbtiBandFramed: true,
      sbtiBandBorderW: 1.2,
      sbtiPlateAlpha: 0.72,
      sbtiRingAlpha: 0.56,
      sbtiFramedGlyph: true,
      sbtiKnobStroke: "#C9A15A",
      sbtiPillR: 2,
      sbtiLinR: 2,
    },
    kickerMap: {
      zh: {
        cover: "人物志",
        sbti: "御批品鉴",
        receipt: "户部钱粮簿",
        arena: "群英谱",
        models: "天工神机榜",
        videoDuo: "群英神机录",
        projects: "工部营建录",
        toolkit: "百工秘籍志",
        skills: "百工秘籍志",
        eval: "考功体检",
        milestones: "寅夜记事历",
        letter: "尺素手札",
        letter2: "尺素手札 · 续",
        ALL: "总卷 · 岁末全览",
      },
      en: {
        cover: "SNAPSHOT",
        sbti: "AS SEEN BY YOUR AI",
        receipt: "TREASURY LEDGER",
        arena: "COMPANIONS",
        models: "MODEL PANTHEON",
        videoDuo: "TOP PAIR",
        projects: "PROJECT ROLL CALL",
        toolkit: "TOOLS & SKILLS",
        skills: "MANUALS",
        eval: "AGENT CHECKUP",
        milestones: "ALMANAC",
        letter: "DISPATCH",
        letter2: "DISPATCH · II",
        ALL: "SCROLL ALL · COMPENDIUM",
      },
    },
  },
};

export const THEME_HOOKS = {};

export function attachThemeRenderers(renderers) {
  if (renderers && typeof renderers === "object") {
    Object.assign(THEME_HOOKS, renderers);
  }
}

export function getThemeHooks(themeOrPal) {
  const key = typeof themeOrPal === "string" ? themeOrPal : themeOrPal?.id || "receipt";
  return THEME_HOOKS[key] || null;
}

export function getSkinSpec(themeOrPal) {
  const key = typeof themeOrPal === "string" ? themeOrPal : themeOrPal?.id || "receipt";
  return SKIN_SPECS[key] || SKIN_SPECS.receipt;
}

/* ------------------------------------------------------------------ */
/* Formatting & shared helpers (used by app.js / video.js as well)    */
/* ------------------------------------------------------------------ */

export const SKIN_MODEL_PALETTES = {
  receipt: { slots: ["#C23B22", "#24201A", "#2D6A4F", "#B4691E", "#3D5A80"], other: "#B8AD96" },
  ink: { slots: ["#FFB454", "#3FB950", "#58A6FF", "#BC8CFF", "#F778BA"], other: "#566373" },
  acid: { slots: ["#C8FF2E", "#FF3D9A", "#7C5CFF", "#00E5FF", "#FF8A2B"], other: "#524870" },
  risograph: { slots: ["#1A45E5", "#D93829", "#1E7A56", "#E08A1E", "#8C3F8F"], other: "#AEB7C9" },
  guofeng: { slots: ["#A8321F", "#1E4F6E", "#B8862D", "#5B4B7A", "#3D6B5E"], other: "#B8A88A" },
};

export function fmtCompact(n) {
  const num = Number(n || 0);
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 10_000) return `${(num / 1_000).toFixed(1)}K`;
  return Math.round(num).toLocaleString("en-US");
}

export function fmtBarCompact(n) {
  const num = Number(n || 0);
  if (num <= 0) return "0";
  if (num >= 999_500_000) {
    const b = num / 1_000_000_000;
    return `${b >= 9.95 ? Math.round(b) : b.toFixed(1)}B`;
  }
  if (num >= 999_500) {
    const m = num / 1_000_000;
    return `${m >= 99.95 ? Math.round(m) : m.toFixed(1)}M`;
  }
  if (num >= 1_000) {
    const k = num / 1_000;
    return `${k >= 9.95 ? Math.round(k) : k.toFixed(1)}K`;
  }
  return String(Math.round(num));
}

/**
 * Computes exact stacked bar segment heights strictly within total bar height `totalH <= plotH`,
 * preventing short-month inflation and peak-bar top overlap while preserving tiny-sliver visibility.
 */
export function layoutStackedSegments(segments, plotH) {
  if (!Array.isArray(segments) || segments.length === 0 || !(plotH > 0)) {
    return { totalH: 0, items: [] };
  }
  const ratios = segments.map((s) => Math.max(0, Number(s?.ratio) || 0));
  const sumRatio = ratios.reduce((acc, r) => acc + r, 0);
  if (sumRatio <= 0) return { totalH: 0, items: [] };

  const totalH = Math.min(plotH, Math.max(2.5, sumRatio * plotH));
  const heights = ratios.map((r) => (r / sumRatio) * totalH);

  const floor = totalH >= segments.length * 2.4 ? 1.5 : 0;
  if (floor > 0) {
    let deficit = 0;
    let surplus = 0;
    for (const h of heights) {
      if (h < floor) deficit += floor - h;
      else if (h > floor) surplus += h - floor;
    }
    if (deficit > 0 && surplus > deficit) {
      for (let i = 0; i < heights.length; i++) {
        if (heights[i] < floor) heights[i] = floor;
        else if (heights[i] > floor) heights[i] -= ((heights[i] - floor) / surplus) * deficit;
      }
    }
  }

  let acc = 0;
  const items = [];
  for (let i = 0; i < segments.length; i++) {
    const h = heights[i];
    const prevH = i > 0 ? heights[i - 1] : 0;
    items.push({
      seg: segments[i],
      bottomOffset: acc,
      h,
      drawSep: i > 0 && prevH >= 2.4 && h >= 2.0,
    });
    acc += h;
  }
  return { totalH, items };
}

export function fmtInt(n) {
  return Math.round(Number(n || 0)).toLocaleString("en-US");
}

export function fmtPlural(n, singular, plural = `${singular}s`) {
  const num = Math.round(Number(n || 0));
  return `${fmtInt(num)} ${num === 1 ? singular : plural}`;
}

export function getCostGrade(usd, lang = "zh") {
  if (lang === "en") {
    if (usd >= 5000) return "S+ Volume";
    if (usd >= 1500) return "S-Tier Volume";
    if (usd >= 500) return "A-Tier Volume";
    if (usd >= 100) return "B-Tier Volume";
    return "Light Usage";
  }
  if (usd >= 5000) return "S+ 超重度用量";
  if (usd >= 1500) return "S 级重度算力";
  if (usd >= 500) return "A 级高频主力";
  if (usd >= 100) return "B 级日常协作";
  return "轻度使用";
}

/** HTML escaping shared by every DOM template (app.js). */
export function escHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function fmtHour(h) {
  return `${String(h).padStart(2, "0")}:00`;
}

const MONTH_SHORT_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function fmtMonthDay(d, lang = "zh") {
  const m = String(d || "").match(/^\d{4}-(\d{2})-(\d{2})/);
  if (!m) return "";
  const mo = Number(m[1]);
  const dy = Number(m[2]);
  if (lang === "en") return `${MONTH_SHORT_EN[Math.max(0, Math.min(11, mo - 1))]} ${dy}`;
  return `${mo} 月 ${dy} 日`;
}

/**
 * First sentence of a paragraph, clipped to `max` chars.
 * Supports both CJK punctuation and English periods WITHOUT mis-cutting decimals (e.g. 3.4M, $4,740.3).
 */
export function firstSentenceOf(str, max = 40) {
  const s = String(str || "").trim();
  if (!s) return "";
  const re = /[。！？!?；;]+|\.(?=["'”’)]*(?:\s|$))/g;
  let out = s;
  let m;
  while ((m = re.exec(s))) {
    const endIdx = m.index + m[0].length;
    const before = s.slice(0, m.index);
    if (m[0] === "." && /(?:^|\s)(?:No|vs|Mr|Ms|Dr|St|etc|e\.g|i\.e|P\.S|U\.S)$/i.test(before)) {
      continue;
    }
    let fullEnd = endIdx;
    while (fullEnd < s.length && /["'”’)]/.test(s[fullEnd])) fullEnd += 1;
    out = s.slice(0, fullEnd).trim();
    break;
  }
  const chars = Array.from(out);
  if (chars.length > max) out = `${chars.slice(0, max - 1).join("").trimEnd()}…`;
  return out;
}

/**
 * Classifies Card 01 cover titles for single-statement editorial typography.
 * Visual weight counts CJK/fullwidth chars as 1.0 and Latin/digits/spaces as 0.52.
 */
export function getCoverTitleMeta(title = "", subtitle = "", isEn = false) {
  const s = String(title || "").trim();
  let cjkChars = 0;
  let latinChars = 0;
  let weight = 0;
  for (const ch of Array.from(s)) {
    if (/[\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/.test(ch)) {
      cjkChars += 1;
      weight += 1;
    } else {
      latinChars += 1;
      weight += 0.52;
    }
  }
  const hasSubtitle = Boolean(String(subtitle || "").trim());
  const isLongHeadline = cjkChars >= 12 || latinChars >= 32 || weight >= 12;
  const isStatement = !hasSubtitle && isLongHeadline;
  const isLongStatement = isStatement && (isEn ? weight >= 31 : weight >= 21);
  return {
    cjkChars,
    latinChars,
    weight: +weight.toFixed(1),
    hasSubtitle,
    isStatement,
    isLongStatement,
  };
}

const pad = (n, len) => String(Math.max(0, Math.round(Number(n) || 0))).padStart(len, "0").slice(-len);
const fmtDate = (d) => String(d || "").replace(/-/g, ".");

export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStr(s) {
  let h = 2166136261;
  for (const c of String(s)) {
    h ^= c.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic barcode geometry, shared by the DOM (inline SVG) and Canvas. */
export function barcodeBars(seed, count = 44) {
  const rnd = mulberry32(hashStr(seed));
  const bars = [];
  let x = 0;
  const push = (w, isBar) => {
    if (isBar) bars.push({ x, w });
    x += w;
  };
  push(1, true); push(1, false); push(1, true); push(1, false);
  for (let i = 0; i < count; i++) {
    push(1 + Math.floor(rnd() * 3.4), true);
    push(1 + Math.floor(rnd() * 2.6), false);
  }
  push(1, true); push(1, false); push(1, true);
  return { bars, total: x };
}

/** Deterministic ink/stone erosion speckles shared by DOM SVG square seal and Canvas erodeInk(). */
export function erodeDots(seed, radius, count) {
  const rnd = mulberry32(hashStr(seed));
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * radius;
    out.push({
      x: +(Math.cos(a) * d).toFixed(2),
      y: +(Math.sin(a) * d).toFixed(2),
      r: +(0.35 + rnd() * 0.85).toFixed(2),
    });
  }
  return out;
}

/** Two rhythm peaks (main + secondary at least 6h away) for the 24h skyline. */
export function findPeaks(hourCounts = []) {
  if (!hourCounts.some(n => n > 0)) return [];
  let p1 = 0;
  hourCounts.forEach((c, h) => { if (c > hourCounts[p1]) p1 = h; });
  let p2 = -1;
  hourCounts.forEach((c, h) => {
    const dist = Math.min(Math.abs(h - p1), 24 - Math.abs(h - p1));
    if (dist >= 6 && c >= hourCounts[p1] * 0.45 && (p2 < 0 || c > hourCounts[p2])) p2 = h;
  });
  return p2 >= 0 ? [p1, p2] : [p1];
}

/**
 * Split a stamp word into ≤2 seal lines:
 * 1) Explicit `\n` line breaks first (e.g. "YOLO\nMODE", "SKILL\nHOARDER", "NO DAYS\nOFF").
 * 2) Latin multi-word / long strings split cleanly at word boundaries or midpoint.
 * 3) CJK stamps split 4 → 2+2, 5 → 3+2, 6 → 3+3.
 */
export function splitSealText(word) {
  const raw = String(word || "").trim();
  if (!raw) return ["★"];
  if (raw.includes("\n")) {
    const explicit = raw
      .split(/\r?\n/)
      .map((s) => s.trim().slice(0, 10))
      .filter(Boolean)
      .slice(0, 2);
    if (explicit.length) return explicit;
  }
  const isLatin = /^[\x20-\x7E]+$/.test(raw) && /[A-Za-z]/.test(raw);
  if (isLatin) {
    const up = raw.toUpperCase().replace(/\s+/g, " ");
    if (up.includes(" ")) {
      const parts = up.split(" ");
      if (parts.length === 2) return [parts[0].slice(0, 10), parts[1].slice(0, 10)];
      const mid = Math.ceil(parts.length / 2);
      return [parts.slice(0, mid).join(" ").slice(0, 10), parts.slice(mid).join(" ").slice(0, 10)];
    }
    if (up.length <= 5) return [up];
    const half = Math.ceil(up.length / 2);
    return [up.slice(0, half), up.slice(half, 12)];
  }
  const chars = Array.from(raw.replace(/\s+/g, "")).slice(0, 6);
  if (chars.length <= 3) return [chars.join("") || "★"];
  const half = Math.ceil(chars.length / 2);
  return [chars.slice(0, half).join(""), chars.slice(half).join("")];
}

export function isLatinSeal(lines = []) {
  return lines.some((l) => /[A-Za-z]/.test(l)) && lines.every((l) => /^[\x20-\x7E★]+$/.test(l));
}

/** Font size used inside a square seal — accounts for narrower Latin advance width vs full-width CJK. */
export function sealFontSize(lines, size) {
  const n = Math.max(1, lines.length);
  const effCols = Math.max(
    1,
    ...lines.map((l) => {
      const s = String(l || "");
      return /^[\x20-\x7E]+$/.test(s) ? Math.max(1.8, s.length * 0.72) : Array.from(s).length;
    })
  );
  return Math.min(((size - 16) / n) * 0.92, (size - 13) / effCols);
}

/** Curved top-arc label + center keyword typography for Card 01 round seal (shared by DOM SVG & Canvas). */
export const SEAL_LABEL = Array.from("年度关键词");
export const SEAL_START = -56;
export const SEAL_STEP = 28;
const SEAL_LABEL_EN = Array.from("YOUR WORD");

export function getSealArcSpec(lang = "zh") {
  if (lang === "en") {
    return { chars: SEAL_LABEL_EN, start: -56, step: 14, y: -30.5, size: 8.8 };
  }
  return { chars: SEAL_LABEL, start: SEAL_START, step: SEAL_STEP, y: -29, size: 12 };
}

export function getSealWordSpec(word, lang = "zh") {
  const s = String(word || "");
  const chars = Array.from(s);
  const latin = lang === "en" || (/^[\x20-\x7E]+$/.test(s) && /[A-Za-z]/.test(s));
  if (!latin && chars.length <= 2) {
    return { size: 28, y: 12, spacing: 1, isLatin: false };
  }
  const n = chars.length;
  if (n <= 2) return { size: 25, y: 10, spacing: 1, isLatin: latin };
  if (n === 3) return { size: 21, y: 9, spacing: 0.9, isLatin: latin };
  if (n === 4) return { size: 17.5, y: 8, spacing: 0.7, isLatin: latin };
  if (n === 5) return { size: 15, y: 7, spacing: 0.5, isLatin: latin };
  if (n === 6) return { size: 12.8, y: 6.5, spacing: 0.35, isLatin: latin };
  return { size: 11, y: 6, spacing: 0.2, isLatin: latin };
}

/** Postmark cancellation waves (24-unit grid, drawn left of a circle centred at 0,0). */
export const POSTMARK_WAVES = "M-98 -9q8 -5 16 0t16 0t16 0t16 0M-98 0q8 -5 16 0t16 0t16 0t16 0M-98 9q8 -5 16 0t16 0t16 0t16 0";

/* ---------------- Safe-to-Share: money & temper redaction in narrative copy ---------------- */

const MONEY_SYMBOL_RE = /(?:US\$|USD\s?|RMB\s?|CNY\s?|[$¥￥])\s?\d[\d,]*(?:\.\d+)?(?:\s?[万千亿](?:元|美元)?|[kKmMwW](?![A-Za-z]))?/g;
const MONEY_UNIT_RE = /\d[\d,]*(?:\.\d+)?\s?[万千亿]?\s?(美元|美金|元|块钱|人民币)/g;
const MOOD_WORDS_ZH =
  "礼貌|致谢|谢谢|感谢|夸夸|夸|好评|肯定|认可|拍桌|暴躁|较真|返工|打回重改|打回|重改|重来|再改改|修改要求|客气|验收通过|严格返工把关|严苛返工验收|严苛验收|正向确认|正向反馈";
const MOOD_NUM_BEFORE_ZH_RE = new RegExp(`\\d[\\d,]*(?:\\+)?\\s*次(?=\\s*(?:的)?\\s*(?:认真的)?\\s*["“「]?(?:${MOOD_WORDS_ZH}))`, "g");
const MOOD_NUM_BARE_ZH_RE = /\d[\d,]*(?:\+)?(?=\s*(?:肯定|返工)\b)/g;
const MOOD_NUM_AFTER_ZH_RE = new RegExp(`((?:喊重来|${MOOD_WORDS_ZH})(?:了)?\\s*)\\d[\\d,]*(?:\\+)?\\s*次`, "g");

const MOOD_NUM_BEFORE_EN_RE =
  /\b\d[\d,]*(?:\+)?(?=\s+["'“”‘’]?(?:LGTMs?|reverts?|revisions?|revise|try\s+agains?|thank[\s-]yous?|thanks|pushbacks?|table\s+flips?|compliments?|sign-offs?|strict\s+review\s+gates?|nope,\s*redo\s+it)\b)/gi;
const MOOD_NUM_AFTER_EN_RE =
  /(\b(?:said\s+thank\s+you|said\s+thanks|thank\s+you|thanks|try\s+again|redo\s+it)["'“”‘’]?\s+)\d[\d,]*(?:\+)?(?=\s*times\b)/gi;

export function redactMoneyText(text) {
  return String(text ?? "")
    .replace(MONEY_SYMBOL_RE, (m) => (/^\s*(US\$|USD|\$)/.test(m) ? "$***" : "¥***"))
    .replace(MONEY_UNIT_RE, (_m, unit) => `***${unit}`);
}

export function redactMoodText(text) {
  return String(text ?? "")
    .replace(MOOD_NUM_BEFORE_ZH_RE, "*** 次")
    .replace(MOOD_NUM_BARE_ZH_RE, "***")
    .replace(MOOD_NUM_AFTER_ZH_RE, (_m, lead) => `${lead}*** 次`)
    .replace(MOOD_NUM_BEFORE_EN_RE, "***")
    .replace(MOOD_NUM_AFTER_EN_RE, (_m, lead) => `${lead}***`);
}

export function redactNarrative(narrative = {}, options = {}) {
  if (!options.hideCost && !options.hideMood) return narrative;
  const r = (s) => {
    let v = String(s ?? "");
    if (options.hideCost) v = redactMoneyText(v);
    if (options.hideMood) v = redactMoodText(v);
    return v;
  };
  const out = { ...narrative };
  for (const k of ["personaTitle", "personaSubtitle", "yearKeywordExplain", "roastSummary", "letter", "letterSign"]) {
    if (typeof out[k] === "string") out[k] = r(out[k]);
  }
  out.cardCaptions = {};
  if (Array.isArray(narrative.highlights)) out.highlights = narrative.highlights.map(r);
  if (Array.isArray(narrative.seasonNotes)) out.seasonNotes = narrative.seasonNotes.map(r);
  return out;
}

/* ---------------- 4 Tones × 2 Languages ---------------- */

/* ---------------- 3 Canonical Tones × 2 Languages (with legacy key mapping) ---------------- */

export const TONE_I18N = {
  zh: {
    fieldnotes: "搭子手记",
    telemetry: "年度实录",
    deadpan: "冷面吐槽",
  },
  en: {
    fieldnotes: "Field Notes",
    telemetry: "Activity Log",
    deadpan: "Deadpan",
  },
};

export const TONE_LABELS = TONE_I18N.zh;

export function getToneLabel(tone, lang = "zh") {
  const dict = lang === "en" ? TONE_I18N.en : TONE_I18N.zh;
  const norm = normalizeToneKey(tone);
  return dict[norm] || dict.fieldnotes;
}

export function getToneOptions(narrative, summary = {}) {
  const eff = narrative || summary.defaultNarrative || {};
  const def = normalizeToneKey(eff.defaultTone);
  return { fieldnotes: true, telemetry: true, deadpan: true, defaultTone: def };
}

const META_NARRATIVE_KEYS = new Set(["i18n", "tones", "cardCaptions", "source", "authorModel", "defaultLang", "defaultTone"]);

function mergeNarratives(fallback = {}, primary = {}) {
  const out = { ...fallback };
  const pri = primary || {};
  if (pri.letter && !pri.localNote) delete out.localNote;
  const hasPriTitle = Boolean(String(pri.personaTitle || pri.title || "").trim());
  const priSub =
    typeof pri.personaSubtitle === "string"
      ? pri.personaSubtitle.trim()
      : typeof pri.subtitle === "string"
        ? pri.subtitle.trim()
        : null;
  for (const [k, v] of Object.entries(pri)) {
    if (META_NARRATIVE_KEYS.has(k)) continue;
    if ((k === "personaSubtitle" || k === "subtitle") && String(v ?? "").trim() === "") {
      out.personaSubtitle = "";
      continue;
    }
    if (v == null || v === "" || (Array.isArray(v) && !v.length)) continue;
    out[k] = v;
  }
  if (hasPriTitle && !pri.personaTitle && typeof pri.title === "string") {
    out.personaTitle = pri.title.trim();
  }
  if (hasPriTitle && !priSub) {
    out.personaSubtitle = "";
  } else if (priSub && !pri.personaSubtitle) {
    out.personaSubtitle = priSub;
  }
  out.cardCaptions = {};
  return out;
}

function pickToneSlotFromBucket(bucket, canonicalTone) {
  if (!bucket || typeof bucket !== "object") return null;
  if (bucket[canonicalTone] && typeof bucket[canonicalTone] === "object") return bucket[canonicalTone];
  if (canonicalTone === "deadpan") {
    return bucket.roast || bucket.unhinged || null;
  }
  if (canonicalTone === "fieldnotes") {
    return bucket.warm || null;
  }
  if (canonicalTone === "telemetry") {
    return bucket.flex || null;
  }
  return null;
}

function isPlainNarrativeObj(v) {
  return Boolean(v && typeof v === "object" && !Array.isArray(v));
}

function hasDirectToneSlots(obj) {
  if (!isPlainNarrativeObj(obj)) return false;
  return Boolean(
    isPlainNarrativeObj(obj.fieldnotes) ||
    isPlainNarrativeObj(obj.telemetry) ||
    isPlainNarrativeObj(obj.deadpan) ||
    isPlainNarrativeObj(obj.warm) ||
    isPlainNarrativeObj(obj.roast) ||
    isPlainNarrativeObj(obj.unhinged) ||
    isPlainNarrativeObj(obj.flex)
  );
}

/**
 * Resolve localized tone copy with legacy key compatibility (`warm->fieldnotes`, `roast/unhinged->deadpan`, `flex->telemetry`):
 *   narrative.i18n?.[lang]?.[tone]
 *   → narrative[lang]?.[tone]
 *   → (lang === defaultLang ? narrative.tones?.[tone] || narrative[tone] || single-slot : null)
 *   → fallbackNarrative.i18n?.[lang]?.[tone]
 *   → fieldnotes fallback
 */
export function resolveNarrative(narrative, fallbackNarrative, lang = "zh", tone = "fieldnotes") {
  // Support legacy 2-arg call resolveNarrative(narrative, toneString)
  if (typeof fallbackNarrative === "string") {
    tone = fallbackNarrative;
    fallbackNarrative = null;
    lang = "zh";
  }
  const langKey = lang === "en" ? "en" : "zh";
  const toneKey = normalizeToneKey(tone);
  const pri = narrative && typeof narrative === "object" ? narrative : {};
  const fb = fallbackNarrative && typeof fallbackNarrative === "object" ? fallbackNarrative : {};

  // 1) Baseline so partial slots never leave undefined fields
  let baseSlot = {};
  if (langKey === "zh" && !fb.i18n && !fb.tones) baseSlot = mergeNarratives(baseSlot, fb);
  const fbZhBase = langKey === "zh" ? (pickToneSlotFromBucket(fb.tones, "fieldnotes") || pickToneSlotFromBucket(fb.tones, "deadpan")) : null;
  if (fbZhBase) baseSlot = mergeNarratives(baseSlot, fbZhBase);
  const fbI18nBase = pickToneSlotFromBucket(fb.i18n?.[langKey], "fieldnotes") || pickToneSlotFromBucket(fb.i18n?.[langKey], "deadpan");
  if (fbI18nBase) baseSlot = mergeNarratives(baseSlot, fbI18nBase);

  // 2) Fallback narrative for target (lang, tone)
  let fbSlot = baseSlot;
  const fbZhTone = langKey === "zh" ? pickToneSlotFromBucket(fb.tones, toneKey) : null;
  if (fbZhTone) fbSlot = mergeNarratives(fbSlot, fbZhTone);
  const fbI18nTone = pickToneSlotFromBucket(fb.i18n?.[langKey], toneKey);
  if (fbI18nTone) fbSlot = mergeNarratives(fbSlot, fbI18nTone);

  // 3) Primary narrative for target (lang, tone) — aligned with narrative-engine.mjs
  const priDefaultLang = pri.defaultLang === "en" ? "en" : "zh";
  const priDefaultTone = normalizeToneKey(pri.defaultTone);
  const priHasTopLang = isPlainNarrativeObj(pri.zh) || isPlainNarrativeObj(pri.en);
  const priHasDirectTones = hasDirectToneSlots(pri);
  let priSlot = null;
  const priI18nTone = pickToneSlotFromBucket(pri.i18n?.[langKey], toneKey);
  if (priI18nTone) {
    priSlot = priI18nTone;
  } else if (isPlainNarrativeObj(pri[langKey])) {
    priSlot = pickToneSlotFromBucket(pri[langKey], toneKey);
  } else if (langKey === priDefaultLang) {
    const priTonesSlot = pickToneSlotFromBucket(pri.tones, toneKey);
    if (priTonesSlot) {
      priSlot = priTonesSlot;
    } else if (priHasDirectTones) {
      priSlot = pickToneSlotFromBucket(pri, toneKey);
    } else if (toneKey === priDefaultTone && !pri.i18n && !pri.tones && !priHasTopLang) {
      priSlot = pri;
    }
  }

  const selected = priSlot ? mergeNarratives(fbSlot, priSlot) : fbSlot;
  return pri.lockedLetter ? { ...selected, ...pri.lockedLetter } : selected;
}

/* ---------------- Fallback derivations for older summary.json payloads ---------------- */

function expPeriodPhrase(period = {}, lang = "zh") {
  const mode = period?.mode || "year";
  const curYear = String(new Date().getFullYear());
  const yr = String(period?.displayKey || curYear);
  if (lang === "en") {
    if (mode === "all") return "so far";
    if (mode === "days" && period?.days) return `over the last ${period.days} days`;
    if (mode === "range") return "over this period";
    if (/^\d{4}$/.test(yr)) return yr === curYear ? "this year" : `in ${yr}`;
    return "over this period";
  }
  if (mode === "all") return "累计";
  if (mode === "days" && period?.days) return `这 ${period.days} 天`;
  if (mode === "range") return "这段时间";
  if (/^\d{4}$/.test(yr)) return yr === curYear ? "今年" : `${yr} 年`;
  return "这段时间";
}

export function formatProjectAlias(alias, isEn = false) {
  const m = String(alias || "").match(/^Project\s+#([A-Z]|\d+)$/);
  if (!m) return String(alias || "");
  return isEn ? `Project ${m[1]}` : `神秘项目 ${m[1]}`;
}

function expResolveProjectAliasesInText(str, { privacyMode, localLabels, projectNicknames, isEn }) {
  if (typeof str !== "string" || !str.includes("Project #")) return str;
  let out = str.replace(/\bProject\s+#([A-Z]|\d+)\b/g, (_match, code) => {
    const alias = `Project #${code}`;
    const custom = projectNicknames?.[alias];
    if (custom && custom.trim()) return custom.trim();
    if (privacyMode === "personal" && localLabels?.[alias]) return localLabels[alias];
    if (privacyMode === "redact") {
      if (code === "A") return isEn ? "your main repo" : "头号项目";
      return isEn ? "another core repo" : "重点项目";
    }
    return isEn ? `Project ${code}` : `神秘项目 ${code}`;
  });
  if (!isEn && (privacyMode === "redact" || privacyMode === "alias")) {
    out = out
      .replace(/([\u4E00-\u9FFF])\s+(头号项目|重点项目|神秘项目)/g, "$1$2")
      .replace(/(头号项目|重点项目)\s+([\u4E00-\u9FFF])/g, "$1$2");
  }
  return out;
}

function deriveNotableDays(summary = {}, lang = "zh") {
  const isEn = lang === "en";
  const cov = summary.coverage || {};
  const rh = summary.rhythm || {};
  const hol = summary.holidays || {};
  const out = [];
  if (rh.busiestDay?.date) {
    out.push(
      isEn
        ? { id: "busiest", tag: "Peak Day", date: rh.busiestDay.date, metric: fmtPlural(rh.busiestDay.userTurns, "turn"), detail: `${fmtPlural(rh.busiestDay.sessions || 1, "session")} that day` }
        : { id: "busiest", tag: "火力最猛", date: rh.busiestDay.date, metric: `${fmtInt(rh.busiestDay.userTurns)} 轮`, detail: `这一天开了 ${rh.busiestDay.sessions || 1} 个对话` }
    );
  }
  if ((rh.longestStreakDays || 0) >= 2) {
    const span =
      rh.longestStreakStart && rh.longestStreakEnd
        ? `${rh.longestStreakStart.slice(5).replace("-", ".")} – ${rh.longestStreakEnd.slice(5).replace("-", ".")}`
        : `${yearFromSummary(summary)} STREAK`;
    out.push(
      isEn
        ? { id: "streak", tag: "Longest Streak", date: span, metric: `${fmtInt(rh.longestStreakDays)}d streak`, detail: `A session every day for ${fmtInt(rh.longestStreakDays)} days` }
        : { id: "streak", tag: "最长连续作战", date: span, metric: `连续 ${fmtInt(rh.longestStreakDays)} 天`, detail: `${fmtInt(rh.longestStreakDays)} 天里每天都有对话` }
    );
  }
  if (rh.peakTokenDay?.date && rh.peakTokenDay.billableNewTokens > 0) {
    const tokStr = fmtCompact(rh.peakTokenDay.billableNewTokens);
    const share = rh.peakTokenDay.shareOfPeriodPct ?? rh.peakTokenDay.sharePct ?? 0;
    out.push(
      isEn
        ? { id: "peak_tokens", tag: "Peak Burn", date: rh.peakTokenDay.date, metric: `${tokStr} tok`, detail: share > 0 ? `Highest single-day volume (${share}% of total)` : "Highest single-day token volume" }
        : { id: "peak_tokens", tag: "算力巅峰", date: rh.peakTokenDay.date, metric: tokStr, detail: share > 0 ? `单日消耗词元最多，占当期 ${share}%` : "单日消耗词元最多的一天" }
    );
  } else if (cov.firstDate) {
    out.push(
      isEn
        ? { id: "first", tag: "First Session", date: cov.firstDate, metric: "Day 1", detail: `First session of the period, ${fmtPlural(cov.activeDays, "active day")} in total` }
        : { id: "first", tag: "首次开工", date: cov.firstDate, metric: "Day 1", detail: `周期内第一场对话，之后共活跃 ${fmtInt(cov.activeDays)} 天` }
    );
  }
  if ((hol.weekendDays || 0) > 0) {
    out.push(
      isEn
        ? { id: "weekend", tag: "Weekend Days", date: `${hol.weekendRatioPct || 0}% of active days`, metric: fmtPlural(hol.weekendDays, "day"), detail: `Active on ${fmtPlural(hol.weekendDays, "weekend day")}` }
        : { id: "weekend", tag: "周末时光", date: `占活跃日 ${hol.weekendRatioPct || 0}%`, metric: `${fmtInt(hol.weekendDays)} 天`, detail: `${fmtInt(hol.weekendDays)} 个周末日也开过对话` }
    );
  }
  return out.slice(0, 4);
}

function yearFromSummary(summary) {
  return String(summary?.year || new Date().getFullYear());
}

/* ---------------- View model shared by DOM + Canvas + Video ---------------- */

export const CARD_META = {
  cover: { no: "01", kicker: "SNAPSHOT · 年度切片" },
  sbti: { no: "02", kicker: "SBTI · 搭子眼里的你" },
  receipt: { no: "03", kicker: "RECEIPT · 算力小票" },
  arena: { no: "04", kicker: "AGENTS · 主力搭子" },
  models: { no: "05", kicker: "MODELS · 模型封神榜" },
  videoDuo: { no: "04", kicker: "SPOTLIGHT · 搭子 & 模型" },
  projects: { no: "06", kicker: "PROJECTS · 核心项目榜" },
  toolkit: { no: "07", kicker: "TOOLKIT · 工具技能榜" },
  skills: { no: "07", kicker: "SKILLS · 技能排行" },
  eval: { no: "09", kicker: "EVAL · Agent 体检" },
  milestones: { no: "08", kicker: "MILESTONES · 特殊的日子" },
  letter: { no: "09", kicker: "LETTER · 岁末回信" },
  letter2: { no: "10", kicker: "LETTER · 岁末回信 · 续" },
};

export const CARD_META_EN = {
  cover: { no: "01", kicker: "SNAPSHOT · AT A GLANCE" },
  sbti: { no: "02", kicker: "SBTI · AS SEEN BY YOUR AI" },
  receipt: { no: "03", kicker: "RECEIPT · COMPUTE BILL" },
  arena: { no: "04", kicker: "AGENTS · USAGE RANKING" },
  models: { no: "05", kicker: "MODELS · MOST USED" },
  videoDuo: { no: "04", kicker: "SPOTLIGHT · AGENT & MODEL" },
  projects: { no: "06", kicker: "PROJECTS · ROLL CALL" },
  toolkit: { no: "07", kicker: "TOOLKIT · TOOLS & SKILLS" },
  skills: { no: "07", kicker: "SKILLS · MOST USED" },
  eval: { no: "09", kicker: "EVAL · AGENT CHECKUP" },
  milestones: { no: "08", kicker: "MILESTONES · NOTABLE DAYS" },
  letter: { no: "09", kicker: "MEMO · CLOSING DISPATCH" },
  letter2: { no: "10", kicker: "MEMO · CLOSING DISPATCH · II" },
};

export function getCardMeta(cardId, lang = "zh") {
  const map = lang === "en" ? CARD_META_EN : CARD_META;
  if (cardId === "ALL") {
    return { no: "ALL", kicker: lang === "en" ? "SILICON BUDDY · SUMMARY POSTER" : "SILICON BUDDY · 汇总海报" };
  }
  if (/^letter[0-9]+$/.test(cardId)) return { ...map.letter2, no: pad(Number(cardId.slice(6)) + 8, 2) };
  return map[cardId] || map.cover;
}

/**
 * Resolves skin-specific card header structure & copy for all 5 heterogeneous art movements.
 * Supports dynamic deck numbering (`01/04`, `01/05`, `01/06`, `01/07`, `01/09`) and non-year periods.
 */
export function getSkinHeader(theme = "receipt", cardId = "cover", lang = "zh", year = String(new Date().getFullYear()), deckInfo = null) {
  const spec = getSkinSpec(theme);
  const hooks = getThemeHooks(spec.id);
  const isEn = lang === "en";
  const langKey = isEn ? "en" : "zh";
  const base = getCardMeta(cardId, langKey);
  const yr = String(year || new Date().getFullYear());
  const isCalendarYear = /^\d{4}$/.test(yr);
  const deck = deckInfo?.deck || getSkinDeck(spec.id, false);
  const ownerName = String(deckInfo?.ownerName || "").trim();
  const isStandaloneEval = cardId === "eval" && !deck.includes("eval");
  const rawPos = cardId === "videoDuo" ? deck.indexOf("arena") : deck.indexOf(cardId);
  const posIdx = cardId === "ALL" || isStandaloneEval ? -1 : Math.max(0, rawPos);
  const totalCards = deck.length || 9;
  const posNo = cardId === "ALL" ? "ALL" : isStandaloneEval ? "CHECKUP" : pad(posIdx + 1, 2);
  const totalNo = pad(totalCards, 2);

  const continuation = /^letter[0-9]+$/.test(cardId);
  if (continuation && hooks?.getHeader && spec.kickerMap?.[langKey]?.letter2) {
    const n = Number(cardId.slice(6));
    const entry = spec.kickerMap[langKey].letter2;
    const adjust = str => str.replace(/P2$|II$/, String(n)).replace(/FOLIO 10$/, "FOLIO " + posNo);
    const mapped = typeof entry === "string" ? adjust(entry) : { no: adjust(entry.no), kicker: adjust(entry.kicker) };
    const kickerMap = { ...spec.kickerMap, [langKey]: { ...spec.kickerMap[langKey], [cardId]: mapped } };
    return hooks.getHeader({ cardId, langKey, isEn, year: yr, isCalendarYear, posIdx, posNo, totalNo, isStandaloneEval, ownerName, spec: { ...spec, kickerMap } });
  }
  if (hooks?.getHeader) {
    return hooks.getHeader({ cardId, langKey, isEn, year: yr, isCalendarYear, posIdx, posNo, totalNo, isStandaloneEval, ownerName, spec });
  }
  if (spec.id === "ink") {
    const cmdRaw = continuation ? "cat memo_p" + cardId.slice(6) + ".txt" : spec.kickerMap[cardId] || spec.kickerMap.cover;
    const cmd = cmdRaw.replace("{year}", yr.toLowerCase());
    const posTag = cardId === "ALL" ? "[ALL]" : isStandaloneEval ? "[CHECKUP]" : `[${posNo}/${totalNo}]`;
    return {
      style: "terminal",
      windowTitle: `tmux [0:wrapped* 1:doctor] — ~/wrapped-${yr.toLowerCase()}.log`,
      noText: "$",
      kickerText: cmd,
      rightText: ownerName ? `${ownerName} ${posTag}` : posTag,
      summaryKicker: `$ ${cmd}`,
    };
  }
  const receiptRight = ownerName
    ? isEn
      ? Array.from(ownerName).length > 14
        ? `${ownerName} · ${yr}`
        : `${ownerName}'s Silicon Buddy · ${yr}`
      : `${ownerName} 的硅基搭子 · ${yr}`
    : isEn
      ? `SILICON BUDDY · ${yr}`
      : `硅基搭子总结 · ${yr}`;
  return {
    style: "receipt",
    noText: cardId === "ALL" ? "№ ALL" : isStandaloneEval ? "CHECKUP" : `ITEM ${posNo}/${totalNo}`,
    kickerText: base.kicker,
    rightText: receiptRight,
    summaryKicker: base.kicker,
  };
}

// Share the header across the deck, navigation, PNGs and video. A local
// summary uses the same card slot as a letter, but has no personal author.
export function getViewHeader(M, cardId, deck = M.deck) {
  const hd = getSkinHeader(M.theme, cardId, M.lang, M.year, { deck, ownerName: M.persona?.ownerName });
  if (M.letter?.emphasis && M.isEn && hd.style === "receipt" && /^letter\d*$/.test(cardId)) {
    const label = `LETTER · PAGE ${cardId.slice(6) || 1}/${M.letterPages.length}`;
    return { ...hd, kickerText: label, summaryKicker: label };
  }
  if (cardId !== "letter" || !M.letter?.localNote) return hd;
  const title = M.letter.title;
  return { ...hd, kickerText: hd.style === "terminal" ? "cat summary.txt" : title, summaryKicker: title };
}

/** Deterministic bucketed redaction width (never reveals real project name length). */
export function redactBucketWidth(seed, minW = 72, maxW = 128) {
  let h = 2166136261;
  const s = String(seed || "redacted");
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  const buckets = [0, 0.35, 0.7, 1];
  const t = buckets[(h >>> 0) % buckets.length];
  return Math.round(minW + (maxW - minW) * t);
}

/**
 * Deterministic text-like monochrome pixel-block mosaic grid (shared by DOM SVG & Canvas 2D).
 * Emulates classic pixelate blur over a real project name: 4 rows of square ink blocks
 * (ascenders, upper/lower x-height body, faint baseline/descenders) adapting cleanly to all 5 skins.
 */
export function redactMosaicCells(seed = "nda", w = 104, h = 16) {
  const rows = h >= 22 ? 5 : 4;
  const cell = h / rows;
  const cols = Math.max(8, Math.round(w / cell));
  const actualW = +(cols * cell).toFixed(2);
  const rnd = mulberry32(hashStr(`mosaic-v2:${seed}`));

  const colWeight = new Array(cols).fill(1);
  const gapCount = cols >= 22 ? 2 : cols >= 14 ? 1 : 0;
  for (let g = 0; g < gapCount; g++) {
    const base = Math.round(((g + 1) * cols) / (gapCount + 1));
    const gx = Math.max(3, Math.min(cols - 4, base + Math.floor((rnd() - 0.5) * 4)));
    colWeight[gx] = 0.22;
  }

  const quant = (v) => {
    if (v < 0.08) return 0;
    if (v < 0.20) return 0.14;
    if (v < 0.34) return 0.28;
    if (v < 0.50) return 0.44;
    if (v < 0.68) return 0.64;
    if (v < 0.84) return 0.80;
    return 0.92;
  };

  const cells = [];
  for (let c = 0; c < cols; c++) {
    const cw = colWeight[c];
    const hasAscender = cw > 0.5 && (c === 0 || rnd() < 0.24);
    const hasDescender = cw > 0.5 && rnd() < 0.16;
    const stroke = cw * (0.55 + rnd() * 0.45);
    for (let r = 0; r < rows; r++) {
      let raw;
      if (r === 0) {
        raw = hasAscender ? 0.36 + rnd() * 0.58 : (rnd() < 0.22 ? 0.09 + rnd() * 0.14 : 0);
      } else if (r === rows - 1) {
        raw = hasDescender ? 0.26 + rnd() * 0.34 : (rnd() < 0.48 ? 0.09 + rnd() * 0.18 : 0);
      } else if (r === 1) {
        raw = stroke * (0.42 + rnd() * 0.62) + (hasAscender ? 0.18 : 0);
      } else {
        raw = stroke * (0.35 + rnd() * 0.66);
      }
      const a = quant(Math.min(0.98, raw));
      if (a > 0) {
        cells.push({
          x: +(c * cell).toFixed(2),
          y: +(r * cell).toFixed(2),
          s: +(cell + 0.08).toFixed(2),
          a,
        });
      }
    }
  }
  return { cells, cols, rows, cell, width: actualW, height: h };
}

// This is an evidence contract, not an inference from cached top-N names.
// Missing evidence, an unsafe merge and a valid scan without matches differ.
function expToolkitCopy(isEn) {
  return isEn ? {
    sub: "Recognized MCP services and explicit Skill calls only",
    toolsLabel: "MCP Services",
    skillsLabel: "Explicit Skill Calls",
    note: "MCP ranks only service groups with an explicit namespace; Skills count only recognized explicit calls, excluding doc reads and management. Cannot tell custom from preinstalled, prove execution succeeded, or represent total usage.",
    toolsEmpty: "No explicitly namespaced MCP service calls matched",
    skillsEmpty: "No recognized explicit Skill calls matched",
    legacy: "Legacy mixed bundle lacks classification data; MCP and Skills cannot be split retroactively.",
    merge: "Cross-device merge has overlapping sessions or mismatched ranges; MCP and Skills cannot be split accurately.",
  } : {
    sub: "仅统计可识别的 MCP 服务与显式技能调用",
    toolsLabel: "MCP 服务",
    skillsLabel: "显式技能调用",
    note: "MCP 仅排有明确命名空间的服务分组，技能仅计可识别的显式调用，读说明和管理不计。无法判断自定义或预装，不能证明执行成功，也不代表全部使用量。",
    toolsEmpty: "未匹配到明确命名空间的 MCP 服务调用",
    skillsEmpty: "未匹配到可识别的显式技能调用",
    legacy: "旧版混合数据包缺少分类依据，无法反推拆分 MCP 与技能。",
    merge: "跨设备合并存在会话重叠或区间不一致，无法准确拆分 MCP 与技能。",
  };
}

function expFmtDateSpan(startDate, endDate, fallback = "") {
  const a = String(startDate || "").trim();
  const b = String(endDate || "").trim();
  if (a && b) {
    if (a === b) return fmtDate(a);
    return `${fmtDate(a)} – ${fmtDate(b)}`;
  }
  return fmtDate(a || b) || fallback;
}

function expVisualLen(str) {
  let n = 0;
  for (const ch of String(str || "")) {
    if (/\s/.test(ch)) n += 0.25;
    else if (ch.charCodeAt(0) <= 0x7f) n += 0.55;
    else n += 1;
  }
  return n;
}

// One set of source offsets for DOM, print and video. Include vertical space
// for paragraph breaks. Keep graphemes intact and prefer natural boundaries.
function expLetterLayout(text, isEn) {
  const units = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text) : text;
  const breaks = [];
  let width = 0, offset = 0, inGap = false;
  for (const part of units) {
    const ch = part.segment ?? part;
    offset += ch.length;
    const newline = ch.includes("\n");
    width += newline ? (inGap ? 0 : 33) : expVisualLen(ch);
    inGap = newline;
    const cost = newline ? 0 : /[。！？!?]/u.test(ch) || (ch === "." && /\s/.test(text[offset])) ? 14
      : /\s/.test(ch) ? 23 : /^[，。！？；：、,.!?;:”」』）]/u.test(text[offset]) ? 60 : 35;
    breaks.push({ offset, width, cost });
  }
  const paragraphs = text.split(/\n+/).length;
  const onePage = isEn
    ? text.trim().split(/\s+/).length <= 110 && text.length <= 640 && width <= 360
    : expVisualLen(text) <= (paragraphs >= 3 ? 180 : 210) && width <= 310;
  const budget = isEn ? 350 : 320;
  const pages = [];
  let start = 0, weight = 0, cursor = 0;
  while (start < text.length && !onePage) {
    const remaining = width - weight;
    if (remaining <= budget + 15 && pages.length) break;
    const target = weight + remaining / Math.max(2, Math.ceil(remaining / (budget + 10)));
    let best = null, score = Infinity;
    for (let i = cursor; i < breaks.length; i++) {
      const point = breaks[i];
      if (point.width > weight + budget + 20 || point.offset === text.length) break;
      if (point.width < target - 65 || !text.slice(start, point.offset).trim()) continue;
      const value = Math.abs(point.width - target) + point.cost;
      if (value < score) { best = point; score = value; cursor = i + 1; }
    }
    if (!best || !text.slice(best.offset).trim()) break;
    pages.push({ start, end: best.offset });
    start = best.offset;
    weight = best.width;
  }
  pages.push({ start, end: text.length });
  return pages.map(({ start, end }, i) => ({
    id: i ? "letter" + (i + 1) : "letter",
    start, end, text: text.slice(start, end).trim(),
  }));
}

// Resolve approved phrases once per page. Offsets refer to the plain text,
// irrespective of how DOM and canvas wrap the individual lines.
function demoEmphasis(text, sample) {
  return ["gold", "blue"].flatMap(style => sample[style].flatMap(phrase => {
    const start = text.indexOf(phrase);
    return start < 0 ? [] : [{ style, start, end: start + phrase.length }];
  })).sort((a, b) => a.start - b.start);
}

export function letterRuns(line, offset, emphasis) {
  if (!emphasis?.length) return [{ text: line }];
  const runs = [];
  let at = 0;
  for (const mark of emphasis) {
    const start = Math.max(at, mark.start - offset);
    const end = Math.min(line.length, mark.end - offset);
    if (start >= end) continue;
    if (start > at) runs.push({ text: line.slice(at, start) });
    runs.push({ text: line.slice(start, end), style: mark.style });
    at = end;
  }
  if (at < line.length) runs.push({ text: line.slice(at) });
  return runs;
}

export function splitLetterPages(rawText, isEn = false) {
  return expLetterLayout(String(rawText || ""), isEn).map(page => page.text);
}

function pickVideoLetterExcerpt(pages, isEn = false) {
  if (!Array.isArray(pages) || pages.length <= 1) return pages?.[0] || "";
  const page2Paras = String(pages.at(-1) || "").split(/\n+/).map((p) => p.trim()).filter(Boolean);
  if (!page2Paras.length) return pages[0];
  // Prefer the closing paragraph(s) of page 2 that comfortably fit a single rapid video frame
  const picked = [page2Paras[page2Paras.length - 1]];
  for (let i = page2Paras.length - 2; i >= 0; i--) {
    const candidate = `${page2Paras[i]}\n\n${picked.join("\n\n")}`;
    const ok = isEn ? candidate.split(/\s+/).length <= 85 : expVisualLen(candidate) <= 155;
    if (ok) picked.unshift(page2Paras[i]);
    else break;
  }
  return picked.join("\n\n");
}

export function buildViewModel({ summary, narrative, localLabels = null, options = {}, tone, lang = "zh", theme = "receipt", showEval = null } = {}) {
  summary = summary || {};
  const isEn = lang === "en";
  const langKey = isEn ? "en" : "zh";
  const themeKey = SKIN_SPECS[theme] ? theme : "receipt";
  const isGuofengZh = themeKey === "guofeng" && !isEn;
  const toneOpts = getToneOptions(narrative, summary);
  const toneKey = tone ? normalizeToneKey(tone) : toneOpts.defaultTone;

  // 3-mode project privacy model: personal (real local short names) | alias (Project #A) | redact (mosaic mask)
  // Always default to "alias" unless explicitly requested so exported cards never expose real local folder names by surprise.
  const hasLocalLabels = !!(localLabels && Object.keys(localLabels).length);
  const privacyMode = ["personal", "alias", "redact"].includes(options.privacyMode)
    ? options.privacyMode
    : "alias";
  const redactStyle = options.redactStyle === "bar" || options.redactStyle === "skin" ? options.redactStyle : "mosaic";
  const isRedactMode = privacyMode === "redact";
  const effHideCost = !!options.hideCost;
  const effHideMood = !!options.hideMood;

  if (narrative?.source === "demo-agent-crafted" && !summary.isDemo) narrative = null;
  const resolvedNarr = resolveNarrative(narrative, summary.defaultNarrative || {}, langKey, toneKey);
  const sample = summary.isDemo && narrative?.source === "demo-agent-crafted" && !narrative.lockedLetter
    ? narrative.demoLetters?.[langKey] : null;
  const redactedNarr = redactNarrative(resolvedNarr, { ...options, hideCost: effHideCost, hideMood: effHideMood });
  const resolveProseAliases = (s) =>
    expResolveProjectAliasesInText(s, {
      privacyMode,
      localLabels,
      projectNicknames: options.projectNicknames,
      isEn,
    });
  const n = {
    ...redactedNarr,
    personaTitle: resolveProseAliases(redactedNarr.personaTitle || "").trim(),
    personaSubtitle: resolveProseAliases(redactedNarr.personaSubtitle || "").trim(),
    roastSummary: resolveProseAliases(redactedNarr.roastSummary || ""),
    letter: redactedNarr.independentLetter ? redactedNarr.letter : resolveProseAliases(redactedNarr.letter || ""),
    letterSign: redactedNarr.independentLetter ? redactedNarr.letterSign : resolveProseAliases(redactedNarr.letterSign || ""),
    highlights: Array.isArray(redactedNarr.highlights) ? redactedNarr.highlights.map(resolveProseAliases) : [],
  };
  const nick = (alias) => {
    const c = options.projectNicknames?.[alias];
    if (c && c.trim()) return c.trim();
    if (privacyMode === "personal" && localLabels?.[alias]) return localLabels[alias];
    return formatProjectAlias(alias, isEn);
  };
  const tk = summary.tokens || {};
  const tot = summary.totals || {};
  const cov = summary.coverage || {};
  const rh = summary.rhythm || {};
  const hasTok = (tk.billableNewTokens || 0) > 0;
  const year = String(summary.period?.displayKey || summary.year || new Date().getFullYear());
  const period = summary.period || {
    mode: /^\d{4}$/.test(year) ? "year" : "range",
    displayKey: year,
    labelZh: /^\d{4}$/.test(year) ? `${year} 年度` : year,
    labelEn: /^\d{4}$/.test(year) ? `${year} WRAPPED` : year,
    fileSlug: year.toLowerCase(),
  };

  let range = period.labelEn || `${year} ANNUAL`;
  if (cov.firstDate && cov.lastDate) {
    range = cov.firstDate === cov.lastDate
      ? fmtDate(cov.firstDate)
      : `${fmtDate(cov.firstDate)} – ${fmtDate(cov.lastDate)}`;
  }

  // Exact month-day range for the generator UI topbar (distinct from the card's display anchor)
  const exactRange =
    period.mode === "days" || period.mode === "range"
      ? expFmtDateSpan(period.fromDate || cov.firstDate, period.toDate || cov.lastDate, year)
      : expFmtDateSpan(cov.firstDate || period.fromDate, cov.lastDate || period.toDate, year);

  /* --- persona (with in-memory custom overrides) --- */
  const ownerName = Array.from(String(options.customOwner || "").replace(/[\r\n\t]+/g, " ").trim()).slice(0, 20).join("");
  const ownerTag = ownerName
    ? isEn
      ? Array.from(ownerName).length > 16
        ? `By ${ownerName}`
        : `${ownerName}'s Silicon Buddy`
      : `${ownerName} 的硅基搭子`
    : "";
  const customKw = String(options.customKeyword || "").replace(/\s+/g, "");
  let keyword;
  if (isEn) {
    keyword = customKw
      ? Array.from(customKw.toUpperCase()).slice(0, 6).join("")
      : Array.from(String(n.yearKeyword || "CRAFT").trim().toUpperCase()).slice(0, 8).join("");
  } else {
    keyword = Array.from(customKw || n.yearKeyword || "死磕").slice(0, 2).join("");
  }
  const pWordZh = expPeriodPhrase(period, "zh");
  const title = String(options.customTitle || "").trim() || n.personaTitle || (isEn ? period.labelEn : period.labelZh);

  /* --- receipt: culturally localized ledger --- */
  const usd = tk.apiEquivalentUSD || 0;
  const cny = tk.apiEquivalentCNY || Math.round(usd * 7.25);
  const lotrRaw = tk.lotrTrilogies ?? (hasTok ? tk.billableNewTokens / 620_000 : 0);
  const lotrCount = lotrRaw >= 1 ? Math.round(lotrRaw) : Math.max(0.1, +Number(lotrRaw || 0).toFixed(1));
  const costRedacted = false;
  const partialTools = Boolean(cov.partialToolCounts);
  const partialLabel = isEn ? "Partial" : "部分缺失";
  const missingPrice = tk.unpricedTokens > 0;
  const partialCost = missingPrice || cov.partialTotals;
  const costLabel = options.hideCost ? (isEn ? "USAGE TIER" : "算力等级")
    : partialCost ? (isEn ? "API EST. · PARTIAL" : "部分用量估价")
    : tk.familyRateTokens ? (isEn ? "API EST. · FAMILY" : "含系列参考价")
    : (isEn ? "API-RATE EST." : "按 API 价估算");
  const costValue = !usd && !tk.belowCent && missingPrice ? (isEn ? "Unpriced" : "暂无单价")
      : tk.belowCent && !options.hideCost ? "<$0.01"
      : options.hideCost
      ? getCostGrade(usd, langKey)
      : isEn
        ? usd > 0
          ? `\u0024${usd.toLocaleString("en-US", usd < 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`
          : "N/A (Local)"
        : usd > 0
          ? `\u0024${usd.toLocaleString("en-US", { maximumFractionDigits: usd < 100 ? 2 : 0 })} / ¥${fmtInt(cny)}`
          : "本机未记录";

  /* --- harness arena --- */
  const harnesses = summary.harnesses || [];
  const shareSum = harnesses.reduce((s, h) => s + (h.sharePct || 0), 0) || 1;
  const lead = harnesses[0] || null;

  /* --- receipt rows: [SESSIONS, PROMPTS, TOOL CALLS, PRIMARY AGENT, PRIMARY MODEL] --- */
  const topModel = (summary.models || [])[0] || null;
  const receiptRows = isEn
    ? [
        ["SESSIONS", fmtInt(tot.sessions)],
        ["PROMPTS", fmtInt(tot.userTurns)],
        ["TOOL CALLS", partialTools ? partialLabel : fmtInt(tot.toolCalls)],
      ]
    : [
        ["对话场次", `${fmtInt(tot.sessions)} 场`],
        ["发出指令", `${fmtInt(tot.userTurns)} 句`],
        ["工具调用", partialTools ? partialLabel : `${fmtInt(tot.toolCalls)} 次`],
      ];
  if (lead) {
    receiptRows.push(
      isEn
        ? ["PRIMARY AGENT", lead.sharePct ? `${lead.name} · ${lead.sharePct}%` : `${lead.name} · ${fmtInt(lead.sessions)} chats`]
        : ["主力搭子", lead.sharePct ? `${lead.name} · ${lead.sharePct}%` : `${lead.name} · ${fmtInt(lead.sessions)} 场`]
    );
  }
  if (topModel) {
    receiptRows.push(
      isEn
        ? ["PRIMARY MODEL", topModel.sharePct ? `${topModel.model} · ${topModel.sharePct}%` : topModel.model]
        : ["主力模型", topModel.sharePct ? `${topModel.model} · ${topModel.sharePct}%` : topModel.model]
    );
  }
  if (!lead && !topModel) {
    receiptRows.push(isEn ? ["FOCUS HOURS", `${tot.estimatedActiveHours ?? 0}h`] : ["并肩时长", `${tot.estimatedActiveHours ?? 0} 小时`]);
  }

  /* --- models (unified Top 5 + Other, 1:1 color-synced with monthly stacked bars) --- */
  const rawModels = summary.models || [];
  const skinModelPal = SKIN_MODEL_PALETTES[themeKey] || SKIN_MODEL_PALETTES.receipt;
  const top5Models = rawModels.slice(0, 5);
  const overflowSummary = summary.modelsOther || null;
  const overflowSlice = rawModels.slice(5);
  const otherModelCount = overflowSummary?.count > 0 ? overflowSummary.count : overflowSlice.length;
  const otherBillable =
    overflowSummary?.count > 0
      ? Number(overflowSummary.billableNewTokens || 0)
      : overflowSlice.reduce((acc, m) => acc + Number(m.billableNewTokens || 0), 0);
  const otherTurns =
    overflowSummary?.count > 0
      ? Number(overflowSummary.turns || 0)
      : overflowSlice.reduce((acc, m) => acc + Number(m.turns || 0), 0);
  const otherVal = otherBillable > 0 ? otherBillable : otherTurns;
  const totalModelCount = Math.max(rawModels.length, top5Models.length + otherModelCount);
  const maxModelTok = Math.max(
    1,
    ...top5Models.map((m) => m.billableNewTokens || m.turns || 0),
    otherModelCount > 0 ? otherVal : 0
  );

  const modelRows = top5Models.map((m, i) => {
    const provider = m.provider || resolveHarnessIconId(m.model);
    const val = m.billableNewTokens || m.turns || 0;
    return {
      rank: pad(i + 1, 2),
      model: m.model,
      provider,
      slot: i,
      isOther: false,
      color: skinModelPal.slots[i] || skinModelPal.other,
      sharePct: m.sharePct ?? Math.max(1, Math.round((val / maxModelTok) * 100)),
      tokens: m.billableNewTokens > 0 ? fmtCompact(m.billableNewTokens) : "—",
      turns: m.turns > 0 ? (isEn ? `${fmtInt(m.turns)} turns` : `${fmtInt(m.turns)} 轮`) : "",
      w: val / maxModelTok,
    };
  });

  if (otherModelCount > 0) {
    const totalAllTok =
      top5Models.reduce((acc, m) => acc + Number(m.billableNewTokens || 0), 0) + otherBillable;
    const totalAllTurns =
      top5Models.reduce((acc, m) => acc + Number(m.turns || 0), 0) + otherTurns;
    const otherSharePct =
      overflowSummary?.sharePct != null
        ? overflowSummary.sharePct
        : totalAllTok > 0
          ? (otherBillable > 0 ? Math.max(1, Math.round((otherBillable / totalAllTok) * 100)) : 0)
          : (totalAllTurns > 0 && otherTurns > 0 ? Math.max(1, Math.round((otherTurns / totalAllTurns) * 100)) : 0);
    modelRows.push({
      rank: "··",
      model: isEn ? `Other (${otherModelCount})` : `其他 (${otherModelCount} 个)`,
      provider: "other",
      slot: top5Models.length,
      isOther: true,
      color: skinModelPal.other,
      sharePct: otherSharePct,
      tokens: otherBillable > 0 ? fmtCompact(otherBillable) : "—",
      turns: otherTurns > 0 ? (isEn ? `${fmtInt(otherTurns)} turns` : `${fmtInt(otherTurns)} 轮`) : "",
      w: Math.min(1, otherVal / maxModelTok),
    });
  }

  let modelChart = null;
  const mt = rh.modelTimeline;
  if (mt && Array.isArray(mt.buckets) && mt.buckets.length >= 2 && Number(mt.totalTokens || 0) > 0) {
    const maxBucketTok = Math.max(1, ...mt.buckets.map((b) => Number(b.totalTokens || 0)));
    const seriesLen = Array.isArray(mt.series) ? mt.series.length : top5Models.length;
    const chartBuckets = mt.buckets.map((b, idx) => {
      const tot = Number(b.totalTokens || 0);
      const isGap = Boolean(b.isGap);
      const bySlot = Array.isArray(b.bySlot) ? b.bySlot : [];
      const segments = [];
      for (let sIdx = 0; sIdx < bySlot.length; sIdx++) {
        const sv = Number(bySlot[sIdx] || 0);
        if (sv <= 0) continue;
        const isOtherSlot = sIdx >= seriesLen;
        segments.push({
          slot: sIdx,
          color: isOtherSlot ? skinModelPal.other : (skinModelPal.slots[sIdx] || skinModelPal.other),
          ratio: sv / maxBucketTok,
        });
      }
      return {
        key: b.key || String(idx),
        label: b.label || "",
        totalTokens: tot,
        totalText: isGap ? "" : fmtBarCompact(tot),
        isPeak: idx === mt.peakBucketIndex,
        isGap,
        segments,
      };
    });
    const chartTotalTok = Number(mt.totalTokens || 0);
    const chartGran = mt.granularity || "month";
    const chartTotalLabel = mt.truncated
      ? (isEn
          ? `${chartGran === "week" ? "LAST 12W" : "LAST 12M"} ${fmtCompact(chartTotalTok)}`
          : `${chartGran === "week" ? "近12周" : "近12月"} ${fmtCompact(chartTotalTok)}`)
      : mt.hasUndatedTokens
        ? (isEn ? `DATED ${fmtCompact(chartTotalTok)}` : `明细 ${fmtCompact(chartTotalTok)}`)
        : (isEn ? `TOTAL ${fmtCompact(chartTotalTok)}` : `合计 ${fmtCompact(chartTotalTok)}`);
    modelChart = {
      granularity: chartGran,
      totalTokens: chartTotalTok,
      totalText: fmtCompact(chartTotalTok),
      totalLabel: chartTotalLabel,
      buckets: chartBuckets,
    };
  }

  /* --- skills --- */
  const fm = summary.foreman || {};
  const sk = summary.skills || {};
  const tkCopy = expToolkitCopy(isEn);
  const evidence = fm.toolEvidenceVersion === 2 && sk.evidenceVersion === 2 &&
    Array.isArray(fm.externalTools) && Array.isArray(sk.topSkills);
  const issue = evidence ? "" : fm.toolEvidenceIssue === "merge" ? tkCopy.merge : tkCopy.legacy;
  const skillStat = n => evidence && Number.isSafeInteger(n) ? fmtInt(n) : "—";
  const ranked = row => typeof row?.name === "string" && row.name && Number.isSafeInteger(row.count) && row.count > 0;
  const rawSkills = evidence ? sk.topSkills.filter(ranked) : [];
  const maxSkillCount = Math.max(1, ...rawSkills.map((s) => s.count || 0));
  const skillRows = rawSkills.slice(0, 6).map((s, i) => ({
    rank: pad(i + 1, 2),
    name: s.name,
    count: fmtInt(s.count),
    countText: isEn ? `${fmtInt(s.count)}×` : `${fmtInt(s.count)} 次`,
    rawCount: s.count,
    harnesses: (s.harnesses || []).slice(0, 3),
    w: (s.count || 0) / maxSkillCount,
  }));

  /* --- milestones (late-night + 24h skyline + 2×2 notable days) --- */
  const latest = rh.latestNight;
  const hourCounts = rh.hourCounts?.length === 24 ? rh.hourCounts : new Array(24).fill(0);
  const maxHourCount = Math.max(0, ...hourCounts);
  const notableRaw = isEn
    ? (Array.isArray(summary.notableDays?.en) && summary.notableDays.en.length ? summary.notableDays.en : deriveNotableDays(summary, "en"))
    : (Array.isArray(summary.notableDays?.zh) && summary.notableDays.zh.length ? summary.notableDays.zh : deriveNotableDays(summary, "zh"));
  const milestoneCards = notableRaw.slice(0, 4).map((d) => ({
    id: d.id || "",
    tag: !isEn && (d.id === "streak" || d.tag === "最长连干") ? "最长连续作战" : (d.tag || ""),
    date: fmtDate(d.date || ""),
    metric: d.metric || "",
    detail: d.detail || "",
  }));

  /* --- mood counters (used by long receipt) --- */
  const mood = summary.mood || {};
  const pc = mood.politeCount || 0;
  const fc = mood.frustratedCount || 0;
  const moodVM = {
    hidden: effHideMood,
    polite: effHideMood ? "***" : fmtInt(pc),
    angry: effHideMood ? "***" : fmtInt(fc),
  };

  /* --- tools & projects --- */
  const extToolsRaw = evidence ? fm.externalTools.filter(t => ranked(t) && t.kind === "mcp") : [];
  const hasSkills = skillRows.length > 0;
  const hasExtTools = extToolsRaw.length > 0;
  const toolkitMode = !evidence ? "unavailable" : hasExtTools && hasSkills
    ? "both"
    : hasSkills
      ? "skills-only"
      : hasExtTools
        ? "tools-only"
        : "empty";
  const tools = extToolsRaw.slice(0, hasSkills ? 4 : 6);
  const maxTool = Math.max(1, ...tools.map((t) => t.count));
  const pj = summary.projects || {};
  const projects = (pj.topProjects || []).slice(0, 10);
  const maxProj = Math.max(1, ...projects.map((p) => p.userTurns));
  const topProj = projects[0] || null;

  /* --- letter (source ranges shared by all export formats) --- */
  const leadName = lead ? lead.name : (isEn ? "Your Agent" : "你的搭子");
  const independent = !!sample || n.independentLetter === true || (!summary.isDemo && !!n.letter && !n.localNote);
  const localNote = !independent && (n.localNote === true || !n.letter);
  const neutral = independent || localNote;
  const noteTitle = isEn ? "Activity summary" : "统计小结";
  const letterText = sample?.letter || n.letter || (isEn
    ? "This report covers only the activity recorded on this device."
    : "这份总结只覆盖本机保留且可识别的记录。");
  const ranges = options.hideLetter ? [] : expLetterLayout(letterText, n.originalLang ? n.originalLang === "en" : isEn);
  const letterPages = ranges.map(page => page.text);
  const letterVideoText = pickVideoLetterExcerpt(letterPages, isEn);
  const deck = getSkinDeck(themeKey, showEval, letterPages.length);

  const hideSource = Boolean(options.hideSource);
  const hasWatermark = !hideSource;
  const repoUrl = "https://github.com/lonelymoon87/silicon-buddy-wrapped";
  const footRight = hideSource
    ? ""
    : (isEn ? "Made with silicon-buddy-wrapped" : "由 silicon-buddy-wrapped skill 生成");

  const projectsVM = {
    title: isEn ? "Project Roll Call" : (isGuofengZh ? "工部营建录" : "核心项目榜"),
    sub: isEn ? "The repos you poured the most sessions into" : "投入最深的项目与仓库",
    trio: isEn
      ? [
          { n: fmtInt(pj.totalProjects), u: "", l: "Repos Touched" },
          { n: fmtInt(topProj?.userTurns || 0), u: "", l: "Turns in #1 Repo" },
          { n: fmtInt(pj.oneShotSessions), u: "", l: "1-Turn Chats" },
        ]
      : [
          { n: fmtInt(pj.totalProjects), u: "个", l: "触及项目" },
          { n: fmtInt(topProj?.userTurns || 0), u: "轮", l: "头号项目深度" },
          { n: fmtInt(pj.oneShotSessions), u: "场", l: "单轮会话" },
        ],
    steps: partialTools ? "—" : fmtInt(fm.maxConsecutiveTools),
    total: partialTools ? partialLabel : fmtInt(fm.totalToolCalls),
    bannerLead: partialTools ? partialLabel : isEn
      ? `Longest single-session run: ${fmtPlural(fm.maxConsecutiveTools, "tool call")}`
      : `单次会话最长调用工具 ${fmtInt(fm.maxConsecutiveTools)} 步`,
    projsLabel: isEn ? "DEEPEST PROJECTS" : "投入最深项目",
    projsEmpty: isEn ? "No project breakdown available" : "暂无项目聚类数据",
    projects: projects.map((p, i) => ({
      rank: pad(i + 1, 2),
      alias: p.alias,
      name: isRedactMode ? `[REPO·${pad(i + 1, 2)}]` : nick(p.alias),
      redacted: isRedactMode,
      redactPrefix: `[REPO·${pad(i + 1, 2)}]`,
      redactSeed: p.hash || p.alias,
      harness: p.primaryHarness || "",
      harnessId: resolveAgentIconId(p.primaryHarness || ""),
      meta: isEn ? `${fmtPlural(p.userTurns, "turn")} · ${fmtInt(p.activeDays)}d` : `${fmtInt(p.userTurns)} 轮 · ${fmtInt(p.activeDays)} 天`,
      w: p.userTurns / maxProj,
    })),
    totalProjects: fmtInt(pj.totalProjects),
    oneShot: fmtInt(pj.oneShotSessions),
    caption: "",
  };

  const missing = issue ? [issue] :
    [!hasExtTools && tkCopy.toolsEmpty, !hasSkills && tkCopy.skillsEmpty].filter(Boolean);
  const showRun = !partialTools && evidence && fm.maxConsecutiveTools > 0 && (hasExtTools || hasSkills);
  const toolkitVM = {
    title: isEn ? "Tools & Skills" : (isGuofengZh ? "百工秘籍志" : "工具技能榜"),
    sub: tkCopy.sub,
    mode: toolkitMode,
    missing,
    steps: showRun ? fmtInt(fm.maxConsecutiveTools) : "",
    total: partialTools ? partialLabel : fmtInt(fm.totalToolCalls),
    bannerLead: !showRun ? "" : isEn
      ? `Longest single-session run: ${fmtInt(fm.maxConsecutiveTools)} tool calls`
      : `单次会话最长调用工具 ${fmtInt(fm.maxConsecutiveTools)} 步`,
    bannerSub: showRun ? fm.maxConsecutiveHarness || "" : "",
    harness: showRun ? fm.maxConsecutiveHarness || "" : "",
    harnessId: resolveAgentIconId(fm.maxConsecutiveHarness || ""),
    toolsLabel: tkCopy.toolsLabel,
    toolsEmpty: issue || tkCopy.toolsEmpty,
    tools: tools.map((t, i) => ({
      rank: pad(i + 1, 2),
      name: t.name,
      kind: t.kind,
      icon: resolveToolIconId(t.name, t.kind),
      count: fmtInt(t.count),
      w: t.count / maxTool,
    })),
    skillsLabel: tkCopy.skillsLabel,
    skillsEmpty: issue || tkCopy.skillsEmpty,
    skills: skillRows.slice(0, hasExtTools ? 4 : 6),
    note: tkCopy.note,
    caption: showRun ? "" : issue || tkCopy.sub,
  };

  const latestDateDisplay = latest ? fmtDate(latest.date) : "";
  const latestProjDisplay = latest?.projectAlias ? (isRedactMode ? "████" : nick(latest.projectAlias)) : "";
  const latestDateAgent = summary.isDemo && !latest
    ? (isEn ? "Hourly activity · fictional data" : "分时活跃记录 · 虚构示例")
    : latest
    ? `${latestDateDisplay} · ${latest.harnessName}`
    : (isEn ? "Zero past-midnight sessions. Steady schedule." : "零点后几乎未开工 · 作息稳健");

  const milestonesVM = {
    title: isEn ? "Notable Days" : (isGuofengZh ? "寅夜记事历" : "特殊的日子"),
    sub: isEn ? "Days worth remembering" : "值得纪念的日子",
    isLate: !!latest,
    label: isEn
      ? (latest ? "LATEST SESSION" : "BUSIEST HOUR")
      : (latest ? "最晚一战" : "活跃高峰"),
    time: latest ? latest.time : fmtHour(rh.peakHour ?? 0),
    dateRedacted: false,
    metaDateAgent: latestDateAgent,
    metaProject: latest && latestProjDisplay ? latestProjDisplay : "",
    metaProjectRedacted: Boolean(latest?.projectAlias && isRedactMode),
    metaProjectSeed: latest?.projectAlias || "latest-proj",
    meta: latest
      ? `${latestDateDisplay} · ${latest.harnessName}${latestProjDisplay ? ` · ${latestProjDisplay}` : ""}`
      : latestDateAgent,
    stats: summary.isDemo && !latest ? (isEn ? fmtPlural(cov.activeDays, "active day") : `活跃 ${fmtInt(cov.activeDays)} 天`) : isEn
      ? fmtPlural(rh.lateNightDays, "late night")
      : `深夜活跃 ${fmtInt(rh.lateNightDays)} 天`,
    yUnitLabel: isEn ? "Turns / hr" : "活跃轮次",
    yPeakLabel: maxHourCount > 0 ? (isEn ? `max ${fmtInt(maxHourCount)}` : `峰值 ${fmtInt(maxHourCount)} 轮`) : "",
    maxHourCount,
    gridLabel: isEn ? "MILESTONE DAYS" : "纪念日",
    hourCounts,
    peaks: findPeaks(hourCounts),
    lateDays: fmtInt(rh.lateNightDays),
    cards: milestoneCards,
    caption: "",
  };

  const sbtiVM = buildSbtiViewModel(summary, {
    lang: langKey,
    tone: toneKey,
    theme: themeKey,
    customRoast: n.sbtiVerdict || "",
  });

  const streakSpan =
    rh.longestStreakStart && rh.longestStreakEnd
      ? `${rh.longestStreakStart.slice(5).replace("-", ".")} – ${rh.longestStreakEnd.slice(5).replace("-", ".")}`
      : "";

  /* --- composite card 1: Bento matrix (Acid Poster flagship) --- */
  const bentoVM = {
    title: isEn ? "Agent Activity at a Glance" : "算力与产出矩阵",
    sub: isEn ? `${period.labelEn} · All key stats in one poster` : `${period.labelZh} · 一张图看懂全部硬指标`,
    heroLabel: isEn ? (hasTok ? "TOKENS USED" : "PROMPTS SENT") : (hasTok ? "消耗词元" : "累计指令"),
    heroNum: hasTok ? fmtCompact(tk.billableNewTokens) : fmtInt(tot.userTurns),
    heroBadge: isEn
      ? (hasTok ? `~${lotrCount}× LOTR` : fmtPlural(tot.sessions, "session"))
      : (hasTok ? `≈ ${Math.round(tk.threeBodyBooks ?? 0)} 本《三体》` : `${fmtInt(tot.sessions)} 场对话`),
    costLabel,
    costValue,
    costRedacted,
    topAgent: lead ? { id: lead.id, name: lead.shortName || lead.name, pct: `${lead.sharePct}%` } : null,
    topModel: modelRows[0] ? { provider: modelRows[0].provider, name: modelRows[0].model, pct: `${modelRows[0].sharePct}%` } : null,
    maxSteps: partialTools ? "—" : fmtInt(fm.maxConsecutiveTools),
    maxStepsRaw: partialTools ? 0 : Number(fm.maxConsecutiveTools || 0),
    toolCalls: partialTools ? partialLabel : fmtCompact(fm.totalToolCalls || tot.toolCalls),
    partialTools,
    latestTime: latest ? latest.time : fmtHour(rh.peakHour ?? 0),
    lateDays: fmtInt(rh.lateNightDays),
    streak: fmtInt(rh.longestStreakDays || 0),
    streakSpan,
    streakMeta: streakSpan
      ? streakSpan
      : (isEn ? `${fmtPlural(cov.activeDays, "active day")} total` : `累计活跃 ${fmtInt(cov.activeDays)} 天`),
    ticker: isEn
      ? `${harnesses.length} AGENTS · ${fmtInt(pj.totalProjects)} REPOS`
      : `${harnesses.length} 款搭子 · ${fmtInt(pj.totalProjects)} 个项目`,
    caption: "",
  };

  /* --- composite card 2: Stack 3-in-1 compact ledger (Receipt Roll & Midnight CLI) --- */
  const stackVM = {
    title: isEn ? "Agents · Models · Skills" : "搭子 · 模型 · 技能账单",
    sub: isEn ? "Full local stack in one view" : "本机全栈一单结清",
    agentsLabel: isEn ? `AGENTS (${harnesses.length})` : `主力搭子 (${harnesses.length})`,
    modelsLabel: isEn ? `TOP MODELS (${totalModelCount})` : `主力模型 (${totalModelCount})`,
    skillsLabel: toolkitVM.skillsLabel,
    agents: harnesses.slice(0, 4).map((h, i) => ({
      rank: pad(i + 1, 2),
      id: h.id,
      name: h.shortName || h.name,
      color: h.color || BRAND_COLORS[h.id] || "#888",
      pct: `${h.sharePct || 0}%`,
      turns: isEn ? fmtPlural(h.userTurns, "turn") : `${fmtInt(h.userTurns)} 轮`,
      w: (h.sharePct || 0) / Math.max(1, harnesses[0]?.sharePct || 100),
    })),
    models: modelRows.slice(0, 3),
    skills: skillRows.slice(0, 4),
    caption: "",
  };

  /* --- composite card 3: Agent Reliability & Health Lab Report (Eval Lens) --- */
  const evRaw = summary.eval || null;
  const hideEvalMoney = effHideCost || isRedactMode;
  const evItems = (evRaw?.items || []).map((it) => {
    const valRaw = isEn ? it.valueEn : it.valueZh;
    const diagRaw = isEn ? it.diagEn : it.diagZh;
    const valClean = hideEvalMoney && it.id === "rework" ? valRaw.replace(/\s*\(~?\$[^)]+\)/g, "") : valRaw;
    const diagClean =
      hideEvalMoney && it.id === "rework"
        ? diagRaw.replace(/[，,]?\s*(?:估算多花|约)\s*~?\$[\d,.]+|\s*\(~?\$[^)]+\)/g, "")
        : diagRaw;
    return {
      id: it.id,
      status: it.status || "neutral",
      label: isEn ? it.labelEn : it.labelZh,
      value: valClean,
      ref: isEn ? it.refEn : it.refZh,
      diag: diagClean,
      fix: isEn ? it.fixEn : it.fixZh,
    };
  });
  const evalVM = {
    title: isEn ? "Agent Checkup" : "Agent 体检",
    sub: summary.isDemo ? (isEn ? "Fictional example" : "虚构数据示例") : isEn ? "Local reliability diagnostics · no arbitrary score" : "基于本机真实日志的工程化验单 · 不打主观分",
    sampleText: evRaw?.sample
      ? (isEn
          ? `N=${fmtPlural(evRaw.sample.sessions, "session")} · ${fmtPlural(evRaw.sample.userTurns, "turn")} · ${evRaw.sample.activeHarnesses}/${evRaw.sample.totalAdapters} agents`
          : `样本 ${fmtInt(evRaw.sample.sessions)} 会话 · ${fmtInt(evRaw.sample.userTurns)} 轮 · ${evRaw.sample.activeHarnesses}/${evRaw.sample.totalAdapters} 款工具`)
      : (isEn ? `N=${fmtPlural(tot.sessions, "session")}` : `样本 ${fmtInt(tot.sessions)} 会话`),
    items: evItems,
    matrixLabel: isEn ? "WORKLOAD BY AGENT" : "多端工况角色矩阵",
    matrix: (evRaw?.harnessMatrix || []).map((h) => ({
      id: h.id,
      name: h.shortName || h.name,
      tpt: `${h.toolsPerTurn}x`,
      p90: isEn ? `P90 ${h.p90Chain}` : `P90 ${h.p90Chain}步`,
      rework: h.reworkPct != null ? `${h.reworkPct}%` : "N/A",
      role: isEn ? h.roleEn : h.roleZh,
    })),
    footNote: isEn
      ? "Agent Checkup · Lite"
      : "Agent 体检 · 轻量版",
  };

  const rawSign = String(sample?.letterSign || n.letterSign || "").trim();
  const letterDate = sample ? sample.letterDate : independent ? n.letterDate || "" : fmtDate(cov.lastDate || summary.generatedAt?.slice(0, 10) || `${year}-12-31`);
  const letterIcon = neutral || !lead ? "other" : resolveAgentIconId(lead.id);
  const letterSign = localNote ? (isEn ? "Silicon Buddy · Local summary" : "硅基搭子 · 本地统计") : rawSign;

  const headRight = ownerName
    ? isEn
      ? Array.from(ownerName).length > 14
        ? `${ownerName} · ${year}`
        : `${ownerName}'s Silicon Buddy · ${year}`
      : `${ownerName} 的硅基搭子 · ${year}`
    : isEn
      ? `SILICON BUDDY · ${year}`
      : `硅基搭子总结 · ${year}`;

  const demoLabel = summary.isDemo ? (isEn ? "FICTIONAL DEMO" : "虚构演示") : "";
  const model = {
    year,
    exactRange,
    period,
    deck,
    privacyMode,
    redactStyle,
    hasLocalLabels,
    hideLetter: Boolean(options.hideLetter),
    partialTotals: Boolean(cov.partialTotals),
    hideSource,
    lang: langKey,
    isEn,
    theme: themeKey,
    tone: toneKey,
    toneLabel: getToneLabel(toneKey, langKey),
    isDemo: !!summary.isDemo,
    demoLabel,
    hasPa: !!cov.paHarnesses?.length,
    hasWatermark,
    headRight,
    footLeft: demoLabel ? `${demoLabel} · ${isEn ? year : range}` : range,
    footRight,
    mood: moodVM,
    persona: {
      mastStack: isEn ? ["LOCAL", "AGENT", "WRAPPED"] : ["SILICON", "BUDDY", "WRAPPED"],
      ownerName,
      ownerTag,
      title,
      subtitle: n.personaSubtitle || "",
      keyword,
      citeLead: isEn ? "OBSERVATION" : (!period?.mode || period.mode === "year" ? "年度观察" : "阶段观察"),
      citeSub: "FIELD NOTES",
      roast: n.roastSummary || "",
      stats: isEn
        ? [
            { n: fmtInt(cov.activeDays), u: "d", l: "Active Days" },
            { n: String(harnesses.length), u: "", l: cov.paHarnesses?.length ? "Agents incl. PA" : "Local Agents" },
            { n: String(tot.estimatedActiveHours ?? 0), u: "h", l: "Est. Hours" },
          ]
        : [
            { n: fmtInt(cov.activeDays), u: "天", l: "活跃天数" },
            { n: String(harnesses.length), u: "款", l: cov.paHarnesses?.length ? "含云端 PA" : "本机工具" },
            { n: String(tot.estimatedActiveHours ?? 0), u: "h", l: "估算时长" },
          ],
    },
    receipt: (() => {
      const rcHook = getThemeHooks(themeKey)?.receiptStore?.({ period, isEn });
      return {
        hasTok,
        storeBrand:
          rcHook?.storeBrand ||
          (themeKey === "ink"
            ? "COMPUTE_LEDGER.LOG"
            : isEn
              ? "TOKEN RECEIPT"
              : "SILICON BUDDY MART"),
        storeSub:
          cov.partialTotals ? (isEn ? "Partial totals · some usage excluded" : "部分统计已排除 · 非完整账单") : rcHook?.storeSub ||
          (themeKey === "ink"
            ? `${period.labelEn} · local token accounting`
            : isEn
              ? `LOCAL COMPUTE LEDGER · ${period.labelEn}`
              : `硅基算力便利店 · ${period.labelZh}结算单`),
      no: `NO.${year}-${pad(tot.sessions, 4)}`,
      pos: `POS-${pad(harnesses.length, 2)}`,
      date: fmtDate(cov.lastDate || summary.generatedAt?.slice(0, 10) || ""),
      heroLabel: isEn
        ? (hasTok ? "TOKENS USED" : "PROMPTS SENT")
        : (hasTok ? `${pWordZh}消耗词元 · TOKENS` : `${pWordZh}发出指令`),
      heroNum: hasTok ? fmtCompact(tk.billableNewTokens) : fmtInt(tot.userTurns),
      badge: isEn
        ? (hasTok ? `~${lotrCount}× the Lord of the Rings trilogy` : fmtPlural(tot.sessions, "session"))
        : (hasTok ? `抵得上 ${Math.round(tk.threeBodyBooks ?? 0)} 本《三体》` : `${fmtInt(tot.sessions)} 场会话`),
      rows: receiptRows,
      costLabel,
      costValue,
      costRedacted,
      caption: "",
      barSeed: `${year}-${tot.sessions}-${tk.billableNewTokens}-${tot.userTurns}`,
      serial: `${year} ${pad(tot.sessions, 4)} ${pad(tot.userTurns, 4)} ${pad((cov.activeDays || 0) * 37 + (tot.toolCalls || 0), 4)}`,
      };
    })(),
    arena: {
      title: isEn ? "Agent Stack" : (isGuofengZh ? "群英谱" : "主力搭子榜"),
      sub: isEn ? "Ranked by sessions and turns" : summary.isDemo ? "按会话与对话轮次排位" : "按真实会话与对话轮次排位",
      heroLabel: isEn ? (cov.paHarnesses?.length ? "Agents incl. PA" : "Local Agents Used") : "款硅基搭子在岗",
      leadPrefix: isEn ? "#1 Agent" : "头号主力",
      colsHead: isEn ? ["RANK", "AGENT", "DAYS", "TURNS", "SHARE"] : ["RANK", "搭子", "活跃天", "对话轮", "占比"],
      emptyText: isEn ? "No agent activity to rank" : "暂无多工具记录",
      count: harnesses.length,
      lead: lead ? `${lead.name} ${lead.sharePct}%` : "—",
      segs: harnesses.map((h) => ({
        id: h.id,
        name: h.shortName || h.name,
        color: h.color || BRAND_COLORS[h.id] || "#888",
        pct: h.sharePct || 0,
        w: (h.sharePct || 0) / shareSum,
      })),
      rows: harnesses.slice(0, 7).map((h, i) => ({
        rank: pad(i + 1, 2),
        id: h.id,
        name: h.name,
        color: h.color || "#888",
        days: fmtInt(h.activeDays),
        turns: h.hasTurnData === false || (h.userTurns === 0 && h.sessions > 0) ? "—" : fmtInt(h.userTurns),
        pct: `${h.sharePct || 0}%`,
      })),
      more: Math.max(0, harnesses.length - 7),
      moreText: Math.max(0, harnesses.length - 7) > 0
        ? (isEn ? `+ ${harnesses.length - 7} more` : `+ 另有 ${harnesses.length - 7} 款搭子轻度使用`)
        : "",
      caption: "",
    },
    models: {
      title: isEn ? (themeKey === "acid" ? "Model Pantheon" : "Your Top Models") : (isGuofengZh ? "天工神机榜" : "模型封神榜"),
      sub: isEn ? "The models you used most" : "用得最多的模型",
      leadKicker: isEn ? "#1 MODEL" : "NO.1 主力模型",
      sectionLabel: isEn ? "TOP MODELS" : "上榜模型",
      emptyText: isEn ? "No model breakdown recorded" : "暂无模型用量明细",
      count: totalModelCount,
      lead: modelRows[0] || null,
      rows: modelRows,
      chart: modelChart,
      more: 0,
      moreText: "",
      caption: "",
    },
    skills: {
      title: isEn ? "Skills & Workflows" : "技能翻牌榜",
      sub: summary.isDemo ? (isEn ? "Saved to disk vs. actually invoked" : "装了多少，用了多少") : tkCopy.sub,
      trio: isEn
        ? [
            { n: skillStat(sk.installedCount), u: "", l: "Saved on Disk" },
            { n: skillStat(sk.usedCount), u: "", l: "Actually Used" },
            { n: skillStat(sk.totalInvocations), u: "", l: "Total Calls" },
          ]
        : [
            { n: skillStat(sk.installedCount), u: "个", l: "本机安装技能" },
            { n: skillStat(sk.usedCount), u: "个", l: "实际启用技能" },
            { n: skillStat(sk.totalInvocations), u: "次", l: "累计唤起" },
          ],
      sectionLabel: isEn ? "MOST INVOKED SKILLS" : "最常翻牌的 SKILL",
      emptyText: toolkitVM.skillsEmpty,
      installed: skillStat(sk.installedCount),
      used: skillStat(sk.usedCount),
      invocations: skillStat(sk.totalInvocations),
      lead: skillRows[0] || null,
      rows: skillRows,
      hasData: evidence && (skillRows.length > 0 || (sk.installedCount || 0) > 0),
      caption: "",
    },
    projects: projectsVM,
    toolkit: toolkitVM,
    milestones: milestonesVM,
    sbti: sbtiVM,
    bento: bentoVM,
    stack: stackVM,
    eval: evalVM,
    letter: {
      independent, localNote,
      title: localNote ? noteTitle : ownerName
        ? isEn
          ? independent ? ownerName : `From: ${leadName} · For ${ownerName}`
          : `致 ${ownerName}`
        : isEn
          ? independent ? getCardMeta("letter", "en").kicker : `From: ${leadName} · Re: ${year}`
          : isGuofengZh
            ? "尺素手札"
            : "致亲爱的碳基搭子",
      postmarkSub: localNote ? noteTitle : isEn
        ? (period.mode === "year" ? "YEAR-END NOTE" : "AGENT NOTE")
        : isGuofengZh
          ? "尺素手札"
          : (period.mode === "year" ? "年终回信" : "搭子回信"),
      sealLines: isEn ? ["LOG"] : (getThemeHooks(themeKey)?.letterSealLines?.(isEn) || ["搭子"]),
      fullText: letterText,
      videoText: letterVideoText,
      sign: letterSign,
      harnessId: letterIcon,
      harnessName: neutral ? "" : leadName,
      from: sample ? sample.subtitle : neutral ? exactRange : isEn ? `${leadName.toUpperCase()} · #1 AGENT` : `头号主力 · ${leadName}`,
      date: letterDate,
      ps: "",
    },
    continuation: {
      title: localNote ? noteTitle : isEn
        ? independent ? getCardMeta("letter2", "en").kicker : `From: ${leadName} · Page 2`
        : isGuofengZh
          ? "尺素手札 · 续"
          : "岁末回信 · 续",
      sign: letterSign,
      sealLines: isEn ? ["LOG"] : (getThemeHooks(themeKey)?.letterSealLines?.(isEn) || ["搭子"]),
      harnessId: letterIcon,
      harnessName: neutral ? "" : leadName,
      date: letterDate,
    },
    captions: {},
    highlights: (n.highlights || []).slice(0, 3),
    repoUrl,
    quirks: {
      continueCount: Number(summary.quirks?.continueCount || 0),
      bugPanicCount: Number(summary.quirks?.bugPanicCount || 0),
      pleaseHelpCount: Number(summary.quirks?.pleaseHelpCount || 0),
      emDashCount: Number(summary.quirks?.emDashCount || 0),
    },
    totalsRaw: {
      sessions: fmtInt(tot.sessions),
      turns: fmtInt(tot.userTurns),
      tools: partialTools ? partialLabel : fmtInt(tot.toolCalls),
      activeDays: fmtInt(cov.activeDays),
      hours: String(tot.estimatedActiveHours ?? 0),
      streak: fmtInt(rh.longestStreakDays || 0),
    },
  };
  model.letterPages = ranges.map((page, i) => {
    const next = ranges[i + 1];
    const label = (i + 1) + " / " + ranges.length;
    const header = i ? model.continuation : model.letter;
    const title = i && isEn ? header.title.replace(/Page 2$/, "Page " + (i + 1)).replace(/ II$/, " " + (i + 1)) : header.title;
    const item = {
      ...header, ...page, title, independent,
      from: i ? (sample ? label + " · " + sample.subtitle : neutral ? label : label + " · " + leadName) : header.from,
      ...(sample ? { emphasis: demoEmphasis(page.text, sample) } : {}),
      paragraphs: page.text.split(/\n+/).map(p => p.trim()).filter(Boolean),
      nextId: next?.id || null, hasPage2: !!next,
      pageLabel: next ? (isEn ? "CONT'D · PAGE " : "续下页 · ") + label + " →" : "",
    };
    model[page.id] = item;
    return item;
  });
  if (options.hideLetter) delete model.letter;
  delete model.continuation;
  return model;
}

/* ------------------------------------------------------------------ */
/* Canvas primitives                                                  */
/* ------------------------------------------------------------------ */

const QUOTE_FONT = 'Georgia, "Times New Roman", serif';
const NO_LINE_START = new Set(Array.from("，。、！？；：）》」』”’…%,.!?;:)]}〉·"));

export function setFont(ctx, weight, size, family, italic = false) {
  ctx.font = `${italic ? "italic " : ""}${weight} ${size}px ${family}`;
}

function tokenize(str) {
  const out = [];
  const re = /[A-Za-z0-9#$¥￥%.,:/_\-+~@'&*=]+|\s+|./gsu;
  let m;
  while ((m = re.exec(str))) out.push(m[0]);
  return out;
}

export function wrapLines(ctx, str, maxW) {
  const lines = [];
  for (const paraStr of String(str ?? "").split("\n")) {
    let line = "";
    let hung = false;
    for (const tok of tokenize(paraStr)) {
      if (ctx.measureText(tok).width > maxW && tok.length > 1) {
        for (const ch of Array.from(tok)) {
          if (ctx.measureText(line + ch).width > maxW && line) {
            lines.push(line);
            line = ch;
          } else line += ch;
        }
        continue;
      }
      const test = line + tok;
      if (!line || ctx.measureText(test).width <= maxW) {
        line = /^\s+$/.test(tok) && !line ? "" : test;
        hung = false;
      } else if (NO_LINE_START.has(tok[0]) && tok.length === 1 && !hung) {
        line = test;
        hung = true;
      } else if (/^\s+$/.test(tok)) {
        lines.push(line.trimEnd());
        line = "";
      } else {
        lines.push(line.trimEnd());
        line = tok;
        hung = false;
      }
    }
    lines.push(line.trimEnd());
  }
  for (let i = 0; i < lines.length - 1; i++) {
    const m = lines[i].match(/[“‘《「『（(]+$/u);
    if (m && m[0].length < lines[i].length) {
      lines[i] = lines[i].slice(0, -m[0].length);
      lines[i + 1] = m[0] + lines[i + 1];
    }
  }
  return lines;
}

/** Single-line text at a baseline. Supports manual letter spacing (Safari-safe). Returns drawn width. */
export function text(ctx, str, x, y, { size = 14, weight = 400, family = SANS, color, align = "left", spacing = 0, maxW = 0, italic = false } = {}) {
  let s = String(str ?? "");
  let fs = size;
  setFont(ctx, weight, fs, family, italic);
  if (maxW > 0) {
    const width = () => ctx.measureText(s).width + spacing * Math.max(0, Array.from(s).length - 1);
    while (width() > maxW && fs > 10) {
      fs -= 1;
      setFont(ctx, weight, fs, family, italic);
    }
    if (width() > maxW) {
      let chars = Array.from(s);
      while (chars.length > 1 && width() > maxW) {
        chars.pop();
        s = `${chars.join("")}…`;
      }
    }
  }
  if (color) ctx.fillStyle = color;
  if (!spacing) {
    ctx.textAlign = align;
    ctx.fillText(s, x, y);
    ctx.textAlign = "left";
    return ctx.measureText(s).width;
  }
  const chars = Array.from(s);
  const total = chars.reduce((w, c) => w + ctx.measureText(c).width, 0) + spacing * (chars.length - 1);
  let cx = align === "right" ? x - total : align === "center" ? x - total / 2 : x;
  ctx.textAlign = "left";
  for (const c of chars) {
    ctx.fillText(c, cx, y);
    cx += ctx.measureText(c).width + spacing;
  }
  return total;
}

export function measure(ctx, str, size, weight, family, spacing = 0, italic = false) {
  setFont(ctx, weight, size, family, italic);
  const chars = Array.from(String(str ?? ""));
  return ctx.measureText(String(str ?? "")).width + spacing * Math.max(0, chars.length - 1);
}

/** Wrapped paragraph; `top` is the top of the first line box. Returns bottom y. */
export function para(ctx, str, x, top, w, { size = 14, lh = 1.6, weight = 400, family = SANS, color, align = "left", maxLines = 0, italic = false, dry = false } = {}) {
  setFont(ctx, weight, size, family, italic);
  let lines = wrapLines(ctx, str, w).filter((l, i, arr) => l || i < arr.length - 1);
  if (!String(str ?? "").trim()) return top;
  if (maxLines && lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(last + "…").width > w) last = last.slice(0, -1);
    lines[maxLines - 1] = last + "…";
  }
  const lineH = size * lh;
  if (!dry) {
    if (color) ctx.fillStyle = color;
    ctx.textAlign = align;
    const ax = align === "center" ? x + w / 2 : align === "right" ? x + w : x;
    lines.forEach((l, i) => ctx.fillText(l, ax, top + i * lineH + lineH / 2 + size * 0.35));
    ctx.textAlign = "left";
  }
  return top + lines.length * lineH;
}

export function rule(ctx, x1, x2, y, color, width = 0.75, dash = null) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

export function vrule(ctx, x, y1, y2, color, width = 0.75) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y1);
  ctx.lineTo(x, y2);
  ctx.stroke();
  ctx.restore();
}

export function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
}

function leaderDots(ctx, x1, x2, y, color) {
  if (x2 - x1 < 8) return;
  ctx.save();
  ctx.fillStyle = color;
  for (let x = x1 + 3; x < x2 - 2; x += 4.5) {
    ctx.beginPath();
    ctx.arc(x, y, 0.75, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function ctxScale(ctx) {
  const m = ctx.getTransform ? ctx.getTransform() : null;
  return m ? Math.hypot(m.a, m.b) || 1 : 1;
}

export function erodeInk(ctx, pal, seed, radius, count) {
  if (pal.noErode || pal.edge === "ink") return;
  ctx.globalAlpha = 1;
  ctx.fillStyle = pal.paper;
  for (const pt of erodeDots(seed, radius, count)) {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawSeal(ctx, cx, cy, r, word, pal, rot = -0.16, lang = "zh", year = "") {
  const spec = getSkinSpec(pal);
  const hooks = getThemeHooks(spec.id);
  if (hooks?.drawSeal) {
    hooks.drawSeal(ctx, cx, cy, r, word, pal, rot, lang, spec, year);
    return;
  }
  const k = r / 47;
  const wordSpec = getSealWordSpec(word, lang);

  if (spec.sealStyle === "terminal") {
    const bw = 114;
    const bh = 66;
    ctx.save();
    ctx.translate(cx - 10 * k, cy + 2 * k);
    ctx.scale(k, k);
    ctx.fillStyle = pal.paperSub;
    rrect(ctx, -bw / 2, -bh / 2, bw, bh, 3);
    ctx.fill();
    ctx.strokeStyle = pal.accent2;
    ctx.lineWidth = 1.8;
    rrect(ctx, -bw / 2, -bh / 2, bw, bh, 3);
    ctx.stroke();
    ctx.lineWidth = 0.75;
    rrect(ctx, -bw / 2 + 3.5, -bh / 2 + 3.5, bw - 7, bh - 7, 1.5);
    ctx.stroke();
    rule(ctx, -bw / 2 + 4, bw / 2 - 4, -bh / 2 + 17, pal.hair, 0.75);
    text(ctx, "EXIT 0 // TTY0", 0, -bh / 2 + 12.5, { size: 7.5, weight: 700, family: MONO, color: pal.inkMuted, align: "center", spacing: 0.6 });
    text(ctx, `[ ${word} ]`, 0, 7, {
      size: wordSpec.isLatin ? 13 : 15,
      weight: 800,
      family: MONO,
      color: pal.accent,
      align: "center",
      maxW: bw - 14,
    });
    text(ctx, "rc=0 · clean", 0, bh / 2 - 8, { size: 8, weight: 600, family: MONO, color: pal.accent2, align: "center" });
    ctx.restore();
    return;
  }

  const arcSpec = getSealArcSpec(lang);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(k, k);
  ctx.globalAlpha = 0.92;
  ctx.strokeStyle = pal.accent;
  ctx.fillStyle = pal.accent;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, 46.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 41.5, 0, Math.PI * 2);
  ctx.stroke();
  arcSpec.chars.forEach((c, i) => {
    ctx.save();
    ctx.rotate(((arcSpec.start + i * arcSpec.step) * Math.PI) / 180);
    text(ctx, c, 0, arcSpec.y, {
      size: arcSpec.size,
      weight: 700,
      family: SANS,
      align: "center",
    });
    ctx.restore();
  });
  text(ctx, word, 0, wordSpec.y, {
    size: wordSpec.size,
    weight: 900,
    family: wordSpec.isLatin ? SANS : SERIF,
    align: "center",
    spacing: wordSpec.spacing,
    maxW: 72,
  });
  text(ctx, "★", 0, 33, {
    size: 12,
    weight: 400,
    family: SANS,
    align: "center",
  });
  erodeInk(ctx, pal, word, 47, 40);
  ctx.restore();
}

/** Square stamp (letter signature & awards) — adapts to all skins. */
export function drawSquareSeal(ctx, pal, cx, cy, size, lines, rotDeg = -6) {
  const spec = getSkinSpec(pal);
  const hooks = getThemeHooks(spec.id);
  if (hooks?.drawSquareSeal) {
    hooks.drawSquareSeal(ctx, pal, cx, cy, size, lines, rotDeg, spec);
    return;
  }
  const h = size / 2;
  const fs = sealFontSize(lines, size);
  const latin = isLatinSeal(lines);
  ctx.save();
  ctx.translate(cx, cy);
  if (spec.id === "ink") {
    ctx.fillStyle = pal.paperSub;
    rrect(ctx, -h, -h, size, size, 2);
    ctx.fill();
    ctx.strokeStyle = pal.accent2;
    ctx.lineWidth = 1.6;
    rrect(ctx, -h, -h, size, size, 2);
    ctx.stroke();
    const n = lines.length;
    lines.forEach((l, i) => {
      text(ctx, l, 0, (i - (n - 1) / 2) * fs * 1.05 + fs * 0.34, {
        size: fs * 0.9,
        weight: 800,
        family: MONO,
        color: pal.accent2,
        align: "center",
        maxW: size - 8,
      });
    });
    ctx.restore();
    return;
  }

  ctx.rotate((rotDeg * Math.PI) / 180);
  ctx.globalAlpha = 0.92;
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 2;
  rrect(ctx, -h, -h, size, size, 4);
  ctx.stroke();
  ctx.lineWidth = 0.8;
  rrect(ctx, -h + 4, -h + 4, size - 8, size - 8, 2.5);
  ctx.stroke();
  const n = lines.length;
  lines.forEach((l, i) => {
    text(ctx, l, 0, (i - (n - 1) / 2) * fs * 1.08 + fs * 0.36, {
      size: fs,
      weight: 900,
      family: latin ? SANS : SERIF,
      color: pal.accent,
      align: "center",
      spacing: latin ? 0.3 : 0,
      maxW: size - 12,
    });
  });
  erodeInk(ctx, pal, lines.join(""), h, Math.round(size * 0.5));
  ctx.restore();
}

function drawPostmark(ctx, pal, cx, cy, year, subText = "年终回信") {
  const spec = getSkinSpec(pal);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-8 * Math.PI) / 180);
  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = pal.inkMuted;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 30, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.arc(0, 0, 25.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.lineCap = "round";
  if (typeof Path2D !== "undefined") ctx.stroke(new Path2D(POSTMARK_WAVES));
  text(ctx, "★", 0, -10, { size: 9, family: spec.fonts.meta, color: pal.inkMuted, align: "center" });
  text(ctx, year, 0, 6, { size: 15, weight: 800, family: spec.fonts.num, italic: spec.numItalic, color: pal.inkMuted, align: "center" });
  const isAsciiSub = /^[A-Za-z0-9\s\-·]+$/.test(String(subText || ""));
  text(ctx, subText, 0, 19, { size: isAsciiSub ? 6.8 : 8.5, weight: 700, family: spec.fonts.body, color: pal.inkMuted, align: "center", maxW: 38 });
  ctx.restore();
}

function drawBarcode(ctx, x, y, w, h, seed, color) {
  const { bars, total } = barcodeBars(seed);
  const u = w / total;
  ctx.save();
  ctx.fillStyle = color;
  for (const b of bars) ctx.fillRect(x + b.x * u, y, Math.max(0.6, b.w * u - 0.15), h);
  ctx.restore();
}

export function noisePattern(ctx, pal, seed = 7) {
  const tile = document.createElement("canvas");
  tile.width = 160;
  tile.height = 160;
  const t = tile.getContext("2d");
  const img = t.createImageData(160, 160);
  const rnd = mulberry32(seed);
  const [r, g, b] = pal.noise;
  for (let i = 0; i < img.data.length; i += 4) {
    const v = rnd();
    img.data[i] = r;
    img.data[i + 1] = g;
    img.data[i + 2] = b;
    img.data[i + 3] = Math.round((v > 0.985 ? v * 2.4 : v * v * 0.9) * pal.noiseAlpha * 255);
  }
  t.putImageData(img, 0, 0);
  return ctx.createPattern(tile, "repeat");
}

function paperPath(ctx, w, h, pal) {
  if (pal.edge === "serrated") {
    const n = Math.round(w / 15);
    const p = w / n;
    const d = 7.5;
    ctx.beginPath();
    ctx.moveTo(0, d);
    for (let i = 0; i < n; i++) {
      ctx.lineTo(i * p + p / 2, 0);
      ctx.lineTo((i + 1) * p, d);
    }
    ctx.lineTo(w, h - d);
    for (let i = n - 1; i >= 0; i--) {
      ctx.lineTo(i * p + p / 2, h);
      ctx.lineTo(i * p, h - d);
    }
    ctx.closePath();
  } else {
    const rad = getSkinSpec(pal).cardRadius ?? 8;
    rrect(ctx, 0, 0, w, h, rad);
  }
}

/** Desk background (vignette / grid + grain) — shared by PNG exports and 9:16 video backdrop. */
export function paintDesk(ctx, W, H, pal, grain) {
  ctx.fillStyle = pal.desk;
  ctx.fillRect(0, 0, W, H);
  const hooks = getThemeHooks(pal.id);
  if (hooks?.paintDesk) {
    hooks.paintDesk(ctx, W, H, pal);
  } else if (pal.edge === "ink") {
    const vg = ctx.createRadialGradient(W * 0.5, H * 0.35, W * 0.1, W / 2, H / 2, Math.max(W, H) * 0.85);
    vg.addColorStop(0, "rgba(63, 185, 80, 0.05)");
    vg.addColorStop(1, "rgba(0, 0, 0, 0.45)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  } else {
    const vg = ctx.createRadialGradient(W / 2, H * 0.42, W * 0.2, W / 2, H / 2, Math.max(W, H) * 0.8);
    vg.addColorStop(0, "rgba(255,252,240,0.35)");
    vg.addColorStop(1, "rgba(90,70,40,0.10)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.fillStyle = grain || noisePattern(ctx, pal, 11);
  ctx.fillRect(0, 0, W, H);
}

/**
 * Creates the canvas, paints (optional) desk + paper (shadow, grain, skin treatment) and returns
 * a context whose transform maps the reference card space (cardW×cardH) onto the export.
 */
function createStage(W, H, cardW, cardH, pal, { desk = true, scale = 1.88 } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const S = scale;
  const ox = (W - cardW * S) / 2;
  const oy = (H - cardH * S) / 2;
  const grain = noisePattern(ctx, pal, 11);
  const hooks = getThemeHooks(pal.id);

  if (desk) paintDesk(ctx, W, H, pal, grain);

  // Paper with ambient shadow (or art-theme custom offset shadow)
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(S, S);
  if (hooks?.paintPaperShadow) {
    hooks.paintPaperShadow(ctx, cardW, cardH, pal);
  } else {
    ctx.shadowColor = pal.shadowColor || (pal.edge === "serrated" ? "rgba(60, 42, 18, 0.20)" : "rgba(0, 0, 0, 0.64)");
    ctx.shadowBlur = pal.shadowBlur ?? 48;
    ctx.shadowOffsetY = pal.shadowOffsetY ?? 22;
  }
  ctx.fillStyle = pal.paper;
  paperPath(ctx, cardW, cardH, pal);
  ctx.fill();
  ctx.restore();

  // Grain / inner surface texture inside paper
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(S, S);
  paperPath(ctx, cardW, cardH, pal);
  ctx.clip();
  if (hooks?.paintPaperSurface) {
    hooks.paintPaperSurface(ctx, cardW, cardH, pal);
  } else if (pal.edge === "ink") {
    const g1 = ctx.createRadialGradient(cardW * 0.85, 0, 10, cardW * 0.85, 0, cardW * 0.9);
    g1.addColorStop(0, "rgba(63, 185, 80, 0.06)");
    g1.addColorStop(1, "rgba(63, 185, 80, 0)");
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, cardW, cardH);
    ctx.fillStyle = "rgba(255, 255, 255, 0.018)";
    for (let sy = 30; sy < cardH; sy += 4) {
      ctx.fillRect(0, sy, cardW, 1);
    }
    ctx.fillStyle = pal.chromeBar || "#1B2028";
    ctx.fillRect(0, 0, cardW, 27);
    rule(ctx, 0, cardW, 27, "rgba(230, 237, 243, 0.13)", 1);
    [
      [19, "#FF5F56"],
      [34, "#FFBD2E"],
      [49, "#27C93F"],
    ].forEach(([dx, dc]) => {
      ctx.beginPath();
      ctx.fillStyle = dc;
      ctx.arc(dx, 13.5, 4.6, 0, Math.PI * 2);
      ctx.fill();
    });
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, cardH);
    g.addColorStop(0, "rgba(255,255,255,0.25)");
    g.addColorStop(1, "rgba(150,120,70,0.05)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cardW, cardH);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = grain;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // Edge borders per skin
  if (hooks?.paintPaperEdge) {
    hooks.paintPaperEdge(ctx, ox, oy, S, cardW, cardH, pal);
  } else if (pal.edge === "ink") {
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(S, S);
    rrect(ctx, 0.5, 0.5, cardW - 1, cardH - 1, 8);
    ctx.strokeStyle = "rgba(230, 237, 243, 0.16)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  ctx.setTransform(S, 0, 0, S, ox, oy);
  ctx.textBaseline = "alphabetic";
  return { canvas, ctx };
}

const PX = 34;

function drawHeadFoot(ctx, pal, M, cardW, cardH, cardId) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const hooks = getThemeHooks(spec.id);
  const hd = getViewHeader(M, cardId);
  const x0 = PX;
  const x1 = cardW - PX;

  if (hooks?.drawHead) {
    hooks.drawHead(ctx, pal, hd, x0, x1, cardW, spec);
  } else if (spec.id === "ink") {
    text(ctx, hd.windowTitle, cardW / 2, 17.5, { size: 11, weight: 600, family: MONO, color: pal.inkSec, align: "center" });
    text(ctx, "80×24", cardW - 16, 17.5, { size: 10, weight: 600, family: MONO, color: pal.inkMuted, align: "right" });
    const by = 49;
    const pW = text(ctx, "$ ", x0, by, { size: 13, weight: 800, family: MONO, color: pal.accent2 });
    text(ctx, hd.kickerText, x0 + pW, by, { size: 12.5, weight: 700, family: MONO, color: pal.ink, maxW: (x1 - x0) * 0.56 });
    text(ctx, hd.rightText, x1, by, { size: 12, weight: 600, family: MONO, color: pal.inkMuted, align: "right", maxW: (x1 - x0) * 0.38 });
    rule(ctx, x0, x1, 60, pal.rule, 1, [4, 4]);
  } else {
    const by = 46;
    const wNo = text(ctx, hd.noText, x0, by, { size: 13, weight: 800, family: NUM, color: pal.accent });
    text(ctx, hd.kickerText, x0 + wNo + 10, by, { size: 12, weight: 600, family: MONO, color: pal.ink, spacing: 1.2, maxW: (x1 - x0) * 0.44 });
    text(ctx, hd.rightText, x1, by, { size: 12, weight: 500, family: MONO, color: pal.inkMuted, align: "right", spacing: 1, maxW: (x1 - x0) * 0.46 });
    rule(ctx, x0, x1, 57, pal.ink, 1.4);
    rule(ctx, x0, x1, 60.5, pal.ink, 0.6);
  }

  const fy = cardH - 27;
  if (ui.accentRule) {
    rule(ctx, x0, x1, cardH - 45, pal.accent, 1.6);
  } else if (spec.id === "ink") {
    rule(ctx, x0, x1, cardH - 45, pal.rule, 1, [4, 4]);
  } else {
    rule(ctx, x0, x1, cardH - 45, pal.rule, 0.75);
  }
  const footFam = ui.footFont || MONO;
  text(ctx, spec.id === "ink" && !M.isDemo ? `-- ${M.footLeft} --` : M.footLeft, x0, fy, {
    size: 11.5,
    weight: 500,
    family: footFam,
    color: pal.inkMuted,
    maxW: M.footRight ? (x1 - x0) * 0.44 : (x1 - x0),
  });
  if (M.footRight) {
    text(ctx, M.footRight, x1, fy, {
      size: 11,
      weight: 600,
      family: footFam,
      color: pal.inkSec,
      align: "right",
      maxW: (x1 - x0) * 0.56,
    });
  }
}

/* ---------------- Section helpers ---------------- */

function termTitlePara(ctx, pal, str, x, top, w, size, lh, weight, maxLines = 0) {
  const full = `> ${String(str ?? "")}`;
  setFont(ctx, weight, size, MONO);
  let lines = wrapLines(ctx, full, w - size * 0.6).filter((l, i, arr) => l || i < arr.length - 1);
  if (!lines.length) return top;
  if (maxLines && lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(last + "…").width > w - size * 0.6) last = last.slice(0, -1);
    lines[maxLines - 1] = last + "…";
  }
  const lineH = size * lh;
  lines.forEach((l, i) => {
    const by = top + i * lineH + lineH / 2 + size * 0.35;
    if (i === 0 && l.startsWith("> ")) {
      ctx.fillStyle = pal.accent;
      const pw = ctx.measureText("> ").width;
      ctx.fillText("> ", x, by);
      ctx.fillStyle = pal.ink;
      ctx.fillText(l.slice(2), x + pw, by);
    } else {
      ctx.fillStyle = pal.ink;
      ctx.fillText(l, x, by);
    }
    if (i === lines.length - 1) {
      const endX = x + ctx.measureText(l).width + 4;
      ctx.save();
      ctx.globalAlpha = 0.78;
      ctx.fillStyle = pal.accent2;
      ctx.fillRect(endX, by - 2.5, Math.max(8, size * 0.44), 3);
      ctx.restore();
    }
  });
  return top + lines.length * lineH;
}

function secTitle(ctx, pal, title, sub, x, y, w, f, lite = 0) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const hooks = getThemeHooks(spec.id);
  const size = spec.id === "ink" ? 26 : 30;
  let b;
  if (hooks?.drawSecTitle) {
    b = hooks.drawSecTitle(ctx, pal, title, x, y, w, size, spec);
  } else if (spec.id === "ink") {
    b = termTitlePara(ctx, pal, title, x, y, w, size, 1.22, spec.secTitleWeight);
  } else {
    const dispTitle = ui.uppercaseEn && /^[\x20-\x7E]+$/.test(title) ? title.toUpperCase() : title;
    b = para(ctx, dispTitle, x, y, w, {
      size,
      lh: 1.18,
      weight: spec.secTitleWeight,
      family: spec.fonts.secTitle,
      color: pal.ink,
    });
  }
  if (sub && lite < 2) {
    b = para(ctx, sub, x, b + 5, w, {
      size: 13,
      lh: 1.5,
      weight: 400,
      family: spec.fonts.body,
      italic: spec.subItalic,
      color: pal.inkSec,
    });
  }
  return b;
}

function labelRule(ctx, pal, label, x, y, w) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const disp = spec.id === "ink" ? `# ${label}` : label;
  const lw = text(ctx, disp, x, y + 12, {
    size: 12.5,
    weight: ui.labelWeight,
    family: spec.fonts.meta,
    italic: ui.metaItalic,
    color: spec.id === "ink" ? pal.accent2 : pal.ink,
    spacing: 1,
  });
  rule(ctx, x + lw + 10, x + w, y + 8, ui.ruleBorder ? pal.rule : pal.hair, ui.ruleBorder ? 1.4 : 0.75);
  return y + 16;
}

/* ---------------- Live Video Motion Helpers (no-op when anim == null) ---------------- */

function expAnimClamp(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function expAnimEaseOut(t) {
  const x = expAnimClamp(t);
  return 1 - Math.pow(1 - x, 3);
}

/** Genuine analytical damped harmonic spring (Remotion-grade organic overshoot). */
function expAnimSpring(elapsedSec, { stiffness = 190, damping = 15, mass = 1 } = {}) {
  if (elapsedSec <= 0) return 0;
  if (elapsedSec >= 1.6) return 1;
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * w0 * elapsedSec);
    return 1 - decay * (Math.cos(wd * elapsedSec) + ((zeta * w0) / wd) * Math.sin(wd * elapsedSec));
  }
  const decay = Math.exp(-w0 * elapsedSec);
  return 1 - decay * (1 + w0 * elapsedSec);
}

export function expAnimProg(anim, delay = 0, dur = 0.42) {
  if (!anim) return 1;
  const speed = anim.paceScale || 1;
  return expAnimEaseOut((anim.lt - delay * speed) / Math.max(0.06, dur * speed));
}

function expAnimSp(anim, delay = 0, opts = {}) {
  if (!anim) return 1;
  const speed = anim.paceScale || 1;
  const stiffness = opts.stiffness ?? (anim.springStiff || 195);
  const damping = opts.damping ?? (anim.springDamp || 15);
  return expAnimSpring((anim.lt - delay * speed) / Math.max(0.55, speed), { stiffness, damping });
}

/** Animates numbers inside formatted strings ("1.42B", "$2,847", "62%", "1,240") while preserving format. */
function expAnimNum(anim, str, delay = 0, dur = 0.72) {
  const raw = String(str ?? "");
  if (!anim) return raw;
  const p = expAnimProg(anim, delay, dur);
  if (p >= 0.995) return raw;
  return raw.replace(/\d[\d,]*(?:\.\d+)?/, (m) => {
    const hasComma = m.includes(",");
    const dotIdx = m.indexOf(".");
    const dec = dotIdx >= 0 ? m.length - dotIdx - 1 : 0;
    const target = Number(m.replace(/,/g, ""));
    if (!Number.isFinite(target)) return m;
    const cur = target * p;
    if (dec > 0) {
      const fixed = cur.toFixed(dec);
      if (!hasComma) return fixed;
      const [ip, fp] = fixed.split(".");
      return `${Number(ip).toLocaleString("en-US")}.${fp}`;
    }
    const rounded = Math.round(cur);
    return hasComma ? rounded.toLocaleString("en-US") : String(rounded);
  });
}

/** Animates HH:MM clock string ("03:42") rolling cleanly into place. */
function expAnimTime(anim, str, delay = 0, dur = 0.65) {
  const raw = String(str ?? "");
  if (!anim) return raw;
  const p = expAnimProg(anim, delay, dur);
  if (p >= 0.995) return raw;
  const match = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return raw;
  const th = Number(match[1]);
  const tm = Number(match[2]);
  const curH = Math.round(th * p);
  const curM = Math.round(tm * Math.min(1, p * 1.15));
  return `${String(curH).padStart(2, "0")}:${String(curM).padStart(2, "0")}`;
}

/** Wraps a painted sub-element with live opacity, slide, rotation, or spring scale (zero-cost when !anim). */
export function expAnimWrap(ctx, anim, delay, opts, fn) {
  if (!anim) return fn();
  const { dy = 16, dx = 0, scaleFrom = 1, rotFrom = 0, ox = 0, oy = 0, dur = 0.42, useSpring = false, stiffness, damping } = opts || {};
  const t = useSpring ? expAnimSp(anim, delay, { stiffness, damping }) : expAnimProg(anim, delay, dur);
  const alpha = expAnimProg(anim, delay, Math.min(0.22, dur * 0.65));
  if (alpha <= 0.004) return;
  const s = scaleFrom + (1 - scaleFrom) * t;
  const r = rotFrom * (1 - t);
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (dx || dy) ctx.translate(dx * (1 - t), dy * (1 - t));
  if (s !== 1 || r !== 0) {
    ctx.translate(ox, oy);
    if (r !== 0) ctx.rotate(r);
    if (s !== 1) ctx.scale(s, s);
    ctx.translate(-ox, -oy);
  }
  fn();
  ctx.restore();
}

/**
 * Weighted seal impression animation (沉稳按印) for themes that define `hooks.sealPress`.
 * - `anim == null`: calls `fn()` directly (static PNGs remain 100% byte-identical).
 * - Themes without `hooks.sealPress`: falls back transparently to `expAnimWrap`.
 */
export function expSealPress(ctx, anim, delay, cx, cy, half, pal, legacyOpts, fn) {
  if (!anim) return fn();
  const cfg = getThemeHooks(pal)?.sealPress;
  if (!cfg) return expAnimWrap(ctx, anim, delay, legacyOpts, fn);
  const speed = anim.paceScale || 1;
  const ltRel = anim.lt - delay * speed;
  if (ltRel <= 0) return;
  const land = (cfg.land || 0.24) * speed;
  const settle = (cfg.settle || 0.12) * speed;
  const scaleFrom = cfg.scaleFrom ?? 1.16;
  const squash = cfg.squash ?? 0.985;
  let s;
  let alpha;
  if (ltRel <= land) {
    const a = expAnimClamp(ltRel / Math.max(0.04, land));
    s = scaleFrom + (squash - scaleFrom) * (a * a);
    alpha = expAnimClamp(a / 0.6);
  } else {
    const b = expAnimClamp((ltRel - land) / Math.max(0.04, settle));
    s = squash + (1 - squash) * (1 - Math.pow(1 - b, 4));
    alpha = 1;
  }
  if (alpha <= 0.004) return;
  if (cfg.halo && ltRel > land) {
    const h = (ltRel - land) / (0.55 * speed);
    if (h > 0 && h < 1) {
      const rot = cfg.haloRot ?? -0.045;
      ctx.save();
      ctx.translate(cx, cy);
      if (rot) ctx.rotate(rot);
      ctx.strokeStyle = pal?.accent || "#A8321F";
      ctx.lineWidth = 2;
      const r1 = half * (1.04 + 0.30 * h);
      ctx.globalAlpha = 0.30 * (1 - h);
      ctx.strokeRect(-r1, -r1, r1 * 2, r1 * 2);
      const r2 = half * (1.02 + 0.16 * h);
      ctx.lineWidth = 1.2;
      ctx.globalAlpha = 0.18 * (1 - h);
      ctx.strokeRect(-r2, -r2, r2 * 2, r2 * 2);
      ctx.restore();
    }
  }
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (s !== 1) {
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.translate(-cx, -cy);
  }
  fn();
  ctx.restore();
}

function trio(ctx, pal, items, x, y, w, { compact = false, anim = null, animDelay = 0.56 } = {}) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const h = compact ? 70 : 76;
  const numY = compact ? y + 38 : y + 42;
  const lblY = compact ? y + 57 : y + 62;
  const numSz = compact ? 30 : 32;
  const ruleW = ui.trioRuleW;
  const rp = expAnimProg(anim, animDelay - 0.08, 0.34);
  if (rp > 0.01) {
    rule(ctx, x, x + w * rp, y, ui.accentRule ? pal.accent : pal.rule, ruleW);
    if (ui.trioDoubleTopRule) rule(ctx, x, x + w * rp, y + 3, pal.hair, 0.6);
    rule(ctx, x, x + w * rp, y + h, ui.accentRule ? pal.accent : pal.rule, ruleW);
  }
  const cw = w / items.length;
  items.forEach((it, i) => {
    const d = animDelay + i * 0.11;
    const cx = x + i * cw + (i === 0 ? 0 : 16);
    expAnimWrap(ctx, anim, d, { dy: 14, dur: 0.38 }, () => {
      if (i > 0) vrule(ctx, x + i * cw, y + ui.trioVInset, y + h - ui.trioVInset, ui.ruleBorder ? pal.rule : pal.hair, ruleW);
      const dispN = expAnimNum(anim, it.n, d + 0.04, 0.68);
      const wn = text(ctx, dispN, cx, numY, {
        size: numSz,
        weight: ui.boldWeight,
        family: spec.fonts.num,
        italic: spec.numItalic,
        color: pal.ink,
        spacing: -0.6,
        maxW: cw - (it.u ? 38 : 18),
      });
      if (it.u) text(ctx, it.u, cx + wn + 4, numY, { size: compact ? 12 : 13, weight: 600, family: spec.fonts.body, color: pal.inkSec });
      text(ctx, it.l, cx, lblY, { size: compact ? 11.5 : 12, weight: 500, family: spec.fonts.body, italic: spec.subItalic, color: pal.inkMuted, maxW: cw - 18 });
    });
  });
  return y + h;
}

/**
 * Polymorphic progress bar:
 * - receipt: crisp solid track + fill
 * - ink: discrete terminal block segments
 * - acid / risograph / guofeng attach custom bar renderers via themes-art.js.
 */
function drawSkinBar(ctx, pal, x, y, totalW, h, ratio, fillColor, { isLead = false, round = 0, keepColor = false } = {}) {
  const spec = getSkinSpec(pal);
  const hooks = getThemeHooks(spec.id);
  const rClamped = Math.max(0, Math.min(1, Number(ratio) || 0));
  const fillW = Math.max(4, totalW * rClamped);

  if (hooks?.drawSkinBar) {
    hooks.drawSkinBar(ctx, pal, x, y, totalW, h, fillW, fillColor, { isLead, round, spec, keepColor });
    return;
  }

  if (spec.barStyle === "segmented") {
    const bh = Math.max(5, h);
    const cellW = 5;
    const gap = 2;
    const activeCol = keepColor && fillColor ? fillColor : (isLead ? pal.accent : fillColor === pal.ink ? pal.accent2 : fillColor);
    for (let cx = x; cx < x + totalW - 0.5; cx += cellW + gap) {
      const cw = Math.min(cellW, x + totalW - cx);
      ctx.fillStyle = pal.track;
      ctx.fillRect(cx, y, cw, bh);
      if (cx - x < fillW) {
        ctx.fillStyle = activeCol;
        ctx.fillRect(cx, y, Math.min(cw, x + fillW - cx), bh);
      }
    }
    return;
  }

  ctx.fillStyle = pal.track;
  if (round > 0) {
    rrect(ctx, x, y, totalW, h, round);
    ctx.fill();
    ctx.fillStyle = fillColor;
    rrect(ctx, x, y, fillW, h, round);
    ctx.fill();
  } else {
    ctx.fillRect(x, y, totalW, h);
    ctx.fillStyle = fillColor;
    ctx.fillRect(x, y, fillW, h);
  }
}

/* ------------------------------------------------------------------ */
/* Card painters (reference 540×720). Each returns { bottom, gaps }.  */
/* ------------------------------------------------------------------ */

function gapper(f, extra) {
  const st = { n: 0 };
  st.g = (base) => {
    st.n += 1;
    return base * f + extra;
  };
  return st;
}

function drawCoverSbtiTicketBand(ctx, pal, M, y, anim = null) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const hooks = getThemeHooks(spec.id);
  const mpal = sbtiGetMascotPal(spec.id);
  const sb = M.sbti;
  const insetX = ui.sbtiBandInsetX || 0;
  const bx = insetX;
  const bw = CARD_W - insetX * 2;
  const bh = 94;
  const ny = y + bh / 2;
  const nr = 9;
  const fillCol = mpal.bandFill;
  const inkCol = mpal.bandInk;
  const codeCol = mpal.bandCode || inkCol;
  const borderCol = mpal.bandBorder || null;
  const tagBg = mpal.bandTagBg || inkCol;
  const tagFg = mpal.bandTagInk || fillCol;
  const haloCol = mpal.bandHalo || pal.paper;
  const bandP = expAnimProg(anim, 0.34, 0.42);
  if (anim && bandP <= 0.005) return y + bh;

  // Ticket silhouette path (exact twin of DOM SVG, no right stub)
  const traceTicket = () => {
    ctx.beginPath();
    ctx.moveTo(bx, y);
    ctx.lineTo(bx + bw, y);
    ctx.lineTo(bx + bw, ny - nr);
    ctx.arc(bx + bw, ny, nr, -Math.PI / 2, Math.PI / 2, true);
    ctx.lineTo(bx + bw, y + bh);
    ctx.lineTo(bx, y + bh);
    ctx.lineTo(bx, ny + nr);
    ctx.arc(bx, ny, nr, Math.PI / 2, -Math.PI / 2, true);
    ctx.closePath();
  };

  ctx.save();
  if (anim && bandP < 0.999) {
    ctx.beginPath();
    ctx.rect(bx - 4, y - 10, (bw + 8) * bandP, bh + 20);
    ctx.clip();
  }
  ctx.save();
  traceTicket();
  ctx.fillStyle = fillCol;
  ctx.fill();
  ctx.clip();

  // Per-skin band craft textures & crisp contrast borders
  if (hooks?.drawCoverBandOverlay) {
    hooks.drawCoverBandOverlay(ctx, pal, bx, y, bw, bh, mpal);
  } else if (spec.id === "receipt") {
    ctx.strokeStyle = "rgba(251, 246, 234, 0.24)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(bx, y + 3.5);
    ctx.lineTo(bx + bw, y + 3.5);
    ctx.moveTo(bx, y + bh - 3.5);
    ctx.lineTo(bx + bw, y + bh - 3.5);
    ctx.stroke();
  } else if (spec.id === "ink") {
    ctx.fillStyle = "rgba(255, 255, 255, 0.025)";
    for (let sy = y + 2; sy < y + bh; sy += 3) ctx.fillRect(bx, sy, bw, 1);
  }
  ctx.restore();

  // Crisp outer stroke for framed skins
  if (ui.sbtiBandFramed && borderCol) {
    ctx.save();
    traceTicket();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = ui.sbtiBandBorderW || 1.5;
    ctx.stroke();
    ctx.restore();
  }

  // Vertically centered die-cut mascot sticker on left (springs in, blinks & nods on beat!)
  const mascotSz = 82;
  const mascotX = bx + (insetX ? 16 : 22);
  const mascotY = y + (bh - mascotSz) / 2;
  const mSp = expAnimSp(anim, 0.44, { stiffness: 220, damping: 13 });
  const mAlpha = expAnimProg(anim, 0.44, 0.16);
  const mEnergy = anim ? (anim.energy ?? 1) : 0;
  const mBeat = anim ? (anim.beatPulse || 0) : 0;
  const mWobble = anim ? Math.sin(anim.lt * 3.1) * 3.2 * mEnergy + mBeat * 4.2 * mEnergy : 0;
  const mBob = anim ? -Math.abs(Math.sin(anim.lt * 3.1)) * 2.4 * mEnergy - mBeat * 4.0 * mEnergy : 0;
  const mSqX = anim ? mSp * (1 + mBeat * 0.055 * mEnergy) : 1;
  const mSqY = anim ? mSp * (1 - mBeat * 0.045 * mEnergy) : 1;
  if (mAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha *= mAlpha;
    sbtiDrawMascot(ctx, sb.code, mascotX, mascotY, mascotSz, spec.id, {
      sticker: true,
      tilt: -4 + mWobble,
      haloColor: haloCol,
      blink: anim ? (anim.blink || 0) : 0,
      scaleX: mSqX,
      scaleY: mSqY,
      bobY: mBob,
    });
    ctx.restore();
  }

  // Main text block (right of mascot, full remaining width — no right stub)
  const tx = mascotX + mascotSz + 16;
  const availW = bx + bw - tx - (insetX ? 18 : 24);

  expAnimWrap(ctx, anim, 0.48, { dx: 14, dy: 0, dur: 0.34 }, () => {
    ctx.save();
    ctx.globalAlpha *= ui.sbtiBandKickerAlpha || 0.84;
    text(ctx, sb.coverBandKicker, tx, y + 21, {
      size: 9.8,
      weight: 800,
      family: MONO,
      color: inkCol,
      spacing: 1.4,
      maxW: availW,
    });
    ctx.restore();
  });

  // Big code (crisp per-skin typography)
  const codeFs = 40;
  const codeBaseY = y + 59;
  const chipLabel = sb.isHidden ? (M.isEn ? "★ HIDDEN" : "★ 隐藏款") : "";
  const chipW = chipLabel ? measure(ctx, chipLabel, 9.5, 900, MONO, 0.5) + 14 : 0;
  const codeMaxW = Math.max(96, availW - (chipW ? chipW + 10 : 0));
  const codeFam = ui.codeFont || MONO;

  let codeW = 0;
  expAnimWrap(ctx, anim, 0.52, { dy: 12, scaleFrom: 0.86, ox: tx + 44, oy: codeBaseY - 14, useSpring: true }, () => {
    if (hooks?.drawCoverBandCodeGhost) {
      hooks.drawCoverBandCodeGhost(ctx, sb, tx, codeBaseY, codeFs, codeFam, codeMaxW);
    }
    codeW = text(ctx, sb.code, tx, codeBaseY, {
      size: codeFs,
      weight: 900,
      family: codeFam,
      italic: !!ui.codeItalic,
      color: codeCol,
      spacing: -1,
      maxW: codeMaxW,
    });
  });

  // High-contrast ★ HIDDEN tag right next to code
  if (chipLabel) {
    const cxChip = tx + Math.min(codeW || measure(ctx, sb.code, codeFs, 900, codeFam, -1), codeMaxW) + 10;
    const cyChip = y + 32;
    expAnimWrap(ctx, anim, 0.62, { scaleFrom: 0.5, ox: cxChip + chipW / 2, oy: cyChip + 10, useSpring: true }, () => {
      ctx.save();
      rrect(ctx, cxChip, cyChip, chipW, 20, ui.pillR);
      ctx.fillStyle = tagBg;
      ctx.fill();
      ctx.restore();
      text(ctx, chipLabel, cxChip + chipW / 2, cyChip + 13.5, {
        size: 9.5,
        weight: 900,
        family: MONO,
        color: tagFg,
        align: "center",
        spacing: 0.4,
        maxW: chipW - 8,
      });
    });
  }

  // Localized SBTI title
  expAnimWrap(ctx, anim, 0.58, { dy: 8, dur: 0.32 }, () => {
    text(ctx, sb.title, tx, y + 81, {
      size: M.isEn ? 14 : 15.5,
      weight: 800,
      family: spec.fonts.display,
      color: inkCol,
      maxW: availW,
    });
  });

  ctx.restore();
  return y + bh;
}

function paintCover(ctx, pal, M, { f, extra, top, w, lite = 0, anim = null }) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const hooks = getThemeHooks(spec.id);
  const x = PX;
  const G = gapper(f, extra);
  const p = M.persona;
  const hasSbti = Boolean(M.sbti && M.sbti.code);
  let y = top;
  const yearWMeas = measure(ctx, M.year, 96, ui.boldWeight, spec.fonts.num, ui.yearSpacing);
  let wy = yearWMeas;
  expAnimWrap(ctx, anim, 0.02, { dy: 22, scaleFrom: 0.92, ox: x + yearWMeas * 0.4, oy: y + 48, useSpring: true }, () => {
    if (hooks?.drawYearGhost) {
      hooks.drawYearGhost(ctx, M.year, x - 3, y + 78, 96, spec.fonts.num, ui.yearSpacing);
    }
    wy = text(ctx, M.year, x - 3, y + 78, {
      size: 96,
      weight: ui.boldWeight,
      family: spec.fonts.num,
      italic: spec.numItalic,
      color: pal.ink,
      spacing: ui.yearSpacing,
    });
  });
  const mastLines =
    hooks?.coverMastLines?.(M.year, M.isEn, p) ||
    (spec.id === "ink" ? ["TTY0", "SESSION", "LOG"] : p.mastStack);
  mastLines.forEach((s, i) =>
    expAnimWrap(ctx, anim, 0.1 + i * 0.06, { dx: 12, dy: 0, dur: 0.3 }, () => {
      text(ctx, s, x + wy + (spec.numItalic ? 16 : 10), y + 46 + i * 15, {
        size: 12,
        weight: 600,
        family: spec.fonts.meta,
        italic: ui.metaItalic,
        color: pal.inkMuted,
        spacing: 1.6,
      });
    })
  );
  // Annual seal slams in with tactile stamp impact (or weighted press for themes with sealPress)
  const sealCx = x + w - 50;
  const sealCy = y + 46;
  expSealPress(ctx, anim, 0.38, sealCx - 2, sealCy + 2, 39, pal, { dy: 0, scaleFrom: 2.15, rotFrom: -0.34, ox: sealCx, oy: sealCy, useSpring: true, stiffness: 250, damping: 16 }, () => {
    const beatS = anim ? 1 + (anim.beatPulse || 0) * 0.03 * (anim.energy ?? 1) : 1;
    ctx.save();
    if (beatS !== 1) {
      ctx.translate(sealCx, sealCy);
      ctx.scale(beatS, beatS);
      ctx.translate(-sealCx, -sealCy);
    }
    drawSeal(ctx, sealCx, sealCy, 47, p.keyword, pal, -0.16, M.lang, M.year);
    ctx.restore();
  });
  y += 90;
  y += G.g(hasSbti ? 10 : 16);

  const useVerticalSlip = Boolean(hooks?.drawCoverVerticalSlip && !M.isEn && p.subtitle && lite < 3);
  const mainW = useVerticalSlip ? w - 98 : w;
  const idStartY = y;

  if (p.ownerTag) {
    const curY = y;
    expAnimWrap(ctx, anim, 0.14, { dx: -12, dy: 0, dur: 0.32 }, () => {
      ctx.fillStyle = spec.id === "ink" ? pal.accent2 : pal.accent;
      ctx.fillRect(x, curY + 2, 2.5, 13);
      text(ctx, p.ownerTag, x + 9, curY + 13, {
        size: 12.5,
        weight: ui.ownerWeight,
        family: ui.ownerFont || spec.fonts.body,
        italic: ui.metaItalic,
        color: pal.inkSec,
        spacing: M.isEn ? 0.5 : 1.1,
        maxW: Math.max(80, mainW - 10),
      });
    });
    y += 17 + G.g(6);
  }

  const titleMeta = getCoverTitleMeta(p.title, p.subtitle, M.isEn);
  const titleMaxLines = titleMeta.isStatement ? 3 : 2;
  const titleLh = titleMeta.isStatement
    ? spec.id === "guofeng"
      ? 1.36
      : spec.id === "acid"
        ? 1.28
        : spec.id === "ink"
          ? 1.32
          : 1.34
    : spec.id === "ink"
      ? 1.2
      : 1.18;
  const baseTitleFs = titleMeta.isStatement
    ? spec.id === "ink"
      ? M.isEn
        ? titleMeta.isLongStatement ? 19.5 : 21
        : titleMeta.isLongStatement ? 21 : 23
      : spec.id === "acid"
        ? M.isEn
          ? titleMeta.isLongStatement ? 21.5 : 23.5
          : titleMeta.isLongStatement ? 23.5 : 25.5
        : spec.id === "guofeng"
          ? M.isEn
            ? titleMeta.isLongStatement ? 21.5 : 23.5
            : titleMeta.isLongStatement ? 23.5 : 25.5
          : M.isEn
            ? titleMeta.isLongStatement ? 22 : 24.5
            : titleMeta.isLongStatement ? 24 : 26
    : spec.id === "ink"
      ? 29
      : useVerticalSlip
        ? 31
        : hasSbti
          ? 35
          : 38;
  const titleFs = baseTitleFs * Math.max(titleMeta.isStatement ? 0.86 : 0.84, f);
  const titleY0 = y;
  let titleEndY = y;
  if (spec.id === "ink") {
    if (anim) {
      expAnimWrap(ctx, anim, 0.18, { dy: 16, dur: 0.38 }, () => {
        titleEndY = termTitlePara(ctx, pal, p.title, x, titleY0, mainW, titleFs, titleLh, 800, titleMaxLines);
      });
      if (titleEndY === titleY0) {
        ctx.save();
        ctx.globalAlpha = 0;
        titleEndY = termTitlePara(ctx, pal, p.title, x, titleY0, mainW, titleFs, titleLh, 800, titleMaxLines);
        ctx.restore();
      }
    } else {
      titleEndY = termTitlePara(ctx, pal, p.title, x, titleY0, mainW, titleFs, titleLh, 800, titleMaxLines);
    }
  } else {
    const dispTitle = ui.uppercaseEn && M.isEn && !titleMeta.isStatement ? p.title.toUpperCase() : p.title;
    const drawTitle = () =>
      para(ctx, dispTitle, x, titleY0, mainW, {
        size: titleFs,
        lh: titleLh,
        weight: 900,
        family: spec.fonts.display,
        color: pal.ink,
        maxLines: titleMaxLines,
      });
    if (anim) {
      expAnimWrap(ctx, anim, 0.18, { dy: 18, dur: 0.4 }, () => {
        titleEndY = drawTitle();
      });
      if (titleEndY === titleY0) {
        ctx.save();
        ctx.globalAlpha = 0;
        titleEndY = drawTitle();
        ctx.restore();
      }
    } else {
      titleEndY = drawTitle();
    }
  }
  y = titleEndY;

  if (useVerticalSlip) {
    const slipH = Math.max(92, Math.min(108, y - idStartY + 12));
    hooks.drawCoverVerticalSlip(ctx, pal, p.subtitle, x, idStartY, w, slipH, anim);
    y = Math.max(y, idStartY + slipH);
  } else if (p.subtitle && lite < 3) {
    y += G.g(6);
    const subY0 = y;
    const drawSub = () =>
      para(ctx, p.subtitle, x, subY0, w, {
        size: 13.5 * Math.max(0.88, f),
        lh: 1.48,
        family: spec.fonts.body,
        italic: spec.subItalic || (ui.subItalicEn && M.isEn),
        color: pal.inkSec,
        maxLines: 2,
      });
    if (anim) {
      let subEnd = subY0;
      expAnimWrap(ctx, anim, 0.28, { dy: 10, dur: 0.36 }, () => {
        subEnd = drawSub();
      });
      if (subEnd === subY0) {
        ctx.save();
        ctx.globalAlpha = 0;
        subEnd = drawSub();
        ctx.restore();
      }
      y = subEnd;
    } else {
      y = drawSub();
    }
  }

  // Prominent full-bleed SBTI Ticket Band with animated mascot sticker
  if (hasSbti) {
    y += G.g(titleMeta.isStatement ? 20 : 18);
    y = drawCoverSbtiTicketBand(ctx, pal, M, y, anim);
  }

  y += G.g(hasSbti ? 12 : 16);
  y = trio(ctx, pal, p.stats, x, y, w, { compact: hasSbti, anim, animDelay: 0.56 });
  y += G.g(hasSbti ? 12 : 18);
  const citeY = y;
  expAnimWrap(ctx, anim, 0.78, { dy: 8, dur: 0.34 }, () => {
    const citeLeadStr = spec.id === "ink" ? `/* ${p.citeLead} */` : p.citeLead;
    const lw = text(ctx, citeLeadStr, x, citeY + 12, {
      size: 13,
      weight: 700,
      family: M.isEn ? spec.fonts.meta : spec.fonts.display,
      italic: ui.metaItalic,
      color: pal.accent,
      spacing: 2,
    });
    const cw = text(ctx, p.citeSub, x + lw + 8, citeY + 12, {
      size: 12,
      weight: 600,
      family: spec.fonts.meta,
      italic: ui.metaItalic,
      color: pal.inkMuted,
      spacing: 1.6,
    });
    const rp = expAnimProg(anim, 0.8, 0.36);
    rule(ctx, x + lw + cw + 18, x + lw + cw + 18 + (x + w - (x + lw + cw + 18)) * rp, citeY + 8, ui.ruleBorder ? pal.rule : pal.hair, ui.ruleBorder ? 1.4 : 0.75);
  });
  y += 15 + G.g(8);
  const roastY0 = y;
  let roastEnd = roastY0;
  const drawRoast = () => {
    if (ui.letterQuoteMark === "corner" && !M.isEn) {
      text(ctx, "「", x - 6, roastY0 + 24, { size: 28, weight: 900, family: spec.fonts.display, color: pal.accent });
    } else if (ui.letterQuoteMark === "slash") {
      text(ctx, "//", x - 1, roastY0 + 20, { size: 17, weight: 800, family: MONO, color: pal.accent2 });
    } else {
      text(ctx, "“", x - 3, roastY0 + 30, { size: 46, weight: 700, family: QUOTE_FONT, color: pal.accent });
    }
    return para(ctx, p.roast, x + 22, roastY0, w - 22, {
      size: Math.max(12, (spec.id === "ink" ? 13.5 : 14.5) * f),
      lh: 1.62,
      family: spec.fonts.quote,
      color: pal.ink,
      maxLines: hasSbti ? 3 : lite >= 3 ? 7 : 0,
    });
  };
  if (anim) {
    expAnimWrap(ctx, anim, 0.88, { dy: 12, dur: 0.42 }, () => {
      roastEnd = drawRoast();
    });
    if (roastEnd === roastY0) {
      ctx.save();
      ctx.globalAlpha = 0;
      roastEnd = drawRoast();
      ctx.restore();
    }
  } else {
    roastEnd = drawRoast();
  }
  y = roastEnd;
  return { bottom: y, gaps: G.n };
}

function paintReceipt(ctx, pal, M, { f, extra, top, w, anim = null }) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const hooks = getThemeHooks(spec.id);
  const x = PX;
  const G = gapper(f, extra);
  const r = M.receipt;
  const cx = x + w / 2;
  let y = top;
  const yStore = y;
  expAnimWrap(ctx, anim, 0.02, { dy: -10, dur: 0.32 }, () => {
    text(ctx, r.storeBrand, cx, yStore + 15, { size: 17, weight: 800, family: ui.storeBrandFont || MONO, color: pal.ink, align: "center", spacing: 3.2 });
    text(ctx, r.storeSub, cx, yStore + 35, { size: 12.5, weight: 500, family: M.isEn ? spec.fonts.meta : spec.fonts.body, italic: spec.subItalic, color: pal.inkSec, align: "center", spacing: 1.4 });
  });
  y += 44 + G.g(6);
  const yMeta = y;
  expAnimWrap(ctx, anim, 0.1, { dy: 6, dur: 0.28 }, () => {
    text(ctx, r.no, x, yMeta + 11, { size: 12, family: MONO, color: pal.inkMuted });
    text(ctx, r.pos, cx, yMeta + 11, { size: 12, family: MONO, color: pal.inkMuted, align: "center" });
    text(ctx, r.date, x + w, yMeta + 11, { size: 12, family: MONO, color: pal.inkMuted, align: "right" });
  });
  y += 20;
  rule(ctx, x, x + w * expAnimProg(anim, 0.12, 0.28), y, pal.rule, ui.strokeW, ui.dashedRule ? [4, 3] : null);
  y += G.g(14);
  const yHeroLbl = y;
  expAnimWrap(ctx, anim, 0.16, { dy: 8, dur: 0.28 }, () => {
    text(ctx, r.heroLabel, cx, yHeroLbl + 11, { size: 12, weight: 600, family: spec.fonts.meta, italic: spec.subItalic, color: pal.inkMuted, align: "center", spacing: 1.4 });
  });
  y += 14;
  const hs = 80 * Math.max(0.85, f);
  const yHeroNum = y;
  expAnimWrap(ctx, anim, 0.2, { dy: 14, scaleFrom: 0.88, ox: cx, oy: yHeroNum + hs * 0.5, useSpring: true }, () => {
    const heroBeat = anim ? 1 + (anim.beatPulse || 0) * 0.022 * (anim.energy ?? 1) : 1;
    ctx.save();
    if (heroBeat !== 1) {
      ctx.translate(cx, yHeroNum + hs * 0.5);
      ctx.scale(heroBeat, heroBeat);
      ctx.translate(-cx, -(yHeroNum + hs * 0.5));
    }
    text(ctx, expAnimNum(anim, r.heroNum, 0.22, 0.82), cx, yHeroNum + hs * 0.86, {
      size: hs,
      weight: ui.boldWeight,
      family: spec.fonts.num,
      italic: spec.numItalic,
      color: pal.ink,
      align: "center",
      spacing: -3,
      maxW: w,
    });
    ctx.restore();
  });
  y += hs * 0.98 + 6;
  setFont(ctx, 700, 13, spec.fonts.body);
  const bw = Math.min(w, ctx.measureText(r.badge).width + 30);
  const yBadge = y;
  expAnimWrap(ctx, anim, 0.52, { scaleFrom: 0.72, ox: cx, oy: yBadge + 13, useSpring: true }, () => {
    rrect(ctx, cx - bw / 2, yBadge, bw, 26, ui.badgeR);
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = ui.strokeW > 1 ? 1.6 : 1.3;
    ctx.stroke();
    text(ctx, r.badge, cx, yBadge + 17.5, { size: 13, weight: 700, family: spec.fonts.body, color: pal.accent, align: "center", maxW: bw - 20 });
  });
  y += 26 + G.g(14);
  rule(ctx, x, x + w * expAnimProg(anim, 0.56, 0.3), y, pal.rule, ui.strokeW, ui.dashedRule ? [4, 3] : null);
  y += G.g(8);
  const rowH = 24 * Math.max(0.9, f);
  r.rows.forEach(([k, v], ri) => {
    const ry = y;
    const vy = ry + rowH / 2 + 4.5;
    const rd = 0.62 + ri * 0.1;
    expAnimWrap(ctx, anim, rd, { dy: 8, dur: 0.28 }, () => {
      const dispV = expAnimNum(anim, v, rd + 0.04, 0.48);
      const vw = Math.min(measure(ctx, v, 13, 700, MONO), w - 120);
      const kw = text(ctx, k, x, vy, { size: 13, weight: 400, family: !M.isEn && ui.rowKeyFontZh ? ui.rowKeyFontZh : MONO, color: pal.inkSec, maxW: w - vw - 40 });
      text(ctx, dispV, x + w, vy, { size: 13, weight: 700, family: MONO, color: pal.ink, align: "right", maxW: w - 120 });
      const dotP = expAnimProg(anim, rd + 0.06, 0.24);
      leaderDots(ctx, x + kw + 4, x + kw + 4 + (x + w - vw - 6 - (x + kw + 4)) * dotP, vy - 1, pal.inkMuted);
    });
    y += rowH;
  });
  y += G.g(10);
  const bh = 52;
  const totR = ui.totR;
  const yTot = y;
  const totDelay = 0.68 + r.rows.length * 0.1;
  expAnimWrap(ctx, anim, totDelay, { dy: 12, scaleFrom: 0.94, ox: cx, oy: yTot + bh / 2, useSpring: true }, () => {
    ctx.strokeStyle = pal.accent2;
    ctx.lineWidth = 2;
    rrect(ctx, x, yTot, w, bh, totR);
    ctx.stroke();
    if (ui.totInnerRule) {
      ctx.lineWidth = 0.75;
      rrect(ctx, x + 4, yTot + 4, w - 8, bh - 8, Math.max(0, totR - 1));
      ctx.stroke();
    }
    const labW = text(ctx, r.costLabel, x + 16, yTot + 31.5, { size: 15, weight: 800, family: spec.fonts.display, color: pal.accent2 });
    if (r.costRedacted) {
      const rw = Math.min(138, w - labW - 56);
      drawRedactedSpan(ctx, pal, x + w - 16 - rw, yTot + 14, rw, 24, `cost-${M.year}`, M.redactStyle, M.isEn ? "NDA" : "保密");
    } else {
      text(ctx, expAnimNum(anim, r.costValue, totDelay + 0.06, 0.56), x + w - 16, yTot + 33, { size: 21, weight: 800, family: spec.fonts.num, italic: spec.numItalic, color: pal.accent2, align: "right", maxW: w - labW - 56 });
    }
  });
  y += bh;
  y += G.g(14);
  const footDelay = totDelay + 0.24;
  if (hooks?.drawReceiptFoot) {
    y = hooks.drawReceiptFoot(ctx, pal, M, x, y, w, anim, footDelay);
  } else {
    const yBar = y;
    const barH = 34 * Math.max(0.8, f);
    const scanP = expAnimProg(anim, footDelay, 0.45);
    if (scanP > 0.01) {
      ctx.save();
      if (anim && scanP < 0.999) {
        ctx.beginPath();
        ctx.rect(x + 38, yBar - 2, (w - 76) * scanP, barH + 4);
        ctx.clip();
      }
      drawBarcode(ctx, x + 40, yBar, w - 80, barH, r.barSeed, pal.ink);
      ctx.restore();
    }
    y += barH + 6;
    const ySer = y;
    expAnimWrap(ctx, anim, footDelay + 0.16, { dy: 6, dur: 0.28 }, () => {
      text(ctx, r.serial, cx, ySer + 11, { size: 12, weight: 500, family: MONO, color: pal.inkSec, align: "center", spacing: 3 });
    });
    y += 14;
  }
  return { bottom: y, gaps: G.n };
}

function paintArena(ctx, pal, M, { f, extra, top, w, lite = 0 }) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const x = PX;
  const G = gapper(f, extra);
  const a = M.arena;
  let y = secTitle(ctx, pal, a.title, a.sub, x, top, w, f, lite);
  y += G.g(14);
  const nw = text(ctx, String(a.count), x - 2, y + 58, {
    size: 70,
    weight: ui.boldWeight,
    family: spec.fonts.num,
    italic: spec.numItalic,
    color: pal.ink,
    spacing: -3,
  });
  text(ctx, a.heroLabel, x + nw + (spec.numItalic ? 16 : 12), y + 34, { size: 16, weight: 700, family: spec.fonts.body, color: pal.ink });
  text(ctx, `${a.leadPrefix} · ${a.lead}`, x + nw + (spec.numItalic ? 16 : 12), y + 56, { size: 13, weight: 600, family: MONO, color: pal.inkSec, maxW: w - nw - 18 });
  y += 68 + G.g(12);
  const bh = 46;
  let bx = x;
  a.segs.forEach((s, i) => {
    const sw = s.w * w - (i < a.segs.length - 1 ? 2 : 0);
    if (sw <= 0) return;
    ctx.fillStyle = s.color;
    ctx.fillRect(bx, y, Math.max(1, sw), bh);
    if (ui.arenaSegStroke) {
      ctx.strokeStyle = pal.onAccent;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(bx + 0.5, y + 0.5, Math.max(1, sw - 1), bh - 1);
    }
    const label = sw >= 68 ? `${s.name}` : "";
    if (s.w >= 0.09 && sw >= 38) {
      text(ctx, `${s.pct}%`, bx + 8, y + bh - 9, { size: 14, weight: 800, family: spec.fonts.num, italic: spec.numItalic, color: "#FFFFFF" });
      if (label) text(ctx, label, bx + 8, y + 17, { size: 12, weight: 600, family: spec.fonts.body, color: "rgba(255,255,255,0.92)", maxW: sw - 14 });
    }
    bx += sw + 2;
  });
  y += bh + G.g(14);
  const cols = { rank: x, name: x + 34, days: x + w - 142, turns: x + w - 62, pct: x + w };
  const hy = y + 11;
  text(ctx, a.colsHead[0], cols.rank, hy, { size: 12, family: MONO, color: pal.inkMuted });
  text(ctx, a.colsHead[1], cols.name, hy, { size: 12, family: M.isEn ? MONO : spec.fonts.body, color: pal.inkMuted });
  text(ctx, a.colsHead[2], cols.days, hy, { size: 12, family: M.isEn ? MONO : spec.fonts.body, color: pal.inkMuted, align: "right" });
  text(ctx, a.colsHead[3], cols.turns, hy, { size: 12, family: M.isEn ? MONO : spec.fonts.body, color: pal.inkMuted, align: "right" });
  text(ctx, a.colsHead[4], cols.pct, hy, { size: 12, family: M.isEn ? MONO : spec.fonts.body, color: pal.inkMuted, align: "right" });
  y += 18;
  rule(ctx, x, x + w, y, ui.accentRule ? pal.accent : pal.ink, ui.accentRule ? 1.6 : 1);
  const rowH = 36 * Math.max(0.84, f);
  a.rows.forEach((r, i) => {
    const by = y + rowH / 2 + 5;
    text(ctx, r.rank, cols.rank, by, { size: 15, weight: 700, family: spec.fonts.num, color: i === 0 ? pal.accent : pal.inkMuted });
    drawIcon(ctx, resolveAgentIconId(r.id), cols.name, y + (rowH - 18) / 2, 18, pal);
    text(ctx, r.name, cols.name + 26, by, { size: i === 0 ? 16.5 : 15, weight: 700, family: spec.fonts.body, color: pal.ink, maxW: cols.days - cols.name - 90 });
    text(ctx, r.days, cols.days, by, { size: 14, weight: 600, family: MONO, color: pal.inkSec, align: "right" });
    text(ctx, r.turns, cols.turns, by, { size: 14, weight: 600, family: MONO, color: pal.inkSec, align: "right" });
    text(ctx, r.pct, cols.pct, by, { size: 17, weight: 800, family: spec.fonts.num, italic: spec.numItalic, color: i === 0 ? pal.accent : pal.ink, align: "right" });
    y += rowH;
    rule(ctx, x, x + w, y, pal.hair, 0.75);
  });
  if (a.moreText) {
    text(ctx, a.moreText, x, y + 18, { size: 12, family: MONO, color: pal.inkMuted });
    y += 24;
  }
  return { bottom: y, gaps: G.n };
}

function drawModelsStackedChart(ctx, pal, spec, chart, x, y, w, h) {
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const buckets = chart.buckets || [];
  const n = buckets.length;
  if (n < 2) return y;

  // Quiet hairline separator + top-right chart total
  rule(ctx, x, x + w, y, pal.hair, 0.85, ui.dashedRule ? [3, 3] : null);
  const topY = y + 14;
  text(ctx, chart.totalLabel, x + w, topY, {
    size: 10,
    weight: 700,
    family: MONO,
    color: pal.inkSec,
    align: "right",
    spacing: 0.4,
  });

  const labelPadTop = 16;
  const axisH = 16;
  const plotTop = topY + labelPadTop;
  const plotBottom = y + h - axisH;
  const plotH = Math.max(54, plotBottom - plotTop);

  // Subtle horizontal reference guidelines (mid + baseline)
  rule(ctx, x, x + w, plotTop + plotH * 0.5, pal.hair, 0.6, [2, 3]);
  rule(ctx, x, x + w, plotBottom, pal.rule, 0.85);

  const slotW = w / n;
  const barW = Math.min(34, Math.max(15, slotW * 0.62));
  const topCorner = spec.id === "acid" ? 0 : 1.5;

  buckets.forEach((b, i) => {
    const cx = x + slotW * i + slotW / 2;
    const bx = cx - barW / 2;

    if (b.isGap) {
      const gh = Math.min(24, plotH * 0.24);
      const gy = plotBottom - gh;
      ctx.save();
      ctx.beginPath();
      ctx.rect(bx, gy, barW, gh);
      ctx.clip();
      ctx.fillStyle = pal.track;
      ctx.fillRect(bx, gy, barW, gh);
      ctx.strokeStyle = pal.rule;
      ctx.lineWidth = 1;
      for (let d = -gh; d < barW + gh; d += 6) {
        ctx.beginPath();
        ctx.moveTo(bx + d, gy + gh);
        ctx.lineTo(bx + d + gh, gy);
        ctx.stroke();
      }
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = pal.rule;
      ctx.lineWidth = 0.8;
      ctx.setLineDash([2, 2]);
      ctx.strokeRect(bx + 0.4, gy + 0.4, barW - 0.8, gh - 0.8);
      ctx.restore();
    } else if (b.segments.length > 0) {
      const laid = layoutStackedSegments(b.segments, plotH);
      laid.items.forEach(({ seg, bottomOffset, h: segH, drawSep }, si) => {
        const segBottom = plotBottom - bottomOffset;
        const segTop = Math.max(plotTop, segBottom - segH);
        const drawH = Math.max(0.8, segBottom - segTop);
        ctx.fillStyle = seg.color;
        if (si === laid.items.length - 1 && topCorner > 0 && drawH >= 2.2) {
          rrect(ctx, bx, segTop, barW, drawH, topCorner);
          ctx.fill();
        } else {
          ctx.fillRect(bx, segTop, barW, drawH);
        }
        if (drawSep) {
          ctx.fillStyle = pal.paper;
          ctx.fillRect(bx, segBottom - 0.55, barW, 1.0);
        }
      });
      const barTopY = Math.max(plotTop, plotBottom - laid.totalH);
      if (b.totalText) {
        const tx = Math.min(x + w - 16, Math.max(x + 16, cx));
        text(ctx, b.totalText, tx, Math.max(topY + 11, barTopY - 4.5), {
          size: n > 10 ? 8.3 : 9,
          weight: b.isPeak ? 800 : 600,
          family: MONO,
          color: b.isPeak ? pal.accent : pal.inkSec,
          align: "center",
          maxW: slotW + 4,
        });
      }
    } else if (b.totalText) {
      text(ctx, b.totalText, cx, plotBottom - 4, {
        size: 8.2,
        weight: 500,
        family: MONO,
        color: pal.inkMuted,
        align: "center",
      });
    }

    text(ctx, b.label, cx, plotBottom + 13, {
      size: n > 10 ? 8.8 : 9.3,
      weight: b.isPeak ? 800 : 500,
      family: MONO,
      color: b.isPeak ? pal.accent : pal.inkMuted,
      align: "center",
      maxW: slotW + 2,
    });
  });

  return y + h;
}

function paintModels(ctx, pal, M, { f, extra, top, w, lite = 0 }) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const boxR = ui.boxR;
  const x = PX;
  const G = gapper(f, extra);
  const md = M.models;
  const hasChart = Boolean(md.chart && md.chart.buckets?.length >= 2);
  const compact = hasChart || md.rows.length > 5;
  let y = secTitle(ctx, pal, md.title, md.sub, x, top, w, f, lite);
  y += G.g(hasChart ? 9 : 14);
  if (md.lead) {
    const lh = hasChart ? 64 : (compact ? 72 : 84);
    ctx.fillStyle = pal.paperSub;
    rrect(ctx, x, y, w, lh, boxR);
    ctx.fill();
    ctx.strokeStyle = pal.rule;
    ctx.lineWidth = ui.strokeW;
    ctx.stroke();
    const icBox = hasChart ? 36 : (compact ? 38 : 44);
    const icSz = hasChart ? 25 : (compact ? 28 : 34);
    ctx.fillStyle = pal.paper;
    rrect(ctx, x + 14, y + (lh - icBox) / 2, icBox, icBox, ui.iconBoxR);
    ctx.fill();
    ctx.strokeStyle = pal.hair;
    ctx.stroke();
    drawIcon(ctx, md.lead.provider, x + 14 + (icBox - icSz) / 2, y + (lh - icSz) / 2, icSz, pal);
    const tx = x + 14 + icBox + 13;
    text(ctx, md.lead.kicker || md.leadKicker, tx, y + (hasChart ? 20 : compact ? 22 : 27), { size: hasChart ? 10.5 : compact ? 11 : 12, weight: 700, family: spec.fonts.meta, italic: ui.metaItalic, color: pal.accent, spacing: 0.8 });
    text(ctx, md.lead.model, tx, y + (hasChart ? 39 : compact ? 43 : 52), { size: hasChart ? 17.5 : compact ? 18.5 : 21, weight: 800, family: MONO, color: pal.ink, maxW: w - 172 });
    text(ctx, `${md.lead.tokens}${md.lead.turns ? ` · ${md.lead.turns}` : ""}`, tx, y + (hasChart ? 54 : compact ? 59 : 70), { size: hasChart ? 10.5 : compact ? 11 : 12, family: MONO, color: pal.inkSec });
    text(ctx, `${md.lead.sharePct}%`, x + w - 16, y + (hasChart ? 43 : compact ? 46 : 55), {
      size: hasChart ? 29 : compact ? 31 : 36,
      weight: ui.boldWeight,
      family: spec.fonts.num,
      italic: spec.numItalic,
      color: pal.accent,
      align: "right",
      spacing: -1.5,
    });
    y += lh + G.g(hasChart ? 10 : compact ? 11 : 16);
  }
  y = labelRule(ctx, pal, md.sectionLabel, x, y, w);
  y += G.g(hasChart ? 5 : 8);
  const rowH = (hasChart ? 29.5 : compact ? 35 : 42) * Math.max(0.86, f);
  const nameFs = hasChart ? 12.6 : compact ? 13.2 : 14;
  const statFs = hasChart ? 11.4 : compact ? 11.8 : 12.5;
  const iconSz = hasChart ? 14 : compact ? 15 : 17;
  const barH = hasChart ? 4 : 5;
  const barOffY = hasChart ? 19 : compact ? 21 : 24;
  md.rows.forEach((r, i) => {
    const by = y + (hasChart ? 12.5 : compact ? 13.5 : 15);
    text(ctx, r.rank, x, by, { size: hasChart ? 12 : compact ? 12.5 : 14, weight: 700, family: spec.fonts.num, color: i === 0 ? pal.accent : pal.inkMuted });
    const pipX = x + 26;
    const pipSz = 6;
    ctx.fillStyle = r.color;
    if (spec.id === "acid") {
      ctx.fillRect(pipX, y + (hasChart ? 5.5 : 6.5), pipSz, pipSz);
    } else {
      rrect(ctx, pipX, y + (hasChart ? 5.5 : 6.5), pipSz, pipSz, 1.5);
      ctx.fill();
    }
    const icX = pipX + pipSz + 6;
    if (r.isOther) {
      text(ctx, r.model, icX, by, { size: nameFs, weight: 600, family: MONO, color: pal.inkSec, maxW: w - 186 });
    } else {
      drawIcon(ctx, r.provider, icX, y + (hasChart ? 1.5 : 1), iconSz, pal);
      text(ctx, r.model, icX + iconSz + 6, by, { size: nameFs, weight: 700, family: MONO, color: pal.ink, maxW: w - 208 });
    }
    text(ctx, `${r.tokens} · ${r.sharePct}%`, x + w, by, { size: statFs, weight: 700, family: MONO, color: i === 0 ? pal.accent : pal.inkSec, align: "right" });
    drawSkinBar(ctx, pal, pipX, y + barOffY, w - (pipX - x), barH, r.w, r.color, { isLead: i === 0, keepColor: true });
    y += rowH;
  });
  if (hasChart) {
    y += G.g(8);
    const chartH = Math.round(158 * Math.max(0.9, f));
    y = drawModelsStackedChart(ctx, pal, spec, md.chart, x, y, w, chartH);
  }
  return { bottom: y, gaps: G.n };
}

function paintSkills(ctx, pal, M, { f, extra, top, w, lite = 0 }) {
  const spec = getSkinSpec(pal);
  const x = PX;
  const G = gapper(f, extra);
  const sk = M.skills;
  let y = secTitle(ctx, pal, sk.title, sk.sub, x, top, w, f, lite);
  y += G.g(14);
  y = trio(ctx, pal, sk.trio, x, y, w);
  y += G.g(18);
  y = labelRule(ctx, pal, sk.sectionLabel, x, y, w);
  y += G.g(8);
  const rowH = 42 * Math.max(0.84, f);
  if (sk.rows.length) {
    sk.rows.forEach((r, i) => {
      const by = y + 15;
      text(ctx, r.rank, x, by, { size: 14, weight: 700, family: spec.fonts.num, color: i === 0 ? pal.accent : pal.inkMuted });
      drawIcon(ctx, "skill", x + 32, y + 2, 15, pal, i === 0 ? pal.accent : pal.inkSec);
      const nw = text(ctx, r.name, x + 54, by, { size: 14, weight: 700, family: MONO, color: pal.ink, maxW: w - 200 });
      let hx = x + 54 + nw + 8;
      r.harnesses.forEach((hn) => {
        if (hx + 14 < x + w - 70) {
          drawIcon(ctx, resolveAgentIconId(hn), hx, y + 3, 13, pal);
          hx += 17;
        }
      });
      text(ctx, r.countText, x + w, by, { size: 12.5, weight: 700, family: MONO, color: i === 0 ? pal.accent : pal.inkSec, align: "right" });
      drawSkinBar(ctx, pal, x + 32, y + 24, w - 32, 5, r.w, i === 0 ? pal.accent : pal.accent2, { isLead: i === 0 });
      y += rowH;
    });
  } else {
    y = para(ctx, sk.emptyText, x, y + 8, w, { size: 14, family: spec.fonts.body, color: pal.inkSec });
  }
  return { bottom: y, gaps: G.n };
}

function paintProjects(ctx, pal, M, { f, extra, top, w, lite = 0, anim = null }) {
  const spec = getSkinSpec(pal);
  const x = PX;
  const G = gapper(f, extra);
  const pj = M.projects;
  const dense = pj.projects.length > 6;
  let y = top;
  if (anim) {
    let endY = top;
    expAnimWrap(ctx, anim, 0.02, { dy: 12, dur: 0.32 }, () => {
      endY = secTitle(ctx, pal, pj.title, pj.sub, x, top, w, f, lite);
    });
    if (endY === top) {
      ctx.save();
      ctx.globalAlpha = 0;
      endY = secTitle(ctx, pal, pj.title, pj.sub, x, top, w, f, lite);
      ctx.restore();
    }
    y = endY;
  } else {
    y = secTitle(ctx, pal, pj.title, pj.sub, x, top, w, f, lite);
  }
  y += G.g(dense ? 10 : 14);
  y = trio(ctx, pal, pj.trio, x, y, w, { compact: dense, anim, animDelay: 0.14 });
  y += G.g(dense ? 11 : 16);

  // Adaptive Top 10 Projects list
  const lblY = y;
  expAnimWrap(ctx, anim, 0.36, { dy: 6, dur: 0.26 }, () => {
    labelRule(ctx, pal, pj.projsLabel, x, lblY, w);
  });
  y += 16 + G.g(dense ? 6 : 8);
  const pRowH = (dense ? 33 : 38) * Math.max(0.86, f);
  const icSz = dense ? 14 : 16;
  const barH = dense ? 3.8 : 4.5;
  const barOffY = dense ? 22 : 25.5;
  if (!pj.projects.length) {
    text(ctx, pj.projsEmpty, x, y + 16, { size: 13, family: spec.fonts.body, color: pal.inkMuted });
    y += pRowH;
  }
  pj.projects.forEach((r, i) => {
    const ry = y;
    const by = ry + (dense ? 14.5 : 17);
    const rd = 0.42 + i * 0.085;
    expAnimWrap(ctx, anim, rd, { dx: -14, dy: 0, dur: 0.32 }, () => {
      text(ctx, r.rank, x, by, { size: dense ? 12.5 : 13.5, weight: 700, family: spec.fonts.num, color: i === 0 ? pal.accent : pal.inkMuted });
      drawIcon(ctx, "folder", x + 26, ry + (dense ? 3 : 4), icSz, pal);
      if (r.redacted) {
        const bw = Math.min(168, redactBucketWidth(r.redactSeed, 96, 152));
        drawRedactedSpan(ctx, pal, x + (dense ? 46 : 52), ry + (dense ? 3 : 4), bw, dense ? 14 : 16, r.redactSeed, M.redactStyle, i === 0 ? "CONFIDENTIAL" : "REDACTED");
      } else {
        text(ctx, r.name, x + (dense ? 46 : 52), by, { size: dense ? (i === 0 ? 14 : 13) : (i === 0 ? 15.5 : 14.5), weight: 700, family: spec.fonts.body, color: pal.ink, maxW: 196 });
      }
      const metaRight = x + w - (r.harness ? 20 : 0);
      if (r.harness) {
        const icX = x + w - 14;
        const icY = ry + (dense ? 3.5 : 5);
        const hSz = dense ? 13 : 14;
        expAnimWrap(ctx, anim, rd + 0.08, { scaleFrom: 0.4, ox: icX + hSz / 2, oy: icY + hSz / 2, useSpring: true }, () => {
          drawIcon(ctx, r.harnessId, icX, icY, hSz, pal);
        });
      }
      text(ctx, r.meta, metaRight, by, { size: dense ? 11.5 : 12.5, weight: 600, family: MONO, color: pal.inkSec, align: "right", maxW: w - 252 });
      const barP = expAnimProg(anim, rd + 0.06, 0.44);
      drawSkinBar(ctx, pal, x + 26, ry + barOffY, w - 26, barH, r.w * barP, i === 0 ? pal.accent : pal.ink, { isLead: i === 0 });
    });
    y += pRowH;
  });

  return { bottom: y, gaps: G.n };
}

/** Merged Card 06: Tools & Skills (Autonomous run banner + Top 4 Tools + Top 4 Skills) */
function paintToolkit(ctx, pal, M, { f, extra, top, w, lite = 0, anim = null }) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const boxR = ui.boxRSm;
  const x = PX;
  const G = gapper(f, extra);
  const tk = M.toolkit;
  let y = top;
  if (anim) {
    let endY = top;
    expAnimWrap(ctx, anim, 0.02, { dy: 12, dur: 0.32 }, () => {
      endY = secTitle(ctx, pal, tk.title, tk.sub, x, top, w, f, lite);
    });
    if (endY === top) {
      ctx.save();
      ctx.globalAlpha = 0;
      endY = secTitle(ctx, pal, tk.title, tk.sub, x, top, w, f, lite);
      ctx.restore();
    }
    y = endY;
  } else {
    y = secTitle(ctx, pal, tk.title, tk.sub, x, top, w, f, lite);
  }
  y += G.g(12);

  if (tk.bannerLead) {
    // Autonomous run highlight banner
    const bh = 58;
    const yBan = y;
    expAnimWrap(ctx, anim, 0.14, { dy: 14, scaleFrom: 0.96, ox: x + w / 2, oy: yBan + bh / 2, useSpring: true }, () => {
      ctx.save();
      rrect(ctx, x, yBan, w, bh, boxR);
      ctx.fillStyle = pal.paperSub;
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = pal.accent;
      ctx.fillRect(x, yBan, 3.5, bh);
      ctx.restore();
      ctx.strokeStyle = pal.rule;
      ctx.lineWidth = ui.strokeW;
      rrect(ctx, x + 0.5, yBan + 0.5, w - 1, bh - 1, boxR);
      ctx.stroke();

      const hasH = !!tk.harness;
      const twMax = w - (hasH ? 74 : 28);
      text(ctx, tk.bannerLead, x + 15, yBan + 24, { size: 13, weight: 800, family: MONO, color: pal.accent, maxW: twMax });
      text(ctx, tk.bannerSub, x + 15, yBan + 44, { size: 12, weight: 500, family: spec.fonts.body, italic: spec.subItalic, color: pal.inkSec, maxW: twMax });
      if (hasH) {
        const bx = x + w - 12 - 36;
        const by = yBan + (bh - 36) / 2;
        expAnimWrap(ctx, anim, 0.24, { scaleFrom: 0.45, rotFrom: -0.22, ox: bx + 18, oy: by + 18, useSpring: true }, () => {
          const beatS = anim ? 1 + (anim.beatPulse || 0) * 0.055 * (anim.energy ?? 1) : 1;
          ctx.save();
          if (beatS !== 1) {
            ctx.translate(bx + 18, by + 18);
            ctx.scale(beatS, beatS);
            ctx.translate(-(bx + 18), -(by + 18));
          }
          ctx.fillStyle = pal.paper;
          rrect(ctx, bx, by, 36, 36, ui.iconBoxRSm);
          ctx.fill();
          ctx.strokeStyle = pal.hair;
          ctx.lineWidth = 1;
          ctx.stroke();
          drawIcon(ctx, tk.harnessId, bx + 7, by + 7, 22, pal);
          ctx.restore();
        });
      }
    });
    y += bh + G.g(14);
  }

  // Only classified rows participate in either ranking.
  if (tk.mode === "both" || tk.mode === "tools-only") {
    const tLblY = y;
    expAnimWrap(ctx, anim, 0.34, { dy: 6, dur: 0.26 }, () => {
      labelRule(ctx, pal, tk.toolsLabel, x, tLblY, w);
    });
    y += 16 + G.g(6);
    const tRowH = (tk.mode === "tools-only" ? 36 : 29) * Math.max(0.86, f);
    tk.tools.forEach((t, i) => {
      const ry = y;
      const by = ry + tRowH / 2 + 4.5;
      const td = 0.4 + i * 0.09;
      expAnimWrap(ctx, anim, td, { dx: -12, dy: 0, dur: 0.3 }, () => {
        text(ctx, t.rank, x, by, { size: 13, weight: 700, family: spec.fonts.num, color: i === 0 ? pal.accent : pal.inkMuted });
        drawIcon(ctx, t.icon, x + 28, ry + (tRowH - 15) / 2, 15, pal);
        text(ctx, t.name, x + 50, by, { size: 13.5, weight: 600, family: MONO, color: pal.ink, maxW: 140 });
        const tx = x + 196;
        const tw = w - 196 - 62;
        const barP = expAnimProg(anim, td + 0.05, 0.42);
        drawSkinBar(ctx, pal, tx, by - 7.5, tw, 7, t.w * barP, i === 0 ? pal.accent : pal.ink, { isLead: i === 0 });
        text(ctx, expAnimNum(anim, t.count, td + 0.04, 0.46), x + w, by, { size: 13.5, weight: 700, family: MONO, color: pal.ink, align: "right" });
      });
      y += tRowH;
    });
  }

  if (tk.mode === "both") {
    y += G.g(14);
    const sLblY = y;
    expAnimWrap(ctx, anim, 0.82, { dy: 6, dur: 0.26 }, () => {
      labelRule(ctx, pal, tk.skillsLabel, x, sLblY, w);
    });
    y += 16 + G.g(8);
    const colW = (w - 10) / 2;
    const chipH = 44 * Math.max(0.88, f);
    tk.skills.forEach((sk, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const cx = x + col * (colW + 10);
      const cy = y + row * (chipH + 9);
      const sd = 0.88 + i * 0.09;
      expAnimWrap(ctx, anim, sd, { dy: 12, scaleFrom: 0.86, ox: cx + colW / 2, oy: cy + chipH / 2, useSpring: true }, () => {
        ctx.fillStyle = pal.paperSub;
        rrect(ctx, cx, cy, colW, chipH, boxR);
        ctx.fill();
        ctx.strokeStyle = i === 0 ? pal.accent : pal.hair;
        ctx.lineWidth = i === 0 ? 1.2 : 0.9;
        ctx.stroke();
        drawIcon(ctx, "skill", cx + 10, cy + 9, 14, pal, i === 0 ? pal.accent : pal.inkSec);
        text(ctx, sk.name, cx + 29, cy + 20, { size: 12.5, weight: 700, family: MONO, color: pal.ink, maxW: colW - 84 });
        text(ctx, expAnimNum(anim, sk.countText, sd + 0.04, 0.42), cx + colW - 10, cy + 20, { size: 12, weight: 800, family: MONO, color: i === 0 ? pal.accent : pal.inkSec, align: "right" });
        const bp = expAnimProg(anim, sd + 0.08, 0.36);
        drawSkinBar(ctx, pal, cx + 10, cy + chipH - 11, colW - 20, 3.5, sk.w * bp, i === 0 ? pal.accent : pal.ink, { isLead: i === 0 });
      });
    });
    y += Math.ceil(tk.skills.length / 2) * (chipH + 9) - 5;
  } else if (tk.mode === "skills-only") {
    const sLblY = y;
    expAnimWrap(ctx, anim, 0.34, { dy: 6, dur: 0.26 }, () => {
      labelRule(ctx, pal, tk.skillsLabel, x, sLblY, w);
    });
    y += 16 + G.g(8);
    const rowH = 38 * Math.max(0.86, f);
    tk.skills.forEach((r, i) => {
      const ry = y;
      const by = ry + 15;
      const sd = 0.42 + i * 0.09;
      expAnimWrap(ctx, anim, sd, { dx: -12, dy: 0, dur: 0.3 }, () => {
        text(ctx, r.rank, x, by, { size: 13.5, weight: 700, family: spec.fonts.num, color: i === 0 ? pal.accent : pal.inkMuted });
        drawIcon(ctx, "skill", x + 28, ry + 2, 15, pal, i === 0 ? pal.accent : pal.inkSec);
        const nw = text(ctx, r.name, x + 50, by, { size: 13.5, weight: 700, family: MONO, color: pal.ink, maxW: w - 196 });
        let hx = x + 50 + nw + 8;
        (r.harnesses || []).forEach((hn) => {
          if (hx + 14 < x + w - 68) {
            drawIcon(ctx, resolveAgentIconId(hn), hx, ry + 3, 13, pal);
            hx += 17;
          }
        });
        text(ctx, expAnimNum(anim, r.countText, sd + 0.04, 0.45), x + w, by, { size: 12.5, weight: 700, family: MONO, color: i === 0 ? pal.accent : pal.inkSec, align: "right" });
        const bp = expAnimProg(anim, sd + 0.06, 0.42);
        drawSkinBar(ctx, pal, x + 28, ry + 24, w - 28, 4.5, r.w * bp, i === 0 ? pal.accent : pal.accent2, { isLead: i === 0 });
      });
      y += rowH;
    });
  }
  const noRows = tk.mode === "unavailable" || tk.mode === "empty";
  for (const message of tk.missing) {
    y += G.g(noRows ? 18 : 8);
    const start = y;
    const inset = noRows ? 16 : 0;
    y = para(ctx, message, x + inset, y, w - inset, {
      size: noRows ? 19 : 14, lh: 1.55, weight: noRows ? 700 : 500, family: spec.fonts.body, color: pal.inkSec,
    });
    if (noRows) {
      ctx.fillStyle = pal.accent;
      ctx.fillRect(x, start, 3, y - start);
    }
  }

  if (tk.note) {
    y += G.g(10);
    const nY = y;
    let nEnd = nY;
    const drawNote = () => {
      rule(ctx, x, x + w, nY, pal.hair, 0.8, [3, 3]);
      return para(ctx, tk.note, x, nY + 8, w, { size: noRows ? 15 : 12.5, lh: 1.45, weight: 500, family: spec.fonts.body, color: pal.inkSec });
    };
    if (anim) {
      expAnimWrap(ctx, anim, 1.15, { dy: 6, dur: 0.3 }, () => {
        nEnd = drawNote();
      });
      if (nEnd === nY) {
        ctx.save();
        ctx.globalAlpha = 0;
        nEnd = drawNote();
        ctx.restore();
      }
      y = nEnd;
    } else {
      y = drawNote();
    }
  }
  return { bottom: y, gaps: G.n };
}

function paintMilestones(ctx, pal, M, { f, extra, top, w, lite = 0, anim = null }) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const boxR = ui.boxR;
  const x = PX;
  const G = gapper(f, extra);
  const ms = M.milestones;
  let y = top;
  if (anim) {
    let endY = top;
    expAnimWrap(ctx, anim, 0.02, { dy: 12, dur: 0.32 }, () => {
      endY = secTitle(ctx, pal, ms.title, ms.sub, x, top, w, f, lite);
    });
    if (endY === top) {
      ctx.save();
      ctx.globalAlpha = 0;
      endY = secTitle(ctx, pal, ms.title, ms.sub, x, top, w, f, lite);
      ctx.restore();
    }
    y = endY;
  } else {
    y = secTitle(ctx, pal, ms.title, ms.sub, x, top, w, f, lite);
  }
  y += G.g(10);

  // Split late-night hero (project name gets its own dedicated second line below date · Agent)
  const yHero = y;
  const ts = 64 * Math.max(0.86, f);
  const timeWMeas = measure(ctx, ms.time, ts, ui.boldWeight, spec.fonts.num, -3);
  let timeW = timeWMeas;
  expAnimWrap(ctx, anim, 0.1, { dy: 14, scaleFrom: 0.88, ox: x + timeWMeas / 2, oy: yHero + 15 + ts * 0.45, useSpring: true }, () => {
    text(ctx, ms.label, x, yHero + 12, { size: 11.5, weight: 700, family: spec.fonts.meta, italic: ui.metaItalic, color: pal.accent, spacing: 1.2 });
    const dispTime = expAnimTime(anim, ms.time, 0.12, 0.62);
    timeW = text(ctx, dispTime, x - 3, yHero + 15 + ts * 0.85, {
      size: ts,
      weight: ui.boldWeight,
      family: spec.fonts.num,
      italic: spec.numItalic,
      color: pal.accent,
      spacing: -3,
    });
  });
  const rmax = Math.max(150, w - timeWMeas - 18);
  expAnimWrap(ctx, anim, 0.24, { dx: 12, dy: 0, dur: 0.34 }, () => {
    if (ms.metaProject) {
      text(ctx, ms.metaDateAgent, x + w, yHero + 15 + ts * 0.24, { size: 11.5, weight: 600, family: MONO, color: pal.inkSec, align: "right", maxW: rmax });
      if (ms.metaProjectRedacted) {
        const rwMask = Math.min(rmax - 18, redactBucketWidth(ms.metaProjectSeed, 74, 112));
        drawIcon(ctx, "folder", x + w - rwMask - 16, yHero + 15 + ts * 0.42, 12, pal);
        drawRedactedSpan(ctx, pal, x + w - rwMask, yHero + 15 + ts * 0.41, rwMask, 14, ms.metaProjectSeed, M.redactStyle, "NDA");
      } else {
        const projW = Math.min(rmax - 18, measure(ctx, ms.metaProject, 12.2, 700, MONO));
        drawIcon(ctx, "folder", x + w - projW - 16, yHero + 15 + ts * 0.43, 12, pal);
        text(ctx, ms.metaProject, x + w, yHero + 15 + ts * 0.57, { size: 12.2, weight: 700, family: MONO, color: pal.ink, align: "right", maxW: rmax - 18 });
      }
      text(ctx, ms.stats, x + w, yHero + 15 + ts * 0.87, { size: 11, weight: 500, family: MONO, color: pal.inkMuted, align: "right", maxW: rmax });
    } else {
      text(ctx, ms.metaDateAgent, x + w, yHero + 15 + ts * 0.5, { size: 11.5, weight: 600, family: MONO, color: pal.inkSec, align: "right", maxW: rmax });
      text(ctx, ms.stats, x + w, yHero + 15 + ts * 0.83, { size: 11.5, weight: 500, family: MONO, color: pal.inkMuted, align: "right", maxW: rmax });
    }
  });
  y += 15 + ts * 0.92 + G.g(10);

  // 24h Skyline with sweeping wave-rise bars & beat-reactive late-night bars
  const ySkyLbl = y;
  expAnimWrap(ctx, anim, 0.36, { dy: 6, dur: 0.26 }, () => {
    text(ctx, ms.yUnitLabel, x, ySkyLbl + 10, { size: 10.5, weight: 600, family: MONO, color: pal.inkMuted });
    if (ms.yPeakLabel) {
      text(ctx, ms.yPeakLabel, x + w, ySkyLbl + 10, { size: 10.5, weight: 600, family: MONO, color: pal.inkMuted, align: "right" });
    }
  });
  y += 15;
  const ch = 80 * Math.max(0.86, f);
  const gap = 4;
  const bw = (w - gap * 23) / 24;
  const maxC = Math.max(1, ...ms.hourCounts);
  const maxBar = ch - 22;
  const bandW = 5 * bw + 4 * gap + 3;
  const skyBgP = expAnimProg(anim, 0.38, 0.32);
  ctx.save();
  ctx.globalAlpha *= skyBgP;
  ctx.fillStyle = pal.accentSoft;
  ctx.fillRect(x, y, bandW, ch);
  rule(ctx, x, x + w * skyBgP, y + ch - maxBar, pal.hair, 0.7, [3, 3]);
  ctx.restore();
  const beatBoost = anim ? (anim.beatPulse || 0) * (anim.energy ?? 1) : 0;
  ms.hourCounts.forEach((c, h) => {
    const fullBh = Math.max(3, Math.round((c / maxC) * maxBar));
    const waveDelay = 0.42 + h * 0.028;
    const grow = anim ? Math.max(0, expAnimSp(anim, waveDelay, { stiffness: 210, damping: 16 })) : 1;
    const isPeak = ms.peaks.includes(h);
    const livePulse = anim && (h < 5 || isPeak) && grow > 0.9 ? 1 + beatBoost * 0.08 : 1;
    const bh = Math.min(maxBar + 4, Math.max(0, fullBh * grow * livePulse));
    const bx = x + h * (bw + gap);
    if (bh > 0.5) {
      ctx.fillStyle = h < 5 ? pal.accent : isPeak ? pal.ink : pal.dayBar;
      ctx.fillRect(bx, y + ch - bh, bw, bh);
    }
    if (isPeak) {
      const pkA = expAnimProg(anim, waveDelay + 0.16, 0.24);
      if (pkA > 0.02) {
        const pAlign = h <= 1 ? "left" : h >= 22 ? "right" : "center";
        const px = pAlign === "left" ? bx : pAlign === "right" ? bx + bw : bx + bw / 2;
        ctx.save();
        ctx.globalAlpha *= pkA;
        text(ctx, fmtHour(h), px, y + ch - Math.max(fullBh, bh) - 5 - (1 - pkA) * 6, { size: 11.5, weight: 700, family: MONO, color: pal.ink, align: pAlign });
        ctx.restore();
      }
    }
  });
  rule(ctx, x, x + w * expAnimProg(anim, 0.4, 0.45), y + ch + 0.5, ui.accentRule ? pal.accent : pal.ink, ui.strokeW);
  y += ch;
  const yAxis = y;
  expAnimWrap(ctx, anim, 0.52, { dy: 4, dur: 0.28 }, () => {
    [0, 6, 12, 18, 23].forEach((h) => {
      const ax = x + h * (bw + gap);
      const align = h === 0 ? "left" : h === 23 ? "right" : "center";
      text(ctx, fmtHour(h), align === "left" ? ax : align === "right" ? ax + bw : ax + bw / 2, yAxis + 15, { size: 10.5, family: MONO, color: pal.inkMuted, align });
    });
  });
  y += 18 + G.g(12);

  // 2×2 Notable Days Milestone Grid
  if (ms.cards.length) {
    const gLblY = y;
    expAnimWrap(ctx, anim, 1.04, { dy: 6, dur: 0.26 }, () => {
      labelRule(ctx, pal, ms.gridLabel, x, gLblY, w);
    });
    y += 16 + G.g(8);
    const colGap = 10;
    const rowGap = 10;
    const cw = (w - colGap) / 2;
    const cardH = 90 * Math.max(0.88, f);
    ms.cards.forEach((c, i) => {
      const cx = x + (i % 2) * (cw + colGap);
      const cy = y + Math.floor(i / 2) * (cardH + rowGap);
      const cd = 1.1 + i * 0.12;
      expAnimWrap(ctx, anim, cd, { dy: 14, scaleFrom: 0.88, ox: cx + cw / 2, oy: cy + cardH / 2, useSpring: true }, () => {
        ctx.fillStyle = pal.paperSub;
        rrect(ctx, cx, cy, cw, cardH, boxR);
        ctx.fill();
        ctx.strokeStyle = pal.rule;
        ctx.lineWidth = ui.strokeW;
        ctx.stroke();
        const tagW = text(ctx, c.tag, cx + 12, cy + 20, { size: 11.5, weight: 800, family: spec.fonts.display, color: pal.accent, maxW: cw * 0.56 });
        text(ctx, c.date, cx + cw - 12, cy + 20, { size: 11, weight: 600, family: MONO, color: pal.inkMuted, align: "right", maxW: cw - tagW - 30 });
        text(ctx, expAnimNum(anim, c.metric, cd + 0.05, 0.52), cx + 12, cy + 46, {
          size: 22,
          weight: ui.boldWeight,
          family: spec.fonts.num,
          italic: spec.numItalic,
          color: pal.ink,
          spacing: -0.6,
          maxW: cw - 24,
        });
        para(ctx, c.detail, cx + 12, cy + 52, cw - 24, { size: 11.5, lh: 1.38, family: spec.fonts.body, color: pal.inkSec, maxLines: 2 });
      });
    });
    const rowsCount = Math.ceil(ms.cards.length / 2);
    y += rowsCount * cardH + Math.max(0, rowsCount - 1) * rowGap;
  }

  return { bottom: y, gaps: G.n };
}

/** Per-skin decorative divider for SBTI Card 02 (exact twin of DOM SVG divider). */
function drawSbtiSkinDivider(ctx, pal, x, y, w) {
  const spec = getSkinSpec(pal);
  const hooks = getThemeHooks(spec.id);
  const mpal = sbtiGetMascotPal(spec.id);
  ctx.save();
  if (hooks?.drawSbtiDivider) {
    hooks.drawSbtiDivider(ctx, pal, mpal, x, y, w);
  } else if (spec.id === "ink") {
    ctx.strokeStyle = pal.accent2;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(x, y + 3);
    ctx.lineTo(x + w, y + 3);
    ctx.stroke();
  } else {
    ctx.strokeStyle = mpal.L;
    ctx.globalAlpha = 0.34;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y + 4);
    for (let sx = x; sx < x + w - 6; sx += 12) {
      ctx.lineTo(sx + 6, y);
      ctx.lineTo(Math.min(x + w, sx + 12), y + 4);
    }
    ctx.stroke();
  }
  ctx.restore();
  return y + 8;
}

/** Compact MBTI-style bipolar gauge with cute Buddy Face Knob (Canvas twin of DOM 4-axis gauge). */
function drawSbtiGauge(ctx, pal, spec, g, x, y, w, isFallback = false, slideFactor = 1) {
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const hooks = getThemeHooks(spec.id);
  const mpal = sbtiGetMascotPal(spec.id);

  // Top row: Left Pole (Q 惜字如金 (Quick)) · Center Live Stat · Right Pole (L 深度长聊 (Long))
  const leftColor = g.lean === "left" ? mpal.A : pal.inkMuted;
  const rightColor = g.lean === "right" ? mpal.A : pal.inkMuted;
  const leftMainStr = g.leftMain || g.leftLabel;
  const rightMainStr = g.rightMain || g.rightLabel;

  const lwMain = text(ctx, leftMainStr, x, y + 10.5, {
    size: 10.5,
    weight: g.lean === "left" ? 800 : 600,
    family: spec.fonts.body,
    color: leftColor,
  });
  if (g.leftEnHint) {
    ctx.save();
    ctx.globalAlpha = g.lean === "left" ? 0.84 : 0.72;
    text(ctx, g.leftEnHint, x + lwMain + 3, y + 10.2, {
      size: 8.8,
      weight: 600,
      family: MONO,
      color: leftColor,
    });
    ctx.restore();
  }

  text(ctx, g.stat, x + w / 2, y + 10.5, {
    size: 9.6,
    weight: 700,
    family: MONO,
    color: pal.inkSec,
    align: "center",
    maxW: w * 0.34,
  });

  if (g.rightEnHint) {
    const rwHint = measure(ctx, g.rightEnHint, 8.8, 600, MONO);
    ctx.save();
    ctx.globalAlpha = g.lean === "right" ? 0.84 : 0.72;
    text(ctx, g.rightEnHint, x + w, y + 10.2, {
      size: 8.8,
      weight: 600,
      family: MONO,
      color: rightColor,
      align: "right",
    });
    ctx.restore();
    text(ctx, rightMainStr, x + w - rwHint - 3, y + 10.5, {
      size: 10.5,
      weight: g.lean === "right" ? 800 : 600,
      family: spec.fonts.body,
      color: rightColor,
      align: "right",
    });
  } else {
    text(ctx, rightMainStr, x + w, y + 10.5, {
      size: 10.5,
      weight: g.lean === "right" ? 800 : 600,
      family: spec.fonts.body,
      color: rightColor,
      align: "right",
    });
  }

  // Track geometry (compact 20px track fits 4 crisp axes cleanly on Card 02)
  const trackY = y + 16;
  const trackH = 20;
  const trackCy = trackY + trackH / 2;
  const glyphSz = 17;
  const tx = x + 24;
  const tw = w - 48;
  const midX = tx + tw / 2;
  const trackR = ui.sbtiTrackR ?? trackH / 2;

  // End glyphs (wrapped in tiny gilt frame when skin enables sbtiFramedGlyph)
  const paintGlyphSlot = (gid, gx, active) => {
    if (ui.sbtiFramedGlyph) {
      ctx.save();
      rrect(ctx, gx - 1.5, trackCy - 9.5, 20, 19, 2);
      ctx.strokeStyle = active ? mpal.A : (pal.gold || "#C9A15A");
      ctx.lineWidth = active ? 1.2 : 0.9;
      ctx.stroke();
      ctx.restore();
    }
    sbtiDrawGlyph(ctx, gid, gx, trackCy - glyphSz / 2, glyphSz, spec.id, { active });
  };
  paintGlyphSlot(g.leftGlyph, x, g.lean === "left");
  paintGlyphSlot(g.rightGlyph, x + w - glyphSz, g.lean === "right");

  // Track base
  ctx.save();
  rrect(ctx, tx, trackY, tw, trackH, trackR);
  ctx.fillStyle = mpal.T;
  ctx.fill();
  ctx.strokeStyle = mpal.L;
  ctx.globalAlpha = ui.sbtiTrackAlpha || 0.6;
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.restore();

  // 25 fine ticks
  const tickPad = 12;
  const tickSpan = tw - tickPad * 2;
  ctx.save();
  ctx.strokeStyle = mpal.L;
  ctx.globalAlpha = 0.34;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 24; i++) {
    const xx = tx + tickPad + (i * tickSpan) / 24;
    const isMaj = i % 6 === 0;
    const th = isMaj ? 8.5 : 4.5;
    ctx.beginPath();
    ctx.moveTo(xx, trackCy - th / 2);
    ctx.lineTo(xx, trackCy + th / 2);
    ctx.stroke();
  }
  ctx.restore();

  // Bipolar fill from center toward knob (smoothly slides out from 0 when slideFactor < 1)
  const halfTravel = tw / 2 - 14;
  const clamped = Math.max(-1, Math.min(1, Number(g.value || 0))) * slideFactor;
  const kx = g.hasValue && !isFallback ? midX + clamped * halfTravel : midX;

  if (g.hasValue && !isFallback) {
    const fx0 = Math.min(midX, kx);
    const fw = Math.max(6, Math.abs(kx - midX));
    ctx.save();
    rrect(ctx, fx0, trackY + 3.5, fw, trackH - 7, ui.sbtiFillR);
    if (hooks?.drawSbtiGaugeFill) {
      hooks.drawSbtiGaugeFill(ctx, pal, mpal, tx, tw, fx0, trackY + 3.5, fw, trackH - 7);
    } else {
      ctx.fillStyle = mpal.A;
      ctx.fill();
      if (spec.id === "ink") {
        ctx.clip();
        ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
        for (let sy = trackY + 4; sy < trackY + trackH - 3; sy += 2.5) ctx.fillRect(fx0, sy, fw, 1);
      }
    }
    ctx.restore();
  }

  // Center split notch ("the line")
  ctx.save();
  ctx.strokeStyle = mpal.L;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(midX, trackY - 2.5);
  ctx.lineTo(midX, trackY + trackH + 2.5);
  ctx.stroke();
  ctx.restore();

  // Cute Buddy-Face Knob sitting right on the slider
  const kr = 9.5;
  ctx.save();
  if (isFallback || !g.hasValue) ctx.globalAlpha = 0.62;
  ctx.beginPath();
  ctx.arc(kx, trackCy, kr, 0, Math.PI * 2);
  ctx.fillStyle = mpal.B;
  ctx.fill();
  ctx.strokeStyle = ui.sbtiKnobStroke || mpal.L;
  ctx.lineWidth = 1.75;
  ctx.stroke();

  if (mpal.glow) {
    ctx.shadowColor = mpal.E;
    ctx.shadowBlur = 3.5;
  }
  if (isFallback || !g.hasValue) {
    ctx.strokeStyle = mpal.E;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(kx - 4.2, trackCy - 2.4);
    ctx.lineTo(kx - 2, trackCy - 0.2);
    ctx.moveTo(kx - 2, trackCy - 2.4);
    ctx.lineTo(kx - 4.2, trackCy - 0.2);
    ctx.moveTo(kx + 2, trackCy - 2.4);
    ctx.lineTo(kx + 4.2, trackCy - 0.2);
    ctx.moveTo(kx + 4.2, trackCy - 2.4);
    ctx.lineTo(kx + 2, trackCy - 0.2);
    ctx.stroke();
  } else {
    ctx.fillStyle = mpal.E;
    ctx.beginPath();
    ctx.arc(kx - 3.2, trackCy - 1.3, 1.25, 0, Math.PI * 2);
    ctx.arc(kx + 3.2, trackCy - 1.3, 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = mpal.K;
    ctx.beginPath();
    ctx.arc(kx - 5.2, trackCy + 1.4, 1.35, 0, Math.PI * 2);
    ctx.arc(kx + 5.2, trackCy + 1.4, 1.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = mpal.E;
    ctx.lineWidth = 1.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(kx - 1.9, trackCy + 1.8);
    ctx.quadraticCurveTo(kx, trackCy + 3.6, kx + 1.9, trackCy + 1.8);
    ctx.stroke();
  }
  ctx.restore();

  return y + 40;
}

function paintSbti(ctx, pal, M, { f, extra, top, w, anim = null }) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const hooks = getThemeHooks(spec.id);
  const mpal = sbtiGetMascotPal(spec.id);
  const x = PX;
  const G = gapper(f, extra);
  const sb = M.sbti;
  let y = top;
  const energy = anim ? (anim.energy ?? 1) : 0;
  const beatP = anim ? (anim.beatPulse || 0) : 0;

  // ── 1. HERO: Specimen Coin (left) + Verdict Column (right) (~172px) ─
  const heroH = 172;
  const coinCx = x + 80;
  const coinCy = y + 86;
  const plateR = 62;
  const ringR = 74;

  // Plate circle (spring pop + subtle beat breathing)
  expAnimWrap(ctx, anim, 0.03, { scaleFrom: 0.72, ox: coinCx, oy: coinCy, useSpring: true }, () => {
    const pScale = anim ? 1 + beatP * 0.025 * energy : 1;
    ctx.save();
    if (pScale !== 1) {
      ctx.translate(coinCx, coinCy);
      ctx.scale(pScale, pScale);
      ctx.translate(-coinCx, -coinCy);
    }
    if (hooks?.drawSbtiPlate) {
      hooks.drawSbtiPlate(ctx, pal, mpal, coinCx, coinCy, plateR);
    } else {
      ctx.beginPath();
      ctx.arc(coinCx, coinCy, plateR, 0, Math.PI * 2);
      if (spec.id === "ink") {
        ctx.fillStyle = "#0B2416";
        ctx.fill();
      } else {
        ctx.fillStyle = mpal.S;
        ctx.globalAlpha *= ui.sbtiPlateAlpha || 0.52;
        ctx.fill();
      }
    }
    ctx.restore();
  });

  // Circular ring text (continuously orbits smoothly during video!)
  const ringItems = sbtiRingChars(sb.ringText, ringR, 8.2);
  const ringCol = ui.sbtiRingColor || (spec.id === "receipt" ? mpal.A : mpal.L);
  const ringAlpha = expAnimProg(anim, 0.08, 0.42);
  const ringOrbitDeg = anim ? anim.lt * (14 + 8 * energy) : 0;
  if (ringAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha *= (ui.sbtiRingAlpha || 0.68) * ringAlpha;
    setFont(ctx, 700, 8.2, MONO);
    ctx.fillStyle = ringCol;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const item of ringItems) {
      ctx.save();
      ctx.translate(coinCx, coinCy);
      ctx.rotate(((item.deg + ringOrbitDeg) * Math.PI) / 180);
      ctx.fillText(item.ch, 0, -ringR);
      ctx.restore();
    }
    ctx.restore();
  }

  // Die-cut mascot sticker centered on coin — springs in with squash & stretch, nods on beat, blinks!
  const mSize = 118;
  const mSp = expAnimSp(anim, 0.12, { stiffness: 230, damping: 12.5 });
  const mAlpha = expAnimProg(anim, 0.12, 0.16);
  const mWob = anim ? Math.sin(anim.lt * 2.9) * 3.8 * energy + beatP * 4.8 * energy : 0;
  const mBob = anim ? -Math.abs(Math.sin(anim.lt * 2.9)) * 3.2 * energy - beatP * 5.2 * energy : 0;
  const mSx = anim ? mSp * (1 + beatP * 0.06 * energy) : 1;
  const mSy = anim ? mSp * (1 - beatP * 0.045 * energy) : 1;
  if (mAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha *= mAlpha;
    sbtiDrawMascot(ctx, sb.code, coinCx - mSize / 2, coinCy - mSize / 2, mSize, spec.id, {
      sticker: true,
      tilt: (sb.code === "404" ? -8 : -4) + mWob,
      blink: anim ? (anim.blink || 0) : 0,
      scaleX: mSx,
      scaleY: mSy,
      bobY: mBob,
    });
    ctx.restore();
  }

  // Override star corner badge on coin (pops + twinkles gently on beat)
  if (sb.isHidden) {
    const bx = coinCx + 66;
    const by = coinCy - 66;
    expAnimWrap(ctx, anim, 0.34, { scaleFrom: 0.2, rotFrom: -0.9, ox: bx, oy: by, useSpring: true }, () => {
      const tw = anim ? 1 + beatP * 0.14 * energy : 1;
      ctx.save();
      if (tw !== 1) {
        ctx.translate(bx, by);
        ctx.scale(tw, tw);
        ctx.translate(-bx, -by);
      }
      ctx.beginPath();
      ctx.arc(bx, by, 11, 0, Math.PI * 2);
      ctx.fillStyle = mpal.A;
      ctx.fill();
      ctx.strokeStyle = pal.paper;
      ctx.lineWidth = 2;
      ctx.stroke();
      sbtiDrawGlyph(ctx, "star", bx - 6.5, by - 6.5, 13, spec.id, { colorOverride: mpal.P });
      ctx.restore();
    });
  }

  // Right column: Tier pill + Issuer + Giant CODE + Name + Alt + 2-line Roast
  const rx = x + 174;
  const rw = w - 174;

  const tierTxt = sb.tierPill;
  const tierW = Math.min(120, measure(ctx, tierTxt, 9.5, 800, MONO, 0.5) + 16);
  const pillR = ui.sbtiPillR;
  expAnimWrap(ctx, anim, 0.16, { dy: -8, dur: 0.28 }, () => {
    ctx.save();
    rrect(ctx, rx, y + 2, tierW, 19, pillR);
    if (sb.isHidden) {
      ctx.fillStyle = mpal.A;
      ctx.fill();
    } else {
      ctx.fillStyle = pal.paperSub;
      ctx.fill();
      ctx.strokeStyle = mpal.L;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
    ctx.restore();
    text(ctx, tierTxt, rx + tierW / 2, y + 14.5, {
      size: 9.5,
      weight: 800,
      family: MONO,
      color: sb.isHidden ? mpal.P : pal.ink,
      align: "center",
      spacing: 0.4,
      maxW: tierW - 8,
    });

    const issTxt = sb.issuerLabel;
    const issMaxW = Math.max(70, rw - tierW - 8);
    const issW = Math.min(issMaxW, measure(ctx, issTxt, 9.2, 700, MONO, 0.3) + 21);
    const issX = rx + rw - issW;
    ctx.save();
    rrect(ctx, issX, y + 2, issW, 19, ui.sbtiIssR);
    ctx.fillStyle = pal.paperSub;
    ctx.fill();
    ctx.strokeStyle = pal.hair;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();
    drawIcon(ctx, resolveAgentIconId(sb.issuerId), issX + 5, y + 6, 11, pal);
    text(ctx, issTxt, issX + 19, y + 14.5, {
      size: 9.2,
      weight: 700,
      family: MONO,
      color: pal.inkSec,
      maxW: issW - 22,
    });
  });

  // Giant CODE (pops cleanly with spring punch!)
  const codeY = y + 76;
  const codeFs = 62;
  const codeFam = ui.codeFont || MONO;
  expAnimWrap(ctx, anim, 0.22, { dy: 16, scaleFrom: 0.8, ox: rx + 72, oy: codeY - 22, useSpring: true, stiffness: 240, damping: 14 }, () => {
    if (hooks?.drawSbtiCodeGhost) {
      hooks.drawSbtiCodeGhost(ctx, pal, mpal, sb, rx, codeY, codeFs, codeFam, rw);
    }
    text(ctx, sb.code, rx, codeY, {
      size: codeFs,
      weight: 900,
      family: codeFam,
      italic: spec.numItalic,
      color: pal.ink,
      spacing: -1.5,
      maxW: rw,
    });
  });

  // Title + alt editorial deck + 2-line Buddy Roast
  const yHeroRef = y;
  const hasAltTitle = Boolean(String(sb.altTitle || "").trim());
  expAnimWrap(ctx, anim, 0.38, { dy: 10, dur: 0.32 }, () => {
    text(ctx, sb.title, rx, yHeroRef + 104, {
      size: M.isEn ? 19 : 21.5,
      weight: 900,
      family: spec.fonts.display,
      color: pal.ink,
      maxW: rw,
    });
    if (hasAltTitle) {
      text(ctx, sb.altTitle, rx, yHeroRef + 120, {
        size: 10.5,
        weight: 600,
        family: MONO,
        color: pal.inkMuted,
        maxW: rw,
      });
    }
  });

  expAnimWrap(ctx, anim, 0.48, { dy: 8, dur: 0.34 }, () => {
    para(ctx, sb.roast, rx, yHeroRef + (hasAltTitle ? 129 : 115), rw, {
      size: 11.8,
      lh: 1.44,
      weight: 600,
      family: spec.fonts.quote,
      color: pal.inkSec,
      maxLines: 2,
    });
  });
  y += heroH;

  // ── 2. 4-LETTER DNA / DIRECT CAUSAL HIDDEN OVERRIDE STRIP ───────────
  y += G.g(5);
  const linH = 26;
  const yLin = y;
  expAnimWrap(ctx, anim, 0.56, { dy: 8, dur: 0.3 }, () => {
    ctx.save();
    rrect(ctx, x, yLin, w, linH, ui.sbtiLinR);
    ctx.fillStyle = pal.paperSub;
    ctx.fill();
    ctx.strokeStyle = sb.isHidden && sb.base ? mpal.A : pal.hair;
    ctx.globalAlpha *= sb.isHidden && sb.base ? 0.55 : 1;
    ctx.lineWidth = sb.isHidden && sb.base ? 1 : 0.9;
    ctx.stroke();
    ctx.restore();

    const stripCode = sb.isHidden && sb.base ? sb.base : sb.code;
    sbtiDrawMascot(ctx, stripCode, x + 8, yLin + 3, 20, spec.id, { sticker: false, tilt: 0 });
    text(ctx, sb.lineageText, x + 34, yLin + 17, {
      size: 11,
      weight: 700,
      family: spec.fonts.body,
      color: sb.isHidden && sb.base ? pal.ink : pal.inkSec,
      maxW: w - 42,
    });
  });
  y += linH + G.g(6);

  // ── 3. SKIN DIVIDER + 4 COMPACT MBTI BIPOLAR GAUGES ─────────────────
  const hasEggs = Array.isArray(sb.eggs) && sb.eggs.length > 0;
  y = drawSbtiSkinDivider(ctx, pal, x, y, w);
  y += G.g(6);
  const gaugeList = sb.gauges || [sb.gaugeA, sb.gaugeB];
  const gaugeStep = hasEggs ? 40 : 42;
  gaugeList.forEach((gItem, gIdx) => {
    const gy = y;
    const gd = 0.66 + gIdx * 0.13;
    const slideF = anim ? Math.max(0, Math.min(1.08, expAnimSp(anim, gd + 0.08, { stiffness: 170, damping: 14 }))) : 1;
    expAnimWrap(ctx, anim, gd, { dy: 8, dur: 0.28 }, () => {
      drawSbtiGauge(ctx, pal, spec, gItem, x, gy, w, sb.isFallback, slideF);
    });
    y += gaugeStep;
    if (gIdx < gaugeList.length - 1) y += G.g(6);
  });
  y += G.g(6);
  y = drawSbtiSkinDivider(ctx, pal, x, y, w);
  y += G.g(7);

  // ── 4. PRO: 4-SLOT HIDDEN EGG TRAY / FREE: 4-AXIS DNA BREAKDOWN STRIP ──
  if (hasEggs) {
    const trayH = 60;
    const eggCount = sb.eggs.length;
    const labelW = 122;
    const yTray = y;
    expAnimWrap(ctx, anim, 1.16, { dy: 8, dur: 0.3 }, () => {
      text(ctx, M.isEn ? "HIDDEN EGGS" : "隐藏款盲盒", x, yTray + 21, {
        size: 12.2,
        weight: 800,
        family: spec.fonts.body,
        color: pal.ink,
        maxW: labelW,
      });
      const countNum = `${sb.unlockedEggCount} / ${eggCount}`;
      const cnW = text(ctx, countNum, x, yTray + 39, {
        size: 12.2,
        weight: 900,
        family: MONO,
        color: mpal.A,
      });
      text(ctx, M.isEn ? "found" : "已解锁", x + cnW + 5, yTray + 39, {
        size: 10.5,
        weight: 600,
        family: spec.fonts.body,
        color: pal.inkMuted,
      });
    });

    const slotsAreaX = x + labelW + 14;
    const slotsAreaW = w - labelW - 14;
    const slotR = 22;
    const slotGap = eggCount > 1 ? (slotsAreaW - eggCount * slotR * 2) / (eggCount - 1) : 0;
    const slotCy = y + 23;

    sb.eggs.forEach((egg, idx) => {
      const cx = slotsAreaX + slotR + idx * (slotR * 2 + slotGap);
      const ed = 1.2 + idx * 0.1;
      expAnimWrap(ctx, anim, ed, { scaleFrom: 0.45, ox: cx, oy: slotCy, useSpring: true }, () => {
        if (egg.unlocked) {
          if (egg.isActive) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, slotCy, slotR + 3.5 + (anim ? beatP * 2.2 * energy : 0), 0, Math.PI * 2);
            ctx.strokeStyle = mpal.A;
            ctx.lineWidth = 2.2;
            ctx.stroke();
            ctx.restore();
          }
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, slotCy, slotR, 0, Math.PI * 2);
          ctx.fillStyle = mpal.S;
          ctx.fill();
          ctx.clip();
          sbtiDrawMascot(ctx, egg.code, cx - 19, slotCy - 19, 38, spec.id, { sticker: false, tilt: 0 });
          ctx.restore();
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, slotCy, slotR, 0, Math.PI * 2);
          ctx.strokeStyle = egg.isActive ? mpal.A : mpal.L;
          ctx.lineWidth = egg.isActive ? 1.6 : 1.3;
          ctx.stroke();
          ctx.restore();

          if (egg.isActive) {
            const sx = cx + 17;
            const sy = slotCy - 17;
            ctx.save();
            ctx.beginPath();
            ctx.arc(sx, sy, 8.2, 0, Math.PI * 2);
            ctx.fillStyle = pal.paper;
            ctx.fill();
            ctx.strokeStyle = mpal.A;
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.restore();
            sbtiDrawGlyph(ctx, "star", sx - 6, sy - 6, 12, spec.id, { active: true });
          }

          text(ctx, egg.code, cx, yTray + 57, {
            size: 9.5,
            weight: 800,
            family: MONO,
            color: egg.isActive ? mpal.A : pal.ink,
            align: "center",
          });
        } else {
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, slotCy, slotR, 0, Math.PI * 2);
          ctx.fillStyle = mpal.L;
          ctx.globalAlpha *= 0.06;
          ctx.fill();
          ctx.clip();
          ctx.strokeStyle = mpal.L;
          ctx.globalAlpha = 0.22;
          ctx.lineWidth = 1;
          for (let d = -slotR * 2; d <= slotR * 2; d += 5) {
            ctx.beginPath();
            ctx.moveTo(cx + d - slotR, slotCy - slotR);
            ctx.lineTo(cx + d + slotR, slotCy + slotR);
            ctx.stroke();
          }
          ctx.globalAlpha = 0.56;
          sbtiDrawMascot(ctx, sb.lockedSprite || "404", cx - 16, slotCy - 16, 32, spec.id, { sticker: false, tilt: 0 });
          ctx.restore();
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, slotCy, slotR, 0, Math.PI * 2);
          ctx.strokeStyle = pal.hair;
          ctx.lineWidth = 1.1;
          ctx.setLineDash([3, 3]);
          ctx.stroke();
          ctx.restore();

          ctx.save();
          ctx.fillStyle = mpal.L;
          ctx.globalAlpha *= 0.72;
          for (let b = 0; b < 3; b++) {
            rrect(ctx, cx - 12.5 + b * 9, yTray + 50.5, 7, 5.5, 1.5);
            ctx.fill();
          }
          ctx.restore();
        }
      });
    });
    y += trayH + G.g(7);
  } else {
    // Free Edition: 4-Axis DNA Breakdown Chip Strip (fills Card 02 cleanly with zero dead air)
    const stripH = 52;
    const labelW = 112;
    const yStrip = y;
    const dnaList = (sb.dnaLetters && sb.dnaLetters.length === 4)
      ? sb.dnaLetters
      : [
          { letter: "—", label: M.isEn ? "Style" : "聊法", glyph: "bolt" },
          { letter: "—", label: M.isEn ? "Focus" : "专注", glyph: "target" },
          { letter: "—", label: M.isEn ? "Clock" : "作息", glyph: "sun" },
          { letter: "—", label: M.isEn ? "Control" : "放手", glyph: "auto" },
        ];
    expAnimWrap(ctx, anim, 1.16, { dy: 8, dur: 0.3 }, () => {
      text(ctx, M.isEn ? "CORE TYPE" : "四维人格解码", x, yStrip + 21, {
        size: 11.8,
        weight: 800,
        family: spec.fonts.body,
        color: pal.ink,
        maxW: labelW,
      });
      text(ctx, sb.isFallback ? (M.isEn ? "SAMPLE < 15" : "样本不足") : `${sb.base || sb.code} · 16 TYPES`, x, yStrip + 38, {
        size: 10.2,
        weight: 700,
        family: MONO,
        color: mpal.A,
        maxW: labelW,
      });
    });
    const cellsX = x + labelW + 10;
    const cellsW = w - labelW - 10;
    const cellGap = 6;
    const cellW = (cellsW - cellGap * 3) / 4;
    dnaList.forEach((d, idx) => {
      const cx0 = cellsX + idx * (cellW + cellGap);
      const cd = 1.2 + idx * 0.08;
      expAnimWrap(ctx, anim, cd, { dy: 10, scaleFrom: 0.88, ox: cx0 + cellW / 2, oy: yStrip + stripH / 2, useSpring: true }, () => {
        ctx.save();
        rrect(ctx, cx0, yStrip + 3, cellW, stripH - 6, ui.sbtiLinR);
        ctx.fillStyle = pal.paperSub;
        ctx.fill();
        ctx.strokeStyle = pal.hair;
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.restore();
        sbtiDrawGlyph(ctx, d.glyph || "star", cx0 + cellW / 2 - 15, yStrip + 10, 12, spec.id, { active: !sb.isFallback });
        text(ctx, d.letter || "—", cx0 + cellW / 2 + 2, yStrip + 21, {
          size: 13.5,
          weight: 900,
          family: MONO,
          color: mpal.A,
          align: "left",
        });
        text(ctx, d.label || "", cx0 + cellW / 2, yStrip + 39, {
          size: 9.2,
          weight: 700,
          family: spec.fonts.body,
          color: pal.inkSec,
          align: "center",
          maxW: cellW - 8,
        });
      });
    });
    y += stripH + G.g(7);
  }

  // ── 5. 1-LINE WHY FOOTER ────────────────────────────────────────────
  const yWhy = y;
  expAnimWrap(ctx, anim, 1.58, { dy: 6, dur: 0.3 }, () => {
    const whyLeadW = text(ctx, sb.whyLead, x, yWhy + 12, {
      size: 11.2,
      weight: 800,
      family: spec.fonts.body,
      color: pal.ink,
    });
    text(ctx, sb.whyLine, x + whyLeadW, yWhy + 12, {
      size: 11.2,
      weight: 500,
      family: spec.fonts.body,
      color: pal.inkSec,
      maxW: w - whyLeadW,
    });
  });
  y += 17;

  return { bottom: y, gaps: G.n };
}

function paintLetterLine(ctx, pal, line, offset, emphasis, x, y, size) {
  const blue = pal.id === "ink" || pal.id === "acid" ? "#8AC5FF" : "#2059B5";
  let left = x;
  for (const run of letterRuns(line, offset, emphasis)) {
    const width = ctx.measureText(run.text).width;
    if (run.style === "gold") {
      ctx.fillStyle = "#E8AE27";
      ctx.fillRect(left, y + size * 0.17, width, size * 0.13);
    }
    ctx.fillStyle = run.style === "blue" ? blue : pal.ink;
    ctx.fillText(run.text, left, y);
    left += width;
  }
}

function paintLetter(ctx, pal, M, { f, extra, top, w, anim = null }) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const x = PX;
  const G = gapper(f, extra);
  const L = M.letter;
  let y = top;
  const R = 27;
  const yHead = y;
  expAnimWrap(ctx, anim, 0.04, { scaleFrom: 0.45, rotFrom: -0.25, ox: x + R, oy: yHead + R, useSpring: true }, () => {
    ctx.fillStyle = pal.paperSub;
    if (ui.letterAvatarSquare) {
      rrect(ctx, x, yHead, R * 2, R * 2, ui.letterAvatarR);
      ctx.fill();
      ctx.strokeStyle = pal.rule;
      ctx.lineWidth = ui.strokeW;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(x + R, yHead + R, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.rule;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    drawIcon(ctx, L.harnessId, x + R - 15, yHead + R - 15, 30, pal);
  });
  expAnimWrap(ctx, anim, 0.12, { dx: 12, dy: 0, dur: 0.34 }, () => {
    const dispTitle = spec.id === "ink" ? `> ${L.title}` : L.title;
    text(ctx, dispTitle, x + 2 * R + 14, yHead + 30, {
      size: M.isEn || spec.id === "ink" ? 20 : 28,
      weight: M.isEn ? 800 : 900,
      family: spec.fonts.display,
      color: pal.ink,
      spacing: M.isEn ? 0.5 : 1,
      maxW: w - 2 * R - 14 - 138,
    });
    text(ctx, L.from, x + 2 * R + 14, yHead + 50, {
      size: 12, weight: 600, family: L.emphasis ? SANS : MONO,
      color: L.emphasis ? pal.inkSec : pal.inkMuted,
      spacing: L.emphasis ? 0 : 0.6, maxW: w - 2 * R - 14 - 138,
    });
  });
  expAnimWrap(ctx, anim, 0.3, { scaleFrom: 1.85, rotFrom: 0.28, ox: x + w - 34, oy: yHead + R, useSpring: true, stiffness: 240, damping: 16 }, () => {
    drawPostmark(ctx, pal, x + w - 34, yHead + R, M.year, L.postmarkSub);
  });
  y += 2 * R + G.g(18);
  const rp = expAnimProg(anim, 0.24, 0.36);
  rule(ctx, x, x + w * rp, y, ui.accentRule ? pal.accent : pal.ink, ui.accentRule ? 1.8 : 1.2);
  if (ui.letterDoubleRule) rule(ctx, x, x + w * rp, y + 3.5, pal.ink, 0.5);
  y += 3.5 + G.g(8);
  const bodySource = L.text;
  const bodyParas = String(bodySource || "").split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const bodyVisLen = expVisualLen(bodySource);
  const isDense = bodyVisLen > 165 || bodyParas.length >= 2;
  const baseSize = spec.id === "ink" ? (isDense ? 13.8 : 15) : (isDense ? 15.0 : 16.5);
  const size = baseSize * Math.max(0.82, f);
  const lineH = size * (isDense ? 1.82 : 2.0);
  const paraGap = isDense ? size * 0.45 : size * 0.35;
  setFont(ctx, 400, size, spec.fonts.quote);
  let lineIdx = 0, cursor = 0;
  bodyParas.forEach((para, pIdx) => {
    const pLines = wrapLines(ctx, para, w).filter((l, i, arr) => l || i < arr.length - 1);
    pLines.forEach((l) => {
      const offset = L.text.indexOf(l, cursor);
      cursor = offset + l.length;
      const lt = y;
      const ld = 0.42 + Math.min(lineIdx, 10) * 0.12;
      rule(ctx, x, x + w * expAnimProg(anim, ld - 0.06, 0.28), lt + lineH - 3.5, pal.hair, 0.8, spec.id === "ink" ? [3, 3] : null);
      expAnimWrap(ctx, anim, ld, { dy: 9, dur: 0.36 }, () => {
        ctx.fillStyle = pal.ink;
        setFont(ctx, 400, size, spec.fonts.quote);
        paintLetterLine(ctx, pal, l, offset, L.emphasis, x, lt + lineH / 2 + size * 0.35, size);
      });
      y += lineH;
      lineIdx += 1;
    });
    if (pIdx < bodyParas.length - 1) y += paraGap;
  });

  if (L.hasPage2) {
    y += G.g(14);
    const contDelay = Math.min(2.1, 0.5 + Math.min(lineIdx, 10) * 0.12);
    expAnimWrap(ctx, anim, contDelay, { dx: -8, dy: 0, dur: 0.32 }, () => {
      text(ctx, L.pageLabel || (M.isEn ? "CONT'D · 1 / 2 →" : "续下页 · 1 / 2 →"), x + w, y + 14, {
        size: 12,
        weight: 700,
        family: MONO,
        color: pal.accent,
        align: "right",
        spacing: 0.8,
      });
    });
    y += 22;
    return { bottom: y, gaps: G.n };
  }

  return paintLetterClosing(ctx, pal, spec, L, x, y, w, G, anim, 0.52 + Math.min(lineIdx, 10) * 0.12);
}

function paintLetter2(ctx, pal, M, { f, extra, top, w, anim = null }) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const x = PX;
  const G = gapper(f, extra);
  const L2 = M.letter2 || M.letter;
  let y = top;

  const R = 18;
  const yHead = y;
  expAnimWrap(ctx, anim, 0.04, { scaleFrom: 0.5, rotFrom: -0.2, ox: x + R, oy: yHead + R, useSpring: true }, () => {
    ctx.fillStyle = pal.paperSub;
    if (ui.letterAvatarSquare) {
      rrect(ctx, x, yHead, 2 * R, 2 * R, ui.letterAvatarR || 5);
      ctx.fill();
      ctx.strokeStyle = pal.rule;
      ctx.lineWidth = ui.strokeW;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(x + R, yHead + R, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.rule;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    drawIcon(ctx, L2.harnessId, x + R - 11, yHead + R - 11, 22, pal);
  });
  expAnimWrap(ctx, anim, 0.1, { dx: 10, dy: 0, dur: 0.3 }, () => {
    const dispTitle = spec.id === "ink" ? `> ${L2.title}` : L2.title;
    text(ctx, dispTitle, x + 2 * R + 12, yHead + 18, {
      size: M.isEn || spec.id === "ink" ? 16 : 20,
      weight: 800,
      family: spec.fonts.display,
      color: pal.ink,
      spacing: M.isEn ? 0.4 : 0.8,
      maxW: w - 2 * R - 16,
    });
    text(ctx, L2.from, x + 2 * R + 12, yHead + 34, {
      size: 11,
      weight: 600,
      family: MONO,
      color: pal.inkMuted,
      spacing: 0.6,
      maxW: w - 2 * R - 16,
    });
  });
  y += 2 * R + G.g(14);
  const rp = expAnimProg(anim, 0.2, 0.34);
  rule(ctx, x, x + w * rp, y, ui.accentRule ? pal.accent : pal.ink, ui.accentRule ? 1.5 : 1.0);
  if (ui.letterDoubleRule) rule(ctx, x, x + w * rp, y + 3.2, pal.ink, 0.5);
  y += 3.5 + G.g(8);

  const bodyParas = String(L2.text || "").split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const bodyVisLen = expVisualLen(L2.text);
  const isDense = bodyVisLen > 165 || bodyParas.length >= 2;
  const baseSize = spec.id === "ink" ? (isDense ? 13.8 : 15) : (isDense ? 15.0 : 16.5);
  const size = baseSize * Math.max(0.82, f);
  const lineH = size * (isDense ? 1.82 : 2.0);
  const paraGap = isDense ? size * 0.45 : size * 0.35;
  setFont(ctx, 400, size, spec.fonts.quote);
  let lineIdx = 0, cursor = 0;
  bodyParas.forEach((para, pIdx) => {
    const pLines = wrapLines(ctx, para, w).filter((l, i, arr) => l || i < arr.length - 1);
    pLines.forEach((l) => {
      const offset = L2.text.indexOf(l, cursor);
      cursor = offset + l.length;
      const lt = y;
      const ld = 0.36 + Math.min(lineIdx, 10) * 0.12;
      rule(ctx, x, x + w * expAnimProg(anim, ld - 0.06, 0.28), lt + lineH - 3.5, pal.hair, 0.8, spec.id === "ink" ? [3, 3] : null);
      expAnimWrap(ctx, anim, ld, { dy: 9, dur: 0.34 }, () => {
        ctx.fillStyle = pal.ink;
        setFont(ctx, 400, size, spec.fonts.quote);
        paintLetterLine(ctx, pal, l, offset, L2.emphasis, x, lt + lineH / 2 + size * 0.35, size);
      });
      y += lineH;
      lineIdx += 1;
    });
    if (pIdx < bodyParas.length - 1) y += paraGap;
  });

  if (L2.nextId) {
    y += G.g(14);
    text(ctx, L2.pageLabel, x + w, y + 14, { size: 12, weight: 700, family: MONO, color: pal.accent, align: "right" });
    return { bottom: y + 22, gaps: G.n };
  }
  return paintLetterClosing(ctx, pal, spec, L2, x, y, w, G, anim, 0.46 + Math.min(lineIdx, 10) * 0.12);
}

// The seal center is only 36px to the right of the signature and date.
// Keep the entire rotating stamp within that margin, including early frames.
function paintLetterClosing(ctx, pal, spec, letter, x, y, w, G, anim, signDelay) {
  const sealS = 44;
  const signRight = x + w - sealS - 14;
  const top = y + G.g(18);
  setFont(ctx, 700, 16, spec.fonts.display);
  const lines = wrapLines(ctx, letter.sign, w - sealS - 30);
  const lastTop = top + Math.max(0, lines.length - 1) * 20;
  expAnimWrap(ctx, anim, signDelay, { dx: -10, dy: 0, dur: 0.34 }, () => {
    lines.forEach((line, i) => {
      text(ctx, line, signRight, top + 20 * (i + 1), {
        size: 16, weight: 700, family: spec.fonts.display, color: pal.ink, align: "right",
      });
    });
    text(ctx, letter.date, signRight, lastTop + 39, { size: 12, weight: 500, family: MONO, color: pal.inkMuted, align: "right" });
  });
  const cx = x + w - sealS / 2;
  const cy = lastTop + sealS / 2;
  expSealPress(ctx, anim, signDelay + 0.14, cx, cy, sealS / 2, pal, {
    scaleFrom: 1.14, rotFrom: -0.04, dy: 0, ox: cx, oy: cy, useSpring: true, stiffness: 250, damping: 16,
  }, () => drawSquareSeal(ctx, pal, cx, cy, sealS, letter.sealLines, -8));
  return { bottom: lastTop + sealS, gaps: G.n };
}

/* ------------------------------------------------------------------ */
/* Skin-native Visual Redaction + 3 Composite Painters (v8)           */
/* ------------------------------------------------------------------ */

/**
 * Draws an opaque, non-reversible visual redaction span directly on Canvas
 * (zero real text painted underneath; bucketed width prevents length side-channel leaks).
 */
export function drawRedactedSpan(ctx, pal, x, y, w, h, seed = "nda", styleMode = "mosaic", tag = "") {
  ctx.save();
  if (styleMode === "bar") {
    ctx.fillStyle = pal.isDark ? "#E6EDF3" : "#1B1917";
    rrect(ctx, x, y, w, h, 1.5);
    ctx.fill();
    if (tag || w >= 66) {
      text(ctx, tag || "REDACTED", x + w / 2, y + h * 0.72, {
        size: Math.min(9.5, h * 0.58),
        weight: 800,
        family: MONO,
        color: pal.isDark ? "#111418" : pal.accent,
        align: "center",
        spacing: 0.8,
        maxW: w - 8,
      });
    }
  } else {
    // Classic monochrome pixel-block mosaic — identical grid & ink alphas to DOM SVG
    const grid = redactMosaicCells(seed, w, h);
    ctx.fillStyle = pal.ink;
    for (const c of grid.cells) {
      ctx.globalAlpha = c.a;
      ctx.fillRect(x + c.x, y + c.y, c.s, c.s);
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** Composite Card A: Asymmetric 2×3 Brutalist Bento Poster (Acid Poster flagship) */
function paintBento(ctx, pal, M, { f, extra, top, w, lite = 0 }) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const boxR = ui.boxR;
  const x = PX;
  const G = gapper(f, extra);
  const b = M.bento;
  let y = secTitle(ctx, pal, b.title, b.sub, x, top, w, f, lite);
  y += G.g(12);

  const drawBox = (bx, by, bw, bh, accentBar = null) => {
    ctx.save();
    rrect(ctx, bx, by, bw, bh, boxR);
    ctx.fillStyle = pal.paperSub;
    ctx.fill();
    if (accentBar) {
      ctx.clip();
      ctx.fillStyle = accentBar;
      ctx.fillRect(bx, by, bw, 3.5);
    }
    ctx.restore();
    ctx.strokeStyle = ui.ruleBorder ? pal.rule : pal.hair;
    ctx.lineWidth = ui.strokeW;
    rrect(ctx, bx + 0.5, by + 0.5, bw - 1, bh - 1, boxR);
    ctx.stroke();
  };

  // Row 1: Full-width Token & Cost hero slab
  const r1h = 114 * Math.max(0.88, f);
  drawBox(x, y, w, r1h, pal.accent);
  text(ctx, b.heroLabel, x + 16, y + 23, { size: 11, weight: 800, family: MONO, color: pal.accent, spacing: 1.2 });
  text(ctx, b.heroNum, x + 16, y + 78 * Math.max(0.88, f), {
    size: 58 * Math.max(0.88, f),
    weight: 900,
    family: spec.fonts.num,
    italic: spec.numItalic,
    color: pal.ink,
    spacing: -2,
    maxW: w * 0.54,
  });
  text(ctx, b.heroBadge, x + 16, y + r1h - 14, { size: 12, weight: 700, family: spec.fonts.body, color: pal.inkSec, maxW: w * 0.56 });
  // Right half of Row 1: API-equiv / redacted
  const rx = x + w - 16;
  text(ctx, b.costLabel, rx, y + 25, { size: 11, weight: 700, family: MONO, color: pal.inkMuted, align: "right" });
  if (b.costRedacted) {
    drawRedactedSpan(ctx, pal, rx - 122, y + 40, 122, 24, `bento-cost-${M.year}`, M.redactStyle, M.isEn ? "NDA" : "保密");
  } else {
    text(ctx, b.costValue, rx, y + 66, { size: 22, weight: 900, family: spec.fonts.num, italic: spec.numItalic, color: pal.accent2, align: "right", maxW: w * 0.4 });
  }
  text(ctx, M.period?.labelEn || M.year, rx, y + r1h - 14, { size: 11, weight: 700, family: MONO, color: pal.inkMuted, align: "right" });
  y += r1h + 10;

  // Row 2: 60% Top Stack / 40% Max Auto Run
  const r2h = 110 * Math.max(0.88, f);
  const gap = 10;
  const w2L = Math.round((w - gap) * 0.58);
  const w2R = w - gap - w2L;
  drawBox(x, y, w2L, r2h, pal.accent2);
  text(ctx, M.isEn ? "TOP AGENT & MODEL" : "头号搭子 & 本命模型", x + 14, y + 22, { size: 10.5, weight: 800, family: MONO, color: pal.inkMuted, spacing: 0.8 });
  if (b.topAgent) {
    drawIcon(ctx, resolveAgentIconId(b.topAgent.id), x + 14, y + 34, 18, pal);
    text(ctx, b.topAgent.name, x + 38, y + 48, { size: 15, weight: 800, family: spec.fonts.display, color: pal.ink, maxW: w2L - 92 });
    text(ctx, b.topAgent.pct, x + w2L - 14, y + 48, { size: 15, weight: 900, family: spec.fonts.num, color: pal.accent, align: "right" });
  }
  rule(ctx, x + 14, x + w2L - 14, y + 62, pal.hair);
  if (b.topModel) {
    drawIcon(ctx, b.topModel.provider, x + 14, y + 72, 18, pal);
    text(ctx, b.topModel.name, x + 38, y + 86, { size: 13.5, weight: 700, family: MONO, color: pal.ink, maxW: w2L - 92 });
    text(ctx, b.topModel.pct, x + w2L - 14, y + 86, { size: 14, weight: 800, family: spec.fonts.num, color: pal.accent2, align: "right" });
  }

  drawBox(x + w2L + gap, y, w2R, r2h, pal.accent);
  text(ctx, M.isEn ? "LONGEST TOOL RUN" : "最长无人连跑", x + w2L + gap + 14, y + 22, { size: 10.5, weight: 800, family: MONO, color: pal.inkMuted });
  text(ctx, b.maxSteps, x + w2L + gap + 14, y + 70, {
    size: 42 * Math.max(0.86, f),
    weight: 900,
    family: spec.fonts.num,
    italic: spec.numItalic,
    color: pal.accent,
    maxW: w2R - 28,
  });
  text(ctx, b.partialTools ? b.toolCalls : M.isEn ? `${b.toolCalls} tool calls` : `共 ${b.toolCalls} 次调用`, x + w2L + gap + 14, y + r2h - 14, { size: 11.5, weight: 700, family: MONO, color: pal.inkSec, maxW: w2R - 28 });
  y += r2h + 10;

  // Row 3: 44% Latest Session / 56% Longest Streak
  const r3h = 98 * Math.max(0.88, f);
  const w3L = Math.round((w - gap) * 0.44);
  const w3R = w - gap - w3L;
  drawBox(x, y, w3L, r3h);
  text(ctx, M.isEn ? (M.milestones?.isLate ? "LATEST SESSION" : "BUSIEST HOUR") : "最晚一战", x + 14, y + 22, { size: 10.5, weight: 800, family: MONO, color: pal.inkMuted });
  text(ctx, b.latestTime, x + 14, y + 66, { size: 38 * Math.max(0.86, f), weight: 900, family: spec.fonts.num, italic: spec.numItalic, color: pal.ink });
  text(ctx, M.isEn ? `${b.lateDays} late nights` : `${b.lateDays} 天深夜活跃`, x + 14, y + r3h - 13, { size: 11.5, weight: 600, family: MONO, color: pal.inkSec });

  drawBox(x + w3L + gap, y, w3R, r3h, pal.accent2);
  text(ctx, M.isEn ? "LONGEST STREAK" : "最长连续作战", x + w3L + gap + 14, y + 22, { size: 10.5, weight: 800, family: MONO, color: pal.inkMuted });
  text(ctx, M.isEn ? `${b.streak} days` : `连续 ${b.streak} 天`, x + w3L + gap + 14, y + 64, {
    size: 32 * Math.max(0.86, f),
    weight: 900,
    family: spec.fonts.num,
    italic: spec.numItalic,
    color: pal.accent2,
    maxW: w3R - 28,
  });
  text(ctx, b.streakMeta, x + w3L + gap + 14, y + r3h - 13, { size: 11.5, weight: 600, family: MONO, color: pal.inkSec, maxW: w3R - 28 });
  y += r3h + 12;

  // Ticker strip
  ctx.fillStyle = ui.tickerBgAccent ? pal.accent : pal.ink;
  ctx.fillRect(x, y, w, 26);
  text(ctx, b.ticker, x + w / 2, y + 17, {
    size: 11.5,
    weight: 800,
    family: MONO,
    color: ui.tickerBgAccent ? pal.onAccent : pal.paper,
    align: "center",
    spacing: 1,
    maxW: w - 16,
  });
  y += 26;

  return { bottom: y, gaps: G.n };
}

/** Composite Card B: 3-in-1 Compact Stack Ledger (Receipt Roll & Midnight CLI) */
function paintStack(ctx, pal, M, { f, extra, top, w, lite = 0 }) {
  const spec = getSkinSpec(pal);
  const x = PX;
  const G = gapper(f, extra);
  const st = M.stack;
  let y = secTitle(ctx, pal, st.title, st.sub, x, top, w, f, lite);
  y += G.g(10);

  // Section 1: Top 4 Agents
  y = labelRule(ctx, pal, st.agentsLabel, x, y, w);
  y += 6;
  const aRowH = 29 * Math.max(0.86, f);
  st.agents.forEach((a, i) => {
    const by = y + aRowH / 2 + 4.5;
    text(ctx, a.rank, x, by, { size: 12.5, weight: 700, family: spec.fonts.num, color: i === 0 ? pal.accent : pal.inkMuted });
    drawIcon(ctx, resolveAgentIconId(a.id), x + 24, y + (aRowH - 15) / 2, 15, pal);
    text(ctx, a.name, x + 46, by, { size: 13.5, weight: 700, family: spec.fonts.body, color: pal.ink, maxW: 112 });
    drawSkinBar(ctx, pal, x + 166, by - 7.5, w - 166 - 104, 7, a.w, i === 0 ? pal.accent : a.color, { isLead: i === 0 });
    text(ctx, a.turns, x + w - 44, by, { size: 11.5, weight: 600, family: MONO, color: pal.inkMuted, align: "right" });
    text(ctx, a.pct, x + w, by, { size: 13.5, weight: 800, family: spec.fonts.num, color: i === 0 ? pal.accent : pal.ink, align: "right" });
    y += aRowH;
  });

  // Section 2: Top 3 Models
  y += G.g(12);
  y = labelRule(ctx, pal, st.modelsLabel, x, y, w);
  y += 6;
  const mRowH = 30 * Math.max(0.86, f);
  st.models.forEach((m, i) => {
    const by = y + 14;
    text(ctx, m.rank, x, by, { size: 12.5, weight: 700, family: spec.fonts.num, color: i === 0 ? pal.accent : pal.inkMuted });
    drawIcon(ctx, m.provider, x + 24, y + 2, 15, pal);
    text(ctx, m.model, x + 46, by, { size: 13.5, weight: 700, family: MONO, color: pal.ink, maxW: w - 156 });
    text(ctx, `${m.tokens} · ${m.sharePct}%`, x + w, by, { size: 12.5, weight: 700, family: MONO, color: i === 0 ? pal.accent : pal.inkSec, align: "right" });
    drawSkinBar(ctx, pal, x + 24, y + 21, w - 24, 3.5, m.w, i === 0 ? pal.accent : m.color, { isLead: i === 0 });
    y += mRowH;
  });

  // Section 3: Top 4 Skills (2×2 compact chips)
  y += G.g(12);
  y = labelRule(ctx, pal, st.skillsLabel, x, y, w);
  y += 8;
  if (st.skills.length) {
    const colW = (w - 10) / 2;
    const chipH = 30;
    st.skills.forEach((sk, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const cx = x + col * (colW + 10);
      const cy = y + row * (chipH + 8);
      ctx.fillStyle = pal.paperSub;
      rrect(ctx, cx, cy, colW, chipH, (spec.ui || DEFAULT_SKIN_UI).boxRXs);
      ctx.fill();
      ctx.strokeStyle = i === 0 ? pal.accent : pal.hair;
      ctx.lineWidth = i === 0 ? 1.2 : 0.9;
      ctx.stroke();
      text(ctx, sk.name, cx + 10, cy + 19, { size: 12, weight: 700, family: MONO, color: pal.ink, maxW: colW - 64 });
      text(ctx, sk.countText, cx + colW - 10, cy + 19, { size: 11.5, weight: 700, family: MONO, color: i === 0 ? pal.accent : pal.inkSec, align: "right" });
    });
    y += Math.ceil(st.skills.length / 2) * (chipH + 8) - 4;
  } else {
    text(ctx, M.skills.emptyText, x, y + 16, { size: 12.5, family: spec.fonts.body, color: pal.inkMuted });
    y += 24;
  }

  return { bottom: y, gaps: G.n };
}

const EVAL_DOT_COLOR = {
  green: "#22C55E",
  yellow: "#EAB308",
  red: "#EF4444",
  neutral: "#94A3B8",
};

/** Composite Card C: Agent Health Lab Report / Eval Diagnostics (体检化验单) */
function paintEval(ctx, pal, M, { f, extra, top, w, lite = 0 }) {
  const spec = getSkinSpec(pal);
  const boxR = (spec.ui || DEFAULT_SKIN_UI).boxRSm;
  const x = PX;
  const G = gapper(f, extra);
  const ev = M.eval;
  let y = secTitle(ctx, pal, ev.title, ev.sub, x, top, w, f, lite);
  y += G.g(6);

  // Sample size banner
  ctx.fillStyle = pal.paperSub;
  rrect(ctx, x, y, w, 24, boxR);
  ctx.fill();
  ctx.strokeStyle = pal.hair;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  text(ctx, ev.sampleText, x + 10, y + 16, { size: 11, weight: 700, family: MONO, color: pal.inkSec, maxW: w - 20 });
  y += 24 + G.g(8);

  // 5 Lab diagnostic rows (Status dot + Label + Value + Ref + wrapped diagnosis/fix)
  const items = lite >= 2 ? ev.items.slice(0, 4) : ev.items;
  const subSize = lite >= 1 ? 10.5 : 10.4;
  const subLh = 1.32;
  const subMaxLines = lite >= 1 ? 1 : 2;
  const minRowH = (lite >= 1 ? 42 : 44) * Math.max(0.88, f);
  const rowGap = lite >= 1 ? 5 : 5;
  items.forEach((it) => {
    const dotCol = EVAL_DOT_COLOR[it.status] || EVAL_DOT_COLOR.neutral;
    const subLine = lite >= 1 ? it.diag : `${it.diag} · ${it.fix}`;
    const subTop = y + 24;
    const subEnd = para(ctx, subLine, x + 14, subTop, w - 24, {
      size: subSize,
      lh: subLh,
      weight: 500,
      family: spec.fonts.body,
      maxLines: subMaxLines,
      dry: true,
    });
    const rowH = Math.max(minRowH, Math.ceil(subEnd - y + 7));
    ctx.save();
    rrect(ctx, x, y, w, rowH, boxR);
    ctx.fillStyle = pal.paperSub;
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = dotCol;
    ctx.fillRect(x, y, 3.2, rowH);
    ctx.restore();
    ctx.strokeStyle = pal.hair;
    ctx.lineWidth = 0.8;
    rrect(ctx, x + 0.4, y + 0.4, w - 0.8, rowH - 0.8, boxR);
    ctx.stroke();

    // Top line: dot + label | ref | bold value
    ctx.beginPath();
    ctx.arc(x + 14, y + 14.5, 4, 0, Math.PI * 2);
    ctx.fillStyle = dotCol;
    ctx.fill();
    const lw = text(ctx, it.label, x + 24, y + 18.5, { size: 13, weight: 800, family: spec.fonts.display, color: pal.ink, maxW: 145 });
    text(ctx, it.ref, x + 24 + lw + 8, y + 18, { size: 10.5, weight: 600, family: MONO, color: pal.inkMuted, maxW: 110 });
    text(ctx, it.value, x + w - 11, y + 18.5, { size: 12.5, weight: 800, family: MONO, color: it.status === "red" ? dotCol : pal.ink, align: "right", maxW: 195 });

    // Bottom wrapped line(s): diagnosis + fix without single-line truncation
    para(ctx, subLine, x + 14, subTop, w - 24, {
      size: subSize,
      lh: subLh,
      weight: 500,
      family: spec.fonts.body,
      color: pal.inkSec,
      maxLines: subMaxLines,
    });
    y += rowH + rowGap;
  });

  // Compact Harness Workload Matrix
  if (ev.matrix.length && lite < 3) {
    y += G.g(6);
    y = labelRule(ctx, pal, ev.matrixLabel, x, y, w);
    y += 5;
    const mH = 22;
    ev.matrix.slice(0, lite >= 1 ? 3 : 4).forEach((m) => {
      drawIcon(ctx, resolveAgentIconId(m.id), x + 2, y + 3.5, 13, pal);
      text(ctx, m.name, x + 21, y + 14.5, { size: 12, weight: 700, family: MONO, color: pal.ink, maxW: 106 });
      text(ctx, `${m.tpt}  ${m.p90}`, x + 134, y + 14.5, { size: 11, weight: 600, family: MONO, color: pal.inkSec, maxW: 132 });
      text(ctx, `RW ${m.rework}`, x + 286, y + 14.5, { size: 11, weight: 600, family: MONO, color: pal.inkMuted, maxW: 78 });
      text(ctx, m.role, x + w, y + 14.5, { size: 11, weight: 700, family: spec.fonts.body, color: pal.accent2, align: "right", maxW: 96 });
      y += mH;
    });
  }

  y += G.g(6);
  text(ctx, ev.footNote, x, y + 11, { size: 10.5, weight: 500, family: MONO, color: pal.inkMuted, maxW: w });
  y += 14;
  return { bottom: y, gaps: G.n };
}

/**
 * Video-only Act 3 spotlight card: amplifies #1 Agent & #1 Model with big icons and
 * headline stats so viewers read the key takeaway effortlessly in 3.4 seconds
 * (full 7-row rankings remain on the static cards).
 */
function paintVideoDuo(ctx, pal, M, { f, extra, top, w, lite = 0, anim = null }) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const boxR = ui.boxRLg;
  const x = PX;
  const G = gapper(f, extra);
  const a = M.arena;
  const md = M.models;
  const leadAgent = a.rows[0] || null;
  const leadModel = md.lead || null;
  const energy = anim ? (anim.energy ?? 1) : 0;
  const beatP = anim ? (anim.beatPulse || 0) : 0;

  const title = M.isEn ? "Top Agent & Model" : (M.theme === "guofeng" ? "群英谱 · 天工神机榜" : "主力搭子 · 本命模型");
  const sub = M.isEn
    ? `${a.count} agents · full rankings on static cards`
    : `${a.count} 位搭子在岗 · 完整榜单见静态卡片`;
  let y = top;
  if (anim) {
    let endY = top;
    expAnimWrap(ctx, anim, 0.02, { dy: 12, dur: 0.32 }, () => {
      endY = secTitle(ctx, pal, title, sub, x, top, w, f, lite);
    });
    if (endY === top) {
      ctx.save();
      ctx.globalAlpha = 0;
      endY = secTitle(ctx, pal, title, sub, x, top, w, f, lite);
      ctx.restore();
    }
    y = endY;
  } else {
    y = secTitle(ctx, pal, title, sub, x, top, w, f, lite);
  }
  y += G.g(16);

  // Panel 1: #1 Agent Hero Spotlight
  const ah = 188;
  const yP1 = y;
  expAnimWrap(ctx, anim, 0.14, { dy: 18, scaleFrom: 0.94, ox: x + w / 2, oy: yP1 + ah / 2, useSpring: true }, () => {
    ctx.fillStyle = pal.paperSub;
    rrect(ctx, x, yP1, w, ah, boxR);
    ctx.fill();
    ctx.strokeStyle = ui.accentRule ? pal.accent : pal.rule;
    ctx.lineWidth = ui.strokeWAccent;
    ctx.stroke();

    if (leadAgent) {
      const iCx = x + 51;
      const iCy = yP1 + 51;
      expAnimWrap(ctx, anim, 0.22, { scaleFrom: 0.4, rotFrom: -0.34, ox: iCx, oy: iCy, useSpring: true, stiffness: 230, damping: 13 }, () => {
        const bS = anim ? 1 + beatP * 0.055 * energy : 1;
        ctx.save();
        if (bS !== 1) {
          ctx.translate(iCx, iCy);
          ctx.scale(bS, bS);
          ctx.translate(-iCx, -iCy);
        }
        ctx.fillStyle = pal.paper;
        rrect(ctx, x + 20, yP1 + 20, 62, 62, ui.iconBoxRLg);
        ctx.fill();
        ctx.strokeStyle = pal.hair;
        ctx.lineWidth = 1;
        ctx.stroke();
        drawIcon(ctx, resolveAgentIconId(leadAgent.id), x + 29, yP1 + 29, 44, pal);
        ctx.restore();
      });

      text(ctx, M.isEn ? "NO.1 LOCAL AGENT" : "NO.1 头号搭子", x + 98, yP1 + 36, {
        size: 12,
        weight: 700,
        family: spec.fonts.meta,
        italic: ui.metaItalic,
        color: pal.accent,
        spacing: 1,
      });
      text(ctx, leadAgent.name, x + 98, yP1 + 73, {
        size: 32,
        weight: ui.boldWeight,
        family: spec.fonts.display,
        color: pal.ink,
        maxW: w - 190,
      });
      text(ctx, expAnimNum(anim, leadAgent.pct, 0.26, 0.68), x + w - 20, yP1 + 73, {
        size: 40,
        weight: ui.boldWeight,
        family: spec.fonts.num,
        italic: spec.numItalic,
        color: pal.accent,
        align: "right",
        spacing: -1.5,
      });

      const statLine = M.isEn
        ? `${leadAgent.days} active days${leadAgent.turns !== "—" ? ` · ${leadAgent.turns} turns` : ""}`
        : `在 ${leadAgent.days} 天里陪你并肩${leadAgent.turns !== "—" ? ` · ${leadAgent.turns} 轮对话` : ""}`;
      expAnimWrap(ctx, anim, 0.34, { dy: 6, dur: 0.3 }, () => {
        text(ctx, statLine, x + 20, yP1 + 118, {
          size: 17,
          weight: 700,
          family: spec.fonts.body,
          color: pal.inkSec,
          maxW: w - 40,
        });
      });

      // Segmented multi-agent distribution ribbon (shoots out left-to-right!)
      const bh = 28;
      const by = yP1 + 140;
      const bw = w - 40;
      const ribP = expAnimProg(anim, 0.38, 0.56);
      ctx.save();
      if (anim && ribP < 0.999) {
        ctx.beginPath();
        ctx.rect(x + 20, by - 2, bw * ribP, bh + 4);
        ctx.clip();
      }
      let bx = x + 20;
      a.segs.forEach((s, i) => {
        const sw = s.w * bw - (i < a.segs.length - 1 ? 2 : 0);
        if (sw <= 0) return;
        ctx.fillStyle = s.color;
        ctx.fillRect(bx, by, Math.max(1, sw), bh);
        if (sw >= 56) {
          text(ctx, `${s.name} ${s.pct}%`, bx + 7, by + 19, {
            size: 11,
            weight: 700,
            family: MONO,
            color: "#FFFFFF",
            maxW: sw - 12,
          });
        }
        bx += sw + 2;
      });
      ctx.restore();
    } else {
      text(ctx, a.emptyText, x + 20, yP1 + ah / 2 + 6, { size: 16, family: spec.fonts.body, color: pal.inkMuted });
    }
  });
  y += ah + G.g(18);

  // Panel 2: #1 Flagship Model Spotlight (staggers right onto the next beat!)
  const mh = 158;
  const yP2 = y;
  expAnimWrap(ctx, anim, 0.74, { dy: 18, scaleFrom: 0.94, ox: x + w / 2, oy: yP2 + mh / 2, useSpring: true }, () => {
    ctx.fillStyle = pal.paperSub;
    rrect(ctx, x, yP2, w, mh, boxR);
    ctx.fill();
    ctx.strokeStyle = pal.rule;
    ctx.lineWidth = ui.strokeWPanel;
    ctx.stroke();

    if (leadModel) {
      const mCx = x + 48;
      const mCy = yP2 + 48;
      expAnimWrap(ctx, anim, 0.82, { scaleFrom: 0.4, rotFrom: 0.3, ox: mCx, oy: mCy, useSpring: true, stiffness: 230, damping: 13 }, () => {
        const bS = anim ? 1 + beatP * 0.055 * energy : 1;
        ctx.save();
        if (bS !== 1) {
          ctx.translate(mCx, mCy);
          ctx.scale(bS, bS);
          ctx.translate(-mCx, -mCy);
        }
        ctx.fillStyle = pal.paper;
        rrect(ctx, x + 20, yP2 + 20, 56, 56, ui.iconBoxRLg);
        ctx.fill();
        ctx.strokeStyle = pal.hair;
        ctx.lineWidth = 1;
        ctx.stroke();
        drawIcon(ctx, leadModel.provider, x + 28, yP2 + 28, 40, pal);
        ctx.restore();
      });

      text(ctx, md.leadKicker, x + 92, yP2 + 36, {
        size: 12,
        weight: 700,
        family: spec.fonts.meta,
        italic: ui.metaItalic,
        color: pal.accent,
        spacing: 1,
      });
      text(ctx, leadModel.model, x + 92, yP2 + 69, {
        size: 25,
        weight: 800,
        family: MONO,
        color: pal.ink,
        maxW: w - 196,
      });
      text(ctx, expAnimNum(anim, `${leadModel.sharePct}%`, 0.86, 0.62), x + w - 20, yP2 + 69, {
        size: 38,
        weight: ui.boldWeight,
        family: spec.fonts.num,
        italic: spec.numItalic,
        color: pal.accent,
        align: "right",
        spacing: -1.5,
      });

      const mDetail = `${leadModel.tokens !== "—" ? (M.isEn ? `${leadModel.tokens} tokens used` : `消耗 ${leadModel.tokens} 词元`) : ""}${leadModel.turns ? `${leadModel.tokens !== "—" ? " · " : ""}${leadModel.turns}` : ""}`;
      if (mDetail) {
        text(ctx, mDetail, x + 20, yP2 + 108, {
          size: 15,
          weight: 600,
          family: MONO,
          color: pal.inkSec,
          maxW: w - 40,
        });
      }
      const mBarP = expAnimProg(anim, 0.94, 0.52);
      drawSkinBar(ctx, pal, x + 20, yP2 + 126, w - 40, 10, Math.max(0.08, (leadModel.sharePct || 50) / 100) * mBarP, pal.accent, { isLead: true });
    } else {
      text(ctx, md.emptyText, x + 20, yP2 + mh / 2 + 6, { size: 16, family: spec.fonts.body, color: pal.inkMuted });
    }
  });
  y += mh + G.g(14);

  const runnerUps = a.rows.slice(1, 4).map((r) => `${r.name} ${r.pct}`).join(" · ");
  if (runnerUps) {
    const yRun = y;
    expAnimWrap(ctx, anim, 1.24, { dy: 8, dur: 0.34 }, () => {
      text(ctx, `${M.isEn ? "ALSO USED" : "同台搭子"}  ${runnerUps}`, x, yRun + 14, {
        size: 12,
        weight: 600,
        family: MONO,
        color: pal.inkMuted,
        maxW: w,
      });
    });
    y += 22;
  }

  return { bottom: y, gaps: G.n };
}

const PAINTERS = {
  cover: paintCover,
  bento: paintBento,
  receipt: paintReceipt,
  stack: paintStack,
  arena: paintArena,
  models: paintModels,
  videoDuo: paintVideoDuo,
  skills: paintSkills,
  projects: paintProjects,
  toolkit: paintToolkit,
  eval: paintEval,
  milestones: paintMilestones,
  sbti: paintSbti,
  letter: paintLetter,
  letter2: paintLetter2,
};

const TOP_ANCHORED_CARDS = new Set([
  "bento",
  "stack",
  "arena",
  "models",
  "videoDuo",
  "skills",
  "projects",
  "toolkit",
  "eval",
  "milestones",
  "sbti",
]);

function computeCardFit(painter, pal, M, top, bottom, w, { topAligned = false } = {}) {
  const scratch = document.createElement("canvas").getContext("2d");
  scratch.textBaseline = "alphabetic";
  const configs = [[1, 0], [0.95, 0], [0.9, 0], [1, 1], [0.9, 1], [0.85, 1], [0.8, 1], [0.8, 2], [0.75, 2], [0.7, 2], [0.7, 3]];
  let chosen = null;
  for (const [f, lite] of configs) {
    const r = painter(scratch, pal, M, { f, extra: 0, top, w, lite, anim: null });
    chosen = { f, lite, r };
    if (r.bottom <= bottom) break;
  }
  const leftover = Math.max(0, bottom - chosen.r.bottom);
  const extra = Math.min(leftover / Math.max(1, chosen.r.gaps), 22);
  const shift = topAligned ? 0 : Math.max(0, (leftover - extra * chosen.r.gaps) / 2);
  return { f: chosen.f, extra, top: top + shift, w, lite: chosen.lite };
}

function fitAndPaint(ctx, painter, pal, M, top, bottom, w, { topAligned = false } = {}) {
  const layout = computeCardFit(painter, pal, M, top, bottom, w, { topAligned });
  painter(ctx, pal, M, { ...layout, anim: null });
}

function expPainter(cardId) {
  if (/^letter[0-9]+$/.test(cardId)) {
    return (ctx, pal, M, layout) => paintLetter2(ctx, pal, { ...M, letter2: M[cardId] }, layout);
  }
  return PAINTERS[cardId] || paintCover;
}

function paintCardInto(ctx, pal, M, cardId) {
  if (/^letter\d*$/.test(cardId) && !M.deck.includes(cardId)) throw new Error("letter_not_in_export");
  drawHeadFoot(ctx, pal, M, CARD_W, CARD_H, cardId);
  fitAndPaint(ctx, expPainter(cardId), pal, M, 76, CARD_H - 60, CARD_W - PX * 2, {
    topAligned: TOP_ANCHORED_CARDS.has(cardId),
  });
}

/** 1080×1440 PNG card on a paper desk (3:4). */
export function renderCardToCanvas(cardId, state) {
  const pal = PALETTES[state.theme] || PALETTES.receipt;
  const M = buildViewModel(state);
  const { canvas, ctx } = createStage(1080, 1440, CARD_W, CARD_H, pal);
  paintCardInto(ctx, pal, M, cardId);
  return canvas;
}

/** Transparent card layer (paper + shadow only) for compositing — used by the 9:16 video engine. */
export function renderCardLayer(cardId, state, scale = 1.74, margin = 72) {
  const pal = PALETTES[state.theme] || PALETTES.receipt;
  const M = buildViewModel(state);
  const W = Math.round(CARD_W * scale + margin * 2);
  const H = Math.round(CARD_H * scale + margin * 2);
  const { canvas, ctx } = createStage(W, H, CARD_W, CARD_H, pal, { desk: false, scale });
  paintCardInto(ctx, pal, M, cardId);
  return canvas;
}

/**
 * Prepares a hybrid live-motion card asset for 30fps video rendering:
 *  - Pre-renders static card shell (paper, drop shadow, grain, borders, header/footer) ONCE.
 *  - Pre-computes exact fitAndPaint layout ONCE so per-frame painting runs in ~1.5ms with zero jitter.
 */
export function prepareCardMotion(cardId, state, scale = 1.74, margin = 72, existingM = null) {
  const pal = PALETTES[state.theme] || PALETTES.receipt;
  const M = existingM || buildViewModel(state);
  if (/^letter\d*$/.test(cardId) && (state.options?.hideLetter || !M.deck.includes(cardId))) throw new Error("letter_not_in_export");
  const W = Math.round(CARD_W * scale + margin * 2);
  const H = Math.round(CARD_H * scale + margin * 2);
  const { canvas: shell, ctx: sCtx } = createStage(W, H, CARD_W, CARD_H, pal, { desk: false, scale });
  drawHeadFoot(sCtx, pal, M, CARD_W, CARD_H, cardId);
  const painter = expPainter(cardId);
  const layout = computeCardFit(painter, pal, M, 76, CARD_H - 60, CARD_W - PX * 2, {
    topAligned: TOP_ANCHORED_CARDS.has(cardId),
  });
  const ox = (W - CARD_W * scale) / 2;
  const oy = (H - CARD_H * scale) / 2;
  return { cardId, shell, width: W, height: H, scale, ox, oy, pal, M, painter, layout };
}

/**
 * Draws ONE live-animated card frame centered at the current canvas origin `(0, 0)`
 * (expects caller to have already translated/scaled/rotated to the card stage).
 */
export function paintCardMotionFrame(ctx, prepared, anim) {
  if (!prepared) return;
  const { shell, width, height, scale, ox, oy, pal, M, painter, layout } = prepared;
  ctx.drawImage(shell, -width / 2, -height / 2);
  ctx.save();
  ctx.translate(-width / 2 + ox, -height / 2 + oy);
  ctx.scale(scale, scale);
  ctx.textBaseline = "alphabetic";
  painter(ctx, pal, M, { ...layout, anim });
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 9:16 Summary poster (reference 540×960)                            */
/* ------------------------------------------------------------------ */

function paintPoster(ctx, pal, M, { f, extra, top, w, lite = 0 }) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const hooks = getThemeHooks(spec.id);
  const boxR = ui.boxRXs;
  const x = PX;
  const G = gapper(f, extra);
  const p = M.persona;
  let y = top;
  if (hooks?.drawYearGhost) {
    hooks.drawYearGhost(ctx, M.year, x - 3, y + 68, 82, spec.fonts.num, ui.posterYearSpacing);
  }
  const wy = text(ctx, M.year, x - 3, y + 68, {
    size: 82,
    weight: ui.boldWeight,
    family: spec.fonts.num,
    italic: spec.numItalic,
    color: pal.ink,
    spacing: ui.posterYearSpacing,
  });
  const isYearPeriod = !M.period?.mode || M.period.mode === "year";
  const posterStack =
    hooks?.posterMastLines?.(M.year, M.isEn) ||
    (M.isEn
      ? ["AGENT", "WRAPPED", "SUMMARY"]
      : isYearPeriod
        ? ["YEAR IN", "REVIEW", "全年总览"]
        : ["PERIOD", "REVIEW", "本期总览"]);
  posterStack.forEach((s, i) =>
    text(ctx, s, x + wy + (spec.numItalic ? 14 : 10), y + 36 + i * 15, {
      size: 12,
      weight: 600,
      family: spec.fonts.meta,
      italic: ui.metaItalic,
      color: pal.inkMuted,
      spacing: 1.4,
    })
  );
  drawSeal(ctx, x + w - 42, y + 40, 40, p.keyword, pal, -0.16, M.lang, M.year);
  y += 76 + G.g(12);
  if (p.ownerTag) {
    ctx.fillStyle = spec.id === "ink" ? pal.accent2 : pal.accent;
    ctx.fillRect(x, y + 2, 2.5, 13);
    text(ctx, p.ownerTag, x + 9, y + 13, {
      size: 12.5,
      weight: ui.ownerWeight,
      family: ui.ownerFont || spec.fonts.body,
      italic: ui.metaItalic,
      color: pal.inkSec,
      spacing: M.isEn ? 0.5 : 1.1,
      maxW: Math.max(80, w - 10),
    });
    y += 18 + G.g(6);
  }
  const posterTitleMeta = getCoverTitleMeta(p.title, p.subtitle, M.isEn);
  if (spec.id === "ink") {
    const posterInkFs = posterTitleMeta.isStatement
      ? (M.isEn
          ? posterTitleMeta.isLongStatement ? 19.5 : 21
          : posterTitleMeta.isLongStatement ? 21 : 23) * Math.max(0.86, f)
      : 29 * Math.max(0.86, f);
    y = termTitlePara(ctx, pal, p.title, x, y, w, posterInkFs, posterTitleMeta.isStatement ? 1.32 : 1.22, 800, 3);
  } else {
    const dispTitle = ui.uppercaseEn && M.isEn && !posterTitleMeta.isStatement ? p.title.toUpperCase() : p.title;
    const posterTitleFs = posterTitleMeta.isStatement
      ? (M.isEn
          ? posterTitleMeta.isLongStatement ? 22 : 24.5
          : posterTitleMeta.isLongStatement ? 24 : 26.5) * Math.max(0.86, f)
      : 34 * Math.max(0.86, f);
    y = para(ctx, dispTitle, x, y, w, {
      size: posterTitleFs,
      lh: posterTitleMeta.isStatement ? 1.32 : 1.2,
      weight: 900,
      family: spec.fonts.display,
      color: pal.ink,
      maxLines: 3,
    });
  }
  if (p.subtitle && lite < 3) {
    y += G.g(6);
    y = para(ctx, p.subtitle, x, y, w, {
      size: 13.5,
      lh: 1.6,
      family: spec.fonts.body,
      italic: spec.subItalic || (ui.subItalicEn && M.isEn),
      color: pal.inkSec,
      maxLines: 2,
    });
  }
  y += G.g(16);
  const r = M.receipt;
  const ms = M.milestones;
  const kpis = M.isEn
    ? [
        { n: r.heroNum, l: r.hasTok ? "Tokens Used" : "Prompts Fired", c: pal.ink },
        { n: r.costValue, l: r.costLabel, c: pal.accent2 },
        { n: `${p.stats[0].n}d`, l: `Active · ${p.stats[2].n}h focus`, c: pal.ink },
        { n: ms.time, l: ms.isLate ? "Latest Session" : "Busiest Hour", c: pal.accent },
      ]
    : [
        { n: r.heroNum, l: r.hasTok ? (isYearPeriod ? "今年消耗词元" : "本期消耗词元") : (isYearPeriod ? "今年发出指令" : "本期发出指令"), c: pal.ink },
        { n: r.costValue.split(" / ")[0], l: r.costLabel, c: pal.accent2 },
        { n: `${p.stats[0].n}天`, l: `${isYearPeriod ? "全年并肩" : "并肩同行"} · ${p.stats[2].n}h`, c: pal.ink },
        { n: ms.time, l: ms.isLate ? (isYearPeriod ? "全年最晚一战" : "本期最晚一战") : "灵感高峰", c: pal.accent },
      ];
  const kh = 64;
  const kw = w / 2;
  const divW = ui.accentRule ? 1.6 : 1;
  rule(ctx, x, x + w, y, ui.accentRule ? pal.accent : pal.ink, divW);
  kpis.forEach((k, i) => {
    const cx = x + (i % 2) * kw + (i % 2 ? 18 : 0);
    const cy = y + Math.floor(i / 2) * kh;
    text(ctx, k.n, cx, cy + 37, {
      size: 29,
      weight: ui.boldWeight,
      family: spec.fonts.num,
      italic: spec.numItalic,
      color: k.c,
      spacing: -1,
      maxW: kw - 26,
    });
    text(ctx, k.l, cx, cy + 55, { size: 12, weight: 500, family: spec.fonts.body, color: pal.inkMuted, maxW: kw - 24 });
  });
  rule(ctx, x, x + w, y + kh, ui.ruleBorder ? pal.rule : pal.hair, ui.ruleBorder ? 1.4 : 0.75);
  vrule(ctx, x + kw, y + 10, y + kh * 2 - 10, ui.ruleBorder ? pal.rule : pal.hair, ui.ruleBorder ? 1.4 : 0.75);
  y += kh * 2;
  rule(ctx, x, x + w, y, ui.accentRule ? pal.accent : pal.ink, divW);
  y += G.g(16);
  y = labelRule(ctx, pal, M.isEn ? "AGENT STACK · TOP MODEL · SKILL" : (M.theme === "guofeng" ? "群英谱 · 天工神机 · 百工秘籍" : "主力搭子 · 本命模型 · 技能"), x, y, w);
  y += 4;
  let bx = x;
  M.arena.segs.forEach((s, i) => {
    const sw = s.w * w - (i < M.arena.segs.length - 1 ? 2 : 0);
    if (sw <= 0) return;
    ctx.fillStyle = s.color;
    ctx.fillRect(bx, y, Math.max(1, sw), 22);
    if (s.w >= 0.09 && sw >= 36) text(ctx, `${s.pct}%`, bx + 6, y + 16, { size: 12, weight: 800, family: spec.fonts.num, italic: spec.numItalic, color: "#FFFFFF" });
    bx += sw + 2;
  });
  y += 22 + 8;
  const rows = M.arena.rows.slice(0, 4);
  rows.forEach((h, i) => {
    const cx = x + (i % 2) * (w / 2);
    const cy = y + Math.floor(i / 2) * 22;
    drawIcon(ctx, resolveAgentIconId(h.id), cx, cy + 3, 14, pal);
    text(ctx, h.name, cx + 19, cy + 15, { size: 13, weight: 700, family: spec.fonts.body, color: pal.ink, maxW: w / 2 - 110 });
    text(ctx, M.isEn ? `${h.days}d · ${h.pct}` : `${h.days}天 · ${h.pct}`, cx + w / 2 - 12, cy + 15, { size: 12, family: MONO, color: pal.inkSec, align: "right" });
  });
  y += Math.ceil(rows.length / 2) * 22 + 8;
  if (M.models?.lead || M.skills?.lead) {
    const halfW = (w - 12) / 2;
    const drawMiniPill = (px, py, iconId, lbl, val, colorOv = null) => {
      ctx.fillStyle = pal.paperSub;
      rrect(ctx, px, py, halfW, 40, boxR);
      ctx.fill();
      if (ui.ruleBorder) {
        ctx.strokeStyle = pal.rule;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      drawIcon(ctx, iconId, px + 10, py + 12, 16, pal, colorOv);
      text(ctx, lbl, px + 32, py + 16, { size: 12, weight: 600, family: spec.fonts.body, color: pal.inkMuted, maxW: halfW - 40 });
      text(ctx, val, px + 32, py + 33, { size: 12.5, weight: 700, family: MONO, color: pal.ink, maxW: halfW - 40 });
    };
    if (M.models?.lead) {
      drawMiniPill(x, y, M.models.lead.provider, M.isEn ? "Most-Used Model" : "本命模型 No.1", `${M.models.lead.model} · ${M.models.lead.sharePct}%`);
    }
    if (M.skills?.lead) {
      drawMiniPill(
        x + halfW + 12,
        y,
        "skill",
        M.toolkit.skillsLabel,
        `${M.skills.lead.name} · ${M.skills.lead.countText}`,
        pal.accent
      );
    }
    y += 44;
  }
  y += G.g(12);
  y = labelRule(ctx, pal, M.isEn ? "24H RHYTHM" : "24H 生物钟", x, y, w);
  y += 4;
  const ch = 38;
  const gap = 3;
  const bw = (w - gap * 23) / 24;
  const maxC = Math.max(1, ...ms.hourCounts);
  ctx.fillStyle = pal.accentSoft;
  ctx.fillRect(x, y, 5 * bw + 4 * gap + 2, ch);
  ms.hourCounts.forEach((c, h) => {
    const bh = Math.max(2, (c / maxC) * (ch - 8));
    ctx.fillStyle = h < 5 ? pal.accent : ms.peaks.includes(h) ? pal.ink : pal.dayBar;
    ctx.fillRect(x + h * (bw + gap), y + ch - bh, bw, bh);
  });
  rule(ctx, x, x + w, y + ch + 0.5, pal.ink, 1);
  y += ch + 15;
  text(ctx, ms.stats, x, y, { size: 12, family: MONO, color: pal.inkSec, maxW: w });
  y += 6 + G.g(12);

  // SBTI Verdict Showcase Strip
  if (M.sbti?.code) {
    const sb = M.sbti;
    y = labelRule(ctx, pal, M.isEn ? "SBTI · AS SEEN BY YOUR AI" : (M.theme === "guofeng" ? "SBTI · 御批品鉴" : "SBTI · 搭子眼里的你"), x, y, w);
    y += 6;
    const sbH = 74;
    ctx.save();
    rrect(ctx, x, y, w, sbH, boxR);
    ctx.fillStyle = pal.paperSub;
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = pal.accent;
    ctx.fillRect(x, y, 3.5, sbH);
    ctx.restore();
    ctx.strokeStyle = pal.rule;
    ctx.lineWidth = ui.ruleBorder ? 1.4 : 0.9;
    rrect(ctx, x + 0.5, y + 0.5, w - 1, sbH - 1, boxR);
    ctx.stroke();

    sbtiDrawMascot(ctx, sb.code, x + 12, y + (sbH - 58) / 2, 58, spec.id, { sticker: false, tilt: -3 });
    const stx = x + 80;
    const stw = w - 92;
    const codeW = text(ctx, sb.code, stx, y + 29, {
      size: 24,
      weight: 900,
      family: ui.codeFont || MONO,
      italic: !!ui.codeItalic,
      color: pal.accent,
      spacing: -0.6,
    });
    text(ctx, sb.title, stx + codeW + 10, y + 27, {
      size: 16,
      weight: 800,
      family: spec.fonts.display,
      color: pal.ink,
      maxW: Math.max(80, stw - codeW - 10),
    });
    para(ctx, sb.roast, stx, y + 36, stw, {
      size: 11.5,
      lh: 1.4,
      family: spec.fonts.body,
      color: pal.inkSec,
      maxLines: 2,
    });
    y += sbH + G.g(14);
  } else {
    y += G.g(10);
  }
  const cl = text(ctx, spec.id === "ink" ? `/* ${p.citeLead} */` : p.citeLead, x, y + 12, {
    size: 13,
    weight: 700,
    family: M.isEn ? spec.fonts.meta : spec.fonts.display,
    italic: ui.metaItalic,
    color: pal.accent,
    spacing: 2,
  });
  rule(ctx, x + cl + 10, x + w, y + 8, pal.hair);
  y += 16 + G.g(8);
  if (ui.letterQuoteMark === "corner" && !M.isEn) {
    text(ctx, "「", x - 5, y + 24, { size: 28, weight: 900, family: spec.fonts.display, color: pal.accent });
  } else if (ui.letterQuoteMark === "slash") {
    text(ctx, "//", x - 1, y + 20, { size: 16, weight: 800, family: MONO, color: pal.accent2 });
  } else {
    text(ctx, "“", x - 3, y + 30, { size: 46, weight: 700, family: QUOTE_FONT, color: pal.accent });
  }
  y = para(ctx, p.roast, x + 22, y, w - 22, { size: Math.max(12, 14.5 * f), lh: 1.72, family: spec.fonts.quote, color: pal.ink, maxLines: lite >= 3 ? 6 : 0 });
  const hl = lite >= 2 ? [] : lite >= 1 ? M.highlights.slice(0, 2) : M.highlights;
  if (hl.length) {
    y += G.g(14);
    const hs = Math.max(12, 13 * f);
    for (const h of hl) {
      text(ctx, "▸", x, y + (hs * 1.6) / 2 + hs * 0.35, { size: 12, color: pal.accent });
      y = para(ctx, h, x + 16, y, w - 16, { size: hs, lh: 1.6, family: spec.fonts.body, color: pal.inkSec, maxLines: lite >= 1 ? 1 : 2 }) + 3;
    }
  }
  y += G.g(16);
  rule(ctx, x, x + w, y, pal.rule, 1, [4, 3]);
  y += 12;
  drawBarcode(ctx, x + 60, y, w - 120, 24, r.barSeed, pal.ink);
  y += 30;
  text(ctx, r.serial, x + w / 2, y + 11, { size: 12, family: MONO, color: pal.inkSec, align: "center", spacing: 3 });
  y += 14;
  return { bottom: y, gaps: G.n };
}

export function renderMomentsPosterCanvas(state) {
  const pal = PALETTES[state.theme] || PALETTES.receipt;
  const M = buildViewModel(state);
  const { canvas, ctx } = createStage(1080, 1920, CARD_W, POSTER_H, pal);
  drawHeadFoot(ctx, pal, M, CARD_W, POSTER_H, "ALL");
  fitAndPaint(ctx, paintPoster, pal, M, 76, POSTER_H - 60, CARD_W - PX * 2);
  return canvas;
}

/* ------------------------------------------------------------------ */
/* 16:9 Wide Bento Share Card (1920×1080, ref 960×540 · X / Bilibili) */
/* ------------------------------------------------------------------ */

const WIDE_BENTO_W = 960;
const WIDE_BENTO_H = 540;

function paintWideBento(ctx, pal, M) {
  const spec = getSkinSpec(pal);
  const ui = spec.ui || DEFAULT_SKIN_UI;
  const hooks = getThemeHooks(spec.id);
  const boxR = ui.boxRSm;
  const x0 = PX;
  const top = 74;
  const bottom = WIDE_BENTO_H - 54;
  const fullW = WIDE_BENTO_W - PX * 2; // 892
  const colGap = 24;
  const lw = Math.floor((fullW - colGap) / 2); // 434
  const rx = x0 + lw + colGap;
  const rw = fullW - lw - colGap; // 434

  const p = M.persona;
  const r = M.receipt;
  const ms = M.milestones;
  const b = M.bento;

  const drawTile = (bx, by, bw, bh, accentBar = null) => {
    ctx.save();
    rrect(ctx, bx, by, bw, bh, boxR);
    ctx.fillStyle = pal.paperSub;
    ctx.fill();
    if (accentBar) {
      ctx.clip();
      ctx.fillStyle = accentBar;
      ctx.fillRect(bx, by, bw, 3);
    }
    ctx.restore();
    ctx.strokeStyle = ui.ruleBorder ? pal.rule : pal.hair;
    ctx.lineWidth = ui.ruleBorder ? 1.4 : 0.9;
    rrect(ctx, bx + 0.5, by + 0.5, bw - 1, bh - 1, boxR);
    ctx.stroke();
  };

  // Subtle vertical divider between left editorial column and right data bento column
  vrule(ctx, x0 + lw + colGap / 2, top + 2, bottom - 2, pal.hair, 0.85);

  /* === LEFT COLUMN: Masthead + Persona + Hero Compute + Quote === */
  let ly = top;
  const sealX = x0 + lw - 42;
  const sealY = ly + 39;

  if (hooks?.drawYearGhost) {
    hooks.drawYearGhost(ctx, M.year, x0 - 2, ly + 52, 62, spec.fonts.num, ui.wideYearSpacing);
  }
  const wy = text(ctx, M.year, x0 - 2, ly + 52, {
    size: 62,
    weight: ui.boldWeight,
    family: spec.fonts.num,
    italic: spec.numItalic,
    color: pal.ink,
    spacing: ui.wideYearSpacing,
    maxW: 210,
  });
  const stackX = x0 + wy + (spec.numItalic ? 14 : 10);
  const stackMaxW = Math.max(80, sealX - 46 - stackX);
  if (p.ownerTag) {
    text(ctx, p.ownerTag, stackX, ly + 22, {
      size: 11.5,
      weight: 700,
      family: spec.id === "ink" ? MONO : spec.fonts.body,
      color: pal.inkSec,
      maxW: stackMaxW,
    });
  }
  if (M.sbti?.code) {
    const sbTxt = `SBTI · ${M.sbti.code}`;
    const sbW = Math.min(stackMaxW, measure(ctx, sbTxt, 10.2, 900, MONO, 0.4) + 14);
    const sbY = ly + (p.ownerTag ? 29 : 18);
    ctx.fillStyle = pal.accent;
    rrect(ctx, stackX, sbY, sbW, 20, ui.totR);
    ctx.fill();
    text(ctx, sbTxt, stackX + sbW / 2, sbY + 13.5, { size: 10.2, weight: 900, family: MONO, color: pal.onAccent, align: "center", spacing: 0.4, maxW: sbW - 8 });
    text(ctx, M.sbti.title, stackX, sbY + 34, {
      size: 11.5,
      weight: 800,
      family: spec.fonts.display,
      color: pal.inkSec,
      maxW: stackMaxW,
    });
  }
  drawSeal(ctx, sealX, sealY, 36, p.keyword, pal, -0.14, M.lang, M.year);
  ly += 76;

  // Persona title + subtitle
  const bentoTitleMeta = getCoverTitleMeta(p.title, p.subtitle, M.isEn);
  if (spec.id === "ink") {
    const bentoInkFs = bentoTitleMeta.isStatement
      ? M.isEn
        ? bentoTitleMeta.isLongStatement ? 16.5 : 18
        : bentoTitleMeta.isLongStatement ? 17.5 : 19
      : 23;
    ly = termTitlePara(
      ctx,
      pal,
      p.title,
      x0,
      ly,
      lw,
      bentoInkFs,
      bentoTitleMeta.isStatement ? 1.28 : 1.22,
      800,
      bentoTitleMeta.isStatement ? 3 : 2
    );
  } else {
    const dispTitle = ui.uppercaseEn && M.isEn && !bentoTitleMeta.isStatement ? p.title.toUpperCase() : p.title;
    const bentoTitleFs = bentoTitleMeta.isStatement
      ? M.isEn
        ? bentoTitleMeta.isLongStatement ? 18 : 20
        : bentoTitleMeta.isLongStatement ? 19 : 21
      : 25;
    ly = para(ctx, dispTitle, x0, ly, lw, {
      size: bentoTitleFs,
      lh: bentoTitleMeta.isStatement ? 1.3 : 1.2,
      weight: 900,
      family: spec.fonts.display,
      color: pal.ink,
      maxLines: bentoTitleMeta.isStatement ? 3 : 2,
    });
  }
  if (p.subtitle) {
    ly += 3;
    ly = para(ctx, p.subtitle, x0, ly, lw, {
      size: 12,
      lh: 1.45,
      family: spec.fonts.body,
      italic: spec.subItalic || (ui.subItalicEn && M.isEn),
      color: pal.inkSec,
      maxLines: 1,
    });
  }
  ly += 12;

  // Hero compute slab
  const slabH = 104;
  drawTile(x0, ly, lw, slabH, pal.accent);
  text(ctx, r.heroLabel, x0 + 14, ly + 21, {
    size: 10,
    weight: 800,
    family: MONO,
    color: pal.accent,
    spacing: 1,
  });
  text(ctx, r.heroNum, x0 + 14, ly + 68, {
    size: 46,
    weight: 900,
    family: spec.fonts.num,
    italic: spec.numItalic,
    color: pal.ink,
    spacing: -1.8,
    maxW: lw * 0.52,
  });
  text(ctx, r.badge, x0 + 14, ly + slabH - 13, {
    size: 11.5,
    weight: 600,
    family: spec.fonts.body,
    color: pal.inkSec,
    maxW: lw * 0.56,
  });

  const slabRx = x0 + lw - 14;
  text(ctx, r.costLabel, slabRx, ly + 21, {
    size: 10,
    weight: 700,
    family: MONO,
    color: pal.inkMuted,
    align: "right",
  });
  const shortCost = M.isEn ? r.costValue : r.costValue.split(" / ")[0];
  text(ctx, shortCost, slabRx, ly + 56, {
    size: 23,
    weight: 900,
    family: spec.fonts.num,
    italic: spec.numItalic,
    color: pal.accent2,
    align: "right",
    maxW: lw * 0.42,
  });
  const compactMeta = M.isEn
    ? `${M.totalsRaw.sessions} chats · ${M.totalsRaw.activeDays}d`
    : `${M.totalsRaw.sessions} 会话 · ${M.totalsRaw.activeDays} 活跃天`;
  text(ctx, compactMeta, slabRx, ly + slabH - 13, {
    size: 10.8,
    weight: 600,
    family: MONO,
    color: pal.inkMuted,
    align: "right",
    maxW: lw * 0.42,
  });
  ly += slabH + 14;

  // Editorial quote block filling remaining left column height cleanly
  const quoteAvail = bottom - ly;
  if (p.roast && quoteAvail >= 44) {
    const citeLbl = spec.id === "ink" ? `/* ${p.citeLead} */` : p.citeLead;
    const cl = text(ctx, citeLbl, x0, ly + 10, {
      size: 11,
      weight: 700,
      family: M.isEn ? spec.fonts.meta : spec.fonts.display,
      color: pal.accent,
      spacing: 1.5,
    });
    rule(ctx, x0 + cl + 8, x0 + lw, ly + 6.5, pal.hair);
    ly += 18;
    if (ui.letterQuoteMark === "corner" && !M.isEn) {
      text(ctx, "「", x0 - 4, ly + 20, { size: 22, weight: 900, family: spec.fonts.display, color: pal.accent });
    } else if (ui.letterQuoteMark === "slash") {
      text(ctx, "//", x0, ly + 16, { size: 13.5, weight: 800, family: MONO, color: pal.accent2 });
    } else {
      text(ctx, "“", x0 - 2, ly + 25, { size: 36, weight: 700, family: QUOTE_FONT, color: pal.accent });
    }
    const maxQuoteLines = Math.max(2, Math.min(4, Math.floor((bottom - ly) / 21)));
    para(ctx, p.roast, x0 + 20, ly, lw - 20, {
      size: 13,
      lh: 1.62,
      family: spec.fonts.quote,
      color: pal.ink,
      maxLines: maxQuoteLines,
    });
  }

  /* === RIGHT COLUMN: Bento Data Tiles (Agents + Models/Autonomy + 24H/Focus + Ticker) === */
  let ry = top;
  const gap = 10;

  // Tile 1: Agent Stack (full right column width)
  const t1H = 122;
  drawTile(rx, ry, rw, t1H, pal.accent2);
  text(ctx, M.isEn ? `AGENT STACK · ${M.arena.count}` : (M.theme === "guofeng" ? `群英谱 · ${M.arena.count} 款在岗` : `主力搭子 · ${M.arena.count} 款在岗`), rx + 14, ry + 21, {
    size: 10.5,
    weight: 800,
    family: MONO,
    color: pal.inkMuted,
    spacing: 0.9,
  });
  text(ctx, M.arena.lead, rx + rw - 14, ry + 21, {
    size: 10.8,
    weight: 700,
    family: MONO,
    color: pal.accent,
    align: "right",
    maxW: rw * 0.48,
  });
  // Proportion bar
  let bx = rx + 14;
  const barW = rw - 28;
  M.arena.segs.forEach((s, i) => {
    const sw = s.w * barW - (i < M.arena.segs.length - 1 ? 2 : 0);
    if (sw <= 0) return;
    ctx.fillStyle = s.color;
    ctx.fillRect(bx, ry + 30, Math.max(1, sw), 16);
    if (s.w >= 0.11 && sw >= 34) {
      text(ctx, `${s.pct}%`, bx + 5, ry + 42, {
        size: 10.5,
        weight: 800,
        family: spec.fonts.num,
        italic: spec.numItalic,
        color: "#FFFFFF",
      });
    }
    bx += sw + 2;
  });
  // Top 4 agent rows in 2×2 grid
  const topAgents = M.arena.rows.slice(0, 4);
  const halfCol = (rw - 28 - 14) / 2;
  topAgents.forEach((h, i) => {
    const cx = rx + 14 + (i % 2) * (halfCol + 14);
    const cy = ry + 60 + Math.floor(i / 2) * 26;
    drawIcon(ctx, resolveAgentIconId(h.id), cx, cy + 1, 14, pal);
    text(ctx, h.name, cx + 19, cy + 12.5, {
      size: 12.5,
      weight: 700,
      family: spec.fonts.body,
      color: pal.ink,
      maxW: halfCol - 74,
    });
    text(ctx, `${h.pct}`, cx + halfCol, cy + 12.5, {
      size: 12,
      weight: 800,
      family: MONO,
      color: i === 0 ? pal.accent : pal.inkSec,
      align: "right",
    });
  });
  ry += t1H + gap;

  // Row 2: Flagship Models (58%) + Max Auto Chain (42%)
  const t2H = 104;
  const w2L = Math.round((rw - gap) * 0.58);
  const w2R = rw - gap - w2L;
  drawTile(rx, ry, w2L, t2H, pal.accent);
  text(ctx, M.isEn ? "TOP MODELS" : (M.theme === "guofeng" ? "天工神机榜" : "本命模型"), rx + 14, ry + 21, {
    size: 10,
    weight: 800,
    family: MONO,
    color: pal.inkMuted,
    spacing: 0.8,
  });
  const m1 = M.models.rows[0];
  const m2 = M.models.rows[1];
  if (m1) {
    drawIcon(ctx, m1.provider, rx + 14, ry + 32, 18, pal);
    text(ctx, m1.model, rx + 38, ry + 45.5, {
      size: 14,
      weight: 800,
      family: MONO,
      color: pal.ink,
      maxW: w2L - 86,
    });
    text(ctx, `${m1.sharePct}%`, rx + w2L - 14, ry + 45.5, {
      size: 14,
      weight: 900,
      family: spec.fonts.num,
      color: pal.accent,
      align: "right",
    });
  } else {
    text(ctx, "—", rx + 14, ry + 48, { size: 16, weight: 700, family: MONO, color: pal.inkMuted });
  }
  rule(ctx, rx + 14, rx + w2L - 14, ry + 61, pal.hair);
  if (m2) {
    drawIcon(ctx, m2.provider, rx + 14, ry + 70, 16, pal);
    text(ctx, m2.model, rx + 36, ry + 82.5, {
      size: 12,
      weight: 600,
      family: MONO,
      color: pal.inkSec,
      maxW: w2L - 82,
    });
    text(ctx, `${m2.sharePct}%`, rx + w2L - 14, ry + 82.5, {
      size: 12,
      weight: 700,
      family: MONO,
      color: pal.inkSec,
      align: "right",
    });
  } else {
    text(ctx, M.isEn ? fmtPlural(M.models.count, "model") : `共 ${M.models.count} 个模型`, rx + 14, ry + 82, {
      size: 11.5,
      family: MONO,
      color: pal.inkMuted,
    });
  }

  drawTile(rx + w2L + gap, ry, w2R, t2H, pal.accent2);
  text(ctx, M.isEn ? "LONGEST TOOL RUN" : "最长无人连跑", rx + w2L + gap + 14, ry + 21, {
    size: 10,
    weight: 800,
    family: MONO,
    color: pal.inkMuted,
    spacing: 0.6,
  });
  text(ctx, b.maxSteps, rx + w2L + gap + 14, ry + 67, {
    size: 38,
    weight: 900,
    family: spec.fonts.num,
    italic: spec.numItalic,
    color: pal.accent,
    maxW: w2R - 28,
  });
  text(ctx, b.partialTools ? b.toolCalls : M.isEn ? `${b.toolCalls} tool calls` : `共 ${b.toolCalls} 次调用`, rx + w2L + gap + 14, ry + t2H - 13, {
    size: 11,
    weight: 700,
    family: MONO,
    color: pal.inkSec,
    maxW: w2R - 28,
  });
  ry += t2H + gap;

  // Row 3: 24H Activity Skyline (54%) + Streak / Top Project / Skill (46%)
  const t3H = 128;
  const w3L = Math.round((rw - gap) * 0.54);
  const w3R = rw - gap - w3L;
  drawTile(rx, ry, w3L, t3H);
  text(ctx, M.isEn ? "24H RHYTHM" : "24H 生物钟", rx + 14, ry + 21, {
    size: 10,
    weight: 800,
    family: MONO,
    color: pal.inkMuted,
    spacing: 0.8,
  });
  text(ctx, ms.time, rx + w3L - 14, ry + 21, {
    size: 12,
    weight: 900,
    family: MONO,
    color: pal.accent,
    align: "right",
  });
  // Mini 24h bar chart
  const cx0 = rx + 14;
  const cw = w3L - 28;
  const ch = 56;
  const cy0 = ry + 34;
  const bgap = 2;
  const bwBar = (cw - bgap * 23) / 24;
  const maxC = Math.max(1, ...ms.hourCounts);
  ctx.fillStyle = pal.accentSoft;
  ctx.fillRect(cx0, cy0, 5 * bwBar + 4 * bgap + 1, ch);
  ms.hourCounts.forEach((c, h) => {
    const bh = Math.max(2, (c / maxC) * (ch - 6));
    ctx.fillStyle = h < 5 ? pal.accent : ms.peaks.includes(h) ? pal.ink : pal.dayBar;
    ctx.fillRect(cx0 + h * (bwBar + bgap), cy0 + ch - bh, bwBar, bh);
  });
  rule(ctx, cx0, cx0 + cw, cy0 + ch + 0.5, pal.ink, 0.9);
  const nightFoot = M.isEn
    ? `${ms.isLate ? "Latest" : "Peak"} ${ms.time} · ${ms.lateDays} late nights`
    : `${ms.isLate ? "最晚" : "高峰"} ${ms.time} · 深夜 ${ms.lateDays} 天`;
  text(ctx, nightFoot, cx0, ry + t3H - 13, {
    size: 10.8,
    weight: 600,
    family: MONO,
    color: pal.inkSec,
    maxW: cw,
  });

  drawTile(rx + w3L + gap, ry, w3R, t3H, pal.accent2);
  const fx = rx + w3L + gap + 14;
  const fw = w3R - 28;
  text(ctx, M.isEn ? "LONGEST STREAK" : "最长连续作战", fx, ry + 21, {
    size: 10,
    weight: 800,
    family: MONO,
    color: pal.inkMuted,
    spacing: 0.7,
  });
  text(ctx, M.isEn ? `${b.streak}d streak` : `连续 ${b.streak} 天`, fx, ry + 50, {
    size: 22,
    weight: 900,
    family: spec.fonts.num,
    italic: spec.numItalic,
    color: pal.ink,
    maxW: fw,
  });
  rule(ctx, fx, fx + fw, ry + 61, pal.hair);
  const topP = M.projects.projects[0];
  text(ctx, M.isEn ? "#1 PROJECT" : "头号项目", fx, ry + 76, {
    size: 9.5,
    weight: 700,
    family: MONO,
    color: pal.inkMuted,
  });
  if (topP?.redacted) {
    drawRedactedSpan(ctx, pal, fx, ry + 81, Math.min(fw, 96), 14, topP.redactSeed, M.redactStyle, "NDA");
  } else {
    text(ctx, topP ? topP.name : "—", fx, ry + 93, {
      size: 12,
      weight: 700,
      family: MONO,
      color: pal.ink,
      maxW: fw,
    });
  }
  const topSkillLine = M.skills.lead
    ? `${M.skills.lead.name} · ${M.skills.lead.countText}`
    : (M.isEn ? `${M.projects.totalProjects} repos touched` : `触及 ${M.projects.totalProjects} 个项目`);
  text(ctx, topSkillLine, fx, ry + t3H - 13, {
    size: 10.5,
    weight: 600,
    family: MONO,
    color: pal.accent2,
    maxW: fw,
  });
  ry += t3H + gap;

  // Row 4: High-contrast Ticker Strip
  const tickH = Math.max(24, bottom - ry);
  ctx.fillStyle = ui.tickerBgAccent ? pal.accent : pal.ink;
  ctx.fillRect(rx, ry, rw, tickH);
  const tickerText = M.isEn
    ? `${M.totalsRaw.activeDays}D · ${M.totalsRaw.sessions} CHATS · ${M.totalsRaw.turns} PROMPTS${M.sbti?.code ? ` · SBTI ${M.sbti.code}` : ""}`
    : `${M.totalsRaw.activeDays} 活跃天 · ${M.totalsRaw.sessions} 会话 · ${M.totalsRaw.turns} 轮指令${M.sbti?.code ? ` · SBTI ${M.sbti.code}` : ""}`;
  text(ctx, tickerText, rx + rw / 2, ry + tickH / 2 + 4, {
    size: 11,
    weight: 800,
    family: MONO,
    color: ui.tickerBgAccent ? pal.onAccent : pal.paper,
    align: "center",
    spacing: 0.9,
    maxW: rw - 16,
  });
}

export function renderWideBentoCanvas(state) {
  const pal = PALETTES[state.theme] || PALETTES.receipt;
  const M = buildViewModel(state);
  const { canvas, ctx } = createStage(1920, 1080, WIDE_BENTO_W, WIDE_BENTO_H, pal, { scale: 1.88 });
  drawHeadFoot(ctx, pal, M, WIDE_BENTO_W, WIDE_BENTO_H, "ALL");
  paintWideBento(ctx, pal, M);
  return canvas;
}

/* ------------------------------------------------------------------ */
/* 58mm Continuous Long Thermal Receipt (840px wide × dynamic height) */
/* ------------------------------------------------------------------ */

const LONG_RECEIPT_W = 380;

function paintLongReceipt(ctx, pal, M, { dry = false } = {}) {
  const px = 26;
  const w = LONG_RECEIPT_W - px * 2; // 328
  const x = px;
  const r = M.receipt;
  const p = M.persona;
  const ms = M.milestones;
  const q = M.quirks || {};
  let y = 28;

  const drawDashRule = (thick = false) => {
    if (!dry) rule(ctx, x, x + w, y, thick ? pal.ink : pal.rule, thick ? 1.3 : 0.9, thick ? null : [4, 3]);
    y += thick ? 11 : 10;
  };
  const drawDoubleDash = () => {
    if (!dry) {
      rule(ctx, x, x + w, y, pal.ink, 1.2);
      rule(ctx, x, x + w, y + 3.2, pal.ink, 0.65);
    }
    y += 14;
  };
  const drawSecHead = (label) => {
    y += 4;
    if (!dry) {
      text(ctx, `*** ${label} ***`, x + w / 2, y + 11, {
        size: 11,
        weight: 800,
        family: MONO,
        color: pal.accent,
        align: "center",
        spacing: 1.4,
      });
    }
    y += 20;
  };
  const drawKvRow = (k, v, { bold = false, accentVal = false } = {}) => {
    if (!dry) {
      const kw = text(ctx, k, x, y + 12, {
        size: 11.5,
        weight: bold ? 700 : 500,
        family: M.isEn ? MONO : SANS,
        color: bold ? pal.ink : pal.inkSec,
        maxW: w * 0.56,
      });
      const vw = text(ctx, v, x + w, y + 12, {
        size: 11.5,
        weight: bold ? 800 : 700,
        family: MONO,
        color: accentVal ? pal.accent : pal.ink,
        align: "right",
        maxW: w * 0.44,
      });
      leaderDots(ctx, x + kw + 5, x + w - vw - 5, y + 10.5, pal.rule);
    }
    y += 20;
  };

  // 1. Store Header
  if (!dry) {
    text(ctx, M.isEn ? "SILICON BUDDY MART" : "硅基算力便利店", x + w / 2, y + 18, {
      size: 20,
      weight: 900,
      family: M.isEn ? MONO : SERIF,
      color: pal.ink,
      align: "center",
      spacing: M.isEn ? 1.8 : 3,
    });
    text(ctx, M.isEn ? `58MM CONTINUOUS LOG · ${M.period?.labelEn || M.year}` : `58MM 全量连打清单 · ${M.period?.labelZh || M.year}`, x + w / 2, y + 34, {
      size: 10.2,
      weight: 600,
      family: MONO,
      color: pal.inkMuted,
      align: "center",
      spacing: 0.9,
    });
    text(ctx, `${r.no}  ·  ${r.pos}  ·  ${M.footLeft}`, x + w / 2, y + 49, {
      size: 9.8,
      weight: 500,
      family: MONO,
      color: pal.inkSec,
      align: "center",
      maxW: w,
    });
  }
  y += 58;
  if (p.ownerName) {
    if (!dry) {
      text(ctx, M.isEn ? `MEMBER: ${p.ownerName}` : `会员署名：${p.ownerName}`, x + w / 2, y + 10, {
        size: 11,
        weight: 700,
        family: MONO,
        color: pal.accent,
        align: "center",
        maxW: w,
      });
    }
    y += 18;
  }
  drawDoubleDash();

  // 2. Customer Persona + Seal
  const sealTop = y;
  if (!dry) {
    text(ctx, M.isEn ? `${M.year} · ${M.totalsRaw.activeDays} ACTIVE DAYS` : `${M.year} · 活跃 ${M.totalsRaw.activeDays} 天`, x, y + 13, {
      size: 10.5,
      weight: 800,
      family: MONO,
      color: pal.accent,
      maxW: w - 74,
    });
  }
  y += 19;
  const receiptTitleMeta = getCoverTitleMeta(p.title, p.subtitle, M.isEn);
  const receiptTitleFs = receiptTitleMeta.isStatement
    ? M.isEn
      ? receiptTitleMeta.isLongStatement ? 14 : 15.5
      : receiptTitleMeta.isLongStatement ? 15.5 : 17
    : 21;
  y = para(ctx, p.title, x, y, w - 72, {
    size: receiptTitleFs,
    lh: receiptTitleMeta.isStatement ? 1.34 : 1.24,
    weight: 900,
    family: SERIF,
    color: pal.ink,
    maxLines: receiptTitleMeta.isStatement ? 4 : 3,
    dry,
  });
  if (p.subtitle) {
    y += 4;
    y = para(ctx, p.subtitle, x, y, w - 72, {
      size: 11,
      lh: 1.5,
      family: SANS,
      color: pal.inkSec,
      maxLines: 2,
      dry,
    });
  }
  y = Math.max(y + 8, sealTop + 76);
  if (!dry) {
    drawSeal(ctx, x + w - 32, sealTop + 36, 30, p.keyword, pal, -0.15, M.lang, M.year);
  }
  if (M.sbti?.code) {
    drawKvRow(
      M.isEn ? "AS SEEN BY YOUR AI" : (M.theme === "guofeng" ? "御批品鉴" : "搭子眼里的你"),
      `${M.sbti.code} · ${M.sbti.title}`,
      { bold: true, accentVal: true }
    );
  }
  drawDashRule();

  // 3. Hero Compute Ledger
  if (!dry) {
    text(ctx, r.heroLabel, x + w / 2, y + 12, {
      size: 10.2,
      weight: 700,
      family: MONO,
      color: pal.inkMuted,
      align: "center",
      spacing: 1.4,
    });
    text(ctx, r.heroNum, x + w / 2, y + 54, {
      size: 46,
      weight: 900,
      family: NUM,
      color: pal.ink,
      align: "center",
      spacing: -1.8,
      maxW: w,
    });
    text(ctx, r.badge, x + w / 2, y + 73, {
      size: 11.5,
      weight: 700,
      family: SANS,
      color: pal.accent,
      align: "center",
      maxW: w,
    });
  }
  y += 86;
  drawDashRule();

  drawKvRow(M.isEn ? "ACTIVE DAYS" : "活跃天数", M.isEn ? `${M.totalsRaw.activeDays} days` : `${M.totalsRaw.activeDays} 天`);
  drawKvRow(M.isEn ? "EST. FOCUS HOURS" : "估算并肩时长", `${M.totalsRaw.hours} h`);
  drawKvRow(M.isEn ? "SESSIONS" : "对话场次", M.isEn ? M.totalsRaw.sessions : `${M.totalsRaw.sessions} 场`);
  drawKvRow(M.isEn ? "PROMPTS" : "发出指令", M.isEn ? M.totalsRaw.turns : `${M.totalsRaw.turns} 轮`);
  drawKvRow(M.isEn ? "TOOL CALLS" : "工具调用", (M.isEn || M.bento.partialTools) ? M.totalsRaw.tools : `${M.totalsRaw.tools} 次`);
  if (!M.bento.partialTools) drawKvRow(M.isEn ? "MAX SESSION CHAIN" : "单次最长调用工具", M.isEn ? `${M.bento.maxSteps} steps` : `${M.bento.maxSteps} 步`, { accentVal: true });
  drawKvRow(r.costLabel, M.isEn ? r.costValue : r.costValue.split(" / ")[0], { bold: true, accentVal: true });
  drawDashRule();

  // 4. Agents Itemized
  if (M.arena.rows.length) {
    drawSecHead(M.isEn ? `AGENTS (${M.arena.count})` : `${M.theme === "guofeng" ? "群英谱" : "主力搭子"} (${M.arena.count})`);
    M.arena.rows.slice(0, 6).forEach((h, i) => {
      if (!dry) {
        drawIcon(ctx, resolveAgentIconId(h.id), x, y + 2, 13, pal);
        const nw = text(ctx, `${h.rank} ${h.name}`, x + 18, y + 12.5, {
          size: 11.5,
          weight: i === 0 ? 800 : 600,
          family: SANS,
          color: pal.ink,
          maxW: w * 0.56,
        });
        const val = M.isEn ? `${h.days}d · ${h.pct}` : `${h.days}天 · ${h.pct}`;
        const vw = text(ctx, val, x + w, y + 12.5, {
          size: 11,
          weight: 700,
          family: MONO,
          color: i === 0 ? pal.accent : pal.inkSec,
          align: "right",
        });
        leaderDots(ctx, x + 18 + nw + 4, x + w - vw - 4, y + 11, pal.rule);
      }
      y += 21;
    });
    drawDashRule();
  }

  // 5. Models Itemized
  if (M.models.rows.length) {
    drawSecHead(M.isEn ? `TOP MODELS (${M.models.count})` : `${M.models.title} (${M.models.count})`);
    M.models.rows.slice(0, 6).forEach((m, i) => {
      if (!dry) {
        if (m.isOther) {
          ctx.fillStyle = m.color || pal.inkMuted;
          ctx.fillRect(x + 2, y + 5, 8, 8);
        } else {
          drawIcon(ctx, m.provider, x, y + 2, 13, pal);
        }
        const nw = text(ctx, m.model, x + 18, y + 12.5, {
          size: 11,
          weight: i === 0 ? 800 : 600,
          family: MONO,
          color: m.isOther ? pal.inkSec : pal.ink,
          maxW: w * 0.58,
        });
        const val = `${m.tokens !== "—" ? `${m.tokens} · ` : ""}${m.sharePct}%`;
        const vw = text(ctx, val, x + w, y + 12.5, {
          size: 10.8,
          weight: 700,
          family: MONO,
          color: i === 0 ? pal.accent : pal.inkSec,
          align: "right",
        });
        leaderDots(ctx, x + 18 + nw + 4, x + w - vw - 4, y + 11, pal.rule);
      }
      y += 21;
    });
    drawDashRule();
  }

  // 6. Top Projects Itemized (respecting personal / alias / redact)
  if (M.projects.projects.length) {
    drawSecHead(M.isEn ? `PROJECT ROLL CALL (${M.projects.totalProjects})` : `${M.projects.title} (${M.projects.totalProjects})`);
    M.projects.projects.slice(0, 5).forEach((pr, i) => {
      if (!dry) {
        text(ctx, pr.rank, x, y + 12.5, { size: 10.5, weight: 700, family: MONO, color: i === 0 ? pal.accent : pal.inkMuted });
        let rightOfName;
        if (pr.redacted) {
          const rwMask = Math.min(110, redactBucketWidth(pr.redactSeed, 62, 108));
          drawRedactedSpan(ctx, pal, x + 22, y + 2, rwMask, 13, pr.redactSeed, M.redactStyle, "NDA");
          rightOfName = x + 22 + rwMask;
        } else {
          const nw = text(ctx, pr.name, x + 22, y + 12.5, {
            size: 11.2,
            weight: i === 0 ? 800 : 600,
            family: MONO,
            color: pal.ink,
            maxW: w * 0.54,
          });
          rightOfName = x + 22 + nw;
        }
        const vw = text(ctx, pr.meta, x + w, y + 12.5, {
          size: 10.5,
          weight: 600,
          family: MONO,
          color: pal.inkSec,
          align: "right",
        });
        leaderDots(ctx, rightOfName + 5, x + w - vw - 5, y + 11, pal.rule);
      }
      y += 21;
    });
    drawDashRule();
  }

  // 7. MCP Tools & Skills
  if (M.toolkit.tools.length || M.toolkit.skills.length) {
    drawSecHead(M.isEn ? "TOOLS & SKILLS" : M.toolkit.title);
    M.toolkit.tools.slice(0, 3).forEach((t) => {
      drawKvRow(`MCP · ${t.name}`, M.isEn ? `${t.count}×` : `${t.count} 次`);
    });
    M.toolkit.skills.slice(0, 3).forEach((sk) => {
      drawKvRow(`SKILL · ${sk.name}`, sk.countText);
    });
    if (M.toolkit.skills.length) drawKvRow(M.toolkit.skillsLabel, M.skills.invocations);
    drawDashRule();
  }

  // 8. Night Shift & Quirks (Viral Receipt Extras!)
  drawSecHead(M.isEn ? "RHYTHM & QUIRKS" : (M.theme === "guofeng" ? "寅夜记事 · 岁时小计" : "作息与口癖小计"));
  drawKvRow(
    M.isEn ? (ms.isLate ? "LATEST SESSION" : "BUSIEST HOUR") : (ms.isLate ? "最晚一战" : "灵感高峰"),
    ms.time,
    { bold: true, accentVal: true }
  );
  drawKvRow(M.isEn ? "LATE NIGHTS (00-05)" : "零点后深夜活跃", M.isEn ? `${ms.lateDays} days` : `${ms.lateDays} 天`);
  drawKvRow(M.isEn ? "LONGEST STREAK" : "最长连续作战", M.isEn ? `${M.totalsRaw.streak} days` : `${M.totalsRaw.streak} 天`);
  if (!M.mood?.hidden && (M.mood?.polite !== "0" || M.mood?.angry !== "0")) {
    drawKvRow(M.isEn ? "LGTM / REVISE" : "肯定 / 打回重改", `${M.mood.polite} / ${M.mood.angry}`);
  }
  if (q.continueCount > 0) {
    drawKvRow(M.isEn ? 'SAID "CONTINUE"' : "敲「继续」次数", M.isEn ? `${fmtInt(q.continueCount)}×` : `${fmtInt(q.continueCount)} 次`);
  }
  if (q.bugPanicCount > 0) {
    drawKvRow(M.isEn ? '"ERROR / BUG" ALERTS' : "喊「报错/崩溃」", M.isEn ? `${fmtInt(q.bugPanicCount)}×` : `${fmtInt(q.bugPanicCount)} 次`);
  }
  if (q.emDashCount > 0) {
    drawKvRow(M.isEn ? "AI EM-DASHES (—)" : "AI 塞给你的破折号", M.isEn ? `${fmtInt(q.emDashCount)}×` : `${fmtInt(q.emDashCount)} 个`);
  }
  drawDashRule();

  // 9. Narrator Observation (2nd-person POV, aligned with Cover Card 01)
  if (p.roast) {
    drawSecHead(p.citeLead || (M.isEn ? "OBSERVATION" : (!M.period?.mode || M.period.mode === "year" ? "年度观察" : "阶段观察")));
    y = para(ctx, `“${p.roast}”`, x, y, w, {
      size: 11.8,
      lh: 1.65,
      family: SERIF,
      color: pal.ink,
      dry,
    });
    y += 10;
  }

  // 10. Barcode + CLI CTA Footer
  drawDoubleDash();
  if (!dry) {
    drawBarcode(ctx, x + 28, y, w - 56, 30, r.barSeed, pal.ink);
  }
  y += 37;
  if (!dry) {
    text(ctx, r.serial, x + w / 2, y + 10, {
      size: 10.5,
      weight: 600,
      family: MONO,
      color: pal.inkSec,
      align: "center",
      spacing: 2.4,
    });
  }
  y += 18;
  if (!M.hideSource) {
    if (!dry) {
      const receiptSource = M.isEn
        ? "Made with silicon-buddy-wrapped"
        : "由 silicon-buddy-wrapped skill 生成";
      text(ctx, receiptSource, x + w / 2, y + 11, {
        size: 9.8,
        weight: 800,
        family: MONO,
        color: pal.accent,
        align: "center",
        spacing: 0.3,
        maxW: w,
      });
    }
    y += 18;
  }
  if (!dry) {
    text(ctx, M.demoLabel || (M.isEn ? "THANK YOU FOR SHIPPING · LOCAL STATS" : "感谢光临 · 本机统计"), x + w / 2, y + 10, {
      size: 9.5,
      weight: 600,
      family: MONO,
      color: pal.inkMuted,
      align: "center",
      spacing: 1.2,
    });
  }
  y += 28;
  return y;
}

export function renderLongReceiptCanvas(state) {
  const deskPal = PALETTES[state.theme] || PALETTES.receipt;
  const rPal = PALETTES.receipt;
  const M = buildViewModel(state);

  const scratch = document.createElement("canvas").getContext("2d");
  scratch.textBaseline = "alphabetic";
  const receiptH = Math.max(640, Math.ceil(paintLongReceipt(scratch, rPal, M, { dry: true })));

  const S = 2;
  const padX = 40;
  const padY = 44;
  const W = LONG_RECEIPT_W * S + padX * 2; // 840
  const H = receiptH * S + padY * 2;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const grain = noisePattern(ctx, rPal, 17);

  paintDesk(ctx, W, H, deskPal, noisePattern(ctx, deskPal, 11));

  // Paper with soft shadow + top/bottom serrated edge
  ctx.save();
  ctx.translate(padX, padY);
  ctx.scale(S, S);
  ctx.shadowColor = deskPal.isDark ? "rgba(0, 0, 0, 0.62)" : "rgba(60, 42, 18, 0.22)";
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = rPal.paper;
  paperPath(ctx, LONG_RECEIPT_W, receiptH, rPal);
  ctx.fill();
  ctx.restore();

  // Paper grain clip
  ctx.save();
  ctx.translate(padX, padY);
  ctx.scale(S, S);
  paperPath(ctx, LONG_RECEIPT_W, receiptH, rPal);
  ctx.clip();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = grain;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  ctx.setTransform(S, 0, 0, S, padX, padY);
  ctx.textBaseline = "alphabetic";
  paintLongReceipt(ctx, rPal, M, { dry: false });
  return canvas;
}

/**
 * Clean, human-readable share summary caption for X / Xiaohongshu / WeChat Moments.
 * Respects `hideCost`, `hideSource`, `lang`, and `customOwner`.
 */
export function buildShareSummaryText(M) {
  if (!M) return "";
  const isEn = M.isEn;
  const p = M.persona || {};
  const r = M.receipt || {};
  const topA = M.arena?.rows?.[0];
  const topM = M.models?.lead;
  const ownerPrefix = p.ownerTag ? `${p.ownerTag} · ` : "";

  const fallbackRepoUrl = "https://github.com/lonelymoon87/silicon-buddy-wrapped";
  const shareRepoUrl = M.repoUrl || fallbackRepoUrl;

  if (isEn) {
    const costSeg = !M.partialTotals && r.costValue && r.costValue.startsWith("$")
      ? ` (${r.costValue} at API rates)`
      : "";
    const maxStepsNum = Number(M.bento?.maxStepsRaw ?? (String(M.bento?.maxSteps || "0").replace(/,/g, ""))) || 0;
    const activeDaysNum = Number(String(M.totalsRaw?.activeDays || "0").replace(/,/g, "")) || 0;
    const chainSeg = maxStepsNum > 0
      ? ` · longest run: ${fmtPlural(maxStepsNum, "tool call")}`
      : "";
    const line1 = `${M.demoLabel ? M.demoLabel + " · " : ""}${ownerPrefix}${M.year} Silicon Buddy · ${p.title}`;
    const line2 = (M.partialTotals ? (isEn ? "Partial · " : "部分统计 · ") : "") + `${r.heroNum} ${r.hasTok ? "tokens used" : "prompts"}${costSeg} · ${fmtPlural(M.arena?.count || 0, M.hasPa ? "agent" : "local agent")} · ${fmtPlural(activeDaysNum, "active day")}${chainSeg}`;
    const parts3 = [];
    if (topA) parts3.push(`#1 Agent: ${topA.name} (${topA.pct})`);
    if (topM) parts3.push(`#1 Model: ${topM.model} (${topM.sharePct}%)`);
    if (M.milestones?.time) parts3.push(`${M.milestones.isLate ? "Latest" : "Busiest"}: ${M.milestones.time}`);
    const lines = [line1, line2];
    if (M.sbti?.shareTag) lines.push(M.sbti.shareTag);
    if (parts3.length) lines.push(parts3.join(" · "));
    if (!M.hideSource && shareRepoUrl) {
      lines.push("", `Generate yours — point your coding agent at this repo: ${shareRepoUrl}`);
    }
    lines.push(M.sbti?.hashtag ? `#SiliconBuddy ${M.sbti.hashtag}` : "#SiliconBuddy");
    return lines.join("\n");
  }

  const shortCost = (r.costValue || "").split(" / ")[0];
  const showUsd = !M.partialTotals && shortCost && shortCost.startsWith("$");
  const costSeg = showUsd ? `（按 API 价折算 ${shortCost}）` : "";
  const line1 = `${M.demoLabel ? M.demoLabel + " · " : ""}${ownerPrefix}${M.year} 硅基搭子总结 · ${p.title}`;
  const line2 = (M.partialTotals ? (isEn ? "Partial · " : "部分统计 · ") : "") + `${r.heroNum} ${r.hasTok ? "消耗词元" : "轮指令"}${costSeg} · ${M.arena?.count || 0} 款${M.hasPa ? "工具（含 PA）" : "本机工具"} · ${M.totalsRaw?.activeDays || 0} 活跃天` + (M.bento?.maxStepsRaw ? " · 最长调用工具 " + M.bento.maxSteps + " 步" : "");
  const parts3 = [];
  if (topA) parts3.push(`头号搭子 ${topA.name}（${topA.pct}）`);
  if (topM) parts3.push(`本命模型 ${topM.model}（${topM.sharePct}%）`);
  if (M.milestones?.time) parts3.push(`${M.milestones.isLate ? "最晚" : "高峰"} ${M.milestones.time}`);
  const lines = [line1, line2];
  if (M.sbti?.shareTag) lines.push(M.sbti.shareTag);
  if (parts3.length) lines.push(parts3.join(" · "));
  if (!M.hideSource && shareRepoUrl) {
    lines.push("", `把仓库发给你的 Agent 即可生成：${shareRepoUrl}`);
  }
  lines.push(M.sbti?.hashtag ? `#硅基搭子总结 #SiliconBuddy ${M.sbti.hashtag}` : "#硅基搭子总结 #SiliconBuddy");
  return lines.join("\n");
}

/**
 * Video description text with chapter timestamps (shared by DOM copy button & unit tests).
 * Branches accurately between token-based and prompt-only reports in English.
 */
export function buildVideoDescriptionText(M, chapters = "", fallbackRepoUrl = "https://github.com/lonelymoon87/silicon-buddy-wrapped") {
  if (!M) return "";
  const isEn = Boolean(M.isEn);
  const repoTarget = M.repoUrl || fallbackRepoUrl;
  const ctaLine = M.hideSource
    ? ""
    : repoTarget
      ? (isEn ? `\n\nRun locally: ${repoTarget}` : `\n\n本机一键生成：${repoTarget}`)
      : "";
  const sbTag = M.sbti && M.sbti.code ? ` · SBTI ${M.sbti.code}` : "";
  const r = M.receipt || {};
  if (isEn) {
    const unit = r.hasTok ? "tokens" : "prompts";
    return `${M.demoLabel ? M.demoLabel + " · " : ""}${M.year} Silicon Buddy\n\n${chapters}\n\n${fmtPlural(M.arena?.count || 0, M.hasPa ? "agent" : "local agent")} · ${r.heroNum} ${unit}${sbTag}${ctaLine}\n\n#SiliconBuddy`;
  }
  return `${M.demoLabel ? M.demoLabel + " · " : ""}${M.year} 硅基搭子总结\n\n${chapters}\n\n${M.arena?.count || 0} 款${M.hasPa ? "工具（含 PA）" : "本机 Agent"} · ${r.heroNum} 词元${sbTag}${ctaLine}\n\n#硅基搭子总结 #SiliconBuddy`;
}

/* ------------------------------------------------------------------ */
/* Downloads                                                          */
/* ------------------------------------------------------------------ */

export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = filename;
  link.href = url;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function triggerCanvasDownload(canvas, filename, isCurrent = () => true) {
  if (!isCurrent()) return;
  if (canvas.toBlob) {
    canvas.toBlob((blob) => {
      if (blob && isCurrent()) triggerBlobDownload(blob, filename);
    }, "image/png");
    return;
  }
  const link = document.createElement("a");
  link.download = filename;
  link.href = canvas.toDataURL("image/png");
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
