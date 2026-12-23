import { classifyExternalTool, hasInvocationEvidence, positiveCounts, safeSkillKey, safeToolKey, TOOL_EVIDENCE_VERSION } from "./tool-evidence.mjs";
export { classifyExternalTool } from "./tool-evidence.mjs";
import { HARNESS_META, isPaHarness, PA_PUBLIC_PROJECTS, SUMMARY_SCHEMA_VERSION } from "./schema.mjs";
import { estimateTokenCostUSD, PRICING_SNAPSHOT_DATE } from "./pricing.mjs";
import { getTopicLabel, indexToProjectAlias } from "./redact.mjs";
import { getZonedParts, resolveTimeRange, toLocalDateKey, validateTimeZone } from "./adapters/utils.mjs";
import {
  buildControlledDefaultNarrative,
  buildNarrativeBank,
  computeNarrativeInsights,
  redactWarnings,
} from "./narrative-engine.mjs";
import { computeSbti } from "./sbti.mjs";

const ACTIVE_EVENT_ROLES = new Set(["user", "assistant", "session"]);

const USD_TO_CNY = 7.25;
const THREE_BODY_TOKENS = 650_000;
const LOTR_TRILOGY_TOKENS = 620_000;

// 2026 Chinese holidays & cultural milestones (MM-DD ranges)
const HOLIDAYS_2026 = [
  { id: "newyear", name: "元旦", dates: ["01-01", "01-02", "01-03"] },
  { id: "spring", name: "春节", dates: ["02-16", "02-17", "02-18", "02-19", "02-20", "02-21", "02-22", "02-23"] },
  { id: "qingming", name: "清明", dates: ["04-04", "04-05", "04-06"] },
  { id: "labor", name: "五一", dates: ["05-01", "05-02", "05-03", "05-04", "05-05"] },
  { id: "dragon", name: "端午", dates: ["06-19", "06-20", "06-21"] },
  { id: "midautumn", name: "中秋", dates: ["09-25", "09-26", "09-27"] },
  { id: "national", name: "国庆", dates: ["10-01", "10-02", "10-03", "10-04", "10-05", "10-06", "10-07"] },
  { id: "double11", name: "双十一", dates: ["11-11"] },
  { id: "xmas", name: "圣诞", dates: ["12-25"] },
  { id: "nye", name: "跨年夜", dates: ["12-31"] },
];

// 2026 Global / Western cultural milestones (MM-DD ranges)
const GLOBAL_HOLIDAYS_2026 = [
  { id: "newyear", name: "New Year", dates: ["01-01", "01-02"] },
  { id: "valentine", name: "Valentine's", dates: ["02-14"] },
  { id: "aprilfools", name: "April Fools", dates: ["04-01"] },
  { id: "july4", name: "July 4th", dates: ["07-04"] },
  { id: "halloween", name: "Halloween", dates: ["10-31"] },
  { id: "singlesday", name: "11/11", dates: ["11-11"] },
  { id: "thanksgiving", name: "Thanksgiving", dates: ["11-26", "11-27"] },
  { id: "xmas", name: "Christmas", dates: ["12-24", "12-25", "12-26"] },
  { id: "nye", name: "NYE", dates: ["12-31"] },
];

const SEASON_DEFS = [
  { id: "spring", label: "春 · 启程", months: [1, 2, 3] },
  { id: "summer", label: "夏 · 升温", months: [4, 5, 6] },
  { id: "autumn", label: "秋 · 狂飙", months: [7, 8, 9] },
  { id: "winter", label: "冬 · 收官", months: [10, 11, 12] },
];

function seedHash(str) {
  let h = 2166136261;
  for (const c of String(str || "")) {
    h ^= c.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickSeeded(arr, seed, offset = 0) {
  if (!arr.length) return "";
  return arr[(seed + offset) % arr.length];
}

function fmtTokCompact(n) {
  const num = Number(n || 0);
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 10_000) return `${(num / 1_000).toFixed(1)}K`;
  return Math.round(num).toLocaleString("en-US");
}

function toWeekStartKey(dateKey) {
  const ms = Date.parse(`${dateKey}T00:00:00Z`);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  const dow = d.getUTCDay();
  const offset = dow === 0 ? -6 : 1 - dow;
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

function enumerateMonths(startYm, endYm) {
  const out = [];
  let y = Number(startYm.slice(0, 4));
  let m = Number(startYm.slice(5, 7));
  const endY = Number(endYm.slice(0, 4));
  const endM = Number(endYm.slice(5, 7));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(endY) || !Number.isFinite(endM)) return out;
  let guard = 0;
  while ((y < endY || (y === endY && m <= endM)) && guard < 240) {
    out.push(`${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return out;
}

function enumerateWeeks(startMonday, endMonday) {
  const out = [];
  let cur = Date.parse(`${startMonday}T00:00:00Z`);
  const end = Date.parse(`${endMonday}T00:00:00Z`);
  if (!Number.isFinite(cur) || !Number.isFinite(end)) return out;
  let guard = 0;
  while (cur <= end && guard < 120) {
    out.push(new Date(cur).toISOString().slice(0, 10));
    cur += 7 * 86_400_000;
    guard += 1;
  }
  return out;
}

/**
 * Computes explicit-date monthly (or weekly for short windows) stacked model token series
 * strictly from verified dated tokenRecords, aligned 1:1 with Top 5 models + Other.
 */
function computeModelTimeline({ datedTokenRecords, sortedModelsRaw, activeDaySet, period }) {
  if (!Array.isArray(datedTokenRecords) || datedTokenRecords.length === 0) return null;

  const MAX_SERIES = 5;
  const top5Raw = sortedModelsRaw.slice(0, MAX_SERIES);
  if (top5Raw.length === 0) return null;

  const totalModelTokens = sortedModelsRaw.reduce((acc, m) => acc + (Number(m.billableNewTokens) || 0), 0);
  const slotByModel = new Map(top5Raw.map((m, idx) => [m.model, idx]));
  const otherModels = sortedModelsRaw.slice(MAX_SERIES);
  const otherModelCount = otherModels.length;
  const otherBillableNewTokens = otherModels.reduce((acc, m) => acc + (Number(m.billableNewTokens) || 0), 0);
  const otherTurns = otherModels.reduce((acc, m) => acc + (Number(m.turns) || 0), 0);
  const hasOther = otherModelCount > 0;
  const slotCount = top5Raw.length + (hasOther ? 1 : 0);

  const tokenDates = [...new Set(datedTokenRecords.map((r) => r.date))].sort();
  if (tokenDates.length === 0) return null;
  const tokenMonths = [...new Set(tokenDates.map((d) => d.slice(0, 7)))].sort();
  const tokenSpanDays =
    Math.max(1, Math.round((Date.parse(`${tokenDates[tokenDates.length - 1]}T00:00:00Z`) - Date.parse(`${tokenDates[0]}T00:00:00Z`)) / 86_400_000) + 1);

  const periodSpanDays =
    period?.days ||
    (period?.fromDate && period?.toDate
      ? Math.max(
          1,
          Math.round(
            (Date.parse(`${period.toDate}T00:00:00Z`) - Date.parse(`${period.fromDate}T00:00:00Z`)) / 86_400_000
          ) + 1
        )
      : null);

  const useWeeks =
    (periodSpanDays != null && periodSpanDays <= 45) ||
    (tokenMonths.length === 1 && tokenSpanDays >= 8);

  const bucketTotalsMap = new Map();
  for (const r of datedTokenRecords) {
    const bKey = useWeeks ? toWeekStartKey(r.date) : r.date.slice(0, 7);
    if (!bKey) continue;
    const slot = slotByModel.has(r.model) ? slotByModel.get(r.model) : (hasOther ? top5Raw.length : -1);
    if (slot < 0) continue;
    let acc = bucketTotalsMap.get(bKey);
    if (!acc) {
      acc = { totalTokens: 0, bySlot: new Array(slotCount).fill(0) };
      bucketTotalsMap.set(bKey, acc);
    }
    acc.totalTokens += r.billableNew;
    acc.bySlot[slot] += r.billableNew;
  }

  let keys = [];
  if (useWeeks) {
    const firstWk = toWeekStartKey(tokenDates[0]);
    const lastWk = toWeekStartKey(tokenDates[tokenDates.length - 1]);
    keys = enumerateWeeks(firstWk, lastWk);
  } else {
    keys = enumerateMonths(tokenMonths[0], tokenMonths[tokenMonths.length - 1]);
  }
  const truncated = keys.length > 12;
  if (truncated) keys = keys.slice(-12);

  if (keys.length < 2) return null;

  const multiYear = !useWeeks && new Set(keys.map((k) => k.slice(0, 4))).size > 1;
  const buckets = keys.map((key) => {
    const acc = bucketTotalsMap.get(key);
    const label = useWeeks
      ? `${key.slice(5, 7)}.${key.slice(8, 10)}`
      : multiYear
        ? `${key.slice(2, 4)}.${key.slice(5, 7)}`
        : key.slice(5, 7);
    return {
      key,
      label,
      totalTokens: acc ? acc.totalTokens : 0,
      bySlot: acc ? [...acc.bySlot] : new Array(slotCount).fill(0),
      isGap: false,
    };
  });

  // Prepend ONE compact gap bucket if earlier months have recorded activity but zero token logs (e.g. Claude 30d pruning)
  if (!useWeeks && buckets.length < 12 && activeDaySet && activeDaySet.size > 0) {
    const firstTokYm = keys[0];
    const earlierActiveMonths = [...new Set([...activeDaySet].map((d) => d.slice(0, 7)).filter((ym) => ym < firstTokYm))].sort();
    if (earlierActiveMonths.length > 0) {
      const firstGap = earlierActiveMonths[0];
      const lastGap = earlierActiveMonths[earlierActiveMonths.length - 1];
      let gapLabel;
      if (firstGap === lastGap) {
        gapLabel = multiYear || firstGap.slice(0, 4) !== firstTokYm.slice(0, 4)
          ? `${firstGap.slice(2, 4)}.${firstGap.slice(5, 7)}`
          : firstGap.slice(5, 7);
      } else if (firstGap.slice(0, 4) === lastGap.slice(0, 4) && firstGap.slice(0, 4) === firstTokYm.slice(0, 4)) {
        gapLabel = `${firstGap.slice(5, 7)}–${lastGap.slice(5, 7)}`;
      } else {
        gapLabel = `${firstGap.slice(2, 4)}.${firstGap.slice(5, 7)}–${lastGap.slice(5, 7)}`;
      }
      buckets.unshift({
        key: `gap:${firstGap}..${lastGap}`,
        label: gapLabel,
        totalTokens: 0,
        bySlot: new Array(slotCount).fill(0),
        isGap: true,
      });
    }
  }

  let totalTokens = 0;
  let peakBucketIndex = -1;
  let peakVal = 0;
  for (let i = 0; i < buckets.length; i++) {
    const b = buckets[i];
    if (b.isGap) continue;
    totalTokens += b.totalTokens;
    if (b.totalTokens > 0 && (peakBucketIndex < 0 || b.totalTokens >= peakVal)) {
      peakVal = b.totalTokens;
      peakBucketIndex = i;
    }
  }

  if (totalTokens <= 0) return null;

  const series = top5Raw.map((m, idx) => {
    const billable = Number(m.billableNewTokens) || 0;
    const sharePct =
      totalModelTokens > 0
        ? (billable > 0 ? Math.max(1, Math.round((billable / totalModelTokens) * 100)) : 0)
        : 0;
    return {
      model: m.model,
      provider: detectModelProvider(m.model),
      billableNewTokens: billable,
      sharePct,
      slot: idx,
    };
  });

  const otherSharePct =
    totalModelTokens > 0 && otherBillableNewTokens > 0
      ? Math.max(1, Math.round((otherBillableNewTokens / totalModelTokens) * 100))
      : 0;

  const hasUndatedTokens = !truncated && totalModelTokens > totalTokens;

  return {
    granularity: useWeeks ? "week" : "month",
    series,
    hasOther,
    otherModelCount,
    otherBillableNewTokens,
    otherTurns,
    otherSharePct,
    totalTokens,
    ...(truncated ? { truncated: true } : {}),
    ...(hasUndatedTokens ? { hasUndatedTokens: true } : {}),
    peakBucketIndex,
    buckets,
  };
}

function computeNotableDays(summary) {
  const zh = [];
  const en = [];
  const cov = summary.coverage || {};
  const rh = summary.rhythm || {};
  const hol = summary.holidays || {};

  if (rh.busiestDay?.date) {
    zh.push({
      id: "busiest",
      tag: "火力最猛",
      date: rh.busiestDay.date,
      metric: `${rh.busiestDay.userTurns.toLocaleString()} 轮`,
      detail: `这一天开了 ${rh.busiestDay.sessions} 个对话`,
    });
    en.push({
      id: "busiest",
      tag: "Peak Day",
      date: rh.busiestDay.date,
      metric: `${rh.busiestDay.userTurns.toLocaleString()} turns`,
      detail: `${rh.busiestDay.sessions} chats opened that day`,
    });
  }

  if (rh.longestStreakDays >= 3 && rh.longestStreakStart && rh.longestStreakEnd) {
    const spanZh = `${rh.longestStreakStart.slice(5).replace("-", ".")} – ${rh.longestStreakEnd.slice(5).replace("-", ".")}`;
    zh.push({
      id: "streak",
      tag: "最长连续作战",
      date: spanZh,
      metric: `连续 ${rh.longestStreakDays} 天`,
      detail: `${rh.longestStreakDays} 天里每天都有对话`,
    });
    en.push({
      id: "streak",
      tag: "Longest Streak",
      date: spanZh,
      metric: `${rh.longestStreakDays}d streak`,
      detail: `A chat every day for ${rh.longestStreakDays} days`,
    });
  }

  if (rh.peakTokenDay?.date && rh.peakTokenDay.billableNewTokens > 0) {
    const tokStr = fmtTokCompact(rh.peakTokenDay.billableNewTokens);
    const share = rh.peakTokenDay.shareOfPeriodPct ?? rh.peakTokenDay.sharePct ?? 0;
    zh.push({
      id: "peak_tokens",
      tag: "算力巅峰",
      date: rh.peakTokenDay.date,
      metric: tokStr,
      detail: share > 0 ? `单日新增 token 最多，占当期 ${share}%` : "单日消耗 token 最多的一天",
    });
    en.push({
      id: "peak_tokens",
      tag: "Peak Burn",
      date: rh.peakTokenDay.date,
      metric: `${tokStr} tok`,
      detail: share > 0 ? `Highest single-day burn (${share}% of total)` : "Highest single-day token burn",
    });
  } else if (cov.firstDate) {
    zh.push({
      id: "first",
      tag: "首次开工",
      date: cov.firstDate,
      metric: "Day 1",
      detail: `周期内第一个对话，之后一共活跃 ${cov.activeDays} 天`,
    });
    en.push({
      id: "first",
      tag: "First Session",
      date: cov.firstDate,
      metric: "Day 1",
      detail: `First chat of the period, ${cov.activeDays} active days in total`,
    });
  }

  // Optional 4th milestone: prefer weekend rhythm (or a distinct non-duplicate day) rather than forcing holidays
  if ((hol.weekendDays || 0) >= 8) {
    zh.push({
      id: "weekend_zh",
      tag: "周末时光",
      date: `占活跃日 ${hol.weekendRatioPct || 0}%`,
      metric: `${hol.weekendDays} 天`,
      detail: `${hol.weekendDays} 个周末日也开过对话`,
    });
    en.push({
      id: "weekend_en",
      tag: "Weekend Flow",
      date: `${hol.weekendRatioPct || 0}% of days`,
      metric: `${hol.weekendDays} days`,
      detail: `You opened chats on ${hol.weekendDays} weekend days`,
    });
  } else {
    const topHolZh = (hol.hits || []).find((h) => h.turns >= 30 && h.date !== rh.busiestDay?.date);
    if (topHolZh) {
      zh.push({
        id: "special_zh",
        tag: `${topHolZh.name}灵感`,
        date: topHolZh.date || "",
        metric: `${topHolZh.turns.toLocaleString()} 轮`,
        detail: `放假那几天也开工了`,
      });
    }
    const topHolEn = (hol.globalHits || []).find((h) => h.turns >= 20 && h.date !== rh.busiestDay?.date);
    if (topHolEn) {
      en.push({
        id: "special_en",
        tag: `${topHolEn.name}`,
        date: topHolEn.date || "",
        metric: `${topHolEn.turns.toLocaleString()} turns`,
        detail: `You worked on ${topHolEn.name} too`,
      });
    }
  }

  return { zh: zh.slice(0, 4), en: en.slice(0, 4) };
}

export function detectModelProvider(modelName = "") {
  const s = String(modelName || "").toLowerCase();
  if (/claude|opus|sonnet|haiku|fable/.test(s)) return "claude";
  if (/gpt|codex|\bo[134]\b|o3-|o4-/.test(s)) return "openai";
  if (/gemini/.test(s)) return "gemini";
  if (/kimi|moonshot/.test(s)) return "kimi";
  if (/deepseek/.test(s)) return "deepseek";
  if (/qwen/.test(s)) return "qwen";
  if (/glm/.test(s)) return "glm";
  if (/hunyuan/.test(s)) return "hunyuan";
  if (/minimax/.test(s)) return "minimax";
  if (/grok/.test(s)) return "grok";
  if (/mimo/.test(s)) return "mimocode";
  if (/llama|meta/.test(s)) return "meta";
  if (/mistral|mixtral|codestral/.test(s)) return "mistral";
  if (/doubao/.test(s)) return "doubao";
  if (/stepfun|^step-/.test(s)) return "stepfun";
  return "other";
}

function computeLongestStreakInfo(sortedDateKeys) {
  if (!sortedDateKeys.length) return { days: 0, startDate: null, endDate: null };
  let best = 1;
  let bestStart = sortedDateKeys[0];
  let bestEnd = sortedDateKeys[0];
  let cur = 1;
  let curStart = sortedDateKeys[0];
  for (let i = 1; i < sortedDateKeys.length; i++) {
    const prev = Date.parse(`${sortedDateKeys[i - 1]}T00:00:00Z`);
    const next = Date.parse(`${sortedDateKeys[i]}T00:00:00Z`);
    const diffDays = Math.round((next - prev) / 86_400_000);
    if (diffDays === 1) {
      cur += 1;
      if (cur > best) {
        best = cur;
        bestStart = curStart;
        bestEnd = sortedDateKeys[i];
      }
    } else if (diffDays > 1) {
      cur = 1;
      curStart = sortedDateKeys[i];
    }
  }
  return { days: best, startDate: bestStart, endDate: bestEnd };
}

/**
 * Estimates active collaborative hours by summing inter-event intervals <= 15 minutes
 * (plus a 2-minute floor per isolated burst so single-shot sessions still count).
 */
function estimateActiveHours(timestampsMs) {
  if (!timestampsMs.length) return 0;
  const sorted = [...timestampsMs].sort((a, b) => a - b);
  const MAX_GAP_MS = 15 * 60 * 1000;
  const BURST_FLOOR_MS = 2 * 60 * 1000;
  let totalMs = BURST_FLOOR_MS;
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i] - sorted[i - 1];
    if (gap > 0 && gap <= MAX_GAP_MS) {
      totalMs += gap;
    } else if (gap > MAX_GAP_MS) {
      totalMs += BURST_FLOOR_MS;
    }
  }
  return +(totalMs / 3_600_000).toFixed(1);
}

/**
 * Controlled bank-first default narrative (3 canonical voices × ZH/EN).
 * Delegates to src/narrative-engine.mjs so fallback copy matches the exact same
 * POV contract, curated seal pool, and Zero-Restate rules as agent-crafted copy.
 */
export function buildDefaultNarrative(summary) {
  return buildControlledDefaultNarrative(summary);
}

// Allocate integer percentages without inflating tiny shares or distorting the leader.
function roundedShares(values) {
  const total = values.reduce((sum, n) => sum + n, 0);
  if (!total) return values.map(() => 0);
  const exact = values.map(n => 100 * n / total);
  const result = exact.map(Math.floor);
  const remaining = 100 - result.reduce((sum, n) => sum + n, 0);
  const order = exact.map((n, i) => ({ i, fraction: n - result[i] })).sort((a, b) => b.fraction - a.fraction);
  for (const { i } of order.slice(0, remaining)) result[i]++;
  return result;
}

function percentileOf(sortedNums, p) {
  if (!sortedNums || sortedNums.length === 0) return 0;
  const idx = Math.min(sortedNums.length - 1, Math.max(0, Math.ceil(sortedNums.length * p) - 1));
  return sortedNums[idx];
}

/**
 * Computes a grounded, non-gamified Agent Health / Reliability Lab Report (`summary.eval`)
 * strictly from existing local scan counters (zero arbitrary 0-100 score, zero cross-harness cache distortion).
 */
function computeEvalDiagnostics(summary, allSessions, combinedMood, combinedQuirks, adapterResults) {
  const totalSessions = summary.totals.sessions || 0;
  const userTurns = summary.totals.userTurns || 0;
  const totalToolCalls = summary.totals.toolCalls || 0;

  // 1. Correction keyword hits cannot establish actual rework or its cost.
  const analyzedTurns =
    combinedMood.userMessageCountForChars > 0 ? combinedMood.userMessageCountForChars : userTurns;
  const frustratedTurns =
    combinedMood.frustratedTurnCount > 0
      ? combinedMood.frustratedTurnCount
      : Math.min(analyzedTurns, combinedMood.frustratedCount || 0);
  const reworkRatePct = analyzedTurns > 0 ? +((frustratedTurns / analyzedTurns) * 100).toFixed(1) : 0;
  const reworkStatus = reworkRatePct <= 5 ? "green" : reworkRatePct <= 12 ? "yellow" : "red";

  // 2. Autonomy Depth: Session P90 consecutive tool chain + tools per user turn
  const toolChains = allSessions
    .filter((s) => (s.toolCalls || 0) > 0)
    .map((s) => s.maxConsecutiveTools || 1)
    .sort((a, b) => a - b);
  const p90Chain = percentileOf(toolChains, 0.9);
  const toolsPerTurn = userTurns > 0 ? +(totalToolCalls / userTurns).toFixed(1) : 0;
  const autonomyStatus = p90Chain >= 10 || toolsPerTurn >= 5 ? "green" : p90Chain >= 4 || toolsPerTurn >= 2 ? "yellow" : "red";

  // 3. Short-Session Share vs Deep Delivery (exclude metadata-only sessions lacking turn transcripts)
  const transcriptSessions = allSessions.filter((s) => !s.metadataOnly);
  const transcriptSessionCount = transcriptSessions.length;
  let shortSessions = 0;
  let deepSessions = 0;
  for (const s of transcriptSessions) {
    if ((s.userTurns || 0) <= 1 && (s.toolCalls || 0) <= 1) shortSessions += 1;
    if ((s.userTurns || 0) >= 6 || (s.toolCalls || 0) >= 15) deepSessions += 1;
  }
  const oneShotDropPct = transcriptSessionCount > 0 ? +((shortSessions / transcriptSessionCount) * 100).toFixed(1) : 0;
  const deepSessionPct = transcriptSessionCount > 0 ? +((deepSessions / transcriptSessionCount) * 100).toFixed(1) : 0;
  const dropStatus = transcriptSessionCount === 0 ? "neutral" : oneShotDropPct <= 35 ? "green" : oneShotDropPct <= 60 ? "yellow" : "red";

  // 4. Mid-run Stall / "Continue" Nudge Rate
  const continueCount = combinedQuirks.continueCount || 0;
  const continueRatePct = analyzedTurns > 0 ? +((continueCount / analyzedTurns) * 100).toFixed(1) : 0;
  const stallStatus = continueRatePct <= 4 ? "green" : continueRatePct <= 10 ? "yellow" : "red";

  // 5. Circadian Night Correction Drift (00:00-04:59 vs daytime correction-phrase rate, aligned to text-analyzed turns)
  const nightTurns = combinedMood.nightUserTurns || 0;
  const nightFrust = combinedMood.nightFrustratedTurns || 0;
  const dayTurns = Math.max(0, analyzedTurns - nightTurns);
  const dayFrust = Math.max(0, frustratedTurns - nightFrust);
  const hasNightSample = nightTurns >= 15 && dayTurns >= 15;
  const nightReworkPct = hasNightSample ? +((nightFrust / nightTurns) * 100).toFixed(1) : null;
  const dayReworkPct = hasNightSample ? +((dayFrust / dayTurns) * 100).toFixed(1) : null;
  const nightDriftRatio =
    hasNightSample && dayReworkPct > 0.2 ? +(nightReworkPct / dayReworkPct).toFixed(2) : hasNightSample ? 1.0 : null;
  const nightStatus = !hasNightSample ? "neutral" : nightDriftRatio <= 1.15 ? "green" : nightDriftRatio <= 1.5 ? "yellow" : "red";

  // Per-harness workload matrix (active harnesses with >= 3 sessions)
  const moodByHarness = new Map();
  for (const res of adapterResults || []) {
    if (!res?.harness) continue;
    moodByHarness.set(res.harness, res.mood || {});
  }
  const chainsByHarness = new Map();
  for (const s of allSessions) {
    if (!chainsByHarness.has(s.harness)) chainsByHarness.set(s.harness, []);
    if ((s.toolCalls || 0) > 0) chainsByHarness.get(s.harness).push(s.maxConsecutiveTools || 1);
  }

  const harnessMatrix = (summary.harnesses || [])
    .filter((h) => h.sessions >= 3)
    .slice(0, 5)
    .map((h) => {
      const tpt = h.userTurns > 0 ? +(h.toolCalls / h.userTurns).toFixed(1) : 0;
      const avgTurns = h.sessions > 0 ? +(h.userTurns / h.sessions).toFixed(1) : 0;
      const cList = (chainsByHarness.get(h.id) || []).sort((a, b) => a - b);
      const p90 = percentileOf(cList, 0.9);
      const hm = moodByHarness.get(h.id) || {};
      const hFrust = hm.frustratedTurnCount > 0 ? hm.frustratedTurnCount : Math.min(h.userTurns || 0, hm.frustratedCount || 0);
      const hRework = h.userTurns >= 10 ? +((hFrust / h.userTurns) * 100).toFixed(1) : null;
      let roleZh = "轻量速查";
      let roleEn = "Quick lookups";
      if (tpt >= 4.5 || p90 >= 40) {
        roleZh = "长程托管";
        roleEn = "Long runs";
      } else if (tpt >= 1.5 || avgTurns >= 4) {
        roleZh = "深度协作";
        roleEn = "Pair programming";
      }
      return {
        id: h.id,
        name: h.name,
        shortName: h.shortName,
        sessions: h.sessions,
        toolsPerTurn: tpt,
        p90Chain: p90,
        avgTurns,
        reworkPct: hRework,
        roleZh,
        roleEn,
      };
    });

  const items = [
    {
      id: "rework",
      status: reworkStatus,
      labelZh: "纠偏词命中率",
      labelEn: "Correction keywords",
      valueZh: analyzedTurns ? String(reworkRatePct) + "%" : "—",
      valueEn: analyzedTurns ? String(reworkRatePct) + "%" : "—",
      refZh: "参考 ≤ 5%",
      refEn: "Ref ≤ 5%",
      diagZh: "命中 " + frustratedTurns + " / " + analyzedTurns + " 轮，仅按关键词估计",
      diagEn: "Keyword matches in " + frustratedTurns + " of " + analyzedTurns + " turns",
      fixZh: "改法：复杂改动前先让 Agent 列 3 步计划再动手",
      fixEn: `${reworkStatus === "green" ? "Tip" : "Fix"}: Ask for a 3-step plan before large edits`,
    },
    {
      id: "autonomy",
      status: autonomyStatus,
      labelZh: "自主闭环深度",
      labelEn: "Autonomous Run Length",
      valueZh: `P90 ${p90Chain} 步 · ${toolsPerTurn}x`,
      valueEn: `${p90Chain} steps at p90 · ${toolsPerTurn} calls/turn`,
      refZh: "参考 P90 ≥ 10 步",
      refEn: "Ref P90 ≥ 10 steps",
      diagZh:
        autonomyStatus === "green"
          ? `均轮触发 ${toolsPerTurn} 次工具，托管成熟`
          : `多数会话仍靠人工逐步推进`,
      diagEn:
        autonomyStatus === "green"
          ? `${toolsPerTurn} calls/turn, strong delegation`
          : `Most runs still tightly hand-held`,
      fixZh: "改法：把校验命令写进 AGENTS.md 自闭环",
      fixEn: `${autonomyStatus === "green" ? "Tip" : "Fix"}: Add test commands to AGENTS.md so the agent can verify its own edits`,
    },
    {
      id: "dropOff",
      status: dropStatus,
      labelZh: "短会话占比",
      labelEn: "Short-Session Share",
      valueZh: transcriptSessionCount > 0 ? `${oneShotDropPct}% (深水 ${deepSessionPct}%)` : "无明细样本",
      valueEn: transcriptSessionCount > 0 ? `${oneShotDropPct}% (Deep ${deepSessionPct}%)` : "No transcript N",
      refZh: "参考 ≤ 35%",
      refEn: "Ref ≤ 35%",
      diagZh:
        transcriptSessionCount === 0
          ? "当前多为纯元数据索引会话，不计短会话比例"
          : dropStatus === "green"
            ? "多数会话进入多轮协作，轻问速答占比低"
            : `${shortSessions}/${transcriptSessionCount} 场会话在 1 轮内结束（含一句速查）`,
      diagEn:
        transcriptSessionCount === 0
          ? "Only metadata-indexed sessions detected"
          : dropStatus === "green"
            ? "Most sessions went past one prompt"
            : `${shortSessions}/${transcriptSessionCount} sessions ended within 1 turn (incl. quick Q&A)`,
      fixZh: "改法：查概念和改代码分开开窗，便于区分速查与实现任务",
      fixEn: `${dropStatus === "green" ? "Tip" : "Fix"}: Separate quick Q&A from implementation threads`,
    },
    {
      id: "stall",
      status: stallStatus,
      labelZh: "早停催促率",
      labelEn: "Continue prompts",
      valueZh: `${continueRatePct}% (${continueCount} 次)`,
      valueEn: `${continueRatePct}% · ${continueCount} ${continueCount === 1 ? "nudge" : "nudges"}`,
      refZh: "参考 ≤ 4%",
      refEn: "Ref ≤ 4%",
      diagZh:
        stallStatus === "green"
          ? "很少中途停下等你敲「继续」"
          : `需人工催「继续」${continueCount} 次（文本样本 n=${analyzedTurns}）`,
      diagEn:
        stallStatus === "green"
          ? "Rarely stalls mid-task waiting for nudges"
          : `Needed "keep going" nudges ${continueCount} ${continueCount === 1 ? "time" : "times"} (n=${analyzedTurns})`,
      fixZh: "改法：在提示词末尾写死完成条件（如直到单测全绿）",
      fixEn: `${stallStatus === "green" ? "Tip" : "Fix"}: State an explicit done condition upfront`,
    },
    {
      id: "nightDrift",
      status: nightStatus,
      labelZh: "深夜纠偏词漂移",
      labelEn: "After-midnight corrections",
      valueZh: hasNightSample ? `${nightDriftRatio}x (${nightReworkPct}% vs ${dayReworkPct}%)` : `样本不足 (n=${nightTurns})`,
      valueEn: hasNightSample ? `${nightDriftRatio}x (${nightReworkPct}% vs ${dayReworkPct}%)` : `Low N (n=${nightTurns})`,
      refZh: "参考 ≤ 1.15x",
      refEn: "Ref ≤ 1.15x",
      diagZh: !hasNightSample
        ? `00:00-05:00 有效文本样本仅 ${nightTurns} 轮（<15 轮），不下结论`
        : nightStatus === "green"
          ? `凌晨纠偏词命中率稳定（夜 n=${nightTurns} / 日 n=${dayTurns}）`
          : `凌晨纠偏词命中率高于日间（夜 n=${nightTurns} / 日 n=${dayTurns}），可复盘深夜长改动`,
      diagEn: !hasNightSample
        ? `Under 15 analyzed late-night turns (${nightTurns}); skipped to avoid noise`
        : nightStatus === "green"
          ? `Correction rate holds steady: ${nightReworkPct}% after midnight, n=${nightTurns.toLocaleString("en-US")} vs. ${dayReworkPct}% daytime, n=${dayTurns.toLocaleString("en-US")}`
          : `Correction rate: ${nightReworkPct}% after midnight, n=${nightTurns.toLocaleString("en-US")} vs. ${dayReworkPct}% daytime, n=${dayTurns.toLocaleString("en-US")}`,
      fixZh: "改法：零点后只做小范围改动，重构留到白天",
      fixEn: `${nightStatus === "green" ? "Tip" : "Fix"}: Keep post-midnight work to small isolated tasks`,
    },
  ];

  const hasPaInResults = (adapterResults || []).some((r) => isPaHarness(r?.harness) && ((r.sessions?.length || 0) > 0 || (r.events?.length || 0) > 0));
  const totalAdapters = Object.keys(HARNESS_META).filter((id) => hasPaInResults || !isPaHarness(id)).length;

  return {
    sample: {
      sessions: totalSessions,
      userTurns,
      analyzedTurns,
      transcriptSessions: transcriptSessionCount,
      activeHarnesses: (summary.harnesses || []).length,
      totalAdapters,
    },
    metrics: {
      reworkRatePct,
      frustratedTurns,
      estimatedReworkUSD: null,
      p90Chain,
      maxChain: summary.foreman?.maxConsecutiveTools || 0,
      toolsPerTurn,
      oneShotDropPct,
      shortSessions,
      abandonedSessions: shortSessions,
      deepSessionPct,
      deepSessions,
      continueRatePct,
      continueCount,
      nightTurns,
      dayTurns,
      nightDriftRatio,
    },
    items,
    harnessMatrix,
  };
}

/**
 * Computes a strictly single-source, privacy-safe dossier for harnesses[0] (Card 09 sender)
 * directly from harnesses[0]'s own sessions and events — zero raw text, zero cross-tool stitching.
 */
function computeSenderDossier({
  harnesses,
  allSessions,
  allEvents,
  hashToAlias,
  effectiveTz,
  totalSessions,
  totalUsd,
}) {
  if (!Array.isArray(harnesses) || harnesses.length === 0) return null;
  const sender = harnesses[0];
  const senderId = sender.id;
  const senderSessions = (allSessions || []).filter((s) => s && s.harness === senderId);
  const senderEvents = (allEvents || []).filter(
    (ev) => ev && ev.harness === senderId && ev.ts && ACTIVE_EVENT_ROLES.has(ev.role)
  );

  const sessionProjectLookup = new Map();
  const sessionDateLookup = new Map();
  const senderSessionTurnLookup = new Map();
  const allSenderDates = new Set();

  for (const s of senderSessions) {
    if (s.id) senderSessionTurnLookup.set(s.id, s.userTurns || 1);
    if (s.id && s.projectHash) sessionProjectLookup.set(s.id, s.projectHash);
    if (s.startedAt) {
      const dk = toLocalDateKey(s.startedAt, effectiveTz);
      allSenderDates.add(dk);
      if (s.id && !sessionDateLookup.has(s.id)) sessionDateLookup.set(s.id, dk);
    }
  }

  const dayTurns = new Map();
  const daySessionSet = new Map();
  const dayProjectTurns = new Map();
  const senderHourCounts = new Array(24).fill(0);
  let senderUserEventCount = 0;
  let ownLatestCandidate = null;

  for (const ev of senderEvents) {
    const zp = getZonedParts(ev.ts, effectiveTz);
    const dk = zp.dateKey;
    allSenderDates.add(dk);
    if (ev.sessionId) {
      const prevDk = sessionDateLookup.get(ev.sessionId);
      if (!prevDk || dk < prevDk) sessionDateLookup.set(ev.sessionId, dk);
    }
    if (ev.role !== "user") continue;

    senderHourCounts[zp.hour] += 1;
    senderUserEventCount += 1;

    dayTurns.set(dk, (dayTurns.get(dk) || 0) + 1);
    if (!daySessionSet.has(dk)) daySessionSet.set(dk, new Set());
    if (ev.sessionId) daySessionSet.get(dk).add(ev.sessionId);

    const pHash = ev.projectHash || (ev.sessionId ? sessionProjectLookup.get(ev.sessionId) : null) || null;
    if (pHash) {
      if (!dayProjectTurns.has(dk)) dayProjectTurns.set(dk, new Map());
      const pm = dayProjectTurns.get(dk);
      pm.set(pHash, (pm.get(pHash) || 0) + 1);
    }

    if (zp.hour >= 0 && zp.hour < 5) {
      const depthScore = zp.hour * 60 + zp.minute;
      const turnsInSession = (ev.sessionId && senderSessionTurnLookup.get(ev.sessionId)) || 1;
      if (
        !ownLatestCandidate ||
        depthScore > ownLatestCandidate.depthScore ||
        (depthScore === ownLatestCandidate.depthScore && turnsInSession > ownLatestCandidate.turnsInSession)
      ) {
        ownLatestCandidate = {
          date: dk,
          time: `${String(zp.hour).padStart(2, "0")}:${String(zp.minute).padStart(2, "0")}`,
          projectAlias: pHash ? hashToAlias.get(pHash) || null : null,
          turnsInSession,
          depthScore,
        };
      }
    }
  }

  // Fallback to sender's own session timestamps when a harness has no dated user-role events
  if (dayTurns.size === 0) {
    for (let i = 0; i < senderSessions.length; i++) {
      const s = senderSessions[i];
      if (!s.startedAt) continue;
      const dk = toLocalDateKey(s.startedAt, effectiveTz);
      dayTurns.set(dk, (dayTurns.get(dk) || 0) + (s.userTurns || 0));
      if (!daySessionSet.has(dk)) daySessionSet.set(dk, new Set());
      daySessionSet.get(dk).add(s.id || `s-${i}`);
      if (s.projectHash) {
        if (!dayProjectTurns.has(dk)) dayProjectTurns.set(dk, new Map());
        const pm = dayProjectTurns.get(dk);
        pm.set(s.projectHash, (pm.get(s.projectHash) || 0) + Math.max(1, s.userTurns || 1));
      }
    }
  }

  const sortedSenderDates = [...allSenderDates].sort();
  const firstMetDate = sortedSenderDates[0] || null;

  let longestQuietGap = null;
  for (let i = 1; i < sortedSenderDates.length; i++) {
    const prevMs = Date.parse(`${sortedSenderDates[i - 1]}T00:00:00Z`);
    const curMs = Date.parse(`${sortedSenderDates[i]}T00:00:00Z`);
    if (!Number.isFinite(prevMs) || !Number.isFinite(curMs)) continue;
    const silentDays = Math.round((curMs - prevMs) / 86400000) - 1;
    if (
      silentDays >= 7 &&
      (!longestQuietGap ||
        silentDays > longestQuietGap.days ||
        (silentDays === longestQuietGap.days && sortedSenderDates[i] > longestQuietGap.resumeDate))
    ) {
      longestQuietGap = { days: silentDays, resumeDate: sortedSenderDates[i] };
    }
  }

  let ownPeakHour = null;
  if (senderUserEventCount >= 5) {
    let bestH = 0;
    for (let h = 1; h < 24; h++) {
      if (senderHourCounts[h] > senderHourCounts[bestH]) bestH = h;
    }
    ownPeakHour = bestH;
  }

  const ownAvgTurns =
    (sender.sessions || 0) >= 3 && (sender.userTurns || 0) > 0
      ? +(sender.userTurns / sender.sessions).toFixed(1)
      : null;

  let ownOneShotPct = null;
  if (senderSessions.length >= 5) {
    const oneShots = senderSessions.filter((s) => (s.userTurns || 0) === 1).length;
    ownOneShotPct = Math.round((oneShots / senderSessions.length) * 100);
  }

  let ownPeakDay = null;
  for (const [dk, turns] of dayTurns.entries()) {
    const sessCount = daySessionSet.get(dk)?.size || 1;
    if (
      !ownPeakDay ||
      turns > ownPeakDay.userTurns ||
      (turns === ownPeakDay.userTurns && sessCount > ownPeakDay.sessions) ||
      (turns === ownPeakDay.userTurns && sessCount === ownPeakDay.sessions && dk > ownPeakDay.date)
    ) {
      let topProjHash = null;
      let topProjCount = -1;
      const pm = dayProjectTurns.get(dk);
      if (pm) {
        for (const [h, cnt] of pm.entries()) {
          if (cnt > topProjCount) {
            topProjCount = cnt;
            topProjHash = h;
          }
        }
      }
      ownPeakDay = {
        date: dk,
        sessions: sessCount,
        userTurns: turns,
        topProjectAlias: topProjHash ? hashToAlias.get(topProjHash) || null : null,
      };
    }
  }

  let longestSession = null;
  if (senderSessions.length > 0) {
    const maxTurns = senderSessions.reduce((m, s) => Math.max(m, s.userTurns || 0), 0);
    let best = null;
    for (const s of senderSessions) {
      if (!best) {
        best = s;
        continue;
      }
      const primaryDiff =
        maxTurns >= 3
          ? (s.userTurns || 0) - (best.userTurns || 0)
          : (s.maxConsecutiveTools || 0) - (best.maxConsecutiveTools || 0);
      const secondaryDiff =
        maxTurns >= 3
          ? (s.maxConsecutiveTools || 0) - (best.maxConsecutiveTools || 0)
          : (s.userTurns || 0) - (best.userTurns || 0);
      const toolDiff = (s.toolCalls || 0) - (best.toolCalls || 0);
      if (primaryDiff > 0 || (primaryDiff === 0 && secondaryDiff > 0) || (primaryDiff === 0 && secondaryDiff === 0 && toolDiff > 0)) {
        best = s;
      }
    }
    if (best) {
      longestSession = {
        date: best.startedAt
          ? toLocalDateKey(best.startedAt, effectiveTz)
          : (best.id && sessionDateLookup.get(best.id)) || null,
        userTurns: best.userTurns || 0,
        maxConsecutiveTools: best.maxConsecutiveTools || 0,
        projectAlias: best.projectHash ? hashToAlias.get(best.projectHash) || null : null,
      };
    }
  }

  const ownLatestNight = ownLatestCandidate
    ? {
        date: ownLatestCandidate.date,
        time: ownLatestCandidate.time,
        projectAlias: ownLatestCandidate.projectAlias,
        turnsInSession: ownLatestCandidate.turnsInSession,
      }
    : null;

  let rivalSplit = null;
  if (harnesses.length >= 2) {
    const rivals = harnesses.slice(1);
    const usdRival = [...rivals]
      .filter((h) => h.hasTokenData && (h.apiEquivalentUSD || 0) > 0 && totalUsd >= 20)
      .sort((a, b) => (b.apiEquivalentUSD || 0) - (a.apiEquivalentUSD || 0))
      .find((h) => {
        const share = (h.apiEquivalentUSD || 0) / totalUsd;
        const sessShare = (h.sessions || 0) / Math.max(1, totalSessions || 1);
        return (
          (h.apiEquivalentUSD || 0) >= (sender.apiEquivalentUSD || 0) * 1.25 ||
          (share >= 0.25 && (!sender.hasTokenData || Math.abs(share - sessShare) >= 0.12))
        );
      });
    const sessionRival =
      !usdRival &&
      (rivals[0].sessions || 0) >= 3 &&
      ((sender.sessions || 0) >= (rivals[0].sessions || 1) * 1.5 ||
        (rivals[0].sessions || 0) >= (sender.sessions || 1) * 1.5 ||
        (rivals[0].sharePct || 0) >= 15)
        ? rivals[0]
        : null;
    const rival = usdRival || sessionRival;
    if (rival) {
      const rivalShareOfAllToolsUsdPct =
        rival.hasTokenData && totalUsd > 0 && (rival.apiEquivalentUSD || 0) > 0
          ? Math.round(((rival.apiEquivalentUSD || 0) / totalUsd) * 100)
          : null;
      rivalSplit = {
        rivalName: rival.name,
        senderSessions: sender.sessions || 0,
        rivalSessions: rival.sessions || 0,
        senderUsd: sender.hasTokenData ? +(sender.apiEquivalentUSD || 0).toFixed(2) : null,
        rivalUsd: rival.hasTokenData ? +(rival.apiEquivalentUSD || 0).toFixed(2) : null,
        allToolsUsd: totalUsd > 0 ? +totalUsd.toFixed(2) : null,
        rivalShareOfAllToolsUsdPct,
        usdSharePct: rivalShareOfAllToolsUsdPct,
      };
    }
  }

  return {
    senderId,
    senderName: sender.name,
    sessions: sender.sessions || 0,
    activeDays: sender.activeDays || 0,
    sharePct: sender.sharePct || 0,
    toolCalls: sender.toolCalls || 0,
    firstMetDate,
    ownAvgTurns,
    ownOneShotPct,
    ownPeakHour,
    longestQuietGap,
    ownPeakDay,
    longestSession,
    ownLatestNight,
    rivalSplit,
  };
}

/**
 * Extracts strictly local-only project short names keyed by Project Alias ("Project #A": "poc").
 * Never embedded into LLM-facing summary.json.
 */
export function extractLocalLabels(adapterResults, summary) {
  const byHash = {};
  for (const res of adapterResults || []) {
    for (const [h, name] of Object.entries(res?.projectLabels || {})) {
      if (h && name && !byHash[h]) byHash[h] = name;
    }
  }
  const labels = {};
  for (const p of summary?.projects?.topProjects || []) {
    if (p.alias && p.hash && byHash[p.hash]) {
      labels[p.alias] = byHash[p.hash];
    }
  }
  return labels;
}

export function aggregateResults(
  adapterResults,
  {
    year = String(new Date().getFullYear()),
    timeRange = null,
    timeZone = null,
    isDemo = false,
    deviceCount = 1,
    deviceLabels = [],
    extraWarnings = [],
  } = {}
) {
  const effectiveTz = validateTimeZone(timeZone || timeRange?.timeZone || null);
  const period = timeRange || resolveTimeRange({ year, tz: effectiveTz });
  const allSessions = [];
  const allEvents = [];
  const allTokenRecords = [];
  const warnings = [...(extraWarnings || [])];
  const detectedHarnesses = [];
  const toolBreakdown = Object.create(null);
  const externalToolMap = new Map();
  let externalToolCalls = 0;
  let toolEvidenceIssue = null;
  const matchedInstalled = new Set();
  const installedSkillSet = new Set();
  const skillUsageMap = new Map(); // skillName -> { count, harnesses: Set }
  const combinedQuirks = {
    continueCount: 0,
    bugPanicCount: 0,
    pleaseHelpCount: 0,
    emDashCount: 0,
  };

  const combinedMood = {
    politeCount: 0,
    frustratedCount: 0,
    politeTurnCount: 0,
    frustratedTurnCount: 0,
    nightUserTurns: 0,
    nightFrustratedTurns: 0,
    userMessageCharsTotal: 0,
    userMessageCountForChars: 0,
    topics: {},
  };

  for (const res of adapterResults) {
    if (res.detected) detectedHarnesses.push(res.harness);
    if (res.warnings?.length) warnings.push(...res.warnings);
    allSessions.push(...(res.sessions || []));
    allEvents.push(...(res.events || []));
    const resSessions = res.sessions || [];
    const resTokenRecs = res.tokenRecords || [];
    const isLegacyClaudeSnapshot =
      res.harness === "claude" &&
      resTokenRecs.length > 0 &&
      ((resSessions.length > 0 && resSessions.every((s) => s && s.hasTokenData === false)) ||
        (resSessions.length === 0 && new Set(resTokenRecs.map((r) => r?.date || "")).size === 1));
    for (const tr of resTokenRecs) {
      allTokenRecords.push(
        isLegacyClaudeSnapshot || tr?.cumulativeFallback
          ? { ...tr, date: "", cumulativeFallback: true }
          : tr
      );
    }

    if (res.mood) {
      combinedMood.politeCount += res.mood.politeCount || 0;
      combinedMood.frustratedCount += res.mood.frustratedCount || 0;
      combinedMood.politeTurnCount += res.mood.politeTurnCount || 0;
      combinedMood.frustratedTurnCount += res.mood.frustratedTurnCount || 0;
      combinedMood.nightUserTurns += res.mood.nightUserTurns || 0;
      combinedMood.nightFrustratedTurns += res.mood.nightFrustratedTurns || 0;
      combinedMood.userMessageCharsTotal += res.mood.userMessageCharsTotal || 0;
      combinedMood.userMessageCountForChars += res.mood.userMessageCountForChars || 0;
      for (const [k, v] of Object.entries(res.mood.topics || {})) {
        combinedMood.topics[k] = (combinedMood.topics[k] || 0) + v;
      }
    }
    const hShort = HARNESS_META[res.harness]?.shortName || res.harness;
    const verifiable = hasInvocationEvidence(res);
    if (!verifiable && (res.toolEvidenceIssue || res.detected || res.sessions?.length ||
        Object.keys(res.skillUsage || {}).length || Object.keys(res.toolBreakdown || {}).length)) {
      toolEvidenceIssue = res.toolEvidenceIssue === "merge" && toolEvidenceIssue !== "legacy" ? "merge" : "legacy";
    }
    for (const [tName, cnt] of Object.entries(positiveCounts(res.toolBreakdown, safeToolKey))) {
      toolBreakdown[tName] = (toolBreakdown[tName] || 0) + cnt;
      const ext = classifyExternalTool(tName);
      if (!ext || !verifiable) continue;
      const key = ext.name;
      if (!externalToolMap.has(key)) externalToolMap.set(key, { ...ext, count: 0, harnesses: new Set() });
      const service = externalToolMap.get(key);
      service.count += cnt;
      service.harnesses.add(hShort);
      externalToolCalls += cnt;
    }
    const installedHere = new Set((res.installedSkills || []).map(safeSkillKey).filter(Boolean).map(s => s.toLowerCase()));
    for (const sk of installedHere) installedSkillSet.add(sk);
    for (const [skName, cnt] of Object.entries(positiveCounts(res.skillUsage, safeSkillKey))) {
      if (!verifiable) continue;
      const key = skName.toLowerCase();
      if (installedHere.has(key)) matchedInstalled.add(key);
      if (!skillUsageMap.has(key)) skillUsageMap.set(key, { name: skName, count: 0, harnesses: new Set() });
      const entry = skillUsageMap.get(key);
      entry.count += cnt;
      entry.harnesses.add(hShort);
    }
    if (res.quirks) {
      combinedQuirks.continueCount += res.quirks.continueCount || 0;
      combinedQuirks.bugPanicCount += res.quirks.bugPanicCount || 0;
      combinedQuirks.pleaseHelpCount += res.quirks.pleaseHelpCount || 0;
      combinedQuirks.emDashCount += res.quirks.emDashCount || 0;
    }
  }

  // Per-harness stats
  const harnessStats = new Map();
  function ensureHarness(id) {
    if (!harnessStats.has(id)) {
      const meta = HARNESS_META[id] || { id, name: id, shortName: id, color: "#64748B", tier: "T2" };
      harnessStats.set(id, {
        id,
        name: meta.name,
        shortName: meta.shortName,
        color: meta.color,
        tier: meta.tier,
        sessions: 0,
        userTurns: 0,
        assistantTurns: 0,
        toolCalls: 0,
        activeDaySet: new Set(),
        hasTokenData: false,
        inputTokens: 0,
        cacheWriteTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 0,
        apiEquivalentUSD: 0,
        cacheSavedUSD: 0,
      });
    }
    return harnessStats.get(id);
  }

  // Per-project stats (anonymized by hash)
  const projectMap = new Map();
  let totalUserTurns = 0;
  let totalAssistantTurns = 0;
  let totalToolCalls = 0;
  let maxConsecutiveTools = 0;
  let maxConsecutiveHarness = null;
  let oneShotSessions = 0;

  const modelTurnCounts = new Map();

  for (const s of allSessions) {
    const hs = ensureHarness(s.harness);
    hs.sessions += 1;
    hs.userTurns += s.userTurns || 0;
    hs.assistantTurns += s.assistantTurns || 0;
    hs.toolCalls += s.toolCalls || 0;
    if (s.hasTokenData) hs.hasTokenData = true;
    if (s.startedAt) hs.activeDaySet.add(toLocalDateKey(s.startedAt, effectiveTz));

    totalUserTurns += s.userTurns || 0;
    totalAssistantTurns += s.assistantTurns || 0;
    totalToolCalls += s.toolCalls || 0;

    if (!s.metadataOnly && s.userTurns === 1) oneShotSessions += 1;
    if ((s.maxConsecutiveTools || 0) > maxConsecutiveTools) {
      maxConsecutiveTools = s.maxConsecutiveTools;
      maxConsecutiveHarness = HARNESS_META[s.harness]?.name || s.harness;
    }

    for (const [m, cnt] of Object.entries(s.models || {})) {
      modelTurnCounts.set(m, (modelTurnCounts.get(m) || 0) + cnt);
    }

    if (s.projectHash) {
      let p = projectMap.get(s.projectHash);
      if (!p) {
        p = {
          hash: s.projectHash,
          sessions: 0,
          userTurns: 0,
          activeDaySet: new Set(),
          harnessTurns: {},
        };
        projectMap.set(s.projectHash, p);
      }
      p.sessions += 1;
      p.userTurns += s.userTurns || 0;
      if (s.startedAt) p.activeDaySet.add(toLocalDateKey(s.startedAt, effectiveTz));
      p.harnessTurns[s.harness] = (p.harnessTurns[s.harness] || 0) + (s.userTurns || 1);
    }
  }

  // A single session may stay active on several local calendar days.
  for (const ev of allEvents) {
    if (!ev?.ts || !ACTIVE_EVENT_ROLES.has(ev.role)) continue;
    projectMap.get(ev.projectHash)?.activeDaySet.add(toLocalDateKey(ev.ts, effectiveTz));
  }

  // Assign readable public labels for default Cloud PA workspaces, anonymized aliases for local repos
  const sortedProjects = [...projectMap.values()].sort(
    (a, b) => b.userTurns - a.userTurns || b.sessions - a.sessions
  );
  const hashToAlias = new Map();
  let anonIdx = 0;
  for (const p of sortedProjects) {
    const publicPaName = PA_PUBLIC_PROJECTS[p.hash] || null;
    const alias = publicPaName || indexToProjectAlias(anonIdx++);
    hashToAlias.set(p.hash, alias);
  }
  const topProjects = sortedProjects.slice(0, 10).map((p) => {
    const alias = hashToAlias.get(p.hash);
    const primaryHarnessId = Object.entries(p.harnessTurns).sort((a, b) => b[1] - a[1])[0]?.[0];
    return {
      alias,
      hash: p.hash,
      sessions: p.sessions,
      userTurns: p.userTurns,
      activeDays: p.activeDaySet.size,
      primaryHarness: HARNESS_META[primaryHarnessId]?.shortName || primaryHarnessId || "Agent",
    };
  });

  // Token & model aggregation (strictly split non-cached vs cacheRead)
  let inputTokens = 0;
  let cacheWriteTokens = 0;
  let cacheReadTokens = 0;
  let outputTokens = 0;
  let reasoningTokens = 0;
  let apiEquivalentUSD = 0;
  let cacheSavedUSD = 0;
  let unpricedTokens = 0;
  let familyRateTokens = 0;

  const modelStatsMap = new Map();
  const monthlyTokenMap = new Array(12).fill(0);
  const dayTokenMap = new Map();
  const datedTokenRecords = [];

  for (const r of allTokenRecords) {
    const inp = Math.max(0, Number(r.inputTokens || 0));
    const cw = Math.max(0, Number(r.cacheWriteTokens || 0));
    const cr = Math.max(0, Number(r.cacheReadTokens || 0));
    const out = Math.max(0, Number(r.outputTokens || 0));
    const reas = Math.max(0, Number(r.reasoningTokens || 0));
    const billableNew = inp + cw + out;

    const cost = estimateTokenCostUSD(r.model, {
      inputTokens: inp,
      cacheWriteTokens: cw,
      cacheReadTokens: cr,
      outputTokens: out,
    });

    inputTokens += inp;
    cacheWriteTokens += cw;
    cacheReadTokens += cr;
    outputTokens += out;
    reasoningTokens += reas;
    if (!cost.pricingMatched) unpricedTokens += billableNew + cr;
    if (cost.familyRate) familyRateTokens += billableNew + cr;
    apiEquivalentUSD += cost.apiEquivalentUSD;
    cacheSavedUSD += cost.cacheSavedUSD;

    const hs = ensureHarness(r.harness);
    hs.hasTokenData = true;
    hs.inputTokens += inp;
    hs.cacheWriteTokens += cw;
    hs.cacheReadTokens += cr;
    hs.outputTokens += out;
    hs.apiEquivalentUSD += cost.apiEquivalentUSD;
    hs.cacheSavedUSD += cost.cacheSavedUSD;

    const mKey = r.model || "unknown";
    let ms = modelStatsMap.get(mKey);
    if (!ms) {
      ms = {
        model: mKey,
        inputTokens: 0,
        cacheWriteTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 0,
        billableNewTokens: 0,
        apiEquivalentUSD: 0,
        turns: modelTurnCounts.get(mKey) || 0,
      };
      modelStatsMap.set(mKey, ms);
    }
    ms.inputTokens += inp;
    ms.cacheWriteTokens += cw;
    ms.cacheReadTokens += cr;
    ms.outputTokens += out;
    ms.billableNewTokens += billableNew;
    ms.apiEquivalentUSD += cost.apiEquivalentUSD;

    if (!r.cumulativeFallback && r.date && /^\d{4}-\d{2}/.test(r.date)) {
      const mIdx = Number(r.date.slice(5, 7)) - 1;
      if (mIdx >= 0 && mIdx < 12) monthlyTokenMap[mIdx] += billableNew;
      if (/^\d{4}-\d{2}-\d{2}$/.test(r.date) && billableNew > 0) {
        dayTokenMap.set(r.date, (dayTokenMap.get(r.date) || 0) + billableNew);
        datedTokenRecords.push({ model: mKey, date: r.date, billableNew });
      }
    }
  }

  // Also include models that had turns (e.g., Cursor/WorkBuddy) even without token records
  for (const [mKey, turns] of modelTurnCounts.entries()) {
    if (!modelStatsMap.has(mKey) && mKey !== "unknown") {
      modelStatsMap.set(mKey, {
        model: mKey,
        inputTokens: 0,
        cacheWriteTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 0,
        billableNewTokens: 0,
        apiEquivalentUSD: 0,
        turns,
      });
    }
  }

  const sortedModelsRaw = [...modelStatsMap.values()].sort(
    (a, b) => b.billableNewTokens - a.billableNewTokens || b.turns - a.turns
  );
  const totalModelTokens = sortedModelsRaw.reduce((acc, m) => acc + (Number(m.billableNewTokens) || 0), 0);
  const modelShares = roundedShares(sortedModelsRaw.map(m => totalModelTokens ? m.billableNewTokens : m.turns));
  const models = sortedModelsRaw.slice(0, 10).map((m, i) => ({
    ...m,
    provider: detectModelProvider(m.model),
    sharePct: modelShares[i],
    apiEquivalentUSD: Number.isFinite(m.apiEquivalentUSD) ? +m.apiEquivalentUSD.toFixed(2) : 0,
  }));
  const modelsOtherRaw = sortedModelsRaw.slice(5);
  const modelsOther = modelsOtherRaw.length ? {
    count: modelsOtherRaw.length,
    billableNewTokens: modelsOtherRaw.reduce((acc, m) => acc + m.billableNewTokens, 0),
    turns: modelsOtherRaw.reduce((acc, m) => acc + m.turns, 0),
    sharePct: modelShares.slice(5).reduce((sum, share) => sum + share, 0),
  } : null;

  // Time rhythm & late-night analysis from events
  const hourCounts = new Array(24).fill(0);
  const activeDaySet = new Set();
  const lateNightDaySet = new Set();
  const dayUserTurns = new Map();
  const daySessions = new Map();
  const monthlyActiveDays = Array.from({ length: 12 }, () => new Set());
  const monthlyUserTurns = new Array(12).fill(0);
  const seasonStats = SEASON_DEFS.map((s) => ({
    ...s,
    daySet: new Set(),
    userTurns: 0,
    harnessCounts: {},
    peakDay: null,
    peakDayTurns: 0,
  }));
  const weekendDaySet = new Set();
  const allEventTs = [];

  let lateNightEvents = 0;
  let latestNightCandidate = null; // Best late-night moment (00:00 - 04:59, preferring deepest hour)
  let sessionTurnLookup = new Map(allSessions.map((s) => [s.id, s.userTurns || 1]));

  for (const ev of allEvents) {
    if (!ev?.ts || !ACTIVE_EVENT_ROLES.has(ev.role)) continue;
    allEventTs.push(ev.ts);
    const zp = getZonedParts(ev.ts, effectiveTz);
    const dateKey = zp.dateKey;
    const hour = zp.hour;
    const minute = zp.minute;
    const monthIdx = zp.month - 1;

    activeDaySet.add(dateKey);
    monthlyActiveDays[monthIdx].add(dateKey);
    const sIdx = Math.floor(monthIdx / 3);
    seasonStats[sIdx].daySet.add(dateKey);
    seasonStats[sIdx].harnessCounts[ev.harness] = (seasonStats[sIdx].harnessCounts[ev.harness] || 0) + 1;
    const dow = zp.weekday;
    if (dow === 0 || dow === 6) weekendDaySet.add(dateKey);
    ensureHarness(ev.harness).activeDaySet.add(dateKey);

    if (ev.role === "user") {
      hourCounts[hour] += 1;
      dayUserTurns.set(dateKey, (dayUserTurns.get(dateKey) || 0) + 1);
      if (!daySessions.has(dateKey)) daySessions.set(dateKey, new Set());
      daySessions.get(dateKey).add(ev.sessionId);
      monthlyUserTurns[monthIdx] += 1;
      seasonStats[sIdx].userTurns += 1;

      if (hour >= 0 && hour < 5) {
        lateNightEvents += 1;
        lateNightDaySet.add(dateKey);
        const depthScore = hour * 60 + minute; // 04:59 = 299 (deepest!)
        const turnsInSession = sessionTurnLookup.get(ev.sessionId) || 1;
        if (
          !latestNightCandidate ||
          depthScore > latestNightCandidate.depthScore ||
          (depthScore === latestNightCandidate.depthScore &&
            turnsInSession > latestNightCandidate.turnsInSession)
        ) {
          latestNightCandidate = {
            date: dateKey,
            time: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
            hour,
            minute,
            depthScore,
            harness: ev.harness,
            harnessName: HARNESS_META[ev.harness]?.name || ev.harness,
            turnsInSession,
            projectAlias: ev.projectHash ? hashToAlias.get(ev.projectHash) || null : null,
          };
        }
      }
    }
  }

  // If no user-role events had timestamps, fallback to session timestamps
  if (hourCounts.every((c) => c === 0)) {
    for (const s of allSessions) {
      if (!s.startedAt) continue;
      const zp = getZonedParts(s.startedAt, effectiveTz);
      const dk = zp.dateKey;
      activeDaySet.add(dk);
      hourCounts[zp.hour] += s.userTurns || 0;
      monthlyActiveDays[zp.month - 1].add(dk);
      monthlyUserTurns[zp.month - 1] += s.userTurns || 0;
      allEventTs.push(s.startedAt);
    }
  }

  const sortedDates = [...activeDaySet].sort();
  const firstDate = sortedDates[0] || null;
  const lastDate = sortedDates[sortedDates.length - 1] || null;
  const spanDays =
    firstDate && lastDate
      ? Math.max(1, Math.round((Date.parse(`${lastDate}T00:00:00Z`) - Date.parse(`${firstDate}T00:00:00Z`)) / 86_400_000) + 1)
      : 0;

  let peakHour = 10;
  let peakVal = -1;
  for (let h = 0; h < 24; h++) {
    if (hourCounts[h] > peakVal) {
      peakVal = hourCounts[h];
      peakHour = h;
    }
  }

  let busiestDay = null;
  for (const [dk, turns] of dayUserTurns.entries()) {
    if (!busiestDay || turns > busiestDay.userTurns) {
      busiestDay = {
        date: dk,
        userTurns: turns,
        sessions: daySessions.get(dk)?.size || 1,
      };
    }
    const m = Number(dk.slice(5, 7)) - 1;
    const si = Math.floor(m / 3);
    if (si >= 0 && si < 4 && turns > seasonStats[si].peakDayTurns) {
      seasonStats[si].peakDayTurns = turns;
      seasonStats[si].peakDay = dk;
    }
  }

  // Holiday hits (2026 Chinese holidays + global/Western milestones)
  function collectHolidays(defs) {
    const out = [];
    for (const hol of defs) {
      let turns = 0;
      let bestDate = null;
      let bestTurns = 0;
      for (const [dk, t] of dayUserTurns.entries()) {
        if (hol.dates.includes(dk.slice(5))) {
          turns += t;
          if (t > bestTurns) {
            bestTurns = t;
            bestDate = dk;
          }
        }
      }
      if (turns > 0) {
        out.push({ id: hol.id, name: hol.name, date: bestDate, turns });
      }
    }
    return out.sort((a, b) => b.turns - a.turns);
  }
  const holidayHits = collectHolidays(HOLIDAYS_2026);
  const globalHolidayHits = collectHolidays(GLOBAL_HOLIDAYS_2026);

  const seasons = seasonStats.map((s) => {
    const topHId = Object.entries(s.harnessCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    return {
      id: s.id,
      label: s.label,
      months: `${s.months[0]}–${s.months[2]}月`,
      activeDays: s.daySet.size,
      userTurns: s.userTurns,
      topHarnessId: topHId,
      topHarness: topHId ? HARNESS_META[topHId]?.shortName || topHId : null,
      peakDate: s.peakDay,
    };
  });

  const weekendRatioPct =
    activeDaySet.size > 0 ? Math.round((weekendDaySet.size / activeDaySet.size) * 100) : 0;

  // Cross-harness activity weight is user turns plus sessions.
  const rawHarnesses = [...harnessStats.values()].filter((h) => h.sessions > 0 || h.userTurns > 0);
  const harnesses = rawHarnesses
    .map((h) => {
      const billableNewTokens = h.inputTokens + h.cacheWriteTokens + h.outputTokens;
      return {
        id: h.id,
        name: h.name,
        shortName: h.shortName,
        color: h.color,
        tier: h.tier,
        sessions: h.sessions,
        userTurns: h.userTurns,
        assistantTurns: h.assistantTurns,
        activeDays: h.activeDaySet.size,
        toolCalls: h.toolCalls,
        sharePct: 0,
        hasTurnData: h.userTurns > 0,
        hasTokenData: h.hasTokenData,
        billableNewTokens,
        cacheReadTokens: h.cacheReadTokens,
        apiEquivalentUSD: +h.apiEquivalentUSD.toFixed(2),
      };
    })
    .sort((a, b) => b.userTurns + b.sessions - (a.userTurns + a.sessions));

  const activityShares = roundedShares(harnesses.map(h => h.userTurns + h.sessions));
  harnesses.forEach((h, i) => { h.sharePct = activityShares[i]; });

  const billableNewTokens = inputTokens + cacheWriteTokens + outputTokens;

  const peakTokenDenom = billableNewTokens;
  let peakTokenDay = null;
  for (const [dk, tok] of dayTokenMap.entries()) {
    if (
      tok > 0 &&
      (!peakTokenDay ||
        tok > peakTokenDay.billableNewTokens ||
        (tok === peakTokenDay.billableNewTokens && dk > peakTokenDay.date))
    ) {
      peakTokenDay = {
        date: dk,
        billableNewTokens: tok,
        shareOfPeriodPct: peakTokenDenom > 0 ? Math.max(1, Math.round((tok / peakTokenDenom) * 100)) : 0,
      };
    }
  }

  const modelTimeline = computeModelTimeline({
    datedTokenRecords,
    sortedModelsRaw,
    activeDaySet,
    period,
  });

  const topTools = Object.entries(toolBreakdown)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({ name, count }));

  const rank = (a, b) => b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const row = s => ({ ...s, harnesses: [...s.harnesses].sort() });
  const rankingAvailable = !toolEvidenceIssue;
  const externalTools = rankingAvailable ? [...externalToolMap.values()].sort(rank).slice(0, 8).map(row) : [];
  const sortedSkills = rankingAvailable ? [...skillUsageMap.values()].sort(rank).map(row) : [];
  const totalSkillInvocations = sortedSkills.reduce((acc, s) => acc + s.count, 0);

  const topTopics = Object.entries(combinedMood.topics)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([id, count]) => ({ id, label: getTopicLabel(id), count }));

  const totalMoodHits = combinedMood.politeCount + combinedMood.frustratedCount;
  const politenessRatio =
    totalMoodHits > 0 ? Math.round((combinedMood.politeCount / totalMoodHits) * 100) : 50;

  const streakInfo = computeLongestStreakInfo(sortedDates);

  const summary = {
    schemaVersion: SUMMARY_SCHEMA_VERSION,
    year: period.displayKey,
    period: {
      mode: period.mode,
      displayKey: period.displayKey,
      fromDate: period.fromDate,
      toDate: period.toDate,
      days: period.days || null,
      labelZh: period.labelZh,
      labelEn: period.labelEn,
      fileSlug: period.fileSlug,
    },
    generatedAt: new Date().toISOString(),
    isDemo,
    pricingSnapshotDate: PRICING_SNAPSHOT_DATE,
    coverage: {
      firstDate,
      lastDate,
      activeDays: activeDaySet.size,
      spanDays,
      detectedHarnesses,
      activeHarnesses: harnesses.map((h) => h.id),
      ...(harnesses.some((h) => isPaHarness(h.id))
        ? { paHarnesses: harnesses.filter((h) => isPaHarness(h.id)).map((h) => h.id) }
        : {}),
      tokenCoveredHarnesses: harnesses.filter((h) => h.hasTokenData).map((h) => h.name),
      ...(deviceCount > 1 ? { deviceCount, deviceLabels } : {}),
      warnings: redactWarnings(warnings),
      ...(adapterResults.some(r => r?.partialTotals) ? { partialTotals: true } : {}),
      ...(adapterResults.some(r => r?.partialToolCounts) ? { partialToolCounts: true } : {}),
    },
    totals: {
      sessions: allSessions.length,
      userTurns: totalUserTurns,
      assistantTurns: totalAssistantTurns,
      totalTurns: totalUserTurns + totalAssistantTurns,
      estimatedActiveHours: estimateActiveHours(allEventTs),
      toolCalls: totalToolCalls,
      maxConsecutiveTools,
      uniqueProjects: projectMap.size,
    },
    tokens: {
      billableNewTokens,
      inputTokens,
      cacheWriteTokens,
      cacheReadTokens,
      outputTokens,
      reasoningTokens,
      apiEquivalentUSD: +apiEquivalentUSD.toFixed(2),
      apiEquivalentCNY: +(apiEquivalentUSD * USD_TO_CNY).toFixed(0),
      ...(unpricedTokens ? { unpricedTokens } : {}),
      ...(familyRateTokens ? { familyRateTokens } : {}),
      ...(apiEquivalentUSD > 0 && apiEquivalentUSD < 0.005 ? { belowCent: true } : {}),
      threeBodyBooks: Math.max(0, +(billableNewTokens / THREE_BODY_TOKENS).toFixed(1)),
      lotrTrilogies: Math.max(0, +(billableNewTokens / LOTR_TRILOGY_TOKENS).toFixed(1)),
    },
    harnesses,
    models,
    ...(modelsOther ? { modelsOther } : {}),
    rhythm: {
      hourCounts,
      peakHour,
      lateNightDays: lateNightDaySet.size,
      lateNightEvents,
      latestNight: latestNightCandidate
        ? {
            date: latestNightCandidate.date,
            time: latestNightCandidate.time,
            harness: latestNightCandidate.harness,
            harnessName: latestNightCandidate.harnessName,
            turnsInSession: latestNightCandidate.turnsInSession,
            projectAlias: latestNightCandidate.projectAlias,
          }
        : null,
      longestStreakDays: streakInfo.days,
      longestStreakStart: streakInfo.startDate,
      longestStreakEnd: streakInfo.endDate,
      busiestDay,
      peakTokenDay,
      monthlyActivity: Array.from({ length: 12 }, (_, i) => ({
        month: i + 1,
        activeDays: monthlyActiveDays[i].size,
        userTurns: monthlyUserTurns[i],
        billableNewTokens: monthlyTokenMap[i],
      })),
      ...(modelTimeline ? { modelTimeline } : {}),
    },
    foreman: {
      totalToolCalls,
      maxConsecutiveTools,
      maxConsecutiveHarness,
      toolEvidenceVersion: rankingAvailable ? TOOL_EVIDENCE_VERSION : null,
      ...(toolEvidenceIssue ? { toolEvidenceIssue } : {}),
      topTools: rankingAvailable ? topTools : [],
      externalTools,
      externalToolCount: rankingAvailable ? externalToolMap.size : null,
      externalToolCalls: rankingAvailable ? externalToolCalls : null,
    },
    skills: {
      evidenceVersion: rankingAvailable ? TOOL_EVIDENCE_VERSION : null,
      installedCount: toolEvidenceIssue === "legacy" ? null : installedSkillSet.size,
      installedWithCall: rankingAvailable && deviceCount === 1 ? matchedInstalled.size : null,
      usedCount: rankingAvailable ? sortedSkills.length : null,
      totalInvocations: rankingAvailable ? totalSkillInvocations : null,
      topSkills: sortedSkills.slice(0, 8),
    },
    mood: {
      politeCount: combinedMood.politeCount,
      frustratedCount: combinedMood.frustratedCount,
      politenessRatio,
      avgPromptChars:
        combinedMood.userMessageCountForChars > 0
          ? Math.round(combinedMood.userMessageCharsTotal / combinedMood.userMessageCountForChars)
          : 0,
      topTopics,
    },
    projects: {
      totalProjects: projectMap.size,
      oneShotSessions,
      topProjects,
    },
    holidays: {
      hits: holidayHits,
      globalHits: globalHolidayHits,
      weekendDays: weekendDaySet.size,
      weekendRatioPct,
    },
    seasons,
    quirks: combinedQuirks,
  };

  summary.senderDossier = computeSenderDossier({
    harnesses,
    allSessions,
    allEvents,
    hashToAlias,
    effectiveTz,
    totalSessions: allSessions.length,
    totalUsd: apiEquivalentUSD,
  });
  summary.notableDays = computeNotableDays(summary);
  summary.eval = computeEvalDiagnostics(summary, allSessions, combinedMood, combinedQuirks, adapterResults);
  summary.sbti = computeSbti(summary, { allSessions, projectMap, combinedMood, combinedQuirks });
  summary.insights = computeNarrativeInsights(summary);
  summary.narrativeBank = buildNarrativeBank(summary, summary.insights);
  summary.defaultNarrative = buildDefaultNarrative(summary);
  return summary;
}

/**
 * Dual-view aggregation for the Cloud PA (Beta) toggle:
 * - Always builds pure local-only `summary` + `localLabels` (zero impact when PA is OFF).
 * - When any `kind: "pa"` adapter has activity, also pre-aggregates `paSummary` + `paLocalLabels`
 *   so the browser UI can toggle PA data ON/OFF live with zero re-scanning.
 */
export function aggregateDualPaViews(adapterResults, options = {}) {
  const all = Array.isArray(adapterResults) ? adapterResults : [];
  const localAdapters = all.filter((r) => !isPaHarness(r?.harness));
  const paAdapters = all.filter((r) => isPaHarness(r?.harness));
  const activePaAdapters = paAdapters.filter(
    (r) =>
      (r?.sessions?.length || 0) > 0 ||
      (r?.events?.length || 0) > 0 ||
      (r?.tokenRecords?.length || 0) > 0
  );
  const hasPaData = activePaAdapters.length > 0;

  const summary = aggregateResults(localAdapters, options);
  const localLabels = extractLocalLabels(localAdapters, summary);

  if (!hasPaData) {
    return {
      summary,
      localLabels,
      paSummary: null,
      paLocalLabels: null,
      hasPaData: false,
      paHarnesses: [],
    };
  }

  const paSummary = aggregateResults(all, options);
  const paLocalLabels = extractLocalLabels(all, paSummary);
  return {
    summary,
    localLabels,
    paSummary,
    paLocalLabels,
    hasPaData: true,
    paHarnesses: activePaAdapters.map((r) => r.harness),
  };
}

/**
 * Strips bulky fallback tables and internal cache/deprecated fields before writing
 * summary.json to disk for LLM consumption (keeps UI-rendering fields intact).
 */
export function stripSummaryForDisk(summary) {
  if (!summary || typeof summary !== "object") return summary;
  const {
    defaultNarrative: _omitDefault,
    awards: _omitAwards,
    awardsEn: _omitAwardsEn,
    seasons: _omitSeasons,
    tokens,
    harnesses,
    ...leanSummary
  } = summary;
  if (tokens && typeof tokens === "object") {
    const {
      cacheWriteTokens: _cw,
      cacheReadTokens: _cr,
      totalTokensIncludingCache: _tic,
      cacheHitRatio: _chr,
      cacheSavedUSD: _csUsd,
      cacheSavedCNY: _csCny,
      luckinCups: _lc,
      ...cleanTokens
    } = tokens;
    leanSummary.tokens = cleanTokens;
  }
  if (Array.isArray(harnesses)) {
    leanSummary.harnesses = harnesses.map((h) => {
      if (!h || typeof h !== "object") return h;
      const { cacheReadTokens: _hcr, cacheWriteTokens: _hcw, cacheSavedUSD: _hcs, ...cleanH } = h;
      return cleanH;
    });
  }
  return leanSummary;
}
