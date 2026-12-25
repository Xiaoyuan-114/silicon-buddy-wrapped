#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { checkNodeVersion } from "../src/node-version.mjs";
import { openBrowser } from "../src/open-browser.mjs";
import { discoverAllHarnesses, scanAllHarnesses } from "../src/adapters/index.mjs";
import { resolveTimeRange } from "../src/adapters/utils.mjs";
import { aggregateDualPaViews, stripSummaryForDisk } from "../src/aggregate.mjs";
import { buildNarrativeInput, lintAndNormalizeNarrative } from "../src/narrative-engine.mjs";
import { buildScanPacket, loadScanPackets, mergeAdapterSources } from "../src/packet.mjs";
import { buildDemoBundle } from "../src/demo.mjs";
import { formatEvalMarkdown, formatEvalTerminal } from "../src/eval-report.mjs";
import { startLocalServer } from "../src/server.mjs";
import { buildPortableHtml } from "../src/bundle-html.mjs";
import { buildLetterInput, reviewLetter, checkLetterRevision, buildLetterPrompt, parseSignedLetter } from "../src/independent-letter.mjs";
import { buildCheckupPreview, formatCheckupPreviewTerminal } from "../src/checkup-preview.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_VERSION = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../package.json"), "utf8")).version;

function parseArgs(argv) {
  const args = {
    subcommand: null,
    subArgs: [],
    demo: false,
    dryRun: false,
    scanOnly: false,
    narrativeInput: false,
    letterStdin: false,
    letterInput: false,
    exportPacket: false,
    noLocal: false,
    serve: false,
    html: false,
    eval: false,
    checkup: false,
    noOpen: false,
    noLabels: false,
    lang: "zh",
    year: String(new Date().getFullYear()),
    from: null,
    to: null,
    days: null,
    explicitRange: false,
    tz: null,
    port: 0,
    out: null,
    evalOut: null,
    label: null,
    owner: null,
    merge: [],
    labels: null,
    summary: null,
    narrative: null,
    prior: null,
    include: null,
    home: os.homedir(),
    version: false,
    help: false,
    argError: null,
  };

  const VALUE_FLAGS = new Set([
    "--year",
    "--from",
    "--to",
    "--days",
    "--tz",
    "--port",
    "--out",
    "--eval-out",
    "--label",
    "--owner",
    "--merge",
    "--labels",
    "--summary",
    "--narrative",
    "--prior",
    "--include",
    "--home",
    "--lang",
    "--letter-file",
    "--letter-lock",
    "--writer-reply",
    "--confirm-revision",
  ]);

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (i === 0 && (a === "checkup" || a === "doctor")) {
      args.subcommand = "checkup";
      args.checkup = true;
      continue;
    }
    if (a === "--demo") args.demo = true;
    else if (a === "--dry-run") args.dryRun = true;
    else if (a === "--scan-only") args.scanOnly = true;
    else if (a === "--narrative-input") args.narrativeInput = true;
    else if (a === "--letter-stdin") args.letterStdin = true;
    else if (a === "--letter-review") args.letterReview = true;
    else if (a === "--letter-text") args.letterText = true;
    else if (a === "--letter-prompt") args.letterPrompt = true;
    else if (a === "--brief-stdin") args.briefStdin = true;
    else if (a === "--letter-input") args.letterInput = true;
    else if (a === "--export") args.exportPacket = true;
    else if (a === "--no-local") args.noLocal = true;
    else if (a === "--serve") args.serve = true;
    else if (a === "--html") args.html = true;
    else if (a === "--eval") args.eval = true;
    else if (a === "--checkup") args.checkup = true;
    else if (a === "--no-open") args.noOpen = true;
    else if (a === "--no-labels") args.noLabels = true;
    else if (a === "-v" || a === "--version") args.version = true;
    else if (a === "-h" || a === "--help") args.help = true;
    else if (VALUE_FLAGS.has(a)) {
      if (i + 1 >= argv.length || (a === "--letter-lock" && !argv[i + 1].trim())) {
        args.argError = `参数 ${a} 缺少取值（运行 --help 查看可用选项）`;
        break;
      }
      const val = argv[++i];
      if (a === "--year") { args.year = val; args.explicitRange = true; }
      else if (a === "--from") { args.from = val; args.explicitRange = true; }
      else if (a === "--to") { args.to = val; args.explicitRange = true; }
      else if (a === "--days") { args.days = Number(val) || null; args.explicitRange = true; }
      else if (a === "--tz") args.tz = val;
      else if (a === "--port") args.port = Number(val) || 0;
      else if (a === "--out") args.out = val;
      else if (a === "--eval-out") args.evalOut = val;
      else if (a === "--label") args.label = val;
      else if (a === "--owner") args.owner = val;
      else if (a === "--merge") args.merge.push(val);
      else if (a === "--labels") args.labels = val;
      else if (a === "--summary") args.summary = val;
      else if (a === "--narrative") args.narrative = val;
      else if (a === "--prior") args.prior = val;
      else if (a === "--include") args.include = val.split(",").map((s) => s.trim()).filter(Boolean);
      else if (a === "--home") args.home = val;
      else if (a === "--letter-lock") args.letterLock = val;
      else if (a === "--letter-file") args.letterFile = val;
      else if (a === "--writer-reply") args.writerReply = val;
      else if (a === "--confirm-revision") {
        if (args.confirmRevision !== undefined) {
          args.argError = "--confirm-revision 只能指定一次";
          break;
        }
        args.confirmRevision = val;
      }
      else if (a === "--lang") {
        const normLang = String(val).trim().toLowerCase();
        if (normLang !== "zh" && normLang !== "en") {
          args.argError = `不支持的 --lang 值：${val}（仅支持 zh 或 en）`;
          break;
        }
        args.lang = normLang;
      }
    } else if (a.startsWith("-")) {
      args.argError = `未知参数：${a}（运行 --help 查看可用选项）`;
      break;
    } else {
      args.subArgs.push(a);
    }
  }
  return args;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

async function openInBrowserAndReport(target) {
  const res = await openBrowser(target);
  if (res.opened) {
    console.log("🌐 已自动在浏览器中打开。");
  } else {
    console.log(
      "⚠️ 当前环境未能自动弹开浏览器（可能处于沙箱或无桌面会话）：请勿在 IDE 内直接点开 .html（会打开源码），可在访达/资源管理器中双击该文件，或让 Agent 用 --serve 提供 http://127.0.0.1 预览链接。"
    );
  }
  return res;
}

function labelDigest(labels) {
  return labels && Object.keys(labels).length
    ? crypto.createHash("sha256").update(JSON.stringify(labels)).digest("hex") : null;
}

function loadSiblingLabels(summaryPath, args, summary, { ignoreNoLabels = false } = {}) {
  if (args.noLabels && !ignoreNoLabels) return null;
  const candidate = args.labels
    ? path.resolve(args.labels)
    : summaryPath
      ? path.join(path.dirname(path.resolve(summaryPath)), "local-labels.json")
      : null;
  if (!candidate || !fs.existsSync(candidate)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(candidate, "utf8"));
    if (summary?.runId && labelDigest(parsed) !== summary.labelsDigest) return null;
    if (!summary?.runId && !args.labels && !ignoreNoLabels) return null;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function matchesNarrativeRun(summary, narrative) {
  if (!narrative || (!summary?.runId && !narrative.runId) || (summary?.runId && summary.runId === narrative.runId)) return true;
  console.error("文案与统计批次不匹配，请使用本次 narrative-input.json 的 runId 重新执笔。");
  process.exitCode = 1;
  return false;
}

function loadNarrativeArg(narrativePath) {
  if (!narrativePath) return { ok: true, narrative: null };
  const nPath = path.resolve(narrativePath);
  if (!fs.existsSync(nPath)) {
    console.error(`找不到 narrative.json：${nPath}`);
    return { ok: false, narrative: null };
  }
  let raw = "";
  try {
    raw = fs.readFileSync(nPath, "utf8").replace(/^\uFEFF/, "").trim();
  } catch (err) {
    console.warn(`⚠️  无法读取 narrative.json（${nPath}），已回退内置默认文案：${err?.message || String(err)}`);
    return { ok: true, narrative: null };
  }
  const fenced = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) raw = fenced[1].trim();
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    console.warn("⚠️  narrative.json 解析失败，已自动回退内置默认文案。");
    return { ok: true, narrative: null };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    console.warn(`⚠️  narrative.json 格式无效（必须为 JSON 对象），已自动回退内置默认文案：${nPath}`);
    return { ok: true, narrative: null };
  }
  return { ok: true, narrative: parsed };
}

function writePrivateFileAtomic(filePath, content, { exclusive = false } = {}) {
  const target = path.resolve(filePath);
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmpPath = path.join(
    dir,
    `.${path.basename(target)}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`
  );
  let fd = null;
  try {
    fd = fs.openSync(
      tmpPath,
      fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY,
      0o600
    );
    fs.writeFileSync(fd, content, "utf8");
    try {
      fs.fchmodSync(fd, 0o600);
    } catch {
      // ignore chmod failures on non-POSIX filesystems
    }
    fs.closeSync(fd);
    fd = null;
    if (exclusive) {
      // Publish only a complete file and never replace a prior revision.
      fs.linkSync(tmpPath, target);
      fs.unlinkSync(tmpPath);
    } else fs.renameSync(tmpPath, target);
    try {
      fs.chmodSync(target, 0o600);
    } catch {
      // ignore chmod failures on non-POSIX filesystems
    }
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
    try {
      fs.rmSync(tmpPath, { force: true });
    } catch {
      // ignore
    }
    throw err;
  }
}

function writeLocalLabels(summaryOutPath, labels) {
  const labelsPath = path.join(path.dirname(summaryOutPath), "local-labels.json");
  if (!labels || Object.keys(labels).length === 0) {
    // Remove stale local-labels.json so an empty scan never inherits a prior scan's project names
    if (fs.existsSync(labelsPath)) {
      try {
        fs.rmSync(labelsPath, { force: true });
      } catch {
        // ignore
      }
    }
    return null;
  }
  writePrivateFileAtomic(labelsPath, JSON.stringify(labels, null, 2));
  return labelsPath;
}

function loadSiblingPaSummary(summaryPath, summary) {
  if (!summaryPath || !summary?.runId) return null;
  const candidate = path.join(path.dirname(path.resolve(summaryPath)), "pa-summary.json");
  if (!fs.existsSync(candidate)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(candidate, "utf8"));
    return parsed?.runId === summary.runId ? parsed : null;
  } catch {
    return null;
  }
}

function writeSiblingPaSummary(summaryOutPath, paSummary) {
  const paPath = path.join(path.dirname(summaryOutPath), "pa-summary.json");
  if (!paSummary) {
    if (fs.existsSync(paPath)) {
      try {
        fs.rmSync(paPath, { force: true });
      } catch {
        // ignore
      }
    }
    return null;
  }
  writePrivateFileAtomic(paPath, JSON.stringify(stripSummaryForDisk(paSummary), null, 2));
  return paPath;
}

function writeSiblingNarrativeInput(summaryOutPath, summary, { priorNarrative = null } = {}) {
  const inputPath = path.join(path.dirname(summaryOutPath), "narrative-input.json");
  const projected = buildNarrativeInput(summary, { priorNarrative });
  const json = JSON.stringify(projected, null, 2);
  fs.mkdirSync(path.dirname(inputPath), { recursive: true });
  writePrivateFileAtomic(inputPath, json);
  return { inputPath, bytes: Buffer.byteLength(json, "utf8"), projected };
}

function attachSnapshotMetadata(summary, slug, runId = crypto.randomUUID()) {
  summary.runId = runId;
  const safeSlug = String(slug || "report").replace(/[^a-zA-Z0-9._-]/g, "-");
  summary.reportId = safeSlug;
  summary.snapshotPath = `~/.silicon-buddy-wrapped/runs/${safeSlug}/summary.json`;
  return safeSlug;
}

function writeSnapshotRun(defaultWorkDir, summary, localLabels, paSummary = null) {
  const slug = summary.reportId || summary.period?.fileSlug || summary.year || "report";
  const snapDir = path.join(defaultWorkDir, "runs", slug);
  const snapSummaryPath = path.join(snapDir, "summary.json");
  fs.mkdirSync(snapDir, { recursive: true });
  writePrivateFileAtomic(snapSummaryPath, JSON.stringify(stripSummaryForDisk(summary), null, 2));
  writeSiblingNarrativeInput(snapSummaryPath, summary);
  writeLocalLabels(snapSummaryPath, localLabels);
  writeSiblingPaSummary(snapSummaryPath, paSummary);
  return { snapDir, snapSummaryPath };
}

function writeEvalMarkdown(baseDir, summary, evalOutArg) {
  const slug = summary.period?.fileSlug || summary.year || "report";
  const target = path.resolve(evalOutArg || path.join(baseDir, `agent-eval-${slug}.md`));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, formatEvalMarkdown(summary), "utf8");
  return target;
}

async function collectMergedSources(args, timeRange, { showProgress = false } = {}) {
  const hasMerge = args.merge.length > 0;
  const loaded = hasMerge
    ? loadScanPackets(args.merge)
    : { packets: [], skippedDuplicates: 0, warnings: [] };

  if (args.noLocal && loaded.packets.length === 0) {
    throw new Error("使用 --no-local 时必须通过 --merge 提供至少一份有效的 .sbw.json 脱敏扫描包。");
  }

  let localResults = null;
  if (!args.noLocal) {
    localResults = await scanAllHarnesses({
      homeDir: args.home,
      timeRange,
      tz: args.tz,
      include: args.include,
      onProgress: showProgress
        ? ({ step, total, name }) => {
            process.stdout.write(`  [${step}/${total}] 扫描 ${name}...\r`);
          }
        : undefined,
    });
    if (showProgress) process.stdout.write(" ".repeat(60) + "\r");
  }

  const extraWarnings = [...loaded.warnings];
  if (hasMerge && loaded.packets.length === 0) {
    extraWarnings.push("在 --merge 指定路径中未发现有效的 .sbw.json 脱敏扫描包，本次仅使用本机扫描数据。");
    return {
      adapterResults: localResults || [],
      deviceCount: 1,
      deviceLabels: [],
      extraWarnings,
      importedPacketCount: 0,
      inferredTimeZone: null,
    };
  }

  if (loaded.packets.length > 0) {
    const merged = mergeAdapterSources({
      localResults,
      packets: loaded.packets,
      targetTimeRange: timeRange,
      localLabel: args.label || "local",
      include: args.include,
    });
    return {
      adapterResults: merged.adapterResults,
      deviceCount: merged.deviceCount,
      deviceLabels: merged.deviceLabels,
      extraWarnings: [...extraWarnings, ...merged.warnings],
      importedPacketCount: loaded.packets.length,
      inferredTimeZone: merged.inferredTimeZone || null,
    };
  }

  return {
    adapterResults: localResults || [],
    deviceCount: 1,
    deviceLabels: [],
    extraWarnings,
    importedPacketCount: 0,
    inferredTimeZone: null,
  };
}

function printHelp() {
  const curYear = new Date().getFullYear();
  console.log(`
Silicon Buddy / 硅基搭子总结 (silicon-buddy-wrapped)
纯本地扫描本机 Agent Harness 轨迹，零第三方服务器、零数据上传、禁读任何凭据。

用法:
  node bin/cli.mjs [选项]
  node bin/cli.mjs checkup [--year <YYYY|all> | --days <N> | --from <YYYY-MM-DD> --to <YYYY-MM-DD> | --demo] [选项]

Agent 体检（Beta · Layer-0 快速初诊）:
  checkup / doctor      输出本地 Layer-0 健康指标与 4 大科室数字初诊（支持 --year / --days <N> / --from / --to / --demo）

Wrapped 选项:
  --dry-run             仅探测本机安装了哪些 Agent Harness 与文件体积，不读取内容
  --scan-only           仅执行本地只读扫描并输出脱敏 summary.json、精简 narrative-input.json + 隔离的 local-labels.json
  --letter-input        从 --summary 预览将交给执笔会话的跨端精简汇总
  --letter-prompt       搭配 --brief-stdin 和已获准的 --summary 生成独立写信输入，无需数字时改用 --year YYYY
  --brief-stdin         私有管道读取本人确认的背景或事例，可另附自选提问和写作要求
  --letter-review       从 stdin 读正文和署名，脱敏后写入新的 --out 供用户审稿
  --writer-reply <mode> 搭配 --letter-review 核对首稿回执，含汇总用 with-summary，仅个人经历用 without-summary
  --letter-text         搭配 --letter-review 导入已有纯文本稿，正文后空一行，署名单独一行，下一行可附日期
  --letter-lock <file>  用户确认后锁定审稿文件，必须提供 --confirm-revision，写入新的 --out
  --confirm-revision <id> 本次用户实际审阅并明确同意的 revision，改稿后需重新确认，禁止自动补值
  --letter-file <file>  搭配 --html --summary --out 排版同一批次的已锁定回信
  --letter-stdin        搭配 --html --summary --out 一次性预览，不锁稿
  --narrative-input     基于已有 summary.json 快速投影精简写稿输入视图 narrative-input.json（搭配 --prior 可为重写注入去重黑名单）
  --prior <path>        配合 --narrative-input 使用：读取旧 narrative.json 提取已用标题/关键词/角度黑名单，避免重写复读
  --export              多机收集模式：仅扫描并导出脱敏中间包（.sbw.json），不生成报告、不开浏览器（默认保留目录短名，加 --no-labels 可彻底剥离）
  --label <name>        为当前机器指定自定义标签（用于 --export 文件名或 --merge 设备标识，绝不自动读取主机名/用户名）
  --merge <paths|dir>   合并一台或多台其他电脑导出的 .sbw.json（支持逗号分隔、多次传参或直接传目录），与本机数据无缝联合分析
  --no-local            搭配 --merge 使用：不扫描当前电脑，仅基于传入的 .sbw.json 数据包联合分析
  --html                生成单文件自包含离线 HTML（双击即开，跨 29 款本地 Harness 通用，永久离线打开）
  --owner <name>        可选公开昵称署名（仅预填到 --html / 本地页面初始态，默认留空，绝不写入 summary.json 或 .sbw.json）
  --serve               加载已有 summary.json（与可选 narrative.json）启动 127.0.0.1 本地网页
  --eval / --checkup    输出 Agent 体检（Beta）初诊单（终端表 + Markdown 报告，并在页面默认展开体检卡）
  --demo                使用模拟数据预览（可配合 --html / --eval / checkup 使用）
  --year <YYYY|all>     统计年份（默认当前年份 ${curYear}；传 all 统计全量历史）
  --days <N>            按最近 N 天滚动统计（例如 --days 30 或 --days 90）
  --from <YYYY-MM-DD>   自定义起始日期（可与 --to 搭配，例如 --from ${curYear}-06-01 --to ${curYear}-11-30）
  --to <YYYY-MM-DD>     自定义结束日期（默认今天）
  --tz <IANA>           指定目标 IANA 时区（如 --tz Asia/Shanghai），用于 UTC 云端 VM 执行 --export 对齐本地日期与熬夜口径
  --include <a,b,c>     仅扫描指定工具（29 款本地：claude,codex,orca,gemini,hermes,dsh,openclaw,opencode,zcode,mimocode,kilo,workbuddy,codebuddy,cursor,antigravity,qoder,qodercn,qwenwork,pi,minimax,droid,kiro,kimi,qwen,grok,copilot,goose,amp,zed；云端 PA Beta：grokbot,muse）
  --out <path>          指定 summary.json、--export（.sbw.json）或 --html 输出路径
  --eval-out <path>     指定 --eval Markdown 报告输出路径
  --summary <path>      指定读取的 summary.json 路径
  --narrative <path>    指定由本机 Agent 执笔的 narrative.json 路径
  --labels <path>       指定本地项目短名映射文件（默认自动读取 summary.json 同目录 local-labels.json）
  --no-labels           不在输出中保留项目短名（自定义文案仍可能在本机使用替换表脱敏）
  --lang <zh|en>        指定默认输出语言（默认 zh）
  --port <num>          指定本地监听端口（默认随机空闲端口，仅监听 127.0.0.1）
  --no-open             启动服务或生成 HTML 后不自动唤起浏览器
  -v, --version         显示当前版本号
  -h, --help            显示帮助信息
`);
}

// Explicit inputs only. No adjacent files, home probes, draft files or browser launch.
async function readLetterStdin(format = "json") {
  let raw = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    raw += chunk;
    if (raw.length > 65536) throw new Error("invalid_letter_input");
  }
  if (format === "brief" && !raw.trim()) throw new Error("letter_background_required");
  const input = format === "text" ? parseSignedLetter(raw) : JSON.parse(raw);
  if (!input) throw new Error("invalid_letter_input");
  return input;
}

async function runLetter(args, modes) {
  const render = !!(args.letterStdin || args.letterFile);
  const print = !!(args.letterInput || args.letterPrompt);
  const promptYear = args.letterPrompt && args.explicitRange && !args.summary &&
    !args.from && !args.to && !args.days && /^\d{4}$/.test(args.year);
  if (modes.length !== 1 || (args.letterText && !args.letterReview) || (args.briefStdin && !args.letterPrompt) ||
      (args.writerReply !== undefined && (!args.letterReview || args.letterText || !["with-summary", "without-summary"].includes(args.writerReply))) ||
      (args.confirmRevision !== undefined && !args.letterLock) ||
      args.html !== render || (!args.summary && !args.letterPrompt) ||
      Boolean(args.out) === print || (args.narrative && !render) ||
      args.demo || args.dryRun || args.scanOnly || args.serve || args.checkup || args.eval ||
      args.narrativeInput || args.exportPacket || (args.labels && !render && !args.letterReview) || args.owner || args.merge.length ||
      args.prior || args.subArgs.length || args.include || (args.explicitRange && !promptYear) || args.tz || args.label ||
      args.port || args.evalOut) throw new Error("invalid_letter_options");
  const read = file => JSON.parse(fs.readFileSync(path.resolve(file), "utf8"));
  const summary = args.summary ? read(args.summary) : null;
  if (args.letterPrompt) {
    const brief = args.briefStdin ? await readLetterStdin("brief") : {};
    return console.log(buildLetterPrompt(summary, args.lang, brief, promptYear ? args.year : undefined));
  }
  if (args.letterInput) return console.log(JSON.stringify(buildLetterInput(summary)));
  if (fs.existsSync(args.out)) throw new Error("letter_output_exists");
  const save = body => writePrivateFileAtomic(args.out, body, { exclusive: true });
  // An explicitly supplied map is local only. Never discover sidecars for a writer.
  const redactionLabels = args.labels ? read(args.labels) : null;
  if ((args.labels && (!redactionLabels || typeof redactionLabels !== "object" || Array.isArray(redactionLabels))) ||
      (!args.letterLock && summary?.labelsDigest && labelDigest(redactionLabels) !== summary.labelsDigest)) {
    throw new Error("letter_labels_mismatch");
  }
  if (args.letterReview) {
    const input = await readLetterStdin(args.letterText ? "text" : "json");
    const doc = reviewLetter(summary, input, args.lang, redactionLabels, args.writerReply);
    save(JSON.stringify(doc, null, 2) + "\n");
    if (args.writerReply || input.contextCheck) {
      console.error(args.lang === "en"
        ? "Check the actual writer's identity and evidence of shared experiences, including the signature. Flag doubts for the author. Preserve the original until the author requests edits."
        : "请核对实际执笔身份、署名及共同经历的依据。有疑点请提示作者，未经同意不要改信或改签。");
    }
    return;
  }
  if (args.letterLock) {
    const doc = checkLetterRevision(summary, read(args.letterLock), "review", args.confirmRevision);
    return save(JSON.stringify(doc, null, 2) + "\n");
  }
  const narrative = args.narrative ? read(args.narrative) : null;
  if (args.narrative && (!narrative || typeof narrative !== "object" || Array.isArray(narrative) ||
      (summary?.runId && narrative.runId !== summary.runId))) throw new Error("letter_revision_mismatch");
  const locked = args.letterFile ? checkLetterRevision(summary, read(args.letterFile), "locked") : null;
  const independentLetter = locked ? { closingNote: locked.closingNote, letterSign: locked.letterSign, letterDate: locked.letterDate } : await readLetterStdin();
  save(buildPortableHtml({ summary, narrative, independentLetter, redactionLabels, letterLang: locked?.lang || args.lang, letterLocked: !!locked }));
}

async function main() {
  const nodeCheck = checkNodeVersion();
  if (!nodeCheck.ok) {
    process.exitCode = 1;
    return;
  }

  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }
  if (args.version) {
    console.log(`silicon-buddy-wrapped v${PKG_VERSION}`);
    return;
  }
  if (args.argError) {
    console.error(`参数错误：${args.argError}`);
    process.exitCode = 1;
    return;
  }

  const letterModes = [args.letterStdin, args.letterInput, args.letterPrompt, args.letterReview,
    args.letterLock, args.letterFile].filter(Boolean);
  if (letterModes.length || args.letterText || args.briefStdin || args.writerReply !== undefined || args.confirmRevision !== undefined) {
    try {
      await runLetter(args, letterModes);
    } catch (err) {
      // Parser messages can include draft fragments. Never echo them.
      if (err?.message === "letter_labels_mismatch") {
        console.error("请通过 --labels 显式提供本次扫描的 local-labels.json，仅用于本地脱敏。");
        process.exitCode = 1;
        return;
      }
      const guidance = {
        invalid_letter_signature: ["请核对原落款。署名单独一行，最多 64 个字符，日期可另列。", "Check the sign-off. Use a single line of up to 64 characters and a separate optional date."],
        letter_background_required: ["请补充至少一件愿意让执笔者了解的真实经历，也可以带稿或跳过回信。", "Share at least one approved personal experience, import a manuscript or skip the letter."],
        letter_summary_empty: ["没有可用的跨端汇总。可以选择只用已确认的经历、带稿或跳过回信。", "No activity summary is available. Choose experiences only, import a manuscript or skip the letter."],
        letter_unexpected_memory: ["执笔会话看到了额外记忆。请换用关闭记忆的独立会话、带稿或跳过回信。", "Unexpected memory was visible. Use an isolated writer with memory off, import a manuscript or skip the letter."],
        letter_isolation_unverified: ["无法确认执笔会话已隔离。请换用可确认隔离的会话、带稿或跳过回信。", "Isolation is unverified. Use a verified fresh session, import a manuscript or skip the letter."],
        letter_context_mismatch: ["执笔者收到的经历或汇总与授权不符。请核对输入、带稿或跳过回信。", "The reported inputs differ from the approved material. Check the handoff, import a manuscript or skip the letter."],
      };
      if (Object.hasOwn(guidance, err?.message)) {
        console.error(err.message, guidance[err.message][args.lang === "en" ? 1 : 0]);
        process.exitCode = 1;
        return;
      }
      const codes = ["invalid_letter_options", "invalid_letter_summary", "letter_revision_mismatch",
        "invalid_letter_brief", "invalid_letter_text", "invalid_letter_date",
        "letter_output_exists", "letter_attributes_total_sessions_to_lead"];
      console.error(codes.includes(err?.message) ? err.message : "invalid_letter_input");
      process.exitCode = 1;
    }
    return;
  }

  let timeRange;
  try {
    timeRange = resolveTimeRange({ year: args.year, from: args.from, to: args.to, days: args.days, tz: args.tz });
  } catch (err) {
    console.error(`参数错误：${err?.message || String(err)}`);
    process.exitCode = 1;
    return;
  }

  // 1. Dry-run discovery only (zero content reads)
  if (args.dryRun) {
    const items = discoverAllHarnesses(args.home, { include: args.include });
    const localItems = items.filter((i) => i.kind !== "pa");
    const paItems = items.filter((i) => i.kind === "pa");
    const detectedLocal = localItems.filter((i) => i.detected);
    const sharedOnly = localItems.filter((i) => !i.detected && i.id === "orca" && i.fileCount);
    const missingLocal = localItems.filter((i) => !i.detected && !sharedOnly.includes(i));
    console.log(`\n🔍 [Dry-Run · ${timeRange.labelZh}] 仅检查目录存在性与体积，未读取任何对话或数据库内容（支持 ${localItems.length} 款本地 Agent Harness${paItems.length ? ` + ${paItems.length} 款云端 PA Beta` : ""}）：\n`);
    let totalFiles = 0;
    let totalBytes = 0;
    for (const item of detectedLocal) {
      const detail = `${item.fileCount} 个文件 · ${formatBytes(item.totalBytes)} · ${item.paths.join(", ")}`;
      console.log(`  ✅ ${item.name.padEnd(14)} [${item.tier}]  ${detail}`);
      if (item.hint) console.log(`       ${item.hint}`);
      totalFiles += item.fileCount;
      totalBytes += item.totalBytes;
    }
    for (const item of sharedOnly) {
      console.log(`  🔎 ${item.name} 仅发现共享目录，需扫描后确认来源（${item.fileCount} 个文件 · ${formatBytes(item.totalBytes)}）。`);
      totalFiles += item.fileCount;
      totalBytes += item.totalBytes;
    }
    if (!detectedLocal.length && !sharedOnly.length) {
      console.log("  ⚪ 未检测到任何已安装的本地 Agent 记录目录。");
    }
    if (missingLocal.length > 0) {
      console.log(`\n  ⚪ 未检测到（${missingLocal.length} 款）：${missingLocal.map((m) => m.name).join(" · ")}`);
    }
    if (paItems.length > 0) {
      console.log(`\n  ☁️ 云端 PA（Beta，已单独隔离统计，默认不并入主报告）：`);
      for (const item of paItems) {
        if (item.detected) {
          const detail = `${item.fileCount} 个文件 · ${formatBytes(item.totalBytes)} · ${item.paths.join(", ")}`;
          console.log(`     ✅ ${item.name.padEnd(12)} [PA·Beta]  ${detail}`);
          totalFiles += item.fileCount;
          totalBytes += item.totalBytes;
        } else {
          console.log(`     ⚪ ${item.name.padEnd(12)} [PA·Beta]  ${item.hint || "本机未检出日志（可在云端 VM 使用 --export --tz Asia/Shanghai 导出 .sbw.json 后 --merge 合并）"}`);
        }
      }
    }
    console.log(`\n共发现 ${detectedLocal.length}/${localItems.length} 款本地 Agent Harness（${totalFiles} 个可读文件，合计 ${formatBytes(totalBytes)}）。`);
    console.log("隐私声明：严禁读取 .env / auth.json / keyblob / cursorAuth / Cookies / sand-secrets 等任何凭据；无任何数据上传至第三方服务器。\n");
    return;
  }

  const defaultWorkDir = path.join(args.home, ".silicon-buddy-wrapped");

  // 1b. Built-in Agent Checkup (Beta) Layer-0 quick pulse (`checkup` / `doctor` / `--checkup`)
  if ((args.subcommand === "checkup" || (args.checkup && !args.html)) && !args.serve && !args.scanOnly && !args.exportPacket) {
    if (args.html) {
      console.log("ℹ️  请使用 `node bin/cli.mjs --html --eval` 查看交互式 Agent 体检（Beta）面板，以下先为你输出终端速检：");
    }
    let summary = null;
    if (args.demo) {
      summary = buildDemoBundle().summary;
    } else if (args.summary && fs.existsSync(path.resolve(args.summary))) {
      summary = JSON.parse(fs.readFileSync(path.resolve(args.summary), "utf8"));
    } else {
      const defaultSummaryPath = path.join(defaultWorkDir, "summary.json");
      const unfiltered = !args.explicitRange && !args.include?.length && !args.merge.length && !args.tz && !args.noLocal;
      if (unfiltered && fs.existsSync(defaultSummaryPath)) {
        summary = JSON.parse(fs.readFileSync(defaultSummaryPath, "utf8"));
      } else {
        const collected = await collectMergedSources(args, timeRange, { showProgress: false });
        summary = aggregateDualPaViews(collected.adapterResults, {
          timeRange,
          timeZone: args.tz || collected.inferredTimeZone || null,
          isDemo: false,
          deviceCount: collected.deviceCount,
          deviceLabels: collected.deviceLabels,
          extraWarnings: collected.extraWarnings,
        }).summary;
      }
    }
    const preview = buildCheckupPreview({ summary, homeDir: args.home, skipDiskProbe: args.demo });
    console.log(formatEvalTerminal(summary));
    console.log(formatCheckupPreviewTerminal(preview, summary));
    return;
  }

  // 2. Standalone --eval on an existing summary.json (without --html / --serve / --scan-only / --export)
  if (args.eval && args.summary && !args.html && !args.serve && !args.scanOnly && !args.exportPacket) {
    const sPath = path.resolve(args.summary);
    if (!fs.existsSync(sPath)) {
      console.error(`找不到 summary.json：${sPath}`);
      process.exitCode = 1;
      return;
    }
    const summary = JSON.parse(fs.readFileSync(sPath, "utf8"));
    console.log(formatEvalTerminal(summary));
    const mdPath = writeEvalMarkdown(path.dirname(sPath), summary, args.evalOut);
    console.log(`📄 体检单 Markdown 已写入：${mdPath}\n`);
    return;
  }

  // 2a. Fast narrative-input.json projection from existing summary.json (and optional --prior blacklist for Mode D)
  if (args.narrativeInput) {
    const sPath = path.resolve(args.summary || path.join(defaultWorkDir, "summary.json"));
    if (!fs.existsSync(sPath)) {
      console.error(`找不到 summary.json：${sPath}`);
      process.exitCode = 1;
      return;
    }
    let summary;
    try {
      summary = JSON.parse(fs.readFileSync(sPath, "utf8"));
    } catch (err) {
      console.error(`无法读取或解析 summary.json（${sPath}）：${err?.message || String(err)}`);
      process.exitCode = 1;
      return;
    }
    let priorNarrative = null;
    if (args.prior) {
      const pPath = path.resolve(args.prior);
      if (fs.existsSync(pPath)) {
        const loadedPrior = loadNarrativeArg(pPath);
        if (!loadedPrior.ok) {
          process.exitCode = 1;
          return;
        }
        priorNarrative = loadedPrior.narrative;
      }
    }
    const outPath = path.resolve(args.out || path.join(path.dirname(sPath), "narrative-input.json"));
    const projected = buildNarrativeInput(summary, { priorNarrative });
    const json = JSON.stringify(projected, null, 2);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, json, "utf8");
    const sizeKB = (Buffer.byteLength(json, "utf8") / 1024).toFixed(1);
    console.log(`✅ 精简写稿输入已生成：${outPath} (${sizeKB} KB)`);
    if (projected.rewriteBlacklist) {
      const bl = projected.rewriteBlacklist;
      console.log(
        `   重写去重黑名单：${bl.usedTitles.length} 个旧标题 · ${bl.usedKeywords.length} 个旧印章词 · ${bl.usedAngles.length} 个旧切面`
      );
    }
    return;
  }

  // 2b. Multi-machine redacted scan packet export (scan only; no HTML, no browser, no LLM)
  if (args.exportPacket) {
    if (args.noLocal) {
      console.error("参数错误：--export 用于导出本机脱敏包，不能与 --no-local 同时使用。");
      process.exitCode = 1;
      return;
    }
    const startMs = Date.now();
    console.log(`\n📦 开始多机收集扫描（时间窗：${timeRange.labelZh}），仅导出脱敏数据包，不生成报告...\n`);
    const results = await scanAllHarnesses({
      homeDir: args.home,
      timeRange,
      tz: args.tz,
      include: args.include,
      onProgress: ({ step, total, name }) => {
        process.stdout.write(`  [${step}/${total}] 扫描 ${name}...\r`);
      },
    });
    process.stdout.write(" ".repeat(60) + "\r");

    const packet = buildScanPacket(results, {
      timeRange,
      label: args.label,
      includeLabels: !args.noLabels,
      tz: args.tz,
    });
    const safeLabel =
      packet.deviceLabel
        .replace(/[^a-zA-Z0-9._\u4e00-\u9fa5-]/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "") || "device";
    const packetOut = path.resolve(
      args.out || path.join(defaultWorkDir, "exports", `${safeLabel}-${timeRange.fileSlug}.sbw.json`)
    );
    const payload = JSON.stringify(packet);
    writePrivateFileAtomic(packetOut, payload);

    const elapsed = ((Date.now() - startMs) / 1000).toFixed(2);
    const sizeKB = (Buffer.byteLength(payload, "utf8") / 1024).toFixed(1);
    const activeAdapters = packet.adapters.filter((a) => (a.sessions?.length || 0) > 0);
    const totalSessions = activeAdapters.reduce((s, a) => s + (a.sessions?.length || 0), 0);
    const labelCount = packet.adapters.reduce((s, a) => s + Object.keys(a.projectLabels || {}).length, 0);

    console.log(`✅ 脱敏扫描包已导出（耗时 ${elapsed}s）：${packetOut} (${sizeKB} KB)`);
    console.log(`   设备标识：${packet.deviceLabel} · 包 ID：${packet.packetId}`);
    console.log(
      `   覆盖工具：${activeAdapters.map((a) => `${a.harness}(${a.sessions.length}会话)`).join(" · ") || "本区间暂无活跃记录"}（共 ${totalSessions} 会话）`
    );
    if (args.noLabels) {
      console.log("   脱敏级别：严格模式（--no-labels），已彻底剥离所有项目目录短名，仅保留单向对齐哈希；零提示词、零完整路径、零凭据。");
    } else {
      console.log(
        `   脱敏级别：默认跨机模式，保留 ${labelCount} 项末级目录短名（绝无完整路径/用户名/主机名/对话原文/凭据）；如需连短名一并去除，可加 --no-labels。`
      );
    }
    console.log(
      `\n下一步：将 ${path.basename(packetOut)} 拷到主力电脑后，直接对主力电脑上的 Agent 说：\n  「帮我生成硅基搭子总结，把这个数据包也合并进来：${path.basename(packetOut)}」\n`
    );
    return;
  }

  // 3. Portable single-file HTML export (zero-server, zero-CORS, works across all 29 local harnesses!)
  if (args.html) {
    let summary;
    let narrative = null;
    let localLabels = null;
    let paSummary = null;
    let paLocalLabels = null;
    let checkup = null;
    if (args.demo) {
      const bundle = buildDemoBundle();
      summary = bundle.summary;
      narrative = bundle.narrative;
      localLabels = args.noLabels ? null : bundle.localLabels;
      paSummary = bundle.paSummary || null;
      paLocalLabels = args.noLabels ? null : bundle.paLocalLabels || null;
      checkup = bundle.checkup || buildCheckupPreview({ summary, skipDiskProbe: true });
    } else if (args.summary) {
      const sPath = path.resolve(args.summary);
      if (!fs.existsSync(sPath)) {
        console.error(`找不到 summary.json：${sPath}`);
        process.exitCode = 1;
        return;
      }
      summary = JSON.parse(fs.readFileSync(sPath, "utf8"));
      localLabels = loadSiblingLabels(sPath, args, summary);
      paSummary = args.noLabels ? null : loadSiblingPaSummary(sPath, summary);
      paLocalLabels = paSummary ? localLabels : null;
      checkup = buildCheckupPreview({ summary, skipDiskProbe: true });
      const loadedNarr = loadNarrativeArg(args.narrative);
      if (!loadedNarr.ok) {
        process.exitCode = 1;
        return;
      }
      narrative = loadedNarr.narrative;
    } else {
      const loadedNarr = loadNarrativeArg(args.narrative);
      if (!loadedNarr.ok) {
        process.exitCode = 1;
        return;
      }
      narrative = loadedNarr.narrative;
      let collected;
      try {
        collected = await collectMergedSources(args, timeRange, { showProgress: false });
      } catch (err) {
        console.error(`数据收集失败：${err?.message || String(err)}`);
        process.exitCode = 1;
        return;
      }
      const dual = aggregateDualPaViews(collected.adapterResults, {
        timeRange,
        timeZone: args.tz || collected.inferredTimeZone || null,
        isDemo: false,
        deviceCount: collected.deviceCount,
        deviceLabels: collected.deviceLabels,
        extraWarnings: collected.extraWarnings,
      });
      summary = dual.summary;
      paSummary = dual.paSummary;
      attachSnapshotMetadata(summary, timeRange.fileSlug);
      if (paSummary) attachSnapshotMetadata(paSummary, timeRange.fileSlug, summary.runId);
      const mergedDiskLabels = args.noLabels
        ? null
        : { ...(dual.paLocalLabels || {}), ...(dual.localLabels || {}) };
      localLabels = args.noLabels ? null : dual.localLabels;
      paLocalLabels = args.noLabels ? null : dual.paLocalLabels;
      summary.labelsDigest = labelDigest(mergedDiskLabels);
      writeSnapshotRun(defaultWorkDir, summary, mergedDiskLabels, paSummary);
      if (!args.noLocal) {
        checkup = buildCheckupPreview({ summary, homeDir: args.home });
      }
    }

    const slug = summary.period?.fileSlug || summary.year || timeRange.fileSlug;
    const htmlOut = path.resolve(
      args.out || path.join(defaultWorkDir, `${slug}-agent-wrapped.html`)
    );
    let lintFixes = [];
    // The shared HTML builder also normalizes the bundled demo. A separate
    // user-manuscript pass here would discard its bilingual sample fields.
    if (narrative && !args.demo) {
      if (args.summary && !matchesNarrativeRun(summary, narrative)) return;
      const redactionLabels = localLabels || (args.summary && loadSiblingLabels(args.summary, args, summary, { ignoreNoLabels: true }));
      if (!redactionLabels && (narrative.letterMode === "memory" || summary.labelsDigest)) {
        console.error("缺少本次扫描的项目名替换表，已停止生成含自定义文案的报告。");
        process.exitCode = 1;
        return;
      }
      const linted = lintAndNormalizeNarrative(narrative, summary, { localLabels: redactionLabels });
      narrative = linted.narrative;
      lintFixes = linted.fixes;
    }
    fs.mkdirSync(path.dirname(htmlOut), { recursive: true });
    const html = buildPortableHtml({
      summary,
      narrative,
      localLabels,
      paSummary,
      paLocalLabels,
      checkup,
      defaultShowEval: args.eval || args.checkup,
      defaultOwner: args.owner || "",
    });
    writePrivateFileAtomic(htmlOut, html);
    const sizeKB = (Buffer.byteLength(html, "utf8") / 1024).toFixed(1);
    console.log(`\n🧾 单文件离线报告已生成：${htmlOut} (${sizeKB} KB)`);
    if (lintFixes.length > 0) {
      const preview = lintFixes.slice(0, 5).map((f) => `${f.lang}.${f.tone}.${f.slot}(${f.reason})`).join(", ");
      console.log(`   文案校验：已按槽位自动修正/精简 ${lintFixes.length} 处（${preview}${lintFixes.length > 5 ? "…" : ""}）`);
    }
    if (summary.coverage?.deviceCount > 1) {
      const labelsText = (summary.coverage.deviceLabels || []).join(" + ");
      console.log(`   多机合并：${summary.coverage.deviceCount} 台设备${labelsText ? `（${labelsText}）` : ""}`);
    }
    if (paSummary) {
      console.log("   云端 PA (Beta)：已隔离保存双视图数据（默认展示本机主视图）。");
    }
    console.log("   双击即可用浏览器打开，离线永久收藏，支持一键导图、一键打码与生成视频。\n");
    if (args.eval) {
      console.log(formatEvalTerminal(summary));
      const mdPath = writeEvalMarkdown(path.dirname(htmlOut), summary, args.evalOut);
      console.log(`📄 体检单 Markdown 已写入：${mdPath}\n`);
    }
    if (!args.noOpen) await openInBrowserAndReport(htmlOut);
    return;
  }

  // 4. Demo mode (local server)
  if (args.demo) {
    const bundle = buildDemoBundle();
    const checkup = bundle.checkup || buildCheckupPreview({ summary: bundle.summary, skipDiskProbe: true });
    const { url } = await startLocalServer({
      summary: bundle.summary,
      narrative: bundle.narrative,
      localLabels: args.noLabels ? null : bundle.localLabels,
      paSummary: bundle.paSummary || null,
      paLocalLabels: args.noLabels ? null : bundle.paLocalLabels || null,
      checkup,
      defaultShowEval: args.eval || args.checkup,
      defaultOwner: args.owner || "",
      port: args.port,
    });
    console.log(`\n🧾 Silicon Buddy（演示模式 --demo）已启动：${url}`);
    console.log("提示：当前展示的是模拟数据；按 Ctrl+C 结束本地服务。\n");
    if (args.eval || args.checkup) {
      console.log(formatEvalTerminal(bundle.summary));
      console.log(formatCheckupPreviewTerminal(checkup, bundle.summary));
    }
    if (!args.noOpen) await openInBrowserAndReport(url);
    return;
  }

  // 5. Serve existing summary.json (+ optional Agent-crafted narrative.json)
  if (args.serve) {
    const defaultSummaryPath = path.join(defaultWorkDir, "summary.json");
    const legacyLocalPath = path.resolve(".local/summary.json");
    const summaryPath = path.resolve(
      args.summary || (fs.existsSync(defaultSummaryPath) ? defaultSummaryPath : legacyLocalPath)
    );
    if (!fs.existsSync(summaryPath)) {
      console.error(`找不到 summary.json：${summaryPath}\n请先运行 --scan-only 生成，或使用 --demo 预览。`);
      process.exitCode = 1;
      return;
    }
    const summary = JSON.parse(fs.readFileSync(summaryPath, "utf8"));
    const localLabels = loadSiblingLabels(summaryPath, args, summary);
    const paSummary = args.noLabels ? null : loadSiblingPaSummary(summaryPath, summary);
    const checkup = buildCheckupPreview({ summary, skipDiskProbe: true });
    const loadedNarr = loadNarrativeArg(args.narrative);
    if (!loadedNarr.ok) {
      process.exitCode = 1;
      return;
    }
    const narrative = loadedNarr.narrative;
    if (!matchesNarrativeRun(summary, narrative)) return;
    const redactionLabels = localLabels || loadSiblingLabels(summaryPath, args, summary, { ignoreNoLabels: true });
    if (narrative && !redactionLabels && (summary.labelsDigest || narrative.letterMode === "memory")) {
      console.error("项目名替换表缺失或批次不匹配。");
      process.exitCode = 1;
      return;
    }
    const { url } = await startLocalServer({
      summary,
      narrative,
      redactionLabels,
      localLabels,
      paSummary,
      paLocalLabels: paSummary ? localLabels : null,
      checkup,
      defaultShowEval: args.eval || args.checkup,
      defaultOwner: args.owner || "",
      port: args.port,
    });
    console.log(`\n🧾 Silicon Buddy 本地服务已启动：${url}`);
    console.log(`   数据源：${summaryPath}`);
    if (narrative) console.log(`   执笔文案：${path.resolve(args.narrative)}`);
    if (localLabels) console.log(`   本机项目名映射：已载入 ${Object.keys(localLabels).length} 项（支持一键打码）`);
    if (paSummary) console.log("   云端 PA (Beta)：已隔离载入双视图数据（默认展示本机主视图）。");
    console.log("   仅监听 127.0.0.1 · 零第三方上传 · 按 Ctrl+C 退出。\n");
    if (!args.noOpen) await openInBrowserAndReport(url);
    return;
  }

  // 6. Local read-only scan (and optional multi-machine --merge)
  let preloadedNarrative = null;
  if (!args.scanOnly) {
    const loadedNarr = loadNarrativeArg(args.narrative);
    if (!loadedNarr.ok) {
      process.exitCode = 1;
      return;
    }
    preloadedNarrative = loadedNarr.narrative;
  }
  const startMs = Date.now();
  if (args.noLocal) {
    console.log(`\n🔀 开始离线合并外部脱敏扫描包（时间窗：${timeRange.labelZh}，跳过本机扫描）...\n`);
  } else if (args.merge.length > 0) {
    console.log(`\n🚀 开始扫描本机并合并外部脱敏扫描包（时间窗：${timeRange.labelZh}）...\n`);
  } else {
    console.log(`\n🚀 开始只读扫描本机 Local-first Agent Harness（时间窗：${timeRange.labelZh}）...\n`);
  }

  let collected;
  try {
    collected = await collectMergedSources(args, timeRange, { showProgress: !args.noLocal });
  } catch (err) {
    console.error(`数据收集失败：${err?.message || String(err)}`);
    process.exitCode = 1;
    return;
  }

  const dual = aggregateDualPaViews(collected.adapterResults, {
    timeRange,
    timeZone: args.tz || collected.inferredTimeZone || null,
    isDemo: false,
    deviceCount: collected.deviceCount,
    deviceLabels: collected.deviceLabels,
    extraWarnings: collected.extraWarnings,
  });
  const summary = dual.summary;
  const paSummary = dual.paSummary;
  attachSnapshotMetadata(summary, timeRange.fileSlug);
  if (paSummary) attachSnapshotMetadata(paSummary, timeRange.fileSlug, summary.runId);
  const localLabels = args.noLabels ? null : dual.localLabels;
  const paLocalLabels = args.noLabels ? null : dual.paLocalLabels;
  const mergedDiskLabels = args.noLabels ? null : { ...(paLocalLabels || {}), ...(localLabels || {}) };
  const outPath = path.resolve(args.out || path.join(defaultWorkDir, "summary.json"));
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  summary.labelsDigest = labelDigest(mergedDiskLabels);
  writePrivateFileAtomic(outPath, JSON.stringify(stripSummaryForDisk(summary), null, 2));
  const { inputPath: narrativeInputPath } = writeSiblingNarrativeInput(outPath, summary);
  const labelsPath = writeLocalLabels(outPath, mergedDiskLabels);
  const paPath = writeSiblingPaSummary(outPath, paSummary);
  const { snapSummaryPath } = writeSnapshotRun(defaultWorkDir, summary, mergedDiskLabels, paSummary);

  const elapsed = ((Date.now() - startMs) / 1000).toFixed(2);
  console.log(`✅ 扫描完成（耗时 ${elapsed}s），脱敏统计已写入：${outPath}`);
  console.log(`   精简写稿输入已写入：${narrativeInputPath}（供本机 Agent 写文案使用）`);
  if (collected.deviceCount > 1) {
    console.log(`   多机合并：${collected.deviceCount} 台设备（${collected.deviceLabels.join(" + ")}）`);
  }
  if (path.resolve(snapSummaryPath) !== outPath) {
    console.log(`   独立周期快照已同步至：${snapSummaryPath}`);
  }
  if (labelsPath) {
    console.log(`   本地项目短名已隔离写入：${labelsPath}（仅本地渲染用，不提供给大模型）`);
  }
  if (paPath) {
    console.log(`   云端 PA (Beta) 数据已隔离写入：${paPath}（${dual.paHarnesses.join(" · ")}，默认不并入主视图）`);
  }
  console.log(
    `   覆盖工具：${summary.harnesses.map((h) => `${h.shortName}(${h.sessions}会话/${h.userTurns}轮)`).join(" · ") || "暂无记录"}`
  );
  console.log(
    `   净增 Token：${(summary.tokens.billableNewTokens / 1_000_000).toFixed(2)}M · API 等价估算：$${summary.tokens.apiEquivalentUSD}`
  );
  if (summary.coverage.warnings.length) {
    console.log("\n⚠️ 透明提示：");
    for (const w of summary.coverage.warnings) console.log(`   - ${w}`);
  }

  const checkup = !args.noLocal ? buildCheckupPreview({ summary, homeDir: args.home }) : null;

  if (args.eval || args.checkup) {
    console.log(formatEvalTerminal(summary));
    console.log(formatCheckupPreviewTerminal(checkup, summary));
    const mdPath = writeEvalMarkdown(path.dirname(outPath), summary, args.evalOut);
    console.log(`📄 体检单 Markdown 已写入：${mdPath}`);
  }

  if (args.scanOnly) {
    console.log("\n下一步：本机 Agent 用 narrative-input.json 写报告文案。个人回信另走独立会话，先用 --letter-input 预览汇总，确认经历与范围后用 --letter-prompt --brief-stdin。已有稿件可直接 --letter-review。只看统计可用 --html 或 --serve。\n");
    return;
  }

  const narrative = preloadedNarrative;
  const { url } = await startLocalServer({
    summary,
    narrative,
    localLabels,
    paSummary,
    paLocalLabels,
    checkup,
    defaultShowEval: args.eval || args.checkup,
    defaultOwner: args.owner || "",
    port: args.port,
  });
  console.log(`\n🧾 本地总结页已就绪：${url}`);
  console.log("   仅监听 127.0.0.1 · 按 Ctrl+C 结束服务。\n");
  if (!args.noOpen) await openInBrowserAndReport(url);
}

main().catch((err) => {
  console.error("运行出错：", err);
  process.exitCode = 1;
});
