import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { discoverDsh, scanDsh } from "../src/adapters/dsh.mjs";
import { STOP_JSONL, streamZstdJsonl } from "../src/adapters/utils.mjs";

const hasZstd = typeof zlib.zstdCompressSync === "function";

function writeFrames(file, rows) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const frames = rows.map((row) => zlib.zstdCompressSync(Buffer.from(`${JSON.stringify(row)}\n`, "utf8")));
  fs.writeFileSync(file, Buffer.concat(frames));
}

test("DSH reads multi-frame zstd sessions and skips inherited parentSession prefixes", { skip: !hasZstd }, async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-zstd-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const ts = Date.parse("2026-08-20T10:00:00.000Z");

  writeFrames(path.join(home, ".dsh", "sessions", "proj", "s-main", "session.jsonl.zstd"), [
    { type: "session", version: 0, id: "dsh-main", createdAt: ts, cwd: "/work/demo" },
    { type: "request/header", time: ts + 10, data: { header: { config: { model: "deepseek-flash" } } } },
    { type: "user/message", time: ts + 20, data: { content: [{ type: "text", text: "hello" }] } },
    {
      type: "assistant/message",
      time: ts + 30,
      data: {
        message: { content: [{ type: "text", text: "hi" }] },
        usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 30 },
      },
    },
    { type: "tool/call", time: ts + 40, data: { name: "read_file" } },
  ]);

  writeFrames(path.join(home, ".dsh", "sessions", "proj", "s-child", "session.jsonl.zstd"), [
    {
      type: "session",
      version: 0,
      id: "dsh-child",
      createdAt: ts,
      cwd: "/work/demo",
      parentSession: "dsh-main",
      seedLength: 128,
      delegationDepth: 1,
    },
    { type: "user/message", time: ts + 20, data: { content: [{ type: "text", text: "inherited hello" }] } },
    {
      type: "assistant/message",
      time: ts + 30,
      data: {
        message: { content: [{ type: "text", text: "inherited hi" }] },
        usage: { inputTokens: 9999, outputTokens: 8888, cacheReadTokens: 7777 },
      },
    },
    { type: "tool/call", time: ts + 35, data: { name: "inherited_tool" } },
    { type: "session/end-seed" },
    { type: "request/header", time: ts + 50, data: { header: { config: { model: "deepseek-flash" } } } },
    { type: "user/message", time: ts + 60, data: { content: [{ type: "text", text: "do child work" }] } },
    {
      type: "assistant/message",
      time: ts + 70,
      data: {
        message: { content: [{ type: "text", text: "done" }] },
        usage: { inputTokens: 40, outputTokens: 10, cacheReadTokens: 5 },
      },
    },
    { type: "tool/call", time: ts + 80, data: { name: "read_file" } },
  ]);

  assert.equal(discoverDsh(home).files.length, 2);
  const result = await scanDsh(home, { year: 2026 });
  assert.deepEqual(result.warnings, []);
  assert.equal(result.sessions.length, 1, "only the top-level session is counted");
  assert.equal(result.sessions[0].userTurns, 1);
  assert.equal(result.sessions[0].assistantTurns, 1);
  assert.equal(result.sessions[0].toolCalls, 1);
  assert.equal(result.sessions[0].hasTokenData, true);
  assert.deepEqual(result.tokenRecords.map((r) => r.inputTokens).sort((a, b) => a - b), [40, 100]);
  const childRecord = result.tokenRecords.find((r) => r.inputTokens === 40);
  assert.equal(childRecord.outputTokens, 10);
  assert.equal(childRecord.cacheReadTokens, 5);
});

test("streamZstdJsonl decodes concatenated frames in one chunk and rejects bad trailing bytes", { skip: !hasZstd }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zstd-multi-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "multi.jsonl.zstd");
  writeFrames(file, [{ type: "a" }, { type: "b" }, { type: "c" }]);

  const seen = [];
  await streamZstdJsonl(file, (o) => {
    seen.push(o.type);
  });
  assert.deepEqual(seen, ["a", "b", "c"]);

  const stopped = [];
  await streamZstdJsonl(file, (o) => {
    stopped.push(o.type);
    return STOP_JSONL;
  });
  assert.deepEqual(stopped, ["a"]);

  const bad = path.join(dir, "bad.jsonl.zstd");
  fs.writeFileSync(bad, Buffer.concat([zlib.zstdCompressSync(Buffer.from('{"a":1}\n')), Buffer.from("garbage")]));
  await assert.rejects(() => streamZstdJsonl(bad, () => {}), /zstd/);
});
