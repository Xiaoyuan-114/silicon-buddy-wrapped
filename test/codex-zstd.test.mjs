import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { discoverCodex, scanCodex } from "../src/adapters/codex.mjs";

test("Codex reads active and archived .jsonl.zst rollouts once alongside plain JSONL", {
  skip: !zlib.zstdCompressSync,
}, async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "codex-zstd-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const active = path.join(home, ".codex", "sessions", "2026", "04");
  const archive = path.join(home, ".codex", "archived_sessions");
  for (const dir of [active, archive]) fs.mkdirSync(dir, { recursive: true });

  function write(dir, id, compressed) {
    const timestamp = "2026-04-02T12:00:00Z";
    const usage = { total_tokens: 120, input_tokens: 100, cached_input_tokens: 80, output_tokens: 20 };
    const rows = [
      { type: "session_meta", payload: { id } },
      { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "hello" }] } },
      { type: "event_msg", payload: { type: "token_count", info: { total_token_usage: usage, last_token_usage: usage } } },
    ];
    const data = Buffer.from(rows.map(row => JSON.stringify({ timestamp, ...row })).join("\n"));
    const name = id + ".jsonl" + (compressed ? ".zst" : "");
    fs.writeFileSync(path.join(dir, name), compressed ? zlib.zstdCompressSync(data) : data);
  }

  write(active, "plain", false);
  write(active, "compressed", true);
  write(archive, "archived", true);
  write(archive, "plain", true);
  fs.writeFileSync(path.join(active, "unrelated.zst"), "ignored");
  assert.equal(discoverCodex(home).sessionFiles.length, 4);
  const result = await scanCodex(home, { year: 2026 });
  assert.deepEqual(result.sessions.map(s => s.id).sort(), ["codex:archived", "codex:compressed", "codex:plain"]);
  assert.equal(result.tokenRecords.length, 3);
  for (const record of result.tokenRecords) {
    assert.equal(record.inputTokens, 20);
    assert.equal(record.cacheReadTokens, 80);
    assert.equal(record.outputTokens, 20);
  }

  fs.writeFileSync(path.join(active, "broken.jsonl.zst"), "not a zstd frame");
  const partial = await scanCodex(home, { year: 2026 });
  assert.equal(partial.tokenRecords.length, 3);
  assert.ok(partial.warnings.some(w => w.includes("zstd")));
});
