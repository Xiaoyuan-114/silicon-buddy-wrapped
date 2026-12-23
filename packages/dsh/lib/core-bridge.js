import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROVIDER_NAME = "silicon-buddy-wrapped";
export const BUNDLED_SKILL_RANK = 600;
export const RPC_CHANNEL = "/api";
export const RPC_ENDPOINT_PREFIX = "silicon-buddy-wrapped";
export const RPC_ENDPOINTS = Object.freeze(["status", "scan", "report", "export-html"]);
export const DEFAULT_SCAN_TIMEOUT_MS = 120_000;
export const REPORT_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'";

const SKILL_SPECS = [
  { name: "silicon-buddy-wrapped", relPaths: ["SKILL.md"] },
];

/**
 * Resolve the installed silicon-buddy-wrapped package root (npm/pnpm dependency first,
 * falling back to the monorepo root when running in-repo during development or tests).
 */
export function resolveCoreRoot(overrideRoot = null) {
  if (overrideRoot) {
    const abs = path.resolve(overrideRoot);
    if (fs.existsSync(path.join(abs, "bin", "cli.mjs"))) return abs;
    throw new Error(`silicon-buddy-wrapped: invalid coreRoot ${abs}`);
  }
  try {
    const pkgUrl = import.meta.resolve("silicon-buddy-wrapped/package.json");
    const root = path.dirname(fileURLToPath(pkgUrl));
    if (fs.existsSync(path.join(root, "bin", "cli.mjs"))) return root;
  } catch {
    // Fall back to monorepo sibling root when not installed via node_modules
  }
  const monorepoRoot = path.resolve(__dirname, "..", "..", "..");
  const pkgPath = path.join(monorepoRoot, "package.json");
  if (fs.existsSync(pkgPath) && fs.existsSync(path.join(monorepoRoot, "bin", "cli.mjs"))) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      if (pkg?.name === "silicon-buddy-wrapped") return monorepoRoot;
    } catch {
      // Ignore malformed fallback package.json
    }
  }
  throw new Error("silicon-buddy-wrapped: unable to locate core package root (bin/cli.mjs)");
}

/**
 * Parse YAML frontmatter name & description without external dependencies.
 */
export function parseSkillFrontmatter(raw, filePath = "SKILL.md") {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(raw);
  if (!fm) throw new Error(`silicon-buddy-wrapped: ${filePath} is missing YAML frontmatter`);
  const header = fm[1];
  const body = raw.slice(fm[0].length).trim();

  const nameMatch = /^name:\s*(.+?)\s*$/m.exec(header);
  const parsedName = nameMatch ? nameMatch[1].replace(/^['"]|['"]$/g, "").trim() : "";

  let description = "";
  const foldedMatch = /^description:\s*[>|][-+]?\s*\r?\n((?:[ \t]+.*(?:\r?\n|$))+)/m.exec(header);
  if (foldedMatch) {
    description = foldedMatch[1]
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .join(" ");
  } else {
    const singleMatch = /^description:\s*(.+?)\s*$/m.exec(header);
    if (singleMatch) {
      description = singleMatch[1].replace(/^['"]|['"]$/g, "").trim();
    }
  }
  if (!description) {
    throw new Error(`silicon-buddy-wrapped: ${filePath} is missing description in frontmatter`);
  }
  return { name: parsedName, description, content: body };
}

function quotePathForShell(filePath) {
  return JSON.stringify(String(filePath));
}

function buildRuntimePathsAppendix(coreRoot) {
  const cliPath = path.join(coreRoot, "bin", "cli.mjs");
  const nodePath = process.execPath;
  return [
    "",
    "---",
    "",
    "## Installed DSH Bundle Runtime Paths",
    "",
    "This skill was registered by `dsh-plugin-silicon-buddy-wrapped`. Always quote these absolute paths when running commands (supports spaces and Windows paths):",
    "",
    `- Node executable: \`${quotePathForShell(nodePath)}\``,
    `- CLI entry (\`<SKILL_DIR>/bin/cli.mjs\`): \`${quotePathForShell(cliPath)}\``,
    `- Example dry-run: \`${quotePathForShell(nodePath)} ${quotePathForShell(cliPath)} --dry-run\``,
  ].join("\n");
}

/**
 * Create a DSH skill provider exposing `silicon-buddy-wrapped`.
 * Only internal registry entries may be read — caller-supplied locators are never trusted.
 */
export function createSiliconBuddySkillProvider(options = {}) {
  const coreRoot = resolveCoreRoot(options.coreRoot);
  const candidates = [];
  for (const spec of SKILL_SPECS) {
    const rels = spec.relPaths || (spec.relPath ? [spec.relPath] : []);
    const fullPath = rels.map((r) => path.join(coreRoot, r)).find((p) => fs.existsSync(p));
    if (!fullPath) continue;
    const raw = fs.readFileSync(fullPath, "utf8");
    const parsed = parseSkillFrontmatter(raw, fullPath);
    const directory = path.dirname(fullPath);
    candidates.push({
      name: parsed.name || spec.name,
      description: parsed.description,
      invocation: {
        modelInvocable: true,
        userInvocable: true,
      },
      provider: PROVIDER_NAME,
      source: "bundled",
      rank: BUNDLED_SKILL_RANK,
      resourceBase: {
        kind: "directory",
        path: directory.split(path.sep).join("/"),
      },
      locator: fullPath,
    });
  }
  const candidatesByName = new Map(candidates.map((c) => [c.name, c]));

  return {
    name: PROVIDER_NAME,
    list: () => Promise.resolve(candidates.map((c) => ({ ...c }))),
    async get(candidate, getOptions = {}) {
      const skillName = typeof candidate?.name === "string" ? candidate.name : "";
      const target = candidatesByName.get(skillName);
      if (!target) {
        throw new Error(`silicon-buddy-wrapped: unknown skill candidate "${skillName}"`);
      }
      const { rank: _rank, locator, ...summary } = target;
      const raw = await fsp.readFile(locator, {
        encoding: "utf8",
        signal: getOptions?.signal,
      });
      const parsed = parseSkillFrontmatter(raw, locator);
      return {
        ...summary,
        content: `${parsed.content}${buildRuntimePathsAppendix(coreRoot)}`,
      };
    },
  };
}

export function registerSiliconBuddySkills(ctx, options = {}) {
  const provider = createSiliconBuddySkillProvider(options);
  return ctx.skills.registerProvider(() => provider);
}

function isLoopbackHostString(host) {
  if (!host || typeof host !== "string") return true;
  const clean = host.trim().replace(/^\[|\]$/g, "").toLowerCase();
  if (clean === "localhost" || clean === "::1" || clean === "0:0:0:0:0:0:0:1") return true;
  if (/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(clean)) return true;
  if (/^::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(clean)) return true;
  return false;
}

/**
 * Determine strictly on the Host whether this DSH instance accepts non-loopback authorities.
 */
export function computeIsRemoteHost(ctx) {
  if (ctx?.connection?.allowsRemoteAuthorities === true) return true;
  const webServer = typeof ctx?.get === "function" ? ctx.get("webServer") : ctx?.webServer;
  if (webServer && typeof webServer.host === "string" && !isLoopbackHostString(webServer.host)) {
    return true;
  }
  return false;
}

function getStatePaths(homeDir) {
  const resolvedHome = path.resolve(homeDir || os.homedir());
  const stateDir = path.join(resolvedHome, ".silicon-buddy-wrapped");
  return {
    homeDir: resolvedHome,
    stateDir,
    summaryPath: path.join(stateDir, "summary.json"),
    narrativePath: path.join(stateDir, "narrative.json"),
    labelsPath: path.join(stateDir, "local-labels.json"),
    htmlOutPath: path.join(stateDir, "agent-wrapped.html"),
  };
}

function assertSafeStateDir(stateDir) {
  if (fs.existsSync(stateDir)) {
    const lst = fs.lstatSync(stateDir);
    if (lst.isSymbolicLink() || !lst.isDirectory()) {
      throw new Error(`Refusing to write into unsafe state directory: ${stateDir}`);
    }
  } else {
    fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  }
}

/**
 * Atomically write a file inside a validated state directory without following
 * pre-existing symlinks and always enforcing exact POSIX permissions (e.g. 0600).
 */
export function writeFileAtomicStrict(stateDir, targetPath, content, mode = 0o600) {
  assertSafeStateDir(stateDir);
  const realDir = fs.realpathSync(stateDir);
  const resolvedTarget = path.resolve(targetPath);
  if (path.dirname(resolvedTarget) !== stateDir && path.dirname(resolvedTarget) !== realDir) {
    throw new Error("Target path escapes state directory");
  }
  const tmpName = `.tmp-${process.pid}-${crypto.randomBytes(6).toString("hex")}`;
  const tmpPath = path.join(realDir, tmpName);
  const finalPath = path.join(realDir, path.basename(resolvedTarget));
  let fd = null;
  try {
    fd = fs.openSync(tmpPath, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY, mode);
    const buf = Buffer.from(content, "utf8");
    let offset = 0;
    while (offset < buf.length) {
      offset += fs.writeSync(fd, buf, offset, buf.length - offset);
    }
    fs.fchmodSync(fd, mode);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpPath, finalPath);
    return finalPath;
  } catch (err) {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
    try { fs.unlinkSync(tmpPath); } catch {}
    throw err;
  }
}

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function readBoundDraft(paths, summary) {
  if (!summary?.runId) return { draft: null, labels: null };
  const candidate = readJsonSafe(paths.labelsPath);
  const digest = candidate && crypto.createHash("sha256").update(JSON.stringify(candidate)).digest("hex");
  const labels = digest && digest === summary.labelsDigest ? candidate : null;
  const draft = readJsonSafe(paths.narrativePath);
  const ready = draft?.runId === summary.runId &&
    (!summary.labelsDigest || labels) && (draft.letterMode !== "memory" || labels);
  return { draft: ready ? draft : null, labels };
}

function statMtimeIso(filePath) {
  try {
    return fs.statSync(filePath).mtime.toISOString();
  } catch {
    return null;
  }
}

/**
 * Inject strict CSP directly inside the trusted `<head>` section (before any
 * `<script>` / report payload data so user strings can never trick idempotency).
 */
export function injectReportCsp(html) {
  const metaTag = `<meta http-equiv="Content-Security-Policy" content="${REPORT_CSP}">`;
  const headOpen = /<head[^>]*>/i.exec(html);
  if (!headOpen) {
    return `${metaTag}\n${html}`;
  }
  const headStart = headOpen.index + headOpen[0].length;
  const headCloseIdx = html.indexOf("</head>", headStart);
  const scriptIdx = html.indexOf("<script", headStart);
  const inspectEnd = Math.min(
    headCloseIdx >= 0 ? headCloseIdx : html.length,
    scriptIdx >= 0 ? scriptIdx : html.length
  );
  const headPrefix = html.slice(headStart, inspectEnd);
  if (headPrefix.includes(`content="${REPORT_CSP}"`)) {
    return html;
  }
  return `${html.slice(0, headStart)}\n  ${metaTag}${html.slice(headStart)}`;
}

function buildAwaitingNarrativePlaceholder(summary) {
  const topHarness = summary?.harnesses?.[0]?.name || "DSH";
  const sessions = summary?.totals?.sessions ?? 0;
  const activeDays = summary?.coverage?.activeDays ?? 0;
  const zhBlock = {
    yearKeyword: "待写",
    personaTitle: "统计已就绪 · 等待你的 DSH 搭子执笔",
    personaSubtitle: `已汇总 ${sessions} 次会话与 ${activeDays} 个活跃日，点击 DSH 顶栏「让 DSH 搭子执笔」生成专属评语`,
    coverObservation: "本页当前仅展示确定性本地扫描统计，插件 Host 绝不代替你调用任何外部模型。点击上方「让 DSH 搭子执笔」，即可由你当前对话的 Agent 读取脱敏统计摘要写出 3 档文风专属叙事。",
    closingNote: `我是 ${topHarness}，已经整理好你的脱敏统计。等你在对话里发一句确认，我立刻为你写完这封专属来信。`,
    letterSign: `— ${topHarness}（待执笔）`,
  };
  const enBlock = {
    yearKeyword: "DRAFT",
    personaTitle: "Stats Ready · Awaiting Your DSH Agent",
    personaSubtitle: `${sessions} sessions across ${activeDays} active days. Click "Draft with DSH Agent" above to write custom copy.`,
    coverObservation: "This preview shows deterministic local scan metrics only — the plugin host never calls an LLM on your behalf. Click \"Draft with DSH Agent\" in the top bar so your active agent can craft your 3-voice narrative from the redacted metrics summary.",
    closingNote: `Your local metrics are ready. Trigger the bundled skill in chat and ${topHarness} will write your closing note directly from the redacted summary.`,
    letterSign: `— ${topHarness} (Pending Draft)`,
  };
  return {
    source: "awaiting-agent",
    authorModel: "pending",
    defaultLang: "zh",
    defaultTone: "telemetry",
    i18n: {
      zh: { deadpan: zhBlock, fieldnotes: zhBlock, telemetry: zhBlock },
      en: { deadpan: enBlock, fieldnotes: enBlock, telemetry: enBlock },
    },
  };
}

function runCliChild(cliPath, args, { timeoutMs = DEFAULT_SCAN_TIMEOUT_MS, signal } = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      process.execPath,
      [cliPath, ...args],
      {
        timeout: timeoutMs,
        maxBuffer: 4 * 1024 * 1024,
        windowsHide: true,
        ...(signal ? { signal } : {}),
      },
      (error, stdout, stderr) => {
        if (error) {
          const msg = (stderr || stdout || error.message || "CLI execution failed").toString().trim().slice(0, 600);
          reject(new Error(msg));
          return;
        }
        resolve({ stdout: String(stdout || ""), stderr: String(stderr || "") });
      }
    );
    child.on("error", () => {});
  });
}

function validateScanPayload(raw) {
  const payload = raw && typeof raw === "object" ? raw : {};
  const mode = typeof payload.mode === "string" ? payload.mode : "both";
  if (!["both", "wrapped", "checkup"].includes(mode)) {
    throw new Error("Invalid scan mode; expected 'both', 'wrapped', or 'checkup'");
  }
  const windowArgs = [];
  if (payload.days !== undefined && payload.days !== null) {
    const d = Number(payload.days);
    if (!Number.isInteger(d) || d < 1 || d > 3650) {
      throw new Error("Invalid days parameter; expected integer 1..3650");
    }
    windowArgs.push("--days", String(d));
  } else if (payload.year !== undefined && payload.year !== null) {
    const y = String(payload.year).trim();
    if (!/^(20\d{2}|all)$/.test(y)) {
      throw new Error("Invalid year parameter; expected YYYY or 'all'");
    }
    windowArgs.push("--year", y);
  } else if (payload.checkupDays !== undefined && payload.checkupDays !== null) {
    const d = Number(payload.checkupDays);
    if (!Number.isInteger(d) || d < 1 || d > 3650) {
      throw new Error("Invalid checkupDays parameter; expected integer 1..3650");
    }
    windowArgs.push("--days", String(d));
  }
  return { mode, windowArgs };
}

/**
 * Create the Host RPC controller for DSH Web & Desktop on dedicated channel `/silicon-buddy-wrapped`.
 */
export function createSiliconBuddyRpcController(ctx, options = {}) {
  const coreRoot = resolveCoreRoot(options.coreRoot);
  const cliPath = path.join(coreRoot, "bin", "cli.mjs");
  const homeDir = path.resolve(options.homeDir || os.homedir());
  const scanTimeoutMs = Number(options.scanTimeoutMs) > 0 ? Number(options.scanTimeoutMs) : DEFAULT_SCAN_TIMEOUT_MS;

  let coreModulesPromise = null;
  async function loadCoreModules() {
    if (!coreModulesPromise) {
      coreModulesPromise = Promise.all([
        import(pathToFileURL(path.join(coreRoot, "src", "adapters", "index.mjs")).href),
        import(pathToFileURL(path.join(coreRoot, "src", "aggregate.mjs")).href),
        import(pathToFileURL(path.join(coreRoot, "src", "bundle-html.mjs")).href),
        import(pathToFileURL(path.join(coreRoot, "src", "demo.mjs")).href),
        import(pathToFileURL(path.join(coreRoot, "src", "checkup-preview.mjs")).href),
      ]).then(([adapters, aggregate, bundleHtml, demo, checkupPreview]) => ({
        discoverAllHarnesses: adapters.discoverAllHarnesses,
        aggregateResults: aggregate.aggregateResults,
        buildPortableHtml: bundleHtml.buildPortableHtml,
        buildDemoBundle: demo.buildDemoBundle,
        buildCheckupPreview: checkupPreview.buildCheckupPreview,
      }));
    }
    return coreModulesPromise;
  }

  let activeScanPromise = null;
  let lastScanError = null;

  async function handleStatus() {
    const { discoverAllHarnesses } = await loadCoreModules();
    const paths = getStatePaths(homeDir);
    const discovery = discoverAllHarnesses(paths.homeDir);
    const localEntries = discovery.filter((d) => d.kind === "local");
    const detected = localEntries
      .filter((d) => d.detected)
      .map((d) => ({
        id: d.id,
        name: d.name,
        fileCount: d.fileCount || 0,
        sizeBytes: d.totalBytes || 0,
      }));
    const totalHarnesses = localEntries.length;
    const hasSummary = fs.existsSync(paths.summaryPath);
    const summaryUpdatedAt = statMtimeIso(paths.summaryPath);
    return {
      platform: process.platform,
      isRemoteHost: computeIsRemoteHost(ctx),
      stateDir: paths.stateDir,
      hasSummary,
      hasNarrative: Boolean(readBoundDraft(paths, readJsonSafe(paths.summaryPath)).draft),
      hasCheckup: hasSummary,
      summaryUpdatedAt,
      narrativeUpdatedAt: statMtimeIso(paths.narrativePath),
      checkupUpdatedAt: summaryUpdatedAt,
      detectedCount: detected.length,
      totalHarnesses,
      detectedHarnesses: detected,
      scanInProgress: activeScanPromise !== null,
      lastScanError,
    };
  }

  async function handleScan(payload, signal) {
    if (activeScanPromise) {
      return {
        busy: true,
        scanInProgress: true,
        message: "A local scan is already running.",
      };
    }
    const { windowArgs } = validateScanPayload(payload);
    const paths = getStatePaths(homeDir);
    assertSafeStateDir(paths.stateDir);
    lastScanError = null;

    const run = (async () => {
      try {
        await runCliChild(
          cliPath,
          ["--scan-only", "--home", paths.homeDir, "--out", paths.summaryPath, ...windowArgs],
          { timeoutMs: scanTimeoutMs, signal }
        );
      } catch (err) {
        lastScanError = err instanceof Error ? err.message : String(err);
        throw err;
      } finally {
        activeScanPromise = null;
      }
    })();

    activeScanPromise = run;
    await run;
    return {
      busy: false,
      scannedAt: new Date().toISOString(),
      status: await handleStatus(),
    };
  }

  async function buildCurrentHtml(payload = {}) {
    const { buildPortableHtml, buildDemoBundle, buildCheckupPreview } = await loadCoreModules();
    const paths = getStatePaths(homeDir);
    const view = payload?.view === "checkup" ? "checkup" : "wrapped";
    const isDemo = payload?.demo === true;
    const includeLabels = payload?.noLabels !== true;

    let summary = null;
    let narrative = null;
    let redactionLabels = null;
    let localLabels = null;
    let checkup = null;
    let hasNarrative = false;
    let hasSummary = false;
    let hasCheckup = false;

    if (isDemo) {
      const demoBundle = buildDemoBundle();
      summary = demoBundle.summary;
      narrative = demoBundle.narrative;
      checkup = demoBundle.checkup || buildCheckupPreview({ summary, skipDiskProbe: true });
      hasNarrative = true;
      hasSummary = true;
      hasCheckup = true;
    } else {
      summary = readJsonSafe(paths.summaryPath);
      const { draft: diskNarrative, labels } = readBoundDraft(paths, summary);
      redactionLabels = labels;
      localLabels = includeLabels ? labels : null;
      checkup = summary ? buildCheckupPreview({ summary, skipDiskProbe: true }) : null;
      hasSummary = Boolean(summary);
      hasCheckup = Boolean(checkup);

      // Never substitute demo stats into a real report
      if (!summary) {
        return {
          ready: false,
          html: null,
          missingSummary: true,
          hasSummary: false,
          hasNarrative: false,
          hasCheckup: false,
          isDemo: false,
          view,
          isRemoteHost: computeIsRemoteHost(ctx),
        };
      }
      if (diskNarrative && typeof diskNarrative === "object") {
        narrative = diskNarrative;
        hasNarrative = diskNarrative.source !== "awaiting-agent";
      } else {
        narrative = buildAwaitingNarrativePlaceholder(summary);
        hasNarrative = false;
      }
    }

    const rawHtml = buildPortableHtml({
      summary,
      narrative,
      localLabels,
      redactionLabels,
      checkup,
      defaultShowEval: view === "checkup",
    });

    return {
      ready: true,
      html: injectReportCsp(rawHtml),
      hasSummary,
      hasNarrative,
      hasCheckup,
      isDemo,
      view,
      isRemoteHost: computeIsRemoteHost(ctx),
      hasLabelsEmbedded: Boolean(includeLabels && localLabels && Object.keys(localLabels).length > 0),
    };
  }

  async function handleExportHtml(payload = {}) {
    const paths = getStatePaths(homeDir);
    const built = await buildCurrentHtml(payload);
    if (!built.ready || !built.html) {
      throw new Error("No local scan data available for this view yet. Run a scan or preview demo first.");
    }
    // A report without project labels can still contain a private letter.
    const mode = 0o600;
    const writtenPath = writeFileAtomicStrict(paths.stateDir, paths.htmlOutPath, built.html, mode);
    return {
      outPath: writtenPath,
      filename: "agent-wrapped.html",
      bytes: Buffer.byteLength(built.html, "utf8"),
      hasNarrative: built.hasNarrative,
      hasSummary: built.hasSummary,
      hasCheckup: built.hasCheckup,
      isDemo: built.isDemo,
      isRemoteHost: built.isRemoteHost,
      html: built.html,
    };
  }

  function isOwnerPeer(peer) {
    return Boolean(
      peer &&
        typeof peer === "object" &&
        peer.principal &&
        typeof peer.principal === "object" &&
        peer.principal.kind === "owner"
    );
  }

  async function handleRpc(endpoint, payload, signal, peer) {
    if (!isOwnerPeer(peer)) {
      return {
        ok: false,
        error: {
          code: "silicon-buddy-wrapped/forbidden",
          message: "Owner privileges are required for Silicon Buddy Wrapped.",
          details: {},
        },
      };
    }
    try {
      switch (endpoint) {
        case "status":
          return { ok: true, value: await handleStatus() };
        case "scan":
          return { ok: true, value: await handleScan(payload, signal) };
        case "report":
          return { ok: true, value: await buildCurrentHtml(payload) };
        case "export-html":
          return { ok: true, value: await handleExportHtml(payload) };
        default:
          return {
            ok: false,
            error: {
              code: "silicon-buddy-wrapped/unknown-endpoint",
              message: `Unknown RPC endpoint: ${endpoint}`,
              details: {},
            },
          };
      }
    } catch (err) {
      return {
        ok: false,
        error: {
          code: "silicon-buddy-wrapped/failed",
          message: err instanceof Error ? err.message : String(err),
          details: {},
        },
      };
    }
  }

  return {
    handleRpc,
    handleStatus,
    handleScan,
    buildCurrentHtml,
    handleExportHtml,
  };
}

function jsonRpcEnvelopeResponse(rpcId, result) {
  return Response.json(
    {
      type: "server-response",
      rpcId,
      result,
    },
    {
      headers: { "cache-control": "no-store" },
    }
  );
}

/**
 * Build an exact-route Fetch handler compatible with DSH's Connection RPC
 * envelope (`ctx.connection.rpc.call("/api", "silicon-buddy-wrapped/<endpoint>", ...)`).
 * DSH's shared `/api` carrier enforces Host/Origin CSRF checks, browser/API auth,
 * and `peer.principal.kind === "owner"` before dispatching any exact Fetch route.
 */
function createExactRpcFetchHandler(endpoint, controller) {
  const fullMethod = `${RPC_ENDPOINT_PREFIX}/${endpoint}`;
  return async (request) => {
    if (request.method !== "POST") {
      return new Response("method not allowed", { status: 405, headers: { allow: "POST" } });
    }
    const contentType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
    if (contentType !== "application/json") {
      return new Response("content type must be application/json", { status: 415 });
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return new Response("body is not JSON", { status: 400 });
    }
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      body.type !== "client-request" ||
      typeof body.rpcId !== "string" ||
      typeof body.method !== "string"
    ) {
      const rpcId = typeof body?.rpcId === "string" ? body.rpcId : "invalid-request";
      return jsonRpcEnvelopeResponse(rpcId, {
        ok: false,
        error: {
          code: "gateway/bad-request",
          message: "invalid client-request message",
          details: {},
        },
      });
    }
    if (body.method !== fullMethod) {
      return jsonRpcEnvelopeResponse(body.rpcId, {
        ok: false,
        error: {
          code: "gateway/bad-request",
          message: `method ${JSON.stringify(body.method)} does not match endpoint ${JSON.stringify(fullMethod)}`,
          details: {},
        },
      });
    }
    const result = await controller.handleRpc(endpoint, body.payload, request.signal, {
      principal: { kind: "owner" },
    });
    return jsonRpcEnvelopeResponse(body.rpcId, result);
  };
}

/**
 * Register exact authenticated Fetch routes `/api/silicon-buddy-wrapped/{status,scan,report,export-html}`
 * via `ctx.connection.fetch.register`. Checked by DSH's shared `/api` carrier BEFORE
 * `dsh-api-gateway`'s interceptor (zero collision) and works on both Web and Desktop.
 */
export function registerSiliconBuddyRpc(ctx, options = {}) {
  const controller = createSiliconBuddyRpcController(ctx, options);
  const disposers = [];
  const routes = [];
  try {
    for (const endpoint of RPC_ENDPOINTS) {
      const routePath = `${RPC_CHANNEL}/${RPC_ENDPOINT_PREFIX}/${endpoint}`;
      routes.push(routePath);
      const disposer = ctx.connection.fetch.register({
        path: routePath,
        methods: ["POST"],
        requestBody: "buffered",
        fetch: createExactRpcFetchHandler(endpoint, controller),
      });
      if (typeof disposer === "function") {
        disposers.push(disposer);
      }
    }
  } catch (err) {
    for (const d of disposers) {
      try {
        d();
      } catch {
        // Ignore rollback errors
      }
    }
    throw err;
  }
  return {
    controller,
    routes,
    dispose: async () => {
      await Promise.all(disposers.map((d) => d()));
    },
  };
}
