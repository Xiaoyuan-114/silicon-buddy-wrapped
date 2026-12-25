import {
  CARD_H,
  CARD_IDS,
  CARD_W,
  PALETTES,
  POSTMARK_WAVES,
  SKIN_IDS,
  SKIN_LABELS,
  TONE_KEYS,
  barcodeBars,
  buildShareSummaryText,
  buildVideoDescriptionText,
  buildViewModel,
  escHtml,
  firstSentenceOf,
  fmtHour,
  fmtPlural,
  getCardMeta,
  getCoverTitleMeta,
  getSealArcSpec,
  getSealWordSpec,
  getSkinDeck,
  getViewHeader,
  getSkinSpec,
  getThemeHooks,
  getToneLabel,
  getToneOptions,
  isLatinSeal,
  layoutStackedSegments,
  letterRuns,
  normalizeToneKey,
  redactBucketWidth,
  redactMosaicCells,
  renderCardToCanvas,
  renderLongReceiptCanvas,
  renderMomentsPosterCanvas,
  renderWideBentoCanvas,
  sealFontSize,
  triggerCanvasDownload,
} from "./export.js";
import { BRAND_LOGO_DATA_URI, DOCTOR_MASCOT_DATA_URI, iconSvg, resolveAgentIconId, resolveHarnessIconId } from "./icons.js";
import { sbtiCollectCodes, sbtiGlyphSvg, sbtiMascotSvg, sbtiPreloadMascots, sbtiRingChars } from "./sbti-mascots.js";
import "./themes-art.js";
import {
  VIDEO_MUSIC_TRACKS,
  decodeVideoAudioForPreview,
  exportStoryVideo,
  getVideoAudioBankSummary,
  getVideoChapters,
  getVideoMeta,
  getVideoMusicLabel,
  getVideoTrackInfo,
  isVideoExportSupported,
  prepareVideoKit,
  previewVideoMusic,
  renderVideoFrame,
  resolveVideoMusicTrack,
  saveVideoBlob,
  stopVideoMusicPreview,
} from "./video.js";
import {
  checkupWorstStatus,
  renderCheckupWorkbench,
} from "./checkup-preview.js";

const APP_SKIN_IDS = SKIN_IDS;
const APP_AUTHOR_URL = "https://github.com/lonelymoon87";
const APP_REPO_URL = "https://github.com/lonelymoon87/silicon-buddy-wrapped";
const APP_VERSION = "v0.4.1";
// The public example has its own fictional PA records. Keep real reports unchanged.
function appHasDemoPa() {
  return appState.summary?.isDemo === true && appState.paSummary?.isDemo === true;
}

const APP_TONE_SHORT = {
  zh: { fieldnotes: "搭子手记", telemetry: "年度实录", deadpan: "冷面吐槽" },
  en: { fieldnotes: "Field Notes", telemetry: "Activity Log", deadpan: "Deadpan" },
};

const APP_EVAL_RANK = { red: 0, yellow: 1, green: 2 };

function appBuildRewritePrompt(isEn, summary) {
  const periodZh = summary?.period?.labelZh || (summary?.year ? `${summary.year} 年度` : "当前周期");
  const periodEn = summary?.period?.labelEn || (summary?.year ? `${summary.year} WRAPPED` : "current");
  if (isEn) {
    return `Use silicon-buddy-wrapped to rewrite my "${periodEn}" report from the existing scan. Highlight different stats, keep every number and any approved letter unchanged, and save a new report. Preferred voice: [pick one: warmer / understated / sharper]`;
  }
  return `用硅基搭子总结（silicon-buddy-wrapped）跳过重新扫描，基于「${periodZh}」已有统计换一组数据切面与句式重写报告文案。保留已确认的回信原文、署名和日期，另存新报告。补充偏好（可直接发送或修改）：【更冷面犀利 / 更温和走心 / 偏极客克制】`;
}

const appState = {
  summary: null,
  narrative: null,
  localLabels: null,
  paSummary: null,
  paLocalLabels: null,
  checkup: null,
  includePa: false,
  activeIndex: 0,
  theme: "receipt", // 5 built-in art themes ("receipt" | "ink" | "acid" | "risograph" | "guofeng")
  lang: "zh", // "zh" | "en"
  tone: "fieldnotes", // "fieldnotes" | "telemetry" | "deadpan"
  showEval: false, // deck never includes eval; Lab Report opens in dedicated <dialog id="evalModal">
  recording: false,
  videoAspect: "9x16", // "9x16" | "16x9"
  videoMusic: "auto", // "auto" | "lofi" | "minimal" | ... | "custom"
  videoMusicPreviewing: false,
  customAudioName: "",
  customAudioBuffer: null,
  posterMode: "poster", // "poster" | "wide" | "receipt" | "current" | "sbti" | "all" | "inspect"
  posterInspectCardId: null,
  lastVideo: null,
  privacyRevision: 0,
  lastPosterCanvas: null,
  lastAllCardCanvases: [],
  posterBatchDownloading: false,
  toastTimer: 0,
  options: {
    privacyMode: null, // "personal" | "alias" | "redact"
    redactStyle: "mosaic", // clean mosaic mask for project names
    hideCost: false,
    hideLetter: false,
    hideSource: false,
    customOwner: "",
    customKeyword: "",
    customTitle: "",
  },
};

function appActiveViewState(extra = {}) {
  const usePa = appHasDemoPa() && appState.includePa;
  const summary = usePa ? appState.paSummary : appState.summary;
  const localLabels = usePa ? (appState.paLocalLabels || appState.localLabels) : appState.localLabels;
  const narrative = appState.narrative;
  return {
    ...appState,
    summary,
    narrative,
    localLabels,
    options: { ...appState.options },
    showEval: false,
    ...extra,
  };
}

function appDownloadCanvas(view, canvas, filename) {
  const revision = view.privacyRevision;
  triggerCanvasDownload(canvas, filename, () => revision === appState.privacyRevision);
}

function appGetDeck() {
  return appState.currentDeck || getSkinDeck(appState.theme, false);
}

/** DOM twin of drawRedactedSpan() — classic monochrome pixel-block mosaic adapting cleanly to all 5 skins. */
function appRedactChipHtml(seed, M, tag = "", opts = {}) {
  const w = opts.w || redactBucketWidth(seed, 96, 152);
  if (M.redactStyle === "bar") {
    return `<span class="redact-chip is-bar${opts.lg ? " is-lg" : ""}" style="width:${w}px" aria-label="Redacted"><span>${escHtml(tag || "REDACTED")}</span></span>`;
  }
  const h = opts.lg ? 24 : (opts.h || 16);
  const grid = redactMosaicCells(seed, w, h);
  const rects = grid.cells
    .map((c) => `<rect x="${c.x}" y="${c.y}" width="${c.s}" height="${c.s}" fill="currentColor" fill-opacity="${c.a}"/>`)
    .join("");
  return `<span class="redact-chip is-mosaic${opts.lg ? " is-lg" : ""}" style="width:${grid.width}px;height:${grid.height}px" aria-label="Redacted"><svg class="redact-mosaic-svg" viewBox="0 0 ${grid.width} ${grid.height}" width="${grid.width}" height="${grid.height}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg><span class="sr-only">REDACTED</span></span>`;
}

let appCountUpRaf = 0;

function appDetectDefaultLang(narrative) {
  if (narrative?.defaultLang === "zh" || narrative?.defaultLang === "en") {
    return narrative.defaultLang;
  }
  const nav = typeof navigator !== "undefined" ? String(navigator.language || "") : "zh";
  return nav.toLowerCase().startsWith("zh") ? "zh" : "en";
}

function appPrefersReducedMotion() {
  try {
    return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  } catch {
    return false;
  }
}

/* ---------------- Shared DOM fragments (aligned with export.js 540×720) ---------------- */

function appTrioHtml(items) {
  return `<div class="trio">${items
    .map(
      (it) => `<div class="trio-cell">
        <div class="trio-num" data-fitw><span data-countup>${escHtml(it.n)}</span>${it.u ? `<small>${escHtml(it.u)}</small>` : ""}</div>
        <div class="trio-lbl">${escHtml(it.l)}</div>
      </div>`
    )
    .join("")}</div>`;
}

function appSecTitleHtml(title, sub) {
  return `<div class="sec-title"><h2 class="title">${escHtml(title)}</h2>${sub ? `<p class="sub">${escHtml(sub)}</p>` : ""}</div>`;
}

function appBarcodeSvg(seed) {
  const { bars, total } = barcodeBars(seed);
  return `<svg class="rc-bars" viewBox="0 0 ${total} 10" preserveAspectRatio="none" aria-hidden="true">${bars
    .map((b) => `<rect x="${b.x}" y="0" width="${Math.max(0.6, b.w - 0.1)}" height="10"/>`)
    .join("")}</svg>`;
}

/** Cover Stamp — shares exact geometry with drawSeal() in export.js; art themes delegate via hooks.dom.renderSeal. */
function appSealSvg(word, lang = "zh", theme = "receipt", year = "") {
  const spec = getSkinSpec(theme);
  const hooks = getThemeHooks(theme);
  const aria = lang === "en" ? `Year keyword ${word}` : `年度关键词 ${word}`;

  if (hooks?.dom?.renderSeal) {
    return hooks.dom.renderSeal(word, lang, aria, year);
  }

  if (spec.sealStyle === "terminal") {
    return `<div class="seal seal-terminal" role="img" aria-label="${escHtml(aria)}">
      <span class="st-top">EXIT 0 // TTY0</span>
      <strong class="st-main">[ ${escHtml(word)} ]</strong>
      <span class="st-bot">rc=0 · clean</span>
    </div>`;
  }

  const arcSpec = getSealArcSpec(lang);
  const wordSpec = getSealWordSpec(word, lang);
  const label = arcSpec.chars
    .map(
      (c, i) =>
        `<text transform="rotate(${(arcSpec.start + i * arcSpec.step).toFixed(1)}) translate(0 ${arcSpec.y})" style="font-size:${arcSpec.size}px" class="seal-k">${escHtml(c)}</text>`
    )
    .join("");
  return `<svg class="seal" viewBox="-50 -50 100 100" role="img" aria-label="${escHtml(aria)}">
    <circle r="46.5" class="seal-ring" stroke-width="2.6"/>
    <circle r="41.5" class="seal-ring" stroke-width="1"/>
    ${label}
    <text y="${wordSpec.y}" style="font-size:${wordSpec.size}px;letter-spacing:${wordSpec.spacing}px" class="seal-w${wordSpec.isLatin ? " is-latin" : ""}">${escHtml(word)}</text>
    <text y="33" class="seal-star">★</text>
  </svg>`;
}

/** Square stamp — adapts across all registered skins identically to drawSquareSeal() in export.js. */
function appSquareSealSvg(lines, size, rotDeg, className = "sq-seal", theme = "receipt") {
  const hooks = getThemeHooks(theme);
  if (hooks?.dom?.renderSquareSeal) {
    return hooks.dom.renderSquareSeal(lines, size, rotDeg, className);
  }
  const spec = getSkinSpec(theme);
  const half = size / 2;
  const fs = sealFontSize(lines, size);
  const latin = isLatinSeal(lines);
  const n = lines.length;
  const effRot = spec.id === "ink" ? 0 : rotDeg;
  const texts = lines
    .map((l, i) => {
      const y = (i - (n - 1) / 2) * fs * 1.08 + fs * 0.36;
      return `<text y="${y.toFixed(1)}" font-size="${(spec.id === "ink" ? fs * 0.9 : fs).toFixed(1)}" class="sq-seal-t${latin ? " is-latin" : ""}">${escHtml(l)}</text>`;
    })
    .join("");
  if (spec.id === "ink") {
    return `<svg class="${className} is-ink" width="${size}" height="${size}" viewBox="${-half} ${-half} ${size} ${size}" aria-hidden="true">
      <rect x="${-half + 0.8}" y="${-half + 0.8}" width="${size - 1.6}" height="${size - 1.6}" rx="2" class="sq-ink-bg"/>
      ${texts}
    </svg>`;
  }
  return `<svg class="${className}" width="${size}" height="${size}" viewBox="${-half} ${-half} ${size} ${size}" style="transform:rotate(${effRot}deg)" aria-hidden="true">
    <rect x="${-half + 1}" y="${-half + 1}" width="${size - 2}" height="${size - 2}" rx="4" class="sq-seal-r" stroke-width="2"/>
    <rect x="${-half + 5}" y="${-half + 5}" width="${size - 10}" height="${size - 10}" rx="2.5" class="sq-seal-r" stroke-width="0.8"/>
    ${texts}
  </svg>`;
}

/** Postmark cancellation SVG — same geometry as drawPostmark() in export.js. */
function appPostmarkSvg(year, subText = "年终回信") {
  return `<svg class="lt-postmark" width="134" height="66" viewBox="-100 -33 134 66" aria-hidden="true">
    <g transform="rotate(-8)">
      <path d="${POSTMARK_WAVES}" class="pm-wave"/>
      <circle r="30" class="pm-ring" stroke-width="1.4"/>
      <circle r="25.5" class="pm-ring" stroke-width="0.7"/>
      <text y="-10" class="pm-star">★</text>
      <text y="6" class="pm-year">${escHtml(year)}</text>
      <text y="19" class="pm-sub">${escHtml(subText)}</text>
    </g>
  </svg>`;
}

function appSectionLabel(str) {
  return `<div class="label-rule"><span>${escHtml(str)}</span><i></i></div>`;
}

/** Per-skin decorative divider for SBTI Card 02 (DOM twin of drawSbtiSkinDivider). */
function appSbtiDividerHtml(theme) {
  const hooks = getThemeHooks(theme);
  if (hooks?.dom?.renderSbtiDivider) return hooks.dom.renderSbtiDivider();
  if (theme === "ink") {
    return `<div class="sbti-div is-ink" aria-hidden="true"></div>`;
  }
  const pts = ["M0 5"];
  for (let x = 0; x < 468; x += 12) pts.push(`L${x + 6} 1 L${x + 12} 5`);
  return `<svg class="sbti-div is-receipt" viewBox="0 0 472 7" preserveAspectRatio="none" aria-hidden="true"><path d="${pts.join(" ")}" fill="none" stroke="var(--m-L)" stroke-opacity=".34" stroke-width="1.1"/></svg>`;
}

/** Compact MBTI-style bipolar gauge with cute Buddy Face Knob (DOM twin of drawSbtiGauge). */
function appSbtiGaugeHtml(g, theme, { mini = false, isFallback = false } = {}) {
  const spec = getSkinSpec(theme);
  const hooks = getThemeHooks(theme);
  const tw = mini ? 186 : 424;
  const th = mini ? 16 : 20;
  const vbH = mini ? 22 : 26;
  const ty = 3;
  const cy = ty + th / 2;
  const mid = tw / 2;
  const rx = spec.ui?.sbtiTrackR != null ? spec.ui.sbtiTrackR : th / 2;
  const fillRx = spec.ui?.sbtiFillR != null ? spec.ui.sbtiFillR : (th - 6.4) / 2;
  const tickCount = mini ? 12 : 24;
  const tickPad = mini ? 9 : 12;
  const tickSpan = tw - tickPad * 2;
  const ticks = [];
  for (let i = 0; i <= tickCount; i++) {
    const xx = +(tickPad + (i * tickSpan) / tickCount).toFixed(1);
    const maj = mini ? i % 4 === 0 : i % 6 === 0;
    const h = maj ? (mini ? 6.5 : 8.5) : (mini ? 3.5 : 4.5);
    ticks.push(`<line x1="${xx}" y1="${(cy - h / 2).toFixed(1)}" x2="${xx}" y2="${(cy + h / 2).toFixed(1)}" class="sbti-g-tick"/>`);
  }
  const halfTravel = tw / 2 - (mini ? 10 : 14);
  const clamped = Math.max(-1, Math.min(1, Number(g.value || 0)));
  const kx = g.hasValue && !isFallback ? +(mid + clamped * halfTravel).toFixed(1) : mid;
  const fx0 = +Math.min(mid, kx).toFixed(1);
  const fw = +Math.max(5, Math.abs(kx - mid)).toFixed(1);
  const kr = mini ? 7.2 : 9.4;
  const gradId = `sbtiSkinG-${g.id || g.code}-${mini ? "m" : "c"}`;
  const gradDef = hooks?.dom?.sbtiGaugeGradDef ? hooks.dom.sbtiGaugeGradDef(gradId) : "";
  const fillAttr = gradDef ? `url(#${gradId})` : "var(--m-A)";
  const fillSvg =
    g.hasValue && !isFallback
      ? `<rect x="${fx0}" y="${ty + 3.2}" width="${fw}" height="${th - 6.4}" rx="${fillRx}" fill="${fillAttr}" class="sbti-g-fill"/>`
      : "";
  const faceSvg =
    isFallback || !g.hasValue
      ? `<path d="M${(kx - 3.6).toFixed(1)} ${(cy - 2.2).toFixed(1)}l2 2m0-2l-2 2M${(kx + 1.6).toFixed(1)} ${(cy - 2.2).toFixed(1)}l2 2m0-2l-2 2" stroke="var(--m-E)" stroke-width="1.2" stroke-linecap="round"/>`
      : `<circle cx="${(kx - (mini ? 2.4 : 3.2)).toFixed(1)}" cy="${(cy - 1.1).toFixed(1)}" r="${mini ? 1 : 1.25}" fill="var(--m-E)" class="m-glow"/>
         <circle cx="${(kx + (mini ? 2.4 : 3.2)).toFixed(1)}" cy="${(cy - 1.1).toFixed(1)}" r="${mini ? 1 : 1.25}" fill="var(--m-E)" class="m-glow"/>
         <circle cx="${(kx - (mini ? 4 : 5.2)).toFixed(1)}" cy="${(cy + 1.2).toFixed(1)}" r="${mini ? 1.1 : 1.35}" fill="var(--m-K)"/>
         <circle cx="${(kx + (mini ? 4 : 5.2)).toFixed(1)}" cy="${(cy + 1.2).toFixed(1)}" r="${mini ? 1.1 : 1.35}" fill="var(--m-K)"/>
         <path d="M${(kx - 1.8).toFixed(1)} ${(cy + 1.7).toFixed(1)} Q${kx} ${(cy + 3.4).toFixed(1)} ${(kx + 1.8).toFixed(1)} ${(cy + 1.7).toFixed(1)}" fill="none" stroke="var(--m-E)" stroke-width="1.2" stroke-linecap="round"/>`;

  const svgTrack = `<svg class="sbti-g-svg${mini ? " is-mini" : ""}" viewBox="0 0 ${tw} ${vbH}" aria-hidden="true">
    ${gradDef}
    <rect x="0.7" y="${ty}" width="${tw - 1.4}" height="${th}" rx="${rx}" class="sbti-g-track"/>
    ${ticks.join("")}
    ${fillSvg}
    <line x1="${mid}" y1="0.8" x2="${mid}" y2="${vbH - 0.8}" class="sbti-g-mid"/>
    <g class="sbti-g-knob${isFallback || !g.hasValue ? " is-dim" : ""}">
      <circle cx="${kx}" cy="${cy}" r="${kr}" class="sbti-g-knob-bg"/>
      ${faceSvg}
    </g>
  </svg>`;

  if (mini) {
    return `<div class="sbti-mini-gauge">
      <span class="sbti-mini-let${g.lean === "left" ? " is-lean" : ""}">${escHtml(g.leftLetter || "")}</span>
      ${svgTrack}
      <span class="sbti-mini-let${g.lean === "right" ? " is-lean" : ""}">${escHtml(g.rightLetter || "")}</span>
    </div>`;
  }

  const leftHtml = `${escHtml(g.leftMain || g.leftLabel)}${g.leftEnHint ? ` <small class="sbti-g-en">${escHtml(g.leftEnHint)}</small>` : ""}`;
  const rightHtml = `${escHtml(g.rightMain || g.rightLabel)}${g.rightEnHint ? ` <small class="sbti-g-en">${escHtml(g.rightEnHint)}</small>` : ""}`;
  return `<div class="sbti-gauge" data-open-codex="verdict" role="button" tabindex="0" aria-label="${escHtml(`${g.leftLabel} / ${g.rightLabel}: ${g.stat}`)}">
    <div class="sbti-g-head">
      <span class="sbti-g-pole${g.lean === "left" ? " is-lean" : ""}">${leftHtml}</span>
      <span class="sbti-g-stat">${escHtml(g.stat)}</span>
      <span class="sbti-g-pole is-r${g.lean === "right" ? " is-lean" : ""}">${rightHtml}</span>
    </div>
    <div class="sbti-g-bar">
      <span class="sbti-g-ic${g.lean === "left" ? " is-lean" : ""}">${sbtiGlyphSvg(g.leftGlyph, { size: 17, active: g.lean === "left" })}</span>
      ${svgTrack}
      <span class="sbti-g-ic${g.lean === "right" ? " is-lean" : ""}">${sbtiGlyphSvg(g.rightGlyph, { size: 17, active: g.lean === "right" })}</span>
    </div>
  </div>`;
}

/* ---------------- 9 Card Bodies ---------------- */

function appRenderBody(cardId, M) {
  if (cardId === "cover") {
    const p = M.persona;
    const spec = getSkinSpec(M.theme);
    const hooks = getThemeHooks(spec.id);
    const mastLines =
      hooks?.coverMastLines?.(M.year, M.isEn) ||
      (spec.id === "ink" ? ["TTY0", "SESSION", "LOG"] : p.mastStack);
    const citeLeadStr = spec.id === "ink" ? `/* ${p.citeLead} */` : p.citeLead;
    const ownerHtml = p.ownerTag ? `<div class="cv-owner">${escHtml(p.ownerTag)}</div>` : "";
    const titleMeta = getCoverTitleMeta(p.title, p.subtitle, M.isEn);
    const idCls = `cv-id${titleMeta.hasSubtitle ? "" : " is-single"}${titleMeta.isStatement ? " is-statement" : ""}${titleMeta.isLongStatement ? " is-statement-long" : ""}`;
    const titleCls = `cv-title${titleMeta.isStatement ? " is-statement" : ""}${titleMeta.isLongStatement ? " is-statement-long" : ""}`;
    const idBlockHtml =
      hooks?.dom?.renderCoverIdentity?.(M, ownerHtml, titleMeta) ||
      `<div class="${idCls}">
          ${ownerHtml}
          <h1 class="${titleCls}">${escHtml(p.title)}</h1>
          ${p.subtitle ? `<p class="cv-sub">${escHtml(p.subtitle)}</p>` : ""}
        </div>`;

    const sb = M.sbti;
    const coverSbtiHtml = sb && sb.code
      ? (() => {
          const bandW = hooks?.dom?.coverBandWidth || 540;
          const bandExtraClass = hooks?.dom?.coverBandExtraClass || "";
          const skinOverlay = hooks?.dom?.renderCoverBandOverlay
            ? hooks.dom.renderCoverBandOverlay(bandW)
            : spec.id === "receipt"
              ? `<line x1="0" y1="3.5" x2="${bandW}" y2="3.5" stroke="rgba(251,246,234,0.22)" stroke-width="1"/><line x1="0" y1="90.5" x2="${bandW}" y2="90.5" stroke="rgba(251,246,234,0.22)" stroke-width="1"/>`
              : "";
          const ticketD = `M0 0H${bandW}V38A9 9 0 0 0 ${bandW} 56V94H0V56A9 9 0 0 0 0 38Z`;
          const hasStroke = spec.id === "ink" || (Boolean(spec.ui?.sbtiBandFramed) && !hooks?.dom?.renderCoverBandOverlay);
          const shapeStroke = hasStroke ? ` stroke="var(--m-band-border)" stroke-width="1.5" vector-effect="non-scaling-stroke"` : "";
          return `<button class="cv-sbti${sb.isHidden ? " is-hidden" : ""}${bandExtraClass}" type="button" data-jump-card="sbti" title="${escHtml(sb.coverBadgeHint)}">
            <svg class="cv-sbti-bg" viewBox="0 0 ${bandW} 94" preserveAspectRatio="none" aria-hidden="true">
              <path d="${ticketD}" class="cv-sbti-shape"${shapeStroke}/>
              ${skinOverlay}
            </svg>
            <span class="cv-sbti-mascot" aria-hidden="true">${sbtiMascotSvg(sb.code, { size: 82, tilt: -4, haloColor: "var(--m-band-halo)" })}</span>
            <span class="cv-sbti-main">
              <span class="cv-sbti-kicker">${escHtml(sb.coverBandKicker)}</span>
              <span class="cv-sbti-code-row">
                <span class="cv-sbti-code-wrap">
                  ${hooks?.dom?.renderCoverBandCodeGhost ? hooks.dom.renderCoverBandCodeGhost(sb.code) : ""}
                  <strong class="cv-sbti-code" data-fitw>${escHtml(sb.code)}</strong>
                </span>
                ${sb.isHidden ? `<span class="cv-sbti-flag">${M.isEn ? "★ HIDDEN" : "★ 隐藏款"}</span>` : ""}
              </span>
              <span class="cv-sbti-title">${escHtml(sb.title)}</span>
            </span>
          </button>`;
        })()
      : "";

    return `
      <div class="cv-mast">
        <div class="cv-year">${escHtml(M.year)}</div>
        <div class="cv-stack">${mastLines.map(escHtml).join("<br>")}</div>
        ${appSealSvg(p.keyword, M.lang, M.theme, M.year)}
      </div>
      ${idBlockHtml}
      ${coverSbtiHtml}
      ${appTrioHtml(p.stats)}
      <div class="cv-cite">
        <div class="label-rule cite"><span class="cite-zh">${escHtml(citeLeadStr)}</span><span class="cite-en">${escHtml(p.citeSub)}</span><i></i></div>
        <blockquote class="quote">${escHtml(p.roast)}</blockquote>
      </div>`;
  }

  if (cardId === "receipt") {
    const r = M.receipt;
    const rows = r.rows
      .map(([k, v]) => `<div class="lr"><span class="lk">${escHtml(k)}</span><i></i><span class="lv">${escHtml(v)}</span></div>`)
      .join("");
    return `
      <div class="rc-store">
        <div class="rc-brand">${escHtml(r.storeBrand)}</div>
        <div class="rc-brand-sub">${escHtml(r.storeSub)}</div>
        <div class="rc-meta"><span>${escHtml(r.no)}</span><span>${escHtml(r.pos)}</span><span>${escHtml(r.date)}</span></div>
      </div>
      <div class="rc-hero">
        <div class="rc-hero-label">${escHtml(r.heroLabel)}</div>
        <div class="rc-hero-num" data-fitw data-countup>${escHtml(r.heroNum)}</div>
        <div class="rc-badge">${escHtml(r.badge)}</div>
      </div>
      <div class="rc-ledger">${rows}</div>
      <div class="rc-total">
        <b class="rc-total-k">${escHtml(r.costLabel)}</b>
        <div class="rc-total-v" data-fitw>${r.costRedacted ? appRedactChipHtml(`cost-${M.year}`, M, M.isEn ? "NDA" : "保密", { w: 126, lg: true }) : escHtml(r.costValue)}</div>
      </div>
      ${
        getThemeHooks(M.theme)?.dom?.renderReceiptFooter
          ? getThemeHooks(M.theme).dom.renderReceiptFooter(M, appSquareSealSvg)
          : `<div class="rc-barcode">${appBarcodeSvg(r.barSeed)}<div class="rc-serial">${escHtml(r.serial)}</div></div>`
      }`;
  }

  if (cardId === "bento") {
    const b = M.bento;
    return `
      ${appSecTitleHtml(b.title, b.sub)}
      <div class="bento-grid">
        <div class="bt-tile bt-hero">
          <div class="bt-hero-l">
            <div class="bt-k">${escHtml(b.heroLabel)}</div>
            <div class="bt-num" data-fitw data-countup>${escHtml(b.heroNum)}</div>
            <div class="bt-sub">${escHtml(b.heroBadge)}</div>
          </div>
          <div class="bt-hero-r">
            <div class="bt-k">${escHtml(b.costLabel)}</div>
            <div class="bt-cost" data-fitw>${b.costRedacted ? appRedactChipHtml(`bento-cost-${M.year}`, M, M.isEn ? "NDA" : "保密", { w: 112, lg: true }) : escHtml(b.costValue)}</div>
            <div class="bt-period">${escHtml(M.period?.labelEn || M.year)}</div>
          </div>
        </div>
        <div class="bt-row bt-row-2">
          <div class="bt-tile bt-stack">
            <div class="bt-k">${M.isEn ? "TOP AGENT & MODEL" : "头号搭子 & 本命模型"}</div>
            ${
              b.topAgent
                ? `<div class="bt-line"><span class="bt-ic-name">${iconSvg(resolveAgentIconId(b.topAgent.id), 17)}<b>${escHtml(b.topAgent.name)}</b></span><em>${escHtml(b.topAgent.pct)}</em></div>`
                : ""
            }
            ${
              b.topModel
                ? `<div class="bt-line is-model"><span class="bt-ic-name">${iconSvg(b.topModel.provider, 17)}<b>${escHtml(b.topModel.name)}</b></span><em>${escHtml(b.topModel.pct)}</em></div>`
                : ""
            }
          </div>
          <div class="bt-tile bt-chain">
            <div class="bt-k">${M.isEn ? "LONGEST TOOL RUN" : "最长无人连跑"}</div>
            <div class="bt-big" data-countup>${escHtml(b.maxSteps)}</div>
            <div class="bt-meta">${b.partialTools ? escHtml(b.toolCalls) : M.isEn ? `${escHtml(b.toolCalls)} calls` : `共 ${escHtml(b.toolCalls)} 次调用`}</div>
          </div>
        </div>
        <div class="bt-row bt-row-3">
          <div class="bt-tile bt-night">
            <div class="bt-k">${M.isEn ? (M.milestones?.isLate ? "LATEST SESSION" : "BUSIEST HOUR") : "最晚一战"}</div>
            <div class="bt-big-sm">${escHtml(b.latestTime)}</div>
            <div class="bt-meta">${M.isEn ? `${escHtml(b.lateDays)} late nights` : `${escHtml(b.lateDays)} 天深夜活跃`}</div>
          </div>
          <div class="bt-tile bt-rank">
            <div class="bt-k">${M.isEn ? "LONGEST STREAK" : "最长连续作战"}</div>
            <div class="bt-big-sm" data-fitw>${M.isEn ? `${escHtml(b.streak)} days` : `连续 ${escHtml(b.streak)} 天`}</div>
            <div class="bt-meta">${escHtml(b.streakMeta || "")}</div>
          </div>
        </div>
        <div class="bt-ticker">${escHtml(b.ticker)}</div>
      </div>`;
  }

  if (cardId === "stack") {
    const st = M.stack;
    const aRows = st.agents
      .map(
        (a, i) => `<div class="st-row${i === 0 ? " is-lead" : ""}">
          <span class="st-rank">${a.rank}</span>
          <span class="st-name">${iconSvg(resolveAgentIconId(a.id), 15)}<b>${escHtml(a.name)}</b></span>
          <span class="st-track"><i style="width:${Math.max(4, Math.round(a.w * 100))}%;background:${i === 0 ? "var(--accent)" : escHtml(a.color)}"></i></span>
          <span class="st-meta">${escHtml(a.turns)}</span>
          <span class="st-pct">${escHtml(a.pct)}</span>
        </div>`
      )
      .join("");
    const mRows = st.models
      .map(
        (m, i) => `<div class="md-row st-mrow${i === 0 ? " is-lead" : ""}">
          <span class="md-rank">${m.rank}</span>
          <div class="md-main">
            <div class="md-line">
              <span class="md-name">${iconSvg(m.provider, 15)}<b>${escHtml(m.model)}</b></span>
              <span class="md-stat">${escHtml(m.tokens)} · <em>${m.sharePct}%</em></span>
            </div>
            <div class="md-track"><i style="width:${Math.max(3, Math.round(m.w * 100))}%;background:${i === 0 ? "var(--accent)" : escHtml(m.color)};--bar-c:${i === 0 ? "var(--accent)" : escHtml(m.color)}"></i></div>
          </div>
        </div>`
      )
      .join("");
    const skChips = st.skills
      .map(
        (sk, i) => `<div class="st-chip${i === 0 ? " is-lead" : ""}">
          <b>${escHtml(sk.name)}</b><em>${escHtml(sk.countText)}</em>
        </div>`
      )
      .join("");
    return `
      ${appSecTitleHtml(st.title, st.sub)}
      <div class="st-sec">${appSectionLabel(st.agentsLabel)}${aRows || `<div class="empty">${escHtml(M.arena.emptyText)}</div>`}</div>
      <div class="st-sec">${appSectionLabel(st.modelsLabel)}${mRows || `<div class="empty">${escHtml(M.models.emptyText)}</div>`}</div>
      <div class="st-sec">${appSectionLabel(st.skillsLabel)}${skChips ? `<div class="st-chips">${skChips}</div>` : `<div class="empty">${escHtml(M.skills.emptyText)}</div>`}</div>`;
  }

  if (cardId === "eval") {
    const ev = M.eval;
    const rows = ev.items
      .map(
        (it) => `<div class="ev-row is-${escHtml(it.status)}">
          <div class="ev-row-top">
            <span class="ev-dot"></span>
            <b class="ev-lbl">${escHtml(it.label)}</b>
            <span class="ev-ref">${escHtml(it.ref)}</span>
            <span class="ev-val">${escHtml(it.value)}</span>
          </div>
          <div class="ev-row-sub">${escHtml(it.diag)} · <span class="ev-fix">${escHtml(it.fix)}</span></div>
        </div>`
      )
      .join("");
    const matRows = ev.matrix
      .map(
        (m) => `<div class="ev-m-row">
          <span class="ev-m-name">${iconSvg(resolveAgentIconId(m.id), 13, { className: "mini-ic" })}${escHtml(m.name)}</span>
          <span class="ev-m-num">${escHtml(m.tpt)} · ${escHtml(m.p90)}</span>
          <span class="ev-m-rw">RW ${escHtml(m.rework)}</span>
          <span class="ev-m-role">${escHtml(m.role)}</span>
        </div>`
      )
      .join("");
    return `
      ${appSecTitleHtml(ev.title, ev.sub)}
      <div class="ev-sample">${escHtml(ev.sampleText)}</div>
      <div class="ev-list">${rows}</div>
      ${matRows ? `<div class="ev-matrix">${appSectionLabel(ev.matrixLabel)}${matRows}</div>` : ""}
      <div class="ev-foot">${escHtml(ev.footNote)}</div>`;
  }

  if (cardId === "arena") {
    const a = M.arena;
    const segs = a.segs
      .map(
        (s, i) => `<div class="ar-seg" style="flex:${s.w} 1 0;background:${escHtml(s.color)};--i:${i}" title="${escHtml(s.name)} ${s.pct}%">
          ${s.w >= 0.13 ? `<span class="ar-seg-n">${escHtml(s.name)}</span>` : ""}${s.w >= 0.09 ? `<b>${s.pct}%</b>` : ""}
        </div>`
      )
      .join("");
    const rows = a.rows
      .map(
        (r, i) => `<div class="ar-row${i === 0 ? " is-lead" : ""}">
          <span class="ar-rank">${r.rank}</span>
          <span class="ar-name">${iconSvg(resolveAgentIconId(r.id), 18)}<b>${escHtml(r.name)}</b></span>
          <span class="ar-num">${escHtml(r.days)}</span>
          <span class="ar-num">${escHtml(r.turns)}</span>
          <span class="ar-pct">${escHtml(r.pct)}</span>
        </div>`
      )
      .join("");
    return `
      ${appSecTitleHtml(a.title, a.sub)}
      <div class="ar-hero">
        <span class="ar-big" data-countup>${a.count}</span>
        <span class="ar-hero-txt"><b>${escHtml(a.heroLabel)}</b><small>${escHtml(a.leadPrefix)} · ${escHtml(a.lead)}</small></span>
      </div>
      <div class="ar-bar">${segs || ""}</div>
      <div class="ar-table">
        <div class="ar-row ar-head">${a.colsHead.map((c) => `<span>${escHtml(c)}</span>`).join("")}</div>
        ${rows || `<div class="empty">${escHtml(a.emptyText)}</div>`}
        ${a.moreText ? `<div class="ar-more">${escHtml(a.moreText)}</div>` : ""}
      </div>`;
  }

  if (cardId === "models") {
    const md = M.models;
    const hasChart = Boolean(md.chart && md.chart.buckets?.length >= 2);
    const compact = hasChart || md.rows.length > 5;
    const leadHtml = md.lead
      ? `<div class="md-lead${hasChart ? " has-chart" : compact ? " is-dense" : ""}">
          <div class="md-lead-ic">${iconSvg(md.lead.provider, hasChart ? 25 : compact ? 28 : 34)}</div>
          <div class="md-lead-info">
            <div class="md-lead-k">${escHtml(md.leadKicker)}</div>
            <div class="md-lead-name" data-fitw>${escHtml(md.lead.model)}</div>
            <div class="md-lead-meta">${escHtml(md.lead.tokens)}${md.lead.turns ? ` · ${escHtml(md.lead.turns)}` : ""}</div>
          </div>
          <div class="md-lead-pct" data-countup>${md.lead.sharePct}%</div>
        </div>`
      : "";
    const rows = md.rows
      .map(
        (r, i) => `<div class="md-row${i === 0 ? " is-lead" : ""}${r.isOther ? " is-other" : ""}">
          <span class="md-rank">${r.rank}</span>
          <div class="md-main">
            <div class="md-line">
              <span class="md-name"><i class="md-pip" style="background:${escHtml(r.color)}"></i>${r.isOther ? "" : iconSvg(r.provider, hasChart ? 14 : compact ? 15 : 17)}<b>${escHtml(r.model)}</b></span>
              <span class="md-stat">${escHtml(r.tokens)} · <em>${r.sharePct}%</em></span>
            </div>
            <div class="md-track"><i style="width:${Math.max(2, Math.round(r.w * 100))}%;background:${escHtml(r.color)};--bar-c:${escHtml(r.color)};--i:${i}"></i></div>
          </div>
        </div>`
      )
      .join("");
    let chartHtml = "";
    if (hasChart) {
      const ch = md.chart;
      const buckets = ch.buckets;
      const n = buckets.length;
      const W = 472;
      const H = 142;
      const padT = 16;
      const padB = 18;
      const plotH = H - padT - padB;
      const plotBottom = padT + plotH;
      const slotW = W / n;
      const barW = Math.min(34, Math.max(15, slotW * 0.62));
      const topR = M.theme === "acid" ? 0 : 1.5;
      const hatchId = `md-gap-hatch-${M.theme}`;
      const colsSvg = buckets
        .map((b, i) => {
          const cx = slotW * i + slotW / 2;
          const bx = cx - barW / 2;
          let barSvg = "";
          if (b.isGap) {
            const gh = Math.min(24, plotH * 0.24);
            const gy = plotBottom - gh;
            barSvg = `<rect x="${bx.toFixed(1)}" y="${gy.toFixed(1)}" width="${barW.toFixed(1)}" height="${gh.toFixed(1)}" fill="url(#${hatchId})" stroke="var(--rule)" stroke-width="0.9" stroke-dasharray="2 2" />`;
          } else if (b.segments.length > 0) {
            const laid = layoutStackedSegments(b.segments, plotH);
            const segs = laid.items
              .map(({ seg, bottomOffset, h: segH, drawSep }, si) => {
                const segBottom = plotBottom - bottomOffset;
                const segTop = Math.max(padT, segBottom - segH);
                const drawH = Math.max(0.8, segBottom - segTop);
                const sep = drawSep
                  ? `<line x1="${bx.toFixed(1)}" y1="${segBottom.toFixed(1)}" x2="${(bx + barW).toFixed(1)}" y2="${segBottom.toFixed(1)}" stroke="var(--paper)" stroke-width="1" />`
                  : "";
                const rx = si === laid.items.length - 1 && topR > 0 && drawH >= 2.2 ? ` rx="${topR}"` : "";
                return `<rect x="${bx.toFixed(1)}" y="${segTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${drawH.toFixed(1)}" fill="${escHtml(seg.color)}"${rx} />${sep}`;
              })
              .join("");
            const barTopY = Math.max(padT, plotBottom - laid.totalH);
            const tx = Math.min(W - 16, Math.max(16, cx));
            const valLbl = b.totalText
              ? `<text x="${tx.toFixed(1)}" y="${Math.max(10, barTopY - 4.5).toFixed(1)}" text-anchor="middle" class="md-bar-val${b.isPeak ? " is-peak" : ""}">${escHtml(b.totalText)}</text>`
              : "";
            barSvg = `${segs}${valLbl}`;
          } else if (b.totalText) {
            barSvg = `<text x="${cx.toFixed(1)}" y="${(plotBottom - 4).toFixed(1)}" text-anchor="middle" class="md-bar-val is-zero">${escHtml(b.totalText)}</text>`;
          }
          const lblPad = b.label.length >= 6 ? 20 : b.label.length >= 4 ? 14 : 10;
          const lx = Math.min(W - lblPad, Math.max(lblPad, cx));
          return `${barSvg}<text x="${lx.toFixed(1)}" y="${H - 3}" text-anchor="middle" class="md-bar-lbl${b.isPeak ? " is-peak" : ""}">${escHtml(b.label)}</text>`;
        })
        .join("");
      chartHtml = `<div class="md-chart">
        <div class="md-chart-head"><span class="md-chart-total">${escHtml(ch.totalLabel)}</span></div>
        <svg class="md-chart-svg${n > 10 ? " is-dense" : ""}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <pattern id="${hatchId}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill="var(--track)" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--rule)" stroke-width="1.3" />
            </pattern>
          </defs>
          <line x1="0" y1="${(padT + plotH * 0.5).toFixed(1)}" x2="${W}" y2="${(padT + plotH * 0.5).toFixed(1)}" stroke="var(--hair)" stroke-dasharray="2 3" />
          <line x1="0" y1="${plotBottom.toFixed(1)}" x2="${W}" y2="${plotBottom.toFixed(1)}" stroke="var(--rule)" stroke-width="0.9" />
          ${colsSvg}
        </svg>
      </div>`;
    }
    return `
      ${appSecTitleHtml(md.title, md.sub)}
      ${leadHtml}
      <div class="md-list${hasChart ? " has-chart" : compact ? " is-dense" : ""}">
        ${appSectionLabel(md.sectionLabel)}
        ${rows || `<div class="empty">${escHtml(md.emptyText)}</div>`}
      </div>
      ${chartHtml}`;
  }

  if (cardId === "skills") {
    const sk = M.skills;
    const rows = sk.rows
      .map(
        (r, i) => `<div class="sk-row${i === 0 ? " is-lead" : ""}">
          <span class="sk-rank">${r.rank}</span>
          <div class="sk-main">
            <div class="sk-line">
              <span class="sk-name">
                ${iconSvg("skill", 15, { color: i === 0 ? "var(--accent)" : "var(--ink-2)" })}
                <b>${escHtml(r.name)}</b>
                <span class="sk-hs">${r.harnesses.map((hn) => iconSvg(resolveAgentIconId(hn), 13, { className: "mini-ic" })).join("")}</span>
              </span>
              <span class="sk-cnt">${escHtml(r.countText)}</span>
            </div>
            <div class="sk-track"><i style="width:${Math.max(3, Math.round(r.w * 100))}%;--i:${i}"></i></div>
          </div>
        </div>`
      )
      .join("");
    return `
      ${appSecTitleHtml(sk.title, sk.sub)}
      ${appTrioHtml(sk.trio)}
      <div class="sk-list">
        ${appSectionLabel(sk.sectionLabel)}
        ${rows || `<div class="empty">${escHtml(sk.emptyText)}</div>`}
      </div>`;
  }

  if (cardId === "projects") {
    const pj = M.projects;
    const dense = pj.projects.length > 6;
    const projs = pj.projects
      .map(
        (r, i) => `<div class="ob-row pj-row${i === 0 ? " is-lead" : ""}">
          <span class="ob-rank">${r.rank}</span>
          <span class="ob-main">
            <span class="ob-line">
              <b class="ob-name">${iconSvg("folder", dense ? 13 : 15, { className: "mini-ic" })}${
                r.redacted
                  ? appRedactChipHtml(r.redactSeed, M, i === 0 ? "CONFIDENTIAL" : "REDACTED", { w: redactBucketWidth(r.redactSeed, 96, 152), h: dense ? 14 : 16 })
                  : escHtml(r.name)
              }</b>
              <em class="ob-meta">${escHtml(r.meta)}${r.harness ? iconSvg(r.harnessId, dense ? 12 : 14, { className: "mini-ic" }) : ""}</em>
            </span>
            <span class="ob-track"><i style="width:${Math.max(2, Math.round(r.w * 100))}%;--i:${i}"></i></span>
          </span>
        </div>`
      )
      .join("");
    return `
      ${appSecTitleHtml(pj.title, pj.sub)}
      <div class="pj-trio${dense ? " is-dense" : ""}">${appTrioHtml(pj.trio)}</div>
      <div class="fm-projs pj-list${dense ? " is-dense" : ""}">${appSectionLabel(pj.projsLabel)}<div class="ob-list is-clean">${projs || `<div class="empty">${escHtml(pj.projsEmpty)}</div>`}</div></div>`;
  }

  if (cardId === "toolkit") {
    const tk = M.toolkit;
    const bannerLeadHtml = M.isEn
      ? `Longest single-session run: <b data-countup>${escHtml(tk.steps)}</b> tool calls`
      : `单次会话最长调用工具 <b data-countup>${escHtml(tk.steps)}</b> 步`;
    const tools = tk.tools
      .map(
        (t, i) => `<div class="tl-row${i === 0 ? " is-lead" : ""}">
          <span class="tl-rank">${t.rank}</span>
          <span class="tl-name">${iconSvg(t.icon, 14, { className: "mini-ic" })}${escHtml(t.name)}</span>
          <span class="tl-track"><i style="width:${Math.max(2, Math.round(t.w * 100))}%;--i:${i}"></i></span>
          <span class="tl-count">${escHtml(t.count)}</span>
        </div>`
      )
      .join("");
    const skChips = tk.skills
      .map(
        (sk, i) => `<div class="tk-chip${i === 0 ? " is-lead" : ""}">
          <div class="tk-chip-top">
            <span class="tk-chip-name">${iconSvg("skill", 14, { color: i === 0 ? "var(--accent)" : "var(--ink-2)" })}<b>${escHtml(sk.name)}</b></span>
            <em>${escHtml(sk.countText)}</em>
          </div>
          <div class="tk-chip-track"><i style="width:${Math.max(4, Math.round(sk.w * 100))}%;--i:${i}"></i></div>
        </div>`
      )
      .join("");
    const skRows = tk.skills
      .map(
        (r, i) => `<div class="sk-row${i === 0 ? " is-lead" : ""}">
          <span class="sk-rank">${r.rank}</span>
          <div class="sk-main">
            <div class="sk-line">
              <span class="sk-name">
                ${iconSvg("skill", 15, { color: i === 0 ? "var(--accent)" : "var(--ink-2)" })}
                <b>${escHtml(r.name)}</b>
                <span class="sk-hs">${(r.harnesses || []).map((hn) => iconSvg(resolveAgentIconId(hn), 13, { className: "mini-ic" })).join("")}</span>
              </span>
              <span class="sk-cnt">${escHtml(r.countText)}</span>
            </div>
            <div class="sk-track"><i style="width:${Math.max(3, Math.round(r.w * 100))}%;--i:${i}"></i></div>
          </div>
        </div>`
      )
      .join("");
    const bodySections =
      tk.mode === "both"
        ? `<div class="tools">${appSectionLabel(tk.toolsLabel)}${tools}</div>
           <div class="tk-skills">${appSectionLabel(tk.skillsLabel)}<div class="tk-chips">${skChips}</div></div>`
        : tk.mode === "skills-only"
          ? `<div class="sk-list">${appSectionLabel(tk.skillsLabel)}${skRows}</div>`
          : tk.mode === "tools-only"
            ? `<div class="tools">${appSectionLabel(tk.toolsLabel)}${tools}</div>`
            : "";
    return `
      ${appSecTitleHtml(tk.title, tk.sub)}
      ${tk.bannerLead ? `<div class="pj-banner">
        <div class="pj-banner-main">
          <div class="pj-banner-lead" data-fitw>${bannerLeadHtml}</div>
          <div class="pj-banner-sub">${escHtml(tk.bannerSub)}</div>
        </div>
        ${tk.harness ? `<div class="pj-banner-ic" title="${escHtml(tk.harness)}">${iconSvg(tk.harnessId, 22)}</div>` : ""}
      </div>` : ""}
      ${bodySections}
      ${tk.missing.map(msg => `<div class="tk-missing${tk.tools.length || tk.skills.length ? "" : " is-only"}">${escHtml(msg)}</div>`).join("")}
      ${tk.note ? `<div class="tk-note">${escHtml(tk.note)}</div>` : ""}`;
  }

  if (cardId === "milestones") {
    const ms = M.milestones;
    const maxC = Math.max(1, ...ms.hourCounts);
    const bars = ms.hourCounts
      .map((c, h) => {
        const px = Math.max(3, Math.round((c / maxC) * 60));
        const cls = h < 5 ? "is-night" : ms.peaks.includes(h) ? "is-peak" : "";
        const peakAlign = h <= 1 ? "is-edge-left" : h >= 22 ? "is-edge-right" : "";
        const label = ms.peaks.includes(h) ? `<span class="sky-peak ${peakAlign}">${fmtHour(h)}</span>` : "";
        return `<div class="sky-bar ${cls}" style="grid-column:${h + 1};height:${px}px;--i:${h}" title="${fmtHour(h)} · ${c}">${label}</div>`;
      })
      .join("");
    const cardsHtml = ms.cards
      .map(
        (c) => `<div class="ms-card">
          <div class="ms-top">
            <span class="ms-tag">${escHtml(c.tag)}</span>
            <span class="ms-date">${escHtml(c.date)}</span>
          </div>
          <div class="ms-metric" data-fitw><span data-countup>${escHtml(c.metric)}</span></div>
          <p class="ms-detail">${escHtml(c.detail)}</p>
        </div>`
      )
      .join("");
    const projLineHtml = ms.metaProjectRedacted
      ? `<div class="nt-proj">${iconSvg("folder", 12, { className: "mini-ic" })}${appRedactChipHtml(ms.metaProjectSeed, M, M.isEn ? "NDA" : "保密", { w: redactBucketWidth(ms.metaProjectSeed, 74, 112), h: 14 })}</div>`
      : ms.metaProject
        ? `<div class="nt-proj" title="${escHtml(ms.metaProject)}">${iconSvg("folder", 12, { className: "mini-ic" })}<span>${escHtml(ms.metaProject)}</span></div>`
        : "";
    const axisTicksHtml = [0, 6, 12, 18, 23]
      .map((h) => {
        const lbl = fmtHour(h);
        if (h === 0) return `<span class="is-l" style="left:0">${lbl}</span>`;
        if (h === 23) return `<span class="is-r" style="right:0">${lbl}</span>`;
        const pct = (((h + 0.5) / 24) * 100).toFixed(2);
        return `<span class="is-m" style="left:${pct}%">${lbl}</span>`;
      })
      .join("");
    return `
      ${appSecTitleHtml(ms.title, ms.sub)}
      <div class="ms-night">
        <div class="ms-night-left">
          <div class="nt-label">${escHtml(ms.label)}</div>
          <div class="ms-time">${escHtml(ms.time)}</div>
        </div>
        <div class="ms-night-right">
          <div class="nt-meta">${escHtml(ms.metaDateAgent || ms.meta)}</div>
          ${projLineHtml}
          <div class="nt-stats">${escHtml(ms.stats)}</div>
        </div>
      </div>
      <div class="sky-wrap">
        <div class="sky-y-head">
          <span>${escHtml(ms.yUnitLabel || "")}</span>
          ${ms.yPeakLabel ? `<span>${escHtml(ms.yPeakLabel)}</span>` : ""}
        </div>
        <div class="sky">
          <div class="sky-band" aria-hidden="true"></div>
          ${bars}
        </div>
        <div class="sky-axis">${axisTicksHtml}</div>
      </div>
      ${cardsHtml ? `<div class="ms-grid-wrap">${appSectionLabel(ms.gridLabel)}<div class="ms-grid">${cardsHtml}</div></div>` : ""}`;
  }

  if (cardId === "sbti") {
    const sb = M.sbti;
    const spec = getSkinSpec(M.theme);
    const ringItems = sbtiRingChars(sb.ringText, 74, 8.2);
    const ringSvg = `<svg class="sbti-ring-svg" viewBox="-86 -86 172 172" aria-hidden="true">
      <g class="sbti-ring-rot">${ringItems
        .map((it) => `<text transform="rotate(${it.deg.toFixed(2)}) translate(0 -74)" text-anchor="middle" dominant-baseline="central">${escHtml(it.ch)}</text>`)
        .join("")}</g>
    </svg>`;

    const lineageHtml =
      sb.isHidden && sb.base
        ? `<div class="sbti-lineage is-overridden">
            <span class="sbti-lin-side">${sbtiMascotSvg(sb.base, { size: 20, sticker: false, tilt: 0 })}<span>${escHtml(sb.lineageText)}</span></span>
          </div>`
        : `<div class="sbti-lineage">
            <span class="sbti-lin-side">${sbtiMascotSvg(sb.code, { size: 20, sticker: false, tilt: 0 })}<span>${escHtml(sb.lineageText)}</span></span>
          </div>`;

    const hasEggs = Array.isArray(sb.eggs) && sb.eggs.length > 0;
    let bottomBandHtml = "";
    if (hasEggs) {
      // 4-Slot Hidden Egg Tray — STRICT PRIVACY: locked eggs NEVER emit real code/title in DOM or aria-label!
      const eggSlotsHtml = sb.eggs
        .map((egg, idx) => {
          if (egg.unlocked) {
            return `<button type="button" class="sbti-egg-slot is-unlocked${egg.isActive ? " is-active" : ""}" data-open-codex="eggs" data-egg-idx="${idx}" title="${escHtml(`${egg.code} · ${egg.title}`)}">
              <span class="sbti-egg-disc">
                <span class="sbti-egg-art">${sbtiMascotSvg(egg.code, { size: 38, sticker: false, tilt: 0 })}</span>
                ${egg.isActive ? `<span class="sbti-egg-star" aria-hidden="true">${sbtiGlyphSvg("star", { size: 12, active: true })}</span>` : ""}
              </span>
              <span class="sbti-egg-code">${escHtml(egg.code)}</span>
            </button>`;
          }
          return `<button type="button" class="sbti-egg-slot is-locked" data-open-codex="eggs" data-egg-idx="${idx}" aria-label="${M.isEn ? "Locked hidden type" : "未解锁的隐藏款"}">
            <span class="sbti-egg-disc">
              <span class="sbti-egg-art">${sbtiMascotSvg(sb.lockedSprite || "404", { size: 32, sticker: false, tilt: 0 })}</span>
            </span>
            <span class="sbti-egg-bars" aria-hidden="true"><i></i><i></i><i></i></span>
          </button>`;
        })
        .join("");
      bottomBandHtml = `<div class="sbti-egg-tray">
        <div class="sbti-egg-meta">
          <strong class="sbti-egg-h">${M.isEn ? "HIDDEN EGGS" : "隐藏款盲盒"}</strong>
          <span class="sbti-egg-cnt"><b>${sb.unlockedEggCount} / ${sb.eggs.length}</b> ${M.isEn ? "found" : "已解锁"}</span>
        </div>
        <div class="sbti-egg-slots" style="--egg-cols:${sb.eggs.length}">${eggSlotsHtml}</div>
      </div>`;
    } else {
      const dnaItems =
        Array.isArray(sb.dnaLetters) && sb.dnaLetters.length
          ? sb.dnaLetters
          : [
              { letter: "—", glyph: "bolt", label: M.isEn ? "Style" : "聊法" },
              { letter: "—", glyph: "target", label: M.isEn ? "Focus" : "专注" },
              { letter: "—", glyph: "sun", label: M.isEn ? "Clock" : "作息" },
              { letter: "—", glyph: "auto", label: M.isEn ? "Control" : "放手" },
            ];
      const dnaCellsHtml = dnaItems
        .slice(0, 4)
        .map(
          (d) => `<button type="button" class="sbti-dna-cell" data-open-codex="verdict" title="${escHtml(`${d.letter} · ${d.label}`)}">
            <span class="sbti-dna-top">${sbtiGlyphSvg(d.glyph, { size: 13, active: !sb.isFallback })}<strong class="sbti-dna-let">${escHtml(d.letter)}</strong></span>
            <span class="sbti-dna-lbl">${escHtml(d.label)}</span>
          </button>`
        )
        .join("");
      bottomBandHtml = `<div class="sbti-dna-strip">
        <div class="sbti-dna-meta">
          <strong class="sbti-dna-h">${M.isEn ? "CORE TYPE" : "四维人格解码"}</strong>
          <span class="sbti-dna-sub">${escHtml(sb.isFallback ? (M.isEn ? "SAMPLE < 15" : "样本不足") : `${sb.base || sb.code} · 16 TYPES`)}</span>
        </div>
        <div class="sbti-dna-cells">${dnaCellsHtml}</div>
      </div>`;
    }

    const gaugesHtml = (sb.gauges || [sb.gaugeA, sb.gaugeB])
      .map((gItem) => appSbtiGaugeHtml(gItem, M.theme, { isFallback: sb.isFallback }))
      .join("");

    return `
      <div class="sbti-hero-v2">
        <button type="button" class="sbti-coin" data-open-codex="verdict" title="${M.isEn ? "Open SBTI Field Guide" : "点击展开 SBTI 图鉴"}">
          <span class="sbti-plate" aria-hidden="true"></span>
          ${ringSvg}
          <span class="sbti-coin-mascot">${sbtiMascotSvg(sb.code, { size: 118, tilt: sb.code === "404" ? -8 : -4 })}</span>
          ${sb.isHidden ? `<span class="sbti-coin-star" aria-hidden="true">${sbtiGlyphSvg("star", { size: 14, colorOverride: "var(--m-P)" })}</span>` : ""}
        </button>
        <div class="sbti-info">
          <div class="sbti-top-pills">
            <span class="sbti-tier-pill${sb.isHidden ? " is-hidden" : ""}">${escHtml(sb.tierPill)}</span>
            <span class="sbti-issuer-v2">${iconSvg(resolveAgentIconId(sb.issuerId), 11, { className: "mini-ic" })}<span>${escHtml(sb.issuerLabel)}</span></span>
          </div>
          <div class="sbti-code-wrap-v2">
            ${spec.ui?.sbtiHasGhostCode ? `<span class="sbti-code-ghost-v2" aria-hidden="true">${escHtml(sb.code)}</span>` : ""}
            <strong class="sbti-code-v2" data-fitw>${escHtml(sb.code)}</strong>
          </div>
          <h3 class="sbti-title-v2" data-fitw>${escHtml(sb.title)}</h3>
          ${sb.altTitle ? `<div class="sbti-alt-v2">${escHtml(sb.altTitle)}</div>` : ""}
          <p class="sbti-roast-v2">${escHtml(sb.roast)}</p>
        </div>
      </div>
      ${lineageHtml}
      ${appSbtiDividerHtml(M.theme)}
      <div class="sbti-gauges">${gaugesHtml}</div>
      ${appSbtiDividerHtml(M.theme)}
      ${bottomBandHtml}
      <div class="sbti-why"><strong>${escHtml(sb.whyLead)}</strong><span>${escHtml(sb.whyLine)}</span></div>`;
  }

  // All pages share one source and only the final page bears the signature.
  if (M.hideLetter) return "";
  const L = M[cardId] || M.letter;
  const continuation = cardId !== "letter";
  const paras = (L.paragraphs && L.paragraphs.length ? L.paragraphs : [L.text || ""]).filter(Boolean);
  let cursor = 0;
  const body = paras.map(p => {
    const start = L.text.indexOf(p, cursor);
    cursor = start + p.length;
    const runs = letterRuns(p, start, L.emphasis).map(run => run.style
      ? `<span class="lt-${run.style}">${escHtml(run.text)}</span>` : escHtml(run.text));
    return `<p>${runs.join("")}</p>`;
  }).join("");
  const isDense = L.hasPage2 || paras.length >= 2 || (L.text || "").length > 165;
  const footHtml = L.hasPage2
    ? `<div class="lt-cont-foot"><button class="lt-cont-btn" type="button" data-jump-card="${escHtml(L.nextId)}">${escHtml(L.pageLabel || (M.isEn ? "CONT'D · 1 / 2 →" : "续下页 · 1 / 2 →"))}</button></div>`
    : `<div class="lt-foot">
        <div class="lt-sign-wrap">
          <div class="lt-sign">${escHtml(L.sign)}</div>
          <div class="lt-date">${escHtml(L.date)}</div>
        </div>
        <span class="lt-seal-wrap">${appSquareSealSvg(L.sealLines, 44, -8, "sq-seal lt-seal", M.theme)}</span>
      </div>`;
  return `
    <div class="lt-head${continuation ? " is-cont" : ""}">
      <div class="lt-avatar${continuation ? " is-sm" : ""}">${iconSvg(L.harnessId, continuation ? 22 : 30)}</div>
      <div class="lt-title-wrap">
        <h2 class="lt-title${continuation ? " is-sm" : ""}" data-fitw>${escHtml(L.title)}</h2>
        <div class="lt-from${L.emphasis ? " is-sample" : ""}">${escHtml(L.from)}</div>
      </div>
      ${continuation ? "" : appPostmarkSvg(M.year, L.postmarkSub)}
    </div>
    <div class="lt-rule"></div>
    <div class="lt-body${isDense ? " is-multi" : ""}">${body}</div>
    ${footHtml}`;
}

function appRenderSkinDecorHtml(cardId, M) {
  const spec = getSkinSpec(M.theme);
  const hooks = getThemeHooks(spec.id);
  if (hooks?.dom?.renderCardDecor) return hooks.dom.renderCardDecor(cardId, M);
  if (spec.id === "ink") {
    const hd = getViewHeader(M, cardId);
    return `<div class="term-titlebar" aria-hidden="true">
      <span class="term-dots"><i class="d-r"></i><i class="d-y"></i><i class="d-g"></i></span>
      <span class="term-win">${escHtml(hd.windowTitle)}</span>
      <span class="term-dim">80×24</span>
    </div>`;
  }
  return "";
}

function appRenderCardHeadHtml(cardId, M) {
  const hd = getViewHeader(M, cardId);
  const hooks = getThemeHooks(M.theme);
  if (hooks?.dom?.renderCardHead) return hooks.dom.renderCardHead(hd, cardId, M);
  return `<header class="card-head">
    <span class="card-no">${escHtml(hd.noText)}</span>
    <span class="card-kicker">${escHtml(hd.kickerText)}</span>
    <span class="card-mark">${escHtml(hd.rightText)}</span>
  </header>`;
}

function appRenderCardHtml(cardId, M, { anim = false } = {}) {
  const footLeft = M.theme === "ink" && !M.isDemo ? `-- ${M.footLeft} --` : M.footLeft;
  return `
    <div class="card-frame" data-card-id="${cardId}">
      <article class="story-card card-${cardId}${anim ? " is-anim" : ""}" data-card-id="${cardId}">
        ${appRenderSkinDecorHtml(cardId, M)}
        ${appRenderCardHeadHtml(cardId, M)}
        <div class="card-body">${appRenderBody(cardId, M)}</div>
        <footer class="card-foot">
          <span>${escHtml(footLeft)}</span>
          ${M.footRight ? `<span class="wm">${escHtml(M.footRight)}</span>` : "<span></span>"}
        </footer>
      </article>
    </div>
  `;
}

/* ---------------- Fit & scale: layout is fixed at 540×720, then scaled like an image ---------------- */

function appFitCard(card) {
  card.querySelectorAll("[data-fitw]").forEach((el) => {
    el.style.fontSize = "";
    el.style.textOverflow = "clip";
    let size = parseFloat(getComputedStyle(el).fontSize);
    let guard = 0;
    while (el.scrollWidth > el.clientWidth + 0.5 && size > 12 && guard++ < 80) {
      size -= 1.5;
      el.style.fontSize = `${size}px`;
    }
    el.style.textOverflow = "";
  });
  const body = card.querySelector(".card-body");
  card.classList.remove("is-tight");
  card.style.setProperty("--x", "0px");
  const cs = getComputedStyle(body);
  const avail = () => body.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const contentH = () => {
    const kids = body.children;
    if (!kids.length) return 0;
    const first = kids[0];
    const last = kids[kids.length - 1];
    return last.offsetTop + last.offsetHeight - first.offsetTop;
  };
  const steps = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7];
  let fits = false;
  for (const f of steps) {
    card.style.setProperty("--f", String(f));
    if (contentH() <= avail() + 0.5) {
      fits = true;
      break;
    }
  }
  if (!fits) {
    card.classList.add("is-tight");
    return;
  }
  const gaps = Math.max(1, body.children.length - 1);
  const extra = Math.min(22, Math.max(0, (avail() - contentH()) / gaps));
  card.style.setProperty("--x", `${extra.toFixed(2)}px`);
}

function appScaleFrames(root) {
  if (!root) return;
  root.querySelectorAll(".card-frame").forEach((frame) => {
    const card = frame.firstElementChild;
    const k = frame.clientWidth / CARD_W;
    if (k > 0) card.style.transform = `scale(${k})`;
  });
}

function appLayoutCards(root) {
  if (!root) return;
  root.querySelectorAll(".story-card").forEach(appFitCard);
  appScaleFrames(root);
}

/* ---------------- Slot-machine easeOutExpo count-up (stageView ONLY) ---------------- */

function appParseCountTarget(raw) {
  const s = String(raw || "").trim();
  const m = s.match(/^([^\d\-]*?)(\d[\d,]*(?:\.\d+)?)(.*)$/);
  if (!m) return null;
  const [, prefix, numPart, suffix] = m;
  const clean = numPart.replace(/,/g, "");
  const val = Number(clean);
  if (!Number.isFinite(val) || val <= 1) return null;
  const dotIdx = clean.indexOf(".");
  const decimals = dotIdx >= 0 ? clean.length - dotIdx - 1 : 0;
  const useComma = numPart.includes(",");
  return { raw: s, prefix, val, decimals, useComma, suffix };
}

function appFormatCountVal(spec, progress) {
  if (progress >= 1) return spec.raw;
  const cur = spec.val * progress;
  let numStr;
  if (spec.decimals > 0) {
    const fixed = cur.toFixed(spec.decimals);
    if (spec.useComma) {
      const [iPart, dPart] = fixed.split(".");
      numStr = `${Number(iPart).toLocaleString("en-US")}.${dPart}`;
    } else {
      numStr = fixed;
    }
  } else {
    const rounded = Math.round(cur);
    numStr = spec.useComma ? rounded.toLocaleString("en-US") : String(rounded);
  }
  return `${spec.prefix}${numStr}${spec.suffix}`;
}

function appRunStageCountUp(stageEl) {
  if (appCountUpRaf) {
    cancelAnimationFrame(appCountUpRaf);
    appCountUpRaf = 0;
  }
  if (!stageEl || appPrefersReducedMotion()) return;
  const items = [];
  stageEl.querySelectorAll("[data-countup]").forEach((el) => {
    const spec = appParseCountTarget(el.textContent);
    if (spec) items.push({ el, spec });
  });
  if (!items.length) return;

  const dur = 500;
  const t0 = performance.now();
  const step = (now) => {
    const rawT = Math.min(1, Math.max(0, (now - t0) / dur));
    const eased = rawT >= 1 ? 1 : 1 - Math.pow(2, -10 * rawT);
    for (const it of items) {
      it.el.textContent = appFormatCountVal(it.spec, eased);
    }
    if (rawT < 1) {
      appCountUpRaf = requestAnimationFrame(step);
    } else {
      appCountUpRaf = 0;
    }
  };
  appCountUpRaf = requestAnimationFrame(step);
}

/* ---------------- Bilingual Chrome Sync ---------------- */

/** Page-level desk backdrop decoration (delegated to registered theme hooks). */
function appSyncDeskDecor() {
  const host = document.getElementById("deskDecor");
  if (!host) return;
  const hooks = getThemeHooks(appState.theme);
  if (hooks?.dom?.syncDeskDecor) {
    if (host.dataset.themeBuilt !== appState.theme) {
      host.innerHTML = "";
      delete host.dataset.built;
      hooks.dom.syncDeskDecor(host);
      host.dataset.themeBuilt = appState.theme;
    }
    return;
  }
  host.innerHTML = "";
  delete host.dataset.built;
  delete host.dataset.themeBuilt;
}

/* ---------------- Stability Lab & About Dialogs ---------------- */

function appEvalWorst(items) {
  if (!items?.length) return "idle";
  return items.reduce((w, it) => ((APP_EVAL_RANK[it.status] ?? 2) < (APP_EVAL_RANK[w] ?? 2) ? it.status : w), "green");
}

function appCheckup() {
  return appHasDemoPa() && appState.includePa ? appState.paSummary.demoCheckup : appState.checkup;
}

function appSyncEvalLed(M) {
  const btn = document.getElementById("evalOpenBtn");
  if (btn) btn.dataset.status = checkupWorstStatus(appCheckup(), M.eval?.items);
}

function appRenderEvalModal(M) {
  const evalDocEl = document.getElementById("evalDoctorMascot");
  if (evalDocEl && !evalDocEl.getAttribute("src")) evalDocEl.src = DOCTOR_MASCOT_DATA_URI;

  renderCheckupWorkbench({
    checkup: appCheckup(),
    isEn: M.isEn,
  });

  const ev = M.eval || { title: M.isEn ? "Agent Checkup" : "Agent 体检", sampleText: "", items: [], matrix: [], footNote: "" };
  const isEn = M.isEn;
  const items = ev.items || [];
  const counts = { green: 0, yellow: 0, red: 0 };
  items.forEach((it) => { counts[it.status] = (counts[it.status] || 0) + 1; });
  const L = isEn
    ? { green: "Healthy", yellow: "Watch", red: "Alert", n: (k) => fmtPlural(k, "metric"), m: (k) => fmtPlural(k, "agent") }
    : { green: "正常", yellow: "关注", red: "异常", n: (k) => `${k} 项`, m: (k) => `${k} 端` };

  document.getElementById("evalKicker").textContent = isEn
    ? `Agent Checkup · ${M.exactRange}`
    : `Agent 体检初诊 · ${M.exactRange}`;
  document.getElementById("evalTitle").textContent = ev.title;
  document.getElementById("evalSample").textContent = [M.demoLabel, ev.sampleText].filter(Boolean).join(" · ");
  document.getElementById("evalSummary").innerHTML = ["green", "yellow", "red"]
    .filter((k) => counts[k])
    .map((k) => `<span class="lab-chip"><i class="lab-led" data-status="${k}"></i>${L[k]} <b>${counts[k]}</b></span>`)
    .join("");
  document.getElementById("evalMetricsTitle").textContent = isEn ? "Key metrics" : "核心指标";
  document.getElementById("evalMetricsCount").textContent = L.n(items.length);
  document.getElementById("evalMetrics").innerHTML = items
    .map(
      (it) => `
      <li class="lab-m" data-status="${escHtml(it.status)}">
        <i class="lab-led" aria-hidden="true"></i>
        <span class="lab-m-name">${escHtml(it.label)}</span>
        <span class="lab-m-val">${escHtml(it.value)}</span>
        <span class="lab-m-diag">${escHtml(it.diag)} · <em>${escHtml(it.fix)}</em></span>
        <span class="lab-m-ref">${escHtml(it.ref)}</span>
      </li>`
    )
    .join("");

  const matrix = ev.matrix || [];
  document.getElementById("evalMatrixSec").hidden = !matrix.length;
  document.getElementById("evalMatrixTitle").textContent = ev.matrixLabel || (isEn ? "Per-agent matrix" : "多端工况");
  document.getElementById("evalMatrixCount").textContent = matrix.length ? L.m(matrix.length) : "";
  document.getElementById("evalColAgent").textContent = "Agent";
  document.getElementById("evalColTpt").textContent = isEn ? "Throughput · P90" : "吞吐 · P90";
  document.getElementById("evalColRw").textContent = isEn ? "Rework" : "返工";
  document.getElementById("evalColRole").textContent = isEn ? "Role" : "角色";
  document.getElementById("evalMatrix").innerHTML = matrix
    .map(
      (m) => `
      <tr>
        <td>${iconSvg(resolveAgentIconId(m.id), 14, { className: "mini-ic" })}${escHtml(m.name)}</td>
        <td class="num">${escHtml(m.tpt)} · ${escHtml(m.p90)}</td>
        <td class="num">${escHtml(m.rework)}</td>
        <td><span class="lab-role">${escHtml(m.role)}</span></td>
      </tr>`
    )
    .join("");
  document.getElementById("evalFoot").textContent = ev.footNote || "";
  document.getElementById("evalCopyMdBtn").textContent = isEn ? "Copy Markdown" : "复制 Markdown 报告";
  document.getElementById("evalExportPngBtn").textContent = isEn ? "Export PNG" : "导出体检图 PNG";
  document.getElementById("evalCloseBtn").setAttribute("aria-label", isEn ? "Close" : "关闭");
}

function appEvalMarkdown(M) {
  const ev = M.eval || { title: "Agent Checkup", sampleText: "", items: [], matrix: [], footNote: "" };
  const dot = { green: "🟢", yellow: "🟡", red: "🔴" };
  const H = M.isEn
    ? { m: "Metric", v: "Value", r: "Ref", d: "Diagnosis", a: "Agent", t: "Throughput · P90", w: "Rework", ro: "Role" }
    : { m: "指标", v: "数值", r: "参考", d: "诊断与建议", a: "Agent", t: "吞吐 · P90", w: "返工", ro: "角色" };
  const esc = (s) => String(s ?? "").replace(/\|/g, "\\|");
  const sep = M.isEn ? "; " : "；";
  const lines = [
    `# ${ev.title} · ${M.exactRange}`,
    "",
    `> ${esc(ev.sampleText)}`,
    "",
    `| | ${H.m} | ${H.v} | ${H.r} | ${H.d} |`,
    "|:-:|:--|--:|:--|:--|",
    ...(ev.items || []).map((it) => `| ${dot[it.status] || ""} | ${esc(it.label)} | ${esc(it.value)} | ${esc(it.ref)} | ${esc(it.diag)}${sep}${esc(it.fix)} |`),
  ];
  if (ev.matrix?.length) {
    lines.push(
      "",
      `## ${ev.matrixLabel || (M.isEn ? "Per-agent matrix" : "多端工况")}`,
      "",
      `| ${H.a} | ${H.t} | ${H.w} | ${H.ro} |`,
      "|:--|--:|--:|:--|",
      ...ev.matrix.map((m) => `| ${esc(m.name)} | ${esc(m.tpt)} · ${esc(m.p90)} | ${esc(m.rework)} | ${esc(m.role)} |`)
    );
  }
  if (ev.footNote) lines.push("", `_${esc(ev.footNote)}_`);
  return lines.join("\n");
}

function appSyncAboutModal(M) {
  const isEn = M.isEn;
  const langKey = isEn ? "en" : "zh";
  const active = appActiveViewState();
  const summary = active.summary || {};
  const narrative = active.narrative || {};
  const cov = summary.coverage || {};
  const hasCustomForLang = Boolean(
    narrative?.i18n?.[langKey] && Object.keys(narrative.i18n[langKey]).length > 0
  ) || Boolean(
    !narrative?.i18n && narrative?.tones && (narrative.defaultLang || "zh") === langKey
  );
  const rawAuthor = hasCustomForLang
    ? narrative?.authorModel || (isEn ? "Built-in rules" : "本地规则模板")
    : isEn ? "Built-in fallback" : "本地规则兜底";
  const dispAuthor =
    rawAuthor === "本机直出"
      ? isEn ? "Built-in rules" : "本地规则模板"
      : rawAuthor === "本地默认文案"
        ? isEn ? "Local Default Copy" : "本地默认文案"
        : rawAuthor === "pending"
          ? isEn ? "Pending Agent Draft" : "待执笔"
          : rawAuthor === "演示示例 / Demo"
            ? isEn ? "Demo preset" : "演示示例"
            : rawAuthor;
  const devCount = Number(cov.deviceCount || 1);
  const sourcesTextEn = M.isDemo ? "Fictional data · no device scan" : devCount > 1
    ? `Local Agents (merged across ${devCount} devices)`
    : "Local Agents";
  const sourcesTextZh = M.isDemo ? "虚构示例 · 未读取你的本机记录" : devCount > 1
    ? `本机 Agent（合并自 ${devCount} 台设备）`
    : "本机 Agent";
  const rangeStr = M.exactRange || (cov.firstDate && cov.lastDate ? `${cov.firstDate} ~ ${cov.lastDate}` : M.year);

  document.getElementById("aboutKicker").textContent = "ABOUT";
  document.getElementById("aboutTitle").textContent = isEn ? "About" : "关于";
  document.getElementById("aboutCloseBtn").setAttribute("aria-label", isEn ? "Close" : "关闭");
  document.getElementById("aboutReportH").innerHTML = `<span>${isEn ? "About this report" : "关于这份报告"}</span><span id="aboutVersion">${APP_VERSION}</span>`;
  document.getElementById("aboutMeta").innerHTML = isEn
    ? `
      <dt>Range</dt><dd><code>${escHtml(rangeStr)}</code></dd>
      <dt>Writer</dt><dd>${escHtml(dispAuthor)}</dd>
      <dt>Sources</dt><dd>${escHtml(sourcesTextEn)}</dd>
    `
    : `
      <dt>统计周期</dt><dd><code>${escHtml(rangeStr)}</code></dd>
      <dt>文案执笔</dt><dd>${escHtml(dispAuthor)}</dd>
      <dt>数据来源</dt><dd>${escHtml(sourcesTextZh)}</dd>
    `;

  document.getElementById("aboutPrivacyH").innerHTML = `<span>${isEn ? "Privacy" : "隐私说明"}</span>`;
  const demoNotice = M.isDemo ? (isEn
    ? "This story and its data are fictional. The demo does not read your device. "
    : "这里的数据和故事均为虚构，演示不会读取你的本机记录。") : "";
  document.getElementById("aboutPrivacy").textContent = demoNotice + (isEn
    ? "Scanning and analysis run locally. An optional letter uses only the material you approve. How it is processed depends on your model and host. An online provider may receive that material. Hiding the letter removes it from view, images and videos. The original HTML still contains it."
    : "扫描和统计在本机完成。写信只使用你同意提供的材料，处理方式取决于所选模型和宿主。使用联网模型时，服务商可能收到这些材料。隐藏回信只影响页面展示、图片和视频导出，原始 HTML 仍含正文。");

  const audioBank = getVideoAudioBankSummary();
  const soundtrackNoteEn = audioBank.isLightweight
    ? `${audioBank.count} built-in mastered offline tracks (${audioBank.tracks.map((t) => t.en).join(" + ")}) by ${audioBank.artists.join(" · ")} (${audioBank.licenses.join(" / ")}) + local audio import.`
    : "8 built-in offline tracks by Josh Woodward · Jason Shaw (Audionautix) · Kevin MacLeod (CC-BY 4.0 / 3.0).";
  const soundtrackNoteZh = audioBank.isLightweight
    ? `${audioBank.count} 首离线原母带 CC-BY 配乐（${audioBank.tracks.map((t) => t.zh).join(" + ")}）署名：${audioBank.artists.join(" · ")}（${audioBank.licenses.join(" / ")}），并支持本地自定义音频导入。`
    : "8 首离线 CC-BY 实录配乐署名：Josh Woodward · Jason Shaw (Audionautix) · Kevin MacLeod（CC-BY 4.0 / 3.0）。";

  document.getElementById("aboutCaliberH").innerHTML = `<span>${isEn ? "How it's calculated" : "统计说明"}</span>`;
  document.getElementById("aboutCaliber").innerHTML = isEn
    ? `
      <dt>Agent share</dt><dd>Sessions plus user turns divided by the total across clients. Model shares use new tokens, or reply counts when token data is absent.</dd>
      <dt>Tokens</dt><dd>Recorded uncached input + cache writes + output. Cache reads are excluded. Some clients only report turns.</dd>
      <dt>Cost</dt><dd>Estimated at offline reference rates, including cache reads. Family rates are marked and unknown models are excluded. Your bill may differ.</dd>
      <dt>Active hours</dt><dd>Each burst starts with two minutes. We add gaps up to 15 minutes across clients. This includes agent activity.</dd>
      <dt>Tools & Skills</dt><dd>${escHtml(M.toolkit.note)}</dd>
      <dt>Agent Checkup</dt><dd>Correction keyword hits, P90 tool-chain length and short sessions. Keyword hits cannot establish actual rework. Sample sizes appear in the Agent Checkup panel.</dd>
      <dt>Soundtracks</dt><dd>${escHtml(soundtrackNoteEn)}</dd>
    `
    : `
      <dt>榜单占比</dt><dd>搭子按会话数与用户轮次之和计算占比。模型按新增 Token 计算，完全没有 Token 时使用回复次数。</dd>
      <dt>Token 用量</dt><dd>日志可见的非缓存输入、缓存写入和输出之和，不含缓存读取。部分客户端只记录轮次。</dd>
      <dt>金额</dt><dd>按离线 API 参考价估计，含缓存读取费用。系列参考价会标明，缺价模型跳过，人民币按 1 美元折合 7.25 元。实际账单可能不同。</dd>
      <dt>估算活跃时长</dt><dd>合并各端时间线，每段先计 2 分钟，再累加不超过 15 分钟的相邻间隔。包含助手活动，不能当作工时。</dd>
      <dt>工具与技能</dt><dd>${escHtml(M.toolkit.note)}</dd>
      <dt>Agent 体检</dt><dd>按文字匹配纠偏词，不能据此判断实际返工次数或花费。工具链长度和短会话占比见「Agent 体检」。</dd>
      <dt>内置配乐</dt><dd>${escHtml(soundtrackNoteZh)}</dd>
    `;

  const repoTextEl = document.getElementById("aboutRepoText");
  if (repoTextEl) repoTextEl.textContent = isEn ? "View source on GitHub" : "在 GitHub 查看源码";
  const authorA = document.getElementById("aboutAuthorLink");
  if (authorA) {
    if (APP_AUTHOR_URL) authorA.href = APP_AUTHOR_URL;
    else authorA.hidden = true;
  }
  const repoA = document.getElementById("aboutRepoLink");
  if (repoA) {
    if (APP_REPO_URL) repoA.href = APP_REPO_URL;
    else repoA.hidden = true;
  }
  const footRepo = document.getElementById("repoLink");
  if (footRepo) {
    if (APP_REPO_URL) {
      footRepo.href = APP_REPO_URL;
      footRepo.setAttribute("aria-label", isEn ? "GitHub repository" : "GitHub 仓库");
    } else {
      footRepo.hidden = true;
    }
  }
}

function appRenderPosterModal(M, modeOverride = null, { inspectCardId = null } = {}) {
  const isEn = M.isEn;
  const validModes = ["poster", "wide", "receipt", "current", "sbti", "all", "inspect"];
  const mode = validModes.includes(modeOverride) ? modeOverride : (validModes.includes(appState.posterMode) ? appState.posterMode : "poster");
  appState.posterMode = mode;
  if (mode === "inspect" && inspectCardId) appState.posterInspectCardId = inspectCardId;

  const skinLabel = (isEn ? SKIN_LABELS.en : SKIN_LABELS.zh)[appState.theme] || appState.theme;
  const deck = M.deck || appGetDeck();
  const dlg = document.getElementById("posterModal");
  if (dlg) {
    dlg.classList.toggle("is-wide", mode === "wide");
    dlg.classList.toggle("is-receipt", mode === "receipt");
    dlg.classList.toggle("is-card", mode === "current" || mode === "sbti" || mode === "inspect");
    dlg.classList.toggle("is-gallery", mode === "all");
  }

  const showFormatTabs = mode === "poster" || mode === "wide" || mode === "receipt";
  const tabWrap = document.getElementById("posterModeControl");
  if (tabWrap) {
    tabWrap.hidden = !showFormatTabs;
    tabWrap.setAttribute("aria-label", isEn ? "Single-image format" : "单图格式");
  }
  const backBtn = document.getElementById("posterBackBtn");
  if (backBtn) {
    backBtn.hidden = mode !== "inspect";
    backBtn.textContent = isEn ? `← All ${deck.length} cards` : `← 返回全套 ${deck.length} 张`;
  }

  const tabLabels = isEn
    ? { poster: "9:16 Poster", wide: "16:9 Bento", receipt: "58mm Receipt" }
    : { poster: "9:16 海报", wide: "16:9 战报", receipt: "58mm 小票" };
  document.querySelectorAll("#posterModeControl .seg-btn").forEach((btn) => {
    const k = btn.dataset.mode;
    if (tabLabels[k]) btn.textContent = tabLabels[k];
    const on = k === mode;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-selected", on ? "true" : "false");
  });

  const viewState = appActiveViewState();
  const host = document.getElementById("posterPreviewHost");
  const dlBtn = document.getElementById("posterDownloadBtn");
  const copyCapBtn = document.getElementById("posterCopyCaptionBtn");
  if (copyCapBtn) copyCapBtn.textContent = isEn ? "Copy share summary" : "复制晒单摘要";
  document.getElementById("posterCloseBtn").setAttribute("aria-label", isEn ? "Close" : "关闭");
  document.getElementById("posterStatus").textContent = "";
  if (dlBtn && !appState.posterBatchDownloading) dlBtn.disabled = false;

  if (mode === "all") {
    const slug = viewState.summary?.period?.fileSlug || viewState.summary?.year || String(new Date().getFullYear());
    const items = deck.map((id, i) => {
      const no = String(i + 1).padStart(2, "0");
      const hd = getViewHeader(M, id, deck);
      const canvas = renderCardToCanvas(id, viewState);
      return { id, no, kicker: hd.summaryKicker, canvas };
    });
    appState.lastAllCardCanvases = items;
    appState.lastPosterCanvas = null;

    document.getElementById("posterKicker").textContent = `${isEn ? "FULL DECK" : "全套卡片"} · 3:4 × ${deck.length} · ${skinLabel}`;
    document.getElementById("posterTitle").textContent = isEn ? `All ${deck.length} Cards Preview` : `全套 ${deck.length} 张预览`;
    document.getElementById("posterNote").textContent = isEn
      ? `${deck.length} × 1080×1440 PNG · Click any card to inspect or save one`
      : `共 ${deck.length} 张 1080×1440 PNG · 点击卡片可放大或单独下载`;
    if (dlBtn) dlBtn.textContent = isEn ? `Download all ${deck.length} PNGs` : `确认下载全套 ${deck.length} 张 PNG`;

    const grid = document.createElement("div");
    grid.className = "poster-grid";
    for (const item of items) {
      const fig = document.createElement("figure");
      fig.className = "poster-grid-item";

      const thumbBtn = document.createElement("button");
      thumbBtn.type = "button";
      thumbBtn.className = "poster-grid-thumb";
      thumbBtn.title = isEn ? `Inspect card ${item.no}` : `放大查看第 ${item.no} 张`;
      thumbBtn.setAttribute("aria-label", isEn ? `Inspect card ${item.no}: ${item.kicker}` : `放大查看第 ${item.no} 张：${item.kicker}`);
      thumbBtn.appendChild(item.canvas);
      thumbBtn.addEventListener("click", () => {
        appRenderPosterModal(buildViewModel(appActiveViewState()), "inspect", { inspectCardId: item.id });
      });

      const cap = document.createElement("figcaption");
      cap.className = "poster-grid-cap";
      const lbl = document.createElement("span");
      lbl.className = "poster-grid-lbl";
      lbl.innerHTML = `<b>${escHtml(item.no)}</b><span>${escHtml(item.kicker)}</span>`;

      const oneDl = document.createElement("button");
      oneDl.type = "button";
      oneDl.className = "poster-grid-dl";
      const dlTitle = isEn ? `Download card ${item.no} PNG` : `单独下载第 ${item.no} 张 PNG`;
      oneDl.title = dlTitle;
      oneDl.setAttribute("aria-label", dlTitle);
      oneDl.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" /></svg>`;
      oneDl.addEventListener("click", () => {
        appDownloadCanvas(viewState, item.canvas, `silicon-buddy-${slug}-${viewState.theme}-${item.no}-${item.id}.png`);
        const st = document.getElementById("posterStatus");
        const msg = isEn ? `Saved card ${item.no}` : `已保存第 ${item.no} 张`;
        if (st) {
          st.textContent = msg;
          setTimeout(() => { if (st.textContent === msg) st.textContent = ""; }, 2200);
        }
        appFlashStatus(document.getElementById("exportStatus"), isEn ? `Saved card ${item.no} (${item.kicker})` : `已导出第 ${item.no} 张（${item.kicker}）`);
      });

      cap.append(lbl, oneDl);
      fig.append(thumbBtn, cap);
      grid.appendChild(fig);
    }

    host.innerHTML = "";
    host.appendChild(grid);
    return;
  }

  let canvas;
  if (mode === "wide") {
    canvas = renderWideBentoCanvas(viewState);
    document.getElementById("posterKicker").textContent = `${isEn ? "WIDE BENTO" : "横版战报"} · 16:9 · ${skinLabel}`;
    document.getElementById("posterTitle").textContent = isEn ? "16:9 Wide Bento Preview" : "16:9 横版战报预览";
    document.getElementById("posterNote").textContent = isEn ? "16:9 · 1920×1080 PNG" : "16:9 · 1920×1080 PNG · 适配 X / B站横图";
    if (dlBtn) dlBtn.textContent = isEn ? "Download 16:9 Bento PNG" : "下载 16:9 横版战报";
  } else if (mode === "receipt") {
    canvas = renderLongReceiptCanvas(viewState);
    document.getElementById("posterKicker").textContent = `${isEn ? "LONG RECEIPT" : "连打长小票"} · 58mm`;
    document.getElementById("posterTitle").textContent = isEn ? "58mm Long Receipt Preview" : "58mm 连打长小票预览";
    document.getElementById("posterNote").textContent = isEn
      ? `58mm · ${canvas.width}×${canvas.height} PNG · Scroll to inspect`
      : `58mm · ${canvas.width}×${canvas.height} PNG · 可上下滚动查看`;
    if (dlBtn) dlBtn.textContent = isEn ? "Download Long Receipt PNG" : "下载连打长小票 PNG";
  } else if (mode === "current") {
    const idx = Math.max(0, Math.min(deck.length - 1, appState.activeIndex));
    const cardId = deck[idx] || deck[0];
    const cardNo = String(idx + 1).padStart(2, "0");
    const hd = getViewHeader(M, cardId, deck);
    canvas = renderCardToCanvas(cardId, viewState);
    document.getElementById("posterKicker").textContent = `${isEn ? "CURRENT CARD" : "当前卡片"} · ${cardNo}/${String(deck.length).padStart(2, "0")} · 3:4 · ${skinLabel}`;
    document.getElementById("posterTitle").textContent = hd.summaryKicker;
    document.getElementById("posterNote").textContent = isEn ? "3:4 · 1080×1440 PNG · Local render" : "3:4 · 1080×1440 PNG · 本地渲染";
    if (dlBtn) dlBtn.textContent = isEn ? "Download Current Card PNG" : "下载当前卡片 PNG";
  } else if (mode === "sbti") {
    canvas = renderCardToCanvas("sbti", viewState);
    document.getElementById("posterKicker").textContent = `${isEn ? "SBTI VERDICT" : "SBTI 鉴定卡"} · 3:4 · ${skinLabel}`;
    document.getElementById("posterTitle").textContent = isEn ? "SBTI Verdict Card Preview" : "SBTI 鉴定卡预览";
    document.getElementById("posterNote").textContent = M.sbti?.code
      ? `3:4 · 1080×1440 PNG · ${M.sbti.code} · ${M.sbti.title}`
      : (isEn ? "3:4 · 1080×1440 PNG · Local render" : "3:4 · 1080×1440 PNG · 本地渲染");
    if (dlBtn) dlBtn.textContent = isEn ? "Download SBTI Card PNG" : "下载 SBTI 鉴定卡 PNG";
  } else if (mode === "inspect") {
    const cardId = deck.includes(appState.posterInspectCardId) ? appState.posterInspectCardId : deck[0];
    const idx = Math.max(0, deck.indexOf(cardId));
    const cardNo = String(idx + 1).padStart(2, "0");
    const hd = getViewHeader(M, cardId, deck);
    canvas = renderCardToCanvas(cardId, viewState);
    document.getElementById("posterKicker").textContent = `${isEn ? "CARD PREVIEW" : "单卡放大预览"} · ${cardNo}/${String(deck.length).padStart(2, "0")} · 3:4 · ${skinLabel}`;
    document.getElementById("posterTitle").textContent = hd.summaryKicker;
    document.getElementById("posterNote").textContent = isEn ? "3:4 · 1080×1440 PNG · Local render" : "3:4 · 1080×1440 PNG · 本地渲染";
    if (dlBtn) dlBtn.textContent = isEn ? `Download Card ${cardNo} PNG` : `下载第 ${cardNo} 张 PNG`;
  } else {
    canvas = renderMomentsPosterCanvas(viewState);
    document.getElementById("posterKicker").textContent = `${isEn ? "SUMMARY POSTER" : "汇总海报"} · 9:16 · ${skinLabel}`;
    document.getElementById("posterTitle").textContent = isEn ? "Summary Poster Preview" : "汇总海报预览";
    document.getElementById("posterNote").textContent = isEn ? "9:16 · 1080×1920 PNG · Local render" : "9:16 · 1080×1920 PNG · 本地渲染";
    if (dlBtn) dlBtn.textContent = isEn ? "Download Poster PNG" : "下载汇总海报 PNG";
  }

  appState.lastPosterCanvas = canvas;
  host.innerHTML = "";
  host.appendChild(canvas);
}

function appSyncVideoMusicUi(isEn) {
  const select = document.getElementById("videoMusicSelect");
  const listEl = document.getElementById("vmMusicList");
  const soundOn = Boolean(document.getElementById("videoSoundToggle")?.checked);
  if (listEl) listEl.classList.toggle("is-muted", !soundOn);

  const bankInfo = getVideoAudioBankSummary();
  const availTracks = VIDEO_MUSIC_TRACKS.filter(
    (t) => t.id === "auto" || Boolean(getVideoTrackInfo(t.id, appState.theme))
  );
  const autoResolved = getVideoMusicLabel("auto", appState.theme, isEn);
  const isValidMusic =
    appState.videoMusic === "auto" ||
    (appState.videoMusic === "custom" && Boolean(appState.customAudioBuffer)) ||
    availTracks.some((t) => t.id === appState.videoMusic && t.id !== "auto");
  const wantVal = isValidMusic ? (appState.videoMusic || "auto") : "auto";
  appState.videoMusic = wantVal;

  const opts = availTracks.map((t) => {
    const info = getVideoTrackInfo(t.id, appState.theme);
    const bpmText = info?.bpm ? `${Math.round(info.bpm)} BPM` : "";
    const shortTitle = info?.title ? info.title.replace(/\s*\(Instrumental\)\s*/i, "").trim() : "";
    if (t.id === "auto") {
      return {
        id: "auto",
        name: isEn ? t.en : t.zh,
        selectLabel: isEn ? `${t.en} (${autoResolved})` : `${t.zh}（${autoResolved}）`,
        sub: autoResolved,
        bpm: bpmText,
        wide: true,
      };
    }
    return {
      id: t.id,
      name: isEn ? t.en : t.zh,
      selectLabel: isEn ? t.en : t.zh,
      sub: shortTitle,
      bpm: bpmText,
      wide: false,
    };
  });
  if (appState.customAudioBuffer) {
    const customLbl = getVideoMusicLabel("custom", appState.theme, isEn, appState.customAudioName);
    opts.push({
      id: "custom",
      name: isEn ? "Local audio" : "本地自定义音乐",
      selectLabel: customLbl,
      sub: appState.customAudioName || customLbl,
      bpm: isEn ? "LOCAL" : "本地",
      wide: true,
    });
  }

  if (select) {
    select.innerHTML = opts.map((o) => `<option value="${escHtml(o.id)}">${escHtml(o.selectLabel)}</option>`).join("");
    select.value = wantVal;
    select.setAttribute("aria-label", isEn ? "Music style" : "配乐风格");
  }

  if (listEl) {
    const disabledAttr = appState.recording ? " disabled" : "";
    listEl.setAttribute("aria-label", isEn ? "Choose soundtrack" : "选择配乐");
    listEl.innerHTML = opts
      .map((o) => {
        const active = wantVal === o.id;
        const hasMeta = Boolean(o.sub || o.bpm);
        return `<button class="vm-track${o.wide ? " is-wide" : ""}${active ? " active" : ""}" type="button" role="radio" aria-checked="${active}" data-track="${escHtml(o.id)}"${disabledAttr}>
          <span class="vm-track-top"><span class="vm-track-name">${escHtml(o.name)}</span><i class="vm-track-dot" aria-hidden="true"></i></span>
          ${hasMeta ? `<span class="vm-track-meta"><span class="vm-track-sub">${escHtml(o.sub)}</span>${o.bpm ? `<span class="vm-track-bpm">${escHtml(o.bpm)}</span>` : ""}</span>` : ""}
        </button>`;
      })
      .join("");
  }

  const prevBtn = document.getElementById("videoMusicPreviewBtn");
  if (prevBtn) {
    const playing = appState.videoMusicPreviewing;
    prevBtn.classList.toggle("is-playing", playing);
    prevBtn.disabled = Boolean(appState.recording);
    prevBtn.title = playing ? (isEn ? "Stop preview" : "停止试听") : (isEn ? "Preview 5s" : "试听 5 秒纯音乐");
    prevBtn.setAttribute("aria-label", prevBtn.title);
    const svg = playing
      ? `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="6.5" width="11" height="11" rx="1.5" fill="currentColor" stroke="none" /></svg>`
      : `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none" /></svg>`;
    const lbl = playing ? (isEn ? "Stop" : "停止") : (isEn ? "Preview" : "试听");
    prevBtn.innerHTML = `${svg}<span id="vmAuditionText">${escHtml(lbl)}</span>`;
  }

  const impBtn = document.getElementById("videoMusicImportBtn");
  if (impBtn) {
    impBtn.disabled = Boolean(appState.recording);
    impBtn.title = isEn ? "Import local audio (MP3/WAV/M4A)" : "导入本地音乐 (MP3/WAV/M4A)";
    impBtn.setAttribute("aria-label", impBtn.title);
    const impText = document.getElementById("vmImportText");
    if (impText) impText.textContent = isEn ? "Local file" : "本地音乐";
  }

  const customBar = document.getElementById("videoMusicCustomBar");
  const customNameEl = document.getElementById("videoMusicCustomName");
  const clearBtn = document.getElementById("videoMusicClearBtn");
  if (customBar && customNameEl) {
    const hasCustom = Boolean(appState.customAudioBuffer && appState.customAudioName);
    customBar.classList.toggle("hidden", !hasCustom);
    if (hasCustom) {
      customNameEl.textContent = isEn ? `Audio: ${appState.customAudioName}` : `本地音频：${appState.customAudioName}`;
    }
    if (clearBtn) clearBtn.setAttribute("aria-label", isEn ? "Remove custom audio" : "清除自定义音频");
  }

  const creditEl = document.getElementById("vmMusicCredit");
  if (creditEl) {
    if (bankInfo.isLightweight) {
      const namesZh = bankInfo.tracks.map((t) => t.zh).join(" + ");
      const namesEn = bankInfo.tracks.map((t) => t.en).join(" + ");
      const artistsStr = bankInfo.artists.join(" · ");
      const licStr = bankInfo.licenses.join(" / ");
      const repoDisp = APP_REPO_URL ? APP_REPO_URL.replace(/^https?:\/\//, "") : "";
      const repoLinkHtml = APP_REPO_URL
        ? `<a href="${escHtml(APP_REPO_URL)}" target="_blank" rel="noopener noreferrer">${escHtml(repoDisp)}</a>`
        : "";
      creditEl.innerHTML = isEn
        ? `Lightweight edition bundles ${bankInfo.count} mastered CC-BY tracks (${escHtml(namesEn)}: ${escHtml(artistsStr)}, ${escHtml(licStr)}) + local audio import.${repoLinkHtml ? ` Full free ${bankInfo.fullCount}-track edition on GitHub: ${repoLinkHtml}` : ""}`
        : `轻装版内置 ${bankInfo.count} 首原母带 CC-BY 配乐（${escHtml(namesZh)}：${escHtml(artistsStr)}，${escHtml(licStr)}）+ 本地自定义音频导入${repoLinkHtml ? `；完整 ${bankInfo.fullCount} 首配乐免费开源版见 GitHub：${repoLinkHtml}` : "。"}`;
    } else {
      creditEl.textContent = isEn
        ? "8 built-in CC-BY tracks: Josh Woodward · Jason Shaw (Audionautix) · Kevin MacLeod (CC-BY 4.0 / 3.0)"
        : "内置 8 首 CC-BY 配乐：Josh Woodward · Jason Shaw (Audionautix) · Kevin MacLeod（CC-BY 4.0 / 3.0）";
    }
  }
}

/* ---------------- Bilingual Chrome Sync ---------------- */

function appSyncChromeI18n(M) {
  const isEn = M.isEn;
  const langKey = M.lang;
  const summary = appActiveViewState().summary || {};
  const deck = M.deck || appGetDeck();

  document.documentElement.lang = isEn ? "en" : "zh-CN";
  document.documentElement.setAttribute("data-theme", appState.theme);
  appSyncDeskDecor();
  document.title = summary.isDemo ? (isEn ? "Silicon Buddy Wrapped · Fictional demo" : "硅基搭子 · 虚构演示") : isEn ? `${M.exactRange} · Silicon Buddy` : `${M.exactRange} · 硅基搭子总结`;

  // Topbar
  document.getElementById("app").classList.toggle("is-demo", M.isDemo);
  document.getElementById("brandTitle").textContent = isEn ? "Silicon Buddy" : M.isDemo ? "硅基搭子" : "硅基搭子总结";
  const periodTag = document.getElementById("periodTag");
  periodTag.classList.toggle("is-demo", M.isDemo);
  periodTag.textContent = M.isDemo ? (isEn ? "Fictional · No scan" : "虚构数据 · 未读取本机记录") : M.exactRange;
  const demoTag = document.getElementById("demoTag");
  demoTag.classList.toggle("hidden", !summary.isDemo);
  demoTag.textContent = isEn ? "Demo" : "演示";
  demoTag.title = isEn
    ? "Fictional data and story. This demo never scans your device."
    : "数据与故事均为虚构，未读取你的本机记录";
  const demoGhLink = document.getElementById("demoGhLink");
  const repoHref = document.getElementById("repoLink")?.getAttribute("href") || "";
  if (demoGhLink) {
    const showDemoGh = Boolean(summary.isDemo && /^https?:\/\//i.test(repoHref));
    demoGhLink.classList.toggle("hidden", !showDemoGh);
    if (showDemoGh) {
      demoGhLink.href = repoHref;
      demoGhLink.title = isEn ? "View source on GitHub" : "在 GitHub 查看源码";
    }
  }
  document.getElementById("sideToggleBtn").setAttribute("aria-label", isEn ? "Open settings" : "打开设置");
  document.getElementById("sideCloseBtn").setAttribute("aria-label", isEn ? "Close settings" : "关闭设置");
  document.getElementById("sideScrim").setAttribute("aria-label", isEn ? "Close settings" : "关闭设置");
  document.getElementById("sidebar").setAttribute("aria-label", isEn ? "Export and settings" : "导出与设置");
  document.getElementById("stage").setAttribute("aria-label", isEn ? "Story card preview" : "故事卡预览");
  document.getElementById("evalOpenLabel").textContent = isEn ? "Agent Checkup" : "Agent 体检";

  // Language toggle
  const zhBtn = document.getElementById("langZhBtn");
  const enBtn = document.getElementById("langEnBtn");
  zhBtn.classList.toggle("active", !isEn);
  zhBtn.setAttribute("aria-pressed", String(!isEn));
  enBtn.classList.toggle("active", isEn);
  enBtn.setAttribute("aria-pressed", String(isEn));

  // 3 Tone buttons (compact labels in topbar + group label)
  const toneGroupLbl = document.getElementById("toneGroupLabel");
  if (toneGroupLbl) toneGroupLbl.textContent = isEn ? "Voice" : "文案风格";
  document.getElementById("toneControl").setAttribute("aria-label", isEn ? "Voice" : "文案风格");
  const toneShort = isEn ? APP_TONE_SHORT.en : APP_TONE_SHORT.zh;
  const toneBtnMap = {
    fieldnotes: document.getElementById("toneFieldnotesBtn"),
    telemetry: document.getElementById("toneTelemetryBtn"),
    deadpan: document.getElementById("toneDeadpanBtn"),
  };
  for (const tk of TONE_KEYS) {
    const btn = toneBtnMap[tk];
    if (!btn) continue;
    const on = appState.tone === tk;
    btn.textContent = toneShort[tk];
    btn.title = M.isDemo
      ? (isEn ? "Voice switches update report copy only. The finalized letter stays unchanged." : "切换文风只改统计文案，已定稿回信保持原文")
      : getToneLabel(tk, langKey);
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-pressed", String(on));
  }

  // Dynamic Theme swatches (all 5 built-in Core themes; Palace Red is shown in ZH only)
  const themeGroupLbl = document.getElementById("themeGroupLabel");
  if (themeGroupLbl) themeGroupLbl.textContent = isEn ? "Theme" : "视觉主题";
  const themeCtl = document.getElementById("themeControl");
  if (themeCtl) {
    themeCtl.setAttribute("aria-label", isEn ? "Theme" : "视觉主题");
    const skinLabels = isEn ? SKIN_LABELS.en : SKIN_LABELS.zh;
    const existingIds = [...themeCtl.querySelectorAll(".seg-btn[data-theme]")].map((b) => b.dataset.theme);
    const needRebuild =
      existingIds.length !== APP_SKIN_IDS.length || existingIds.some((id, idx) => id !== APP_SKIN_IDS[idx]);
    if (needRebuild) {
      themeCtl.innerHTML = APP_SKIN_IDS.map((sk) => {
        const lbl = skinLabels[sk] || sk;
        const on = appState.theme === sk;
        return `<button class="seg-btn swatch-btn${on ? " active" : ""}" type="button" data-theme="${escHtml(sk)}" title="${escHtml(lbl)}" aria-label="${escHtml(lbl)}" aria-pressed="${on}"><i class="swatch-dot ${escHtml(sk)}" aria-hidden="true"></i><span class="swatch-name">${escHtml(lbl)}</span></button>`;
      }).join("");
    }
    themeCtl.querySelectorAll(".seg-btn[data-theme]").forEach((btn) => {
      const sk = btn.dataset.theme;
      const lbl = skinLabels[sk] || sk;
      const on = appState.theme === sk;
      const hideGuofeng = isEn && sk === "guofeng";
      btn.title = lbl;
      btn.setAttribute("aria-label", lbl);
      btn.setAttribute("aria-pressed", String(on));
      const nameSpan = btn.querySelector(".swatch-name");
      if (nameSpan) nameSpan.textContent = lbl;
      btn.classList.toggle("active", on);
      btn.hidden = hideGuofeng;
      btn.style.display = hideGuofeng ? "none" : "";
      if (hideGuofeng) {
        btn.setAttribute("aria-hidden", "true");
        btn.tabIndex = -1;
      } else {
        btn.removeAttribute("aria-hidden");
        btn.removeAttribute("tabindex");
      }
    });
  }

  // Stage arrows
  document.getElementById("prevBtn").setAttribute("aria-label", isEn ? "Previous card" : "上一张");
  document.getElementById("nextBtn").setAttribute("aria-label", isEn ? "Next card" : "下一张");

  // Sidebar section headings
  document.getElementById("drawerTitle").textContent = isEn ? "Settings" : "设置";
  document.getElementById("secImgTitle").textContent = isEn ? "Images" : "导出图片";
  document.getElementById("secVidTitle").textContent = isEn ? "Video" : "导出视频";
  document.getElementById("secPrivacyTitle").textContent = isEn ? "Privacy" : "隐私设置";
  document.getElementById("secTweakTitle").textContent = isEn ? "Cover" : "封面微调";

  // 01 Images (brand-neutral, all open preview modal before download)
  document.getElementById("exportAllLabel").textContent = isEn ? `Export all ${deck.length}` : `导出全套 ${deck.length} 张`;
  document.getElementById("exportAllMeta").textContent = `3:4 × ${deck.length}`;
  document.getElementById("exportCurrentLabel").textContent = isEn ? "Current card" : "当前卡片";
  const sbtiExpLbl = document.getElementById("exportSbtiLabel");
  if (sbtiExpLbl) sbtiExpLbl.textContent = isEn ? "SBTI Card" : "SBTI 鉴定卡";
  document.getElementById("exportPosterLabel").textContent = isEn ? "Summary poster" : "汇总海报";
  const wideLbl = document.getElementById("exportWideBentoLabel");
  if (wideLbl) wideLbl.textContent = isEn ? "Wide bento" : "横版战报";
  const longLbl = document.getElementById("exportLongReceiptLabel");
  if (longLbl) longLbl.textContent = isEn ? "Long receipt" : "连打长小票";

  // 02 Video (clean sidebar: aspect + instant preview studio launcher)
  const vMeta = getVideoMeta(appState.theme, false, {
    deck, letterPages: M.letterPages,
    musicStyle: appState.videoMusic === "custom" ? "auto" : appState.videoMusic,
  });
  if (!appState.recording) {
    document.getElementById("exportVideoTitle").textContent = isEn ? "Preview video" : "生成预览";
  }
  const vidDesc = document.getElementById("exportVideoDesc");
  vidDesc.textContent = `${Math.round(vMeta.seconds)}s`;
  document.getElementById("videoAspectControl").setAttribute("aria-label", isEn ? "Video aspect" : "视频比例");
  document.getElementById("aspectPortraitTitle").textContent = isEn ? "Portrait 9:16" : "竖屏 9:16";
  document.getElementById("aspectLandscapeTitle").textContent = isEn ? "Wide 16:9" : "横屏 16:9";
  const vmAspectLbl = document.getElementById("vmAspectLbl");
  if (vmAspectLbl) vmAspectLbl.textContent = isEn ? "Aspect ratio" : "画面比例";
  const vmAP = document.getElementById("vmAspectPortraitLbl");
  if (vmAP) vmAP.textContent = isEn ? "Portrait 9:16" : "竖屏 9:16";
  const vmAL = document.getElementById("vmAspectLandscapeLbl");
  if (vmAL) vmAL.textContent = isEn ? "Wide 16:9" : "横屏 16:9";
  document.getElementById("videoSoundText").textContent = isEn ? "Soundtrack" : "配乐";
  appSyncVideoMusicUi(isEn);

  // 03 Privacy (decoupled & streamlined)
  document.getElementById("privacyModeLabel").textContent = isEn ? "Project names" : "项目名称";
  const pmMap = isEn
    ? { personal: "Show names", alias: "Aliases", redact: "Redact" }
    : { personal: "原样", alias: "代号", redact: "马赛克" };
  document.querySelectorAll("#privacyModeControl .seg-btn").forEach((btn) => {
    const k = btn.dataset.privacy;
    if (pmMap[k]) btn.textContent = pmMap[k];
    const on = M.privacyMode === k;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-checked", on ? "true" : "false");
  });
  document.getElementById("hideCostTitle").textContent = isEn ? "Hide cost" : "隐藏金额";
  document.getElementById("hideLetterHint").textContent = isEn
    ? "Hidden from view, images and video. The original HTML keeps the text."
    : "隐藏只影响展示、图片和视频，原始 HTML 仍含正文。";
  document.getElementById("hideLetterTitle").textContent = isEn ? "Hide year-end letter" : "隐藏年度回信";
  document.getElementById("hideLetterToggle").closest("label").title = isEn
    ? "Remove the letter from images and videos. The saved HTML still contains it."
    : "图片和视频会去掉全部回信页。保存的 HTML 仍包含原信。";
  document.getElementById("hideSourceTitle").textContent = isEn ? "Hide attribution" : "隐藏生成来源";

  // 04 Cover tweaks
  const ownerLbl = document.getElementById("customOwnerLabel");
  if (ownerLbl) ownerLbl.textContent = isEn ? "Public name" : "公开昵称";
  const ownerInp = document.getElementById("customOwnerInput");
  if (ownerInp) ownerInp.placeholder = isEn ? "Optional, e.g. Alex" : "可选，如：陈同学";
  const ownerHint = document.getElementById("customOwnerHint");
  if (ownerHint) {
    ownerHint.textContent = isEn
      ? "Leave blank to hide; shown on exported images & video"
      : "留空不显示；填写后会印在导出的图片与视频中";
  }

  document.getElementById("customKeywordLabel").textContent = isEn ? "Keyword" : "年度词";
  const kwInp = document.getElementById("customKeywordInput");
  kwInp.maxLength = isEn ? 6 : 2;
  kwInp.placeholder = isEn ? `Current: ${M.persona.keyword}` : `当前：${M.persona.keyword}`;

  document.getElementById("customTitleLabel").textContent = isEn ? "Cover title" : "封面标题";
  const titleInp = document.getElementById("customTitleInput");
  titleInp.maxLength = isEn ? 96 : 36;
  titleInp.placeholder = M.persona.title;

  const liveHintEl = document.getElementById("tweakLiveHint");
  if (liveHintEl) {
    liveHintEl.textContent = isEn ? "Edits above apply live" : "以上微调即时生效，无需保存";
  }
  document.getElementById("copyRewriteTitle").textContent = isEn
    ? "Copy cover rewrite prompt"
    : "复制封面重写指令";

  // 05 Cloud PA (Beta) — preview only
  const paSectionEl = document.getElementById("paSection");
  const hasPa = appHasDemoPa();
  if (paSectionEl) paSectionEl.hidden = !hasPa;
  const paSecTitle = document.getElementById("secPaTitle");
  if (paSecTitle) paSecTitle.textContent = isEn ? "Cloud PA" : "云端 PA";
  const paToggleLabel = document.getElementById("paToggleLabel");
  if (paToggleLabel) paToggleLabel.textContent = isEn ? "Include sample PA data" : "加入虚构 PA 数据";
  const paToggle = document.getElementById("paToggle");
  if (paToggle) {
    paToggle.disabled = !hasPa;
    paToggle.checked = Boolean(hasPa && appState.includePa);
  }
  const paRow = document.getElementById("paToggleRow");
  if (paRow) paRow.classList.toggle("is-disabled", !hasPa);
  const paInfoBtn = document.getElementById("paInfoBtn");
  if (paInfoBtn) {
    paInfoBtn.setAttribute("aria-label", isEn ? "About Cloud PA (Beta)" : "了解云端 PA（Beta）说明");
  }
  const paInfoText = document.getElementById("paInfoText");
  if (paInfoText) {
    paInfoText.textContent = isEn
      ? "This adds fictional records for Meta Muse and Grok Bot. No account or device is accessed."
      : "仅加入 Meta Muse 和 Grok Bot 的虚构记录，不会读取你的设备或云端账号。";
  }
  const paInfoExtra = document.getElementById("paInfoExtra");
  if (paInfoExtra) paInfoExtra.textContent = isEn
    ? "Cloud assistants are covered only where records are saved locally."
    : "实际统计只覆盖本地留存的云端助手记录。";

  // Sidebar footer
  document.getElementById("aboutOpenLabel").textContent = isEn ? "About" : "关于";

  // Dialogs sync
  appSyncAboutModal(M);
  const evalDlg = document.getElementById("evalModal");
  if (evalDlg?.open) appRenderEvalModal(M);
  const posterDlg = document.getElementById("posterModal");
  if (posterDlg?.open) appRenderPosterModal(M);
  const sbtiDlg = document.getElementById("sbtiGuideModal");
  if (sbtiDlg?.open) appRenderSbtiCodexModal(M);
}

let appSbtiToastTimer = 0;

function appFlashSbtiToast(msg) {
  const el = document.getElementById("sbtiGuideToast");
  if (!el) return;
  if (appSbtiToastTimer) clearTimeout(appSbtiToastTimer);
  el.textContent = msg;
  appSbtiToastTimer = setTimeout(() => {
    el.textContent = "";
    appSbtiToastTimer = 0;
  }, 2800);
}

function appTriggerEggRattle(cardEl, isEn) {
  if (!cardEl) return;
  cardEl.classList.remove("is-rattling");
  void cardEl.offsetWidth;
  cardEl.classList.add("is-rattling");
  setTimeout(() => cardEl.classList.remove("is-rattling"), 460);
  appFlashSbtiToast(isEn ? "That's all the gossip. Ask a friend?" : "线索就这么多，剩下的问问朋友？");
}

function appRenderSbtiCodexModal(M, { freshOpen = false } = {}) {
  const sb = M.sbti;
  const isEn = M.isEn;
  const titleEl = document.getElementById("sbtiGuideTitle");
  const kickerEl = document.getElementById("sbtiGuideKicker");
  const footNoteEl = document.getElementById("sbtiGuideFootNote");
  const okBtn = document.getElementById("sbtiGuideOkBtn");
  const jVerdict = document.getElementById("sbtiJumpVerdict");
  const jCore = document.getElementById("sbtiJumpCore");
  const jEggs = document.getElementById("sbtiJumpEggs");
  const bodyEl = document.getElementById("sbtiGuideBody");
  if (!bodyEl || !sb) return;

  const totalEggs = Array.isArray(sb.eggs) ? sb.eggs.length : 0;
  const hasEggs = totalEggs > 0;
  if (kickerEl) kickerEl.textContent = isEn ? "SBTI · AS SEEN BY YOUR AI" : (M.theme === "guofeng" ? "SBTI · 御批品鉴" : "SBTI · 搭子眼里的你");
  if (titleEl) titleEl.textContent = isEn ? "SBTI Field Guide" : "SBTI 硅基人格图鉴";
  if (footNoteEl) footNoteEl.textContent = isEn ? "Computed locally. No project names, ever." : "所有鉴定都在本地完成，不含任何项目名。";
  if (okBtn) okBtn.textContent = isEn ? "Got it" : "好耶，收下";
  if (jVerdict) jVerdict.textContent = isEn ? "You" : "你的鉴定";
  if (jCore) jCore.textContent = isEn ? "Core 16" : "16 型图鉴";
  if (jEggs) {
    jEggs.hidden = !hasEggs;
    if (hasEggs) {
      jEggs.textContent = isEn ? `Eggs ${sb.unlockedEggCount}/${totalEggs}` : `隐藏 ${sb.unlockedEggCount}/${totalEggs}`;
    }
  }

  const gs = sb.gauges || [];
  const dnaChipsHtml = (sb.dnaLetters || []).length
    ? `<div class="codex-dna-chips">${sb.dnaLetters
        .map((d) => `<span class="codex-dna-chip">${sbtiGlyphSvg(d.glyph, { size: 13, active: true })}<b>${escHtml(d.letter)}</b><em>${escHtml(d.label)}</em></span>`)
        .join("")}</div>`
    : "";

  // ── Section 1: Your Verdict + Comic "How It Was Decided" (3-panel base, 4-panel with hidden eggs) ────
  const comicHtml = sb.isFallback
    ? `<div class="codex-404-note">
        ${sbtiMascotSvg("404", { size: 72, tilt: -8 })}
        <div>
          <strong>${isEn ? "Personality still loading..." : "数据太少，人格还在加载中..."}</strong>
          <p>${isEn ? "Come back after 15+ sessions across 3+ active days to unlock your 4-axis type." : "累计满 15 场会话且 3 个活跃天后，再来解锁你的 4 维基因与专属搭子贴纸！"}</p>
        </div>
      </div>`
    : (() => {
        const g1 = gs[0];
        const g2 = gs[1];
        const g3 = gs[2];
        const g4 = gs[3];
        const p1Cap = isEn
          ? `Style & Focus: <em>${escHtml(g1?.leanLabel || "")}</em> + <em>${escHtml(g2?.leanLabel || "")}</em>.`
          : `聊法与专注：<em>${escHtml(g1?.leanLabel || "")}</em> + <em>${escHtml(g2?.leanLabel || "")}</em>。`;
        const p2Cap = isEn
          ? `Clock & Control: <em>${escHtml(g3?.leanLabel || "")}</em> + <em>${escHtml(g4?.leanLabel || "")}</em>.`
          : `作息与放手：<em>${escHtml(g3?.leanLabel || "")}</em> + <em>${escHtml(g4?.leanLabel || "")}</em>。`;
        const p3Cap = isEn
          ? `4 letters combine into your core type: <b>${escHtml(sb.base)}</b> (${escHtml(sb.baseTitle)}).`
          : `4 个字母拼起来，常规底色就是 <b>${escHtml(sb.base)}</b>（${escHtml(sb.baseTitle)}）。`;
        const panel4Html = hasEggs
          ? (() => {
              const p4Cap =
                sb.unlockedEggCount > 0
                  ? isEn
                    ? `Hidden types matched: <b>${sb.unlockedEggCount}</b> of ${totalEggs}. Your card gets the <b>${escHtml(sb.code)}</b> stamp.`
                    : `最后翻翻 ${totalEggs} 枚隐藏盲盒：命中 <b>${sb.unlockedEggCount}</b> 枚，优先级最高的直接替换：<b>${escHtml(sb.code)}</b>！`
                  : isEn
                    ? `No hidden types matched. Your 4-axis type stands.`
                    : `最后翻翻 ${totalEggs} 枚隐藏盲盒：一枚都没中，纯血 4 维基因型！`;
              const miniEggs = sb.eggs
                .map((egg) =>
                  egg.unlocked
                    ? `<span class="codex-mini-egg is-hit${egg.isActive ? " is-win" : ""}" aria-hidden="true">${egg.isActive ? sbtiGlyphSvg("star", { size: 11, colorOverride: "var(--m-P)" }) : ""}</span>`
                    : `<span class="codex-mini-egg" aria-hidden="true"></span>`
                )
                .join("");
              return `<span class="codex-arrow" aria-hidden="true">→</span>
                <div class="codex-panel">
                  <span class="codex-step">04</span>
                  <div class="codex-panel-vis codex-egg-check">
                    <div class="codex-mini-eggs" style="--egg-cols:${totalEggs}">${miniEggs}</div>
                    <span class="codex-f-res">${sbtiMascotSvg(sb.code, { size: 42, sticker: false })}<em>${escHtml(sb.code)}</em></span>
                  </div>
                  <p class="codex-panel-p">${p4Cap}</p>
                </div>`;
            })()
          : "";

        return `<div class="codex-comic${hasEggs ? "" : " is-3col"}">
          <div class="codex-panel">
            <span class="codex-step">01</span>
            <div class="codex-panel-vis codex-mini-stack">
              ${g1 ? appSbtiGaugeHtml(g1, M.theme, { mini: true }) : ""}
              ${g2 ? appSbtiGaugeHtml(g2, M.theme, { mini: true }) : ""}
            </div>
            <p class="codex-panel-p">${p1Cap}</p>
          </div>
          <span class="codex-arrow" aria-hidden="true">→</span>
          <div class="codex-panel">
            <span class="codex-step">02</span>
            <div class="codex-panel-vis codex-mini-stack">
              ${g3 ? appSbtiGaugeHtml(g3, M.theme, { mini: true }) : ""}
              ${g4 ? appSbtiGaugeHtml(g4, M.theme, { mini: true }) : ""}
            </div>
            <p class="codex-panel-p">${p2Cap}</p>
          </div>
          <span class="codex-arrow" aria-hidden="true">→</span>
          <div class="codex-panel">
            <span class="codex-step">03</span>
            <div class="codex-panel-vis codex-fusion">
              <span class="codex-dna-eq">${Array.from(sb.base || "QFDA").map((c) => `<i>${escHtml(c)}</i>`).join("")}</span>
              <b class="codex-f-op">=</b>
              <span class="codex-f-res">${sbtiMascotSvg(sb.base || "QFDA", { size: 42, sticker: false })}<em>${escHtml(sb.base || "")}</em></span>
            </div>
            <p class="codex-panel-p">${p3Cap}</p>
          </div>
          ${panel4Html}
        </div>`;
      })();

  // ── Section 2: 16 Core 4-Letter Types (4x4 Periodic Specimen Grid) ──
  const youTabLabel = sb.isHidden ? (isEn ? "YOUR BASE" : "你的底色") : (isEn ? "YOU" : "你在这");
  const coreRowMeta = [
    { start: 0, tag: isEn ? "QF · Quick × Focused" : "QF · 惜字如金 × 死磕到底", glyphs: ["bolt", "target"] },
    { start: 4, tag: isEn ? "QW · Quick × Wide" : "QW · 惜字如金 × 到处撒网", glyphs: ["bolt", "scatter"] },
    { start: 8, tag: isEn ? "LF · Long × Focused" : "LF · 深度长聊 × 死磕到底", glyphs: ["loop8", "target"] },
    { start: 12, tag: isEn ? "LW · Long × Wide" : "LW · 深度长聊 × 到处撒网", glyphs: ["loop8", "scatter"] },
  ];

  const coreRowsHtml = coreRowMeta
    .map(
      (row) => `<div class="codex-core-row">
        <div class="codex-row-tag">${row.glyphs.map((g) => sbtiGlyphSvg(g, { size: 13 })).join("")}<span>${escHtml(row.tag)}</span></div>
        <div class="codex-core-grid">
          ${sb.coreGallery
            .slice(row.start, row.start + 4)
            .map(
              (item) => `<article class="codex-core-card is-16${item.isUserBase ? " is-you" : ""}">
                ${item.isUserBase ? `<span class="codex-you-tab"><i class="codex-pulse-dot" aria-hidden="true"></i>${escHtml(youTabLabel)}</span>` : ""}
                <div class="codex-core-art">${sbtiMascotSvg(item.code, { size: 58, tilt: item.isUserBase ? -3 : 0 })}</div>
                <div class="codex-core-code">${escHtml(item.code)}</div>
                <div class="codex-core-name">${escHtml(item.title)}</div>
                <p class="codex-core-charm">${escHtml(item.charm)}</p>
              </article>`
            )
            .join("")}
        </div>
      </div>`
    )
    .join("");

  const legendItems = [
    ["Q", isEn ? "Quick" : "惜字如金 (Quick)", "L", isEn ? "Long" : "深度长聊 (Long)"],
    ["F", isEn ? "Focused" : "死磕到底 (Focus)", "W", isEn ? "Wide" : "到处撒网 (Wide)"],
    ["D", isEn ? "Day" : "白天办公 (Daytime)", "N", isEn ? "Night" : "深夜修仙 (Night)"],
    ["C", isEn ? "Co-pilot" : "步步微操 (Co-pilot)", "A", isEn ? "Autopilot" : "甩手掌柜 (Autopilot)"],
  ]
    .map(([a, al, b, bl]) => `<span class="codex-leg-pair"><b>${a}</b> ${al} <i>/</i> <b>${b}</b> ${bl}</span>`)
    .join("");

  // ── Section 3: Hidden Blind Boxes + File 404 Footnote ───────────────────
  const section3Html = hasEggs
    ? (() => {
        // STRICT PRIVACY: Locked cards NEVER leak real code/title into DOM text, attributes, or aria-label!
        const blindBoxesHtml = sb.eggs
          .map((egg, idx) => {
            if (egg.unlocked) {
              const stampTxt = egg.isActive
                ? isEn ? "★ ACTIVE" : "★ 生效中"
                : isEn ? "ALSO MATCHED" : "也中了";
              return `<article class="codex-egg-card is-unlocked${egg.isActive ? " is-active" : ""}" data-egg-idx="${idx}" style="--st:${idx}">
                <span class="codex-egg-stamp${egg.isActive ? " is-win" : ""}">${escHtml(stampTxt)}</span>
                <div class="codex-egg-art">${sbtiMascotSvg(egg.code, { size: 78, tilt: -3 })}</div>
                <div class="codex-egg-code">${escHtml(egg.code)}</div>
                <div class="codex-egg-name">${escHtml(egg.title)}</div>
                <div class="codex-egg-ev">${escHtml(egg.evidenceLine)}</div>
              </article>`;
            }
            return `<button type="button" class="codex-egg-card is-locked" data-egg-idx="${idx}" data-locked-box="1" aria-label="${isEn ? "Locked hidden type" : "未解锁的隐藏款"}">
              <span class="codex-foil-seal" aria-hidden="true">${isEn ? "SEALED" : "未拆封"}</span>
              <div class="codex-egg-art">${sbtiMascotSvg(sb.lockedSprite || "404", { size: 72, sticker: false, tilt: 0 })}</div>
              <div class="codex-egg-code">???</div>
              <div class="codex-redact-name" aria-hidden="true"><i style="width:64%"></i><i style="width:42%"></i></div>
              <div class="codex-rumor">
                <span class="codex-rumor-tag">${isEn ? "RUMOR" : "传闻"}</span>
                <p>${escHtml(egg.rumor)}</p>
              </div>
            </button>`;
          })
          .join("");
        return `<section id="sbtiSecEggs" class="codex-sec">
          <div class="codex-sec-head">
            <h3>${isEn ? `HIDDEN BLIND BOXES · ${sb.unlockedEggCount}/${totalEggs} COLLECTED` : `隐藏款盲盒 · 已收集 ${sb.unlockedEggCount}/${totalEggs}`}</h3>
            <span class="codex-sec-sub">${isEn ? "Certain habits unlock a hidden type. Match one and it takes top billing on your card." : "满足特定习性就会触发有梗隐藏词，直接替换主标题。"}</span>
          </div>
          <div class="codex-sticker-sheet">
            <div class="codex-egg-grid" style="--egg-cols:${totalEggs}">${blindBoxesHtml}</div>
          </div>
          <aside class="codex-404-foot">
            <span class="codex-404-art">${sbtiMascotSvg("404", { size: 52, sticker: false, tilt: -8 })}</span>
            <div class="codex-404-txt">
              <strong>${isEn ? "FILE 404 · Buddy Not Found" : "档案 404 · 查无此人"}</strong>
              <p>${isEn ? "There's one more... it only appears when the logs run dry." : "还有一种……只在数据太少时出现。"}</p>
            </div>
          </aside>
        </section>`;
      })()
    : `<section id="sbtiSecEggs" class="codex-sec">
        <aside class="codex-404-foot">
          <span class="codex-404-art">${sbtiMascotSvg("404", { size: 52, sticker: false, tilt: -8 })}</span>
          <div class="codex-404-txt">
            <strong>${isEn ? "FILE 404 · Buddy Not Found" : "档案 404 · 查无此人"}</strong>
            <p>${isEn ? "There's one more... it only appears when the logs run dry." : "还有一种……只在数据太少时出现。"}</p>
          </div>
        </aside>
      </section>`;

  bodyEl.innerHTML = `
    <p class="codex-intro">${escHtml(sb.headerSub)}</p>
    <section id="sbtiSecVerdict" class="codex-sec">
      <div class="codex-sec-head">
        <h3>${isEn ? "YOUR VERDICT" : "你的鉴定"}</h3>
        <span class="codex-sec-sub">${escHtml(sb.issuerLabel)}</span>
      </div>
      <div class="codex-verdict-hero${freshOpen ? " is-fresh" : ""}">
        <div class="codex-verdict-mascot">${sbtiMascotSvg(sb.code, { size: 132, tilt: sb.code === "404" ? -8 : -4 })}</div>
        <div class="codex-verdict-info">
          <span class="sbti-tier-pill${sb.isHidden ? " is-hidden" : ""}">${escHtml(sb.tierPill)}</span>
          <div class="codex-verdict-code">${escHtml(sb.code)}</div>
          <div class="codex-verdict-name">${escHtml(sb.title)}${sb.altTitle ? ` <span>${escHtml(sb.altTitle)}</span>` : ""}</div>
          ${dnaChipsHtml}
          <p class="codex-verdict-roast">${escHtml(sb.roast)}</p>
          <p class="codex-verdict-why"><strong>${escHtml(sb.whyLead)}</strong>${escHtml(sb.whyLine)}</p>
        </div>
      </div>
      <div class="codex-how-h">${isEn ? "HOW IT WAS DECIDED" : "这是怎么算出来的？"}</div>
      ${comicHtml}
    </section>

    <section id="sbtiSecCore" class="codex-sec">
      <div class="codex-sec-head">
        <h3>${isEn ? "THE 16 CORE 4-AXIS TYPES" : "16 种常规四维人格"}</h3>
        <span class="codex-sec-sub">${isEn ? "Four axes, sixteen personas. Each has its own Silicon Buddy pose & sticker." : "四个维度拼出 16 型，每款都有专属姿势与表情包贴纸。"}</span>
      </div>
      <div class="codex-legend">${legendItems}</div>
      ${coreRowsHtml}
    </section>

    ${section3Html}`;

  // Wire locked blind-box rattle + cheeky toast
  bodyEl.querySelectorAll("[data-locked-box]").forEach((btn) => {
    btn.addEventListener("click", () => appTriggerEggRattle(btn, isEn));
  });
}

function appOpenSbtiCodex({ section = "verdict", eggIdx = null } = {}) {
  const dlg = document.getElementById("sbtiGuideModal");
  if (!dlg || typeof dlg.showModal !== "function") return;
  const M = buildViewModel(appActiveViewState());
  appRenderSbtiCodexModal(M, { freshOpen: !dlg.open });
  const toastEl = document.getElementById("sbtiGuideToast");
  if (toastEl) toastEl.textContent = "";
  if (!dlg.open) dlg.showModal();

  const secMap = { verdict: "sbtiSecVerdict", core: "sbtiSecCore", eggs: "sbtiSecEggs" };
  const targetId = secMap[section] || "sbtiSecVerdict";
  document.querySelectorAll("#sbtiGuideNav .sbti-jump-chip").forEach((c) => {
    c.classList.toggle("active", c.dataset.sbtiJump === (section || "verdict"));
  });

  requestAnimationFrame(() => {
    if (section && section !== "verdict") {
      document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      const body = document.getElementById("sbtiGuideBody");
      if (body) body.scrollTop = 0;
    }
    if (eggIdx !== null && eggIdx !== undefined) {
      const card = document.querySelector(`#sbtiGuideBody [data-egg-idx="${eggIdx}"]`);
      if (card) {
        card.scrollIntoView({ behavior: "smooth", block: "center" });
        if (card.hasAttribute("data-locked-box")) {
          setTimeout(() => appTriggerEggRattle(card, M.isEn), 280);
        }
      }
    }
  });
}

function appRenderAll({ animate = true } = {}) {
  if (!appState.summary) return;
  if (appState.lang === "en" && appState.theme === "guofeng") {
    appState.theme = "receipt";
  }
  const M = buildViewModel(appActiveViewState());
  const deck = M.deck || appGetDeck();
  appState.currentDeck = deck;
  if (appState.activeIndex >= deck.length) appState.activeIndex = Math.max(0, deck.length - 1);
  appSyncChromeI18n(M);

  const activeId = deck[appState.activeIndex];
  const activeHd = getViewHeader(M, activeId, deck);
  const shouldAnim = animate && !appPrefersReducedMotion();

  // Stories progress bar
  const storyBarsEl = document.getElementById("storyBars");
  if (storyBarsEl) {
    storyBarsEl.innerHTML = deck
      .map((id, i) => {
        const hd = getViewHeader(M, id, deck);
        const stateCls = i < appState.activeIndex ? "is-done" : i === appState.activeIndex ? "is-active" : "";
        const label = M.isEn ? `Card ${i + 1} · ${hd.summaryKicker}` : `第 ${i + 1} 张 · ${hd.summaryKicker}`;
        return `<button class="story-seg ${stateCls}" type="button" data-idx="${i}" title="${escHtml(label)}" aria-label="${escHtml(label)}"><i></i></button>`;
      })
      .join("");
    storyBarsEl.querySelectorAll(".story-seg").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextIdx = Number(btn.dataset.idx);
        if (nextIdx === appState.activeIndex) return;
        appState.activeIndex = nextIdx;
        appRenderAll({ animate: true });
      });
    });
  }

  // Stage view
  const stageEl = document.getElementById("cardStage");
  stageEl.innerHTML = appRenderCardHtml(activeId, M, { anim: shouldAnim });
  stageEl.querySelectorAll("[data-jump-card]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.jumpCard;
      const targetIdx = deck.indexOf(targetId);
      if (targetIdx >= 0 && targetIdx !== appState.activeIndex) {
        appState.activeIndex = targetIdx;
        appRenderAll({ animate: true });
      }
    });
  });
  stageEl.querySelectorAll("[data-open-codex]").forEach((el) => {
    const trigger = () => {
      const sec = el.dataset.openCodex || "verdict";
      const eggIdx = el.dataset.eggIdx !== undefined ? Number(el.dataset.eggIdx) : null;
      appOpenSbtiCodex({ section: sec, eggIdx });
    };
    el.addEventListener("click", trigger);
    if (el.tagName !== "BUTTON") {
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          trigger();
        }
      });
    }
  });
  appLayoutCards(stageEl);
  if (shouldAnim) appRunStageCountUp(stageEl);

  // Floating Codex pill docked cleanly in .proof-slug (strictly outside Card 08, never covers footer)
  const codexBtn = document.getElementById("sbtiCodexBtn");
  const proofSlug = document.getElementById("proofSlug");
  if (codexBtn && M.sbti) {
    const showCodex = activeId === "sbti";
    codexBtn.classList.toggle("hidden", !showCodex);
    if (proofSlug) proofSlug.classList.toggle("has-codex", showCodex);
    if (showCodex) {
      const codexCountTxt =
        Array.isArray(M.sbti.eggs) && M.sbti.eggs.length > 0
          ? `${M.sbti.unlockedEggCount}/${M.sbti.eggs.length}`
          : String(M.sbti.coreGallery?.length || 16);
      codexBtn.innerHTML = `${sbtiMascotSvg(M.sbti.code, { size: 22, sticker: false, tilt: -4 })}<span>${escHtml(M.sbti.codexPillLabel)}</span><em class="sbti-codex-cnt">${escHtml(codexCountTxt)}</em>`;
      let seen = false;
      try {
        seen = sessionStorage.getItem("sbw-codex-seen") === "1";
        if (!seen) sessionStorage.setItem("sbw-codex-seen", "1");
      } catch {}
      if (!seen && !appPrefersReducedMotion()) {
        codexBtn.classList.add("is-pulse-intro");
        setTimeout(() => codexBtn.classList.remove("is-pulse-intro"), 2400);
      }
    }
  }

  document.getElementById("cardCounter").innerHTML =
    `<b>${String(appState.activeIndex + 1).padStart(2, "0")}</b> / ${String(deck.length).padStart(2, "0")} · ${escHtml(activeHd.summaryKicker)}`;

  appSyncEvalLed(M);
}

function appFlashStatus(el, msg, busy = false) {
  if (!el) return;
  if (appState.toastTimer) {
    clearTimeout(appState.toastTimer);
    appState.toastTimer = 0;
  }
  el.textContent = msg;
  el.classList.toggle("is-busy", busy);
  if (!busy && msg) {
    appState.toastTimer = setTimeout(() => {
      el.textContent = "";
      appState.toastTimer = 0;
    }, 3200);
  }
}

async function appCopyText(str) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(str);
      return true;
    } catch {
      /* fall back to execCommand for file:// or restricted permissions */
    }
  }
  const ta = document.createElement("textarea");
  ta.value = str;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, str.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

/* ---------------- Shell (Drawer, Responsive Slot & Dialogs) ---------------- */

function appInitShell() {
  const app = document.getElementById("app");
  const sidebar = document.getElementById("sidebar");
  const toggle = document.getElementById("sideToggleBtn");
  const closeBtn = document.getElementById("sideCloseBtn");

  const setSide = (open) => {
    app.dataset.side = open ? "open" : "closed";
    toggle.setAttribute("aria-expanded", String(open));
    if (open) closeBtn.focus({ preventScroll: true });
    else if (sidebar.contains(document.activeElement)) toggle.focus({ preventScroll: true });
  };
  toggle.addEventListener("click", () => setSide(app.dataset.side !== "open"));
  closeBtn.addEventListener("click", () => setSide(false));
  document.getElementById("sideScrim").addEventListener("click", () => setSide(false));
  document.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]") || document.body.classList.contains("vm-open")) return;
    if (app.dataset.side !== "open") return;
    if (e.key === "Escape") {
      setSide(false);
      return;
    }
    if (e.key === "Tab") {
      const focusables = [...sidebar.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
        .filter((el) => el.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!sidebar.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });
  const narrowMq = matchMedia("(max-width: 960px)");
  narrowMq.addEventListener("change", (e) => { if (!e.matches) setSide(false); });

  // ≤840px: move tone + skin controls (with group labels) into the top of the drawer
  const group = document.getElementById("appearanceGroup");
  const home = group.parentElement;
  const anchor = document.getElementById("langControl");
  const slot = document.getElementById("drawerAppearanceSlot");
  const compact = matchMedia("(max-width: 840px)");
  const place = () => (compact.matches ? slot.append(group) : home.insertBefore(group, anchor));
  compact.addEventListener("change", place);
  place();

  // Native <dialog> modals: Agent Checkup + About + Summary Poster
  const evalDlg = document.getElementById("evalModal");
  const aboutDlg = document.getElementById("aboutModal");
  const posterDlg = document.getElementById("posterModal");
  const slugOf = () => appActiveViewState().summary?.period?.fileSlug || appActiveViewState().summary?.year || String(new Date().getFullYear());

  document.getElementById("evalOpenBtn").addEventListener("click", () => {
    setSide(false);
    appRenderEvalModal(buildViewModel(appActiveViewState()));
    document.getElementById("evalStatus").textContent = "";
    evalDlg.showModal();
  });
  document.getElementById("aboutOpenBtn").addEventListener("click", () => {
    setSide(false);
    appSyncAboutModal(buildViewModel(appActiveViewState()));
    aboutDlg.showModal();
  });
  const sbtiCodexBtn = document.getElementById("sbtiCodexBtn");
  if (sbtiCodexBtn) {
    sbtiCodexBtn.addEventListener("click", () => {
      setSide(false);
      appOpenSbtiCodex({ section: "verdict" });
    });
  }
  document.querySelectorAll("#sbtiGuideNav .sbti-jump-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const target = chip.dataset.sbtiJump || "verdict";
      document.querySelectorAll("#sbtiGuideNav .sbti-jump-chip").forEach((c) => c.classList.toggle("active", c === chip));
      const secMap = { verdict: "sbtiSecVerdict", core: "sbtiSecCore", eggs: "sbtiSecEggs" };
      document.getElementById(secMap[target])?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
  const openExportModal = async (mode) => {
    setSide(false);
    const vm = buildViewModel(appActiveViewState());
    const neededMascots = sbtiCollectCodes(vm.sbti);
    await sbtiPreloadMascots(neededMascots.length ? neededMascots : null);
    appRenderPosterModal(buildViewModel(appActiveViewState()), mode);
    posterDlg.showModal();
  };
  document.getElementById("exportAllBtn").addEventListener("click", () => openExportModal("all"));
  document.getElementById("exportCurrentBtn").addEventListener("click", () => openExportModal("current"));
  const exportSbtiBtn = document.getElementById("exportSbtiBtn");
  if (exportSbtiBtn) exportSbtiBtn.addEventListener("click", () => openExportModal("sbti"));
  document.getElementById("exportPosterBtn").addEventListener("click", () => openExportModal("poster"));
  const wideBentoBtn = document.getElementById("exportWideBentoBtn");
  if (wideBentoBtn) wideBentoBtn.addEventListener("click", () => openExportModal("wide"));
  const longReceiptBtn = document.getElementById("exportLongReceiptBtn");
  if (longReceiptBtn) longReceiptBtn.addEventListener("click", () => openExportModal("receipt"));

  const posterBackBtn = document.getElementById("posterBackBtn");
  if (posterBackBtn) {
    posterBackBtn.addEventListener("click", () => {
      appRenderPosterModal(buildViewModel(appActiveViewState()), "all");
    });
  }

  document.querySelectorAll("#posterModeControl .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const m = btn.dataset.mode;
      if (!m || m === appState.posterMode) return;
      appRenderPosterModal(buildViewModel(appActiveViewState()), m);
    });
  });

  // Preview modal download action (supports single-image formats, 3:4 current/SBTI/inspect, and batch all-9 PNGs)
  document.getElementById("posterDownloadBtn").addEventListener("click", async () => {
    const dlBtn = document.getElementById("posterDownloadBtn");
    const isEn = appState.lang === "en";
    const mode = appState.posterMode || "poster";
    const st = document.getElementById("posterStatus");
    const exportSt = document.getElementById("exportStatus");
    const viewState = appActiveViewState();
    const deck = buildViewModel(viewState).deck;

    if (mode === "all") {
      if (appState.posterBatchDownloading) return;
      appState.posterBatchDownloading = true;
      if (dlBtn) dlBtn.disabled = true;
      const slug = slugOf();
      const items =
        appState.lastAllCardCanvases.length === deck.length && appState.lastAllCardCanvases.every((item, i) => item.id === deck[i])
          ? appState.lastAllCardCanvases
          : deck.map((id, i) => ({
              id,
              no: String(i + 1).padStart(2, "0"),
              canvas: renderCardToCanvas(id, viewState),
            }));
      try {
        for (let i = 0; i < items.length; i++) {
          if (viewState.privacyRevision !== appState.privacyRevision) return;
          const item = items[i];
          st.textContent = isEn ? `Saving ${i + 1} / ${items.length}…` : `正在保存 ${i + 1} / ${items.length}…`;
          appDownloadCanvas(viewState, item.canvas, `silicon-buddy-${slug}-${viewState.theme}-${item.no}-${item.id}.png`);
          await new Promise((r) => setTimeout(r, 220));
        }
        st.textContent = isEn ? `Saved all ${items.length} PNGs` : `已保存全套 ${items.length} 张 PNG`;
        appFlashStatus(
          exportSt,
          isEn
            ? `Exported all ${items.length} PNGs (${SKIN_LABELS.en[viewState.theme]})`
            : `已导出全套 ${items.length} 张（${SKIN_LABELS.zh[viewState.theme]}）`
        );
        setTimeout(() => { st.textContent = ""; }, 2600);
      } finally {
        appState.posterBatchDownloading = false;
        if (dlBtn) dlBtn.disabled = false;
      }
      return;
    }

    if (mode === "current") {
      const idx = Math.max(0, Math.min(deck.length - 1, appState.activeIndex));
      const cardId = deck[idx] || deck[0];
      const meta = getCardMeta(cardId, viewState.lang);
      const canvas = appState.lastPosterCanvas || renderCardToCanvas(cardId, viewState);
      appState.lastPosterCanvas = canvas;
      appDownloadCanvas(viewState, canvas, `silicon-buddy-${slugOf()}-${viewState.theme}-${cardId}-3x4.png`);
      st.textContent = isEn ? "PNG saved" : "已保存 PNG";
      appFlashStatus(exportSt, isEn ? `Saved 3:4 PNG (${meta.kicker})` : `已导出当前卡片（${meta.kicker}）`);
      setTimeout(() => { st.textContent = ""; }, 2200);
      return;
    }

    if (mode === "sbti") {
      const M = buildViewModel(viewState);
      const canvas = appState.lastPosterCanvas || renderCardToCanvas("sbti", viewState);
      appState.lastPosterCanvas = canvas;
      const codeSlug = String(M.sbti?.code || "sbti").toLowerCase().replace(/[^a-z0-9]+/g, "");
      appDownloadCanvas(viewState, canvas, `silicon-buddy-${slugOf()}-${viewState.theme}-sbti-${codeSlug}.png`);
      st.textContent = isEn ? "PNG saved" : "已保存 PNG";
      appFlashStatus(exportSt, isEn ? `Saved SBTI Card PNG (${M.sbti?.code || "SBTI"})` : `已导出 SBTI 鉴定卡（${M.sbti?.code || "SBTI"}）`);
      setTimeout(() => { st.textContent = ""; }, 2200);
      return;
    }

    if (mode === "inspect") {
      const cardId = deck.includes(appState.posterInspectCardId) ? appState.posterInspectCardId : deck[0];
      const idx = Math.max(0, deck.indexOf(cardId));
      const no = String(idx + 1).padStart(2, "0");
      const meta = getCardMeta(cardId, viewState.lang);
      const canvas = appState.lastPosterCanvas || renderCardToCanvas(cardId, viewState);
      appState.lastPosterCanvas = canvas;
      appDownloadCanvas(viewState, canvas, `silicon-buddy-${slugOf()}-${viewState.theme}-${no}-${cardId}.png`);
      st.textContent = isEn ? `Saved card ${no}` : `已保存第 ${no} 张`;
      appFlashStatus(exportSt, isEn ? `Saved card ${no} (${meta.kicker})` : `已导出第 ${no} 张（${meta.kicker}）`);
      setTimeout(() => { st.textContent = ""; }, 2200);
      return;
    }

    const canvas =
      appState.lastPosterCanvas ||
      (mode === "wide"
        ? renderWideBentoCanvas(viewState)
        : mode === "receipt"
          ? renderLongReceiptCanvas(viewState)
          : renderMomentsPosterCanvas(viewState));
    appState.lastPosterCanvas = canvas;
    const suffix = mode === "wide" ? "bento-16x9" : mode === "receipt" ? "receipt-58mm" : "poster-9x16";
    appDownloadCanvas(appState, canvas, `silicon-buddy-${slugOf()}-${appState.theme}-${suffix}.png`);
    st.textContent = isEn ? "PNG saved" : "已保存 PNG";
    const toastMsg =
      mode === "wide"
        ? (isEn ? "Saved 16:9 wide bento" : "已导出 16:9 横版战报")
        : mode === "receipt"
          ? (isEn ? "Saved 58mm long receipt" : "已导出 58mm 连打长小票")
          : (isEn ? "Saved 9:16 summary poster" : "已导出 9:16 汇总海报");
    appFlashStatus(exportSt, toastMsg);
    setTimeout(() => { st.textContent = ""; }, 2200);
  });

  const posterCopyBtn = document.getElementById("posterCopyCaptionBtn");
  if (posterCopyBtn) {
    posterCopyBtn.addEventListener("click", async () => {
      const M = buildViewModel(appActiveViewState());
      const st = document.getElementById("posterStatus");
      const ok = await appCopyText(buildShareSummaryText(M));
      if (ok) {
        posterCopyBtn.classList.add("is-copied");
        st.textContent = M.isEn ? "Summary copied" : "已复制晒单摘要";
      } else {
        st.textContent = M.isEn ? "Copy failed" : "复制失败";
      }
      setTimeout(() => {
        posterCopyBtn.classList.remove("is-copied");
        st.textContent = "";
      }, 2200);
    });
  }

  // Safari / older browser light-dismiss fallback for <dialog closedby="any">
  if (typeof HTMLDialogElement !== "undefined" && !("closedBy" in HTMLDialogElement.prototype)) {
    const isOutsideDialog = (e, dlg) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach((dlg) => {
      let pressedOutside = false;
      dlg.addEventListener("pointerdown", (e) => { pressedOutside = isOutsideDialog(e, dlg); });
      dlg.addEventListener("pointerup", (e) => { if (pressedOutside && isOutsideDialog(e, dlg)) dlg.close(); });
    });
  }

  document.getElementById("evalCopyMdBtn").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const st = document.getElementById("evalStatus");
    const curM = buildViewModel(appActiveViewState());
    const ok = await appCopyText(appEvalMarkdown(curM));
    if (ok) {
      btn.classList.add("is-copied");
      st.textContent = appState.lang === "en" ? "Copied" : "已复制";
    } else {
      st.textContent = appState.lang === "en" ? "Copy failed" : "复制失败";
    }
    setTimeout(() => {
      btn.classList.remove("is-copied");
      st.textContent = "";
    }, 2200);
  });

  document.getElementById("evalExportPngBtn").addEventListener("click", () => {
    const isEn = appState.lang === "en";
    const st = document.getElementById("evalStatus");
    const canvas = renderCardToCanvas("eval", appActiveViewState());
    appDownloadCanvas(appState, canvas, `silicon-buddy-${slugOf()}-${appState.theme}-checkup.png`);
    st.textContent = isEn ? "PNG saved" : "已导出 PNG";
    setTimeout(() => { st.textContent = ""; }, 2200);
  });

  // Accessible toggletip for Cloud PA (Beta) info popover (zero-dependency fallback for Safari/Firefox)
  appInitPaToggletip();
}

function appInitPaToggletip() {
  const btn = document.getElementById("paInfoBtn");
  const pop = document.getElementById("paInfoPopover");
  if (!btn || !pop) return;

  btn.setAttribute("aria-expanded", "false");

  // Feature-detect popover="hint": Safari defaults unknown values to "manual", so switch to "auto" in beforetoggle
  const supportsPopover = Object.hasOwn(HTMLElement.prototype, "popover");
  if (supportsPopover) {
    const probe = document.createElement("div");
    probe.popover = "hint";
    if (probe.popover !== "hint") {
      document.addEventListener("beforetoggle", (e) => {
        if (e.target === pop && e.newState === "open") {
          pop.popover = "auto";
        }
      }, true);
    }
  }

  const positionFallback = () => {
    if (typeof CSS !== "undefined" && CSS.supports && CSS.supports("position-area: block-end")) return;
    const r = btn.getBoundingClientRect();
    const pw = Math.min(296, window.innerWidth - 24);
    let left = r.right + 8;
    if (left + pw > window.innerWidth - 12) left = Math.max(12, r.left - pw - 8);
    if (left < 12) left = Math.max(12, Math.min(window.innerWidth - pw - 12, r.left));
    const top = Math.max(12, Math.min(window.innerHeight - 160, r.top - 8));
    pop.style.position = "fixed";
    pop.style.inset = "auto";
    pop.style.margin = "0";
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  };

  // Sync aria-expanded from the popover's toggle event (capturing phase since toggle does not bubble)
  document.addEventListener("toggle", (e) => {
    if (e.target !== pop) return;
    const isOpen = e.newState === "open";
    btn.setAttribute("aria-expanded", String(isOpen));
    btn.classList.toggle("interest-source", isOpen);
    if (isOpen) positionFallback();
  }, true);

  // Zero-dependency interest fallback when browser lacks native interestfor (Firefox / Safari / older Chromium)
  if (!("interestForElement" in HTMLButtonElement.prototype)) {
    let closeTimer = 0;
    const clearClose = () => {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = 0;
      }
    };
    const openPop = () => {
      clearClose();
      if (supportsPopover && typeof pop.showPopover === "function") {
        if (!pop.matches(":popover-open")) {
          try { pop.showPopover(); } catch { /* ignore */ }
        }
      } else {
        pop.classList.add(":popover-open");
        btn.setAttribute("aria-expanded", "true");
        positionFallback();
      }
    };
    const scheduleClose = () => {
      clearClose();
      closeTimer = setTimeout(() => {
        if (supportsPopover && typeof pop.hidePopover === "function") {
          if (pop.matches(":popover-open")) {
            try { pop.hidePopover(); } catch { /* ignore */ }
          }
        } else {
          pop.classList.remove(":popover-open");
          btn.setAttribute("aria-expanded", "false");
        }
      }, 140);
    };

    btn.addEventListener("mouseenter", openPop);
    btn.addEventListener("mouseleave", scheduleClose);
    btn.addEventListener("focus", openPop);
    btn.addEventListener("blur", scheduleClose);
    pop.addEventListener("mouseenter", clearClose);
    pop.addEventListener("mouseleave", scheduleClose);
    if (!supportsPopover) {
      btn.addEventListener("click", () => {
        if (pop.classList.contains(":popover-open")) {
          pop.classList.remove(":popover-open");
          btn.setAttribute("aria-expanded", "false");
        } else {
          openPop();
        }
      });
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && pop.classList.contains(":popover-open")) {
          pop.classList.remove(":popover-open");
          btn.setAttribute("aria-expanded", "false");
        }
      });
    }
  }
}

/* ---------------- Controls & Events ---------------- */

function appInitControls() {
  const { summary, narrative } = appState;
  const toneOpts = getToneOptions(narrative, summary);
  appState.tone = toneOpts.defaultTone;
  appState.lang = appDetectDefaultLang(narrative);
  if (appState.lang === "en" && appState.theme === "guofeng") {
    appState.theme = "receipt";
  }

  // Custom owner name + keyword + cover title (in-memory only)
  const ownerInputEl = document.getElementById("customOwnerInput");
  if (ownerInputEl) {
    ownerInputEl.addEventListener("input", (e) => {
      appState.options.customOwner = e.target.value;
      appRenderAll({ animate: false });
    });
  }
  document.getElementById("customKeywordInput").addEventListener("input", (e) => {
    appState.options.customKeyword = e.target.value;
    appRenderAll({ animate: false });
  });
  document.getElementById("customTitleInput").addEventListener("input", (e) => {
    appState.options.customTitle = e.target.value;
    appRenderAll({ animate: false });
  });

  // A privacy change invalidates previews, queued PNG downloads and any
  // previous video, including a preview that is still preparing asynchronously.
  const invalidateExports = () => {
    appState.privacyRevision++;
    appState.lastAllCardCanvases = [];
    appState.lastPosterCanvas = null;
    appState.posterInspectCardId = null;
    document.getElementById("posterPreviewHost")?.replaceChildren();
    vmLive.gen++;
    vmStopLivePlayback();
    vmReleaseVideo();
    vmLive.mode = "live";
    vmLive.kit = vmLive.canvas = vmLive.ctx = null;
    vm.live.replaceChildren();
    vm.dialog.classList.remove("is-ready");
    if (vmLive.open && !appState.recording) vmRebuildLive({ autoPlay: false });
  };
  for (const key of ["hideCost", "hideLetter", "hideSource"]) {
    const el = document.getElementById(key + "Toggle");
    if (!el) continue;
    el.checked = Boolean(appState.options[key]);
    el.addEventListener("change", () => {
      appState.options[key] = el.checked;
      invalidateExports();
      appRenderAll({ animate: false });
    });
  }

  // Cloud PA (Beta) demo toggle
  const paToggleEl = document.getElementById("paToggle");
  if (paToggleEl) {
    paToggleEl.addEventListener("change", (e) => {
      if (!appHasDemoPa()) {
        e.target.checked = false;
        appState.includePa = false;
        return;
      }
      appState.includePa = e.target.checked;
      invalidateExports();
      appRenderAll({ animate: true });
    });
  }

  // Language toggle (中 / EN)
  document.getElementById("langZhBtn").addEventListener("click", () => {
    if (appState.lang === "zh") return;
    appState.lang = "zh";
    appRenderAll({ animate: true });
  });
  document.getElementById("langEnBtn").addEventListener("click", () => {
    if (appState.lang === "en") return;
    appState.lang = "en";
    if (appState.theme === "guofeng") appState.theme = "receipt";
    appRenderAll({ animate: true });
  });

  // 3-Tone toggle
  document.querySelectorAll("#toneControl .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextTone = btn.dataset.tone;
      if (!nextTone || appState.tone === nextTone) return;
      appState.tone = nextTone;
      appRenderAll({ animate: true });
    });
  });

  // Theme swatch toggle (delegated across all 5 built-in art themes)
  const themeCtl = document.getElementById("themeControl");
  if (themeCtl) {
    themeCtl.addEventListener("click", (e) => {
      const btn = e.target?.closest?.(".seg-btn[data-theme]");
      if (!btn) return;
      const nextTheme = btn.dataset.theme;
      if (!nextTheme || !PALETTES[nextTheme] || appState.theme === nextTheme) return;
      if (appState.lang === "en" && nextTheme === "guofeng") return;
      appState.theme = nextTheme;
      const nextDeck = appGetDeck();
      if (appState.activeIndex >= nextDeck.length) appState.activeIndex = 0;
      appRenderAll({ animate: false });
    });
  }

  // 3-Mode project name privacy: 原样 / 代号 / 马赛克 (auto-jumps to Projects card for live feedback)
  document.querySelectorAll("#privacyModeControl .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.privacy;
      if (!mode) return;
      appState.options.privacyMode = mode;
      invalidateExports();
      if (mode === "redact") appState.options.redactStyle = "mosaic";
      const deck = appGetDeck();
      const projIdx = deck.indexOf("projects");
      const switchedCard = projIdx >= 0 && appState.activeIndex !== projIdx;
      if (projIdx >= 0) appState.activeIndex = projIdx;
      appRenderAll({ animate: switchedCard });
    });
  });

  // Deck navigation (buttons + keyboard + touch swipe)
  document.getElementById("prevBtn").addEventListener("click", () => {
    const len = appGetDeck().length;
    appState.activeIndex = (appState.activeIndex - 1 + len) % len;
    appRenderAll({ animate: true });
  });
  document.getElementById("nextBtn").addEventListener("click", () => {
    const len = appGetDeck().length;
    appState.activeIndex = (appState.activeIndex + 1) % len;
    appRenderAll({ animate: true });
  });
  window.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]") || document.body.classList.contains("vm-open")) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "VIDEO") return;
    const len = appGetDeck().length;
    if (e.key === "ArrowLeft") {
      appState.activeIndex = (appState.activeIndex - 1 + len) % len;
      appRenderAll({ animate: true });
    } else if (e.key === "ArrowRight") {
      appState.activeIndex = (appState.activeIndex + 1) % len;
      appRenderAll({ animate: true });
    }
  });

  const swipeEl = document.getElementById("cardStage");
  let swipeX = null;
  let swipeY = null;
  swipeEl.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    swipeX = t.clientX;
    swipeY = t.clientY;
  }, { passive: true });
  swipeEl.addEventListener("touchend", (e) => {
    if (swipeX == null) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - swipeX;
    const dy = t.clientY - swipeY;
    swipeX = null;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    const len = appGetDeck().length;
    appState.activeIndex = (appState.activeIndex + (dx < 0 ? 1 : -1) + len) % len;
    appRenderAll({ animate: true });
  }, { passive: true });

  // Keep scaled card in sync with stage container
  const ro = new ResizeObserver(() => {
    appScaleFrames(document.getElementById("cardStage"));
  });
  ro.observe(document.getElementById("cardStage"));

  // Image export status helper (all 6 image buttons open #posterModal via appInitShell)
  const statusEl = document.getElementById("exportStatus");

  // Video studio: instant live Canvas + Web Audio preview modal with interactive track switching & MP4 export
  const vidBtn = document.getElementById("exportVideoBtn");
  const vidTitle = document.getElementById("exportVideoTitle");
  const aspectCtl = document.getElementById("videoAspectControl");
  const vm = {
    root: document.getElementById("videoModal"),
    dialog: document.querySelector("#videoModal .vm-dialog"),
    kicker: document.getElementById("vmKicker"),
    title: document.getElementById("vmTitle"),
    live: document.getElementById("vmLiveHost"),
    player: document.getElementById("vmPlayer"),
    rec: document.getElementById("vmRecBadge"),
    recText: document.getElementById("vmRecText"),
    transport: document.getElementById("vmTransport"),
    playBtn: document.getElementById("vmPlayBtn"),
    scrub: document.getElementById("vmScrub"),
    time: document.getElementById("vmTime"),
    chapters: document.getElementById("vmChapters"),
    aspectCtl: document.getElementById("vmAspectControl"),
    resBadge: document.getElementById("vmResBadge"),
    musicList: document.getElementById("vmMusicList"),
    bar: document.getElementById("vmProgressBar"),
    status: document.getElementById("vmStatus"),
    meta: document.getElementById("vmMeta"),
    tip: document.getElementById("vmTip"),
    dl: document.getElementById("vmDownloadBtn"),
    dlText: document.getElementById("vmDownloadText"),
    dlDesc: document.getElementById("vmDownloadDesc"),
    again: document.getElementById("vmRerecordBtn"),
    copyDesc: document.getElementById("vmCopyDescBtn"),
    close: document.getElementById("vmCloseBtn"),
  };

  const vmLive = {
    open: false,
    mode: "live", // "live" | "recording" | "ready"
    gen: 0,
    kit: null,
    canvas: null,
    ctx: null,
    ac: null,
    audioSrc: null,
    audioBuffer: null,
    audioTrackId: "",
    audioCache: new Map(),
    playing: false,
    raf: 0,
    curT: 0,
    lastSceneIdx: -1,
  };

  const vmSyncAspectControls = () => {
    const aspect = appState.videoAspect;
    const syncGroup = (root, sel) => {
      if (!root) return;
      root.querySelectorAll(sel).forEach((b) => {
        const on = b.dataset.aspect === aspect;
        b.classList.toggle("active", on);
        b.setAttribute("aria-checked", on ? "true" : "false");
        b.disabled = Boolean(appState.recording);
      });
    };
    syncGroup(aspectCtl, ".aspect-btn");
    syncGroup(vm.aspectCtl, ".vm-seg-btn");
    if (vm.dialog) vm.dialog.dataset.aspect = aspect;
    if (vm.resBadge) vm.resBadge.textContent = aspect === "16x9" ? "1920×1080" : "1080×1920";
  };

  const vmSyncPlayBtn = () => {
    if (!vm.playBtn) return;
    const isEn = appState.lang === "en";
    vm.playBtn.setAttribute("aria-label", vmLive.playing ? (isEn ? "Pause preview" : "暂停预览") : (isEn ? "Play preview" : "播放预览"));
    vm.playBtn.innerHTML = vmLive.playing
      ? `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" /><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" /></svg>`
      : `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none" /></svg>`;
  };

  const vmStopLivePlayback = () => {
    if (vmLive.raf) {
      cancelAnimationFrame(vmLive.raf);
      vmLive.raf = 0;
    }
    if (vmLive.audioSrc) {
      try { vmLive.audioSrc.stop(); } catch { /* ignore */ }
      try { vmLive.audioSrc.disconnect(); } catch { /* ignore */ }
      vmLive.audioSrc = null;
    }
    vmLive.playing = false;
    vmSyncPlayBtn();
  };

  const vmReleaseVideo = () => {
    if (appState.lastVideo?.url) URL.revokeObjectURL(appState.lastVideo.url);
    appState.lastVideo = null;
    vm.player.pause();
    vm.player.removeAttribute("src");
    vm.player.load();
  };

  const vmSetMeta = (rows) => {
    if (!rows || !rows.length) {
      vm.meta.innerHTML = "";
      vm.meta.classList.add("hidden");
      return;
    }
    vm.meta.classList.remove("hidden");
    vm.meta.innerHTML = rows.map(([k, v]) => `<dt>${escHtml(k)}</dt><dd>${escHtml(v)}</dd>`).join("");
  };

  const vmEnsureAc = async () => {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!vmLive.ac) vmLive.ac = new AC();
    if (vmLive.ac.state === "suspended") {
      try { await vmLive.ac.resume(); } catch { /* ignore */ }
    }
    return vmLive.ac;
  };

  const vmSyncLiveHeaders = () => {
    const isEn = appState.lang === "en";
    const aspect = appState.videoAspect;
    const ratio = aspect === "16x9" ? "16:9" : "9:16";
    const res = aspect === "16x9" ? "1920×1080" : "1080×1920";
    const withSound = Boolean(document.getElementById("videoSoundToggle")?.checked);
    const musicLabel = getVideoMusicLabel(appState.videoMusic, appState.theme, isEn, appState.customAudioName);
    vm.kicker.textContent = `${isEn ? "VIDEO STUDIO" : "视频预览工坊"} · ${ratio} · ${res}`;
    if (vmLive.mode === "live") {
      vm.title.textContent = isEn ? "Live preview & soundtrack" : "视频预览与配乐";
      vm.status.textContent = withSound
        ? (isEn ? `Live preview · ${musicLabel}` : `实时预览 · ${musicLabel}`)
        : (isEn ? "Live preview · Silent" : "实时预览 · 已静音");
      vm.tip.textContent = isEn
        ? "Switch tracks or aspect ratio for live preview — export MP4 when ready."
        : "切歌或切比例都会立即实时预览，满意后再导出本地 MP4。";
      vm.dlText.textContent = isEn ? "Export MP4 video" : "导出 MP4 视频";
      vm.dlDesc.textContent = isVideoExportSupported()
        ? (isEn ? "Local 30fps recording · zero upload" : "本地录制 · 30fps · 零上传")
        : (isEn ? "Browser does not support MediaRecorder" : "当前浏览器不支持导出视频");
      vm.dl.disabled = !isVideoExportSupported();
      vm.copyDesc.disabled = false;
      vm.copyDesc.textContent = isEn ? "Copy description (with chapters)" : "复制视频简介（含章节时间）";
      vm.again.classList.add("hidden");
      vm.again.disabled = true;
      vmSetMeta([]);
    }
  };

  const vmRenderChapters = (kit) => {
    if (!vm.chapters || !kit) return;
    const isEn = appState.lang === "en";
    let acc = 0;
    vm.chapters.innerHTML = kit.scenes
      .map((sc, i) => {
        const startT = acc;
        acc += sc.dur;
        const lbl = isEn ? sc.labelEn : sc.labelZh;
        const num = String(i + 1).padStart(2, "0");
        return `<button class="vm-chap-btn${i === 0 ? " active" : ""}" type="button" data-at="${startT.toFixed(3)}" data-idx="${i}" title="${escHtml(lbl)}">${num}</button>`;
      })
      .join("");
    vmLive.lastSceneIdx = 0;
  };

  const vmDrawLiveAt = (t) => {
    const kit = vmLive.kit;
    if (!kit || !vmLive.ctx) return;
    const clamped = Math.max(0, Math.min(kit.totalSec, t));
    vmLive.curT = clamped;
    const idx = renderVideoFrame(vmLive.ctx, kit, clamped);
    if (vm.scrub) vm.scrub.value = clamped.toFixed(2);
    if (vm.time) vm.time.textContent = `${clamped.toFixed(1)}s / ${kit.totalSec.toFixed(1)}s`;
    if (vm.bar && vmLive.mode === "live") {
      vm.bar.style.width = `${Math.min(100, Math.round((clamped / Math.max(0.1, kit.totalSec)) * 100))}%`;
    }
    if (idx !== vmLive.lastSceneIdx && vm.chapters) {
      vmLive.lastSceneIdx = idx;
      vm.chapters.querySelectorAll(".vm-chap-btn").forEach((b) => {
        b.classList.toggle("active", Number(b.dataset.idx) === idx);
      });
    }
  };

  const vmStartLivePlayback = async (fromT = null) => {
    if (!vmLive.open || vmLive.mode !== "live" || !vmLive.kit || appState.recording) return;
    stopMusicPreviewUi();
    vmStopLivePlayback();
    const myGen = vmLive.gen;
    const kit = vmLive.kit;
    const startSec = fromT != null ? Math.max(0, Math.min(kit.totalSec - 0.05, fromT)) : (vmLive.curT >= kit.totalSec - 0.2 ? 0 : vmLive.curT);
    const withSound = Boolean(document.getElementById("videoSoundToggle")?.checked);
    let ac = null;
    let acStart = 0;

    if (withSound && vmLive.audioBuffer) {
      ac = await vmEnsureAc();
      if (myGen !== vmLive.gen || !vmLive.open || vmLive.mode !== "live") return;
      if (ac) {
        const src = ac.createBufferSource();
        src.buffer = vmLive.audioBuffer;
        if (vmLive.audioBuffer.duration < kit.totalSec + 0.25) {
          src.loop = true;
          src.loopStart = 0;
          src.loopEnd = vmLive.audioBuffer.duration;
        }
        const gain = ac.createGain();
        gain.gain.value = 0.82;
        src.connect(gain);
        gain.connect(ac.destination);
        acStart = ac.currentTime + 0.02;
        src.start(acStart, startSec % Math.max(0.1, vmLive.audioBuffer.duration));
        vmLive.audioSrc = src;
      }
    }

    const wallStart = performance.now();
    vmLive.playing = true;
    vmSyncPlayBtn();

    const tick = () => {
      if (!vmLive.playing || myGen !== vmLive.gen || !vmLive.open || vmLive.mode !== "live") return;
      const elapsed = ac && vmLive.audioSrc ? Math.max(0, ac.currentTime - acStart) : (performance.now() - wallStart) / 1000;
      const now = startSec + elapsed;
      if (now >= kit.totalSec) {
        vmDrawLiveAt(kit.totalSec);
        vmStopLivePlayback();
        return;
      }
      vmDrawLiveAt(now);
      vmLive.raf = requestAnimationFrame(tick);
    };
    vmLive.raf = requestAnimationFrame(tick);
  };

  const vmRebuildLive = async ({ autoPlay = true, preserveT = false } = {}) => {
    if (!vmLive.open || appState.recording) return;
    const myGen = ++vmLive.gen;
    vmStopLivePlayback();
    if (vmLive.mode === "ready") {
      vmReleaseVideo();
      vmLive.mode = "live";
      vm.dialog.classList.remove("is-ready");
    }
    vm.dialog.classList.remove("is-recording");
    vm.player.classList.add("hidden");
    vm.live.classList.remove("hidden");
    vmSyncAspectControls();
    vmSyncLiveHeaders();

    const isEn = appState.lang === "en";
    const aspect = appState.videoAspect;
    const musicStyle = appState.videoMusic || "auto";
    const resolvedTrack = resolveVideoMusicTrack(musicStyle, appState.theme);
    const cacheKey = resolvedTrack === "custom" ? `custom:${appState.customAudioName}:${appState.customAudioBuffer?.byteLength || 0}` : resolvedTrack;
    const prevT = preserveT ? vmLive.curT : 0;

    vm.status.textContent = isEn ? "Loading preview & soundtrack…" : "正在载入实时预览与配乐…";
    let decoded = vmLive.audioCache.get(cacheKey) || null;
    if (!decoded) {
      const ac = await vmEnsureAc();
      if (myGen !== vmLive.gen || !vmLive.open) return;
      decoded = await decodeVideoAudioForPreview(ac, musicStyle, appState.theme, appState.customAudioBuffer);
      if (myGen !== vmLive.gen || !vmLive.open) return;
      if (decoded.buffer) vmLive.audioCache.set(cacheKey, decoded);
    }

    const kit = await prepareVideoKit(appActiveViewState(), {
      aspect,
      trackId: decoded.trackId,
      beatGrid: decoded.grid,
      withSound: Boolean(document.getElementById("videoSoundToggle")?.checked),
    });
    if (myGen !== vmLive.gen || !vmLive.open) return;

    vmLive.kit = kit;
    vmLive.audioBuffer = decoded.buffer;
    vmLive.audioTrackId = decoded.trackId;

    const canvas = document.createElement("canvas");
    canvas.width = kit.G.W;
    canvas.height = kit.G.H;
    canvas.className = `vid-live vid-live-${kit.G.id}`;
    vm.live.innerHTML = "";
    vm.live.appendChild(canvas);
    vmLive.canvas = canvas;
    vmLive.ctx = canvas.getContext("2d");

    if (vm.scrub) {
      vm.scrub.min = "0";
      vm.scrub.max = kit.totalSec.toFixed(2);
    }
    vmRenderChapters(kit);
    vmSyncLiveHeaders();
    vmDrawLiveAt(Math.min(prevT, Math.max(0, kit.totalSec - 0.1)));
    appSyncChromeI18n(buildViewModel(appActiveViewState()));

    if (autoPlay) {
      await vmStartLivePlayback(preserveT ? vmLive.curT : 0);
    }
  };

  const vmOpen = () => {
    vmLive.open = true;
    vm.root.classList.remove("hidden");
    document.body.classList.add("vm-open");
    requestAnimationFrame(() => vm.root.classList.add("is-open"));
  };

  const vmClose = () => {
    if (appState.recording) return;
    vmLive.gen += 1;
    vmLive.open = false;
    vmStopLivePlayback();
    stopMusicPreviewUi();
    if (vmLive.ac && vmLive.ac.state === "running") {
      vmLive.ac.suspend().catch(() => {});
    }
    vm.root.classList.remove("is-open");
    document.body.classList.remove("vm-open");
    setTimeout(() => {
      if (vmLive.open) return;
      vm.root.classList.add("hidden");
      vmReleaseVideo();
      vm.live.innerHTML = "";
      vmLive.kit = null;
      vmLive.canvas = null;
      vmLive.ctx = null;
    }, 180);
  };

  const vmOpenStudio = async () => {
    if (appState.recording) return;
    stopMusicPreviewUi();
    vmReleaseVideo();
    vmLive.mode = "live";
    vm.dialog.classList.remove("is-recording", "is-ready");
    vmSyncAspectControls();
    appSyncVideoMusicUi(appState.lang === "en");
    vmOpen();
    await vmRebuildLive({ autoPlay: true, preserveT: false });
  };

  // Sync aspect switching in both sidebar and modal
  const onSelectAspect = (nextAspect) => {
    if (appState.recording) return;
    const clean = nextAspect === "16x9" ? "16x9" : "9x16";
    if (appState.videoAspect === clean) return;
    appState.videoAspect = clean;
    vmSyncAspectControls();
    appSyncChromeI18n(buildViewModel(appActiveViewState()));
    if (vmLive.open) vmRebuildLive({ autoPlay: true, preserveT: false });
  };
  aspectCtl.querySelectorAll(".aspect-btn").forEach((btn) => {
    btn.addEventListener("click", () => onSelectAspect(btn.dataset.aspect));
  });
  if (vm.aspectCtl) {
    vm.aspectCtl.querySelectorAll(".vm-seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => onSelectAspect(btn.dataset.aspect));
    });
  }

  // Video music controls (inside #videoModal — instant live preview on track switch!)
  const stopMusicPreviewUi = () => {
    stopVideoMusicPreview();
    if (appState.videoMusicPreviewing) {
      appState.videoMusicPreviewing = false;
      appSyncVideoMusicUi(appState.lang === "en");
    }
  };
  const soundToggleEl = document.getElementById("videoSoundToggle");
  if (soundToggleEl) {
    soundToggleEl.addEventListener("change", () => {
      if (appState.recording) return;
      if (!soundToggleEl.checked) stopMusicPreviewUi();
      appSyncVideoMusicUi(appState.lang === "en");
      if (vmLive.open) {
        if (vmLive.mode === "ready") {
          vmRebuildLive({ autoPlay: true, preserveT: false });
        } else {
          vmSyncLiveHeaders();
          if (vmLive.playing) vmStartLivePlayback(vmLive.curT);
        }
      }
    });
  }

  const onSelectTrack = (trackId) => {
    if (appState.recording) return;
    stopMusicPreviewUi();
    appState.videoMusic = trackId || "auto";
    if (soundToggleEl && !soundToggleEl.checked) soundToggleEl.checked = true;
    appSyncVideoMusicUi(appState.lang === "en");
    appSyncChromeI18n(buildViewModel(appActiveViewState()));
    if (vmLive.open) vmRebuildLive({ autoPlay: true, preserveT: false });
  };

  const musicSelectEl = document.getElementById("videoMusicSelect");
  if (musicSelectEl) {
    musicSelectEl.addEventListener("change", (e) => onSelectTrack(e.target.value));
  }
  if (vm.musicList) {
    vm.musicList.addEventListener("click", (e) => {
      const btn = e.target.closest(".vm-track[data-track]");
      if (!btn || btn.disabled) return;
      onSelectTrack(btn.dataset.track);
    });
  }

  const musicPreviewBtn = document.getElementById("videoMusicPreviewBtn");
  if (musicPreviewBtn) {
    musicPreviewBtn.addEventListener("click", async () => {
      if (appState.recording) return;
      if (appState.videoMusicPreviewing) {
        stopMusicPreviewUi();
        return;
      }
      vmStopLivePlayback();
      if (soundToggleEl && !soundToggleEl.checked) soundToggleEl.checked = true;
      appState.videoMusicPreviewing = true;
      appSyncVideoMusicUi(appState.lang === "en");
      await previewVideoMusic({
        musicStyle: appState.videoMusic,
        theme: appState.theme,
        customArrayBuffer: appState.customAudioBuffer,
        durationSec: 5.2,
        onEnd: () => {
          appState.videoMusicPreviewing = false;
          appSyncVideoMusicUi(appState.lang === "en");
        },
      });
    });
  }

  const musicImportBtn = document.getElementById("videoMusicImportBtn");
  const musicFileInput = document.getElementById("videoMusicFileInput");
  if (musicImportBtn && musicFileInput) {
    musicImportBtn.addEventListener("click", () => {
      if (!appState.recording) musicFileInput.click();
    });
    musicFileInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      musicFileInput.value = "";
      if (!file) return;
      const isEn = appState.lang === "en";
      try {
        const buf = await file.arrayBuffer();
        appState.customAudioBuffer = buf;
        appState.customAudioName = file.name;
        appState.videoMusic = "custom";
        for (const k of [...vmLive.audioCache.keys()]) {
          if (k.startsWith("custom:")) vmLive.audioCache.delete(k);
        }
        stopMusicPreviewUi();
        if (soundToggleEl && !soundToggleEl.checked) soundToggleEl.checked = true;
        appSyncVideoMusicUi(isEn);
        appFlashStatus(statusEl, isEn ? `Loaded local audio: ${file.name}` : `已载入本地音乐：${file.name}`);
        if (vmLive.open) await vmRebuildLive({ autoPlay: true, preserveT: false });
      } catch {
        appFlashStatus(statusEl, isEn ? "Failed to read audio file" : "音频文件读取失败");
      }
    });
  }
  const musicClearBtn = document.getElementById("videoMusicClearBtn");
  if (musicClearBtn) {
    musicClearBtn.addEventListener("click", () => {
      if (appState.recording) return;
      stopMusicPreviewUi();
      appState.customAudioBuffer = null;
      appState.customAudioName = "";
      for (const k of [...vmLive.audioCache.keys()]) {
        if (k.startsWith("custom:")) vmLive.audioCache.delete(k);
      }
      if (appState.videoMusic === "custom") appState.videoMusic = "auto";
      appSyncVideoMusicUi(appState.lang === "en");
      if (vmLive.open) vmRebuildLive({ autoPlay: true, preserveT: false });
    });
  }

  // Transport controls (Play/Pause, Scrubber, Chapter jump pills)
  if (vm.playBtn) {
    vm.playBtn.addEventListener("click", () => {
      if (!vmLive.open || vmLive.mode !== "live" || appState.recording) return;
      if (vmLive.playing) vmStopLivePlayback();
      else vmStartLivePlayback();
    });
  }
  if (vm.scrub) {
    let scrubResume = false;
    vm.scrub.addEventListener("pointerdown", () => {
      scrubResume = vmLive.playing;
    });
    vm.scrub.addEventListener("input", () => {
      if (vmLive.mode !== "live" || !vmLive.kit) return;
      if (vmLive.playing) {
        scrubResume = true;
        vmStopLivePlayback();
      }
      vmDrawLiveAt(Number(vm.scrub.value));
    });
    vm.scrub.addEventListener("change", () => {
      if (scrubResume && vmLive.mode === "live" && vmLive.open && !appState.recording) {
        scrubResume = false;
        vmStartLivePlayback(Number(vm.scrub.value));
      } else {
        scrubResume = false;
      }
    });
  }
  if (vm.chapters) {
    vm.chapters.addEventListener("click", (e) => {
      const btn = e.target.closest(".vm-chap-btn[data-at]");
      if (!btn || vmLive.mode !== "live" || appState.recording) return;
      const targetT = Number(btn.dataset.at) || 0;
      vmDrawLiveAt(targetT);
      vmStartLivePlayback(targetT);
    });
  }

  const vmRecord = async () => {
    if (appState.recording) return;
    if (!isVideoExportSupported()) return;
    vmLive.gen += 1;
    vmStopLivePlayback();
    stopMusicPreviewUi();
    const isEn = appState.lang === "en";
    const aspect = appState.videoAspect;
    const withSound = Boolean(document.getElementById("videoSoundToggle")?.checked);
    const musicStyle = appState.videoMusic || "auto";
    const musicLabel = getVideoMusicLabel(musicStyle, appState.theme, isEn, appState.customAudioName);
    const ratio = aspect === "16x9" ? "16:9" : "9:16";
    const res = aspect === "16x9" ? "1920×1080" : "1080×1920";

    vmReleaseVideo();
    appState.recording = true;
    vmLive.mode = "recording";
    vidBtn.disabled = true;
    vidBtn.classList.add("is-recording");
    if (soundToggleEl) soundToggleEl.disabled = true;
    vmSyncAspectControls();
    appSyncVideoMusicUi(isEn);
    vm.dialog.dataset.aspect = aspect;
    vm.dialog.classList.add("is-recording");
    vm.dialog.classList.remove("is-ready");
    vm.kicker.textContent = `${isEn ? "VIDEO" : "动态视频"} · ${ratio} · ${res}`;
    vm.title.textContent = isEn ? "Exporting MP4…" : "正在导出视频";
    vm.recText.textContent = "GEN";
    vm.live.innerHTML = "";
    vm.player.classList.add("hidden");
    vm.live.classList.remove("hidden");
    vm.bar.style.width = "4%";
    vm.status.textContent = isEn ? "Preparing frames…" : "准备画面…";
    vm.tip.textContent = isEn
      ? "Keep this tab in front while exporting — switching away drops frames."
      : "导出时请保持本页在前台，切走会掉帧。";
    vm.dl.disabled = true;
    vm.copyDesc.disabled = false;
    vm.again.classList.add("hidden");
    vm.again.disabled = true;
    vm.close.disabled = true;
    vm.dlText.textContent = isEn ? "Exporting…" : "正在导出…";
    vm.dlDesc.textContent = isEn ? "Available once export finishes" : "导出完成后可下载";
    vmSetMeta([
      [isEn ? "Aspect" : "比例", `${ratio} · ${res}`],
      [isEn ? "Theme" : "主题", (appState.lang === "en" ? SKIN_LABELS.en : SKIN_LABELS.zh)[appState.theme] || appState.theme],
      [isEn ? "Audio" : "配乐", withSound ? musicLabel : isEn ? "Silent" : "静音"],
    ]);
    if (!vmLive.open) vmOpen();
    vidTitle.textContent = isEn ? "Exporting…" : "导出中…";
    appFlashStatus(statusEl, isEn ? `Exporting ${ratio} video…` : `正在导出 ${ratio} 视频…`, true);

    try {
      const revision = appState.privacyRevision;
      const out = await exportStoryVideo(appActiveViewState(), {
        withSound,
        aspect,
        musicStyle,
        customAudioArrayBuffer: appState.customAudioBuffer,
        previewHost: vm.live,
        isCurrent: () => revision === appState.privacyRevision,
        onProgress(p) {
          if (p.text) vm.status.textContent = p.label ? `${p.text} · ${p.label}` : p.text;
          if (p.scene && p.total) {
            vm.bar.style.width = `${Math.min(97, Math.round((p.scene / p.total) * 94))}%`;
          }
        },
      });
      if (revision !== appState.privacyRevision) {
        vm.live.replaceChildren();
        throw new Error(isEn ? "Privacy settings changed. Export again." : "隐私设置已更新，请重新导出。");
      }
      const url = URL.createObjectURL(out.blob);
      appState.lastVideo = { ...out, url };
      vmLive.mode = "ready";
      vm.bar.style.width = "100%";
      vm.live.innerHTML = "";
      vm.live.classList.add("hidden");
      vm.player.src = url;
      vm.player.classList.remove("hidden");
      vm.player.currentTime = 0;
      vm.player.play().catch(() => {});
      vm.dialog.classList.remove("is-recording");
      vm.dialog.classList.add("is-ready");
      vm.title.textContent = isEn ? "Export ready — download anytime" : "视频已导出，点下方保存";
      vm.status.textContent = isEn ? "Export finished. Nothing saved to disk yet." : "导出完成，尚未保存到硬盘。";
      vm.tip.textContent =
        out.ext === "mp4"
          ? isEn
            ? "MP4 (H.264), ready for upload. Switch track or aspect to return to live preview."
            : "MP4（H.264）可直接上传；点击任意配乐或比例可随时切回实时预览。"
          : isEn
            ? "Exported as WebM. Convert if needed: ffmpeg -i in.webm -c:v libx264 -pix_fmt yuv420p out.mp4"
            : "当前浏览器输出 WebM，如需转 MP4 可运行：ffmpeg -i in.webm -c:v libx264 -pix_fmt yuv420p out.mp4";
      vmSetMeta([
        [isEn ? "Aspect" : "比例", `${ratio} · ${out.width}×${out.height}`],
        [isEn ? "Length" : "时长", `${out.seconds.toFixed(1)} s · 30 fps`],
        [isEn ? "Format" : "格式", `${out.ext.toUpperCase()}${out.ext === "mp4" ? " · H.264" : ""}`],
        [isEn ? "Size" : "大小", `${out.sizeMB.toFixed(1)} MB`],
        [isEn ? "Audio" : "配乐", withSound ? musicLabel : isEn ? "Silent" : "静音"],
      ]);
      vm.dl.disabled = false;
      vm.copyDesc.disabled = false;
      vm.dlText.textContent = isEn ? "Download video" : "下载视频";
      vm.dlDesc.textContent = out.filename;
      vm.again.textContent = isEn ? "Back to live preview" : "返回实时预览";
      vm.again.classList.remove("hidden");
      vm.again.disabled = false;
      appFlashStatus(statusEl, isEn ? `Video ready (${out.sizeMB.toFixed(1)} MB)` : `视频已生成（${out.sizeMB.toFixed(1)} MB）`);
    } catch (err) {
      vmLive.mode = "live";
      vm.dialog.classList.remove("is-recording");
      vm.title.textContent = isEn ? "Export didn't finish" : "导出没有完成";
      vm.status.textContent = err?.message || (isEn ? "The browser blocked video export." : "浏览器限制了视频导出。");
      vm.dlText.textContent = isEn ? "Export MP4 video" : "导出 MP4 视频";
      vm.dlDesc.textContent = isEn ? "Retry export" : "点击重试导出";
      vm.dl.disabled = !isVideoExportSupported();
      vm.again.textContent = isEn ? "Back to live preview" : "返回实时预览";
      vm.again.classList.remove("hidden");
      vm.again.disabled = false;
      appFlashStatus(statusEl, isEn ? `Video export interrupted: ${vm.status.textContent}` : `视频导出未完成：${vm.status.textContent}`);
    } finally {
      appState.recording = false;
      vidBtn.disabled = false;
      vidBtn.classList.remove("is-recording");
      if (soundToggleEl) soundToggleEl.disabled = false;
      vm.close.disabled = false;
      vmSyncAspectControls();
      appSyncChromeI18n(buildViewModel(appActiveViewState()));
    }
  };

  vidBtn.addEventListener("click", vmOpenStudio);
  vm.again.addEventListener("click", () => {
    if (appState.recording) return;
    vmRebuildLive({ autoPlay: true, preserveT: false });
  });
  vm.close.addEventListener("click", vmClose);
  vm.root.addEventListener("click", (e) => {
    if (e.target === vm.root) vmClose();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !vm.root.classList.contains("hidden")) vmClose();
  });

  vm.copyDesc.addEventListener("click", async () => {
    const M = buildViewModel(appActiveViewState());
    const isEn = M.isEn;
    const mmss = (t) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
    let chapList;
    if (vmLive.kit?.scenes?.length) {
      let acc = 0;
      chapList = vmLive.kit.scenes.map((sc) => {
        const out = { t: Math.floor(acc), label: isEn ? sc.labelEn : sc.labelZh };
        acc += sc.dur;
        return out;
      });
    } else {
      chapList = getVideoChapters(isEn, appState.theme, false, {
        deck: M.deck, letterPages: M.letterPages,
        musicStyle: appState.videoMusic === "custom" ? "auto" : appState.videoMusic,
      });
    }
    const chapters = chapList.map((c) => `${mmss(c.t)} ${c.label}`).join("\n");
    const txt = buildVideoDescriptionText(M, chapters, APP_REPO_URL);
    const ok = await appCopyText(txt);
    vm.copyDesc.textContent = ok
      ? isEn ? "Copied ✓" : "已复制 ✓"
      : isEn ? "Copy failed" : "复制失败";
    setTimeout(() => {
      vm.copyDesc.textContent = appState.lang === "en" ? "Copy description (with chapters)" : "复制视频简介（含章节时间）";
    }, 1600);
  });

  vm.dl.addEventListener("click", () => {
    if (appState.recording) return;
    if (vmLive.mode === "ready" && appState.lastVideo) {
      const v = appState.lastVideo;
      saveVideoBlob(v.blob, v.filename);
      const isEn = appState.lang === "en";
      vm.dlText.textContent = isEn ? "Saved ✓ — download again" : "已保存 ✓ 再存一份";
      appFlashStatus(statusEl, isEn ? `Saved ${v.filename}` : `已保存 ${v.filename}`);
      return;
    }
    vmRecord();
  });

  // Copy Rewrite Prompt (skip re-scanning, 10s fresh narrative voice)
  const rewriteBtn = document.getElementById("copyRewriteBtn");
  if (rewriteBtn) {
    rewriteBtn.addEventListener("click", async () => {
      const isEn = appState.lang === "en";
      const promptText = appBuildRewritePrompt(isEn, appState.summary);
      const ok = await appCopyText(promptText);
      if (ok) {
        rewriteBtn.classList.add("is-copied");
        setTimeout(() => rewriteBtn.classList.remove("is-copied"), 1500);
        appFlashStatus(
          statusEl,
          isEn ? "Copied rewrite prompt" : "已复制重写指令，直接发给本机 Agent 即可"
        );
      } else {
        appFlashStatus(statusEl, isEn ? "Clipboard blocked" : "复制被拦截，请重试");
      }
    });
  }
}

async function bootApp() {
  const q = new URLSearchParams(location.search);
  const wantCheckup = q.get("view") === "checkup" || location.pathname === "/checkup";

  let data = typeof window !== "undefined" ? window.__WRAPPED_DATA__ : null;
  if (!data) {
    const res = await fetch("/api/data");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
  }

  const qLang = q.get("lang");
  if (qLang === "en" || qLang === "zh") appState.lang = qLang;
  else if (data.defaultLang === "en" || data.defaultLang === "zh") appState.lang = data.defaultLang;
  const qTheme = q.get("theme");
  if (qTheme && PALETTES[qTheme]) appState.theme = qTheme;
  else if (data.defaultTheme && PALETTES[data.defaultTheme]) appState.theme = data.defaultTheme;
  const qPriv = q.get("privacy");
  if (qPriv === "personal" || qPriv === "alias" || qPriv === "redact") {
    appState.options.privacyMode = qPriv;
  } else if (data.defaultPrivacy === "personal" || data.defaultPrivacy === "alias" || data.defaultPrivacy === "redact") {
    appState.options.privacyMode = data.defaultPrivacy;
  } else {
    // Safe-by-default privacy: start in alias mode so exported cards never expose real local folder names by surprise.
    appState.options.privacyMode = "alias";
  }

  appState.summary = data.summary;
  appState.narrative = data.narrative || data.summary.defaultNarrative;
  appState.localLabels = data.localLabels || null;
  appState.paSummary = data.paSummary || null;
  appState.paLocalLabels = data.paLocalLabels || null;
  appState.checkup = data.checkup || null;
  appState.includePa = false;
  appState.options.redactStyle = "mosaic";

  const brandMascotEl = document.getElementById("brandMascot");
  if (brandMascotEl) brandMascotEl.src = BRAND_LOGO_DATA_URI;

  appInitControls();
  appInitShell();

  // Optional deep-link params: ?lang=en&theme=ink&tone=fieldnotes&card=2&privacy=redact&eval=1&owner=Alex
  if (qLang === "en" || qLang === "zh") appState.lang = qLang;
  if (appState.lang === "en" && appState.theme === "guofeng") appState.theme = "receipt";
  if (appHasDemoPa() && q.get("pa") === "1") {
    appState.includePa = true;
  }
  const initOwner = q.has("owner") ? q.get("owner") : data.defaultOwner || "";
  if (initOwner) {
    const cleanOwner = Array.from(String(initOwner).replace(/[\r\n\t]+/g, " ").trim()).slice(0, 20).join("");
    appState.options.customOwner = cleanOwner;
    const ownerEl = document.getElementById("customOwnerInput");
    if (ownerEl) ownerEl.value = cleanOwner;
  }
  const qTone = q.get("tone");
  if (qTone) appState.tone = normalizeToneKey(qTone);
  const deck = buildViewModel(appActiveViewState()).deck;
  const cardIdx = q.get("card") === "letter" ? deck.indexOf("letter") + 1 : Number(q.get("card"));
  if (cardIdx >= 1 && cardIdx <= deck.length) appState.activeIndex = cardIdx - 1;

  appRenderAll({ animate: true });
  const initMascots = sbtiCollectCodes(buildViewModel(appActiveViewState()).sbti);
  if (initMascots.length) sbtiPreloadMascots(initMascots);
  if (document.fonts?.ready) document.fonts.ready.then(() => appRenderAll({ animate: false }));

  // Auto-open Agent Checkup (Beta) dialog when launched with --eval, ?eval=1, or /checkup
  const openEval =
    q.get("eval") === "1" ||
    (data.defaultShowEval && q.get("eval") !== "0") ||
    wantCheckup;
  if (openEval) {
    const evalDlg = document.getElementById("evalModal");
    if (evalDlg && typeof evalDlg.showModal === "function") {
      appRenderEvalModal(buildViewModel(appActiveViewState()));
      evalDlg.showModal();
    }
  } else if (location.hash === "#sbti" || q.get("sbti") === "1") {
    const sbtiIdx = deck.indexOf("sbti");
    if (sbtiIdx >= 0) {
      appState.activeIndex = sbtiIdx;
      appRenderAll({ animate: false });
    }
    appOpenSbtiCodex({ section: "verdict" });
  }
}

bootApp().catch((err) => {
  const stage = document.getElementById("cardStage");
  if (stage) stage.innerHTML = `<div style="padding:20px">加载本地数据失败 / Failed to load local data: ${escHtml(err?.message || err)}</div>`;
});
