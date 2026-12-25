/**
 * 硅基搭子年终总结 / Agent Wrapped · Studio Beat-Synced Kinetic Video Engine (v7).
 *
 * - Real CC-BY studio music tracks (8 curated tracks matched to all 5 skins + jazz / bossa / shuffle),
 *   embedded offline as Base64 MP3s (zero fetch / zero CDN / strict CSP safe) with Web Audio fallback.
 * - Automatic BPM & beat-grid detection for user-uploaded custom audio files.
 * - Strict musical bar/beat-synced timelines: Cover rides the 2-bar musical intro so Act 2 (SBTI)
 *   lands directly on the drum drop across all 8 tracks.
 * - Hybrid live-motion rendering via prepareCardMotion() + paintCardMotionFrame():
 *   spring physics, bouncing/beat-nodding SBTI Silicon Buddy mascot, rotating ring text,
 *   number count-ups, growing bars, sweeping 24h skyline wave, stamp slams, and skin-native particles.
 * - 3 selectable pacing & motion editions for side-by-side choice:
 *     - "cinema"  (舒展电影感 · 8 acts · ~37–40s)
 *     - "kinetic" (活力踩点弹跳 · 8 acts · ~32–34s, default)
 *     - "snappy"  (轻快社媒短片 · 6 acts · ~26–28s)
 *
 * Bundling note: concatenated into one IIFE with icons.js / sbti-mascots.js / export.js /
 * video-audio-data.js / app.js — every internal top-level identifier here is prefixed with
 * `vid` / `VID_` to stay collision-free.
 */

import {
  CARD_H,
  CARD_W,
  MONO,
  PALETTES,
  SANS,
  buildViewModel,
  firstSentenceOf,
  getCardMeta,
  getSkinDeck,
  getViewHeader,
  getSkinSpec,
  getThemeHooks,
  measure,
  noisePattern,
  paintCardMotionFrame,
  paintDesk,
  prepareCardMotion,
  renderCardLayer,
  rrect,
  setFont,
  text,
  triggerBlobDownload,
  wrapLines,
} from "./export.js";
import { sbtiCollectCodes, sbtiDrawMascot, sbtiPreloadMascots } from "./sbti-mascots.js";
import { VID_AUDIO_BANK, VID_AUDIO_DECODE_B64 } from "./video-audio-data.js";

const VID_FPS = 30;
const VID_BITRATE = 10_000_000;
const VID_LAYER_MARGIN = 72;

/**
 * Three selectable pacing & motion-direction editions so creators can pick between
 * unhurried editorial storytelling, lively beat-synced motion, and punchy social cuts.
 */
export const VIDEO_EDITIONS = [
  {
    id: "kinetic",
    zh: "活力踩点",
    en: "Kinetic Beat",
    descZh: "8 幕独立展开 · 重拍弹跳动效 · 约 33s（推荐）",
    descEn: "8 acts · lively beat-synced springs · ~33s (Recommended)",
    paired: false,
    xfade: 0.24,
    energy: 1.0,
    paceScale: 0.96,
    springStiff: 225,
    springDamp: 13.5,
    barsGroove: { cover: 2, sbti: 1.5, receipt: 1.5, duo: 1.5, projects: 1.5, toolkit: 1, milestones: 1.5, letter: 1.5, fallback: 1.5 },
    barsFast: { cover: 2, sbti: 2, receipt: 1.5, duo: 1.5, projects: 1.5, toolkit: 1.5, milestones: 1.5, letter: 2, fallback: 1.5 },
    barsBrisk: { cover: 2, sbti: 2.5, receipt: 2.5, duo: 2, projects: 2, toolkit: 2, milestones: 2, letter: 2.5, fallback: 2 },
  },
  {
    id: "cinema",
    zh: "舒展电影",
    en: "Editorial Cinema",
    descZh: "8 幕充裕停留 · 柔和推进转场 · 约 38s",
    descEn: "8 acts · unhurried reading pace · ~38s",
    paired: false,
    xfade: 0.36,
    energy: 0.72,
    paceScale: 1.15,
    springStiff: 155,
    springDamp: 16.5,
    barsGroove: { cover: 2, sbti: 2, receipt: 2, duo: 1.5, projects: 1.5, toolkit: 1.5, milestones: 1.5, letter: 2, fallback: 1.5 },
    barsFast: { cover: 2, sbti: 2, receipt: 2, duo: 2, projects: 2, toolkit: 2, milestones: 2, letter: 2, fallback: 2 },
    barsBrisk: { cover: 2, sbti: 2.5, receipt: 2.5, duo: 2.5, projects: 2.5, toolkit: 2, milestones: 2.5, letter: 3, fallback: 2.5 },
  },
  {
    id: "snappy",
    zh: "轻快短片",
    en: "Snappy Social",
    descZh: "6 幕紧凑踩点 · 高能快切节奏 · 约 27s",
    descEn: "6 acts · punchy social rhythm · ~27s",
    paired: true,
    xfade: 0.18,
    energy: 1.16,
    paceScale: 0.78,
    springStiff: 265,
    springDamp: 13.5,
    barsGroove: { cover: 2, sbtiPair: 2, sbti: 1.5, receipt: 1.5, duo: 1.5, workPair: 2, milestones: 1, letter: 1.5, fallback: 1.5 },
    barsFast: { cover: 2, sbtiPair: 2, sbti: 1.5, receipt: 1.5, duo: 1.5, workPair: 2, milestones: 1.5, letter: 2, fallback: 1.5 },
    barsBrisk: { cover: 2, sbtiPair: 3, sbti: 2, receipt: 2, duo: 2, workPair: 3, milestones: 2, letter: 2, fallback: 2 },
  },
];

export const DEFAULT_VIDEO_EDITION = "kinetic";

function vidGetEdition(editionId) {
  return VIDEO_EDITIONS.find((e) => e.id === editionId) || VIDEO_EDITIONS[0];
}

/**
 * Two output geometries. 9:16 stacks card above captions (Douyin / Xiaohongshu / Shorts);
 * 16:9 places the card on the left and a caption column on the right (Bilibili / YouTube).
 */
const VID_GEOMS = {
  "9x16": {
    id: "9x16", W: 1080, H: 1920, wide: false,
    cardScale: 1.70, cardCx: 540, cardCy: 822,
    barX0: 64, barX1: 1016, barY: 68, titleY: 150, ruleY: 170,
    footX: 540, footY: 1874, footAlign: "center",
    subX: 540, subAlign: "center", subW: 920, kickerY: 1516, tickY: 1534,
    subTopZh: 1624, subTopEn: 1618, subCenterY: 1684, subMaxLines: 3,
    subSizeZh: 40, subLhZh: 58, subSizeEn: 34, subLhEn: 48,
    outroY: [1560, 1656, 1720],
    toastCx: 540, toastY: 176, toastH: 42, toastFs: 20, toastMaxW: 920,
  },
  "16x9": {
    id: "16x9", W: 1920, H: 1080, wide: true,
    cardScale: 1.3, cardCx: 548, cardCy: 548, gutterX: 1000,
    barX0: 1068, barX1: 1840, barY: 92, titleY: 176, ruleY: 200,
    footX: 1068, footY: 1004, footAlign: "left",
    subX: 1068, subAlign: "left", subW: 772, kickerY: 452, tickY: 470,
    subTopZh: 552, subTopEn: 546, subMaxLines: 5,
    subSizeZh: 46, subLhZh: 72, subSizeEn: 40, subLhEn: 58,
    outroY: [500, 576, 636],
    toastCx: 1454, toastY: 236, toastH: 56, toastFs: 23, toastMaxW: 772,
  },
};

export const VIDEO_ASPECTS = Object.keys(VID_GEOMS);

const VID_CARD_LABELS = {
  cover: ["年度切片", "SNAPSHOT"],
  sbti: ["搭子眼里的你", "AS SEEN BY YOUR AI"],
  receipt: ["算力小票", "COMPUTE BILL"],
  arena: ["主力搭子", "AGENT STACK"],
  models: ["模型封神榜", "MODEL PANTHEON"],
  videoDuo: ["搭子 & 模型", "AGENTS & MODELS"],
  projects: ["核心项目榜", "PROJECT ROLL CALL"],
  toolkit: ["工具技能榜", "TOOLS & SKILLS"],
  skills: ["技能排行", "TOP SKILLS"],
  eval: ["Agent 体检", "AGENT CHECKUP"],
  milestones: ["特殊的日子", "NOTABLE DAYS"],
  letter: ["岁末回信", "CLOSING MEMO"],
};

const VID_ALL_MUSIC_TRACKS = [
  { id: "auto", zh: "跟随主题", en: "Match theme" },
  { id: "lofi", zh: "清脆吉他", en: "Acoustic Pluck" },
  { id: "synthwave", zh: "深夜吉他", en: "Midnight Guitar" },
  { id: "electro", zh: "独立乐队", en: "Indie Band" },
  { id: "indie", zh: "轻快原声", en: "Paper Wings" },
  { id: "guofeng", zh: "红墙雅韵", en: "Palace Chamber" },
  { id: "minimal", zh: "深夜爵士", en: "Midnight Jazz" },
  { id: "bossa", zh: "慵懒波萨", en: "Casa Bossa" },
  { id: "shuffle", zh: "俏皮摇摆", en: "Acoustic Shuffle" },
];

export const VIDEO_FULL_TRACK_COUNT = VID_ALL_MUSIC_TRACKS.length - 1;

export const VIDEO_MUSIC_TRACKS = VID_ALL_MUSIC_TRACKS.filter(
  (t) => t.id === "auto" || Boolean(VID_AUDIO_BANK[t.id])
);

const VID_THEME_MUSIC_MAP = {
  receipt: "lofi",
  ink: "synthwave",
  acid: "electro",
  risograph: "indie",
  guofeng: "guofeng",
};

export function resolveVideoMusicTrack(musicStyle = "auto", theme = "receipt") {
  const mapped = VID_THEME_MUSIC_MAP[theme];
  const fallbackTrack = mapped && VID_AUDIO_BANK[mapped]
    ? mapped
    : (VID_AUDIO_BANK.lofi ? "lofi" : Object.keys(VID_AUDIO_BANK)[0] || "lofi");
  if (!musicStyle || musicStyle === "auto") {
    return fallbackTrack;
  }
  if (musicStyle === "custom") return "custom";
  return VIDEO_MUSIC_TRACKS.some((t) => t.id === musicStyle && t.id !== "auto") && Boolean(VID_AUDIO_BANK[musicStyle])
    ? musicStyle
    : fallbackTrack;
}

export function getVideoMusicLabel(musicStyle = "auto", theme = "receipt", isEn = false, customName = "") {
  if (musicStyle === "custom") {
    const shortName = customName ? Array.from(String(customName)).slice(0, 18).join("") : "";
    return isEn ? (shortName ? `Custom (${shortName})` : "Custom audio") : (shortName ? `自定义（${shortName}）` : "自定义音频");
  }
  const resolved = resolveVideoMusicTrack(musicStyle, theme);
  const hit = VIDEO_MUSIC_TRACKS.find((t) => t.id === resolved) || VIDEO_MUSIC_TRACKS[1] || VIDEO_MUSIC_TRACKS[0];
  return isEn ? hit.en : hit.zh;
}

/** Returns studio track metadata (title, artist, bpm, license) for UI track cards without exposing raw base64. */
export function getVideoTrackInfo(trackId = "auto", theme = "receipt") {
  const id = trackId === "auto" ? resolveVideoMusicTrack("auto", theme) : trackId;
  const entry = VID_AUDIO_BANK[id] || null;
  if (!entry) return null;
  return {
    id: entry.id || id,
    title: entry.title || "",
    artist: entry.artist || "",
    bpm: entry.bpm || 0,
    license: entry.license || "",
  };
}

/** Summarizes the bundled offline audio bank (used by UI credits & lightweight-edition hints). */
export function getVideoAudioBankSummary() {
  const tracks = VIDEO_MUSIC_TRACKS.filter((t) => t.id !== "auto" && Boolean(VID_AUDIO_BANK[t.id])).map((t) => {
    const entry = VID_AUDIO_BANK[t.id];
    return {
      id: t.id,
      zh: t.zh,
      en: t.en,
      title: entry?.title || "",
      artist: entry?.artist || "",
      license: entry?.license || "",
      bpm: entry?.bpm || 0,
    };
  });
  const artists = [...new Set(tracks.map((t) => t.artist).filter(Boolean))];
  const licenses = [...new Set(tracks.map((t) => t.license).filter(Boolean))];
  return {
    count: tracks.length,
    fullCount: VIDEO_FULL_TRACK_COUNT,
    isLightweight: tracks.length < VIDEO_FULL_TRACK_COUNT,
    tracks,
    artists,
    licenses,
  };
}

function vidTrackGrid(trackId, customGrid = null) {
  if (trackId === "custom" && customGrid && customGrid.bpm) return customGrid;
  const entry = VID_AUDIO_BANK[trackId] || VID_AUDIO_BANK.lofi || Object.values(VID_AUDIO_BANK)[0];
  const bpm = entry?.bpm || 85.0;
  const beatSec = 60 / bpm;
  return {
    bpm,
    beatSec,
    barSec: beatSec * 4,
    phaseSec: 0,
    dropBar: entry?.dropBar ?? 2,
    title: entry?.title || "",
    artist: entry?.artist || "",
  };
}

/**
 * Builds a strictly beat/bar-synced story timeline from the active card deck.
 * Every transition lands on an exact musical bar/half-bar downbeat, and Cover rides
 * the 2-bar musical intro so Act 2 (SBTI) hits directly on the drum drop!
 */
function vidBuildScenes(deck, { edition = DEFAULT_VIDEO_EDITION, trackId = "lofi", beatGrid = null, theme = "receipt", letterPages = [] } = {}) {
  const ed = vidGetEdition(edition);
  const grid = vidTrackGrid(trackId, beatGrid);
  const B = grid.bpm >= 114 ? (ed.barsBrisk || ed.barsFast) : grid.bpm >= 98 ? ed.barsFast : ed.barsGroove;
  const bar = grid.barSec;
  const isGf = theme === "guofeng";
  const gfMap = isGf ? getSkinSpec("guofeng")?.kickerMap?.zh : null;
  const list = Array.isArray(deck) && deck.length ? deck : ["cover", "sbti", "receipt", "arena", "models", "projects", "toolkit", "milestones", "letter"];
  const scenes = [];

  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    const next = list[i + 1];
    if (c === "cover") {
      scenes.push({ key: "cover", cards: ["cover"], bars: B.cover, dur: +(B.cover * bar).toFixed(3), fx: "reveal", labelZh: isGf ? "人物志" : "年度切片", labelEn: "SNAPSHOT" });
    } else if (ed.paired && c === "sbti" && next === "receipt") {
      scenes.push({ key: "sbti", cards: ["sbti", "receipt"], bars: B.sbtiPair, dur: +(B.sbtiPair * bar).toFixed(3), fx: "duo", sbtiSingle: true, labelZh: isGf ? "御批品鉴 & 户部钱粮簿" : "搭子眼里的你 & 算力小票", labelEn: "SBTI & COMPUTE BILL" });
      i += 1;
    } else if (c === "sbti") {
      scenes.push({ key: "sbti", cards: ["sbti"], bars: B.sbti, dur: +(B.sbti * bar).toFixed(3), fx: "drop", sbtiSingle: true, labelZh: isGf ? "御批品鉴" : "搭子眼里的你", labelEn: "AS SEEN BY YOUR AI" });
    } else if (c === "receipt") {
      scenes.push({ key: "receipt", cards: ["receipt"], bars: B.receipt, dur: +(B.receipt * bar).toFixed(3), fx: "print", labelZh: isGf ? "户部钱粮簿" : "算力小票", labelEn: "COMPUTE BILL" });
    } else if (c === "arena" && next === "models") {
      scenes.push({ key: "duo", cards: ["videoDuo"], bars: B.duo, dur: +(B.duo * bar).toFixed(3), fx: "rise", labelZh: isGf ? "群英谱 & 天工神机榜" : "搭子 & 模型", labelEn: "AGENTS & MODELS" });
      i += 1;
    } else if (ed.paired && c === "projects" && next === "toolkit") {
      scenes.push({ key: "work", cards: ["projects", "toolkit"], bars: B.workPair, dur: +(B.workPair * bar).toFixed(3), fx: "duo", labelZh: isGf ? "工部营建录 & 百工秘籍志" : "项目 & 工具技能", labelEn: "PROJECTS & TOOLKIT" });
      i += 1;
    } else if (c === "projects") {
      scenes.push({ key: "projects", cards: ["projects"], bars: B.projects, dur: +(B.projects * bar).toFixed(3), fx: "rise", labelZh: isGf ? "工部营建录" : "核心项目榜", labelEn: "PROJECT ROLL CALL" });
    } else if (c === "toolkit") {
      scenes.push({ key: "toolkit", cards: ["toolkit"], bars: B.toolkit, dur: +(B.toolkit * bar).toFixed(3), fx: "rise", labelZh: isGf ? "百工秘籍志" : "工具技能榜", labelEn: "TOOLS & SKILLS" });
    } else if (c === "milestones") {
      scenes.push({ key: "milestones", cards: ["milestones"], bars: B.milestones, dur: +(B.milestones * bar).toFixed(3), fx: "rise", labelZh: isGf ? "寅夜记事历" : "特殊的日子", labelEn: "NOTABLE DAYS" });
    } else if (/^letter\d*$/.test(c)) {
      const page = Number(c.slice(6)) || 1;
      const count = list.length - list.indexOf("letter");
      const body = letterPages[page - 1]?.text || "";
      const localNote = letterPages[page - 1]?.localNote;
      // Budget 5 CJK characters/sec or 3 words/sec, plus animation time.
      const words = body.match(/[A-Za-z0-9]+(?:['-][A-Za-z0-9]+)*/g) || [];
      const glyphs = Array.from(body.replace(/[A-Za-z0-9\s]/g, "")).length;
      const mixed = glyphs / 5 + words.reduce((n, word) => n + Math.max(1, word.length / 10), 0) / 3;
      const reading = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Hangul}]/u.test(body)
        ? Math.max(mixed, Array.from(body.replace(/\s/g, "")).length / 5) : mixed;
      const bars = body ? Math.max(B.letter, Math.ceil((reading + 3) / bar)) : B.letter;
      const suffix = count > 1 ? " · " + page + "/" + count : "";
      scenes.push({
        key: c, cards: [c], bars, dur: +(bars * bar).toFixed(3), fx: "letter",
        labelZh: (localNote ? "统计小结" : isGf ? "尺素手札" : "岁末回信") + suffix,
        labelEn: (localNote ? "ACTIVITY SUMMARY" : "CLOSING MEMO") + suffix,
      });
    } else {
      const [lz, le] = VID_CARD_LABELS[c] || [c, c.toUpperCase()];
      const fb = B.fallback || 1.5;
      scenes.push({ key: c, cards: [c], bars: fb, dur: +(fb * bar).toFixed(3), fx: "rise", labelZh: (gfMap && gfMap[c]) || lz, labelEn: le });
    }
  }
  return scenes;
}

const VID_MIME_AV = [
  'video/mp4;codecs="avc1.42E01E,mp4a.40.2"',
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4",
  'video/webm;codecs="vp9,opus"',
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];
const VID_MIME_V = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];

export const VIDEO_SCENE_COUNT = 8;
export const VIDEO_TOTAL_SECONDS = 33.9;

export function getVideoMeta(theme = "receipt", showEval = false, { edition = DEFAULT_VIDEO_EDITION, musicStyle = "auto", deck = null, letterPages = [], hideLetter = false } = {}) {
  const trackId = resolveVideoMusicTrack(musicStyle, theme);
  const ids = deck || getSkinDeck(theme, showEval === true, letterPages.length || 1);
  const scenes = vidBuildScenes(hideLetter ? ids.filter(id => !/^letter\d*$/.test(id)) : ids, { edition, trackId, theme, letterPages });
  const seconds = scenes.reduce((s, sc) => s + sc.dur, 0);
  const grid = vidTrackGrid(trackId);
  return { scenes, sceneCount: scenes.length, seconds, bpm: grid.bpm, edition: vidGetEdition(edition).id, trackId };
}

/** Chapter list (start second + label) for video descriptions. */
export function getVideoChapters(isEn = false, theme = "receipt", showEval = false, opts = {}) {
  const { scenes } = getVideoMeta(theme, showEval === true, opts);
  let t = 0;
  return scenes.map((sc) => {
    const out = { t: Math.floor(t), label: isEn ? sc.labelEn : sc.labelZh };
    t += sc.dur;
    return out;
  });
}

function vidSceneLabel(scene, isEn) {
  return isEn ? scene.labelEn : scene.labelZh;
}

/* ---------------- easing & beat clock ---------------- */

function vidClamp(t) {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}
function vidEaseOut(t) {
  return 1 - Math.pow(1 - vidClamp(t), 3);
}
function vidEaseOutExpo(t) {
  const x = vidClamp(t);
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
}
function vidEaseInOut(t) {
  const x = vidClamp(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}
function vidEaseBack(t) {
  const x = vidClamp(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}
function vidYield() {
  return new Promise((r) => setTimeout(r, 0));
}

function vidBeatClock(t, grid, ed) {
  const beatSec = grid?.beatSec || 0.706;
  const phase = grid?.phaseSec || 0;
  const rel = Math.max(0, t - phase);
  const beatPos = rel / beatSec;
  const beatIdx = Math.floor(beatPos);
  const beatFrac = beatPos - beatIdx;
  const isDownbeat = beatIdx % 4 === 0;
  const rawPulse = Math.exp(-beatFrac * (ed.id === "cinema" ? 4.4 : 5.6));
  const beatPulse = rawPulse * (isDownbeat ? 1.0 : 0.68);
  // Natural cute eye-blink every 2.75s (140ms smooth close-open)
  const bMod = t % 2.75;
  const blink = bMod > 2.45 && bMod < 2.61 ? Math.sin(((bMod - 2.45) / 0.16) * Math.PI) : 0;
  return { beatPos, beatIdx, beatFrac, isDownbeat, beatPulse, blink };
}

/* ---------------- timeline ---------------- */

function vidLocate(scenes, t) {
  let acc = 0;
  for (let i = 0; i < scenes.length; i++) {
    const d = scenes[i].dur;
    if (t < acc + d || i === scenes.length - 1) return { idx: i, lt: Math.min(d, Math.max(0, t - acc)) };
    acc += d;
  }
  return { idx: 0, lt: 0 };
}

/** Card stage transforms for a scene at local time `lt`, tuned per edition (or custom theme choreography). */
function vidSceneDraws(scene, lt, ed, beat, specId) {
  const hooks = specId ? getThemeHooks(specId) : null;
  if (hooks?.videoSceneDraws) {
    return hooks.videoSceneDraws(scene, lt, ed, {
      clamp: vidClamp,
      easeOut: vidEaseOut,
      easeOutExpo: vidEaseOutExpo,
      easeInOut: vidEaseInOut,
    });
  }
  const d = scene.dur;
  const xf = ed.xfade;
  const out = [];
  const push = (cardId, o) => out.push({ cardId, cardLt: lt, dx: 0, dy: 0, scale: 1, alpha: 1, reveal: 1, rot: 0, ...o });
  const impact = vidEaseOutExpo(lt / Math.max(0.16, xf));
  const drift = 1 + (ed.id === "cinema" ? 0.032 : 0.022) * vidClamp(lt / d);
  const [c0, c1] = scene.cards;

  if (scene.fx === "reveal") {
    const enter = vidEaseOut(lt / (ed.id === "cinema" ? 0.42 : 0.28));
    push(c0, { alpha: enter, scale: (1.07 - 0.07 * impact) * drift });
  } else if (scene.fx === "drop") {
    // Lands right on the musical drum drop — punchy elastic pop!
    const enter = vidEaseBack(lt / (ed.id === "cinema" ? 0.42 : 0.28));
    push(c0, {
      alpha: vidClamp(lt / 0.12),
      dy: (ed.id === "cinema" ? 36 : 64) * (1 - vidEaseOutExpo(lt / 0.26)),
      scale: (0.9 + 0.1 * enter) * drift,
    });
  } else if (scene.fx === "print") {
    const r = vidEaseOut((lt - 0.02) / (ed.id === "cinema" ? 0.95 : 0.72));
    push(c0, { alpha: vidClamp(lt / 0.12), reveal: r, dy: -26 * (1 - r), scale: (1.03 - 0.03 * impact) * drift });
  } else if (scene.fx === "rise") {
    const enter = vidEaseOutExpo(lt / (ed.id === "cinema" ? 0.36 : 0.24));
    const lift = ed.id === "cinema" ? 42 : 76;
    push(c0, { alpha: vidClamp(lt / 0.15), dy: lift * (1 - enter), scale: (1.05 - 0.05 * impact) * drift });
  } else if (scene.fx === "duo") {
    const enter = vidEaseOutExpo(lt / 0.22);
    const split = d * 0.5;
    const tr = vidEaseInOut((lt - split) / Math.max(0.18, xf));
    if (tr < 1) {
      push(c0, {
        cardLt: lt,
        alpha: vidClamp(lt / 0.12) * (1 - tr),
        dx: -340 * tr,
        dy: 52 * (1 - enter),
        rot: -0.028 * tr,
        scale: (1 + 0.05 * tr) * drift,
      });
    }
    if (lt > split) {
      const lt2 = lt - split;
      const p2 = vidEaseOutExpo(lt2 / Math.max(0.18, xf));
      push(c1, {
        cardLt: lt2,
        alpha: vidClamp(lt2 / 0.12),
        dx: 260 * (1 - p2),
        scale: 1.07 - 0.07 * p2 + 0.02 * vidClamp(lt2 / (d - split)),
      });
    }
  } else {
    const e = vidEaseOut(lt / 0.45);
    push(c0, { alpha: vidClamp(lt / 0.18), dy: 34 * (1 - e), scale: 1.04 - 0.04 * e + 0.024 * vidClamp(lt / d) });
  }
  return out;
}

/* ---------------- drawing (geometry-driven: 9:16 portrait & 16:9 landscape) ---------------- */

function vidDrawCardMotion(ctx, G, motionCard, fallbackLayer, o, anim, hooks = null) {
  if ((!motionCard && !fallbackLayer) || o.alpha <= 0.001) return;
  const lw = motionCard ? motionCard.width : fallbackLayer.width;
  const lh = motionCard ? motionCard.height : fallbackLayer.height;
  ctx.save();
  ctx.globalAlpha = vidClamp(o.alpha);
  ctx.translate(G.cardCx + o.dx, G.cardCy + o.dy);
  if (o.rot) ctx.rotate(o.rot);
  ctx.scale(o.scale, o.scale);
  const useFold = Boolean(
    hooks?.drawVideoCardFold &&
    ((o.fold != null && o.fold < 1) || o.rod || (o.crease != null && o.crease > 0))
  );
  if (useFold) {
    const cw = CARD_W * G.cardScale;
    const ch = CARD_H * G.cardScale;
    const paint = () => {
      if (motionCard) paintCardMotionFrame(ctx, motionCard, anim);
      else ctx.drawImage(fallbackLayer, -lw / 2, -lh / 2);
    };
    hooks.drawVideoCardFold(ctx, o, lw, lh, cw, ch, paint);
  } else {
    if (o.reveal < 1) {
      const cardH = CARD_H * G.cardScale;
      ctx.beginPath();
      ctx.rect(-lw / 2, -lh / 2, lw, (lh - cardH) / 2 + cardH * o.reveal + 2);
      ctx.clip();
    }
    if (motionCard) {
      paintCardMotionFrame(ctx, motionCard, anim);
    } else {
      ctx.drawImage(fallbackLayer, -lw / 2, -lh / 2);
    }
  }
  ctx.restore();
}

function vidBackdrop(pal, G) {
  const W = G.W;
  const H = G.H;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  paintDesk(ctx, W, H, pal, noisePattern(ctx, pal, 23));
  const hooks = getThemeHooks(pal.id);
  if (hooks?.drawVideoBackdrop) {
    hooks.drawVideoBackdrop(ctx, pal, G);
  } else if (pal.edge === "ink") {
    ctx.fillStyle = "rgba(255, 255, 255, 0.015)";
    for (let sy = 0; sy < H; sy += 6) ctx.fillRect(0, sy, W, 1.5);
  }
  if (G.wide) {
    ctx.fillStyle = pal.deskInk ? "rgba(244, 234, 211, 0.16)" : pal.hair;
    ctx.fillRect(G.gutterX, G.barY, 2, G.footY - G.barY);
  }
  return c;
}

/** Deterministic ambient stage particles & beat-reactive skin accents (zero per-frame allocations). */
function vidBuildParticles(G, specId) {
  const hooks = getThemeHooks(specId);
  const count = hooks?.videoParticleCount || 18;
  const out = [];
  let s = 1337;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    out.push({
      x: rand() * G.W,
      y: rand() * G.H,
      r: 2 + rand() * 4.5,
      vy: 14 + rand() * 26,
      vx: (rand() - 0.5) * 14,
      phase: rand() * Math.PI * 2,
      glyph: ["01", "::", "//", "[]", ">>", "++"][i % 6],
    });
  }
  return out;
}

function vidDrawAtmosphere(ctx, kit, t, beat) {
  const { G, spec, pal, ed, particles } = kit;
  const bp = beat.beatPulse * ed.energy;
  const hooks = getThemeHooks(spec.id);
  ctx.save();
  if (hooks?.drawVideoAtmosphere) {
    hooks.drawVideoAtmosphere(ctx, kit, t, beat);
  } else if (spec.id === "ink") {
    // Subtle nocturnal terminal glyphs floating quietly in the dark margin
    setFont(ctx, 700, 18, MONO);
    ctx.fillStyle = pal.accent2;
    for (const p of particles) {
      const py = ((p.y + t * p.vy * 0.7) % G.H + G.H) % G.H;
      ctx.globalAlpha = 0.055 + bp * 0.06;
      ctx.fillText(p.glyph, p.x, py);
    }
  } else {
    // Receipt warm paper motes floating gently on the desk
    ctx.fillStyle = pal.accent;
    for (const p of particles) {
      const py = ((p.y - t * p.vy * 0.55) % G.H + G.H) % G.H;
      const px = p.x + Math.sin(t * 0.8 + p.phase) * 12;
      ctx.globalAlpha = 0.075 + bp * 0.08;
      ctx.beginPath();
      ctx.arc(px, py, p.r * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function vidSubFontEn(spec) {
  if (spec.id === "ink") return MONO;
  if (spec.ui?.videoSubFontBody) return spec.fonts.body;
  return SANS;
}

function vidDeskInk(pal) {
  return {
    ink: pal.deskInk || pal.ink,
    sec: pal.deskInkSec || pal.inkSec,
    muted: pal.deskInkMuted || pal.inkMuted,
    accent: pal.deskAccent || pal.accent,
    rule: pal.deskInk ? "rgba(244, 234, 211, 0.28)" : pal.rule,
  };
}

function vidDeskPal(pal) {
  const dk = vidDeskInk(pal);
  return { ink: dk.ink, inkSec: dk.sec, inkMuted: dk.muted, accent: dk.accent, rule: dk.rule, hair: pal.deskInk ? "rgba(244, 234, 211, 0.16)" : pal.hair };
}

function vidDrawChrome(ctx, kit, idx, lt, t, beat) {
  const { spec, M, G, scenes, withSound } = kit;
  const ui = spec.ui || {};
  const hooks = getThemeHooks(spec.id);
  const pal = { ...kit.pal, ...vidDeskPal(kit.pal) };
  const n = scenes.length;
  const x0 = G.barX0;
  const span = G.barX1 - G.barX0;
  const gap = 10;
  const segW = (span - gap * (n - 1)) / n;
  // ≥ 6px Story progress bars so 4:2:0 H.264 chroma never blurs them
  for (let i = 0; i < n; i++) {
    const sx = x0 + i * (segW + gap);
    const p = i < idx ? 1 : i === idx ? vidClamp(lt / scenes[i].dur) : 0;
    if (hooks?.drawVideoProgress) {
      hooks.drawVideoProgress(ctx, sx, G.barY, segW, p, i === idx, t, kit);
    } else if (spec.barStyle === "segmented") {
      for (let cx = sx; cx < sx + segW - 1; cx += 12) {
        const cw = Math.min(9, sx + segW - cx);
        ctx.fillStyle = pal.rule;
        ctx.fillRect(cx, G.barY, cw, 6);
        if (p > 0 && cx - sx < segW * p) {
          ctx.fillStyle = pal.accent2;
          ctx.fillRect(cx, G.barY, Math.min(cw, sx + segW * p - cx), 6);
        }
      }
    } else {
      ctx.fillStyle = pal.rule;
      ctx.fillRect(sx, G.barY, segW, 6);
      if (p > 0) {
        if (hooks?.drawVideoProgressGhost) {
          hooks.drawVideoProgressGhost(ctx, sx, G.barY, segW * p, 6);
        }
        ctx.fillStyle = ui.videoProgressAccent ? pal.accent : pal.ink;
        ctx.fillRect(sx, G.barY, segW * p, 6);
      }
    }
  }
  const yw = text(ctx, M.year, x0, G.titleY, {
    size: 42,
    weight: ui.boldWeight || 800,
    family: spec.fonts.num,
    italic: spec.numItalic,
    color: pal.accent,
    spacing: -1,
  });
  const xTitle = x0 + yw + (spec.numItalic ? 20 : 14);
  const counterStr = `${String(idx + 1).padStart(2, "0")} / ${String(n).padStart(2, "0")}`;
  const counterW = measure(ctx, counterStr, 26, 700, MONO, 0);
  const eqW = withSound ? 48 : 0;
  const titleMaxW = Math.max(160, G.barX1 - xTitle - counterW - eqW - 26);
  const ownerTitle = M.persona?.ownerTag || "";
  if (spec.id === "ink") {
    const cursorBlink = Math.floor(t * 2.2) % 2 === 0 ? "_" : "";
    const inkTitle = ownerTitle
      ? `> ${ownerTitle}${cursorBlink}`
      : M.isEn
        ? `> silicon-buddy.sh${cursorBlink}`
        : `> silicon-buddy-${String(M.year).toLowerCase()}.sh${cursorBlink}`;
    text(ctx, inkTitle, xTitle, G.titleY - 2, { size: 30, weight: 800, family: MONO, color: pal.ink, spacing: 0.5, maxW: titleMaxW });
  } else if (M.isEn) {
    text(ctx, ownerTitle || "SILICON BUDDY", xTitle, G.titleY - 1, {
      size: 34,
      weight: 900,
      family: spec.fonts.display,
      italic: !!ui.metaItalic,
      color: pal.ink,
      spacing: ownerTitle ? 0.8 : 1.5,
      maxW: titleMaxW,
    });
  } else {
    text(ctx, ownerTitle || ui.videoTitleZh || "我的硅基搭子总结", xTitle, G.titleY - 2, {
      size: 34,
      weight: 900,
      family: spec.fonts.display,
      color: pal.ink,
      spacing: ownerTitle ? 1.5 : 2,
      maxW: titleMaxW,
    });
  }

  // Crisp 5-bar beat-reactive mini audio spectrum next to act counter (when audio enabled)
  if (withSound) {
    const eqX0 = G.barX1 - counterW - eqW - 8;
    const eqBaseY = G.titleY - 4;
    ctx.save();
    ctx.fillStyle = spec.id === "ink" ? pal.accent2 : pal.accent;
    for (let bi = 0; bi < 5; bi++) {
      const wave = 0.28 + 0.42 * (0.5 + 0.5 * Math.sin(beat.beatPos * Math.PI * (1 + bi * 0.35) + bi * 1.1));
      const h = Math.max(5, Math.min(26, (wave * 15 + beat.beatPulse * (bi === 2 ? 13 : bi === 1 || bi === 3 ? 10 : 7))));
      ctx.globalAlpha = 0.55 + beat.beatPulse * 0.4;
      ctx.fillRect(eqX0 + bi * 8, eqBaseY - h, 4.5, h);
    }
    ctx.restore();
  }

  text(ctx, counterStr, G.barX1, G.titleY - 2, {
    size: 26,
    weight: 700,
    family: MONO,
    color: pal.inkMuted,
    align: "right",
  });
  // ≥ 2px crisp header rule (pulses gently on strong beats unless theme provides custom header rule)
  const totalProg = vidClamp((idx + lt / scenes[idx].dur) / n);
  if (hooks?.drawVideoHeaderRule) {
    hooks.drawVideoHeaderRule(ctx, x0, G.ruleY, span, totalProg, t, kit);
  } else {
    ctx.fillStyle = ui.accentRule ? pal.accent : pal.rule;
    ctx.fillRect(x0, G.ruleY, span, ui.accentRule ? 3 : 2.5);
    if (beat.beatPulse > 0.15) {
      ctx.save();
      ctx.globalAlpha = beat.beatPulse * 0.45 * kit.ed.energy;
      ctx.fillStyle = pal.accent;
      ctx.fillRect(x0, G.ruleY, span * totalProg, 3.5);
      ctx.restore();
    }
  }

  if (G.wide) {
    ctx.save();
    ctx.globalAlpha = pal.isDark ? 0.07 : 0.06;
    text(ctx, String(idx + 1).padStart(2, "0"), G.barX1 + 8, G.footY - 46, {
      size: 300,
      weight: 900,
      family: spec.fonts.num,
      italic: spec.numItalic,
      color: pal.ink,
      align: "right",
      spacing: -12,
    });
    ctx.restore();
  }

  if (M.demoLabel || M.footRight) {
    text(ctx, M.demoLabel || M.footRight, G.footX, G.footY, {
      size: 24,
      weight: 600,
      family: spec.fonts.meta,
      italic: !!ui.metaItalic,
      color: pal.inkMuted,
      align: G.footAlign,
      spacing: 2,
    });
  }
}

function vidWrap(ctx, kit, str) {
  const { G, spec, M } = kit;
  const isEn = M.isEn;
  const key = `${G.id}:${spec.id}:${isEn ? "en" : "zh"}:${String(str || "")}`;
  if (kit.wrapCache.has(key)) return kit.wrapCache.get(key);
  if (isEn) setFont(ctx, 700, G.subSizeEn, vidSubFontEn(spec), spec.subItalic);
  else setFont(ctx, 600, G.subSizeZh, spec.fonts.quote);
  let lines = wrapLines(ctx, String(str || ""), G.subW).filter(Boolean);
  if (lines.length > G.subMaxLines) {
    lines = lines.slice(0, G.subMaxLines);
    const li = G.subMaxLines - 1;
    let last = lines[li];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > G.subW) last = last.slice(0, -1);
    lines[li] = `${last}…`;
  }
  kit.wrapCache.set(key, lines);
  return lines;
}

function vidDrawSubtitle(ctx, kit, idx, lt, beat) {
  const { spec, M, G, scenes, ed } = kit;
  const pal = { ...kit.pal, ...vidDeskPal(kit.pal) };
  const isEn = M.isEn;
  const scene = scenes[idx];
  const segs = kit.subs[idx];
  let seg = segs[0];
  for (const s of segs) if (lt >= s.at) seg = s;
  const cardId = seg.card || scene.cards[0];
  const hd = getViewHeader(M, cardId);
  const kickerLine =
    spec.id === "receipt"
      ? `${hd.noText} · ${vidSceneLabel(scene, isEn)}`
      : hd.summaryKicker;
  const isLast = idx === scenes.length - 1;
  const outroDur = Math.min(1.65, scene.dur * 0.34);
  // The caption and the closing tag occupy the same area. Fade in two
  // consecutive halves of the existing transition to avoid painting both.
  const transition = isLast ? vidClamp((lt - (scene.dur - outroDur)) / 0.42) : 0;
  const captionAlpha = 1 - vidClamp(transition * 2);
  const outro = vidClamp(transition * 2 - 1);
  const center = G.subAlign === "center";
  const segLt = Math.max(0, lt - seg.at);
  const kickEnter = vidEaseOut(segLt / 0.28);
  const tickW = 72 * kickEnter;
  const tickX = center ? G.subX - tickW / 2 : G.subX;

  ctx.save();
  ctx.globalAlpha = captionAlpha * kickEnter;
  text(ctx, kickerLine, G.subX, G.kickerY + (1 - kickEnter) * 12, {
    size: 24,
    weight: spec.ui?.labelWeight || 700,
    family: spec.fonts.meta,
    italic: !!spec.ui?.metaItalic,
    color: spec.id === "ink" ? pal.accent2 : pal.accent,
    align: G.subAlign,
    spacing: spec.id === "ink" ? 1 : 3,
    maxW: G.subW,
  });
  ctx.fillStyle = pal.accent;
  ctx.fillRect(tickX, G.tickY, tickW, 3);

  const lines = vidWrap(ctx, kit, seg.text);
  const lh = isEn ? G.subLhEn : G.subLhZh;
  const fs = isEn ? G.subSizeEn : G.subSizeZh;
  const minTop = G.tickY + fs + 28;
  const top = center
    ? Math.max(minTop, Math.round((G.subCenterY || (isEn ? G.subTopEn : G.subTopZh)) - ((lines.length - 1) * lh) / 2 + fs * 0.35))
    : isEn ? G.subTopEn : G.subTopZh;
  if (isEn) {
    const enFam = vidSubFontEn(spec);
    const lineWords = lines.map((l) => l.trim().split(/\s+/).filter(Boolean));
    const totalWords = Math.max(1, lineWords.reduce((s, ws) => s + ws.length, 0));
    const speed = Math.max(0.55, Math.min(1.55, totalWords * 0.095)) * ed.paceScale;
    const prog = vidClamp((segLt - 0.12) / speed) * totalWords;
    const shownFull = Math.floor(prog);
    const partialFrac = prog - shownFull;
    let cursor = 0;
    setFont(ctx, 700, G.subSizeEn, enFam, spec.subItalic);
    ctx.textAlign = "left";
    lineWords.forEach((ws, li) => {
      const fullLine = ws.join(" ");
      const fullW = ctx.measureText(fullLine).width;
      let x = center ? G.subX - fullW / 2 : G.subX;
      const y = top + li * lh;
      for (let wi = 0; wi < ws.length; wi++) {
        const wStr = ws[wi];
        const wIdx = cursor++;
        if (wIdx > shownFull) break;
        const isPopping = wIdx === shownFull && prog < totalWords;
        const popE = isPopping ? vidEaseOut(partialFrac / 0.85) : 1;
        ctx.save();
        ctx.globalAlpha = captionAlpha * (isPopping ? Math.max(0.25, popE) : 1);
        ctx.fillStyle = pal.ink;
        ctx.fillText(wStr, x, y + (isPopping ? (1 - popE) * 8 : 0));
        ctx.restore();
        x += ctx.measureText(`${wStr} `).width;
      }
    });
  } else {
    const total = Math.max(1, lines.reduce((s, l) => s + Array.from(l).length, 0));
    const speed = Math.max(0.62, Math.min(1.55, total / 21)) * ed.paceScale;
    let shown = Math.floor(total * vidClamp((segLt - 0.14) / speed));
    lines.forEach((l, i) => {
      const chars = Array.from(l);
      const part = chars.slice(0, Math.max(0, Math.min(chars.length, shown))).join("");
      shown -= chars.length;
      if (!part) return;
      setFont(ctx, 600, G.subSizeZh, spec.fonts.quote);
      const full = ctx.measureText(l).width;
      ctx.fillStyle = pal.ink;
      ctx.textAlign = "left";
      ctx.fillText(part, center ? G.subX - full / 2 : G.subX, top + i * lh);
    });
  }
  ctx.restore();

  // Joyful Outro with Silicon Buddy mascot popping in on the beat!
  if (outro > 0) {
    const [ruleY, tagY, subY] = G.outroY;
    const calm = Boolean(getThemeHooks(spec.id)?.videoCalmMotion);
    const oSpring = calm ? vidEaseOut(outro) : vidEaseBack(outro);
    const mBeat = calm ? 0 : beat.beatPulse;
    ctx.save();
    ctx.globalAlpha = outro;
    const hasMascot = Boolean(M.sbti && M.sbti.code);
    const tagStr = isEn ? (spec.ui?.videoTagEn || "#SiliconBuddy") : "#我的硅基搭子总结";
    const subStr = isEn ? "Silicon Buddy" : "#SiliconBuddy";
    const tagShiftX = hasMascot && center ? 46 : 0;
    ctx.fillStyle = pal.accent;
    ctx.fillRect(center ? G.subX + tagShiftX - 56 * oSpring : G.subX, ruleY, 112 * oSpring, 3);
    if (isEn) {
      text(ctx, tagStr, G.subX + tagShiftX, tagY, {
        size: 54,
        weight: 900,
        family: spec.fonts.display,
        italic: !!spec.ui?.metaItalic,
        color: pal.ink,
        align: G.subAlign,
        spacing: 0.5,
      });
      text(ctx, subStr, G.subX + tagShiftX, subY, { size: 26, weight: 700, family: MONO, color: pal.inkSec, align: G.subAlign, spacing: 1.5 });
    } else {
      text(ctx, tagStr, G.subX + tagShiftX, tagY, { size: 52, weight: 900, family: spec.fonts.display, color: pal.ink, align: G.subAlign, spacing: 2 });
      text(ctx, subStr, G.subX + tagShiftX, subY, { size: 26, weight: 600, family: spec.fonts.meta, color: pal.inkSec, align: G.subAlign, spacing: 1 });
    }
    if (hasMascot) {
      const mSz = 104;
      const tagW = measure(ctx, tagStr, isEn ? 54 : 52, 900, spec.fonts.display, isEn ? 0.5 : 2);
      const mx = center ? G.subX + tagShiftX - tagW / 2 - mSz - 14 : G.subX + Math.min(tagW + 24, G.subW - mSz);
      const my = tagY - 72;
      sbtiDrawMascot(ctx, M.sbti.code, mx, my, mSz, spec.id, {
        sticker: true,
        tilt: calm ? -3 + Math.sin(lt * 2.2) * 2.5 : -6 + Math.sin(lt * 5.2) * 5 + mBeat * 5,
        blink: beat.blink,
        scaleX: oSpring * (1 + mBeat * 0.05),
        scaleY: oSpring * (1 - mBeat * 0.04),
        bobY: -mBeat * 7,
      });
    }
    ctx.restore();
  }
}

function vidDrawSbtiToast(ctx, kit, dt) {
  if (dt <= 0 || dt >= 1.85) return;
  const { pal, spec, M, G } = kit;
  const sb = M.sbti;
  if (!sb || !sb.code) return;
  const calm = Boolean(getThemeHooks(spec.id)?.videoCalmMotion);
  const enter = calm ? vidEaseOut(dt / 0.28) : vidEaseBack(dt / 0.28);
  const fadeOut = dt > 1.48 ? 1 - vidClamp((dt - 1.48) / 0.36) : 1;
  const label = M.isEn
    ? `SBTI · ${sb.code} · ${sb.title.toUpperCase()}`
    : `SBTI 鉴定 · ${sb.code} · ${sb.title}`;

  const fs = G.toastFs || 20;
  const tw = measure(ctx, label, fs, 900, MONO, 0.8);
  const pw = Math.min(G.toastMaxW, tw + 48);
  const ph = G.toastH || 42;
  const px = G.toastCx - pw / 2;
  const py = G.toastY + (1 - enter) * (calm ? -12 : -22);
  const rad = spec.ui?.videoToastR != null ? spec.ui.videoToastR : spec.id === "ink" ? 6 : ph / 2;

  ctx.save();
  ctx.globalAlpha = vidClamp(dt / 0.1) * fadeOut;
  ctx.fillStyle = pal.paperSub;
  rrect(ctx, px, py, pw, ph, rad);
  ctx.fill();
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 2.5;
  rrect(ctx, px + 1.25, py + 1.25, pw - 2.5, ph - 2.5, Math.max(0, rad - 1.25));
  ctx.stroke();
  text(ctx, label, px + pw / 2, py + ph / 2 + fs * 0.35, {
    size: fs,
    weight: 900,
    family: MONO,
    color: pal.accent,
    align: "center",
    spacing: 0.8,
    maxW: pw - 40,
  });
  ctx.restore();
}

function vidDrawFrame(ctx, kit, t) {
  const { G, scenes, ed, grid, spec } = kit;
  const { idx, lt } = vidLocate(scenes, t);
  const scene = scenes[idx];
  const beat = vidBeatClock(t, grid, ed);
  const hooks = getThemeHooks(spec.id);
  const calm = Boolean(hooks?.videoCalmMotion);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.textBaseline = "alphabetic";
  ctx.drawImage(kit.bg, 0, 0);
  vidDrawAtmosphere(ctx, kit, t, beat);

  const xf = ed.xfade;
  // Beat-synced transition from previous scene
  if (idx > 0 && lt < xf) {
    const e = vidEaseOutExpo(lt / xf);
    const prev = scenes[idx - 1];
    for (const d of vidSceneDraws(prev, prev.dur, ed, beat, spec.id)) {
      const exitAnim = {
        lt: d.cardLt,
        dur: prev.dur,
        beatPulse: calm ? 0 : beat.beatPulse * 0.4,
        blink: 0,
        energy: ed.energy,
        paceScale: ed.paceScale,
        springStiff: ed.springStiff,
        springDamp: ed.springDamp,
      };
      const exitDraw = hooks?.videoExitDraw
        ? hooks.videoExitDraw(d, e, ed)
        : {
            ...d,
            alpha: d.alpha * (1 - e),
            scale: d.scale * (ed.id === "cinema" ? 1 - 0.04 * e : 1 + 0.1 * e),
            dy: d.dy - (ed.id === "cinema" ? 18 : 28) * e,
          };
      vidDrawCardMotion(ctx, G, kit.motions[d.cardId], kit.layers[d.cardId], exitDraw, exitAnim, hooks);
    }
    if (ed.id !== "cinema" && !hooks?.drawVideoTransition) {
      ctx.save();
      ctx.globalAlpha = (ed.id === "snappy" ? 0.34 : 0.24) * (1 - e);
      ctx.strokeStyle = kit.pal.accent;
      ctx.lineWidth = ed.id === "snappy" ? 5 : 4;
      ctx.strokeRect(26, 26, G.W - 52, G.H - 52);
      ctx.restore();
    }
  }

  for (const d of vidSceneDraws(scene, lt, ed, beat, spec.id)) {
    const cardAnim = {
      lt: d.cardLt,
      dur: scene.cards.length >= 2 ? scene.dur * 0.5 : scene.dur,
      beatPulse: calm ? 0 : beat.beatPulse,
      blink: beat.blink,
      energy: ed.energy,
      paceScale: ed.paceScale,
      springStiff: ed.springStiff,
      springDamp: ed.springDamp,
    };
    vidDrawCardMotion(ctx, G, kit.motions[d.cardId], kit.layers[d.cardId], d, cardAnim, hooks);
  }

  vidDrawChrome(ctx, kit, idx, lt, t, beat);
  if (idx > 0 && hooks?.drawVideoTransition) {
    hooks.drawVideoTransition(ctx, kit, idx, lt, xf);
  }
  if (scene.sbtiToast && lt > scene.dur * 0.5) {
    vidDrawSbtiToast(ctx, kit, lt - scene.dur * 0.5);
  } else if (scene.sbtiSingle && lt > 0.28) {
    vidDrawSbtiToast(ctx, kit, lt - 0.28);
  }
  vidDrawSubtitle(ctx, kit, idx, lt, beat);
  if (idx === scenes.length - 1 && hooks?.drawVideoOutro) {
    const q = vidClamp((lt - (scene.dur - 1.4)) / 1.2);
    if (q > 0) hooks.drawVideoOutro(ctx, kit, q, t);
  }
  return idx;
}

function vidCoverCaption(p, maxChars) {
  const raw = String(p?.subtitle || p?.title || "").trim();
  if (raw) {
    const chars = Array.from(raw);
    return chars.length > maxChars ? `${chars.slice(0, maxChars - 1).join("").trimEnd()}…` : raw;
  }
  return firstSentenceOf(p?.roast, maxChars);
}

export function vidCardSubtitle(cardId, M) {
  const p = M.persona;
  if (/^letter\d*$/.test(cardId) && (M.letter?.independent || M.letter?.localNote || Number(cardId.slice(6)) > 2)) return M[cardId].title;
  const isYearPeriod = !M.period?.mode || M.period.mode === "year";
  if (M.isEn) {
    switch (cardId) {
      case "cover": return vidCoverCaption(p, 96);
      case "bento": return M.bento.caption || `${M.receipt.heroNum} tokens · ${M.bento.ticker}`;
      case "receipt": return M.receipt.caption || `${M.receipt.heroNum} tokens used · ${M.receipt.badge}`;
      case "stack": return M.stack.caption || `${M.arena.count} ${M.hasPa ? "agents" : "local agents"} · #1 ${M.models.lead?.model || M.arena.lead}`;
      case "arena": return M.arena.caption || `${M.arena.count} ${M.hasPa ? "agents" : "local agents"} used · #1 ${M.arena.lead}`;
      case "models": return M.models.caption || (M.models.lead ? `#1 Model: ${M.models.lead.model}` : "Top Models");
      case "videoDuo": {
        const topA = M.arena.rows[0];
        const topM = M.models.lead;
        if (topA && topM) return `${topA.name} across ${topA.days} days · #1 model ${topM.model} (${topM.sharePct}%)`;
        return M.arena.caption || `${M.arena.count} ${M.hasPa ? "agents" : "local agents"} used`;
      }
      case "skills": return M.skills.caption || `${M.skills.used} local skills & tools used`;
      case "projects": return M.projects.caption || `${M.projects.totalProjects} repos touched · ${M.projects.oneShot} 1-turn chats`;
      case "toolkit": return M.toolkit.caption || M.toolkit.bannerLead;
      case "eval": return M.eval.items[0] ? `${M.eval.items[0].label} ${M.eval.items[0].value} · ${M.eval.sampleText}` : M.eval.sampleText;
      case "milestones": return M.milestones.caption || `${M.milestones.label} · ${M.milestones.time}`;
      case "sbti": return M.sbti ? `SBTI ${M.sbti.code} (${M.sbti.title}) · ${firstSentenceOf(M.sbti.roast, 72)}` : "";
      case "letter": return isYearPeriod ? `Year-end note from ${M.letter.harnessName}` : `Closing note from ${M.letter.harnessName}`;
      case "letter2": return isYearPeriod ? `Year-end note from ${M.letter.harnessName} (cont.)` : `Closing note from ${M.letter.harnessName} (cont.)`;
      default: return p.title;
    }
  }
  switch (cardId) {
    case "cover": return vidCoverCaption(p, 44);
    case "bento": return M.bento.caption || `${M.receipt.heroNum} 词元 · ${M.bento.ticker}`;
    case "receipt": return M.receipt.caption || `消耗 ${M.receipt.heroNum} 词元，${M.receipt.badge}`;
    case "stack": return M.stack.caption || `${M.arena.count} 款搭子 · 主力 ${M.models.lead?.model || M.arena.lead}`;
    case "arena": return M.arena.caption || `${M.arena.count} 款${M.hasPa ? "工具（含 PA）" : "本机工具"}在岗，主力 ${M.arena.lead}`;
    case "models": return M.models.caption || (M.models.lead ? `主力模型：${M.models.lead.model}` : M.models.title);
    case "videoDuo": {
      const topA = M.arena.rows[0];
      const topM = M.models.lead;
      if (topA && topM) return `在 ${topA.days} 天里用过 ${topA.name}，主力模型 ${topM.model}（${topM.sharePct}%）`;
      return M.arena.caption || `${M.arena.count} 款${M.hasPa ? "工具（含 PA）" : "本机工具"}在岗`;
    }
    case "skills": return M.skills.caption || `本机启用技能与工具 ${M.skills.used} 个`;
    case "projects": return M.projects.caption || `触及 ${M.projects.totalProjects} 个项目，${M.projects.oneShot} 次单轮短对话`;
    case "toolkit": return M.toolkit.caption || M.toolkit.bannerLead;
    case "eval": return M.eval.items[0] ? `${M.eval.items[0].label} ${M.eval.items[0].value} · ${M.eval.items[1]?.label || ""} ${M.eval.items[1]?.value || ""}` : M.eval.sampleText;
    case "milestones": return M.milestones.caption || `${M.milestones.label} ${M.milestones.time}`;
    case "sbti": return M.sbti ? `SBTI ${M.sbti.code} ${M.sbti.title} · ${firstSentenceOf(M.sbti.roast, 36)}` : "";
    case "letter": return isYearPeriod ? `来自头号主力 ${M.letter.harnessName} 的年度回信` : `来自头号主力 ${M.letter.harnessName} 的阶段回信`;
    case "letter2": return isYearPeriod ? `来自头号主力 ${M.letter.harnessName} 的年度回信 · 续` : `来自头号主力 ${M.letter.harnessName} 的阶段回信 · 续`;
    default: return p.title;
  }
}

function vidSubtitles(M, scenes) {
  return scenes.map((sc) => {
    if (sc.cards.length >= 2) {
      return [
        { at: 0, card: sc.cards[0], text: vidCardSubtitle(sc.cards[0], M) },
        { at: sc.dur * 0.5, card: sc.cards[1], text: vidCardSubtitle(sc.cards[1], M) },
      ];
    }
    return [{ at: 0, card: sc.cards[0], text: vidCardSubtitle(sc.cards[0], M) }];
  });
}

/* ---------------- Studio CC-BY Audio Engine + Auto Beat Detector + Foley ---------------- */

function vidCreateAudio(withSound, { liveMonitor = false } = {}) {
  if (!withSound) return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    const ac = new AC();
    const dest = ac.createMediaStreamDestination();
    const master = ac.createGain();
    master.gain.value = 0.9;

    const comp = ac.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-12, ac.currentTime);
    comp.knee.setValueAtTime(16, ac.currentTime);
    comp.ratio.setValueAtTime(4.0, ac.currentTime);
    comp.attack.setValueAtTime(0.005, ac.currentTime);
    comp.release.setValueAtTime(0.18, ac.currentTime);

    master.connect(comp);
    comp.connect(dest);

    const monitor = ac.createGain();
    monitor.gain.value = liveMonitor ? 0.78 : 0;
    comp.connect(monitor);
    monitor.connect(ac.destination);

    const len = Math.floor(ac.sampleRate * 0.75);
    const noise = ac.createBuffer(1, len, ac.sampleRate);
    const ch = noise.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    return { ac, dest, master, comp, noise };
  } catch {
    return null;
  }
}

/** Fast pure-JS beat-grid detector for user-uploaded custom audio files (~20ms on decoded AudioBuffer). */
function vidDetectAudioGrid(audioBuffer) {
  try {
    if (!audioBuffer || !audioBuffer.duration || audioBuffer.duration < 4) return null;
    const sr = audioBuffer.sampleRate;
    const ch0 = audioBuffer.getChannelData(0);
    const maxSec = Math.min(42, audioBuffer.duration);
    const hop = Math.max(256, Math.round(sr / 86)); // ~86 fps envelope
    const totalFrames = Math.floor((maxSec * sr) / hop);
    if (totalFrames < 180) return null;

    const alpha = (2 * Math.PI * 170) / sr;
    let lp = 0;
    const env = new Float32Array(totalFrames);
    const low = new Float32Array(totalFrames);
    for (let f = 0; f < totalFrames; f++) {
      const start = f * hop;
      let sf = 0;
      let sl = 0;
      for (let j = 0; j < hop; j++) {
        const x = ch0[start + j] || 0;
        lp += alpha * (x - lp);
        sf += x * x;
        sl += lp * lp;
      }
      env[f] = Math.sqrt(sf / hop);
      low[f] = Math.sqrt(sl / hop);
    }
    const onset = new Float32Array(totalFrames);
    for (let k = 1; k < totalFrames; k++) {
      const df = Math.max(0, Math.log1p(env[k] * 40) - Math.log1p(env[k - 1] * 40));
      const dl = Math.max(0, Math.log1p(low[k] * 60) - Math.log1p(low[k - 1] * 60));
      onset[k] = df + 1.5 * dl;
    }

    const fps = sr / hop;
    let bestBpm = 96;
    let bestScore = -1e9;
    for (let bpm = 76; bpm <= 134; bpm += 1) {
      const period = (60 / bpm) * fps;
      let sc = 0;
      for (const [m, w] of [[1, 1.0], [2, 0.7], [4, 0.45]]) {
        const lag = Math.round(period * m);
        if (lag >= totalFrames) continue;
        let acc = 0;
        for (let i = lag; i < totalFrames; i++) acc += onset[i] * onset[i - lag];
        sc += (w * acc) / (totalFrames - lag);
      }
      if (bpm >= 82 && bpm <= 122) sc *= 1.08;
      if (sc > bestScore) {
        bestScore = sc;
        bestBpm = bpm;
      }
    }
    const beatSec = 60 / bestBpm;
    let bestPhase = 0;
    let bestPhaseSc = -1e9;
    for (let step = 0; step < 24; step++) {
      const ph = (step / 24) * beatSec;
      let sc = 0;
      let cnt = 0;
      for (let t = ph; t < maxSec - 0.5; t += beatSec) {
        const idx = Math.round(t * fps);
        if (idx >= 0 && idx < totalFrames) {
          sc += onset[idx];
          cnt += 1;
        }
      }
      if (cnt && sc / cnt > bestPhaseSc) {
        bestPhaseSc = sc / cnt;
        bestPhase = ph;
      }
    }
    return { bpm: bestBpm, beatSec, barSec: beatSec * 4, phaseSec: +bestPhase.toFixed(3), dropBar: 2 };
  } catch {
    return null;
  }
}

const vidRawAudioCache = new Map();

async function vidLoadEntryArrayBuffer(entry) {
  if (!entry) return null;
  if (entry.b64) return VID_AUDIO_DECODE_B64(entry.b64);
  if (entry.url && typeof fetch === "function") {
    const key = entry.id || entry.url;
    let pending = vidRawAudioCache.get(key);
    if (!pending) {
      pending = fetch(entry.url)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .catch(() => null);
      vidRawAudioCache.set(key, pending);
    }
    const buf = await pending;
    if (!buf) {
      vidRawAudioCache.delete(key);
      return null;
    }
    return buf.slice(0);
  }
  return null;
}

async function vidDecodeStudioBuffer(ac, trackId, customArrayBuffer = null) {
  if (!ac) return { buffer: null, grid: vidTrackGrid(trackId) };
  if (trackId === "custom" && customArrayBuffer) {
    try {
      const buf = await ac.decodeAudioData(customArrayBuffer.slice(0));
      const detected = vidDetectAudioGrid(buf) || vidTrackGrid("lofi");
      return { buffer: buf, grid: detected };
    } catch {
      return { buffer: null, grid: vidTrackGrid("lofi") };
    }
  }
  const entry = VID_AUDIO_BANK[trackId] || VID_AUDIO_BANK.lofi || Object.values(VID_AUDIO_BANK)[0];
  if (entry && (entry.b64 || entry.url)) {
    try {
      const rawBuf = await vidLoadEntryArrayBuffer(entry);
      if (rawBuf) {
        const decoded = await ac.decodeAudioData(rawBuf);
        return { buffer: decoded, grid: vidTrackGrid(entry.id) };
      }
    } catch {
      /* gracefully fall back to Web Audio synth below */
    }
  }
  return { buffer: null, grid: vidTrackGrid(trackId) };
}

/**
 * Decodes the active video music track (built-in or uploaded local audio) for instant
 * live canvas + Web Audio preview inside the video studio modal.
 */
export async function decodeVideoAudioForPreview(ac, musicStyle = "auto", theme = "receipt", customArrayBuffer = null) {
  const resolved = resolveVideoMusicTrack(musicStyle, theme);
  if (!ac) {
    const fallbackId = resolved === "custom" ? resolveVideoMusicTrack("auto", theme) : resolved;
    return { buffer: null, grid: vidTrackGrid(fallbackId), trackId: fallbackId, fallbackUsed: resolved === "custom" };
  }
  const dec = await vidDecodeStudioBuffer(ac, resolved, customArrayBuffer);
  if (resolved === "custom" && !dec.buffer) {
    const fallbackId = resolveVideoMusicTrack("auto", theme);
    const fb = await vidDecodeStudioBuffer(ac, fallbackId, null);
    return { buffer: fb.buffer, grid: fb.grid, trackId: fallbackId, fallbackUsed: true };
  }
  return { buffer: dec.buffer, grid: dec.grid, trackId: resolved, fallbackUsed: false };
}

function vidEnv(A, t, peak, attack, release, destNode = null) {
  const g = A.ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + Math.max(0.002, attack));
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.002, attack) + Math.max(0.01, release));
  g.connect(destNode || A.master);
  return g;
}

function vidSfxPaper(A, t, peak = 0.065) {
  const src = A.ac.createBufferSource();
  src.buffer = A.noise;
  const bp = A.ac.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.value = 1.1;
  bp.frequency.setValueAtTime(1700, t);
  bp.frequency.exponentialRampToValueAtTime(3800, t + 0.14);
  src.connect(bp);
  bp.connect(vidEnv(A, t, peak, 0.015, 0.16));
  src.start(t);
  src.stop(t + 0.22);
}

function vidSfxStamp(A, t, peak = 0.085) {
  const o = A.ac.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(145, t);
  o.frequency.exponentialRampToValueAtTime(48, t + 0.08);
  o.connect(vidEnv(A, t, peak, 0.003, 0.095));
  o.start(t);
  o.stop(t + 0.12);
}

function vidSfxTick(A, t, freq = 2050, peak = 0.022) {
  const o = A.ac.createOscillator();
  o.type = "triangle";
  o.frequency.setValueAtTime(freq, t);
  o.connect(vidEnv(A, t, peak, 0.002, 0.03));
  o.start(t);
  o.stop(t + 0.045);
}

function vidSfxChime(A, t, peak = 0.032) {
  [880, 1318.5, 1760].forEach((f, i) => {
    const o = A.ac.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(f, t + i * 0.06);
    o.connect(vidEnv(A, t + i * 0.06, peak, 0.008, 0.85));
    o.start(t + i * 0.06);
    o.stop(t + i * 0.06 + 0.95);
  });
}

function vidScheduleAudioBuffer(A, t0, audioBuffer, totalSec, { startOffset = 0, gainLevel = 0.82 } = {}) {
  if (!audioBuffer || !audioBuffer.duration) return;
  const src = A.ac.createBufferSource();
  src.buffer = audioBuffer;
  const avail = Math.max(0.5, audioBuffer.duration - startOffset);
  if (avail < totalSec + 0.25) {
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = audioBuffer.duration;
  }
  const gain = A.ac.createGain();
  const fadeIn = Math.min(0.14, totalSec * 0.05);
  const fadeOut = Math.min(1.5, totalSec * 0.18);
  const fadeOutStart = Math.max(fadeIn + 0.1, totalSec - fadeOut);
  gain.gain.setValueAtTime(0.001, t0);
  gain.gain.linearRampToValueAtTime(gainLevel, t0 + fadeIn);
  gain.gain.setValueAtTime(gainLevel, t0 + fadeOutStart);
  gain.gain.linearRampToValueAtTime(0.001, t0 + totalSec + 0.18);
  src.connect(gain);
  gain.connect(A.master);
  src.start(t0, startOffset);
  src.stop(t0 + totalSec + 0.24);
}

/** Graceful minimal Web Audio fallback ONLY if MP3 decoding is unavailable in the host runtime. */
function vidScheduleFallbackPulse(A, t0, totalSec, bpm = 92) {
  const beat = 60 / bpm;
  const steps = Math.floor((totalSec - 0.1) / beat);
  for (let i = 0; i < steps; i++) {
    const bt = t0 + i * beat;
    const o = A.ac.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(i % 4 === 0 ? 115 : 95, bt);
    o.frequency.exponentialRampToValueAtTime(42, bt + 0.12);
    o.connect(vidEnv(A, bt, i % 4 === 0 ? 0.14 : 0.09, 0.003, 0.14));
    o.start(bt);
    o.stop(bt + 0.18);
  }
}

function vidScheduleSoundtrack(A, t0, scenes, totalSec, { audioBuffer = null, grid = null } = {}) {
  // 1) Master studio music (or custom user upload) locked to AudioContext clock `t0`
  if (audioBuffer) {
    vidScheduleAudioBuffer(A, t0, audioBuffer, totalSec, { startOffset: 0, gainLevel: 0.84 });
    return;
  }

  // 2) Fallback pulse + UI foley ONLY when decoded studio audio is unavailable
  vidScheduleFallbackPulse(A, t0, totalSec, grid?.bpm || 92);
  const foley = 0.9;
  let at = 0;
  scenes.forEach((s, i) => {
    const base = t0 + at;
    if (i > 0) vidSfxPaper(A, base + 0.01, 0.055 * foley);
    if (s.key === "cover") vidSfxStamp(A, base + 0.42, 0.08 * foley);
    if (s.key === "sbti" || s.sbtiSingle) vidSfxChime(A, base + 0.14, 0.032 * foley);
    if (s.fx === "print") {
      for (let k = 0; k < 6; k++) vidSfxTick(A, base + 0.62 + k * 0.1, k % 2 ? 2250 : 1880, 0.02 * foley);
    }
    if (s.fx === "duo") {
      vidSfxPaper(A, base + s.dur * 0.5, 0.055 * foley);
    }
    if (s.fx === "letter") {
      vidSfxStamp(A, base + 0.32, 0.065 * foley);
      vidSfxChime(A, base + Math.max(0.6, s.dur - 1.5), 0.028 * foley);
    }
    at += s.dur;
  });
}

/* --- Live 5-second music audition controller (plays real studio CC-BY drop!) --- */

let vidPreviewCtx = null;
let vidPreviewTimer = 0;

export function stopVideoMusicPreview() {
  if (vidPreviewTimer) {
    clearTimeout(vidPreviewTimer);
    vidPreviewTimer = 0;
  }
  if (vidPreviewCtx) {
    const old = vidPreviewCtx;
    vidPreviewCtx = null;
    old.ac.close().catch(() => {});
  }
}

export async function previewVideoMusic({ musicStyle = "auto", theme = "receipt", customArrayBuffer = null, durationSec = 5.6, onEnd = () => {} } = {}) {
  stopVideoMusicPreview();
  const A = vidCreateAudio(true, { liveMonitor: true });
  if (!A) {
    onEnd();
    return false;
  }
  vidPreviewCtx = A;
  if (A.ac.state === "suspended") {
    try { await A.ac.resume(); } catch { /* ignore */ }
  }
  const trackId = resolveVideoMusicTrack(musicStyle, theme);
  const { buffer, grid } = await vidDecodeStudioBuffer(A.ac, trackId, customArrayBuffer);
  if (vidPreviewCtx !== A) return false;
  // Jump right to ~1 beat before the drum drop on audition so users hear the real groove immediately!
  const dropPreviewOffset =
    trackId !== "custom" && buffer && grid?.dropBar
      ? Math.max(0, Math.min(buffer.duration - durationSec - 0.2, grid.dropBar * grid.barSec - grid.beatSec))
      : 0;
  if (buffer) {
    vidScheduleAudioBuffer(A, A.ac.currentTime + 0.03, buffer, durationSec, { startOffset: dropPreviewOffset, gainLevel: 0.85 });
  } else {
    vidScheduleFallbackPulse(A, A.ac.currentTime + 0.03, durationSec, grid?.bpm || 92);
  }
  vidPreviewTimer = setTimeout(() => {
    stopVideoMusicPreview();
    onEnd();
  }, Math.round((durationSec + 0.25) * 1000));
  return true;
}

/* ---------------- recording ---------------- */

export function isVideoExportSupported() {
  try {
    return (
      typeof window !== "undefined" &&
      typeof window.MediaRecorder !== "undefined" &&
      typeof HTMLCanvasElement !== "undefined" &&
      typeof HTMLCanvasElement.prototype.captureStream === "function"
    );
  } catch {
    return false;
  }
}

function vidPickMime(hasAudio, webmOnly) {
  const list = (hasAudio ? VID_MIME_AV : VID_MIME_V).filter((m) => !webmOnly || m.includes("webm"));
  for (const m of list) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      /* keep looking */
    }
  }
  return "";
}

async function vidRecord(canvas, ctx, kit, audio, audioPlan, onProgress, isCurrent, webmOnly = false) {
  const isEn = kit.M.isEn;
  const vStream = canvas.captureStream(VID_FPS);
  const tracks = [...vStream.getVideoTracks()];
  if (audio) tracks.push(...audio.dest.stream.getAudioTracks());
  const stream = new MediaStream(tracks);
  const mime = vidPickMime(!!audio, webmOnly);
  let rec;
  try {
    rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: VID_BITRATE, audioBitsPerSecond: 128_000 });
  } catch {
    rec = new MediaRecorder(stream);
  }
  const chunks = [];
  let failed = null;
  rec.ondataavailable = (e) => {
    if (e.data && e.data.size) chunks.push(e.data);
  };
  rec.onerror = (e) => {
    failed = (e && e.error) || new Error(isEn ? "Generation failed" : "生成出错");
  };
  const stopped = new Promise((res) => {
    rec.onstop = res;
  });
  if (audio && audio.ac.state === "suspended") {
    try {
      await audio.ac.resume();
    } catch {
      /* silent track is fine */
    }
  }
  rec.start(500);
  const t0 = performance.now();
  if (audio) vidScheduleSoundtrack(audio, audio.ac.currentTime + 0.03, kit.scenes, kit.totalSec, audioPlan);
  const total = kit.totalSec;
  let lastIdx = -1;
  await new Promise((resolve) => {
    const tick = () => {
      if (!isCurrent()) return resolve();
      const t = (performance.now() - t0) / 1000;
      let idx = lastIdx;
      try {
        idx = vidDrawFrame(ctx, kit, Math.min(t, total));
      } catch (err) {
        failed = err;
      }
      if (idx !== lastIdx && idx >= 0) {
        lastIdx = idx;
        const label = vidSceneLabel(kit.scenes[idx], isEn);
        onProgress({
          phase: "record",
          scene: idx + 1,
          total: kit.scenes.length,
          label,
          text: isEn ? `Generating Act ${idx + 1}/${kit.scenes.length}…` : `正在生成第 ${idx + 1}/${kit.scenes.length} 幕…`,
        });
      }
      if (failed || t >= total + 0.35) return resolve();
      if (document.hidden) setTimeout(tick, 1000 / VID_FPS);
      else requestAnimationFrame(tick);
    };
    tick();
  });
  if (rec.state !== "inactive") rec.stop();
  await stopped;
  vStream.getTracks().forEach((t) => t.stop());
  if (!isCurrent()) throw vidPrivacyChanged(isEn);
  const type = String(rec.mimeType || mime || "video/webm").split(";")[0] || "video/webm";
  const blob = new Blob(chunks, { type });
  if ((!blob.size || failed) && !webmOnly && type.includes("mp4") && vidPickMime(!!audio, true)) {
    onProgress({ phase: "retry", text: isEn ? "MP4 codec busy, retrying with WebM…" : "MP4 编码不顺，正在改用 WebM 重新生成…" });
    return vidRecord(canvas, ctx, kit, audio, audioPlan, onProgress, isCurrent, true);
  }
  if (failed || !blob.size) throw failed || new Error(isEn ? "Generated video stream was empty" : "生成的视频为空");
  return { blob, mime: type, ext: type.includes("mp4") ? "mp4" : "webm" };
}

/**
 * Prepares a deterministic video rendering kit (shared by MediaRecorder export & interactive previews).
 */
export async function prepareVideoKit(
  state,
  { aspect = "9x16", edition = DEFAULT_VIDEO_EDITION, trackId = "lofi", beatGrid = null, withSound = true } = {}
) {
  const G = VID_GEOMS[aspect] || VID_GEOMS["9x16"];
  const ed = vidGetEdition(edition);
  const spec = getSkinSpec(state.theme);
  const pal = spec.palette;
  const M = buildViewModel(state);
  const neededMascots = sbtiCollectCodes(M.sbti);
  await sbtiPreloadMascots(neededMascots.length ? neededMascots : null);
  const grid = vidTrackGrid(trackId, beatGrid);
  const scenes = vidBuildScenes(M.deck, { edition: ed.id, trackId, beatGrid: grid, theme: spec.id, letterPages: M.letterPages });
  const totalSec = scenes.reduce((s, sc) => s + sc.dur, 0);
  const kit = {
    G,
    ed,
    grid,
    pal,
    spec,
    M,
    scenes,
    totalSec,
    withSound,
    bg: vidBackdrop(pal, G),
    particles: vidBuildParticles(G, spec.id),
    motions: {},
    layers: {},
    subs: vidSubtitles(M, scenes),
    wrapCache: new Map(),
  };
  const ids = [...new Set(scenes.flatMap((s) => s.cards))];
  for (const id of ids) {
    kit.motions[id] = prepareCardMotion(id, state, G.cardScale, VID_LAYER_MARGIN, M);
    await vidYield();
  }
  return kit;
}

/** Draws a single deterministic frame at timestamp `t` (seconds) for previews or offline capture. */
export function renderVideoFrame(ctx, kit, t) {
  return vidDrawFrame(ctx, kit, t);
}

/**
 * Generates the story video in the requested aspect ("9x16" | "16x9") & edition ("kinetic" | "cinema" | "snappy")
 * and returns the Blob. Nothing is downloaded here — the caller shows a preview player and lets the user save.
 */
function vidPrivacyChanged(isEn) {
  return new Error(isEn ? "Privacy settings changed. Export again." : "隐私设置已更新，请重新导出。");
}

export async function exportStoryVideo(
  state,
  {
    withSound = true,
    aspect = "9x16",
    musicStyle = "auto",
    edition = DEFAULT_VIDEO_EDITION,
    customAudioArrayBuffer = null,
    onProgress = () => {},
    previewHost = null,
    isCurrent = () => true,
  } = {}
) {
  const isEn = state?.lang === "en";
  if (!isVideoExportSupported()) {
    throw new Error(isEn ? "Video generation is not supported in this browser (try Chrome or Safari)" : "当前浏览器不支持生成视频，建议用新版 Chrome 或 Safari");
  }
  stopVideoMusicPreview();
  const G = VID_GEOMS[aspect] || VID_GEOMS["9x16"];
  const audio = vidCreateAudio(withSound);
  const resolvedTrack = resolveVideoMusicTrack(musicStyle, state?.theme);

  onProgress({ phase: "audio", text: isEn ? "Preparing studio audio & beat grid…" : "正在载入配乐并校准节拍…" });
  let decodedBuffer = null;
  let beatGrid = vidTrackGrid(resolvedTrack === "custom" ? resolveVideoMusicTrack("auto", state?.theme) : resolvedTrack);
  let effectiveTrack = resolvedTrack;

  if (audio) {
    const dec = await vidDecodeStudioBuffer(audio.ac, resolvedTrack, customAudioArrayBuffer);
    decodedBuffer = dec.buffer;
    beatGrid = dec.grid;
    if (resolvedTrack === "custom" && !decodedBuffer) {
      effectiveTrack = resolveVideoMusicTrack("auto", state?.theme);
      const fb = await vidDecodeStudioBuffer(audio.ac, effectiveTrack, null);
      decodedBuffer = fb.buffer;
      beatGrid = fb.grid;
    }
  }
  const audioPlan = { audioBuffer: decodedBuffer, grid: beatGrid, trackId: effectiveTrack };

  const canvas = document.createElement("canvas");
  canvas.width = G.W;
  canvas.height = G.H;
  canvas.className = `vid-live vid-live-${G.id}`;
  if (previewHost && isCurrent()) previewHost.appendChild(canvas);
  else {
    canvas.style.cssText = "position:fixed;left:-9999px;top:0;width:16px;height:16px;opacity:0;pointer-events:none;";
    document.body.appendChild(canvas);
  }
  try {
    if (!isCurrent()) throw vidPrivacyChanged(isEn);
    onProgress({ phase: "prepare", text: isEn ? "Preparing live motion layers…" : "正在准备动效图层…" });
    await vidYield();
    const kit = await prepareVideoKit(state, { aspect: G.id, edition, trackId: effectiveTrack, beatGrid, withSound });
    if (!isCurrent()) throw vidPrivacyChanged(isEn);
    const ctx = canvas.getContext("2d");
    vidDrawFrame(ctx, kit, 0);
    const res = await vidRecord(canvas, ctx, kit, audio, audioPlan, onProgress, isCurrent);
    const slug = kit.M.period?.fileSlug || kit.M.year;
    const filename = `silicon-buddy-${slug}-${kit.spec.id}-${kit.ed.id}-${G.id}.${res.ext}`;
    return {
      blob: res.blob,
      filename,
      ext: res.ext,
      mime: res.mime,
      aspect: G.id,
      edition: kit.ed.id,
      bpm: kit.grid.bpm,
      width: G.W,
      height: G.H,
      sizeMB: res.blob.size / 1048576,
      seconds: kit.totalSec,
      sceneCount: kit.scenes.length,
      musicTrack: effectiveTrack,
    };
  } finally {
    canvas.remove();
    if (audio) audio.ac.close().catch(() => {});
  }
}

export function saveVideoBlob(blob, filename) {
  triggerBlobDownload(blob, filename);
}
