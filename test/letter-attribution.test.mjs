import test from "node:test";
import assert from "node:assert/strict";
import { checkLetterAttribution } from "../src/narrative-engine.mjs";

const pair = {
  totals: { sessions: 6 },
  harnesses: [{ id: "claude", sessions: 4 }, { id: "codex", sessions: 2 }],
};
const issue = "letter_attributes_total_sessions_to_lead";

// Frozen synthetic RC3 acceptance set. Keep the original 36 cases and 6
// spoken variants separate from new coverage, including near-duplicates.
const original = [
  ["sum-both", true, "把 Claude Code 和 Codex 放在一起算，两端合计 6 次会话、13 轮输入。"],
  ["sum-names", true, "Claude Code 和 Codex 加起来一共是 6 次会话，13 轮用户输入。"],
  ["sum-shared", true, "在 Claude Code 和 Codex 这两个工具里，你总共聊了 6 次，发出了 13 条消息。"],
  ["sum-cn", true, "Claude Code 和 Codex 合起来，记下了六次会话、十三轮发言。"],
  ["true-top", true, "Claude Code 这一端有 4 次会话、8 轮用户输入。"],
  ["false-top", false, "Claude Code 这一端有 6 次会话、13 轮用户输入。"],
  ["false-only", false, "光是 Claude Code，就有 6 次会话和 13 轮用户输入。"],
  ["false-named", false, "你用了 Claude Code 和 Codex，其中 Claude Code 单独就有 6 次会话、13 轮用户输入。"],
  ["false-top-only", false, "你在 Claude Code 里一共聊了 6 次。"],
  ["false-second", false, "你在 Codex 这一端有 6 次会话、13 轮用户输入。"],
  ["sum-list", true, "我把 Claude Code、Codex 的记录加起来，数到了 6 次会话。"],
  ["sum-join", true, "Claude Code 与 Codex 合计 6 次会话，13 轮输入。"],
  ["sum-symbol", true, "Claude Code + Codex 合计 6 次会话，13 轮输入。"],
  ["sum-sentence", true, "你用过 Claude Code 和 Codex。这两处加在一起，共 6 次会话。"],
  ["sum-en", true, "Claude Code and Codex logged 6 sessions in total."],
  ["false-en", false, "Of Claude Code and Codex, Claude Code alone handled 6 sessions."],
  ["false-compare", false, "在 Claude Code 和 Codex 这两端，6 次会话都发生在 Claude Code。"],
  ["false-ascribed", false, "你用了 Claude Code 和 Codex，其中 6 次会话都在 Claude Code。"],
  ["false-split", false, "你用了 Claude Code 和 Codex。Claude Code 这边一共有 6 次会话。"],
  ["false-cn", false, "Claude Code 这一端有六次会话、十三轮用户输入。"],
  ["false-writer", false, "你用了 Claude Code 和 Codex，我这边就开了 6 个会话。"],
  ["false-one", false, "你在 Claude Code 和 Codex 留下了记录，单是 Claude Code 就有 6 次会话。"],
  ["false-topic", false, "你用过 Claude Code 和 Codex，光在 Claude Code 上就聊了 6 次会话。"],
  ["false-rest", false, "你试过 Claude Code 和 Codex，Claude Code 有 6 次会话，Codex 有 2 次会话。"],
  ["false-count", false, "Claude Code 这一个工具就有 6 次会话。"],
  ["pair-bad-collapsed", false, "说到 Claude Code 和 Codex，Claude Code 独自处理了 6 次会话。"],
  ["pair-bad-separated", false, "说到 Claude Code 和 Codex，其中 Claude Code 独自处理了 6 次会话。"],
  ["pair-good-symbol", true, "Claude Code + Codex 合计 6 次会话。"],
  ["pair-good-list", true, "Claude Code 和 Codex 合计 6 次会话。"],
  ["pair-plain", false, "Claude Code 独自处理了 6 次会话。"],
  ["pair-full-stop", false, "说到 Claude Code 和 Codex。Claude Code 独自处理了 6 次会话。"],
  ["pair-owner", false, "在 Claude Code 和 Codex 这两端，总共 6 次会话全由 Claude Code 处理。"],
  ["pair-common", true, "在 Claude Code 和 Codex 之间，你一共开了 6 次会话。"],
  ["pair-plus", true, "Claude Code 和 Codex 的会话数合计为 6 次会话，正好落在三个活跃日。"],
  ["pair-english", false, "Of the two tools, Claude Code alone handled 6 sessions."],
  ["pair-equivalent", false, "在 Claude Code 与 Codex 之间，Claude Code 独自处理了 6 次会话。"],
  // Spoken variants
  ["join-ordinary", true, "把 Claude Code 和 Codex 的记录合起来看，一共是 6 次会话。"],
  ["join-spoken", true, "把 Claude Code 跟 Codex 的记录合起来看，一共是 6 次会话。"],
  ["join-plus-words", true, "Claude Code 加上 Codex，合计 6 次会话。"],
  ["join-explicit", true, "算上 Claude Code，再算上 Codex，你一共开了 6 次会话。"],
  ["join-ordinary-and", true, "Claude Code 以及 Codex，合计 6 次会话。"],
  ["join-control", false, "只算 Claude Code，不算 Codex，你一共开了 6 次会话。"],
];

test("Original 42 attribution examples retain their expected outcomes (19 accept, 23 reject)", () => {
  assert.equal(original.length, 42);
  assert.equal(original.filter(([, accept]) => accept).length, 19);
  const mismatches = original.filter(([, accept, text]) =>
    checkLetterAttribution(text, pair) !== (accept ? null : issue));
  assert.deepEqual(mismatches, []);
});

const three = {
  totals: { sessions: 28 },
  harnesses: [
    { id: "a", name: "Aster Desk", shortName: "Aster", sessions: 14 },
    { id: "b", name: "Bee", sessions: 8 },
    { id: "c", name: "Cedar", sessions: 6 },
  ],
};

test("Scope each total to its own assertion; keep neutral, negative and collective observations for review", () => {
  for (const line of [
    "这一年，二十八次会话。", "我看过 28 次会话的统计。",
    "提起 Aster，你的年度记录里总共有 28 次会话。",
    "Aster Desk 和 Bee，再加上 Cedar，合计二十八次会话。",
    "Aster ＋ Bee ＋ Cedar 共计 28 次会话。",
    "你在 Aster、Bee、Cedar 三处合计聊了 28 次。",
    "这 28 次会话并非都发生在 Bee。",
    "不是 Bee 一家处理了 28 次会话，而是三端加起来的。",
    "我没接过 28 次会话，也不是我独自处理了 28 次会话。",
    "我并未处理全部 28 场会话。",
    "这 28 次会话是我从三份汇总里读到的。",
    "不只 Aster，还有 Bee 与 Cedar，加起来有 28 次会话。",
    "Aster 开了 14 次会话，但合计是 28 次会话。",
    "Aster 和 Bee 占了 28 次会话中的一部分。",
    "Aster 有 14 次，三端合计 28 次会话。",
    "I didn't handle all 28 sessions. There were 28 sessions overall.",
    "Aster did not handle 28 sessions, but the three tools together did.",
    "Across Aster Desk, Bee, and Cedar, you logged 28 sessions.",
    "You had 28 sessions on Aster, Bee, Cedar combined.",
    "Only 14 of your 28 sessions happened on Aster.",
    "Aster plus Bee plus Cedar accounted for twenty-eight sessions in all.",
    "Out of 28 sessions, Bee handled eight.",
    "28 sessions in all, not all with Aster.",
    "In all, 28 sessions. I only handled 14 of the 28 sessions.",
    "Not just Aster but also Bee and Cedar: 28 sessions together.",
    "Aster 有 128 次会话。Bee 处理了二百二十八次会话。",
    "我聊了 28 次元文化，跑了 28 个项目。",
    "Bee opened 1,028 sessions and 28 tabs.",
  ]) assert.equal(checkLetterAttribution(line, three), null, line);
});

test("Explicit owners survive topic lists, aliases, contrasts, adjacent counts and trailing clauses", () => {
  for (const line of [
    "说到 Aster、Bee 和 Cedar，Bee 单独就有二十八场会话。",
    "说到 Aster 和 Bee，Cedar 开了 28 场会话。",
    "三款工具加起来有 28 次会话，但其实全由 Bee 处理。",
    "不是三端合计，而是 Cedar 自己开了 28 次会话。",
    "Aster Desk 跟 Aster 合计二十八次会话。",
    "Aster Desk（Aster）合计 28 次会话。",
    "Aster 和 Bee 各有二十八次会话。",
    "Aster 并没有处理 28 次会话而 Bee 处理了 28 次会话。",
    "只算 Bee，不包含 Aster 和 Cedar，一共 28 次会话。",
    "Aster + Bee + Cedar 合计 28 次会话，Aster 有 28 次会话。",
    "这三款工具的 28 次会话，全都发生在 Cedar 上。",
    "你只跟我聊了二十八次。",
    "你在 Bee 里一共聊了 28 次，Aster 只有 14 次。",
    "28 场会话，都是我接的。", "Aster 开了 14 次会话。我处理了 28 次会话。",
    "Of Aster, Bee and Cedar, Aster alone logged twenty-eight sessions.",
    "Aster Desk + Aster handled all 28 chats.",
    "Not Aster but Bee handled 28 sessions.",
    "Bee and Cedar each had 28 sessions.",
    "The three tools logged 28 sessions, but I alone handled 28 sessions.",
    "I handled 28 sessions. Together all clients had 28 sessions.",
    "All 28 sessions took place on Bee.",
    "Aster logged 14 sessions, but Cedar handled all 28 sessions.",
    "Together they logged 28 sessions, all of them on Cedar.",
  ]) assert.equal(checkLetterAttribution(line, three), issue, line);
});

test("Only the matching session count matters, including separators and Chinese numerals", () => {
  const large = { totals: { sessions: 1302 }, harnesses: [{ id: "codex", sessions: 1000 }, { id: "gemini", sessions: 302 }] };
  for (const line of ["Codex logged 1,302 sessions.", "Gemini CLI 跟 Gemini 一共 1302 个会话。", "我开了一千三百零二次会话。"]) {
    assert.equal(checkLetterAttribution(line, large), issue, line);
  }
  for (const line of ["Codex logged 11,302 sessions.", "Gemini 占了 1,302 次会话中的 302 次。", "Codex 处理了一万一千三百零二次会话。"]) {
    assert.equal(checkLetterAttribution(line, large), null, line);
  }
});
