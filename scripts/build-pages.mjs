#!/usr/bin/env node
/**
 * Builds the lightweight, multi-file static interactive demo for GitHub Pages (dist/pages/).
 *
 * Unlike `bin/cli.mjs --demo --html` (which inlines everything into a single double-click-openable
 * offline HTML file), this builder optimizes for fast web delivery over HTTP/2:
 *   1. Extracts all 8 CC-BY MP3 audio tracks to `./audio/<id>.mp3` (loaded on demand in Video Studio).
 *   2. Extracts all 22 SBTI WebP stickers + brand/doctor mascots to `./stickers/*.webp`
 *      (only the active report's hero sticker + logo are preloaded; the rest load lazily).
 *   3. Emits content-hashed, comment/whitespace-trimmed `./styles.<hash>.css` and `./app.<hash>.js`
 *      loaded in parallel from `<head>` with `<script defer>` while `window.__WRAPPED_DATA__` streams inline.
 *   4. Uses strictly `./` relative paths so it works under any subpath (e.g. `/silicon-buddy-wrapped/`).
 *   5. Validates CSS brace balance and JS syntax (`new vm.Script`) before finishing.
 *
 * Usage:
 *   node scripts/build-pages.mjs [--out <dir>]
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import zlib from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";

import { buildDemoBundle } from "../src/demo.mjs";
import { buildCheckupPreview } from "../src/checkup-preview.mjs";
import { buildPortablePayload, safeInlineJson, stripEsmModuleSyntax } from "../src/bundle-html.mjs";
import { VID_AUDIO_BANK } from "../src/web/video-audio-data.js";
import { SBTI_STICKER_BANK } from "../src/web/sbti-mascot-data.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const WEB_DIR = path.join(ROOT, "src", "web");

function shortHash(content) {
  return crypto.createHash("sha256").update(content).digest("hex").slice(0, 8);
}

function stickerSlug(code) {
  return String(code).replace(/[^A-Za-z0-9_-]+/g, "") || "sticker";
}

function decodeDataUri(uri, label) {
  const m = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(uri || ""));
  if (!m) throw new Error(`Invalid base64 data URI for ${label}`);
  return {
    mime: m[1],
    buffer: Buffer.from(m[2].replace(/\s+/g, ""), "base64"),
  };
}

/**
 * String- and url()-safe CSS minifier (zero dependencies).
 * Strips block comments and collapses non-semantic whitespace without altering
 * calc() expressions, quoted strings, or inline data URLs.
 */
export function minifyCss(css) {
  const out = [];
  const n = css.length;
  let i = 0;
  let pendingSpace = false;

  const pushSpaceIfNeeded = (nextCh) => {
    if (!pendingSpace || out.length === 0) {
      pendingSpace = false;
      return;
    }
    const prev = out[out.length - 1];
    const prevCh = prev[prev.length - 1];
    if ("{};,".includes(prevCh) || "{};,".includes(nextCh)) {
      pendingSpace = false;
      return;
    }
    out.push(" ");
    pendingSpace = false;
  };

  while (i < n) {
    const ch = css[i];
    const next = css[i + 1];

    // Block comment
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < n && !(css[i] === "*" && css[i + 1] === "/")) i++;
      i += 2;
      pendingSpace = true;
      continue;
    }

    // Quoted string
    if (ch === '"' || ch === "'") {
      pushSpaceIfNeeded(ch);
      const quote = ch;
      let s = ch;
      i++;
      while (i < n) {
        const c = css[i++];
        s += c;
        if (c === "\\" && i < n) {
          s += css[i++];
        } else if (c === quote) {
          break;
        }
      }
      out.push(s);
      continue;
    }

    // Unquoted url(...) — preserve verbatim
    if (
      (ch === "u" || ch === "U") &&
      css.slice(i, i + 4).toLowerCase() === "url("
    ) {
      const ahead = css.slice(i + 4).trimStart()[0];
      if (ahead !== '"' && ahead !== "'") {
        pushSpaceIfNeeded("u");
        let s = css.slice(i, i + 4);
        i += 4;
        while (i < n) {
          const c = css[i++];
          s += c;
          if (c === "\\" && i < n) s += css[i++];
          else if (c === ")") break;
        }
        out.push(s);
        continue;
      }
    }

    // Whitespace
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f") {
      pendingSpace = true;
      i++;
      continue;
    }

    pushSpaceIfNeeded(ch);
    out.push(ch);
    i++;
  }

  return out.join("").trim();
}

const REGEX_PREV_KEYWORDS = new Set([
  "return",
  "case",
  "throw",
  "else",
  "do",
  "in",
  "of",
  "instanceof",
  "typeof",
  "void",
  "delete",
  "new",
  "yield",
  "await",
]);

const PAREN_CONTROL_KEYWORDS = new Set(["if", "while", "for", "with"]);

/**
 * Spec-safe JS comment & indentation stripper (zero dependencies).
 * Preserves newlines (so Automatic Semicolon Insertion is never altered) and
 * never modifies string literals, template literal text, or regular expressions.
 */
export function stripJsCommentsAndIndent(source) {
  const n = source.length;
  let i = 0;
  let out = "";
  let lineStart = true;
  let inTemplateText = false;
  const tplBraceStack = [];
  const parenControlStack = [];
  let prevTokenKind = "punct"; // "ident" | "number" | "close" | "punct"
  let prevIdent = "";

  const canStartRegex = () => {
    if (prevTokenKind === "punct") return true;
    if (prevTokenKind === "ident" && REGEX_PREV_KEYWORDS.has(prevIdent)) return true;
    return false;
  };

  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];

    // Inside template literal raw text (preserve verbatim until ` or ${)
    if (inTemplateText) {
      if (ch === "\\" && i + 1 < n) {
        out += ch + next;
        i += 2;
        continue;
      }
      if (ch === "`") {
        out += "`";
        i++;
        inTemplateText = false;
        prevTokenKind = "close";
        prevIdent = "";
        lineStart = false;
        continue;
      }
      if (ch === "$" && next === "{") {
        out += "${";
        i += 2;
        inTemplateText = false;
        tplBraceStack.push(0);
        prevTokenKind = "punct";
        prevIdent = "";
        lineStart = false;
        continue;
      }
      out += ch;
      i++;
      continue;
    }

    // Newline — trim trailing horizontal spaces on the line and collapse blank lines
    if (ch === "\n" || ch === "\r") {
      while (out.length > 0 && (out[out.length - 1] === " " || out[out.length - 1] === "\t")) {
        out = out.slice(0, -1);
      }
      if (out.length > 0 && out[out.length - 1] !== "\n") {
        out += "\n";
      }
      if (ch === "\r" && next === "\n") i += 2;
      else i++;
      lineStart = true;
      continue;
    }

    // Leading horizontal whitespace on code lines
    if (lineStart && (ch === " " || ch === "\t")) {
      i++;
      continue;
    }

    // Line comment
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < n && source[i] !== "\n" && source[i] !== "\r") i++;
      continue;
    }

    // Block comment
    if (ch === "/" && next === "*") {
      let hasNewline = false;
      i += 2;
      while (i < n && !(source[i] === "*" && source[i + 1] === "/")) {
        if (source[i] === "\n" || source[i] === "\r") hasNewline = true;
        i++;
      }
      i += 2;
      if (hasNewline) {
        while (out.length > 0 && (out[out.length - 1] === " " || out[out.length - 1] === "\t")) {
          out = out.slice(0, -1);
        }
        if (out.length > 0 && out[out.length - 1] !== "\n") out += "\n";
        lineStart = true;
      } else if (!lineStart && out.length > 0 && !/\s/.test(out[out.length - 1])) {
        out += " ";
      }
      continue;
    }

    // String literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      out += ch;
      i++;
      while (i < n) {
        const c = source[i++];
        out += c;
        if (c === "\\" && i < n) out += source[i++];
        else if (c === quote) break;
      }
      lineStart = false;
      prevTokenKind = "close";
      prevIdent = "";
      continue;
    }

    // Template literal start
    if (ch === "`") {
      out += "`";
      i++;
      inTemplateText = true;
      lineStart = false;
      continue;
    }

    // Regex literal
    if (ch === "/" && canStartRegex()) {
      out += "/";
      i++;
      let inClass = false;
      while (i < n) {
        const c = source[i++];
        out += c;
        if (c === "\\" && i < n) {
          out += source[i++];
        } else if (c === "[") {
          inClass = true;
        } else if (c === "]") {
          inClass = false;
        } else if (c === "/" && !inClass) {
          while (i < n && /[a-z]/i.test(source[i])) out += source[i++];
          break;
        }
      }
      lineStart = false;
      prevTokenKind = "close";
      prevIdent = "";
      continue;
    }

    // Track braces for template literal `${ ... }` expressions
    if (tplBraceStack.length > 0) {
      if (ch === "{") {
        tplBraceStack[tplBraceStack.length - 1]++;
      } else if (ch === "}") {
        if (tplBraceStack[tplBraceStack.length - 1] === 0) {
          tplBraceStack.pop();
          out += "}";
          i++;
          inTemplateText = true;
          lineStart = false;
          continue;
        }
        tplBraceStack[tplBraceStack.length - 1]--;
      }
    }

    // Identifier / keyword
    if (/[A-Za-z_$]/.test(ch)) {
      let id = ch;
      i++;
      while (i < n && /[A-Za-z0-9_$]/.test(source[i])) id += source[i++];
      out += id;
      lineStart = false;
      prevTokenKind = "ident";
      prevIdent = id;
      continue;
    }

    // Number literal
    if (/[0-9]/.test(ch)) {
      let num = ch;
      i++;
      while (i < n && /[0-9a-fA-FxXoObBn._]/.test(source[i])) num += source[i++];
      out += num;
      lineStart = false;
      prevTokenKind = "number";
      prevIdent = "";
      continue;
    }

    // Non-leading whitespace
    if (ch === " " || ch === "\t") {
      if (out.length > 0 && out[out.length - 1] !== " " && out[out.length - 1] !== "\n") {
        out += " ";
      }
      i++;
      continue;
    }

    // Multi-char ++ / --
    if ((ch === "+" && next === "+") || (ch === "-" && next === "-")) {
      out += ch + next;
      prevTokenKind = "close";
      prevIdent = "";
      lineStart = false;
      i += 2;
      continue;
    }

    // Track control-flow parens: `if (...) /re/` allows regex after `)`, whereas `(a + b) / c` is division
    if (ch === "(") {
      parenControlStack.push(prevTokenKind === "ident" && PAREN_CONTROL_KEYWORDS.has(prevIdent));
      prevTokenKind = "punct";
      prevIdent = "";
    } else if (ch === ")") {
      const wasControl = parenControlStack.length > 0 ? parenControlStack.pop() : false;
      prevTokenKind = wasControl ? "punct" : "close";
      prevIdent = "";
    } else if (ch === "]") {
      prevTokenKind = "close";
      prevIdent = "";
    } else {
      prevTokenKind = "punct";
      prevIdent = "";
    }

    out += ch;
    lineStart = false;
    i++;
  }

  if (inTemplateText || tplBraceStack.length !== 0 || parenControlStack.length !== 0) {
    throw new Error(
      `JS stripper ended with unbalanced state (tpl=${inTemplateText}, tplDepth=${tplBraceStack.length}, parenDepth=${parenControlStack.length})`
    );
  }

  return out.trim() + "\n";
}

function buildMetaBlock({ activeStickerUrl, brandLogoUrl, cssFile, jsFile, preview }) {
  const site = "https://lonelymoon87.github.io/silicon-buddy-wrapped/";
  const image = site + "og-preview.png?v=" + shortHash(preview);
  const title = "Silicon Buddy Wrapped · 硅基搭子 | Interactive Demo";
  const description = "Explore a fictional year in cards, a letter and video. This demo never scans your device. 虚构演示，不读取本机记录。";
  const alt = "Silicon Buddy Wrapped · 硅基搭子 — Local stats, an optional letter and shareable cards and videos";

  return [
    '  <link rel="icon" type="image/svg+xml" href="./favicon.svg" />',
    '  <meta property="og:type" content="website" />',
    `  <meta name="description" content="${description}" />`,
    `  <meta property="og:title" content="${title}" />`,
    `  <meta property="og:description" content="${description}" />`,
    `  <meta property="og:image" content="${image}" />`,
    '  <meta property="og:image:width" content="1280" />',
    '  <meta property="og:image:height" content="640" />',
    `  <meta property="og:image:alt" content="${alt}" />`,
    `  <meta property="og:url" content="${site}" />`,
    '  <meta name="twitter:card" content="summary_large_image" />',
    `  <meta name="twitter:title" content="${title}" />`,
    `  <meta name="twitter:description" content="${description}" />`,
    `  <meta name="twitter:image" content="${image}" />`,
    `  <meta name="twitter:image:alt" content="${alt}" />`,
    `  <link rel="preload" as="image" href="${brandLogoUrl}" type="image/webp" />`,
    ...(activeStickerUrl ? [`  <link rel="preload" as="image" href="${activeStickerUrl}" type="image/webp" />`] : []),
    `  <link rel="stylesheet" href="./${cssFile}" />`,
    `  <script defer src="./${jsFile}"></script>`,
  ].join("\n");
}

/**
 * Generates the static GitHub Pages demo directory with externalized audio & stickers,
 * content-hashed CSS/JS assets, and inline demo data payload.
 */
export function buildPagesSite({ outDir = path.join(ROOT, "dist", "pages"), ogPreviewPath = null } = {}) {
  const absOut = path.resolve(outDir);
  // Generated by scripts/build-public-media.mjs, also used for GitHub's social preview.
  const preview = fs.readFileSync(ogPreviewPath || path.join(ROOT, "docs/media/og-preview.png"));

  fs.rmSync(absOut, { recursive: true, force: true });
  const audioDir = path.join(absOut, "audio");
  const stickersDir = path.join(absOut, "stickers");
  fs.mkdirSync(audioDir, { recursive: true });
  fs.mkdirSync(stickersDir, { recursive: true });

  // 1. Extract all 8 CC-BY studio audio tracks to ./audio/<id>.mp3
  const slimAudioBank = {};
  const audioFiles = [];
  for (const [id, track] of Object.entries(VID_AUDIO_BANK)) {
    if (!track || !track.b64) continue;
    const mp3Buf = Buffer.from(track.b64, "base64");
    const relUrl = `./audio/${id}.mp3`;
    fs.writeFileSync(path.join(audioDir, `${id}.mp3`), mp3Buf);
    audioFiles.push({ id, bytes: mp3Buf.length, url: relUrl });
    const { b64: _dropped, ...meta } = track;
    slimAudioBank[id] = { ...meta, url: relUrl };
  }

  // 2. Extract all 22 SBTI WebP stickers to ./stickers/<slug>.webp
  const slimStickerBank = {};
  const stickerFiles = [];
  for (const [code, uri] of Object.entries(SBTI_STICKER_BANK)) {
    const { buffer } = decodeDataUri(uri, `sticker ${code}`);
    const slug = stickerSlug(code);
    const filename = `${slug}.webp`;
    const relUrl = `./stickers/${filename}`;
    fs.writeFileSync(path.join(stickersDir, filename), buffer);
    stickerFiles.push({ code, bytes: buffer.length, url: relUrl });
    slimStickerBank[code] = relUrl;
  }

  // 3. Extract brand & doctor mascots from src/web/icons.js to ./stickers/brand.webp & doctor.webp
  let iconsSrc = fs.readFileSync(path.join(WEB_DIR, "icons.js"), "utf8");
  const brandMatch = iconsSrc.match(/export const BRAND_LOGO_DATA_URI\s*=\s*"([^"]+)";/);
  const doctorMatch = iconsSrc.match(/export const DOCTOR_MASCOT_DATA_URI\s*=\s*"([^"]+)";/);
  if (!brandMatch || !doctorMatch) {
    throw new Error("Expected BRAND_LOGO_DATA_URI and DOCTOR_MASCOT_DATA_URI in src/web/icons.js");
  }
  const brandBuf = decodeDataUri(brandMatch[1], "BRAND_LOGO_DATA_URI").buffer;
  const doctorBuf = decodeDataUri(doctorMatch[1], "DOCTOR_MASCOT_DATA_URI").buffer;
  fs.writeFileSync(path.join(stickersDir, "brand.webp"), brandBuf);
  fs.writeFileSync(path.join(stickersDir, "doctor.webp"), doctorBuf);
  iconsSrc = iconsSrc
    .replace(brandMatch[0], 'export const BRAND_LOGO_DATA_URI = "./stickers/brand.webp";')
    .replace(doctorMatch[0], 'export const DOCTOR_MASCOT_DATA_URI = "./stickers/doctor.webp";');

  // 4. Build content-hashed minified CSS
  const rawCss = fs.readFileSync(path.join(WEB_DIR, "styles.css"), "utf8");
  const minCss = minifyCss(rawCss);
  const openBraces = (minCss.match(/\{/g) || []).length;
  const closeBraces = (minCss.match(/\}/g) || []).length;
  if (openBraces !== closeBraces || openBraces === 0) {
    throw new Error(`Minified CSS brace mismatch: {=${openBraces}, }=${closeBraces}`);
  }
  const cssFile = `styles.${shortHash(minCss)}.css`;
  fs.writeFileSync(path.join(absOut, cssFile), minCss, "utf8");

  // 5. Build content-hashed core JS bundle (zero inline MP3/WebP payloads)
  const slimMascotDataJs = `const SBTI_STICKER_BANK = ${JSON.stringify(slimStickerBank)};`;
  const slimAudioDataJs =
    `const VID_AUDIO_BANK = ${JSON.stringify(slimAudioBank)};\n` +
    `function VID_AUDIO_DECODE_B64(b64) {\n` +
    `  if (!b64 || typeof atob !== "function") return null;\n` +
    `  const bin = atob(b64);\n` +
    `  const bytes = new Uint8Array(bin.length);\n` +
    `  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);\n` +
    `  return bytes.buffer;\n` +
    `}`;

  const jsModules = [
    ["icons.js", stripEsmModuleSyntax(iconsSrc)],
    ["sbti-mascot-data.js", slimMascotDataJs],
    ["sbti-mascots.js", stripEsmModuleSyntax(fs.readFileSync(path.join(WEB_DIR, "sbti-mascots.js"), "utf8"))],
    ["sbti-catalog.js", stripEsmModuleSyntax(fs.readFileSync(path.join(WEB_DIR, "sbti-catalog.js"), "utf8"))],
    ["export.js", stripEsmModuleSyntax(fs.readFileSync(path.join(WEB_DIR, "export.js"), "utf8"))],
    ["themes-art.js", stripEsmModuleSyntax(fs.readFileSync(path.join(WEB_DIR, "themes-art.js"), "utf8"))],
    ["video-audio-data.js", slimAudioDataJs],
    ["video.js", stripEsmModuleSyntax(fs.readFileSync(path.join(WEB_DIR, "video.js"), "utf8"))],
    ["checkup-preview.js", stripEsmModuleSyntax(fs.readFileSync(path.join(WEB_DIR, "checkup-preview.js"), "utf8"))],
    ["app.js", stripEsmModuleSyntax(fs.readFileSync(path.join(WEB_DIR, "app.js"), "utf8"))],
  ];

  const rawBundleJs = `(function () {\n"use strict";\n${jsModules.map(([, code]) => code).join("\n")}\n})();\n`;
  const compactBundleJs = stripJsCommentsAndIndent(rawBundleJs);
  const jsFile = `app.${shortHash(compactBundleJs)}.js`;
  // Validate syntax before writing
  new vm.Script(compactBundleJs, { filename: jsFile });
  fs.writeFileSync(path.join(absOut, jsFile), compactBundleJs, "utf8");

  // 6. Build demo payload & index.html
  const demo = buildDemoBundle();
  const checkup = demo.checkup || buildCheckupPreview({ summary: demo.summary, skipDiskProbe: true });
  const payload = buildPortablePayload({
    summary: demo.summary,
    narrative: demo.narrative,
    localLabels: demo.localLabels,
    paSummary: demo.paSummary || null,
    paLocalLabels: demo.paLocalLabels || null,
    checkup,
  });

  const activeSbtiCode = payload.summary?.sbti?.code || "";
  const activeStickerUrl = slimStickerBank[activeSbtiCode] || "";

  let html = fs.readFileSync(path.join(WEB_DIR, "index.html"), "utf8");
  html = html.replace(/<title>.*?<\/title>/, "<title>硅基搭子 · 虚构演示 | Silicon Buddy Wrapped Demo</title>");
  const metaAndAssets = buildMetaBlock({
    activeStickerUrl,
    preview,
    brandLogoUrl: "./stickers/brand.webp",
    cssFile,
    jsFile,
  });
  html = html.replace(
    /\s*<link\s+rel=["']stylesheet["']\s+href=["']\/styles\.css["']\s*\/?>/i,
    () => `\n${metaAndAssets}`
  );
  html = html.replace(
    /<script\s+type=["']module["']\s+src=["']\/app\.js["']\s*><\/script>/i,
    () => `<script>window.__WRAPPED_DATA__=${safeInlineJson(payload)};</script>`
  );
  fs.writeFileSync(path.join(absOut, "index.html"), html, "utf8");

  // 7. Static ancillary files
  fs.copyFileSync(path.join(ROOT, "assets", "logo.svg"), path.join(absOut, "favicon.svg"));
  fs.writeFileSync(path.join(absOut, ".nojekyll"), "", "utf8");
  fs.writeFileSync(path.join(absOut, "og-preview.png"), preview);

  // Metrics summary
  const htmlBuf = Buffer.from(html, "utf8");
  const cssBuf = Buffer.from(minCss, "utf8");
  const jsBuf = Buffer.from(compactBundleJs, "utf8");
  const activeStickerBuf = activeStickerUrl
    ? fs.readFileSync(path.join(absOut, activeStickerUrl.replace(/^\.\//, "")))
    : Buffer.alloc(0);

  const metrics = {
    outDir: absOut,
    cssFile,
    jsFile,
    activeSbtiCode,
    audioCount: audioFiles.length,
    stickerCount: stickerFiles.length,
    htmlBytes: htmlBuf.length,
    htmlGzipBytes: zlib.gzipSync(htmlBuf, { level: 6 }).length,
    cssBytes: cssBuf.length,
    cssGzipBytes: zlib.gzipSync(cssBuf, { level: 6 }).length,
    jsBytes: jsBuf.length,
    jsGzipBytes: zlib.gzipSync(jsBuf, { level: 6 }).length,
    heroImagesBytes: brandBuf.length + activeStickerBuf.length,
  };
  metrics.initialGzipBytes =
    metrics.htmlGzipBytes + metrics.cssGzipBytes + metrics.jsGzipBytes + metrics.heroImagesBytes;

  return metrics;
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const argv = process.argv.slice(2);
  let outDir = path.join(ROOT, "dist", "pages");
  let ogPreviewPath = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out" && argv[i + 1]) {
      outDir = argv[++i];
    } else if (argv[i].startsWith("--out=")) {
      outDir = argv[i].slice("--out=".length);
    } else if (argv[i] === "--og-preview" && argv[i + 1]) {
      ogPreviewPath = argv[++i];
    }
  }
  const m = buildPagesSite({ outDir, ogPreviewPath });
  const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
  console.log(`✅ Static Pages demo built in ${m.outDir}`);
  console.log(`   index.html       : ${kb(m.htmlBytes)} raw / ${kb(m.htmlGzipBytes)} gzip`);
  console.log(`   ${m.cssFile.padEnd(17)}: ${kb(m.cssBytes)} raw / ${kb(m.cssGzipBytes)} gzip`);
  console.log(`   ${m.jsFile.padEnd(17)}: ${kb(m.jsBytes)} raw / ${kb(m.jsGzipBytes)} gzip`);
  console.log(`   hero WebP images : ${kb(m.heroImagesBytes)} (brand + ${m.activeSbtiCode})`);
  console.log(`   Initial critical : ${kb(m.initialGzipBytes)} gzip (lazy: ${m.audioCount} MP3s + ${m.stickerCount} stickers)`);
}
