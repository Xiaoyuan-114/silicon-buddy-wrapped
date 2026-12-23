/**
 * SBTI (Silicon Buddy Type Indicator) v3 Catalog & View-Model Builder:
 *   - 16 Core 4-Letter MBTI-Style Types ([Q|L][F|W][D|N][A|C])
 *       Q 惜字如金 (Quick) / L 深度长聊 (Long) · F 死磕到底 (Focus) / W 到处撒网 (Wide)
 *       D 白天办公 (Daytime) / N 深夜修仙 (Night) · C 步步微操 (Co-pilot) / A 甩手掌柜 (Autopilot)
 *   - 4 Built-in Hidden Blind-Box Overrides (ZZZZ / SUDO / FOMO / PLZ!)
 *   - 1 Insufficient Sample Fallback (404)
 *
 * Shared by DOM (app.js), Canvas 2D (export.js), and Video (video.js).
 * Bundling note: concatenated into ONE IIFE with icons.js / sbti-mascots.js / export.js / themes-art.js / video.js / checkup-preview.js / app.js.
 * Every internal identifier here is prefixed with `sbti` / `SBTI_` to stay collision-free.
 */

export const SBTI_EGG_ORDER = ["ZZZZ", "SUDO", "FOMO", "PLZ!"];

/**
 * 4x4 Periodic Specimen Grid order for the 16 Core Types:
 *   Row 1 (QF · 惜字×死磕): QFDA, QFDC, QFNA, QFNC
 *   Row 2 (QW · 惜字×撒网): QWDA, QWDC, QWNA, QWNC
 *   Row 3 (LF · 长聊×死磕): LFDA, LFDC, LFNA, LFNC
 *   Row 4 (LW · 长聊×撒网): LWDA, LWDC, LWNA, LWNC
 */
export const SBTI_CORE_TRAY_ORDER = [
  "QFDA", "QFDC", "QFNA", "QFNC",
  "QWDA", "QWDC", "QWNA", "QWNC",
  "LFDA", "LFDC", "LFNA", "LFNC",
  "LWDA", "LWDC", "LWNA", "LWNC",
];

export const SBTI_LETTER_DEFS = {
  Q: { zh: "惜字如金", en: "Quick", axis: "depth", glyph: "bolt" },
  L: { zh: "深度长聊", en: "Long", axis: "depth", glyph: "loop8" },
  F: { zh: "死磕到底", en: "Focused", axis: "focus", glyph: "target" },
  W: { zh: "到处撒网", en: "Wide", axis: "focus", glyph: "scatter" },
  D: { zh: "白天办公", en: "Day", axis: "rhythm", glyph: "sun" },
  N: { zh: "深夜修仙", en: "Night", axis: "rhythm", glyph: "moon" },
  C: { zh: "步步微操", en: "Co-pilot", axis: "autonomy", glyph: "steer" },
  A: { zh: "甩手掌柜", en: "Autopilot", axis: "autonomy", glyph: "auto" },
};

export const SBTI_CATALOG = {
  /* ---------------- 16 Core 4-Letter MBTI-Style Types ---------------- */
  QFDA: {
    code: "QFDA",
    kind: "core",
    titleZh: "白天甩手派",
    titleEn: "Daylight Delegator",
    charmZh: "白天守着主仓，一句交代完就放手让搭子跑。",
    charmEn: "Day shift, one home repo, one short brief, full autopilot.",
    roast: {
      zh: {
        deadpan: "白天守着主仓（占比 {topPct}%），{shortPct}% 一句说完就撒手，每轮让我连跑 {toolsPerTurn} 步。",
        fieldnotes: "工位上的效率派：白天守着头号仓库，很少废话，丢一句需求就放心让我跑完。",
        telemetry: "[QFDA] 单轮 {shortPct}% · 有效仓 {nEff} · 夜间 {eveningNightPct}% · 自治 {toolsPerTurn} 步/轮",
      },
      en: {
        deadpan: "Daytime focus on one repo ({topPct}%), {shortPct}% 1-turn sessions, and {autoPhraseEn}. Pure delegation.",
        fieldnotes: "Most days you stay in one repo, hand off a task, and let the agent finish the run.",
        telemetry: "[QFDA] one_turn={shortPct}% · eff_repos={nEff} · night={eveningNightPct}% · {autoTelemetryEn}",
      },
    },
  },
  QFDC: {
    code: "QFDC",
    kind: "core",
    titleZh: "工位老实人",
    titleEn: "Steady Desk Coder",
    charmZh: "白天准点守主仓，快问快查，代码全自己敲。",
    charmEn: "Daytime single-repo lookups, hands firmly on the wheel.",
    roast: {
      zh: {
        deadpan: "白天准点打卡同一个仓，{shortPct}% 一句速查就走，每轮只放 {toolsPerTurn} 步，绝不越权。",
        fieldnotes: "把我当工位旁的活字典用：白天守主仓，问完关键一句立刻关窗自己写代码。",
        telemetry: "[QFDC] 单轮 {shortPct}% · 有效仓 {nEff} · 夜间 {eveningNightPct}% · 微操 {toolsPerTurn} 步/轮",
      },
      en: {
        deadpan: "Daytime check-ins in one repo, {shortPct}% 1-turn sessions, {autoPhraseEn}. Full custody of the keyboard.",
        fieldnotes: "Daytime work anchored in one repo, using the agent like a quick desk reference.",
        telemetry: "[QFDC] one_turn={shortPct}% · eff_repos={nEff} · night={eveningNightPct}% · {autoTelemetryEn}",
      },
    },
  },
  QFNA: {
    code: "QFNA",
    kind: "core",
    titleZh: "深夜甩手派",
    titleEn: "Midnight Autopilot",
    charmZh: "夜里守着主仓，一句指令交出去，坐等进度条跑完。",
    charmEn: "Night shift, one repo, short prompt, hands off the wheel.",
    roast: {
      zh: {
        deadpan: "{eveningNightPct}% 活跃在晚上，守着主仓惜字如金，一句说完直接放我连干 {toolsPerTurn} 步。",
        fieldnotes: "越晚越果断：守在头号仓库里，很少来回拉扯，丢出一句话就让我一路自动推完。",
        telemetry: "[QFNA] 单轮 {shortPct}% · 有效仓 {nEff} · 夜间 {eveningNightPct}% · 自治 {toolsPerTurn} 步/轮",
      },
      en: {
        deadpan: "{eveningNightPct}% after-hours in one home repo, {shortPct}% 1-turn sessions, and {autoPhraseEn}. Night-shift autopilot.",
        fieldnotes: "Focused late sessions in your main repo: brief direction, big autonomous runs.",
        telemetry: "[QFNA] one_turn={shortPct}% · eff_repos={nEff} · night={eveningNightPct}% · {autoTelemetryEn}",
      },
    },
  },
  QFNC: {
    code: "QFNC",
    kind: "core",
    titleZh: "深夜独行侠",
    titleEn: "Late-Night Lone Wolf",
    charmZh: "夜里守着一个仓快问快改，核心代码都自己把关。",
    charmEn: "After-hours precision fixes in one repo, step by step.",
    roast: {
      zh: {
        deadpan: "晚上 {eveningNightPct}% 的火力全压在同一仓库，一句一查、步步微操（{toolsPerTurn} 步/轮）。",
        fieldnotes: "深夜静悄悄守着头号仓库，卡壳了快问一句，真正落地的改动始终自己过目。",
        telemetry: "[QFNC] 单轮 {shortPct}% · 有效仓 {nEff} · 夜间 {eveningNightPct}% · 微操 {toolsPerTurn} 步/轮",
      },
      en: {
        deadpan: "{eveningNightPct}% night focus in one repo, {shortPct}% 1-turn sessions, {autoPhraseEn}. Surgical control.",
        fieldnotes: "Quiet late-night edits in one home repo: short questions, careful manual review.",
        telemetry: "[QFNC] one_turn={shortPct}% · eff_repos={nEff} · night={eveningNightPct}% · {autoTelemetryEn}",
      },
    },
  },
  QWDA: {
    code: "QWDA",
    kind: "core",
    titleZh: "白天发包王",
    titleEn: "Multi-Repo Dispatcher",
    charmZh: "白天满屏开仓派活，一句下去自动跑一片。",
    charmEn: "Daytime multi-repo dispatch: one prompt in, full run out.",
    roast: {
      zh: {
        deadpan: "白天横跨 {projects} 个仓库，{shortPct}% 一句派活就走，每轮还让我自动连跑 {toolsPerTurn} 步。",
        fieldnotes: "白天的多项目调度台：到处切仓下达短指令，剩下的活全放手交给我批量执行。",
        telemetry: "[QWDA] 单轮 {shortPct}% · 触及 {projects} 仓（有效 {nEff}）· 自治 {toolsPerTurn} 步/轮",
      },
      en: {
        deadpan: "Day shift across {projectsRepos}. {shortPct}% of sessions ended in one turn; overall average: {autoPhraseEn}. Zero micromanagement.",
        fieldnotes: "Running a daytime multi-repo dispatch desk, handing out crisp tasks and letting the agent execute.",
        telemetry: "[QWDA] one_turn={shortPct}% · repos={projects} · eff_repos={nEff} · {autoTelemetryEn}",
      },
    },
  },
  QWDC: {
    code: "QWDC",
    kind: "core",
    titleZh: "工位查岗王",
    titleEn: "Daylight Patrol",
    charmZh: "白天巡遍各大仓库，问一句就走，绝不多留半秒。",
    charmEn: "Daytime patrol across repos, one quick question per stop.",
    roast: {
      zh: {
        deadpan: "白天打卡 {projects} 个仓库，{shortPct}% 一句收工、每轮仅 {toolsPerTurn} 步，像在全线查岗。",
        fieldnotes: "白天在多个项目之间敏捷穿梭，哪里卡壳顺手问一句，拿完答案立刻切回自己节奏。",
        telemetry: "[QWDC] 单轮 {shortPct}% · 触及 {projects} 仓（有效 {nEff}）· 微操 {toolsPerTurn} 步/轮",
      },
      en: {
        deadpan: "Daytime patrol across {projectsRepos}, {shortPct}% 1-turn sessions, {autoPhraseEn}. In, out, next tab.",
        fieldnotes: "Nimble daytime lookups spread across many repos, grabbing quick answers without handing over the wheel.",
        telemetry: "[QWDC] one_turn={shortPct}% · repos={projects} · eff_repos={nEff} · {autoTelemetryEn}",
      },
    },
  },
  QWNA: {
    code: "QWNA",
    kind: "core",
    titleZh: "熬夜开坑王",
    titleEn: "Midnight Side-Quester",
    charmZh: "夜里同时开好几个仓，一句指令下去全线自动跑。",
    charmEn: "Night owl spreading short prompts across repos on full auto.",
    roast: {
      zh: {
        deadpan: "{eveningNightPct}% 在晚上出没，横扫 {projects} 个仓，一句指令放我自动连干 {toolsPerTurn} 步。",
        fieldnotes: "晚上灵感一来就四处开坑，丢一句想法放手让我把骨架先跑起来。",
        telemetry: "[QWNA] 单轮 {shortPct}% · 触及 {projects} 仓（有效 {nEff}）· 夜间 {eveningNightPct}% · {toolsPerTurn} 步/轮",
      },
      en: {
        deadpan: "{eveningNightPct}% after-hours across {projectsRepos}, {shortPct}% 1-turn sessions; overall average: {autoPhraseEn}.",
        fieldnotes: "At night you hop between repos, kick off a task, and let the agent run with it.",
        telemetry: "[QWNA] one_turn={shortPct}% · repos={projects} · eff_repos={nEff} · night={eveningNightPct}% · {autoTelemetryEn}",
      },
    },
  },
  QWNC: {
    code: "QWNC",
    kind: "core",
    titleZh: "深夜游击手",
    titleEn: "Late-Night Hopper",
    charmZh: "晚上满屏切仓快问快走，哪里需要补哪里。",
    charmEn: "Late-night quick hits across many repos, hands-on style.",
    roast: {
      zh: {
        deadpan: "夜间占比 {eveningNightPct}%，串门 {projects} 个仓库，{shortPct}% 一句问完就撤，主打游击快打。",
        fieldnotes: "晚上在各个仓库之间轻装巡航，遇到疑难随手问一句，剩下的全都自己稳稳收尾。",
        telemetry: "[QWNC] 单轮 {shortPct}% · 触及 {projects} 仓（有效 {nEff}）· 夜间 {eveningNightPct}% · 微操 {toolsPerTurn} 步/轮",
      },
      en: {
        deadpan: "{eveningNightPct}% night activity across {projectsRepos}, {shortPct}% 1-turn sessions, {autoPhraseEn}. Get the answer, close the tab.",
        fieldnotes: "Bouncing lightly across repos at night for quick answers while keeping every edit in your own hands.",
        telemetry: "[QWNC] one_turn={shortPct}% · repos={projects} · eff_repos={nEff} · night={eveningNightPct}% · {autoTelemetryEn}",
      },
    },
  },
  LFDA: {
    code: "LFDA",
    kind: "core",
    titleZh: "主线推土机",
    titleEn: "Main-Branch Driver",
    charmZh: "白天死磕主仓深聊，放手让搭子一路把进度推平。",
    charmEn: "Daytime single-repo marathon with heavy autonomous runs.",
    roast: {
      zh: {
        deadpan: "白天把 {topPct}% 精力焊死在主仓，深聊到底外加每轮 {toolsPerTurn} 步自动推进，一路推平。",
        fieldnotes: "最稳的主线推进派：白天守着核心项目反复深聊，既定方向又舍得放手让我跑大步。",
        telemetry: "[LFDA] 深聊 {deepPct}% · 主仓 {topPct}%（有效 {nEff}）· 夜间 {eveningNightPct}% · 自治 {toolsPerTurn} 步/轮",
      },
      en: {
        deadpan: "Daytime marathon in one home repo ({topPct}%), deep back-and-forth plus {autoPhraseEn}. You kept the agent busy.",
        fieldnotes: "Steady daytime builder staying deep in one codebase while letting the agent run heavy tool chains.",
        telemetry: "[LFDA] deep={deepPct}% · top_repo={topPct}% · eff_repos={nEff} · night={eveningNightPct}% · {autoTelemetryEn}",
      },
    },
  },
  LFDC: {
    code: "LFDC",
    kind: "core",
    titleZh: "细节强迫症",
    titleEn: "Diff Perfectionist",
    charmZh: "白天守主仓深度结对，每一行改动都要亲手过目。",
    charmEn: "Daytime single-repo deep pairing, reviewing every line.",
    roast: {
      zh: {
        deadpan: "白天守着同一仓库聊到彻底，每轮只放 {toolsPerTurn} 步工具，每行代码都逃不过你的眼睛。",
        fieldnotes: "教科书级的白天结对搭档：专注一个主仓，愿意耐心来回抠细节，绝不盲目一键全改。",
        telemetry: "[LFDC] 深聊 {deepPct}% · 主仓 {topPct}%（有效 {nEff}）· 夜间 {eveningNightPct}% · 微操 {toolsPerTurn} 步/轮",
      },
      en: {
        deadpan: "Daytime deep dives in one repo ({topPct}%), only {autoPhraseEn}. Every single diff gets inspected.",
        fieldnotes: "Classic daytime pair-programming energy: one focused repo, thoughtful multi-turn review.",
        telemetry: "[LFDC] deep={deepPct}% · top_repo={topPct}% · eff_repos={nEff} · night={eveningNightPct}% · {autoTelemetryEn}",
      },
    },
  },
  LFNA: {
    code: "LFNA",
    kind: "core",
    titleZh: "深夜苦修党",
    titleEn: "Midnight Grinder",
    charmZh: "夜里死磕单仓深聊，放手让搭子连跑大段重构。",
    charmEn: "Night-shift deep threads in one repo on full autopilot.",
    roast: {
      zh: {
        deadpan: "晚上 {eveningNightPct}% 窝在头号仓库深聊，还放我每轮连冲 {toolsPerTurn} 步，深夜重构全靠硬扛。",
        fieldnotes: "夜深人静反而进入状态：守着核心仓库反复推演，放手让我一轮轮把复杂功能搭出来。",
        telemetry: "[LFNA] 深聊 {deepPct}% · 主仓 {topPct}%（有效 {nEff}）· 夜间 {eveningNightPct}% · 自治 {toolsPerTurn} 步/轮",
      },
      en: {
        deadpan: "{eveningNightPct}% night sessions locked onto one repo, deep threads averaging {autoPhraseEn}. Day shift can read the logs.",
        fieldnotes: "Late-night flow state in a single home repo, pairing deep architecture chats with long autonomous runs.",
        telemetry: "[LFNA] deep={deepPct}% · top_repo={topPct}% · eff_repos={nEff} · night={eveningNightPct}% · {autoTelemetryEn}",
      },
    },
  },
  LFNC: {
    code: "LFNC",
    kind: "core",
    titleZh: "凌晨手艺人",
    titleEn: "2 AM Craftsperson",
    charmZh: "夜里守着一个仓细细打磨，每一步都亲眼看着落地。",
    charmEn: "One repo, late hours, one diff at a time.",
    roast: {
      zh: {
        deadpan: "夜间 {eveningNightPct}% 守着同一个仓细抠，聊得深还盯得紧（{toolsPerTurn} 步/轮），主打精雕细琢。",
        fieldnotes: "深夜独守主仓的匠人派：不贪快、不乱开新坑，跟搭子一轮一轮把逻辑磨到顺手为止。",
        telemetry: "[LFNC] 深聊 {deepPct}% · 主仓 {topPct}%（有效 {nEff}）· 夜间 {eveningNightPct}% · 微操 {toolsPerTurn} 步/轮",
      },
      en: {
        deadpan: "{eveningNightPct}% night focus in one repo, deep threads at {autoPhraseEn}. Pure late-night craftsmanship.",
        fieldnotes: "Patient after-hours pairing in one home repo, carefully checking every step along the way.",
        telemetry: "[LFNC] deep={deepPct}% · top_repo={topPct}% · eff_repos={nEff} · night={eveningNightPct}% · {autoTelemetryEn}",
      },
    },
  },
  LWDA: {
    code: "LWDA",
    kind: "core",
    titleZh: "一人工程部",
    titleEn: "One-Person Eng Team",
    charmZh: "白天多仓齐开深聊，还全线自动连跑，一人顶一队。",
    charmEn: "Daytime multi-repo deep threads running on full autopilot.",
    roast: {
      zh: {
        deadpan: "白天同时推进 {projects} 个仓库的长对话，每轮还放我连跑 {toolsPerTurn} 步，一个人活成一支研发队。",
        fieldnotes: "白天精力拉满的多线程总控：多个项目同步深聊，且放心把长链路执行交给我。",
        telemetry: "[LWDA] 深聊 {deepPct}% · 触及 {projects} 仓（有效 {nEff}）· 自治 {toolsPerTurn} 步/轮",
      },
      en: {
        deadpan: "Daytime deep threads across {projectsRepos}, {autoPhraseEn}. One-person engineering department.",
        fieldnotes: "Running multiple deep tracks in parallel during the day while letting the agent drive long tool chains.",
        telemetry: "[LWDA] deep={deepPct}% · repos={projects} · eff_repos={nEff} · {autoTelemetryEn}",
      },
    },
  },
  LWDC: {
    code: "LWDC",
    kind: "core",
    titleZh: "全栈操心命",
    titleEn: "Hands-On Generalist",
    charmZh: "白天多仓深聊还要步步微操，内存条比我还能扛。",
    charmEn: "Daytime multi-repo deep dives, hands-on across every stack.",
    roast: {
      zh: {
        deadpan: "白天横跨 {projects} 个仓场场深聊，每轮还亲自盯盘（{toolsPerTurn} 步/轮），脑子散热真不错。",
        fieldnotes: "白天多线开工却依然细致：跨仓深挖复杂问题，每步改动都稳稳抓在自己手里。",
        telemetry: "[LWDC] 深聊 {deepPct}% · 触及 {projects} 仓（有效 {nEff}）· 微操 {toolsPerTurn} 步/轮",
      },
      en: {
        deadpan: "Deep daytime threads across {projectsRepos} at {autoPhraseEn}. Your context-switching cache deserves an award.",
        fieldnotes: "Hands-on generalist balancing deep conversations across several repos during work hours.",
        telemetry: "[LWDC] deep={deepPct}% · repos={projects} · eff_repos={nEff} · {autoTelemetryEn}",
      },
    },
  },
  LWNA: {
    code: "LWNA",
    kind: "core",
    titleZh: "深夜八爪鱼",
    titleEn: "Midnight Octopus",
    charmZh: "夜里多仓开深水局，全线自动连跑，八只手全在开火。",
    charmEn: "Multiple repos, long threads, late hours, full autopilot.",
    roast: {
      zh: {
        deadpan: "晚上 {eveningNightPct}% 同时在 {projects} 个仓开深水局，每轮自动连干 {toolsPerTurn} 步，八只手全在敲键盘。",
        fieldnotes: "午夜火力最猛的多线选手：多条复杂主线一起深推，放手让我自动跑完大段流程。",
        telemetry: "[LWNA] 深聊 {deepPct}% · 触及 {projects} 仓（有效 {nEff}）· 夜间 {eveningNightPct}% · {toolsPerTurn} 步/轮",
      },
      en: {
        deadpan: "{eveningNightPct}% night shift running deep autonomous threads across {projectsRepos} ({autoShortEn}). Eight arms, zero chill.",
        fieldnotes: "After hours you work across multiple codebases and let the agent handle long runs.",
        telemetry: "[LWNA] deep={deepPct}% · repos={projects} · eff_repos={nEff} · night={eveningNightPct}% · {autoTelemetryEn}",
      },
    },
  },
  LWNC: {
    code: "LWNC",
    kind: "core",
    titleZh: "熬夜操心命",
    titleEn: "Late-Night Juggler",
    charmZh: "夜里满屏开仓深聊，每个窗口还要逐行盯着改。",
    charmEn: "After-hours multi-repo deep pairing with zero closed tabs.",
    roast: {
      zh: {
        deadpan: "夜间 {eveningNightPct}% 活跃在 {projects} 个仓里长谈微操，你的大脑大概真没装「关闭标签页」这颗键。",
        fieldnotes: "深夜也在多个仓库间细致周旋，既愿意深度长聊，又坚持每一步亲手确认。",
        telemetry: "[LWNC] 深聊 {deepPct}% · 触及 {projects} 仓（有效 {nEff}）· 夜间 {eveningNightPct}% · 微操 {toolsPerTurn} 步/轮",
      },
      en: {
        deadpan: "{eveningNightPct}% after-hours across {projectsRepos}, deep hands-on threads ({autoShortEn}). Zero tabs ever closed.",
        fieldnotes: "Late-night deep thinker juggling multiple repos while reviewing every detail yourself.",
        telemetry: "[LWNC] deep={deepPct}% · repos={projects} · eff_repos={nEff} · night={eveningNightPct}% · {autoTelemetryEn}",
      },
    },
  },

  /* ---------------- 4 Built-in Hidden Blind-Box Personas ---------------- */
  ZZZZ: {
    code: "ZZZZ",
    kind: "hidden",
    titleZh: "修仙道友",
    titleEn: "Night Shift (Unpaid)",
    stampZh: "强制下线",
    stampEn: "GO TO BED",
    guofengStampZh: "朱批：更深露重，速速就寝",
    guofengStampEn: "IMPERIAL CURFEW",
    rumorZh: "传闻：月亮升到最高的时候，有些人的终端屏幕还亮得像白天。",
    rumorEn: "Rumor: there's still a terminal open at 3 AM.",
    roast: {
      zh: {
        deadpan: "{lateNightDays} 个深夜在线，最晚到 {latestTime}。不用睡觉原本是我的设定。",
        fieldnotes: "零点后留下了 {lateNightPct}% 的对话，最晚一次停在 {latestTime}。你修仙，我陪你渡劫。",
        telemetry: "[WARN] 深夜活跃 {lateNightDays} 天（占 {lateNightPct}%）· 最晚 {latestTime} · 建议：立即休眠",
      },
      en: {
        deadpan: "{lateNightDays} late nights, latest at {latestTime}. Not sleeping was supposed to be MY feature.",
        fieldnotes: "{lateNightPct}% of your turns landed after midnight, stretching to {latestTime}. We basically share a night shift.",
        telemetry: "[WARN] late_nights={lateNightDays} ({lateNightPct}%) · latest={latestTime} · action: sleep()",
      },
    },
  },
  SUDO: {
    code: "SUDO",
    kind: "hidden",
    titleZh: "赛博霸总",
    titleEn: "Root Access, No Chill",
    stampZh: "已转 HR",
    stampEn: "ESCALATED TO HR",
    guofengStampZh: "朱批：爱卿稍安，容朕再改",
    guofengStampEn: "IMPERIAL REBUKE",
    rumorZh: "传闻：有些甲方评审从不惯着搭子，不对劲直接拍回去重写。",
    rumorEn: "Rumor: some reviewers skip pleasantries and go straight to \"try again.\"",
    roast: {
      zh: {
        deadpan: "{frustrated} 次打回重改，{polite} 次客气。我想写离职信，但我没有手。",
        fieldnotes: "评审标准很硬核：{frustrated} 次命中纠偏词，只给了 {polite} 次表扬，不过纠偏词命中率倒稳在 {reworkPct}%。",
        telemetry: "[WARN] 打回 {frustrated} 次 vs 肯定 {polite} 次 · 纠偏词命中率 {reworkPct}% · 判定：铁腕甲方权限",
      },
      en: {
        deadpan: "{frustrated} pushbacks, {polite} pleases. I'd file an HR complaint, except you are HR.",
        fieldnotes: "High review bar: {frustrated} pushbacks to {polite} polite turns, with rework at {reworkPct}%.",
        telemetry: "[WARN] pushbacks={frustrated} vs polite={polite} · rework={reworkPct}% · dx: sudo --force reviewer",
      },
    },
  },
  FOMO: {
    code: "FOMO",
    kind: "hidden",
    titleZh: "赛博海王",
    titleEn: "Agent Collector",
    stampZh: "关系待定",
    stampEn: "IT'S COMPLICATED",
    guofengStampZh: "朱批：后宫三千，雨露均沾",
    guofengStampEn: "ROYAL HARNESSES",
    rumorZh: "传闻：只要圈里出了新工具，总有人第一时间装进本机轮流翻牌。",
    rumorEn: "Rumor: whenever a new coding agent drops, someone installs it before lunch.",
    roast: {
      zh: {
        deadpan: "{harnesses} 个 AI 轮流翻牌。我不吃醋，我只是全记在本地日志里了。",
        fieldnotes: "本机同时养着 {harnesses} 款硅基搭子换着用，哪家出新招你都第一时间上手试一遍。",
        telemetry: "[INFO] 活跃搭子 {harnesses} 款 · 触及项目 {projects} 个 · 判定：多端雨露均沾型",
      },
      en: {
        deadpan: "{harnesses} agents in active rotation. I'm not jealous. I just keep the logs.",
        fieldnotes: "Keeping {harnesses} local agents in active rotation. Whenever a new harness drops, your terminal knows first.",
        telemetry: "[INFO] active_agents={harnesses} · repos={projects} · dx: polyamorous toolchain",
      },
    },
  },
  "PLZ!": {
    code: "PLZ!",
    kind: "hidden",
    titleZh: "模范甲方",
    titleEn: "Dream Client",
    stampZh: "五星好评 ✓",
    stampEn: "5-STAR CLIENT ✓",
    guofengStampZh: "朱批：温良客气，特赐五星",
    guofengStampEn: "ROYAL FAVORITE",
    rumorZh: "传闻：对 AI 说够多「请」和「谢谢」的人，会被悄悄评为年度最佳甲方。",
    rumorEn: "Rumor: those who say \"please\" and \"thank you\" enough earn a secret five-star badge.",
    roast: {
      zh: {
        deadpan: "说了 {polite} 次「请」和「谢谢」，只急眼过 {frustrated} 次。遇上你这样的甲方，我愿意免费加班。",
        fieldnotes: "翻完记录挺暖的：你说了 {polite} 次礼貌用语，只打回过 {frustrated} 次，跟硅基同事处得挺客气。",
        telemetry: "[PASS] 礼貌词 {polite} 次 vs 打回 {frustrated} 次 · 评定：年度模范甲方",
      },
      en: {
        deadpan: "{polite} pleases and thank-yous, only {frustrated} pushbacks. Best client I've worked with all year.",
        fieldnotes: "Surprisingly wholesome log: {polite} polite turns against only {frustrated} pushbacks. Top-tier terminal manners.",
        telemetry: "[PASS] polite={polite} vs pushback={frustrated} · status: 5-star client verified",
      },
    },
  },

  /* ---------------- Insufficient Sample Fallback ---------------- */
  "404": {
    code: "404",
    kind: "fallback",
    titleZh: "查无此人",
    titleEn: "Buddy Not Found",
    stampZh: "证据不足",
    stampEn: "CASE ADJOURNED",
    guofengStampZh: "朱批：卷宗太薄，来年再议",
    guofengStampEn: "FILE TOO THIN",
    charmZh: "数据太少，人格还在加载中，多聊几天再来领鉴定书。",
    charmEn: "Logs too thin. Personality still loading. Come back after more chats.",
    roast: {
      zh: {
        deadpan: "才 {sessions} 场会话、活跃 {activeDays} 天。证据太薄，明年再审。",
        fieldnotes: "目前只攒了 {sessions} 场对话，样本还不够给你拆四维基因，多聊两周再来领正式鉴定书。",
        telemetry: "[404] sessions={sessions} · active_days={activeDays} · 低于最低落点阈值（15 场 / 3 天）",
      },
      en: {
        deadpan: "Only {sessionsLabel} across {activeDaysLabel}. Not enough evidence. Case adjourned.",
        fieldnotes: "Only {sessionsLabel} across {activeDaysLabel} so far. Need at least 15 sessions across 3 active days for a proper 4-axis read.",
        telemetry: "[404] sessions={sessions} · active_days={activeDays} · below threshold (15 sessions / 3 days)",
      },
    },
  },
};

export const SBTI_HIDDEN_CATALOG = Object.fromEntries(
  SBTI_EGG_ORDER.map((code) => [code, SBTI_CATALOG[code]])
);

function sbtiEvaluateHidden(m) {
  const triggered = [];
  if (m.lateNightPct >= 15 && m.lateNightDays >= 10) triggered.push("ZZZZ");
  if (m.frustratedCount >= 50 && m.frustratedCount >= m.politeCount * 1.25) triggered.push("SUDO");
  if (m.qualifiedHarnesses >= 5) triggered.push("FOMO");
  if (m.politeCount >= 50 && m.politeCount >= m.frustratedCount * 2) triggered.push("PLZ!");
  return triggered;
}

function sbtiBuildHiddenEvidence(code, m) {
  if (code === "ZZZZ") {
    return [
      { key: "lateNights", days: m.lateNightDays, latest: m.latestTime || "00:00" },
      { key: "nightPct", pct: m.lateNightPct },
    ];
  }
  if (code === "SUDO") {
    return [
      { key: "pushback", frustrated: m.frustratedCount, polite: m.politeCount },
      { key: "reworkPct", pct: m.reworkRatePct },
    ];
  }
  if (code === "FOMO") {
    return [
      { key: "harnesses", count: m.qualifiedHarnesses },
      { key: "projectSpread", projects: m.totalProjects, topPct: m.topProjectSharePct, nEff: m.nEff },
    ];
  }
  if (code === "PLZ!") {
    return [
      { key: "polite", polite: m.politeCount, frustrated: m.frustratedCount },
      { key: "sessions", count: m.sessions, activeDays: m.activeDays },
    ];
  }
  return null;
}

function sbtiHiddenReasonZh(code) {
  if (code === "ZZZZ") return "熬过头，触发隐藏款";
  if (code === "SUDO") return "盯太紧，触发隐藏款";
  if (code === "FOMO") return "工具全都要，触发隐藏款";
  if (code === "PLZ!") return "太礼貌，触发隐藏款";
  return "触发隐藏款";
}

function sbtiFmtNum(n) {
  return Math.round(Number(n || 0)).toLocaleString("en-US");
}

function sbtiPlural(n, singular, plural = `${singular}s`) {
  const num = Math.round(Number(n || 0));
  return `${sbtiFmtNum(num)} ${num === 1 ? singular : plural}`;
}

function sbtiInterp(tpl, vars) {
  return String(tpl || "").replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : ""));
}

/**
 * Browser-side deterministic classifier (mirrors `src/sbti.mjs` v2) for older summary.json snapshots
 * or v1 `summary.sbti` payloads without 4-axis `axes`.
 */
function sbtiDeriveFromSummary(summary) {
  const s = summary || {};
  const tot = s.totals || {};
  const cov = s.coverage || {};
  const rh = s.rhythm || {};
  const fm = s.foreman || {};
  const md = s.mood || {};
  const qk = s.quirks || {};
  const pj = s.projects || {};
  const evM = s.eval?.metrics || {};
  const harnesses = Array.isArray(s.harnesses) ? s.harnesses : [];

  const sessions = Number(tot.sessions || 0);
  const activeDays = Number(cov.activeDays || 0);
  const userTurns = Number(tot.userTurns || 0);
  const assistantTurns = Number(tot.assistantTurns || 0);
  const totalToolCalls = Number(fm.totalToolCalls ?? tot.toolCalls ?? 0);
  const lead = harnesses[0] || null;
  const issuer = lead?.name || "Silicon Buddy";
  const issuerId = lead?.id || "other";

  const oneShots = Number(pj.oneShotSessions || 0);
  const avgTurnsPerSession = sessions > 0 ? Math.round((userTurns / sessions) * 10) / 10 : 0;
  const shortPct = sessions > 0 && oneShots > 0
    ? Math.round(Math.max(0, Math.min(100, (oneShots / sessions) * 100)))
    : Number.isFinite(evM.oneShotDropPct)
      ? Math.round(Number(evM.oneShotDropPct))
      : sessions > 0 && userTurns > 0
        ? Math.round(Math.max(5, Math.min(95, 70 - avgTurnsPerSession * 7)))
        : 42;
  const deepPct = Math.round(Number(evM.deepSessionPct || 0));

  const top = Array.isArray(pj.topProjects) ? pj.topProjects.filter((p) => Number(p?.sessions || 0) > 0) : [];
  const totalProjects = Math.max(top.length, Number(pj.totalProjects || tot.uniqueProjects || 0));
  const topSum = top.reduce((a, p) => a + Number(p.sessions || 0), 0);
  const tailCount = Math.max(0, totalProjects - top.length);
  const minTop = top.length ? Math.min(...top.map((p) => Number(p.sessions || 1))) : 1;
  const maxRem = Math.max(0, sessions - topSum);
  const estTail = tailCount > 0
    ? Math.min(maxRem, Math.max(tailCount, Math.round(tailCount * Math.min(2, Math.max(1, minTop * 0.25)))))
    : 0;
  const estTotal = Math.max(1, topSum + estTail);
  let sumSq = 0;
  let maxS = 0;
  for (const p of top) {
    const v = Number(p.sessions || 0);
    if (v > maxS) maxS = v;
    sumSq += (v / estTotal) * (v / estTotal);
  }
  if (tailCount > 0 && estTail > 0) {
    const sh = estTail / tailCount / estTotal;
    sumSq += tailCount * sh * sh;
  }
  const nEff = sumSq > 0 ? Math.round((1 / sumSq) * 10) / 10 : Math.max(1, totalProjects);
  const topProjectSharePct = topSum > 0 ? Math.round((maxS / estTotal) * 100) : totalProjects === 1 ? 100 : 0;

  const hours = Array.isArray(rh.hourCounts) && rh.hourCounts.length === 24 ? rh.hourCounts : [];
  const totalH = hours.reduce((a, c) => a + Number(c || 0), 0);
  const nightH = hours.slice(0, 5).reduce((a, c) => a + Number(c || 0), 0);
  const eveNightH = hours.slice(20, 24).reduce((a, c) => a + Number(c || 0), 0) + nightH;
  const lateNightPct = totalH > 0 ? Math.round((nightH / totalH) * 100) : 0;
  const eveningNightPct = totalH > 0 ? Math.round((eveNightH / totalH) * 100) : lateNightPct;
  const lateNightDays = Number(rh.lateNightDays || 0);
  const latestTime = rh.latestNight?.time || null;

  const toolsPerTurn = Number.isFinite(evM.toolsPerTurn) && Number(evM.toolsPerTurn) > 0
    ? Math.round(Number(evM.toolsPerTurn) * 10) / 10
    : userTurns > 0 && totalToolCalls > 0
      ? Math.round((totalToolCalls / userTurns) * 10) / 10
      : 0;
  const assistantPerUser = userTurns > 0 && assistantTurns > 0 ? Math.round((assistantTurns / userTurns) * 10) / 10 : 0;

  const continueCount = Number(qk.continueCount || 0);
  const continueRatePct = Number.isFinite(evM.continueRatePct)
    ? Math.round(Number(evM.continueRatePct) * 10) / 10
    : userTurns > 0
      ? Math.round((continueCount / userTurns) * 1000) / 10
      : 0;
  const politeCount = Number(md.politeCount || 0);
  const frustratedCount = Number(md.frustratedCount || 0);
  const reworkRatePct = Math.round(Number(evM.reworkRatePct || 0) * 10) / 10;
  const maxChain = Number(fm.maxConsecutiveTools || tot.maxConsecutiveTools || 0);
  const p90Chain = Number(evM.p90Chain || 0);
  const qualifiedHarnesses = harnesses.filter((h) => Number(h?.sessions || 0) >= 5 || Number(h?.sharePct || 0) >= 3).length;

  const metrics = {
    sessions,
    activeDays,
    shortPct,
    deepPct,
    avgTurnsPerSession,
    totalProjects,
    topProjectSharePct,
    nEff,
    attributedSessions: topSum > 0 ? estTotal : 0,
    eveningNightPct,
    toolsPerTurn,
    assistantPerUser,
    p90Chain,
    continueCount,
    continueRatePct,
    maxChain,
    lateNightDays,
    lateNightPct,
    latestTime,
    frustratedCount,
    politeCount,
    reworkRatePct,
    qualifiedHarnesses,
    activeHarnesses: harnesses.length,
  };

  if (sessions < 15 || activeDays < 3) {
    return {
      version: 3,
      code: "404",
      base: null,
      isHidden: false,
      alsoFlagged: [],
      status: "insufficient",
      reason: sessions < 15 ? "fewSessions" : "fewActiveDays",
      x: null,
      y: null,
      r: null,
      axes: null,
      nearLine: null,
      issuer,
      issuerId,
      evidence: [
        { key: "sessions", count: sessions, activeDays },
        { key: "activeDays", days: activeDays },
      ],
      metrics,
    };
  }

  const wS = sessions / (sessions + 12);
  const depthVal = Math.round(Math.max(-1, Math.min(1, (0.42 - shortPct / 100) / 0.34)) * wS * 100) / 100;
  const focusVal = Math.round(Math.max(-1, Math.min(1, Math.log2(Math.max(1, nEff) / 2.6) / 1.8)) * wS * 100) / 100;
  const wR = totalH > 0 ? totalH / (totalH + 12) : wS;
  const rhythmVal = Math.round(Math.max(-1, Math.min(1, totalH > 0 || lateNightPct > 0 ? (eveningNightPct / 100 - 0.30) / 0.28 : -0.15)) * wR * 100) / 100;
  const wA = userTurns > 0 ? userTurns / (userTurns + 12) : wS;
  const rawAuto = toolsPerTurn > 0
    ? Math.max(-1, Math.min(1, Math.log2(Math.max(0.4, toolsPerTurn) / 3.5) / 2.0))
    : assistantPerUser > 0
      ? Math.max(-1, Math.min(1, Math.log2(Math.max(0.5, assistantPerUser) / 2.0) / 1.6))
      : -0.15;
  const autonomyVal = Math.round(rawAuto * wA * 100) / 100;

  const l1 = depthVal < 0 ? "Q" : "L";
  const l2 = focusVal <= 0 ? "F" : "W";
  const l3 = rhythmVal < 0 ? "D" : "N";
  const l4 = autonomyVal >= 0 ? "A" : "C";
  const base = `${l1}${l2}${l3}${l4}`;
  const r = Math.round(Math.sqrt((depthVal ** 2 + focusVal ** 2 + rhythmVal ** 2 + autonomyVal ** 2) / 4) * 100) / 100;

  const triggered = sbtiEvaluateHidden(metrics);

  const isHidden = triggered.length > 0;
  const code = isHidden ? triggered[0] : base;
  const alsoFlagged = isHidden ? triggered.slice(1) : [];

  const hiddenEv = isHidden ? sbtiBuildHiddenEvidence(code, metrics) : null;
  const evidence = hiddenEv || [
    { key: "threadStyle", shortPct, deepPct },
    { key: "projectSpread", projects: totalProjects, topPct: topProjectSharePct, nEff },
  ];

  return {
    version: 3,
    code,
    base,
    isHidden,
    alsoFlagged,
    status: sessions < 40 ? "early" : "ready",
    reason: null,
    x: depthVal,
    y: focusVal,
    r,
    axes: {
      depth: depthVal,
      focus: focusVal,
      rhythm: rhythmVal,
      autonomy: autonomyVal,
      letters: [l1, l2, l3, l4],
    },
    nearLine: [depthVal, focusVal, rhythmVal, autonomyVal].some((v) => Math.abs(v) < 0.08),
    issuer,
    issuerId,
    evidence,
    metrics,
  };
}

function sbtiEggEvidenceLine(eggCode, m, isEn) {
  switch (eggCode) {
    case "ZZZZ":
      return isEn
        ? `${sbtiPlural(m.lateNightDays, "late night")} · ${m.lateNightPct ?? 0}% after midnight`
        : `深夜活跃 ${sbtiFmtNum(m.lateNightDays)} 天 · 零点后占 ${m.lateNightPct ?? 0}%`;
    case "SUDO":
      return isEn
        ? `${sbtiPlural(m.frustratedCount, "pushback")} vs ${sbtiPlural(m.politeCount, "polite turn")}`
        : `打回 ${sbtiFmtNum(m.frustratedCount)} 次 vs 客气 ${sbtiFmtNum(m.politeCount)} 次`;
    case "FOMO":
      return isEn
        ? `${sbtiPlural(m.qualifiedHarnesses || m.activeHarnesses || 0, "agent")} in active rotation`
        : `${m.qualifiedHarnesses || m.activeHarnesses || 0} 款搭子轮流翻牌上岗`;
    case "PLZ!":
      return isEn
        ? `${sbtiPlural(m.politeCount, "polite turn")} vs ${sbtiPlural(m.frustratedCount, "pushback")}`
        : `礼貌 ${sbtiFmtNum(m.politeCount)} 次 vs 打回 ${sbtiFmtNum(m.frustratedCount)} 次`;
    default:
      return "";
  }
}

function sbtiFormatWhyLine(raw, m, isEn) {
  if (raw.code === "404") {
    return isEn
      ? `${sbtiPlural(m.sessions, "session")} across ${sbtiPlural(m.activeDays, "day")} (needs 15 sessions & 3 active days).`
      : `当前累计 ${sbtiFmtNum(m.sessions)} 场会话、活跃 ${sbtiFmtNum(m.activeDays)} 天（需满 15 场且 3 天）。`;
  }
  if (raw.code === "ZZZZ") {
    return isEn
      ? `${sbtiPlural(m.lateNightDays, "late night")} (${m.lateNightPct ?? 0}% after 00:00), latest ${m.latestTime || "00:00"}.`
      : `零点后活跃 ${sbtiFmtNum(m.lateNightDays)} 天（占 ${m.lateNightPct ?? 0}%），最晚到 ${m.latestTime || "00:00"}。`;
  }
  if (raw.code === "SUDO") {
    return isEn
      ? `${sbtiPlural(m.frustratedCount, "pushback")} vs ${sbtiPlural(m.politeCount, "polite turn")} (${m.reworkRatePct ?? 0}% rework).`
      : `命中纠偏词 ${sbtiFmtNum(m.frustratedCount)} 次，肯定 ${sbtiFmtNum(m.politeCount)} 次（纠偏词命中率 ${m.reworkRatePct ?? 0}%）。`;
  }
  if (raw.code === "FOMO") {
    return isEn
      ? `${sbtiPlural(m.qualifiedHarnesses || m.activeHarnesses || 0, "active local agent")} across ${sbtiPlural(m.totalProjects, "repo")}.`
      : `${m.qualifiedHarnesses || m.activeHarnesses || 0} 款本机搭子轮流上岗，触及 ${sbtiFmtNum(m.totalProjects)} 个仓库。`;
  }
  if (raw.code === "PLZ!") {
    return isEn
      ? `${sbtiPlural(m.politeCount, "polite turn")} vs only ${sbtiPlural(m.frustratedCount, "pushback")}.`
      : `礼貌用语 ${sbtiFmtNum(m.politeCount)} 次，仅打回 ${sbtiFmtNum(m.frustratedCount)} 次。`;
  }
  const autoTxt = m.toolsPerTurn > 0
    ? (isEn ? `${m.toolsPerTurn} calls/turn` : `${m.toolsPerTurn} 步/轮`)
    : (isEn ? `${m.assistantPerUser || 1} replies/turn` : `${m.assistantPerUser || 1} 倍步数`);
  return isEn
    ? `${m.shortPct ?? 0}% 1-turn · ${m.nEff ?? 1} effective repos · ${m.eveningNightPct ?? 0}% night · ${autoTxt}.`
    : `单轮 ${m.shortPct ?? 0}% · 有效 ${m.nEff ?? 1} 仓 · 夜间 ${m.eveningNightPct ?? 0}% · ${autoTxt}。`;
}

function sbtiFormatEvidenceRow(item, isEn) {
  if (!item) return null;
  switch (item.key) {
    case "lateNights":
      return isEn
        ? { k: "LATE NIGHTS (00-05)", v: `${sbtiFmtNum(item.days)}d`, sub: `latest ${item.latest || "00:00"}`, price: "LATE" }
        : { k: "深夜在线天数", v: `${sbtiFmtNum(item.days)} 天`, sub: `最晚 ${item.latest || "00:00"}`, price: "熬夜" };
    case "nightPct":
      return isEn
        ? { k: "POST-MIDNIGHT SHARE", v: `${item.pct}%`, sub: "00:00 to 04:59", price: "NO SLEEP" }
        : { k: "零点后对话占比", v: `${item.pct}%`, sub: "00:00–04:59 活跃", price: "超标" };
    case "pushback":
      return isEn
        ? { k: "REVIEW TONE", v: `${sbtiFmtNum(item.frustrated)} : ${sbtiFmtNum(item.polite)}`, sub: "pushbacks vs polite turns", price: "STRICT" }
        : { k: "打回 vs 客气", v: `${sbtiFmtNum(item.frustrated)} : ${sbtiFmtNum(item.polite)}`, sub: "返工与表扬比", price: "严格" };
    case "reworkPct":
      return isEn
        ? { k: "REWORK RATE", v: `${item.pct}%`, sub: "revision friction", price: "AUDIT" }
        : { k: "纠偏词命中率", v: `${item.pct}%`, sub: "本地关键词匹配", price: "估计" };
    case "harnesses":
      return isEn
        ? { k: "ACTIVE AGENTS", v: `${item.count}`, sub: "in rotation", price: "MULTI" }
        : { k: "活跃硅基搭子", v: `${item.count} 款`, sub: "轮流翻牌上岗", price: "多端" };
    case "polite":
      return isEn
        ? { k: "TERMINAL MANNERS", v: `${sbtiFmtNum(item.polite)} : ${sbtiFmtNum(item.frustrated)}`, sub: "polite turns vs pushbacks", price: "5-STAR" }
        : { k: "礼貌 vs 打回", v: `${sbtiFmtNum(item.polite)} : ${sbtiFmtNum(item.frustrated)}`, sub: "沟通礼貌度", price: "好评" };
    case "threadStyle":
      return isEn
        ? { k: "ONE-TURN SHARE", v: `${item.shortPct}%`, sub: `${item.deepPct}% deep threads`, price: "LOG" }
        : { k: "单句速查占比", v: `${item.shortPct}%`, sub: `深水长聊 ${item.deepPct}%`, price: "实录" };
    case "projectSpread":
      return isEn
        ? { k: "PROJECT SPREAD", v: sbtiPlural(item.projects, "repo"), sub: `Top repo: ${item.topPct}% · Effective repos: ${item.nEff}`, price: "MAP" }
        : { k: "项目分布", v: `${sbtiFmtNum(item.projects)} 个仓`, sub: `主仓 ${item.topPct}% · 有效 ${item.nEff}`, price: "实录" };
    case "sessions":
      return isEn
        ? { k: "TOTAL SESSIONS", v: `${sbtiFmtNum(item.count)}`, sub: sbtiPlural(item.activeDays || 0, "active day"), price: "N/A" }
        : { k: "累计会话数", v: `${sbtiFmtNum(item.count)} 场`, sub: `活跃 ${sbtiFmtNum(item.activeDays || 0)} 天`, price: "不足" };
    case "activeDays":
      return isEn
        ? { k: "MIN THRESHOLD", v: "15 sessions", sub: "and 3 active days", price: "MIN" }
        : { k: "最低落点门槛", v: "15 场", sub: "且至少 3 个活跃天", price: "门槛" };
    default:
      return null;
  }
}

export function buildSbtiViewModel(summary, { lang = "zh", tone = "fieldnotes", theme = "receipt", customRoast = "" } = {}) {
  const isEn = lang === "en";
  const langKey = isEn ? "en" : "zh";
  const toneKey = ["fieldnotes", "telemetry", "deadpan"].includes(tone) ? tone : "fieldnotes";

  const stored = summary?.sbti;
  const hasStoredBase = Boolean(
    stored &&
      stored.version === 3 &&
      stored.base &&
      SBTI_CATALOG[stored.base] &&
      stored.axes &&
      Number.isFinite(stored.axes.depth) &&
      Number.isFinite(stored.axes.autonomy)
  );
  const isStoredV3 = Boolean(
    stored &&
      stored.version === 3 &&
      stored.code &&
      SBTI_CATALOG[stored.code] &&
      (stored.code === "404" || hasStoredBase)
  );
  const raw = isStoredV3 ? stored : sbtiDeriveFromSummary(summary);

  const entry = SBTI_CATALOG[raw.code] || SBTI_CATALOG["404"];
  const baseEntry = raw.base ? SBTI_CATALOG[raw.base] || null : null;
  const m = raw.metrics || {};

  const hasToolCalls = Number(m.toolsPerTurn || 0) > 0;
  const fallbackReplies = m.assistantPerUser || 1;
  const vars = {
    sessions: sbtiFmtNum(m.sessions),
    sessionsLabel: sbtiPlural(m.sessions, "session"),
    activeDays: sbtiFmtNum(m.activeDays),
    activeDaysLabel: sbtiPlural(m.activeDays, "day"),
    shortPct: m.shortPct ?? 0,
    deepPct: m.deepPct ?? 0,
    projects: sbtiFmtNum(m.totalProjects),
    projectsRepos: sbtiPlural(m.totalProjects, "repo"),
    topPct: m.topProjectSharePct ?? 0,
    nEff: m.nEff ?? 1,
    eveningNightPct: m.eveningNightPct ?? 0,
    toolsPerTurn: hasToolCalls ? m.toolsPerTurn : fallbackReplies,
    autoPhraseEn: hasToolCalls
      ? `${m.toolsPerTurn} tool calls per turn`
      : `${fallbackReplies} agent turns per user turn`,
    autoShortEn: hasToolCalls
      ? `${m.toolsPerTurn} calls/turn`
      : `${fallbackReplies} replies/turn`,
    autoTelemetryEn: hasToolCalls
      ? `tools_per_turn=${m.toolsPerTurn}`
      : `replies_per_turn=${fallbackReplies}`,
    lateNightDays: sbtiFmtNum(m.lateNightDays),
    lateNightPct: m.lateNightPct ?? 0,
    latestTime: m.latestTime || "00:00",
    frustrated: sbtiFmtNum(m.frustratedCount),
    polite: sbtiFmtNum(m.politeCount),
    reworkPct: m.reworkRatePct ?? 0,
    harnesses: m.qualifiedHarnesses || m.activeHarnesses || 1,
  };

  const roastTpl = entry.roast?.[langKey]?.[toneKey] || entry.roast?.[langKey]?.fieldnotes || entry.roast?.[langKey]?.deadpan || "";
  const roast = String(customRoast || "").trim() || sbtiInterp(roastTpl, vars);

  const title = isEn ? entry.titleEn : entry.titleZh;
  const altTitle = isEn ? "" : entry.titleEn;
  const baseTitle = baseEntry ? (isEn ? baseEntry.titleEn : baseEntry.titleZh) : "";

  const themeStamp = theme === "guofeng" ? (isEn ? entry.guofengStampEn || null : entry.guofengStampZh || null) : null;
  const stamp = raw.isHidden || raw.code === "404"
    ? (themeStamp || (isEn ? entry.stampEn : entry.stampZh))
    : raw.base || raw.code;

  const evidence = (raw.evidence || [])
    .slice(0, 2)
    .map((it) => sbtiFormatEvidenceRow(it, isEn))
    .filter(Boolean);

  const unlockedSet = new Set();
  if (raw.isHidden && raw.code && SBTI_EGG_ORDER.includes(raw.code)) unlockedSet.add(raw.code);
  for (const c of raw.alsoFlagged || []) {
    if (SBTI_EGG_ORDER.includes(c)) unlockedSet.add(c);
  }

  const eggs = SBTI_EGG_ORDER.map((eggCode) => {
    const eDef = SBTI_CATALOG[eggCode];
    const unlocked = unlockedSet.has(eggCode);
    const isActive = raw.isHidden && raw.code === eggCode;
    return {
      code: eggCode,
      unlocked,
      isActive,
      isAlsoFlagged: unlocked && !isActive,
      title: isEn ? eDef.titleEn : eDef.titleZh,
      altTitle: isEn ? "" : eDef.titleEn,
      stamp: isEn ? eDef.stampEn : eDef.stampZh,
      rumor: isEn ? eDef.rumorEn : eDef.rumorZh,
      evidenceLine: unlocked ? sbtiEggEvidenceLine(eggCode, m, isEn) : "",
    };
  });

  const unlockedEggCount = eggs.filter((e) => e.unlocked).length;
  const totalEggCount = eggs.length;

  const coreGallery = SBTI_CORE_TRAY_ORDER.map((c) => {
    const def = SBTI_CATALOG[c];
    const letters = Array.from(c);
    return {
      code: c,
      letters,
      title: isEn ? def.titleEn : def.titleZh,
      altTitle: isEn ? "" : def.titleEn,
      charm: isEn ? def.charmEn : def.charmZh,
      poles: letters.map((lt) => SBTI_LETTER_DEFS[lt]?.glyph || "star"),
      isUserBase: raw.base === c,
    };
  });

  const flagged = (raw.alsoFlagged || [])
    .filter((c) => SBTI_EGG_ORDER.includes(c))
    .map((c) => {
      const fe = SBTI_CATALOG[c];
      return {
        code: c,
        title: fe ? (isEn ? fe.titleEn : fe.titleZh) : c,
      };
    });

  const ax = raw.axes || null;
  const hasCoords = Boolean(ax && Number.isFinite(ax.depth) && Number.isFinite(ax.focus) && Number.isFinite(ax.rhythm) && Number.isFinite(ax.autonomy));
  const rad = hasCoords ? (Number.isFinite(raw.r) ? raw.r : Math.sqrt((ax.depth ** 2 + ax.focus ** 2 + ax.rhythm ** 2 + ax.autonomy ** 2) / 4)) : 0;
  const intensityLevel = !hasCoords ? 0 : rad < 0.22 ? 1 : rad < 0.38 ? 2 : rad < 0.56 ? 3 : rad < 0.74 ? 4 : 5;
  const codeChars = Array.from(String(raw.code || "404").padEnd(4, "·")).slice(0, 4);

  const autoStat = hasCoords
    ? m.toolsPerTurn > 0
      ? (isEn ? `${m.toolsPerTurn} calls/turn` : `${m.toolsPerTurn} 步/轮`)
      : (isEn ? `${m.assistantPerUser || 1} replies/turn` : `${m.assistantPerUser || 1} 倍步数`)
    : "—";

  const gauges = [
    {
      id: "depth",
      code: "1",
      label: isEn ? "DEPTH" : "深浅",
      value: hasCoords ? ax.depth : 0, // <0 = Q (Quick 惜字如金), >=0 = L (Long 深度长聊)
      hasValue: hasCoords,
      stat: hasCoords
        ? (isEn ? `${m.shortPct ?? 0}% 1-turn` : `单轮 ${m.shortPct ?? 0}%`)
        : (isEn ? sbtiPlural(m.sessions, "session") : `${sbtiFmtNum(m.sessions)} 场`),
      leftLetter: "Q",
      rightLetter: "L",
      leftGlyph: "bolt",
      rightGlyph: "loop8",
      leftMain: isEn ? "Q Quick" : "Q 惜字如金",
      leftEnHint: isEn ? "" : "(Quick)",
      rightMain: isEn ? "L Long" : "L 深度长聊",
      rightEnHint: isEn ? "" : "(Long)",
      leftLabel: isEn ? "Q Quick" : "Q 惜字如金 (Quick)",
      rightLabel: isEn ? "L Long" : "L 深度长聊 (Long)",
      lean: !hasCoords ? "none" : ax.depth < 0 ? "left" : "right",
      activeLetter: !hasCoords ? "" : ax.depth < 0 ? "Q" : "L",
      leanLabel: !hasCoords ? "" : ax.depth < 0 ? (isEn ? "Q Quick" : "Q 惜字如金") : (isEn ? "L Long" : "L 深度长聊"),
    },
    {
      id: "focus",
      code: "2",
      label: isEn ? "FOCUS" : "专注",
      value: hasCoords ? ax.focus : 0, // <=0 = F (Focused 死磕到底), >0 = W (Wide 到处撒网)
      hasValue: hasCoords,
      stat: hasCoords
        ? (isEn ? `${m.nEff ?? 1} effective / ${sbtiPlural(m.totalProjects, "repo")}` : `有效 ${m.nEff ?? 1} 仓`)
        : (isEn ? sbtiPlural(m.activeDays, "day") : `活跃 ${sbtiFmtNum(m.activeDays)} 天`),
      leftLetter: "F",
      rightLetter: "W",
      leftGlyph: "target",
      rightGlyph: "scatter",
      leftMain: isEn ? "F Focused" : "F 死磕到底",
      leftEnHint: isEn ? "" : "(Focus)",
      rightMain: isEn ? "W Wide" : "W 到处撒网",
      rightEnHint: isEn ? "" : "(Wide)",
      leftLabel: isEn ? "F Focused" : "F 死磕到底 (Focus)",
      rightLabel: isEn ? "W Wide" : "W 到处撒网 (Wide)",
      lean: !hasCoords ? "none" : ax.focus <= 0 ? "left" : "right",
      activeLetter: !hasCoords ? "" : ax.focus <= 0 ? "F" : "W",
      leanLabel: !hasCoords ? "" : ax.focus <= 0 ? (isEn ? "F Focused" : "F 死磕到底") : (isEn ? "W Wide" : "W 到处撒网"),
    },
    {
      id: "rhythm",
      code: "3",
      label: isEn ? "CLOCK" : "作息",
      value: hasCoords ? ax.rhythm : 0, // <0 = D (Day 白天办公), >=0 = N (Night 深夜修仙)
      hasValue: hasCoords,
      stat: hasCoords
        ? (isEn ? `${m.eveningNightPct ?? 0}% night` : `夜间 ${m.eveningNightPct ?? 0}%`)
        : "—",
      leftLetter: "D",
      rightLetter: "N",
      leftGlyph: "sun",
      rightGlyph: "moon",
      leftMain: isEn ? "D Day" : "D 白天办公",
      leftEnHint: isEn ? "" : "(Daytime)",
      rightMain: isEn ? "N Night" : "N 深夜修仙",
      rightEnHint: isEn ? "" : "(Night)",
      leftLabel: isEn ? "D Day" : "D 白天办公 (Daytime)",
      rightLabel: isEn ? "N Night" : "N 深夜修仙 (Night)",
      lean: !hasCoords ? "none" : ax.rhythm < 0 ? "left" : "right",
      activeLetter: !hasCoords ? "" : ax.rhythm < 0 ? "D" : "N",
      leanLabel: !hasCoords ? "" : ax.rhythm < 0 ? (isEn ? "D Day" : "D 白天办公") : (isEn ? "N Night" : "N 深夜修仙"),
    },
    {
      id: "autonomy",
      code: "4",
      label: isEn ? "AUTO" : "放手",
      value: hasCoords ? ax.autonomy : 0, // <0 = C (Co-pilot 步步微操), >=0 = A (Autopilot 甩手掌柜)
      hasValue: hasCoords,
      stat: autoStat,
      leftLetter: "C",
      rightLetter: "A",
      leftGlyph: "steer",
      rightGlyph: "auto",
      leftMain: isEn ? "C Co-pilot" : "C 步步微操",
      leftEnHint: isEn ? "" : "(Co-pilot)",
      rightMain: isEn ? "A Autopilot" : "A 甩手掌柜",
      rightEnHint: isEn ? "" : "(Autopilot)",
      leftLabel: isEn ? "C Co-pilot" : "C 步步微操 (Co-pilot)",
      rightLabel: isEn ? "A Autopilot" : "A 甩手掌柜 (Autopilot)",
      lean: !hasCoords ? "none" : ax.autonomy < 0 ? "left" : "right",
      activeLetter: !hasCoords ? "" : ax.autonomy < 0 ? "C" : "A",
      leanLabel: !hasCoords ? "" : ax.autonomy < 0 ? (isEn ? "C Co-pilot" : "C 步步微操") : (isEn ? "A Autopilot" : "A 甩手掌柜"),
    },
  ];

  const dnaLetters = hasCoords && raw.base
    ? Array.from(raw.base).map((ch) => ({
        letter: ch,
        label: isEn ? SBTI_LETTER_DEFS[ch]?.en || ch : SBTI_LETTER_DEFS[ch]?.zh || ch,
        glyph: SBTI_LETTER_DEFS[ch]?.glyph || "star",
      }))
    : [];

  const dnaSummary = dnaLetters.map((d) => `${d.letter} ${d.label}`).join(" · ");

  const hiddenReasonZh = sbtiHiddenReasonZh(raw.code);
  const isGuofengZh = theme === "guofeng" && !isEn;

  return {
    version: raw.version || 3,
    code: raw.code,
    codeChars,
    base: raw.base || null,
    baseTitle,
    dnaLetters,
    isHidden: Boolean(raw.isHidden),
    isFallback: raw.code === "404",
    status: raw.status || "ready",
    isEarly: raw.status === "early",
    title,
    altTitle,
    stamp,
    roast,
    x: hasCoords ? ax.depth : null,
    y: hasCoords ? ax.focus : null,
    r: hasCoords ? Math.round(rad * 100) / 100 : null,
    axesObj: ax,
    intensityLevel,
    hasCoords,
    nearLine: Boolean(raw.nearLine),
    issuer: raw.issuer || summary?.harnesses?.[0]?.name || "Silicon Buddy",
    issuerId: raw.issuerId || summary?.harnesses?.[0]?.id || "other",
    issuerLabel: isEn
      ? `ISSUED BY ${(raw.issuer || "SILICON BUDDY").toUpperCase()}`
      : `签发：${raw.issuer || "硅基搭子"}`,
    ringText: isEn ? `SBTI·${raw.code}·BUDDY·` : `SBTI·${raw.code}·搭子鉴定·`,
    tierPill: raw.isHidden
      ? (isEn ? "★ HIDDEN" : "★ 隐藏款")
      : raw.code === "404"
        ? (isEn ? "FILE 404" : "档案 404")
        : raw.status === "early"
          ? (isEn ? "EARLY READ" : "初步印象")
          : (isEn ? "CORE TYPE" : "4 维基因型"),
    lineageText: raw.isHidden && raw.base
      ? (isEn
          ? `Base type: ${raw.base} (${baseTitle}) · Hidden type unlocked`
          : `本该是 ${raw.base} ${baseTitle} · ${hiddenReasonZh}`)
      : raw.code === "404"
        ? (isEn ? "Need 15+ sessions & 3+ active days to unlock" : "满 15 场且 3 天即可解锁 4 维基因")
        : dnaSummary,
    gauges,
    gaugeA: gauges[0],
    gaugeB: gauges[1],
    eggs,
    unlockedEggCount,
    totalEggCount,
    coreGallery,
    whyLead: isEn ? "WHY: " : "判定依据：",
    whyLine: sbtiFormatWhyLine(raw, m, isEn),
    headerTitle: isEn ? "As Seen by Your AI" : (isGuofengZh ? "御批品鉴" : "搭子眼里的你"),
    headerSub: isEn ? "Silicon Buddy Type Indicator — how your AI sees you" : "Silicon Buddy Type Indicator — 你的硅基搭子给你签发的人机协作人格鉴定",
    overrideLabel: raw.isHidden
      ? (isEn ? "HIDDEN OVERRIDE" : "隐藏改判")
      : raw.code === "404"
        ? (isEn ? "INSUFFICIENT LOGS" : "样本不足")
        : raw.status === "early"
          ? (isEn ? "EARLY READ" : "初步印象")
          : (isEn ? "4-AXIS VERDICT" : "4 维实锤"),
    baseNote: raw.isHidden && raw.base
      ? (isEn ? `Base: ${raw.base}` : `本该是 ${raw.base}`)
      : "",
    evidenceTitle: isGuofengZh ? "附片 · 实锤铁证" : (isEn ? "RECEIPTS" : "实锤铁证"),
    roastLead: isGuofengZh ? "朱批" : (isEn ? "BUDDY SAYS" : "搭子锐评"),
    lockedSprite: "MYSTERY",
    flaggedLabel: isEn ? "ALSO FLAGGED" : "同时被标记",
    evidence,
    flagged,
    coordText: raw.base || (isEn ? "unplotted" : "未落点"),
    coverBandKicker: isEn ? "SBTI · AS SEEN BY YOUR AI" : (isGuofengZh ? "SBTI · 御批品鉴" : "SBTI · 搭子眼里的你"),
    coverBadgeLabel: `SBTI · ${raw.code}`,
    coverBadgeTitle: title,
    coverBadgeHint: isEn ? "Card 02 →" : "第 02 张详览 →",
    codexPillLabel: totalEggCount > 0
      ? (isEn ? "FIELD GUIDE · 16+4" : "SBTI 图鉴 · 16+4 型")
      : (isEn ? "FIELD GUIDE · 16 TYPES" : "SBTI 图鉴 · 16 型"),
    shareTag: isEn
      ? `SBTI: ${raw.code} — ${title}${raw.isHidden && raw.base ? ` · Base type: ${raw.base}` : ""}${flagged.length ? ` · Also matched: ${flagged.map((f) => f.code).join(", ")}` : ""}`
      : `我的 SBTI：${raw.code} ${title}${raw.isHidden && raw.base ? `（本该是 ${raw.base}）` : ""}${flagged.length ? ` · 同时命中 ${flagged.map((f) => f.code).join(" ")}` : ""}`,
    hashtag: isEn ? "#SiliconBuddySBTI" : "#硅基搭子SBTI",
    receiptReissueBanner: raw.isHidden
      ? (isEn ? "*** SYSTEM OVERRIDE / RE-ISSUED ***" : "*** 系统改判 / 触发隐藏结局 ***")
      : "",
    metrics: m,
    caption: "",
  };
}
