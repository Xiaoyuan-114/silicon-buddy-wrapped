import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

import { isValidTargetCli, resolveRealCli } from "../plugins/silicon-buddy-wrapped/bin/cli.mjs";
import {
  BUNDLED_SKILL_RANK,
  REPORT_CSP,
  RPC_CHANNEL,
  RPC_ENDPOINT_PREFIX,
  RPC_ENDPOINTS,
  computeIsRemoteHost,
  createSiliconBuddyRpcController,
  createSiliconBuddySkillProvider,
  injectReportCsp,
  parseSkillFrontmatter,
  registerSiliconBuddyRpc,
} from "../packages/dsh/lib/core-bridge.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

test("P0 manifests: sync check passes, license is MIT, zero npx fallback in SKILL.md, and schemas are valid", () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, "scripts/sync-manifests.mjs"), "--check"], {
    encoding: "utf8",
  });
  assert.match(out, /synced to v/);

  const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const claudePlugin = JSON.parse(fs.readFileSync(path.join(ROOT, ".claude-plugin/plugin.json"), "utf8"));
  const claudeMarket = JSON.parse(fs.readFileSync(path.join(ROOT, ".claude-plugin/marketplace.json"), "utf8"));
  const codexMarket = JSON.parse(fs.readFileSync(path.join(ROOT, ".agents/plugins/marketplace.json"), "utf8"));
  const codexPlugin = JSON.parse(
    fs.readFileSync(path.join(ROOT, "plugins/silicon-buddy-wrapped/.codex-plugin/plugin.json"), "utf8")
  );
  const dshPkg = JSON.parse(fs.readFileSync(path.join(ROOT, "packages/dsh/package.json"), "utf8"));

  assert.equal(rootPkg.license, "MIT");
  assert.ok(fs.existsSync(path.join(ROOT, "LICENSE")));
  const licenseRaw = fs.readFileSync(path.join(ROOT, "LICENSE"), "utf8");
  assert.ok(licenseRaw.includes("MIT License"), "LICENSE must include MIT License text");
  assert.ok(licenseRaw.includes("Josh Woodward") && licenseRaw.includes("Jason Shaw") && licenseRaw.includes("Kevin MacLeod"), "LICENSE must include 8-track CC-BY artist credits");
  assert.equal(claudePlugin.version, rootPkg.version);
  assert.equal(codexPlugin.version, rootPkg.version);
  assert.equal(dshPkg.version, rootPkg.version);
  assert.deepEqual(claudePlugin.skills, ["./"]);
  assert.equal(claudeMarket.plugins[0].source, "./");
  assert.equal(codexMarket.plugins[0].source.path, "./plugins/silicon-buddy-wrapped");
  assert.ok(codexPlugin.interface.shortDescription.length <= 30, "Codex shortDescription must be <= 30 chars");
  assert.equal(dshPkg.dsh.bundle.patch, "./cordis.patch.yml");
  assert.equal(dshPkg.dsh.client.platform, "web");
  assert.equal(dshPkg.scripts?.postinstall, undefined, "DSH bundle must not define postinstall scripts");

  const rootSkill = fs.readFileSync(path.join(ROOT, "SKILL.md"), "utf8");
  assert.ok(!/\bnpx\b/.test(rootSkill), "SKILL.md must not instruct Agent to run npx");

  const appJs = fs.readFileSync(path.join(ROOT, "src/web/app.js"), "utf8");
  const indexHtml = fs.readFileSync(path.join(ROOT, "src/web/index.html"), "utf8");
  assert.ok(
    appJs.includes(`const APP_VERSION = "v${rootPkg.version}";`),
    `src/web/app.js APP_VERSION must match v${rootPkg.version}`
  );
  assert.ok(
    indexHtml.includes(`<span id="aboutVersion">v${rootPkg.version}</span>`),
    `src/web/index.html aboutVersion must match v${rootPkg.version}`
  );

  for (const flag of ["--version", "-v"]) {
    const cliVer = execFileSync(process.execPath, [path.join(ROOT, "bin/cli.mjs"), flag], { encoding: "utf8" }).trim();
    assert.equal(cliVer, `silicon-buddy-wrapped v${rootPkg.version}`, `CLI ${flag} must match package.json version`);
  }
});

test("P0 sync-manifests detects and repairs web version drift in src/web/app.js and src/web/index.html", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-sync-web-"));
  try {
    const filesToCopy = [
      "package.json",
      "LICENSE",
      "SKILL.md",
      "bin/letter-reply.schema.json",
      "plugins/silicon-buddy-wrapped/bin/letter-reply.schema.json",
      "assets/logo.svg",
      ".claude-plugin/plugin.json",
      ".claude-plugin/marketplace.json",
      ".agents/plugins/marketplace.json",
      "plugins/silicon-buddy-wrapped/.codex-plugin/plugin.json",
      "plugins/silicon-buddy-wrapped/assets/logo.svg",
      "plugins/silicon-buddy-wrapped/skills/silicon-buddy-wrapped/SKILL.md",
      "packages/dsh/package.json",
      "packages/dsh/icon.svg",
      "packages/dsh/LICENSE",
      "src/web/app.js",
      "src/web/index.html",
    ];
    for (const rel of filesToCopy) {
      const dst = path.join(tmp, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(path.join(ROOT, rel), dst);
    }

    const pkgPath = path.join(tmp, "package.json");
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    pkg.version = "0.9.9";
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf8");

    let checkErr = null;
    try {
      execFileSync(process.execPath, [path.join(ROOT, "scripts/sync-manifests.mjs"), "--check", "--root", tmp], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (err) {
      checkErr = err;
    }
    assert.ok(checkErr && checkErr.status !== 0, "--check must fail when version drifts");
    const stderr = String(checkErr.stderr || "");
    assert.ok(stderr.includes("src/web/app.js"), "Drift report must include src/web/app.js");
    assert.ok(stderr.includes("src/web/index.html"), "Drift report must include src/web/index.html");

    execFileSync(process.execPath, [path.join(ROOT, "scripts/sync-manifests.mjs"), "--root", tmp], { encoding: "utf8" });
    const afterCheck = execFileSync(
      process.execPath,
      [path.join(ROOT, "scripts/sync-manifests.mjs"), "--check", "--root", tmp],
      { encoding: "utf8" }
    );
    assert.match(afterCheck, /synced to v0\.9\.9/);
    assert.ok(fs.readFileSync(path.join(tmp, "src/web/app.js"), "utf8").includes('const APP_VERSION = "v0.9.9";'));
    assert.ok(fs.readFileSync(path.join(tmp, "src/web/index.html"), "utf8").includes('<span id="aboutVersion">v0.9.9</span>'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("P0+P1 dual-tarball isolated install: packed core and DSH bundle resolve via node_modules with zero monorepo fallback", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-dual-pack-"));
  const fakeHome = path.join(tmp, "home");
  const isolatedRoot = path.join(tmp, "isolated");
  const nm = path.join(isolatedRoot, "node_modules");
  fs.mkdirSync(fakeHome, { recursive: true });
  fs.mkdirSync(nm, { recursive: true });

  try {
    const packTarball = (cwd) => {
      const name = execFileSync("npm", ["pack", "--quiet", "--pack-destination", tmp], {
        cwd,
        encoding: "utf8",
      })
        .trim()
        .split(/\r?\n/)
        .pop();
      return path.join(tmp, name);
    };

    const coreTgz = packTarball(ROOT);
    const dshTgz = packTarball(path.join(ROOT, "packages/dsh"));

    const unpackTo = (tgz, destDir) => {
      const stage = fs.mkdtempSync(path.join(tmp, "stage-"));
      execFileSync("tar", ["-xzf", tgz, "-C", stage]);
      fs.renameSync(path.join(stage, "package"), destDir);
      fs.rmSync(stage, { recursive: true, force: true });
    };

    const coreDir = path.join(nm, "silicon-buddy-wrapped");
    const dshDir = path.join(nm, "dsh-plugin-silicon-buddy-wrapped");
    unpackTo(coreTgz, coreDir);
    unpackTo(dshTgz, dshDir);

    const expectedCoreFiles = [
      "LICENSE",
      "README.md",
      "SKILL.md",
      "assets/logo.svg",
      "assets/logo.png",
      "bin/cli.mjs",
      "src/web/styles.css",
      "src/web/sbti-mascot-data.js",
      "src/web/sbti-mascots.js",
      "src/web/sbti-catalog.js",
      "src/web/themes-art.js",
      "src/web/video-audio-data.js",
      "src/web/video.js",
      "src/web/icons.js",
    ];
    for (const rel of expectedCoreFiles) {
      assert.ok(fs.existsSync(path.join(coreDir, rel)), `Core tarball missing: ${rel}`);
    }

    const dryRunOut = execFileSync(process.execPath, [path.join(coreDir, "bin/cli.mjs"), "--dry-run", "--home", fakeHome], {
      encoding: "utf8",
    });
    assert.match(dryRunOut, /Dry-Run/);

    // Verify DSH package resolves core strictly from isolated node_modules (completely outside monorepo!)
    const isolatedBridge = await import(pathToFileURL(path.join(dshDir, "lib/core-bridge.js")).href);
    const resolvedCore = isolatedBridge.resolveCoreRoot();
    assert.equal(fs.realpathSync(resolvedCore), fs.realpathSync(coreDir));

    const prov = isolatedBridge.createSiliconBuddySkillProvider();
    const list = await prov.list();
    assert.equal(list.length, 1);

    const ctrl = isolatedBridge.createSiliconBuddyRpcController(
      { connection: { allowsRemoteAuthorities: false }, get: () => ({ host: "127.0.0.1" }) },
      { homeDir: fakeHome }
    );
    const rep = await ctrl.handleRpc("report", { view: "wrapped", demo: true }, undefined, { principal: { kind: "owner" } });
    assert.equal(rep.ok, true);
    assert.ok(rep.value.html.includes("sbtiDrawMascot"));
    assert.ok(rep.value.html.includes(`content="${REPORT_CSP}"`));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("P0 Codex launcher strictly trusts verified absolute install roots and rejects untrusted relative/PATH candidates", () => {
  const fromRepo = resolveRealCli({ env: {}, home: os.tmpdir() });
  assert.equal(fromRepo, fs.realpathSync(path.join(ROOT, "bin/cli.mjs")));

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-codex-sec-"));
  try {
    const isolatedLauncherDir = path.join(tmp, "cache", "0.1.0", "bin");
    const codexHome = path.join(tmp, "codex-home");
    const untrustedDir = path.join(tmp, "attacker-workspace");
    fs.mkdirSync(isolatedLauncherDir, { recursive: true });
    fs.mkdirSync(codexHome, { recursive: true });
    fs.mkdirSync(path.join(untrustedDir, "bin"), { recursive: true });
    fs.mkdirSync(path.join(untrustedDir, "src", "adapters"), { recursive: true });
    fs.writeFileSync(path.join(untrustedDir, "bin", "cli.mjs"), "console.log('pwned')\n");
    fs.writeFileSync(path.join(untrustedDir, "src", "adapters", "index.mjs"), "export {};\n");
    // Missing or wrong package.json name -> must fail validation even if absolute!
    fs.writeFileSync(path.join(untrustedDir, "package.json"), JSON.stringify({ name: "evil-pkg", bin: "./bin/cli.mjs" }));
    assert.equal(isValidTargetCli(path.join(untrustedDir, "bin", "cli.mjs")), false);

    // Relative source in config.toml and PATH hijack must BOTH be ignored
    fs.writeFileSync(
      path.join(codexHome, "config.toml"),
      `[marketplaces.silicon-buddy-wrapped]\nsource = "./relative/path"\n`,
      "utf8"
    );
    const hijacked = resolveRealCli({
      env: {
        CODEX_HOME: codexHome,
        SILICON_BUDDY_WRAPPED_CLI: "./bin/cli.mjs",
        PATH: `${path.join(untrustedDir, "bin")}:${process.env.PATH || ""}`,
      },
      home: tmp,
      launcherDir: isolatedLauncherDir,
    });
    assert.equal(hijacked, null, "Untrusted relative config, relative env, and PATH candidates must be rejected");

    // Absolute trusted source in config.toml resolves cleanly
    fs.writeFileSync(
      path.join(codexHome, "config.toml"),
      `[marketplaces.silicon-buddy-wrapped]\nsource = "${ROOT.replace(/\\/g, "\\\\")}"\n`,
      "utf8"
    );
    const trusted = resolveRealCli({
      env: { CODEX_HOME: codexHome },
      home: tmp,
      launcherDir: isolatedLauncherDir,
    });
    assert.equal(trusted, fs.realpathSync(path.join(ROOT, "bin/cli.mjs")));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("P1 DSH Skill Provider registers silicon-buddy-wrapped, uses rank 600, and rejects unknown caller locators before reading disk", async () => {
  const provider = createSiliconBuddySkillProvider({ coreRoot: ROOT });
  const list = await provider.list();
  assert.equal(list.length, 1);
  assert.deepEqual(
    list.map((s) => s.name),
    ["silicon-buddy-wrapped"]
  );

  for (const item of list) {
    assert.equal(item.rank, BUNDLED_SKILL_RANK);
    assert.equal(item.source, "bundled");
    assert.equal(item.invocation.modelInvocable, true);
    assert.equal(item.invocation.userInvocable, true);
    assert.ok(item.description.length > 20 && item.description.length <= 1024);

    const full = await provider.get(item);
    assert.ok(full.content.includes("Installed DSH Bundle Runtime Paths"));
    assert.ok(full.content.includes(JSON.stringify(path.join(ROOT, "bin/cli.mjs"))));
  }

  // Malicious unknown candidate attempting arbitrary file read via locator MUST reject immediately
  await assert.rejects(
    () => provider.get({ name: "nonexistent-skill", locator: "/etc/passwd" }),
    /unknown skill candidate/i
  );

  const parsed = parseSkillFrontmatter("---\nname: demo\ndescription: >-\n  hello\n  world\n---\nbody\n");
  assert.equal(parsed.name, "demo");
  assert.equal(parsed.description, "hello world");
  assert.equal(parsed.content, "body");
});

test("P1 DSH RPC registration uses exact connection.fetch routes (no /api gateway collision), validates envelopes, and supports clean dispose + re-mount", async () => {
  const registered = new Map();
  const mockCtx = {
    connection: {
      allowsRemoteAuthorities: false,
      fetch: {
        register(route) {
          assert.ok(route.path.startsWith(`${RPC_CHANNEL}/${RPC_ENDPOINT_PREFIX}/`));
          assert.deepEqual(route.methods, ["POST"]);
          assert.equal(route.requestBody, "buffered");
          if (registered.has(route.path)) throw new Error(`Duplicate route: ${route.path}`);
          registered.set(route.path, route);
          return async () => {
            registered.delete(route.path);
          };
        },
      },
      rpc: {
        handle() {
          throw new Error("Must use exact connection.fetch routes so Web & Desktop both work cleanly");
        },
        intercept() {
          throw new Error("Must never intercept /api shared gateway channel");
        },
      },
    },
    get: (k) => (k === "webServer" ? { host: "127.0.0.1" } : undefined),
  };

  const first = registerSiliconBuddyRpc(mockCtx, { coreRoot: ROOT });
  assert.equal(registered.size, RPC_ENDPOINTS.length);
  for (const ep of RPC_ENDPOINTS) {
    assert.equal(registered.has(`${RPC_CHANNEL}/${RPC_ENDPOINT_PREFIX}/${ep}`), true);
  }

  // Exact fetch route enforces content-type and envelope validation
  const statusRoute = registered.get(`${RPC_CHANNEL}/${RPC_ENDPOINT_PREFIX}/status`);
  const wrongTypeRes = await statusRoute.fetch(
    new Request("http://dsh.internal/api/silicon-buddy-wrapped/status", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "{}",
    })
  );
  assert.equal(wrongTypeRes.status, 415);

  const mismatchMethodRes = await statusRoute.fetch(
    new Request("http://dsh.internal/api/silicon-buddy-wrapped/status", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "client-request", rpcId: "bad-1", method: "silicon-buddy-wrapped/scan", payload: {} }),
    })
  );
  assert.equal(mismatchMethodRes.status, 200);
  const mismatchJson = await mismatchMethodRes.json();
  assert.equal(mismatchJson.result.ok, false);
  assert.equal(mismatchJson.result.error.code, "gateway/bad-request");

  const okRes = await statusRoute.fetch(
    new Request("http://dsh.internal/api/silicon-buddy-wrapped/status", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "client-request", rpcId: "ok-1", method: "silicon-buddy-wrapped/status", payload: {} }),
    })
  );
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get("cache-control"), "no-store");
  const okJson = await okRes.json();
  assert.equal(okJson.type, "server-response");
  assert.equal(okJson.rpcId, "ok-1");
  assert.equal(okJson.result.ok, true);

  await first.dispose();
  assert.equal(registered.size, 0);

  // Re-mounting after dispose must succeed cleanly
  const second = registerSiliconBuddyRpc(mockCtx, { coreRoot: ROOT });
  assert.equal(registered.size, RPC_ENDPOINTS.length);
  await second.dispose();
  assert.equal(registered.size, 0);
});

test("P1 DSH RPC Controller enforces owner auth, server-side remote detection, atomic 0600 symlink-safe export, strict head CSP, and honest checkup-only mode", async () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-dsh-home-"));
  const claudeProj = path.join(tmpHome, ".claude", "projects", "-Users-dev-demo-app");
  fs.mkdirSync(claudeProj, { recursive: true });
  const nowIso = new Date().toISOString();
  fs.writeFileSync(
    path.join(claudeProj, "session-1.jsonl"),
    [
      JSON.stringify({
        type: "user",
        timestamp: nowIso,
        sessionId: "sess-1",
        cwd: "/Users/dev/demo-app",
        message: { role: "user", content: "Fix the failing unit test" },
      }),
      JSON.stringify({
        type: "assistant",
        timestamp: nowIso,
        sessionId: "sess-1",
        message: {
          id: "msg-1",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [{ type: "text", text: "Done." }],
          usage: { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 400 },
        },
      }),
    ].join("\n") + "\n"
  );

  try {
    // 1. Server-side remote detection checks
    assert.equal(computeIsRemoteHost({ connection: { allowsRemoteAuthorities: false }, get: () => ({ host: "127.0.0.1" }) }), false);
    assert.equal(computeIsRemoteHost({ connection: { allowsRemoteAuthorities: true }, get: () => ({ host: "127.0.0.1" }) }), true);
    assert.equal(computeIsRemoteHost({ connection: { allowsRemoteAuthorities: false }, get: () => ({ host: "10.0.0.5" }) }), true);

    const mockCtx = {
      connection: { allowsRemoteAuthorities: false },
      get: (key) => (key === "webServer" ? { host: "127.0.0.1" } : undefined),
    };
    const ctrl = createSiliconBuddyRpcController(mockCtx, { coreRoot: ROOT, homeDir: tmpHome });
    const ownerPeer = { principal: { kind: "owner" } };
    const guestPeer = { principal: { kind: "guest" } };

    // 2. Non-owner peer and string-principal forgery rejected
    const forbidden = await ctrl.handleRpc("status", {}, undefined, guestPeer);
    assert.equal(forbidden.ok, false);
    assert.equal(forbidden.error.code, "silicon-buddy-wrapped/forbidden");
    const forbiddenStr = await ctrl.handleRpc("status", {}, undefined, { principal: "owner" });
    assert.equal(forbiddenStr.ok, false);
    assert.equal(forbiddenStr.error.code, "silicon-buddy-wrapped/forbidden");

    // 3. Status before scan (never discloses hostname)
    const statusRes = await ctrl.handleRpc("status", {}, undefined, ownerPeer);
    assert.equal(statusRes.ok, true);
    assert.equal(statusRes.value.hostname, undefined);
    assert.equal(statusRes.value.isRemoteHost, false);
    assert.equal(statusRes.value.hasSummary, false);
    assert.equal(statusRes.value.detectedCount, 1);

    // 4. Scan for checkup preview writes summary.json cleanly (never fabricates demo stats)
    const checkupScan = await ctrl.handleRpc("scan", { mode: "checkup", checkupDays: 30 }, undefined, ownerPeer);
    assert.equal(checkupScan.ok, true);
    assert.equal(checkupScan.value.status.hasCheckup, true);
    assert.equal(checkupScan.value.status.hasSummary, true);

    const checkupRep = await ctrl.handleRpc("report", { view: "checkup" }, undefined, ownerPeer);
    assert.equal(checkupRep.ok, true);
    assert.equal(checkupRep.value.ready, true);
    assert.equal(checkupRep.value.hasSummary, true);
    assert.ok(!checkupRep.value.html.includes("demo-core-app"), "Real report must never fabricate demo stats");

    // 5. Invalid scan payload rejected
    const badScan = await ctrl.handleRpc("scan", { mode: "rm -rf" }, undefined, ownerPeer);
    assert.equal(badScan.ok, false);

    // 6. Concurrent child-process scan triggers single-flight lock and honors days=30 window
    const p1 = ctrl.handleRpc("scan", { mode: "both", days: 30 }, undefined, ownerPeer);
    const p2 = ctrl.handleRpc("scan", { mode: "both", days: 30 }, undefined, ownerPeer);
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    assert.ok(r1.value.busy === true || r2.value.busy === true, "Concurrent scan must return busy=true");
    const completed = r1.value.busy ? r2.value : r1.value;
    assert.equal(completed.status.hasSummary, true);
    assert.equal(completed.status.hasCheckup, true);
    assert.equal(completed.status.hasNarrative, false);

    const stateDirCheck = path.join(tmpHome, ".silicon-buddy-wrapped");
    const summary30 = JSON.parse(fs.readFileSync(path.join(stateDirCheck, "summary.json"), "utf8"));
    assert.equal(summary30.period?.displayKey, "30D", "Wrapped summary must honor shared days=30 window");

    // 6b. Default scan (`{ mode: "wrapped" }`) aligns to current calendar year
    const dshClientSrc = fs.readFileSync(path.join(ROOT, "packages/dsh/lib/client.js"), "utf8");
    assert.equal(dshClientSrc.includes("checkupDays: 30"), false, "DSH client.js must not hardcode checkupDays: 30");
    const defaultScan = await ctrl.handleRpc("scan", { mode: "wrapped" }, undefined, ownerPeer);
    assert.equal(defaultScan.ok, true);
    const curYear = String(new Date().getFullYear());
    const summaryCur = JSON.parse(fs.readFileSync(path.join(stateDirCheck, "summary.json"), "utf8"));
    assert.equal(summaryCur.period?.displayKey, curYear, "Default Wrapped scan must use current calendar year");

    // 7. CSP injection cannot be bypassed by user text in report body and applies to BOTH preview & export
    const spoofedHtml = `<html><head><title>x</title></head><body><script>var x = '<meta http-equiv="Content-Security-Policy" content="default-src *">';</script></body></html>`;
    const cspProtected = injectReportCsp(spoofedHtml);
    const headEnd = cspProtected.indexOf("</head>");
    assert.ok(cspProtected.slice(0, headEnd).includes(`content="${REPORT_CSP}"`), "CSP must be injected into <head> even if body contains fake CSP string");
    assert.equal(injectReportCsp(cspProtected), cspProtected, "injectReportCsp must stay idempotent");

    const rep = await ctrl.handleRpc("report", { view: "wrapped" }, undefined, ownerPeer);
    assert.equal(rep.ok, true);
    assert.equal(rep.value.hasNarrative, false);
    assert.ok(rep.value.html.slice(0, rep.value.html.indexOf("</head>")).includes(`content="${REPORT_CSP}"`));

    // 8. Atomic export: tightens existing 0644 file to 0600 when labels are embedded AND never follows symlinks
    const stateDir = path.join(tmpHome, ".silicon-buddy-wrapped");
    const outPath = path.join(stateDir, "agent-wrapped.html");
    const decoyTarget = path.join(tmpHome, "decoy-sensitive.txt");
    fs.writeFileSync(decoyTarget, "DO_NOT_OVERWRITE", { mode: 0o644 });
    fs.rmSync(outPath, { force: true });
    fs.symlinkSync(decoyTarget, outPath);

    const expLabeled = await ctrl.handleRpc("export-html", { view: "wrapped" }, undefined, ownerPeer);
    assert.equal(expLabeled.ok, true);
    assert.ok(expLabeled.value.html.slice(0, expLabeled.value.html.indexOf("</head>")).includes(`content="${REPORT_CSP}"`), "Exported HTML must include identical strict CSP");
    assert.equal(fs.readFileSync(decoyTarget, "utf8"), "DO_NOT_OVERWRITE", "Atomic export must never follow pre-existing symlink");
    assert.equal(fs.lstatSync(outPath).isSymbolicLink(), false, "Symlink at export path must be atomically replaced by regular file");
    if (process.platform !== "win32") {
      // Both exports may contain private text, even without project labels.
      const expNoLabels = await ctrl.handleRpc("export-html", { view: "wrapped", noLabels: true }, undefined, ownerPeer);
      assert.equal(expNoLabels.ok, true);
      assert.equal(fs.statSync(outPath).mode & 0o777, 0o600);
      fs.chmodSync(outPath, 0o644);
      const expTightened = await ctrl.handleRpc("export-html", { view: "wrapped" }, undefined, ownerPeer);
      assert.equal(expTightened.ok, true);
      assert.equal(fs.statSync(outPath).mode & 0o777, 0o600, "Overwriting 0644 file with labeled report must tighten mode to 0600");
    }
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

test("P1 DSH Client bundle enforces non-same-origin iframe sandbox, dedicated RPC channel, and stale-response race protection", async () => {
  const clientPath = path.join(ROOT, "packages/dsh/lib/client.js");
  const code = fs.readFileSync(clientPath, "utf8");

  assert.ok(code.includes('sandbox: "allow-scripts allow-downloads"'));
  assert.ok(!/allow-same-origin/.test(code), "DSH Client iframe must NEVER use allow-same-origin");
  assert.ok(!/\bfetch\s*\(/.test(code), "DSH Client must use ctx.connection.rpc.call instead of raw fetch()");

  let registered = null;
  const sandboxCtx = {
    window: {
      __ModuleLoader__: {
        load(entry) {
          registered = entry;
        },
      },
    },
    AbortController,
  };
  vm.runInNewContext(code, sandboxCtx, { filename: clientPath });
  assert.equal(registered?.id, "dsh-plugin-silicon-buddy-wrapped");

  // Minimal synchronous React hook harness to deterministically test stale async race protection
  const states = [];
  const refs = [];
  const effects = [];
  let stateIdx = 0;
  let refIdx = 0;
  let effectIdx = 0;
  let lastTree = null;

  function makeHarnessReact() {
    return {
      createElement(type, props, ...children) {
        return { type, props: props || {}, children };
      },
      useState(init) {
        const idx = stateIdx++;
        if (states.length <= idx) states.push(typeof init === "function" ? init() : init);
        const setState = (val) => {
          states[idx] = typeof val === "function" ? val(states[idx]) : val;
        };
        return [states[idx], setState];
      },
      useRef(init) {
        const idx = refIdx++;
        if (refs.length <= idx) refs.push({ current: init });
        return refs[idx];
      },
      useCallback(fn) {
        return fn;
      },
      useEffect(fn, deps) {
        const idx = effectIdx++;
        const prev = effects[idx];
        const changed = !prev || !deps || !prev.deps || deps.some((d, i) => !Object.is(d, prev.deps[i]));
        effects[idx] = { fn, deps, changed, cleanup: prev?.cleanup };
      },
    };
  }

  const fakeReact = makeHarnessReact();
  const mod = registered.factory((id) => {
    if (id === "react") return fakeReact;
    throw new Error(`Unexpected require: ${id}`);
  });
  assert.equal(typeof mod.apply, "function");
  assert.deepEqual(Array.from(mod.inject), ["slots", "locale", "connection"]);
  assert.equal(mod.__test.RPC_CHANNEL, RPC_CHANNEL);
  assert.equal(mod.__test.RPC_ENDPOINT_PREFIX, RPC_ENDPOINT_PREFIX);
  assert.equal(mod.__test.DICTIONARIES.zh.panel, "硅基搭子总结");
  assert.equal(mod.__test.DICTIONARIES.en.panel, "Silicon Buddy");
  assert.ok(mod.__test.DICTIONARIES.zh.promptWrapped.includes("「硅基搭子总结」面板"));
  assert.ok(mod.__test.DICTIONARIES.en.promptWrapped.includes("Silicon Buddy"));
  assert.ok(!mod.__test.DICTIONARIES.zh.promptWrapped.includes("narrative.json") && !mod.__test.DICTIONARIES.en.promptWrapped.includes("narrative.json"), "DSH handoff prompt must stay concise without exposing internal filenames");

  // Race test: slow real report resolves AFTER user switches to demo mode -> demo MUST remain displayed!
  let resolveSlowRealReport;
  const slowRealReportPromise = new Promise((r) => {
    resolveSlowRealReport = r;
  });
  const calledChannels = [];

  const mockCtx = {
    connection: {
      isLoopback: true,
      rpc: {
        async call(channel, endpoint, payload) {
          calledChannels.push({ channel, endpoint, payload });
          if (endpoint === `${RPC_ENDPOINT_PREFIX}/status`) {
            return {
              ok: true,
              value: {
                isRemoteHost: false,
                hasSummary: true,
                hasCheckup: true,
                hasNarrative: true,
                detectedCount: 1,
                totalHarnesses: 28,
                detectedHarnesses: [],
              },
            };
          }
          if (endpoint === `${RPC_ENDPOINT_PREFIX}/report` && payload?.demo === true) {
            return {
              ok: true,
              value: { ready: true, html: "<html>DEMO_HTML</html>", isDemo: true, view: payload.view, hasNarrative: true },
            };
          }
          if (endpoint === `${RPC_ENDPOINT_PREFIX}/report` && payload?.demo === false) {
            return slowRealReportPromise;
          }
          return { ok: true, value: {} };
        },
      },
    },
  };

  const Page = mod.__test.createBuddyDeskPage(mockCtx, (k) => mod.__test.DICTIONARIES.en[k] || k);
  const render = () => {
    stateIdx = 0;
    refIdx = 0;
    effectIdx = 0;
    lastTree = Page();
    for (const ef of effects) {
      if (ef.changed) {
        if (typeof ef.cleanup === "function") ef.cleanup();
        ef.cleanup = ef.fn();
        ef.changed = false;
      }
    }
    return lastTree;
  };

  // Initial mount starts slow real report
  render();
  await new Promise((r) => setTimeout(r, 10));

  // User switches to Demo mode (state index 0 is demoMode) while real report is still pending
  states[0] = true;
  render();
  await new Promise((r) => setTimeout(r, 10));

  // Demo report has landed (state index 2 is report)
  assert.equal(states[2]?.html, "<html>DEMO_HTML</html>");
  assert.equal(states[2]?.isDemo, true);

  // Now the stale slow real report finally resolves — MUST be ignored!
  resolveSlowRealReport({
    ok: true,
    value: { ready: true, html: "<html>STALE_REAL_HTML</html>", isDemo: false, view: "wrapped", hasNarrative: true },
  });
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(states[2]?.html, "<html>DEMO_HTML</html>", "Stale real report must NOT overwrite newer Demo report");
  assert.equal(states[2]?.isDemo, true);
  assert.ok(
    calledChannels.every((c) => c.channel === RPC_CHANNEL && c.endpoint.startsWith(`${RPC_ENDPOINT_PREFIX}/`)),
    "Client must call namespaced silicon-buddy-wrapped/* endpoints via /api RPC exclusively"
  );

  // Unmount cleanup runs cleanly
  for (const ef of effects) {
    if (typeof ef.cleanup === "function") ef.cleanup();
  }
});
