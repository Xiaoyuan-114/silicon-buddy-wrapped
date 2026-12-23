/**
 * Silicon Buddy Wrapped · Art-Direction Theme Renderers (acid / risograph / guofeng)
 *   - acid      (酸性海报 / Acid Poster · Swiss Brutalist × Spotify Wrapped)
 *   - risograph (孔版印画 / Riso Zine · Indie Art Catalog + Halftone + Overprint)
 *   - guofeng   (红墙奏折 / Palace Red · Forbidden City Mineral Palette + Brocade Frame + Imperial Motion)
 *
 * Attaches Canvas 2D, Video, and DOM renderers onto export.js via attachThemeRenderers().
 *
 * Bundling note: concatenated into ONE IIFE in buildPortableHtml().
 * Top-level identifiers use semantic `ACID_` / `RISO_` / `GUOFENG_` / `PALACE_` names
 * and remain collision-free across all bundled web modules.
 */

import {
  ACID_DISPLAY,
  CARD_H,
  CARD_W,
  GUOFENG_BODY,
  GUOFENG_DISPLAY,
  MONO,
  RISO_SERIF,
  attachThemeRenderers,
  drawSquareSeal,
  erodeDots,
  erodeInk,
  escHtml,
  expAnimProg,
  expAnimWrap,
  expSealPress,
  getSealArcSpec,
  getSealWordSpec,
  hashStr,
  isLatinSeal,
  measure,
  mulberry32,
  para,
  rrect,
  rule,
  sealFontSize,
  setFont,
  text,
  vrule,
} from "./export.js";

const GUOFENG_GZ_STEMS = "甲乙丙丁戊己庚辛壬癸";
const GUOFENG_GZ_BRANCHES = "子丑寅卯辰巳午未申酉戌亥";
const GUOFENG_CN_SCROLL_NUMS = ["壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖", "拾"];
const GUOFENG_ROMAN_SCROLL_NUMS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
const PALACE_FRAME = { inset: 9, band: 8, gap: 3 };
const GUOFENG_SLIP_LABELS = {
  cover: "人物志",
  sbti: "御批品鉴",
  receipt: "户部钱粮",
  arena: "群英谱",
  models: "天工神机",
  videoDuo: "群英神机",
  projects: "工部营建",
  toolkit: "百工秘籍",
  skills: "百工秘籍",
  eval: "考功体检",
  milestones: "寅夜记事",
  letter: "尺素手札",
  letter2: "尺素手札",
};

function artClamp(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function artEaseOutQuad(t) {
  const x = artClamp(t);
  return 1 - (1 - x) * (1 - x);
}

function artEaseOutQuart(t) {
  const x = artClamp(t);
  return 1 - Math.pow(1 - x, 4);
}

function artEaseInOutSine(t) {
  const x = artClamp(t);
  return 0.5 - 0.5 * Math.cos(Math.PI * x);
}

function palaceAccordionProgress(lt, T, N) {
  if (lt <= 0) return 0;
  if (lt >= T) return 1;
  const raw = artEaseOutQuad(artClamp(lt / T)) * N;
  const k = Math.floor(Math.min(raw, N - 1e-6));
  const f = raw - k;
  return (k + artEaseInOutSine(f)) / N;
}

function getGuofengVideoState(ctx, kit) {
  if (kit.gf) return kit.gf;
  const { G, M } = kit;
  const sheen = ctx.createLinearGradient(0, 0, 260, 0);
  sheen.addColorStop(0, "rgba(255, 232, 170, 0)");
  sheen.addColorStop(0.5, "rgba(255, 232, 170, 0.20)");
  sheen.addColorStop(1, "rgba(255, 232, 170, 0)");

  const bar = ctx.createLinearGradient(G.barX0, 0, G.barX1, 0);
  bar.addColorStop(0, "#8A6215");
  bar.addColorStop(0.5, "#E2B85A");
  bar.addColorStop(1, "#C9A15A");

  const gleam = ctx.createLinearGradient(-110, 0, 110, 0);
  gleam.addColorStop(0, "rgba(255, 236, 190, 0)");
  gleam.addColorStop(0.5, "rgba(255, 236, 190, 0.14)");
  gleam.addColorStop(1, "rgba(255, 236, 190, 0)");

  const slipSheen = ctx.createLinearGradient(0, -14, 0, 14);
  slipSheen.addColorStop(0, "rgba(255, 244, 214, 0)");
  slipSheen.addColorStop(0.5, "rgba(255, 244, 214, 0.20)");
  slipSheen.addColorStop(1, "rgba(255, 244, 214, 0)");

  // Subtle 如意云 outlines cached once for wide desk margins (>= 80px)
  const cw = CARD_W * G.cardScale;
  const leftMargin = G.cardCx - cw / 2;
  const clouds = [];
  if (typeof Path2D !== "undefined" && leftMargin >= 80) {
    const p1 = new Path2D("M0 18 C8 4 28 4 34 15 C42 7 58 10 60 22 C70 18 82 24 80 34 C76 42 58 42 46 38 C32 42 12 40 4 32 C-4 27 -4 21 0 18 Z");
    const p2 = new Path2D("M0 14 C10 2 26 4 32 14 C40 6 56 8 60 18 C68 16 76 22 72 30 C64 36 46 35 34 32 C22 36 8 34 2 26 C-3 22 -2 17 0 14 Z");
    clouds.push(
      { path: p1, x: Math.max(24, leftMargin * 0.22), y: G.H * 0.28, s: 1.05, dir: 1 },
      { path: p2, x: G.wide ? G.barX1 - 160 : G.W - 110, y: G.H * 0.72, s: 0.95, dir: -1 }
    );
  }

  const yrStr = String(M.year || "");
  const outroSealLines = M.isEn
    ? ["FIN"]
    : /^\d{4}$/.test(yrStr)
      ? [guofengGanzhiOf(yrStr), "岁末"]
      : ["阶段", "雅印"];

  kit.gf = { sheen, bar, gleam, slipSheen, clouds, outroSealLines };
  return kit.gf;
}

function drawPalaceScrollRod(ctx, pos, start, len, vertical, side, alpha) {
  if (alpha <= 0.004) return;
  ctx.save();
  ctx.globalAlpha *= artClamp(alpha);
  if (vertical) {
    // Under/outer shadow beside the vertical 紫檀 rod
    ctx.fillStyle = "rgba(30, 6, 2, 0.18)";
    ctx.fillRect(pos + (side > 0 ? 6 : -12), start, 6, len);
    // 紫檀 body (12px thick)
    ctx.fillStyle = "#5A2A14";
    ctx.fillRect(pos - 6, start, 12, len);
    // 2px gilt highlight line
    ctx.fillStyle = "#E2B85A";
    ctx.fillRect(pos - 2, start, 2, len);
    // Gold circular 轴头 end caps (r = 9)
    for (const ey of [start, start + len]) {
      ctx.beginPath();
      ctx.arc(pos, ey, 9, 0, Math.PI * 2);
      ctx.fillStyle = "#C9A15A";
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = "#8A6215";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(pos, ey, 4, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 244, 214, 0.55)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  } else {
    // Under-shadow below horizontal 紫檀 rod
    ctx.fillStyle = "rgba(30, 6, 2, 0.18)";
    ctx.fillRect(start, pos + 8, len, 6);
    // 紫檀 body (12px thick)
    ctx.fillStyle = "#5A2A14";
    ctx.fillRect(start, pos - 4, len, 12);
    // 2px gilt highlight line 3px from top
    ctx.fillStyle = "#E2B85A";
    ctx.fillRect(start, pos - 1, len, 2);
    // Gold circular 轴头 end caps (r = 9)
    for (const ex of [start, start + len]) {
      ctx.beginPath();
      ctx.arc(ex, pos + 2, 9, 0, Math.PI * 2);
      ctx.fillStyle = "#C9A15A";
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = "#8A6215";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ex, pos + 2, 4, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 244, 214, 0.55)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawGuofengOutroSeal(ctx, cx, cy, size, lines, qRel) {
  if (qRel <= 0) return;
  const land = 0.28;
  const settle = 0.14;
  let s;
  let alpha;
  if (qRel <= land) {
    const a = artClamp(qRel / land);
    s = 1.16 + (0.985 - 1.16) * (a * a);
    alpha = artClamp(a / 0.6);
  } else {
    const b = artClamp((qRel - land) / settle);
    s = 0.985 + 0.015 * artEaseOutQuart(b);
    alpha = 1;
  }
  if (alpha <= 0.004) return;
  const h = size / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.035);
  // 印泥晕 square vermilion halo after landing
  if (qRel > land) {
    const hh = (qRel - land) / 0.62;
    if (hh > 0 && hh < 1) {
      ctx.strokeStyle = "#E2B85A";
      ctx.lineWidth = 2;
      const r1 = h * (1.06 + 0.30 * hh);
      ctx.globalAlpha = 0.34 * (1 - hh);
      ctx.strokeRect(-r1, -r1, r1 * 2, r1 * 2);
      ctx.strokeStyle = "#A8321F";
      ctx.lineWidth = 1.6;
      const r2 = h * (1.03 + 0.16 * hh);
      ctx.globalAlpha = 0.26 * (1 - hh);
      ctx.strokeRect(-r2, -r2, r2 * 2, r2 * 2);
    }
  }
  ctx.globalAlpha = alpha * 0.96;
  ctx.scale(s, s);
  ctx.fillStyle = "#A8321F";
  rrect(ctx, -h, -h, size, size, 3);
  ctx.fill();
  ctx.strokeStyle = "#E2B85A";
  ctx.lineWidth = 1.5;
  rrect(ctx, -h + 1, -h + 1, size - 2, size - 2, 2.5);
  ctx.stroke();
  ctx.strokeStyle = "#F4EAD3";
  ctx.lineWidth = 1.6;
  rrect(ctx, -h + 5.5, -h + 5.5, size - 11, size - 11, 1.5);
  ctx.stroke();
  const fs = lines.length >= 2 ? size * 0.31 : size * 0.36;
  const n = lines.length;
  lines.forEach((ln, i) => {
    text(ctx, ln, 0, (i - (n - 1) / 2) * fs * 1.15 + fs * 0.35, {
      size: fs,
      weight: 900,
      family: GUOFENG_DISPLAY,
      color: "#F4EAD3",
      align: "center",
      spacing: n >= 2 ? 2 : 1.5,
      maxW: size - 16,
    });
  });
  ctx.restore();
}

function guofengGanzhiOf(year) {
  const y = Number(String(year).slice(0, 4)) || new Date().getFullYear();
  const k = (((y - 4) % 60) + 60) % 60;
  return GUOFENG_GZ_STEMS[k % 10] + GUOFENG_GZ_BRANCHES[k % 12];
}

function guofengRomanOf(year) {
  let n = Number(String(year).slice(0, 4)) || 0;
  const map = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let out = "";
  for (const [v, sym] of map) while (n >= v) { out += sym; n -= v; }
  return out || String(year);
}

function buildPalaceFrameGeometry(w = CARD_W, h = CARD_H) {
  const { inset: o, band: b, gap } = PALACE_FRAME;
  const f = (v) => +v.toFixed(2);
  const units = 6;
  const s = b / units;
  const spiral = [[1, 6], [1, 1], [5, 1], [5, 5], [3, 5], [3, 3]];
  const sides = [
    { len: w - 2 * (o + b), map: (a, v) => [o + b + a, o + v] },
    { len: w - 2 * (o + b), map: (a, v) => [o + b + a, h - o - v] },
    { len: h - 2 * (o + b), map: (a, v) => [o + v, o + b + a] },
    { len: h - 2 * (o + b), map: (a, v) => [w - o - v, o + b + a] },
  ];
  const parts = [];
  for (const side of sides) {
    const pitch = units * s;
    const n = Math.floor(side.len / pitch);
    const off = (side.len - n * pitch) / 2;
    for (let i = 0; i < n; i++) {
      const base = off + i * pitch;
      const pts = spiral.map(([a, v]) => side.map(base + a * s, v * s));
      parts.push(`M${f(pts[0][0])} ${f(pts[0][1])}${pts.slice(1).map(([x, y]) => `L${f(x)} ${f(y)}`).join("")}`);
    }
  }
  return {
    outer: { x: o, y: o, w: w - 2 * o, h: h - 2 * o },
    inner: { x: o + b, y: o + b, w: w - 2 * (o + b), h: h - 2 * (o + b) },
    gilt: { x: o + b + gap, y: o + b + gap, w: w - 2 * (o + b + gap), h: h - 2 * (o + b + gap) },
    spirals: parts.join(""),
    corners: [[o, o], [w - o - b, o], [o, h - o - b], [w - o - b, h - o - b]].map(([x, y]) => ({ x, y, s: b })),
  };
}

function buildPalaceGoldFlecks(w = CARD_W, h = CARD_H, seed = "palace") {
  const rnd = mulberry32(hashStr(seed));
  const out = [];
  for (let i = 0; i < 70; i++) {
    const big = rnd() > 0.86;
    out.push({
      cx: +(24 + rnd() * (w - 48)).toFixed(1),
      cy: +(24 + rnd() * (h - 48)).toFixed(1),
      r: +((big ? 0.9 : 0.35) + rnd() * (big ? 0.9 : 0.55)).toFixed(2),
      a: +((big ? 0.32 : 0.22) + rnd() * 0.18).toFixed(2),
    });
  }
  return out;
}

function buildPalaceWaveGeometry(W, H, bandH) {
  const f = (v) => +v.toFixed(1);
  const liTop = H - bandH * 0.38;
  const stripes = [];
  const step = Math.max(7, bandH * 0.06);
  let k = 0;
  for (let x = -step; x < W + step; x += step, k++) {
    const amp = step * 0.35;
    stripes.push({
      tone: k % 3,
      d: `M${f(x)} ${f(H)}C${f(x - amp)} ${f(H - (H - liTop) * 0.35)},${f(x + amp)} ${f(H - (H - liTop) * 0.7)},${f(x)} ${f(liTop)}`,
    });
  }
  const r = bandH * 0.12;
  const rows = [];
  for (let j = 3; j >= 0; j--) {
    const y = liTop - j * r * 0.78;
    const offset = (j % 2) * r;
    const scales = [];
    for (let x = -r + offset; x < W + r; x += r * 2) scales.push({ x: f(x), y: f(y), r: f(r) });
    rows.push({ j, scales });
  }
  const peak = (cx, ph, pw) => {
    const base = liTop - r * 0.4;
    const top = base - ph;
    return {
      outline: `M${f(cx - pw / 2)} ${f(base)}L${f(cx - pw * 0.34)} ${f(top + ph * 0.42)}L${f(cx - pw * 0.18)} ${f(top + ph * 0.3)}L${f(cx - pw * 0.06)} ${f(top)}L${f(cx + pw * 0.1)} ${f(top + ph * 0.16)}L${f(cx + pw * 0.24)} ${f(top + ph * 0.1)}L${f(cx + pw * 0.38)} ${f(top + ph * 0.46)}L${f(cx + pw / 2)} ${f(base)}Z`,
      facets: `M${f(cx - pw * 0.06)} ${f(top)}L${f(cx - pw * 0.02)} ${f(base)}M${f(cx - pw * 0.18)} ${f(top + ph * 0.3)}L${f(cx - pw * 0.22)} ${f(base)}M${f(cx + pw * 0.24)} ${f(top + ph * 0.1)}L${f(cx + pw * 0.2)} ${f(base)}M${f(cx - pw * 0.3)} ${f(top + ph * 0.62)}H${f(cx + pw * 0.34)}`,
    };
  };
  const peaks = [peak(W / 2, bandH * 0.78, bandH * 0.62), peak(W * 0.16, bandH * 0.44, bandH * 0.36), peak(W * 0.84, bandH * 0.44, bandH * 0.36)];
  return { liTop, stripes, rows, peaks, r };
}

function drawPalaceWaves(ctx, W, H, bandH, { wall = "#7A2A21", alpha = 1 } = {}) {
  if (typeof Path2D === "undefined") return;
  const g = buildPalaceWaveGeometry(W, H, bandH);
  const tones = ["rgba(226, 184, 90, 0.55)", "rgba(127, 169, 190, 0.45)", "rgba(141, 184, 163, 0.40)"];
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineWidth = Math.max(1, bandH * 0.012);
  for (const st of g.stripes) {
    ctx.strokeStyle = tones[st.tone];
    ctx.stroke(new Path2D(st.d));
  }
  for (const row of g.rows) {
    for (const sc of row.scales) {
      ctx.beginPath();
      ctx.moveTo(sc.x - sc.r, sc.y);
      ctx.arc(sc.x, sc.y, sc.r, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = wall;
      ctx.fill();
      ctx.strokeStyle = tones[0];
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, sc.r * 0.62, Math.PI, 0);
      ctx.strokeStyle = tones[1];
      ctx.stroke();
    }
  }
  for (const p of g.peaks) {
    ctx.fillStyle = wall;
    ctx.fill(new Path2D(p.outline));
    ctx.strokeStyle = tones[0];
    ctx.stroke(new Path2D(p.outline));
    ctx.strokeStyle = tones[2];
    ctx.stroke(new Path2D(p.facets));
  }
  ctx.restore();
}

function drawPalaceEave(ctx, W, h = 44) {
  ctx.save();
  const g = ctx.createLinearGradient(0, 0, 0, h * 0.55);
  g.addColorStop(0, "#9A6B1F");
  g.addColorStop(1, "#C99A3A");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, h * 0.55);
  const r = h * 0.3;
  for (let x = r; x < W + r; x += r * 2.15) {
    ctx.beginPath();
    ctx.arc(x, h * 0.58, r, 0, Math.PI * 2);
    ctx.fillStyle = "#B8862C";
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "rgba(90, 52, 12, 0.55)";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, h * 0.58, r * 0.55, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 236, 190, 0.45)";
    ctx.stroke();
  }
  const sh = ctx.createLinearGradient(0, h * 0.85, 0, h * 1.6);
  sh.addColorStop(0, "rgba(40, 10, 6, 0.35)");
  sh.addColorStop(1, "rgba(40, 10, 6, 0)");
  ctx.fillStyle = sh;
  ctx.fillRect(0, h * 0.85, W, h * 0.75);
  ctx.restore();
}

function drawPalaceFrame(ctx, pal, w, h) {
  if (typeof Path2D === "undefined") return;
  const g = buildPalaceFrameGeometry(w, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(g.outer.x, g.outer.y, g.outer.w, g.outer.h);
  ctx.rect(g.inner.x, g.inner.y, g.inner.w, g.inner.h);
  ctx.fillStyle = "rgba(30, 79, 110, 0.07)";
  ctx.fill("evenodd");
  ctx.strokeStyle = pal.accent2;
  ctx.lineWidth = 1.1;
  ctx.strokeRect(g.outer.x, g.outer.y, g.outer.w, g.outer.h);
  ctx.lineWidth = 0.7;
  ctx.strokeRect(g.inner.x, g.inner.y, g.inner.w, g.inner.h);
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 0.7;
  ctx.lineJoin = "miter";
  ctx.stroke(new Path2D(g.spirals));
  ctx.globalAlpha = 1;
  for (const c of g.corners) {
    ctx.fillStyle = pal.accent;
    ctx.fillRect(c.x, c.y, c.s, c.s);
    ctx.strokeStyle = pal.paper;
    ctx.lineWidth = 0.75;
    ctx.strokeRect(c.x + 2, c.y + 2, c.s - 4, c.s - 4);
    ctx.fillStyle = pal.paper;
    ctx.fillRect(c.x + c.s / 2 - 0.8, c.y + c.s / 2 - 0.8, 1.6, 1.6);
  }
  ctx.strokeStyle = pal.gold || "#C9A15A";
  ctx.lineWidth = 0.8;
  ctx.strokeRect(g.gilt.x, g.gilt.y, g.gilt.w, g.gilt.h);
  ctx.restore();
}

function drawPalaceHuiGlyph(ctx, pal, x, y, s) {
  ctx.save();
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = Math.max(1, s * 0.13);
  ctx.strokeRect(x, y, s, s);
  ctx.fillStyle = pal.accent;
  ctx.fillRect(x + s * 0.32, y + s * 0.32, s * 0.36, s * 0.36);
  ctx.restore();
}

function buildRisoHalftoneDots(width = CARD_W) {
  const dots = [];
  const xStart = width - 150;
  const xEnd = width - 22;
  const yStart = 9;
  const yEnd = 52;
  const step = 8.5;
  let row = 0;
  for (let y = yStart; y <= yEnd; y += step * 0.86) {
    const xOff = (row % 2) * (step * 0.5);
    for (let x = xStart + xOff; x <= xEnd; x += step) {
      const nx = (x - xStart) / Math.max(1, xEnd - xStart);
      const ny = 1 - (y - yStart) / Math.max(1, yEnd - yStart);
      const strength = nx * 0.68 + ny * 0.32;
      if (strength > 0.26) {
        dots.push({
          cx: +x.toFixed(1),
          cy: +y.toFixed(1),
          r: +(0.45 + strength * 1.65).toFixed(2),
        });
      }
    }
    row += 1;
  }
  return dots;
}

function buildRisoRegMarks(width = CARD_W, height = CARD_H) {
  const m = 15;
  return [
    { x: m, y: m },
    { x: width - m, y: m },
    { x: m, y: height - m },
    { x: width - m, y: height - m },
  ];
}

function risoSealIssueTag(year) {
  const raw = year == null || year === "" ? String(new Date().getFullYear()) : String(year).trim();
  if (/^\d{4}$/.test(raw)) return `№${raw.slice(-2)}`;
  if (raw.toUpperCase() === "ALL") return "№ALL";
  if (/^\d{1,3}D$/i.test(raw)) return `№${raw.toUpperCase()}`;
  if (/^\d{2}[–-]\d{2}$/.test(raw)) return `№${raw.replace("-", "–")}`;
  return "№00";
}

function drawGuofengVerticalSlip(ctx, pal, str, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = pal.paperSub;
  rrect(ctx, x, y, w, h, 2);
  ctx.fill();
  ctx.strokeStyle = pal.rule;
  ctx.lineWidth = 1;
  rrect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 2);
  ctx.stroke();
  ctx.fillStyle = pal.accent;
  ctx.fillRect(x + 1, y + 1, w - 2, 2.5);
  ctx.strokeStyle = pal.hair;
  ctx.lineWidth = 0.5;
  ctx.strokeRect(x + 3, y + 5, w - 6, h - 8);

  const fs = 11.2;
  const colStep = 17.5;
  const maxCols = 4;
  const padTop = 10;
  const maxY = h - 10;
  setFont(ctx, 500, fs, GUOFENG_BODY);
  ctx.fillStyle = pal.inkSec;

  const segs = [];
  const raw = String(str || "").trim();
  const re = /[A-Za-z0-9#./_\-+]+|\s+|./gsu;
  let m;
  while ((m = re.exec(raw))) {
    if (/^\s+$/.test(m[0])) continue;
    segs.push(m[0]);
  }

  for (let c = 1; c < maxCols; c++) {
    const rx = x + w - 8 - c * colStep;
    if (rx > x + 6) vrule(ctx, rx, y + 9, y + h - 8, pal.hair, 0.5);
  }

  let col = 0;
  let cy = y + padTop;
  const colX = (c) => x + w - 8 - c * colStep - colStep / 2 + 1;

  for (let idx = 0; idx < segs.length; idx++) {
    const seg = segs[idx];
    const isAscii = /^[\x20-\x7E]+$/.test(seg) && seg.length > 1;
    const adv = isAscii ? ctx.measureText(seg).width + 3 : fs * 1.12;
    if (cy + adv > y + maxY) {
      col += 1;
      cy = y + padTop;
      if (col >= maxCols) break;
    }
    const cx = colX(col);
    if (isAscii) {
      ctx.save();
      ctx.translate(cx - fs * 0.3, cy + 1);
      ctx.rotate(Math.PI / 2);
      ctx.textAlign = "left";
      ctx.fillText(seg, 0, 0);
      ctx.restore();
    } else {
      ctx.textAlign = "center";
      ctx.fillText(seg, cx, cy + fs * 0.85);
    }
    cy += adv;
  }
  ctx.textAlign = "left";
  ctx.restore();
}

export const ART_THEME_RENDERERS = {
  acid: {
    getHeader({ cardId, langKey, year, isCalendarYear, posNo, totalNo, isStandaloneEval, ownerName, spec }) {
      const entry = spec.kickerMap[langKey]?.[cardId] || spec.kickerMap[langKey].cover;
      const issueNo = cardId === "ALL" || isStandaloneEval ? entry.no : `${entry.no} ${posNo}/${totalNo}`;
      const yrTag = isCalendarYear ? `'${year.slice(-2)}` : year;
      return {
        style: "acid-banner",
        noText: `${issueNo} //`,
        kickerText: entry.kicker,
        rightText: ownerName
          ? `${ownerName.toUpperCase()} · ${yrTag}`
          : isCalendarYear
            ? `WRAPPED '${year.slice(-2)}`
            : `WRAPPED · ${year}`,
        summaryKicker: `${issueNo} // ${entry.kicker}`,
      };
    },
    paintDesk(ctx, W, H) {
      const g1 = ctx.createRadialGradient(W * 0.18, H * 0.08, 10, W * 0.18, H * 0.08, W * 0.8);
      g1.addColorStop(0, "rgba(200, 255, 46, 0.07)");
      g1.addColorStop(1, "rgba(200, 255, 46, 0)");
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, W, H);
      const g2 = ctx.createRadialGradient(W * 0.85, H * 0.92, 10, W * 0.85, H * 0.92, W * 0.8);
      g2.addColorStop(0, "rgba(255, 61, 154, 0.07)");
      g2.addColorStop(1, "rgba(255, 61, 154, 0)");
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.strokeStyle = "rgba(200, 255, 46, 0.045)";
      ctx.lineWidth = 2;
      for (let gx = 0; gx < W; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }
      for (let gy = 0; gy < H; gy += 48) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }
      ctx.restore();
    },
    paintPaperShadow(ctx, cardW, cardH, pal) {
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
      ctx.shadowBlur = 42;
      ctx.shadowOffsetY = 20;
      ctx.fillStyle = pal.accent2;
      ctx.fillRect(4, 4, cardW, cardH);
      ctx.restore();
      ctx.fillStyle = pal.accent2;
      ctx.fillRect(4, 4, cardW, cardH);
    },
    paintPaperSurface(ctx, cardW, cardH) {
      const g1 = ctx.createRadialGradient(cardW * 0.92, 0, 10, cardW * 0.92, 0, cardW * 0.85);
      g1.addColorStop(0, "rgba(255, 61, 154, 0.08)");
      g1.addColorStop(1, "rgba(255, 61, 154, 0)");
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, cardW, cardH);
      ctx.strokeStyle = "rgba(200, 255, 46, 0.05)";
      ctx.lineWidth = 0.8;
      for (let gx = 24; gx < cardW; gx += 24) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, cardH);
        ctx.stroke();
      }
      for (let gy = 24; gy < cardH; gy += 24) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(cardW, gy);
        ctx.stroke();
      }
    },
    paintPaperEdge(ctx, ox, oy, S, cardW, cardH, pal) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(S, S);
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, cardW - 2, cardH - 2);
      ctx.restore();
    },
    drawHead(ctx, pal, hd, x0, x1, cardW) {
      ctx.save();
      ctx.fillStyle = pal.accent;
      ctx.fillRect(2, 2, cardW - 4, 54);
      rule(ctx, 0, cardW, 56, pal.accent2, 2);
      const by = 35;
      const noW = text(ctx, hd.noText, x0, by, { size: 13.5, weight: 900, family: ACID_DISPLAY, color: pal.onAccent, spacing: 0.5 });
      text(ctx, hd.kickerText, x0 + noW + 7, by, { size: 13.5, weight: 900, family: ACID_DISPLAY, color: pal.onAccent, spacing: 0.6, maxW: (x1 - x0) * 0.46 });
      text(ctx, hd.rightText, x1, by, { size: 11.5, weight: 900, family: MONO, color: pal.onAccent, align: "right", spacing: 0.8, maxW: (x1 - x0) * 0.40 });
      ctx.restore();
    },
    drawSeal(ctx, cx, cy, r, word, pal, _rot, lang) {
      const k = r / 47;
      const wordSpec = getSealWordSpec(word, lang);
      const bw = 108;
      const bh = 70;
      ctx.save();
      ctx.translate(cx - 7 * k, cy + 2 * k);
      ctx.rotate(-0.11);
      ctx.scale(k, k);
      ctx.fillStyle = pal.accent2;
      ctx.fillRect(-bw / 2 + 5, -bh / 2 + 5, bw, bh);
      ctx.fillStyle = pal.accent;
      ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
      ctx.strokeStyle = pal.onAccent;
      ctx.lineWidth = 2;
      ctx.strokeRect(-bw / 2 + 1, -bh / 2 + 1, bw - 2, bh - 2);
      ctx.fillStyle = pal.onAccent;
      ctx.fillRect(-bw / 2 + 1, -bh / 2 + 1, bw - 2, 18);
      text(ctx, lang === "en" ? "KEY // WORD" : "KEY // 关键词", 0, -bh / 2 + 13, {
        size: 8.2,
        weight: 900,
        family: MONO,
        color: pal.accent,
        align: "center",
        spacing: 0.8,
      });
      text(ctx, word, 0, 19, {
        size: wordSpec.isLatin ? Math.min(21, wordSpec.size + 2) : 26,
        weight: 900,
        family: ACID_DISPLAY,
        color: pal.onAccent,
        align: "center",
        spacing: wordSpec.isLatin ? -0.4 : 1,
        maxW: bw - 14,
      });
      ctx.restore();
    },
    drawSquareSeal(ctx, pal, cx, cy, size, lines) {
      const h = size / 2;
      const fs = sealFontSize(lines, size);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((-5 * Math.PI) / 180);
      ctx.fillStyle = pal.accent2;
      ctx.fillRect(-h + 3, -h + 3, size, size);
      ctx.fillStyle = pal.accent;
      ctx.fillRect(-h, -h, size, size);
      ctx.strokeStyle = pal.onAccent;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-h + 0.8, -h + 0.8, size - 1.6, size - 1.6);
      const n = lines.length;
      lines.forEach((l, i) => {
        text(ctx, l, 0, (i - (n - 1) / 2) * fs * 1.05 + fs * 0.36, {
          size: fs,
          weight: 900,
          family: ACID_DISPLAY,
          color: pal.onAccent,
          align: "center",
          maxW: size - 8,
        });
      });
      ctx.restore();
    },
    drawSkinBar(ctx, pal, x, y, totalW, h, fillW, fillColor, { isLead, keepColor = false }) {
      const bh = Math.max(6, h + 1);
      const activeCol = keepColor && fillColor ? fillColor : (isLead ? pal.accent : fillColor === pal.ink ? pal.accent2 : fillColor);
      ctx.fillStyle = pal.track;
      ctx.fillRect(x, y, totalW, bh);
      ctx.fillStyle = activeCol;
      ctx.fillRect(x, y, fillW, bh);
      ctx.strokeStyle = pal.rule;
      ctx.lineWidth = 1.3;
      ctx.strokeRect(x + 0.5, y + 0.5, totalW - 1, bh - 1);
    },
    drawSbtiDivider(ctx, pal, _mpal, x, y, w) {
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x, y + 1.5);
      ctx.lineTo(x + w, y + 1.5);
      ctx.stroke();
      ctx.strokeStyle = pal.accent2;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(x + 4, y + 4.8);
      ctx.lineTo(x + w, y + 4.8);
      ctx.stroke();
    },
    drawSbtiGaugeFill(ctx, _pal, _mpal, tx, tw) {
      const grad = ctx.createLinearGradient(tx, 0, tx + tw, 0);
      grad.addColorStop(0, "#C8FF2E");
      grad.addColorStop(1, "#FF3D9A");
      ctx.fillStyle = grad;
      ctx.fill();
    },
    drawSbtiPlate(ctx, _pal, _mpal, coinCx, coinCy, plateR) {
      ctx.beginPath();
      ctx.arc(coinCx, coinCy, plateR, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 61, 154, 0.18)";
      ctx.fill();
    },
    drawSbtiCodeGhost(ctx, pal, _mpal, sb, rx, codeY, codeFs, codeFam, rw) {
      text(ctx, sb.code, rx + 2.5, codeY + 2.5, {
        size: codeFs,
        weight: 900,
        family: codeFam,
        italic: true,
        color: pal.accent2,
        spacing: -1.5,
        maxW: rw,
      });
    },
    videoParticleCount: 16,
    drawVideoAtmosphere(ctx, kit, t, beat) {
      const { G, pal, ed, particles } = kit;
      const bp = beat.beatPulse * ed.energy;
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.22 + bp * 0.52;
      const m = 24 - bp * 5;
      const L = 42 + bp * 16;
      [
        [m, m, 1, 1],
        [G.W - m, m, -1, 1],
        [m, G.H - m, 1, -1],
        [G.W - m, G.H - m, -1, -1],
      ].forEach(([cx, cy, sx, sy]) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy + sy * L);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + sx * L, cy);
        ctx.stroke();
      });
      for (const p of particles) {
        const py = ((p.y - t * p.vy * 1.2) % G.H + G.H) % G.H;
        const px = (p.x + t * p.vx) % G.W;
        ctx.globalAlpha = 0.12 + bp * 0.2;
        ctx.fillStyle = p.phase > 3.14 ? pal.accent2 : pal.accent;
        ctx.fillRect(px, py, p.r * 1.4, p.r * 1.4);
      }
    },
    dom: {
      renderSeal(word, lang, aria) {
        return `<div class="seal seal-sticker" role="img" aria-label="${escHtml(aria)}">
          <span class="ss-top">${lang === "en" ? "KEY // WORD" : "KEY // 关键词"}</span>
          <strong class="ss-main">${escHtml(word)}</strong>
        </div>`;
      },
      renderSquareSeal(lines, size, _rotDeg, className) {
        const half = size / 2;
        const fs = sealFontSize(lines, size);
        const latin = isLatinSeal(lines);
        const n = lines.length;
        const texts = lines
          .map((l, i) => {
            const y = (i - (n - 1) / 2) * fs * 1.08 + fs * 0.36;
            return `<text y="${y.toFixed(1)}" font-size="${fs.toFixed(1)}" class="sq-seal-t${latin ? " is-latin" : ""}">${escHtml(l)}</text>`;
          })
          .join("");
        return `<svg class="${className} is-acid" width="${size}" height="${size}" viewBox="${-half - 2} ${-half - 2} ${size + 6} ${size + 6}" style="transform:rotate(-5deg)" aria-hidden="true">
          <rect x="${-half + 3}" y="${-half + 3}" width="${size}" height="${size}" class="sq-acid-sh"/>
          <rect x="${-half}" y="${-half}" width="${size}" height="${size}" class="sq-acid-bg"/>
          <rect x="${-half + 0.8}" y="${-half + 0.8}" width="${size - 1.6}" height="${size - 1.6}" class="sq-acid-bd"/>
          ${texts}
        </svg>`;
      },
      renderSbtiDivider() {
        return `<div class="sbti-div is-acid" aria-hidden="true"><i></i><b></b></div>`;
      },
      sbtiGaugeGradDef(gradId) {
        return `<defs><linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#C8FF2E"/><stop offset="100%" stop-color="#FF3D9A"/></linearGradient></defs>`;
      },
    },
  },

  risograph: {
    getHeader({ cardId, langKey, year, ownerName, spec }) {
      const entry = spec.kickerMap[langKey]?.[cardId] || spec.kickerMap[langKey].cover;
      return {
        style: "riso-zine",
        noText: entry.no,
        kickerText: `— ${entry.kicker}`,
        rightText: ownerName ? `${ownerName} · Ed. ${year}` : `Riso Zine · Ed. ${year}`,
        summaryKicker: `${entry.no} · ${entry.kicker}`,
      };
    },
    paintDesk(ctx, W, H) {
      const vg = ctx.createRadialGradient(W * 0.4, H * 0.35, W * 0.15, W / 2, H / 2, Math.max(W, H) * 0.82);
      vg.addColorStop(0, "rgba(255, 253, 248, 0.50)");
      vg.addColorStop(1, "rgba(22, 32, 56, 0.06)");
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    },
    paintPaperSurface(ctx, cardW, cardH, pal) {
      const g = ctx.createLinearGradient(0, 0, 0, cardH);
      g.addColorStop(0, "rgba(255, 253, 248, 0.44)");
      g.addColorStop(1, "rgba(26, 69, 229, 0.025)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cardW, cardH);
      ctx.save();
      ctx.fillStyle = pal.risoShift || "#FF533D";
      ctx.globalAlpha = 0.18;
      for (const d of buildRisoHalftoneDots(cardW)) {
        ctx.beginPath();
        ctx.arc(d.cx, d.cy, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.save();
      for (const mk of buildRisoRegMarks(cardW, cardH)) {
        rule(ctx, mk.x - 4 + 1.4, mk.x + 4 + 1.4, mk.y + 1.4, "rgba(255, 83, 61, 0.42)", 0.9);
        vrule(ctx, mk.x + 1.4, mk.y - 4 + 1.4, mk.y + 4 + 1.4, "rgba(255, 83, 61, 0.42)", 0.9);
        rule(ctx, mk.x - 4, mk.x + 4, mk.y, "rgba(26, 69, 229, 0.52)", 0.9);
        vrule(ctx, mk.x, mk.y - 4, mk.y + 4, "rgba(26, 69, 229, 0.52)", 0.9);
      }
      ctx.restore();
    },
    paintPaperEdge(ctx, ox, oy, S, cardW, cardH, pal) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(S, S);
      rrect(ctx, 0.75, 0.75, cardW - 1.5, cardH - 1.5, 4);
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = 0.85;
      rrect(ctx, 5, 5, cardW - 1, cardH - 1, 4);
      ctx.strokeStyle = pal.risoShift || "#FF533D";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    },
    drawHead(ctx, pal, hd, x0, x1) {
      const by = 46;
      const noW = text(ctx, hd.noText, x0, by, { size: 13.5, weight: 800, family: RISO_SERIF, italic: true, color: pal.accent, spacing: 0.6 });
      text(ctx, hd.kickerText, x0 + noW + 8, by, { size: 13, weight: 600, family: RISO_SERIF, italic: true, color: pal.ink, maxW: (x1 - x0) * 0.46 });
      text(ctx, hd.rightText, x1, by, { size: 12, weight: 600, family: RISO_SERIF, italic: true, color: pal.inkSec, align: "right", maxW: (x1 - x0) * 0.42 });
      rule(ctx, x0, x1, 57, pal.accent, 1.3);
      rule(ctx, x0 + 2, x1 + 2, 60, "rgba(255, 83, 61, 0.48)", 0.8, [3, 2]);
    },
    drawSeal(ctx, cx, cy, r, word, pal, rot, lang, _spec, year) {
      const k = r / 47;
      const arcSpec = getSealArcSpec(lang);
      const wordSpec = getSealWordSpec(word, lang);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.scale(k, k);
      ctx.save();
      ctx.translate(2.8, 2.2);
      ctx.globalAlpha = 0.42;
      ctx.strokeStyle = pal.risoShift || "#FF533D";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 46.5, 0, Math.PI * 2);
      ctx.stroke();
      text(ctx, word, 0, wordSpec.y, {
        size: wordSpec.size,
        weight: 900,
        family: RISO_SERIF,
        color: pal.risoShift || "#FF533D",
        align: "center",
        spacing: wordSpec.spacing,
        maxW: 72,
      });
      ctx.restore();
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
        text(ctx, c, 0, arcSpec.y, { size: arcSpec.size, weight: 700, family: RISO_SERIF, align: "center" });
        ctx.restore();
      });
      text(ctx, word, 0, wordSpec.y, {
        size: wordSpec.size,
        weight: 900,
        family: RISO_SERIF,
        align: "center",
        spacing: wordSpec.spacing,
        maxW: 72,
      });
      text(ctx, risoSealIssueTag(year), 0, 33, { size: 10, weight: 700, family: RISO_SERIF, italic: true, align: "center" });
      erodeInk(ctx, pal, word, 47, 40);
      ctx.restore();
    },
    drawSkinBar(ctx, pal, x, y, totalW, h, fillW, fillColor, { isLead, keepColor = false }) {
      ctx.fillStyle = pal.track;
      ctx.fillRect(x, y, totalW, h);
      ctx.save();
      ctx.globalAlpha = 0.38;
      ctx.fillStyle = pal.risoShift || "#FF533D";
      ctx.fillRect(x + 2.5, y + 2, fillW, h);
      ctx.restore();
      ctx.fillStyle = keepColor && fillColor ? fillColor : (isLead ? pal.accent : fillColor);
      ctx.fillRect(x, y, fillW, h);
    },
    drawYearGhost(ctx, year, x, y, size, family, spacing) {
      text(ctx, year, x + 2.5, y + 2, { size, weight: 800, family, color: "rgba(255, 83, 61, 0.36)", spacing });
    },
    drawCoverBandOverlay(ctx, _pal, bx, y, bw, bh) {
      ctx.fillStyle = "rgba(26, 69, 229, 0.09)";
      for (let dx = bx + 12; dx < bx + bw; dx += 18) {
        for (let dy = y + 8; dy < y + bh; dy += 16) {
          ctx.beginPath();
          ctx.arc(dx + ((dy / 16) % 2) * 8, dy, 1.05, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
    drawCoverBandCodeGhost(ctx, sb, tx, codeBaseY, codeFs, codeFam, codeMaxW) {
      ctx.save();
      ctx.globalAlpha *= 0.35;
      text(ctx, sb.code, tx + 2, codeBaseY + 1.5, {
        size: codeFs,
        weight: 900,
        family: codeFam,
        color: "#FF533D",
        spacing: -1,
        maxW: codeMaxW,
      });
      ctx.restore();
    },
    drawSbtiDivider(ctx, _pal, mpal, x, y, w) {
      ctx.fillStyle = mpal.L;
      ctx.globalAlpha = 0.48;
      for (let dx = x + 3; dx <= x + w - 3; dx += 8) {
        ctx.beginPath();
        ctx.arc(dx, y + 3, 1.35, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    drawSbtiGaugeFill(ctx, _pal, mpal) {
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = mpal.A;
      ctx.fill();
    },
    drawSbtiCodeGhost(ctx, _pal, mpal, sb, rx, codeY, codeFs, codeFam, rw) {
      ctx.save();
      ctx.globalCompositeOperation = "multiply";
      text(ctx, sb.code, rx + 2.5, codeY + 2, {
        size: codeFs,
        weight: 900,
        family: codeFam,
        color: mpal.A,
        spacing: -1.5,
        maxW: rw,
      });
      ctx.restore();
    },
    drawVideoBackdrop(ctx, _pal, G) {
      const { W, H } = G;
      ctx.save();
      ctx.strokeStyle = "rgba(26, 69, 229, 0.42)";
      ctx.lineWidth = 2;
      [
        [36, 36],
        [W - 36, 36],
        [36, H - 36],
        [W - 36, H - 36],
      ].forEach(([mx, my]) => {
        ctx.beginPath();
        ctx.moveTo(mx - 10, my);
        ctx.lineTo(mx + 10, my);
        ctx.moveTo(mx, my - 10);
        ctx.lineTo(mx, my + 10);
        ctx.stroke();
      });
      ctx.restore();
    },
    videoParticleCount: 18,
    drawVideoAtmosphere(ctx, kit, t, beat) {
      const { G, pal, ed, particles } = kit;
      const bp = beat.beatPulse * ed.energy;
      for (const p of particles) {
        const py = ((p.y - t * p.vy * 0.65) % G.H + G.H) % G.H;
        const px = p.x + Math.cos(t * 0.7 + p.phase) * 14;
        ctx.fillStyle = p.phase > 3.14 ? "#FF533D" : pal.accent;
        ctx.globalAlpha = 0.1 + bp * 0.1;
        ctx.beginPath();
        ctx.arc(px, py, p.r * 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    drawVideoProgressGhost(ctx, sx, barY, w, h) {
      ctx.fillStyle = "rgba(255, 83, 61, 0.36)";
      ctx.fillRect(sx + 3, barY + 3, w, h);
    },
    dom: {
      renderSeal(word, lang, aria, year) {
        const arcSpec = getSealArcSpec(lang);
        const wordSpec = getSealWordSpec(word, lang);
        const label = arcSpec.chars
          .map(
            (c, i) =>
              `<text transform="rotate(${(arcSpec.start + i * arcSpec.step).toFixed(1)}) translate(0 ${arcSpec.y})" style="font-size:${arcSpec.size}px" class="seal-k">${escHtml(c)}</text>`
          )
          .join("");
        const ghost = `<g transform="translate(2.8 2.2)" class="seal-riso-ghost">
          <circle r="46.5" stroke-width="2.4"/>
          <text y="${wordSpec.y}" style="font-size:${wordSpec.size}px;letter-spacing:${wordSpec.spacing}px" class="seal-w">${escHtml(word)}</text>
        </g>`;
        return `<svg class="seal" viewBox="-50 -50 100 100" role="img" aria-label="${escHtml(aria)}">
          ${ghost}
          <circle r="46.5" class="seal-ring" stroke-width="2.6"/>
          <circle r="41.5" class="seal-ring" stroke-width="1"/>
          ${label}
          <text y="${wordSpec.y}" style="font-size:${wordSpec.size}px;letter-spacing:${wordSpec.spacing}px" class="seal-w${wordSpec.isLatin ? " is-latin" : ""}">${escHtml(word)}</text>
          <text y="33" class="seal-star is-riso">${escHtml(risoSealIssueTag(year))}</text>
        </svg>`;
      },
      renderSbtiDivider() {
        const dots = [];
        for (let x = 3; x <= 469; x += 8) dots.push(`<circle cx="${x}" cy="3.5" r="1.35"/>`);
        return `<svg class="sbti-div is-riso" viewBox="0 0 472 7" preserveAspectRatio="none" aria-hidden="true">${dots.join("")}</svg>`;
      },
      renderCardDecor() {
        const dots = buildRisoHalftoneDots(CARD_W)
          .map((d) => `<circle cx="${d.cx}" cy="${d.cy}" r="${d.r}" class="riso-dot"/>`)
          .join("");
        const marks = buildRisoRegMarks(CARD_W, CARD_H)
          .map(
            (m) =>
              `<path d="M${m.x - 4 + 1.4} ${m.y + 1.4}h8M${m.x + 1.4} ${m.y - 4 + 1.4}v8" class="riso-reg-ghost"/><path d="M${m.x - 4} ${m.y}h8M${m.x} ${m.y - 4}v8" class="riso-reg"/>`
          )
          .join("");
        return `<svg class="riso-decor" viewBox="0 0 ${CARD_W} ${CARD_H}" aria-hidden="true">${dots}${marks}</svg>`;
      },
      renderCoverBandCodeGhost(code) {
        return `<span class="cv-sbti-code-ghost" aria-hidden="true">${escHtml(code)}</span>`;
      },
    },
  },

  guofeng: {
    getHeader({ cardId, langKey, isEn, year, isCalendarYear, posIdx, posNo, isStandaloneEval, ownerName, spec }) {
      const rawTitle = spec.kickerMap[langKey]?.[cardId] || spec.kickerMap[langKey].cover;
      const scrollTitle =
        cardId === "ALL"
          ? rawTitle
          : isStandaloneEval
            ? (isEn ? `APPENDIX · ${rawTitle}` : `附卷 · ${rawTitle}`)
            : isEn
              ? `SCROLL ${GUOFENG_ROMAN_SCROLL_NUMS[posIdx] || posNo} · ${rawTitle}`
              : `卷${GUOFENG_CN_SCROLL_NUMS[posIdx] || posNo} · ${rawTitle}`;
      const rightMark = isCalendarYear
        ? (isEn ? guofengRomanOf(year) : `${guofengGanzhiOf(year)}年`)
        : isEn
          ? year
          : year === "ALL"
            ? "全纪年"
            : `${year}·记`;
      return {
        style: "guofeng",
        noText: "",
        kickerText: scrollTitle,
        rightText: ownerName ? `${ownerName} · ${rightMark}` : rightMark,
        summaryKicker: scrollTitle,
      };
    },
    receiptStore({ period, isEn }) {
      return {
        storeBrand: isEn ? "IMPERIAL COMPUTE LEDGER" : "户部算力钱粮簿",
        storeSub: isEn ? `${period.labelEn} · ARCHIVE AUDIT` : `${period.labelZh} · 算力折银清册`,
      };
    },
    letterSealLines(isEn) {
      return isEn ? ["LOG"] : ["阅讫"];
    },
    coverMastLines(year, isEn) {
      if (isEn) return null;
      return ["硅基搭子", "红墙奏折", /^\d{4}$/.test(year) ? `${guofengGanzhiOf(year)}手卷` : `${year}手卷`];
    },
    posterMastLines(year, isEn) {
      if (isEn) return null;
      return [/^\d{4}$/.test(year) ? "岁末全览" : "阶段全览", "红墙奏折", /^\d{4}$/.test(year) ? `${guofengGanzhiOf(year)}合集` : `${year}合集`];
    },
    paintDesk(ctx, W, H) {
      const vg = ctx.createRadialGradient(W * 0.5, H * 0.34, W * 0.1, W / 2, H / 2, Math.max(W, H) * 0.8);
      vg.addColorStop(0, "rgba(176, 74, 54, 0.42)");
      vg.addColorStop(1, "rgba(40, 10, 6, 0.30)");
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
      const rnd = mulberry32(97);
      for (let i = 0; i < Math.round(W / 6); i++) {
        const sx = rnd() * W;
        const sw = 1 + rnd() * 7;
        ctx.fillStyle = rnd() > 0.5 ? `rgba(255, 210, 180, ${0.012 + rnd() * 0.022})` : `rgba(40, 8, 4, ${0.015 + rnd() * 0.03})`;
        ctx.fillRect(sx, 0, sw, H);
      }
    },
    paintPaperSurface(ctx, cardW, cardH, pal) {
      const g = ctx.createLinearGradient(0, 0, 0, cardH);
      g.addColorStop(0, "rgba(255, 249, 232, 0.40)");
      g.addColorStop(1, "rgba(214, 190, 140, 0.16)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cardW, cardH);
      ctx.save();
      ctx.fillStyle = pal.gold || "#C9A15A";
      for (const d of buildPalaceGoldFlecks(cardW, cardH)) {
        ctx.globalAlpha = d.a;
        ctx.beginPath();
        ctx.arc(d.cx, d.cy, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    },
    paintPaperEdge(ctx, ox, oy, S, cardW, cardH, pal) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(S, S);
      drawPalaceFrame(ctx, pal, cardW, cardH);
      ctx.restore();
    },
    drawHead(ctx, pal, hd, x0, x1, cardW) {
      const by = 46;
      const cx = cardW / 2;
      setFont(ctx, 900, 13, GUOFENG_DISPLAY);
      const kwRaw = measure(ctx, hd.kickerText, 13, 900, GUOFENG_DISPLAY, 2);
      const slipW = Math.min(230, kwRaw + 34);
      const slipX = cx - slipW / 2;
      const slipY = 30;
      const slipH = 22;
      ctx.save();
      ctx.fillStyle = pal.paperSub;
      ctx.fillRect(slipX, slipY, slipW, slipH);
      ctx.strokeStyle = pal.goldDeep || pal.accent2;
      ctx.lineWidth = 0.9;
      ctx.strokeRect(slipX + 0.45, slipY + 0.45, slipW - 0.9, slipH - 0.9);
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 0.5;
      ctx.strokeRect(slipX + 2.5, slipY + 2.5, slipW - 5, slipH - 5);
      ctx.restore();
      text(ctx, hd.kickerText, cx, by - 0.5, { size: 13, weight: 900, family: GUOFENG_DISPLAY, color: pal.ink, align: "center", spacing: 2, maxW: slipW - 16 });
      const ry = slipY + slipH / 2;
      const leftEnd = slipX - 6;
      const rightStart = slipX + slipW + 6;
      const rightMaxW = Math.max(48, x1 - rightStart - 8);
      const rightActualW = Math.min(rightMaxW, measure(ctx, hd.rightText, 11.5, 800, GUOFENG_DISPLAY, 1.2));
      const rightRuleEnd = x1 - rightActualW - 8;
      rule(ctx, x0, leftEnd, ry - 1.5, pal.rule, 0.75);
      rule(ctx, x0, leftEnd, ry + 1.5, pal.hair, 0.6);
      if (rightRuleEnd > rightStart + 8) {
        rule(ctx, rightStart, rightRuleEnd, ry - 1.5, pal.rule, 0.75);
        rule(ctx, rightStart, rightRuleEnd, ry + 1.5, pal.hair, 0.6);
      }
      ctx.save();
      ctx.fillStyle = pal.accent;
      for (const dx of rightRuleEnd > rightStart + 8 ? [leftEnd - 2.5, rightStart + 2.5] : [leftEnd - 2.5]) {
        ctx.beginPath();
        ctx.moveTo(dx, ry - 3);
        ctx.lineTo(dx + 3, ry);
        ctx.lineTo(dx, ry + 3);
        ctx.lineTo(dx - 3, ry);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      text(ctx, hd.rightText, x1, by - 1, { size: 11.5, weight: 800, family: GUOFENG_DISPLAY, color: pal.accent, align: "right", spacing: 1.2, maxW: rightMaxW });
      rule(ctx, x0, x1, 61, pal.rule, 0.9);
    },
    drawSeal(ctx, cx, cy, r, word, pal, _rot, lang) {
      const k = r / 47;
      const wordSpec = getSealWordSpec(word, lang);
      const sz = 78;
      const hs = sz / 2;
      ctx.save();
      ctx.translate(cx - 2 * k, cy + 2 * k);
      ctx.rotate(-0.045);
      ctx.scale(k, k);
      ctx.globalAlpha = 0.94;
      ctx.fillStyle = pal.accent;
      rrect(ctx, -hs, -hs, sz, sz, 3);
      ctx.fill();
      ctx.strokeStyle = pal.onAccent;
      ctx.lineWidth = 1.2;
      rrect(ctx, -hs + 4.5, -hs + 4.5, sz - 9, sz - 9, 1.5);
      ctx.stroke();
      rule(ctx, -hs + 9, hs - 9, -hs + 19, "rgba(247, 242, 231, 0.55)", 0.75);
      text(ctx, lang === "en" ? "SUMI SEAL" : "岁次 · 雅印", 0, -hs + 14.5, {
        size: 7.8,
        weight: 700,
        family: GUOFENG_DISPLAY,
        color: pal.onAccent,
        align: "center",
        spacing: 0.8,
      });
      text(ctx, word, 0, 16, {
        size: wordSpec.isLatin ? Math.min(18, wordSpec.size) : 25,
        weight: 900,
        family: GUOFENG_DISPLAY,
        color: pal.onAccent,
        align: "center",
        spacing: wordSpec.isLatin ? 0.6 : 2,
        maxW: sz - 16,
      });
      erodeInk(ctx, pal, `${word}-sumi`, hs, 58);
      ctx.restore();
    },
    drawSquareSeal(ctx, pal, cx, cy, size, lines) {
      const h = size / 2;
      const fs = sealFontSize(lines, size);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((-2.5 * Math.PI) / 180);
      ctx.globalAlpha = 0.94;
      ctx.fillStyle = pal.accent;
      rrect(ctx, -h, -h, size, size, 2.5);
      ctx.fill();
      ctx.strokeStyle = pal.onAccent;
      ctx.lineWidth = 0.9;
      rrect(ctx, -h + 3.5, -h + 3.5, size - 7, size - 7, 1.5);
      ctx.stroke();
      const n = lines.length;
      lines.forEach((l, i) => {
        text(ctx, l, 0, (i - (n - 1) / 2) * fs * 1.08 + fs * 0.36, {
          size: fs,
          weight: 900,
          family: GUOFENG_DISPLAY,
          color: pal.onAccent,
          align: "center",
          maxW: size - 10,
        });
      });
      erodeInk(ctx, pal, lines.join("") + "-gf", h, Math.round(size * 0.68));
      ctx.restore();
    },
    drawSecTitle(ctx, pal, title, x, y, w, size, spec) {
      drawPalaceHuiGlyph(ctx, pal, x, y + size * 0.26, size * 0.46);
      const gx = size * 0.46 + 9;
      return para(ctx, title, x + gx, y, w - gx, {
        size,
        lh: 1.18,
        weight: spec.secTitleWeight,
        family: spec.fonts.secTitle,
        color: pal.ink,
      });
    },
    drawSkinBar(ctx, pal, x, y, totalW, h, fillW, fillColor, { isLead, keepColor = false }) {
      const bh = Math.max(5, h);
      ctx.fillStyle = pal.track;
      ctx.fillRect(x, y, totalW, bh);
      ctx.fillStyle = keepColor && fillColor ? fillColor : (isLead ? pal.accent : pal.accent2);
      ctx.fillRect(x, y, fillW, bh);
      ctx.fillStyle = "rgba(255, 244, 214, 0.28)";
      ctx.fillRect(x, y, fillW, Math.max(1, bh * 0.28));
      ctx.fillStyle = pal.gold || "#C9A15A";
      ctx.fillRect(x + fillW - 1.6, y - 1, 1.6, bh + 2);
    },
    drawCoverVerticalSlip(ctx, pal, subtitle, x, idStartY, w, slipH, anim) {
      expAnimWrap(ctx, anim, 0.26, { dy: -16, dur: 0.42 }, () => {
        drawGuofengVerticalSlip(ctx, pal, subtitle, x + w - 84, idStartY, 84, slipH);
      });
    },
    drawCoverBandOverlay(ctx, _pal, bx, y, bw, bh, mpal) {
      const gilt = mpal.bandBorder || "#E2BC72";
      ctx.strokeStyle = gilt;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(bx + 4.5, y + 4.5, bw - 9, bh - 9);
      ctx.lineWidth = 1.6;
      const bLen = 7;
      const corners = [
        [bx + 8, y + 8, 1, 1],
        [bx + bw - 8, y + 8, -1, 1],
        [bx + 8, y + bh - 8, 1, -1],
        [bx + bw - 8, y + bh - 8, -1, -1],
      ];
      for (const [cx0, cy0, sx, sy] of corners) {
        ctx.beginPath();
        ctx.moveTo(cx0, cy0 + sy * bLen);
        ctx.lineTo(cx0, cy0);
        ctx.lineTo(cx0 + sx * bLen, cy0);
        ctx.stroke();
      }
    },
    drawReceiptFoot(ctx, pal, M, x, y, w, anim, footDelay) {
      const cx = x + w / 2;
      rule(ctx, x, x + w * expAnimProg(anim, footDelay - 0.06, 0.28), y + 16, pal.gold || pal.rule, 0.9);
      expSealPress(ctx, anim, footDelay, cx, y + 22, 21, pal, { scaleFrom: 1.95, rotFrom: -0.25, ox: cx, oy: y + 22, useSpring: true, stiffness: 260, damping: 16 }, () => {
        drawSquareSeal(ctx, pal, cx, y + 22, 42, M.isEn ? ["AUDIT"] : ["核讫"], -2);
      });
      return y + 48;
    },
    drawSbtiDivider(ctx, pal, _mpal, x, y, w) {
      ctx.strokeStyle = pal.gold || "#C9A15A";
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      const step = 18;
      for (let gx = x; gx + step <= x + w; gx += step) {
        ctx.moveTo(gx, y + 3.5);
        ctx.lineTo(gx + 5, y + 3.5);
        ctx.lineTo(gx + 5, y + 0.5);
        ctx.lineTo(gx + 11, y + 0.5);
        ctx.lineTo(gx + 11, y + 6.5);
        ctx.lineTo(gx + 15, y + 6.5);
        ctx.lineTo(gx + 15, y + 3.5);
        ctx.lineTo(gx + step, y + 3.5);
      }
      ctx.stroke();
    },
    drawSbtiPlate(ctx, pal, mpal, coinCx, coinCy, plateR) {
      ctx.beginPath();
      ctx.arc(coinCx, coinCy, plateR, 0, Math.PI * 2);
      ctx.fillStyle = mpal.S;
      ctx.globalAlpha *= 0.72;
      ctx.fill();
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = pal.gold || "#C9A15A";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(coinCx, coinCy, plateR + 3.5, 0, Math.PI * 2);
      ctx.lineWidth = 0.7;
      ctx.stroke();
    },
    videoCalmMotion: true,
    sealPress: { scaleFrom: 1.16, land: 0.24, settle: 0.12, squash: 0.985, halo: true, haloRot: -0.045 },
    videoSceneDraws(scene, lt, ed) {
      const d = scene.dur;
      const isCinema = ed.id === "cinema";
      const out = [];
      const baseScale = 1.012 - 0.012 * artEaseOutQuart(lt / 1.1);
      const push = (cardId, o) => out.push({ cardId, cardLt: lt, dx: 0, dy: 0, scale: baseScale, alpha: artClamp(lt / 0.08), reveal: 1, rot: 0, ...o });
      const [c0, c1] = scene.cards;

      if (scene.fx === "reveal") {
        // 奏折展卷: 4-panel imperial accordion unfolding right to left
        const T = isCinema ? 1.0 : 0.76;
        const fold = palaceAccordionProgress(lt, T, 4);
        const crease = 1 - artClamp((lt - T) / 1.2) * 0.6;
        push(c0, { fold, foldFrom: "right", panels: 4, crease });
      } else if (scene.fx === "drop") {
        // 圣旨开轴: center-out horizontal scroll unroll with dual 紫檀/gold rods
        const T = isCinema ? 0.75 : 0.58;
        const fold = artEaseInOutSine(artClamp(lt / T));
        const rodAlpha = 1 - artClamp((lt - T) / 0.22);
        push(c0, { fold, foldFrom: "center", rod: rodAlpha > 0.005, rodAlpha });
      } else if (scene.fx === "print") {
        // 挂轴垂展: dignified top-down vertical hanging scroll with leading 紫檀/gold rod
        const T = isCinema ? 1.0 : 0.82;
        const reveal = artEaseInOutSine(artClamp((lt - 0.02) / T));
        const rodAlpha = 1 - artClamp((lt - (T + 0.02)) / 0.22);
        push(c0, { reveal, dy: 0, rod: rodAlpha > 0.005, rodAlpha });
      } else if (scene.fx === "rise") {
        // 册页启封: calm 16px settle (visual accent carried by 锦章签条)
        push(c0, {
          alpha: artClamp(lt / 0.22),
          dy: 16 * (1 - artEaseOutQuart(lt / 0.5)),
        });
      } else if (scene.fx === "duo") {
        // 翻折换页: c0 enters calmly then refolds left while c1 unfolds right with 120ms overlap
        const split = d * 0.5;
        if (lt <= split) {
          push(c0, {
            cardLt: lt,
            alpha: artClamp(lt / 0.22),
            dy: 16 * (1 - artEaseOutQuart(lt / 0.5)),
          });
        } else {
          const tr = artClamp((lt - split) / 0.42);
          if (tr < 1) {
            const c0Alpha = tr > 0.85 ? 1 - (tr - 0.85) / 0.15 : 1;
            push(c0, {
              cardLt: lt,
              alpha: artClamp(c0Alpha),
              fold: 1 - artEaseInOutSine(tr),
              foldFrom: "left",
              panels: 3,
              crease: 0.45 * (1 - tr),
            });
          }
          const lt2 = lt - split - 0.12;
          if (lt2 > 0) {
            const T2 = isCinema ? 0.68 : 0.55;
            const fold2 = palaceAccordionProgress(lt2, T2, 3);
            const crease2 = 1 - artClamp((lt2 - T2) / 1.0) * 0.6;
            push(c1, {
              cardLt: lt2,
              alpha: artClamp(lt2 / 0.1),
              scale: 1,
              fold: fold2,
              foldFrom: "right",
              panels: 3,
              crease: crease2,
            });
          }
        }
      } else {
        // 岁末奏本 (letter): 6-panel solemn accordion unfold
        const T = isCinema ? 1.3 : 1.05;
        const fold = palaceAccordionProgress(lt, T, 6);
        const crease = 1 - artClamp((lt - T) / 1.2) * 0.6;
        push(c0, { fold, foldFrom: "right", panels: 6, crease });
      }
      return out;
    },
    videoExitDraw(d, e) {
      return { ...d, alpha: d.alpha * (1 - e), fold: undefined, rod: false, rodAlpha: 0, crease: 0 };
    },
    drawVideoCardFold(ctx, o, lw, lh, cw, ch, paint) {
      const L = -cw / 2;
      const R = cw / 2;
      const Tp = -ch / 2;
      const B = ch / 2;

      // Vertical hanging scroll (挂轴垂展)
      if (o.fold == null) {
        const rev = artClamp(o.reveal ?? 1);
        if (rev < 1) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(-lw / 2, -lh / 2, lw, (lh - ch) / 2 + ch * rev + 2);
          ctx.clip();
          paint();
          ctx.restore();
        } else {
          paint();
        }
        if (o.rod) {
          const yLead = Tp + ch * rev;
          drawPalaceScrollRod(ctx, yLead, L - 14, cw + 28, false, 0, o.rodAlpha ?? 1);
        }
        return;
      }

      const u = artClamp(o.fold);
      const from = o.foldFrom || "right";

      // Center-out imperial edict unroll (圣旨开轴)
      if (from === "center") {
        const Wv = cw * u;
        const halfW = Wv / 2;
        if (u < 1) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(-halfW, -lh / 2, Wv, lh);
          ctx.clip();
          paint();
          ctx.restore();
        } else {
          paint();
        }
        if (o.rod) {
          const ra = o.rodAlpha ?? 1;
          drawPalaceScrollRod(ctx, -halfW, Tp - 14, ch + 28, true, -1, ra);
          drawPalaceScrollRod(ctx, halfW, Tp - 14, ch + 28, true, 1, ra);
        }
        return;
      }

      // Imperial accordion memorial fold (奏折展卷: right→left or mirrored left→right)
      const N = Math.max(2, o.panels || 4);
      const pw = cw / N;
      const Wv = cw * u;
      const crease = o.crease ?? 0;

      if (from === "left") {
        const xR = L + Wv;
        if (u < 1) {
          const shadowBlend = artClamp((u - 0.92) / 0.08);
          const clipRight = xR + (lw / 2 - xR) * shadowBlend;
          ctx.save();
          ctx.beginPath();
          ctx.rect(-lw / 2, -lh / 2, clipRight - -lw / 2, lh);
          ctx.clip();
          paint();
          ctx.restore();
        } else {
          paint();
        }
        if (u < 1) {
          const raw = u * N;
          const k = Math.min(N - 1, Math.floor(raw));
          const f = raw - k;
          const wf = pw * 0.46 * Math.sin(Math.PI * f);
          if (wf >= 0.5) {
            const g = ctx.createLinearGradient(xR, 0, xR + wf, 0);
            g.addColorStop(0, "#B88B3A");
            g.addColorStop(1, "#E9D3A0");
            ctx.fillStyle = g;
            ctx.fillRect(xR, Tp, wf, ch);
            ctx.fillStyle = "rgba(138, 98, 21, 0.42)";
            ctx.fillRect(xR, Tp, wf, 1.5);
            ctx.fillRect(xR, B - 1.5, wf, 1.5);
            ctx.fillStyle = "rgba(138, 98, 21, 0.55)";
            ctx.fillRect(xR - 0.5, Tp, 1, ch);
          }
          const stackN = N - 1 - k;
          if (stackN > 0) {
            ctx.save();
            ctx.fillStyle = "#8A6215";
            for (let j = 0; j < stackN; j++) {
              ctx.globalAlpha = Math.max(0.12, 0.55 - j * 0.08);
              ctx.fillRect(xR + wf + j * 3, Tp + 2, 2, ch - 4);
            }
            ctx.restore();
          }
        }
        if (crease > 0.005) {
          const dark = `rgba(110, 70, 20, ${(0.22 * crease).toFixed(3)})`;
          const lite = `rgba(255, 246, 220, ${(0.35 * crease).toFixed(3)})`;
          for (let i = 1; i < N; i++) {
            const xi = L + i * pw;
            if (xi < xR - 1) {
              ctx.fillStyle = dark;
              ctx.fillRect(xi - 0.5, Tp, 1, ch);
              ctx.fillStyle = lite;
              ctx.fillRect(xi + 0.5, Tp, 1, ch);
            }
          }
        }
        return;
      }

      // Default: "right" — unfolds right-to-left like an imperial Chinese folding memorial
      const xL = R - Wv;
      if (u < 1) {
        const shadowBlend = artClamp((u - 0.92) / 0.08);
        const clipLeft = xL + (-lw / 2 - xL) * shadowBlend;
        ctx.save();
        ctx.beginPath();
        ctx.rect(clipLeft, -lh / 2, lw / 2 - clipLeft, lh);
        ctx.clip();
        paint();
        ctx.restore();
      } else {
        paint();
      }
      if (u < 1) {
        const raw = u * N;
        const k = Math.min(N - 1, Math.floor(raw));
        const f = raw - k;
        const wf = pw * 0.46 * Math.sin(Math.PI * f);
        if (wf >= 0.5) {
          const g = ctx.createLinearGradient(xL - wf, 0, xL, 0);
          g.addColorStop(0, "#E9D3A0");
          g.addColorStop(1, "#B88B3A");
          ctx.fillStyle = g;
          ctx.fillRect(xL - wf, Tp, wf, ch);
          ctx.fillStyle = "rgba(138, 98, 21, 0.42)";
          ctx.fillRect(xL - wf, Tp, wf, 1.5);
          ctx.fillRect(xL - wf, B - 1.5, wf, 1.5);
          ctx.fillStyle = "rgba(138, 98, 21, 0.55)";
          ctx.fillRect(xL - 0.5, Tp, 1, ch);
        }
        const stackN = N - 1 - k;
        if (stackN > 0) {
          ctx.save();
          ctx.fillStyle = "#8A6215";
          for (let j = 0; j < stackN; j++) {
            ctx.globalAlpha = Math.max(0.12, 0.55 - j * 0.08);
            ctx.fillRect(xL - wf - 2 - j * 3, Tp + 2, 2, ch - 4);
          }
          ctx.restore();
        }
      }
      if (crease > 0.005) {
        const dark = `rgba(110, 70, 20, ${(0.22 * crease).toFixed(3)})`;
        const lite = `rgba(255, 246, 220, ${(0.35 * crease).toFixed(3)})`;
        for (let i = 1; i < N; i++) {
          const xi = R - i * pw;
          if (xi > xL + 1) {
            ctx.fillStyle = dark;
            ctx.fillRect(xi - 0.5, Tp, 1, ch);
            ctx.fillStyle = lite;
            ctx.fillRect(xi + 0.5, Tp, 1, ch);
          }
        }
      }
    },
    drawVideoBackdrop(ctx, pal, G) {
      drawPalaceEave(ctx, G.W, G.wide ? 40 : 46);
      drawPalaceWaves(ctx, G.W, G.H, G.wide ? 118 : 176, { wall: pal.desk, alpha: 0.9 });
    },
    videoParticleCount: 28,
    drawVideoAtmosphere(ctx, kit, t) {
      const { G, particles } = kit;
      const gf = getGuofengVideoState(ctx, kit);

      // 1) 鎏金微尘: drifting rotated gold-leaf quads with calm glint (zero beat throb)
      ctx.fillStyle = "#E2B85A";
      for (const p of particles) {
        const py = ((p.y - t * p.vy * 0.32) % G.H + G.H) % G.H;
        const px = p.x + Math.sin(t * 0.35 + p.phase) * 10;
        const gSin = Math.max(0, Math.sin(t * 1.3 + p.phase));
        const g4 = gSin * gSin * gSin * gSin;
        ctx.globalAlpha = 0.10 + 0.42 * g4;
        const a = p.phase + t * 0.5;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const hw = p.r * 0.8;
        const hh = p.r * 0.32;
        const x1 = hw * ca - hh * sa;
        const y1 = hw * sa + hh * ca;
        const x2 = hw * ca + hh * sa;
        const y2 = hw * sa - hh * ca;
        ctx.beginPath();
        ctx.moveTo(px - x1, py - y1);
        ctx.lineTo(px + x2, py + y2);
        ctx.lineTo(px + x1, py + y1);
        ctx.lineTo(px - x2, py - y2);
        ctx.closePath();
        ctx.fill();
      }

      // 2) 宫墙流金: slow 7s golden sheen gliding over eave and wave band
      const s = artEaseInOutSine((t % 7) / 7);
      const sx = -260 + s * (G.W + 520);
      const eaveH = G.wide ? 40 : 46;
      const bandH = G.wide ? 118 : 176;
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "lighter";
      ctx.translate(sx, 0);
      ctx.fillStyle = gf.sheen;
      ctx.fillRect(0, 0, 260, eaveH);
      ctx.fillRect(0, G.H - bandH, 260, bandH);
      ctx.restore();

      // 3) 祥云 outlines in wide desk margins (skipped automatically in 9:16 portrait)
      if (gf.clouds.length) {
        ctx.save();
        ctx.strokeStyle = "#E2B85A";
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = 0.09;
        for (let i = 0; i < gf.clouds.length; i++) {
          const cl = gf.clouds[i];
          ctx.save();
          ctx.translate(cl.x + Math.sin(t * 0.12 + i * 2.1) * 24 * cl.dir, cl.y);
          ctx.scale(cl.s, cl.s);
          ctx.stroke(cl.path);
          ctx.restore();
        }
        ctx.restore();
      }
    },
    drawVideoProgress(ctx, sx, y, segW, p, isCurrent, t, kit) {
      const gf = getGuofengVideoState(ctx, kit);
      // Track
      ctx.fillStyle = "rgba(244, 234, 211, 0.16)";
      ctx.fillRect(sx, y, segW, 6);
      if (p <= 0) return;
      const fillW = segW * p;
      ctx.fillStyle = gf.bar;
      ctx.fillRect(sx, y, fillW, 6);
      if (isCurrent && fillW > 2) {
        // Flowing golden highlight clipped strictly within filled span
        const hx = sx + ((t * 0.4) % 1) * fillW;
        const lx0 = Math.max(sx, hx - 18);
        const lx1 = Math.min(sx + fillW, hx + 18);
        if (lx1 > lx0) {
          ctx.fillStyle = "rgba(255, 244, 214, 0.50)";
          ctx.fillRect(lx0, y, lx1 - lx0, 6);
        }
        // 玉扣 diamond jewel at leading tip
        const tx = sx + fillW;
        const ty = y + 3;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(tx, ty - 6);
        ctx.lineTo(tx + 6, ty);
        ctx.lineTo(tx, ty + 6);
        ctx.lineTo(tx - 6, ty);
        ctx.closePath();
        ctx.fillStyle = "#E2B85A";
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(tx, ty - 2.5);
        ctx.lineTo(tx + 2.5, ty);
        ctx.lineTo(tx, ty + 2.5);
        ctx.lineTo(tx - 2.5, ty);
        ctx.closePath();
        ctx.fillStyle = "#A8321F";
        ctx.fill();
        ctx.restore();
      }
    },
    drawVideoHeaderRule(ctx, x0, y, span, prog) {
      // 双线金框: dignified static double gilt rule with subtle parchment progress overlay
      ctx.fillStyle = "#E2B85A";
      ctx.fillRect(x0, y, span, 2);
      ctx.fillStyle = "rgba(226, 184, 90, 0.45)";
      ctx.fillRect(x0, y + 5, span, 1);
      if (prog > 0) {
        ctx.fillStyle = "rgba(244, 234, 211, 0.35)";
        ctx.fillRect(x0, y, span * prog, 2);
      }
    },
    drawVideoTransition(ctx, kit, idx, lt) {
      if (idx <= 0 || lt < 0 || lt > 1.5) return;
      const { G, M, scenes, spec } = kit;
      const scene = scenes[idx];
      if (!scene) return;
      const fade = artClamp(lt / 0.12) * (1 - artClamp((lt - 1.1) / 0.4));
      if (fade <= 0.004) return;
      const clipP = artEaseOutQuart(artClamp(lt / 0.42));
      const isEn = M.isEn;
      const cardKey = scene.cards?.[0] || scene.key;
      const zhRaw = GUOFENG_SLIP_LABELS[cardKey] || GUOFENG_SLIP_LABELS[scene.key] || String(scene.labelZh || "").replace(/[\s&·]+/g, "");
      const chars = Array.from(zhRaw).slice(0, 4);
      const enTag = `ACT ${String(idx + 1).padStart(2, "0")}`;

      // Margin-safe vertical vermilion 锦章签条 (zero overlap with card or SBTI toast)
      const sw = G.wide ? 48 : 40;
      const charStep = G.wide ? 40 : 34;
      const sh = isEn ? (G.wide ? 148 : 132) : (G.wide ? 38 : 34) + Math.max(1, chars.length) * charStep;
      const x = G.wide ? 124 : 14;
      const y = G.wide ? 108 : 236;

      ctx.save();
      ctx.globalAlpha = fade;
      ctx.beginPath();
      ctx.rect(x - 2, y - 2, sw + 4, (sh + 4) * clipP);
      ctx.clip();

      ctx.fillStyle = "#A8321F";
      ctx.fillRect(x, y, sw, sh);
      ctx.strokeStyle = "#E2B85A";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 0.75, y + 0.75, sw - 1.5, sh - 1.5);
      ctx.strokeStyle = "rgba(226, 184, 90, 0.60)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 4, y + 4, sw - 8, sh - 8);

      // Soft translucent silk sheen behind the glyphs (slides once down the slip in 0.6s)
      const sheenP = (lt - 0.12) / 0.6;
      if (sheenP > 0 && sheenP < 1) {
        const gf = getGuofengVideoState(ctx, kit);
        const sy = y + 6 + (sh - 12) * artEaseInOutSine(sheenP);
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 5, y + 5, sw - 10, sh - 10);
        ctx.clip();
        ctx.translate(0, sy);
        ctx.fillStyle = gf.slipSheen;
        ctx.fillRect(x + 5, -14, sw - 10, 28);
        ctx.restore();
      }

      if (isEn) {
        ctx.save();
        ctx.translate(x + sw / 2 - 7, y + sh / 2);
        ctx.rotate(Math.PI / 2);
        text(ctx, enTag, 0, 0, {
          size: G.wide ? 20 : 17,
          weight: 800,
          family: MONO,
          color: "#F4EAD3",
          align: "center",
          spacing: 1.5,
        });
        ctx.restore();
      } else {
        const fs = G.wide ? 26 : 22;
        const startY = y + (sh - chars.length * charStep) / 2 + charStep * 0.72;
        chars.forEach((ch, ci) => {
          text(ctx, ch, x + sw / 2, startY + ci * charStep, {
            size: fs,
            weight: 800,
            family: spec.fonts.display,
            color: "#F4EAD3",
            align: "center",
          });
        });
      }
      ctx.restore();
    },
    drawVideoOutro(ctx, kit, q) {
      if (q <= 0) return;
      const { G } = kit;
      const gf = getGuofengVideoState(ctx, kit);
      const cw = CARD_W * G.cardScale;
      const ch = CARD_H * G.cardScale;

      // 1) Lacquer gleam sweeping diagonally once across the card
      if (q < 0.78) {
        const gp = artEaseInOutSine(artClamp(q / 0.7));
        const gx = -cw / 2 - 200 + gp * (cw + 400);
        ctx.save();
        ctx.translate(G.cardCx, G.cardCy);
        ctx.beginPath();
        ctx.rect(-cw / 2, -ch / 2, cw, ch);
        ctx.clip();
        ctx.globalCompositeOperation = "lighter";
        ctx.translate(gx, 0);
        ctx.rotate(0.28);
        ctx.fillStyle = gf.gleam;
        ctx.fillRect(-110, -ch / 2 - 140, 220, ch + 280);
        ctx.restore();
      }

      // 2) 落款 seal pressing onto the bottom-right desk above the wave band
      if (q > 0.35) {
        const qRel = (q - 0.35) / 0.65;
        const bandH = G.wide ? 118 : 176;
        const size = G.wide ? 88 : 82;
        const cx = G.wide ? G.barX1 - 52 : G.W - 104;
        const cy = G.wide ? G.H - bandH - 76 : G.H - bandH - 102;
        drawGuofengOutroSeal(ctx, cx, cy, size, gf.outroSealLines, qRel);
      }
    },
    dom: {
      renderSeal(word, lang, aria) {
        const wordSpec = getSealWordSpec(word, lang);
        const fs = wordSpec.isLatin ? Math.min(18, wordSpec.size) : 25;
        const ls = wordSpec.isLatin ? 0.6 : 2;
        const chips = erodeDots(`${word}-sumi`, 39, 58)
          .map((pt) => `<circle cx="${pt.x}" cy="${pt.y}" r="${pt.r}" class="seal-chip"/>`)
          .join("");
        return `<svg class="seal seal-cinnabar" viewBox="-42 -42 84 84" role="img" aria-label="${escHtml(aria)}">
          <rect x="-39" y="-39" width="78" height="78" rx="3" class="seal-stone-bg"/>
          <rect x="-34.5" y="-34.5" width="69" height="69" rx="1.5" class="seal-stone-in"/>
          <line x1="-30" y1="-20" x2="30" y2="-20" class="seal-stone-line"/>
          <text y="-24.5" class="seal-stone-k">${lang === "en" ? "SUMI SEAL" : "岁次 · 雅印"}</text>
          <text y="16" style="font-size:${fs}px;letter-spacing:${ls}px" class="seal-stone-w">${escHtml(word)}</text>
          ${chips}
        </svg>`;
      },
      renderSquareSeal(lines, size, _rotDeg, className) {
        const half = size / 2;
        const fs = sealFontSize(lines, size);
        const latin = isLatinSeal(lines);
        const n = lines.length;
        const texts = lines
          .map((l, i) => {
            const y = (i - (n - 1) / 2) * fs * 1.08 + fs * 0.36;
            return `<text y="${y.toFixed(1)}" font-size="${fs.toFixed(1)}" class="sq-seal-t${latin ? " is-latin" : ""}">${escHtml(l)}</text>`;
          })
          .join("");
        const chips = erodeDots(`${lines.join("")}-gf`, half, Math.round(size * 0.68))
          .map((pt) => `<circle cx="${pt.x}" cy="${pt.y}" r="${pt.r}" class="seal-chip"/>`)
          .join("");
        return `<svg class="${className} is-guofeng" width="${size}" height="${size}" viewBox="${-half} ${-half} ${size} ${size}" style="transform:rotate(-2.5deg)" aria-hidden="true">
          <rect x="${-half}" y="${-half}" width="${size}" height="${size}" rx="2.5" class="seal-stone-bg"/>
          <rect x="${-half + 3.5}" y="${-half + 3.5}" width="${size - 7}" height="${size - 7}" rx="1.5" class="seal-stone-in"/>
          ${texts}
          ${chips}
        </svg>`;
      },
      renderSbtiDivider() {
        const segs = [];
        for (let gx = 0; gx + 18 <= 472; gx += 18) {
          segs.push(`M${gx} 4h5V1h6v6h4V4h3`);
        }
        return `<svg class="sbti-div is-guofeng" viewBox="0 0 472 8" preserveAspectRatio="none" aria-hidden="true"><path d="${segs.join("")}" fill="none" stroke="#C9A15A" stroke-opacity=".76" stroke-width="1.1"/></svg>`;
      },
      renderCardDecor() {
        const g = buildPalaceFrameGeometry(CARD_W, CARD_H);
        const rect = (r, cls) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" class="${cls}"/>`;
        const band = `<path class="pl-band" fill-rule="evenodd" d="M${g.outer.x} ${g.outer.y}h${g.outer.w}v${g.outer.h}h${-g.outer.w}Z M${g.inner.x} ${g.inner.y}h${g.inner.w}v${g.inner.h}h${-g.inner.w}Z"/>`;
        const corners = g.corners
          .map((c) => `<rect x="${c.x}" y="${c.y}" width="${c.s}" height="${c.s}" class="pl-corner"/><rect x="${c.x + 2}" y="${c.y + 2}" width="${c.s - 4}" height="${c.s - 4}" class="pl-corner-in"/><rect x="${c.x + c.s / 2 - 0.8}" y="${c.y + c.s / 2 - 0.8}" width="1.6" height="1.6" class="pl-corner-dot"/>`)
          .join("");
        const flecks = buildPalaceGoldFlecks(CARD_W, CARD_H)
          .map((d) => `<circle cx="${d.cx}" cy="${d.cy}" r="${d.r}" opacity="${d.a}"/>`)
          .join("");
        return `<svg class="palace-flecks" viewBox="0 0 ${CARD_W} ${CARD_H}" aria-hidden="true">${flecks}</svg>
          <svg class="palace-frame" viewBox="0 0 ${CARD_W} ${CARD_H}" aria-hidden="true">${band}${rect(g.outer, "pl-outer")}${rect(g.inner, "pl-inner")}<path class="pl-fret" d="${g.spirals}"/>${corners}${rect(g.gilt, "pl-gilt")}</svg>`;
      },
      renderCardHead(hd) {
        return `<header class="card-head is-palace">
          <span class="pl-rule"></span>
          <span class="pl-slip"><span class="card-kicker">${escHtml(hd.kickerText)}</span></span>
          <span class="pl-rule is-r"></span>
          <span class="card-mark">${escHtml(hd.rightText)}</span>
        </header>`;
      },
      renderCoverBandOverlay(bandW) {
        return `<rect x="4.5" y="4.5" width="${bandW - 9}" height="85" fill="none" stroke="#E2BC72" stroke-width="1.2"/><path d="M8 15V8h7M${bandW - 8} 15V8h-7M8 79v7h7M${bandW - 8} 79v7h-7" fill="none" stroke="#E2BC72" stroke-width="1.6"/>`;
      },
      coverBandExtraClass: " is-guofeng",
      coverBandWidth: 496,
      useVerticalSlip(M) {
        return !M.isEn && Boolean(String(M.persona?.subtitle || "").trim());
      },
      renderCoverIdentity(M, ownerHtml) {
        const sub = String(M.persona?.subtitle || "").trim();
        if (M.isEn || !sub) return null;
        return `<div class="cv-id is-guofeng-split">
          <div class="cv-id-main">
            ${ownerHtml}
            <h1 class="cv-title">${escHtml(M.persona.title)}</h1>
          </div>
          ${sub ? `<div class="cv-slip" aria-label="副题签条"><span>${escHtml(sub)}</span></div>` : ""}
        </div>`;
      },
      renderReceiptFooter(M, renderSquareSealFn) {
        return `<div class="rc-palace-seal"><span class="rc-palace-rule"></span>${renderSquareSealFn(M.isEn ? ["AUDIT"] : ["核讫"], 42, -2, "sq-seal", "guofeng")}<span class="rc-palace-rule"></span></div>`;
      },
      syncDeskDecor(host) {
        if (host.dataset.built === "1") return;
        const W = 1600;
        const H = 150;
        const g = buildPalaceWaveGeometry(W, H, H);
        const toneCls = ["pw-gold", "pw-azure", "pw-jade"];
        const stripes = g.stripes.map((st) => `<path d="${st.d}" class="${toneCls[st.tone]}"/>`).join("");
        const rows = g.rows
          .map((row) =>
            row.scales
              .map((sc) => `<path d="M${sc.x - sc.r} ${sc.y}A${sc.r} ${sc.r} 0 0 1 ${sc.x + sc.r} ${sc.y}Z" class="pw-scale"/><path d="M${(sc.x - sc.r * 0.62).toFixed(1)} ${sc.y}A${(sc.r * 0.62).toFixed(1)} ${(sc.r * 0.62).toFixed(1)} 0 0 1 ${(sc.x + sc.r * 0.62).toFixed(1)} ${sc.y}" class="pw-azure"/>`)
              .join("")
          )
          .join("");
        const peaks = g.peaks.map((pk) => `<path d="${pk.outline}" class="pw-scale"/><path d="${pk.facets}" class="pw-jade"/>`).join("");
        host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${stripes}${rows}${peaks}</svg>`;
        host.dataset.built = "1";
      },
    },
  },
};

attachThemeRenderers(ART_THEME_RENDERERS);
