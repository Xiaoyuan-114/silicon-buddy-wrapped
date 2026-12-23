/**
 * Formats summary.eval into:
 *  1. Aligned CLI terminal table (for `node bin/cli.mjs --eval`)
 *  2. Clean GFM Markdown retrospective report (`agent-eval-report.md`)
 */

const STATUS_DOT = {
  green: "🟢",
  yellow: "🟡",
  red: "🔴",
  neutral: "⚪",
};

const STATUS_TAG = {
  green: "OK",
  yellow: "WARN",
  red: "HIGH",
  neutral: "N/A",
};

export function formatEvalTerminal(summary) {
  const ev = summary?.eval;
  if (!ev) return "无可用的诊断数据。\n";
  const periodLabel = summary.period?.labelZh || `${summary.year || ""} 年度`;
  const lines = [];
  lines.push(`\n🔬 Agent 体检单（${periodLabel}）`);
  lines.push(
    `   样本：${(ev.sample?.sessions || 0).toLocaleString("en-US")} 场会话 · ${(ev.sample?.userTurns || 0).toLocaleString("en-US")} 轮指令 · 命中 ${ev.sample?.activeHarnesses || 0}/${ev.sample?.totalAdapters || 28} 款本地工具\n`
  );

  for (const it of ev.items || []) {
    const dot = STATUS_DOT[it.status] || "⚪";
    lines.push(`  ${dot} ${it.labelZh.padEnd(8)}  ${it.valueZh}   (${it.refZh})`);
    lines.push(`     诊断：${it.diagZh}`);
    lines.push(`     ${it.fixZh}`);
  }

  if (ev.harnessMatrix?.length) {
    lines.push("\n📊 多端工况角色矩阵（会话数 ≥ 3）：");
    lines.push("  工具            会话   均轮工具   P90连跑   纠偏词命中率    定位");
    lines.push("  ──────────────────────────────────────────────────────────");
    for (const h of ev.harnessMatrix) {
      const rw = h.reworkPct != null ? `${h.reworkPct}%` : "N/A";
      lines.push(
        `  ${h.shortName.padEnd(14)} ${String(h.sessions).padStart(5)}   ${`${h.toolsPerTurn}x`.padStart(6)}   ${`${h.p90Chain}步`.padStart(6)}   ${rw.padStart(6)}    ${h.roleZh}`
      );
    }
  }
  lines.push("");
  return lines.join("\n");
}

export function formatEvalMarkdown(summary) {
  const ev = summary?.eval;
  if (!ev) return "# Agent Health & Reliability Report\n\nNo diagnostic data available.\n";
  const periodZh = summary.period?.labelZh || `${summary.year || ""} 年度`;
  const periodEn = summary.period?.labelEn || `${summary.year || ""}`;
  const cov = summary.coverage || {};
  const lines = [
    `# Agent 体检单 / Agent Checkup (${periodZh} · ${periodEn})`,
    "",
    `> 统计周期：\`${cov.firstDate || "—"}\` ~ \`${cov.lastDate || "—"}\` · 样本量：**${(ev.sample?.sessions || 0).toLocaleString("en-US")} 场会话 / ${(ev.sample?.userTurns || 0).toLocaleString("en-US")} 轮指令** · 命中 **${ev.sample?.activeHarnesses || 0}/${ev.sample?.totalAdapters || 28}** 款本地 Agent Harness（零原文上传，纯本地脱敏统计）`,
    "",
    "## 核心化验项",
    "",
    "| 状态 | 指标 | 实测值 | 参考区间 | 诊断与建议 |",
    "| :---: | :--- | :--- | :--- | :--- |",
  ];

  for (const it of ev.items || []) {
    const dot = `${STATUS_DOT[it.status] || "⚪"} \`${STATUS_TAG[it.status] || "N/A"}\``;
    lines.push(`| ${dot} | **${it.labelZh}** (${it.labelEn}) | \`${it.valueZh}\` | ${it.refZh} | ${it.diagZh}；${it.fixZh} |`);
  }

  if (ev.harnessMatrix?.length) {
    lines.push(
      "",
      "## 多端工况角色矩阵（活跃会话 ≥ 3）",
      "",
      "| Agent Harness | 会话数 | 均轮工具调用 | P90 连续工具链 | 均会话轮数 | 纠偏词命中率 | 工况定位 |",
      "| :--- | :---: | :---: | :---: | :---: | :---: | :--- |"
    );
    for (const h of ev.harnessMatrix) {
      lines.push(
        `| **${h.name}** | ${h.sessions} | ${h.toolsPerTurn}x | ${h.p90Chain} 步 | ${h.avgTurns} | ${h.reworkPct != null ? `${h.reworkPct}%` : "N/A"} | ${h.roleZh} (${h.roleEn}) |`
      );
    }
  }

  lines.push(
    "",
    "---",
    "",
    "*注：纠偏词命中率基于本机确定性正则轮次去重统计，不能据此判定实际返工次数或费用。*",
    ""
  );
  return lines.join("\n");
}
