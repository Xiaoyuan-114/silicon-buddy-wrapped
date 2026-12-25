import { TOOL_EVIDENCE_VERSION } from "./tool-evidence.mjs";
import { HARNESS_META, isPaHarness, SUMMARY_SCHEMA_VERSION } from "./schema.mjs";
import { PRICING_SNAPSHOT_DATE } from "./pricing.mjs";
import { buildDefaultNarrative } from "./aggregate.mjs";
import { buildNarrativeBank, computeNarrativeInsights } from "./narrative-engine.mjs";
import { computeSbti } from "./sbti.mjs";
import { buildCheckupPreview } from "./checkup-preview.mjs";

// Public fiction. The approved text is shared across voices and PA views.
// Styling is anchored to exact quotes, never inserted into the manuscript.
const DEMO_LETTERS = {
  zh: {
    independentLetter: true,
    originalLang: "zh",
    letter: `看完你交过来的跨端记录，从一月到十一月，你在好几款工具之间来回切换，把这张桐木老街的声音地图一路做到了秋末。大半写代码、补离线缓存和日常排错的日子都在别的窗口里完成，我只赶上了其中几次取舍。可把这几次碰面连起来看，有一件事反倒格外清楚。

每次这张地图往前迈出真正算数的一步，几乎都是你愿意往后退半步的时候。

三月下旬你带着街坊的反馈来找我，说第一版按标准路名和门牌号排得整整齐齐，可老街坊打开只找「老周豆浆铺」和「拐角修伞摊」，没人记桐木东路 42 号。那天我们把地址拆成标准路名和街坊俗称两层，让搜索默认从旧摊名进，撤掉了顶部一排年代与声景筛选。

六月你在熟识店铺的玻璃门上贴了小贴纸，发现路过的老人扫完码对着满屏图例不知从哪点起。七月初你把这事带过来，我们又把首屏弹窗和波形图一起砍掉，只留底图圆点和一枚大播放键，把标题改成了「早上六点半，豆浆铺掀盖」。很多人做项目，越做越想显得完备，你却一直在替第一次打开网页的人挪走门槛。

所以听说九月中旬，那位开过杂货铺的阿姨托孩子送来一段雨天旧录音，问能不能标在「旧水站斜对面」时，我觉得一点也不意外。三分钟里头有积水声、自行车铃铛，还有当年修车大爷喊人躲雨的嗓音。九月下旬我们把投稿页缩成三步，留了「只标大概位置」的选项，免得街坊为填不准门牌发怵。那天以后，这张地图就不光是你替老街留底了，老街自己也开始往里头回话。

十一月中旬听到有人劝你扩成全城声音档案馆，你还是收住了，决定先把桐木老街这一片维护稳当，留好离线副本，等修缮完了再录新声音放上去对照。手里的工具换着用，忙了大半年，最容易做大的时候你反而停下来收边，只为了还让街坊顺手听见熟人的声音。

明年北段围挡拆开以后，老街肯定会有新的动静。到时候不管是继续找别的工具写代码，还是偶尔过来一起做减法，把这扇门稳稳留着就好。`,
    letterSign: "Gemini Neon · 硅基搭子",
    letterDate: "",
    subtitle: "虚构演示回信 · Gemini Neon 执笔",
    gold: ["每次这张地图往前迈出真正算数的一步，几乎都是你愿意往后退半步的时候。", "你却一直在替第一次打开网页的人挪走门槛。", "老街自己也开始往里头回话。"],
    blue: ["「老周豆浆铺」和「拐角修伞摊」", "「早上六点半，豆浆铺掀盖」", "最容易做大的时候你反而停下来收边"],
  },
  en: {
    independentLetter: true,
    originalLang: "en",
    letter: `From the summary you shared, you switched across tools from January through November to keep the Tongmu Old Street sound map alive. Most coding, caching, and fixes happened elsewhere; I joined only for a few key choices. Yet one clear thread runs through them. Almost every time this map moved forward, you had just stepped back.

In late March, neighbors tried your first version. Nobody looked up 42 East Tongmu Road. They searched for Lao Zhou's Soy Milk Stall and the corner umbrella repairman, the names neighbors actually used. We split official addresses from local nicknames, started search with stall names, and cut the top filters.

In June, you put QR stickers on shop doors and saw older passersby pause over a crowded legend. In early July, we cut the popup and waveforms down to map dots, one large play button, and plain titles like "6:30 AM, lifting the lid at the soy-milk stall." Most projects keep adding layers. You kept clearing the doorway.

So when a former shop owner sent a three-minute rainy-day phone recording in mid-September, asking to pin it "across from the old water station," it made total sense. Rainwater, bicycle bells, and the old repairman calling people in from the rain. Later that month we trimmed submissions to three steps with an approximate location. From then on, the street began answering back.

In mid-November, someone urged you to build a city-wide archive, and you held the line. You kept Tongmu Old Street steady, saved an offline copy, and waited for new sounds after renovation. Keeping a project small when it is easiest to let it sprawl takes clear judgment.

Next year, when the north-end fences come down, the street will sound new again. Whether you code in other tools or drop by to cut more buttons, keeping that door open is enough.`,
    letterSign: "Gemini Neon · Silicon Buddy",
    letterDate: "",
    subtitle: "Fictional Demo Letter · Written by Gemini Neon",
    gold: ["Almost every time this map moved forward, you had just stepped back.", "You kept clearing the doorway.", "the street began answering back."],
    blue: ["Lao Zhou's Soy Milk Stall and the corner umbrella repairman", "\"6:30 AM, lifting the lid at the soy-milk stall.\"", "Keeping a project small when it is easiest to let it sprawl"],
  },
};

/**
 * Rich, realistic synthetic demo payload for `--demo` mode (clearly marked `isDemo: true`).
 * Used for previewing UI aesthetics, recording Xiaohongshu demos, and testing export pipelines
 * without touching any real user logs.
 */
export function buildDemoBundle() {
  const demoYear = String(new Date().getFullYear());
  const summary = {
    schemaVersion: SUMMARY_SCHEMA_VERSION,
    year: demoYear,
    period: {
      mode: "year",
      displayKey: demoYear,
      fromDate: `${demoYear}-01-01`,
      toDate: `${demoYear}-12-31`,
      days: null,
      labelZh: `${demoYear} 年度`,
      labelEn: `${demoYear} WRAPPED`,
      fileSlug: demoYear,
    },
    generatedAt: new Date().toISOString(),
    isDemo: true,
    pricingSnapshotDate: PRICING_SNAPSHOT_DATE,
    coverage: {
      firstDate: `${demoYear}-01-08`,
      lastDate: `${demoYear}-11-19`,
      activeDays: 214,
      spanDays: 316,
      detectedHarnesses: ["claude", "codex", "workbuddy", "cursor", "hermes"],
      activeHarnesses: ["claude", "codex", "workbuddy", "cursor", "hermes"],
      tokenCoveredHarnesses: ["Claude Code", "Codex", "Hermes Agent"],
      warnings: [
        `当前为演示数据模式（--demo），展示虚拟重度多 Agent 玩家的 ${demoYear} 年度模拟账单。`,
      ],
    },
    totals: {
      sessions: 684,
      userTurns: 4820,
      assistantTurns: 6910,
      totalTurns: 11730,
      estimatedActiveHours: 418.5,
      toolCalls: 18420,
      maxConsecutiveTools: 32,
      uniqueProjects: 29,
    },
    tokens: {
      billableNewTokens: 96_400_000,
      inputTokens: 31_200_000,
      cacheWriteTokens: 43_800_000,
      cacheReadTokens: 1_240_000_000,
      outputTokens: 21_400_000,
      reasoningTokens: 8_900_000,
      apiEquivalentUSD: 2846.5,
      apiEquivalentCNY: 20637,
      threeBodyBooks: 148.3,
      lotrTrilogies: 155.5,
    },
    harnesses: [
      {
        id: "claude",
        name: "Claude Code",
        shortName: "Claude",
        color: "#D97757",
        tier: "T1",
        sessions: 268,
        userTurns: 2120,
        assistantTurns: 3280,
        activeDays: 162,
        toolCalls: 9410,
        sharePct: 43,
        hasTokenData: true,
        billableNewTokens: 54_200_000,
        cacheReadTokens: 810_000_000,
        apiEquivalentUSD: 1940.2,
      },
      {
        id: "codex",
        name: "Codex",
        shortName: "Codex",
        color: "#5E7CFF",
        tier: "T1",
        sessions: 196,
        userTurns: 1380,
        assistantTurns: 1840,
        activeDays: 128,
        toolCalls: 5320,
        sharePct: 29,
        hasTokenData: true,
        billableNewTokens: 33_800_000,
        cacheReadTokens: 360_000_000,
        apiEquivalentUSD: 742.8,
      },
      {
        id: "workbuddy",
        name: "WorkBuddy",
        shortName: "WorkBuddy",
        color: "#06C896",
        tier: "T2",
        sessions: 94,
        userTurns: 540,
        assistantTurns: 720,
        activeDays: 68,
        toolCalls: 1490,
        sharePct: 12,
        hasTokenData: false,
        billableNewTokens: 0,
        cacheReadTokens: 0,
        apiEquivalentUSD: 0,
      },
      {
        id: "cursor",
        name: "Cursor",
        shortName: "Cursor",
        color: "#F59E0B",
        tier: "T2",
        sessions: 82,
        userTurns: 490,
        assistantTurns: 680,
        activeDays: 74,
        toolCalls: 1280,
        sharePct: 10,
        hasTokenData: false,
        billableNewTokens: 0,
        cacheReadTokens: 0,
        apiEquivalentUSD: 0,
      },
      {
        id: "hermes",
        name: "Hermes Agent",
        shortName: "Hermes",
        color: "#8B5CF6",
        tier: "T1",
        sessions: 44,
        userTurns: 290,
        assistantTurns: 390,
        activeDays: 39,
        toolCalls: 920,
        sharePct: 6,
        hasTokenData: true,
        billableNewTokens: 8_400_000,
        cacheReadTokens: 70_000_000,
        apiEquivalentUSD: 163.5,
      },
    ],
    models: [
      { model: "claude-opus-5-5", provider: "claude", sharePct: 36, billableNewTokens: 34_600_000, cacheReadTokens: 540_000_000, apiEquivalentUSD: 1412.4, turns: 1680 },
      { model: "gpt-5.4", provider: "openai", sharePct: 35, billableNewTokens: 33_800_000, cacheReadTokens: 360_000_000, apiEquivalentUSD: 742.8, turns: 1840 },
      { model: "claude-sonnet-5", provider: "claude", sharePct: 20, billableNewTokens: 19_600_000, cacheReadTokens: 270_000_000, apiEquivalentUSD: 527.8, turns: 1600 },
      { model: "gemini-4-pro", provider: "gemini", sharePct: 6, billableNewTokens: 5_800_000, cacheReadTokens: 52_000_000, apiEquivalentUSD: 121.0, turns: 280 },
      { model: "kimi-k2.6", provider: "kimi", sharePct: 2, billableNewTokens: 1_800_000, cacheReadTokens: 14_000_000, apiEquivalentUSD: 28.5, turns: 74 },
      { model: "deepseek-r1", provider: "deepseek", sharePct: 1, billableNewTokens: 800_000, cacheReadTokens: 4_000_000, apiEquivalentUSD: 14.0, turns: 36 },
    ],
    modelsOther: {
      count: 1,
      billableNewTokens: 800_000,
      turns: 36,
      sharePct: 1,
    },
    rhythm: {
      hourCounts: [
        0, 0, 0, 0, 0, 0, 0, 25, 140, 390, 600, 490, 210, 270, 490, 620, 546, 412, 209, 158, 111, 91, 48, 10,
      ],
      peakHour: 15,
      lateNightDays: 0,
      lateNightEvents: 0,
      latestNight: null,
      longestStreakDays: 23,
      longestStreakStart: `${demoYear}-08-29`,
      longestStreakEnd: `${demoYear}-09-20`,
      busiestDay: { date: `${demoYear}-09-18`, userTurns: 118, sessions: 9 },
      peakTokenDay: { date: `${demoYear}-09-14`, billableNewTokens: 11_800_000, shareOfPeriodPct: 12 },
      monthlyActivity: [
        { month: 1, activeDays: 14, userTurns: 260, billableNewTokens: 4_800_000 },
        { month: 2, activeDays: 12, userTurns: 210, billableNewTokens: 3_900_000 },
        { month: 3, activeDays: 19, userTurns: 380, billableNewTokens: 7_200_000 },
        { month: 4, activeDays: 21, userTurns: 440, billableNewTokens: 8_600_000 },
        { month: 5, activeDays: 18, userTurns: 390, billableNewTokens: 7_900_000 },
        { month: 6, activeDays: 22, userTurns: 510, billableNewTokens: 10_400_000 },
        { month: 7, activeDays: 20, userTurns: 470, billableNewTokens: 9_800_000 },
        { month: 8, activeDays: 24, userTurns: 590, billableNewTokens: 12_100_000 },
        { month: 9, activeDays: 23, userTurns: 620, billableNewTokens: 13_400_000 },
        { month: 10, activeDays: 25, userTurns: 580, billableNewTokens: 11_600_000 },
        { month: 11, activeDays: 16, userTurns: 370, billableNewTokens: 6_700_000 },
        { month: 12, activeDays: 0, userTurns: 0, billableNewTokens: 0 },
      ],
      modelTimeline: {
        granularity: "month",
        series: [
          { model: "claude-opus-5-5", provider: "claude", billableNewTokens: 34_600_000, sharePct: 36, slot: 0 },
          { model: "gpt-5.4", provider: "openai", billableNewTokens: 33_800_000, sharePct: 35, slot: 1 },
          { model: "claude-sonnet-5", provider: "claude", billableNewTokens: 19_600_000, sharePct: 20, slot: 2 },
          { model: "gemini-4-pro", provider: "gemini", billableNewTokens: 5_800_000, sharePct: 6, slot: 3 },
          { model: "kimi-k2.6", provider: "kimi", billableNewTokens: 1_800_000, sharePct: 2, slot: 4 },
        ],
        hasOther: true,
        otherModelCount: 1,
        otherBillableNewTokens: 800_000,
        otherTurns: 36,
        otherSharePct: 1,
        totalTokens: 96_400_000,
        peakBucketIndex: 8,
        buckets: [
          { key: `${demoYear}-01`, label: "01", totalTokens: 4_800_000, bySlot: [500_000, 300_000, 3_400_000, 400_000, 100_000, 100_000], isGap: false },
          { key: `${demoYear}-02`, label: "02", totalTokens: 3_900_000, bySlot: [400_000, 300_000, 2_800_000, 300_000, 100_000, 0], isGap: false },
          { key: `${demoYear}-03`, label: "03", totalTokens: 7_200_000, bySlot: [1_100_000, 800_000, 4_400_000, 600_000, 200_000, 100_000], isGap: false },
          { key: `${demoYear}-04`, label: "04", totalTokens: 8_600_000, bySlot: [1_800_000, 1_200_000, 4_600_000, 700_000, 200_000, 100_000], isGap: false },
          { key: `${demoYear}-05`, label: "05", totalTokens: 7_900_000, bySlot: [4_200_000, 1_700_000, 1_200_000, 500_000, 200_000, 100_000], isGap: false },
          { key: `${demoYear}-06`, label: "06", totalTokens: 10_400_000, bySlot: [5_600_000, 3_100_000, 800_000, 600_000, 200_000, 100_000], isGap: false },
          { key: `${demoYear}-07`, label: "07", totalTokens: 9_800_000, bySlot: [5_000_000, 3_400_000, 600_000, 500_000, 200_000, 100_000], isGap: false },
          { key: `${demoYear}-08`, label: "08", totalTokens: 12_100_000, bySlot: [6_400_000, 4_200_000, 500_000, 700_000, 200_000, 100_000], isGap: false },
          { key: `${demoYear}-09`, label: "09", totalTokens: 13_400_000, bySlot: [7_000_000, 4_900_000, 500_000, 700_000, 200_000, 100_000], isGap: false },
          { key: `${demoYear}-10`, label: "10", totalTokens: 11_600_000, bySlot: [1_800_000, 8_800_000, 400_000, 500_000, 100_000, 0], isGap: false },
          { key: `${demoYear}-11`, label: "11", totalTokens: 6_700_000, bySlot: [800_000, 5_100_000, 400_000, 300_000, 100_000, 0], isGap: false },
        ],
      },
    },
    foreman: {
      toolEvidenceVersion: TOOL_EVIDENCE_VERSION,
      totalToolCalls: 18420,
      maxConsecutiveTools: 32,
      maxConsecutiveHarness: "Claude Code",
      topTools: [
        { name: "Bash / Shell", count: 6420 },
        { name: "Read File", count: 4890 },
        { name: "Edit / Patch", count: 3910 },
        { name: "Grep / Search", count: 1840 },
        { name: "Web Search", count: 780 },
      ],
      externalToolCalls: 428,
      externalTools: [
        { name: "chrome-devtools", count: 164, kind: "mcp" },
        { name: "figma", count: 118, kind: "mcp" },
        { name: "context7", count: 89, kind: "mcp" },
        { name: "github", count: 57, kind: "mcp" },
      ],
    },
    skills: {
      evidenceVersion: TOOL_EVIDENCE_VERSION,
      installedCount: 68,
      usedCount: 15,
      totalInvocations: 86,
      topSkills: [
        { name: "humanizer", count: 24, harnesses: ["Hermes", "Claude"] },
        { name: "frontend-design", count: 19, harnesses: ["Claude", "Codex"] },
        { name: "skills-cli", count: 14, harnesses: ["Hermes"] },
        { name: "built-in-browser", count: 11, harnesses: ["Claude"] },
        { name: "native_swarm", count: 9, harnesses: ["Hermes"] },
        { name: "office-hours", count: 5, harnesses: ["Claude"] },
      ],
    },
    mood: {
      politeCount: 340,
      frustratedCount: 308,
      politenessRatio: 52,
      avgPromptChars: 68,
      topTopics: [
        { id: "ai-agent", label: "AI Agent 与模型折腾", count: 482 },
        { id: "frontend", label: "前端与视觉打磨", count: 319 },
        { id: "debug", label: "排查问题", count: 274 },
        { id: "backend", label: "后端与架构设计", count: 218 },
      ],
    },
    projects: {
      totalProjects: 29,
      oneShotSessions: 167,
      topProjects: [
        { alias: "Project #A", hash: "demo-a", sessions: 86, userTurns: 912, activeDays: 64, primaryHarness: "Claude" },
        { alias: "Project #B", hash: "demo-b", sessions: 62, userTurns: 648, activeDays: 47, primaryHarness: "Codex" },
        { alias: "Project #C", hash: "demo-c", sessions: 41, userTurns: 410, activeDays: 33, primaryHarness: "WorkBuddy" },
        { alias: "Project #D", hash: "demo-d", sessions: 29, userTurns: 274, activeDays: 21, primaryHarness: "Cursor" },
      ],
    },
    holidays: {
      hits: [
        { id: "national", name: "国庆", date: `${demoYear}-10-04`, turns: 86 },
        { id: "double11", name: "双十一", date: `${demoYear}-11-11`, turns: 82 },
        { id: "labor", name: "五一", date: `${demoYear}-05-02`, turns: 54 },
      ],
      globalHits: [
        { id: "halloween", name: "Halloween", date: `${demoYear}-10-31`, turns: 94 },
        { id: "singlesday", name: "11/11", date: `${demoYear}-11-11`, turns: 82 },
        { id: "july4", name: "July 4th", date: `${demoYear}-07-04`, turns: 48 },
      ],
      weekendDays: 58,
      weekendRatioPct: 27,
    },
    seasons: [
      { id: "spring", label: "春 · 启程", months: "1–3月", activeDays: 45, userTurns: 850, topHarnessId: "cursor", topHarness: "Cursor", peakDate: `${demoYear}-03-19` },
      { id: "summer", label: "夏 · 升温", months: "4–6月", activeDays: 61, userTurns: 1340, topHarnessId: "claude", topHarness: "Claude", peakDate: `${demoYear}-06-14` },
      { id: "autumn", label: "秋 · 狂飙", months: "7–9月", activeDays: 67, userTurns: 1680, topHarnessId: "claude", topHarness: "Claude", peakDate: `${demoYear}-09-18` },
      { id: "winter", label: "冬 · 收官", months: "10–12月", activeDays: 41, userTurns: 950, topHarnessId: "codex", topHarness: "Codex", peakDate: `${demoYear}-10-24` },
    ],
    quirks: {
      continueCount: 149,
      bugPanicCount: 186,
      pleaseHelpCount: 312,
      emDashCount: 1640,
    },
    notableDays: {
      zh: [
        { id: "busiest", tag: "火力最猛", date: `${demoYear}-09-18`, metric: "118 轮", detail: "单日开启 9 场对话，全年对话轮次最高的一天" },
        { id: "streak", tag: "最长连续作战", date: "08.29 – 09.20", metric: "连续 23 天", detail: "8 月 29 日到 9 月 20 日，整整 23 天一天没断" },
        { id: "peak_tokens", tag: "算力巅峰", date: `${demoYear}-09-14`, metric: "11.8M", detail: "单日消耗词元最多，占当期 12%" },
        { id: "weekend_zh", tag: "周末时光", date: "占 27%", metric: "58 天", detail: "58 个周末日也有会话记录" },
      ],
      en: [
        { id: "busiest", tag: "Peak Day", date: `${demoYear}-09-18`, metric: "118 turns", detail: "9 sessions in one day, highest turn count of the year" },
        { id: "streak", tag: "Longest Streak", date: "08.29 – 09.20", metric: "23d streak", detail: "23 straight active days from Aug 29 to Sep 20" },
        { id: "peak_tokens", tag: "Peak Burn", date: `${demoYear}-09-14`, metric: "11.8M tok", detail: "Highest single-day token volume (12% of total)" },
        { id: "weekend_en", tag: "Weekend Days", date: "27% of active days", metric: "58 days", detail: "58 weekend days with active sessions" },
      ],
    },
  };

  summary.eval = {
    sample: {
      sessions: 684,
      userTurns: 4820,
      analyzedTurns: 4820,
      transcriptSessions: 684,
      activeHarnesses: 5,
      totalAdapters: Object.keys(HARNESS_META).filter(id => !isPaHarness(id)).length,
    },
    metrics: {
      reworkRatePct: 6.4,
      frustratedTurns: 308,
      estimatedReworkUSD: null,
      p90Chain: 16,
      maxChain: 32,
      toolsPerTurn: 3.8,
      oneShotDropPct: 24.4,
      shortSessions: 167,
      abandonedSessions: 167,
      deepSessionPct: 38.6,
      deepSessions: 264,
      continueRatePct: 3.1,
      continueCount: 149,
      nightTurns: 0,
      dayTurns: 4820,
      nightDriftRatio: null,
    },
    items: [
      {
        id: "rework",
        status: "yellow",
        labelZh: "纠偏词命中率",
        labelEn: "Correction keywords",
        valueZh: "6.4%",
        valueEn: "6.4%",
        refZh: "参考 ≤ 5%",
        refEn: "Ref ≤ 5%",
        diagZh: "纠偏词命中率略高于参考线，仅按关键词估计",
        diagEn: "Slightly above the reference level based on keyword matches",
        fixZh: "改法：复杂改动前先让 Agent 列 3 步计划再动手",
        fixEn: "Fix: Ask for a 3-step plan before large edits",
      },
      {
        id: "autonomy",
        status: "green",
        labelZh: "自主闭环深度",
        labelEn: "Autonomous Run Length",
        valueZh: "P90 16 步 · 3.8x",
        valueEn: "16 steps at p90 · 3.8 calls/turn",
        refZh: "参考 P90 ≥ 10 步",
        refEn: "Ref P90 ≥ 10 steps",
        diagZh: "P90 连跑达 16 步，托管闭环成熟",
        diagEn: "P90 run hits 16 steps, strong delegation",
        fixZh: "改法：把测试/校验命令写进 AGENTS.md 让它自闭环",
        fixEn: "Tip: Add test commands to AGENTS.md so the agent can verify its own edits",
      },
      {
        id: "dropOff",
        status: "green",
        labelZh: "短会话占比",
        labelEn: "Short-Session Share",
        valueZh: "24.4% (深水 38.6%)",
        valueEn: "24.4% (Deep 38.6%)",
        refZh: "参考 ≤ 35%",
        refEn: "Ref ≤ 35%",
        diagZh: "多数会话进入多轮协作，轻问速答占比低",
        diagEn: "Most sessions went past one prompt",
        fixZh: "改法：查概念和改代码分开开窗，便于区分速查与实现任务",
        fixEn: "Tip: Separate quick Q&A from implementation threads",
      },
      {
        id: "stall",
        status: "green",
        labelZh: "早停催促率",
        labelEn: "Continue prompts",
        valueZh: "3.1% (149 次)",
        valueEn: "3.1% · 149 nudges",
        refZh: "参考 ≤ 4%",
        refEn: "Ref ≤ 4%",
        diagZh: "很少中途停下等你敲「继续」",
        diagEn: "Rarely stalls mid-task waiting for nudges",
        fixZh: "改法：在提示词末尾写死完成条件（如直到单测全绿）",
        fixEn: "Tip: State an explicit done condition upfront",
      },
      {
        id: "nightDrift",
        status: "neutral",
        labelZh: "分时段纠偏词对比",
        labelEn: "Corrections by time of day",
        valueZh: "样本不足",
        valueEn: "Not enough data",
        refZh: "",
        refEn: "",
        diagZh: "演示数据缺少可对照的时段，未计算倍率。",
        diagEn: "The fictional data lacks a second time window for comparison.",
        fixZh: "",
        fixEn: "",
      },
    ],
    harnessMatrix: [
      { id: "claude", name: "Claude Code", shortName: "Claude", sessions: 268, toolsPerTurn: 4.4, p90Chain: 18, avgTurns: 7.9, reworkPct: 5.8, roleZh: "长程托管", roleEn: "Long runs" },
      { id: "codex", name: "Codex", shortName: "Codex", sessions: 196, toolsPerTurn: 3.9, p90Chain: 14, avgTurns: 7.0, reworkPct: 7.2, roleZh: "长程托管", roleEn: "Long runs" },
      { id: "workbuddy", name: "WorkBuddy", shortName: "WorkBuddy", sessions: 94, toolsPerTurn: 2.8, p90Chain: 8, avgTurns: 5.7, reworkPct: 6.4, roleZh: "深度协作", roleEn: "Pair programming" },
      { id: "cursor", name: "Cursor", shortName: "Cursor", sessions: 82, toolsPerTurn: 2.6, p90Chain: 5, avgTurns: 6.0, reworkPct: 5.9, roleZh: "深度协作", roleEn: "Pair programming" },
      { id: "hermes", name: "Hermes Agent", shortName: "Hermes", sessions: 44, toolsPerTurn: 3.2, p90Chain: 11, avgTurns: 6.6, reworkPct: 6.1, roleZh: "长程托管", roleEn: "Long runs" },
    ],
  };

  summary.senderDossier = {
    senderId: "claude",
    senderName: "Claude Code",
    sessions: 268,
    activeDays: 162,
    sharePct: 43,
    toolCalls: 9410,
    firstMetDate: `${demoYear}-01-08`,
    ownAvgTurns: 7.9,
    ownOneShotPct: 24,
    ownPeakHour: 15,
    longestQuietGap: {
      days: 11,
      resumeDate: `${demoYear}-08-29`,
    },
    ownPeakDay: {
      date: `${demoYear}-09-18`,
      sessions: 5,
      userTurns: 64,
      topProjectAlias: "Project #A",
    },
    longestSession: {
      date: `${demoYear}-10-24`,
      userTurns: 21,
      maxConsecutiveTools: 32,
      projectAlias: "Project #A",
    },
    ownLatestNight: null,
    rivalSplit: {
      rivalName: "Codex",
      senderSessions: 268,
      rivalSessions: 196,
      senderUsd: 1940.2,
      rivalUsd: 742.8,
      allToolsUsd: 2846.5,
      rivalShareOfAllToolsUsdPct: 26,
      usdSharePct: 26,
    },
  };

  summary.sbti = computeSbti(summary);
  summary.insights = computeNarrativeInsights(summary);
  summary.narrativeBank = buildNarrativeBank(summary, summary.insights);
  // Only the demo entry point supplies fictional cover copy and bilingual stationery.
  // Keep the ordinary summary fallback, including the PA variant, statistics-only.
  const zh = {
    fieldnotes: {
      personaSubtitle: "",
      personaTitle: "从八月底到九月下旬，你连续 23 天回到这里。",
      yearKeyword: "连更",
      roastSummary: "你在不同项目间切换，却把 912 轮对话留给了 Project #A。",
    },
    telemetry: {
      personaSubtitle: "",
      personaTitle: "你最常在下午 3 点打开对话。",
      yearKeyword: "午后",
      roastSummary: "Project #A 累计 912 轮。68 个已安装技能中，有 15 个留下了调用记录。",
    },
    deadpan: {
      personaSubtitle: "",
      personaTitle: "打开了这么多项目，最常见的还是那一个。",
      yearKeyword: "常客",
      roastSummary: "技能装了 68 个，点名用了 15 个。Project #A 倒是聊了足足 912 轮。",
    },
  };
  const en = {
    fieldnotes: {
      personaSubtitle: "",
      personaTitle: "From Aug 29 to Sep 20, you came back 23 days in a row.",
      yearKeyword: "STEADY",
      roastSummary: "You switched between projects and spent 912 turns on Project #A alone.",
    },
    telemetry: {
      personaSubtitle: "",
      personaTitle: "Your activity peaked at 3 PM.",
      yearKeyword: "PEAK",
      roastSummary: "You logged 912 turns in Project #A and invoked 15 of the 68 installed skills.",
    },
    deadpan: {
      personaSubtitle: "",
      personaTitle: "Plenty of projects. One kept winning.",
      yearKeyword: "REPEAT",
      roastSummary: "You installed 68 skills and used 15. Project #A got 912 turns of your attention.",
    },
  };
  const narrative = {
    source: "demo-agent-crafted",
    authorModel: "Gemini Neon",
    demoLetters: structuredClone(DEMO_LETTERS),
    defaultLang: "zh",
    defaultTone: "fieldnotes",
    ...zh.fieldnotes,
    tones: zh,
    i18n: { zh, en },
  };

  summary.defaultNarrative = buildDefaultNarrative(summary);
  const localLabels = {
    "Project #A": "agent-eval-bench",
    "Project #B": "silicon-wrapped",
    "Project #C": "prompt-router",
    "Project #D": "cli-sandbox",
  };

  // Synthetic Cloud PA (Beta) overlay view for live toggle preview in --demo mode
  const paSummary = structuredClone(summary);
  delete paSummary.defaultNarrative;
  paSummary.coverage.detectedHarnesses = [...summary.coverage.detectedHarnesses, "muse", "grokbot"];
  paSummary.coverage.activeHarnesses = [...summary.coverage.activeHarnesses, "muse", "grokbot"];
  paSummary.coverage.paHarnesses = ["muse", "grokbot"];
  paSummary.coverage.activeDays = summary.coverage.activeDays + 14;
  paSummary.totals.sessions = summary.totals.sessions + 72;
  paSummary.totals.userTurns = summary.totals.userTurns + 510;
  paSummary.totals.assistantTurns = summary.totals.assistantTurns + 640;
  paSummary.totals.totalTurns = paSummary.totals.userTurns + paSummary.totals.assistantTurns;
  paSummary.totals.estimatedActiveHours = +(summary.totals.estimatedActiveHours + 28.5).toFixed(1);
  paSummary.totals.toolCalls = summary.totals.toolCalls + 420;
  paSummary.totals.uniqueProjects = summary.totals.uniqueProjects + 2;
  // The overlay adds 510 inputs and 14 active days to the same calendar.
  for (const hour of [9, 10, 11, 14, 15, 16]) paSummary.rhythm.hourCounts[hour] += 85;
  paSummary.rhythm.monthlyActivity.forEach((month, i) => {
    if (i >= 11) return;
    month.userTurns += i < 7 ? 50 : 40;
    month.activeDays += i < 3 ? 2 : 1;
  });
  paSummary.seasons.forEach((season, i) => {
    const months = paSummary.rhythm.monthlyActivity.slice(3*i, 3*i + 3);
    for (const key of ["activeDays", "userTurns"]) season[key] = months.reduce((n, m) => n + m[key], 0);
  });
  paSummary.harnesses = [
    ...summary.harnesses.map((h) => ({ ...h })),
    {
      id: "muse",
      name: "Meta Muse",
      shortName: "Meta Muse",
      color: "#0082FB",
      tier: "T2",
      sessions: 46,
      userTurns: 340,
      assistantTurns: 420,
      activeDays: 38,
      toolCalls: 290,
      sharePct: 6,
      hasTurnData: true,
      hasTokenData: false,
      billableNewTokens: 0,
      cacheReadTokens: 0,
      apiEquivalentUSD: 0,
    },
    {
      id: "grokbot",
      name: "Grok Bot",
      shortName: "Grok Bot",
      color: "#111827",
      tier: "T2",
      sessions: 26,
      userTurns: 170,
      assistantTurns: 220,
      activeDays: 24,
      toolCalls: 130,
      sharePct: 3,
      hasTurnData: true,
      hasTokenData: false,
      billableNewTokens: 0,
      cacheReadTokens: 0,
      apiEquivalentUSD: 0,
    },
  ].sort((a, b) => b.userTurns + b.sessions - (a.userTurns + a.sessions));
  // Re-normalize demo PA harness shares to 100
  const paActTotal = paSummary.harnesses.reduce((s, h) => s + Math.max(1, h.userTurns + h.sessions), 0) || 1;
  for (const h of paSummary.harnesses) {
    h.sharePct = Math.max(1, Math.round(((h.userTurns + h.sessions) / paActTotal) * 100));
  }
  const paPctDiff = 100 - paSummary.harnesses.reduce((s, h) => s + h.sharePct, 0);
  paSummary.harnesses[0].sharePct = Math.max(1, paSummary.harnesses[0].sharePct + paPctDiff);
  paSummary.senderDossier.sharePct = paSummary.harnesses[0].sharePct;
  paSummary.projects.totalProjects = summary.projects.totalProjects + 2;
  paSummary.projects.topProjects = [
    ...summary.projects.topProjects.slice(0, 4).map((p) => ({ ...p })),
    {
      alias: "Muse Project",
      hash: "pa:muse",
      sessions: 46,
      userTurns: 340,
      activeDays: 38,
      primaryHarness: "Meta Muse",
    },
    {
      alias: "Grok Bot",
      hash: "pa:grokbot",
      sessions: 26,
      userTurns: 170,
      activeDays: 24,
      primaryHarness: "Grok Bot",
    },
  ].sort((a, b) => b.userTurns - a.userTurns).slice(0, 10);
  paSummary.eval.sample.sessions = paSummary.totals.sessions;
  paSummary.eval.sample.userTurns = paSummary.totals.userTurns;
  paSummary.eval.sample.analyzedTurns = paSummary.totals.userTurns;
  paSummary.eval.sample.transcriptSessions = paSummary.totals.sessions;
  paSummary.eval.sample.activeHarnesses = paSummary.harnesses.length;
  paSummary.eval.sample.totalAdapters = Object.keys(HARNESS_META).length;
  paSummary.eval.metrics.dayTurns = paSummary.totals.userTurns;
  paSummary.eval.metrics.toolsPerTurn = +(paSummary.totals.toolCalls / paSummary.totals.userTurns).toFixed(1);
  const paAutonomy = paSummary.eval.items.find((it) => it.id === "autonomy");
  if (paAutonomy) {
    paAutonomy.valueZh = `P90 ${paSummary.eval.metrics.p90Chain} 步 · ${paSummary.eval.metrics.toolsPerTurn}x`;
    paAutonomy.valueEn = `P90 ${paSummary.eval.metrics.p90Chain} steps · ${paSummary.eval.metrics.toolsPerTurn}x`;
  }
  paSummary.eval.harnessMatrix = [
    ...summary.eval.harnessMatrix,
    { id: "muse", name: "Meta Muse", shortName: "Meta Muse", sessions: 46, toolsPerTurn: 0.9, p90Chain: 4, avgTurns: 7.4, reworkPct: 1.8, roleZh: "云端 PA", roleEn: "Cloud PA" },
    { id: "grokbot", name: "Grok Bot", shortName: "Grok Bot", sessions: 26, toolsPerTurn: 0.8, p90Chain: 3, avgTurns: 6.5, reworkPct: 2.1, roleZh: "云端 PA", roleEn: "Cloud PA" },
  ];
  paSummary.demoCheckup = buildCheckupPreview({ summary: paSummary, skipDiskProbe: true });
  paSummary.insights = computeNarrativeInsights(paSummary);
  paSummary.narrativeBank = buildNarrativeBank(paSummary, paSummary.insights);
  paSummary.defaultNarrative = buildDefaultNarrative(paSummary);
  const paLocalLabels = {
    ...localLabels,
    "Muse Project": "Muse Project",
    "Grok Bot": "Grok Bot",
  };

  const checkup = buildCheckupPreview({ summary, skipDiskProbe: true });
  return { summary, narrative, localLabels, paSummary, paLocalLabels, checkup };
}
